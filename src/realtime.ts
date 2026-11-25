export type ConnectionState = 'connecting' | 'connected' | 'reconnecting' | 'stopped';
export type ConversationChange = { conversation_id: string; through_sequence: string };
type Job = { run: () => Promise<void>; busy: boolean; dirty: boolean };
const scopes = new Set(['notifications', 'contacts', 'contact_requests', 'conversations']);

// Invalidations carry no content. REST snapshots remain authoritative, including after reconnect.
export class RealtimeClient {
  private socket?: WebSocket;
  private timer?: ReturnType<typeof setTimeout>;
  private flushTimer?: ReturnType<typeof setTimeout>;
  private authTimer?: ReturnType<typeof setTimeout>;
  private active = false;
  private ready = false;
  private connecting = false;
  private nextAllowedAt = 0;
  private attempt = 0;
  private generation = 0;
  private jobs = new Map<string, Job>();
  private pending = new Map<string, ConversationChange>();
  private changeHandler?: (changes: ConversationChange[]) => Promise<void>;
  private stateHandler?: (state: ConnectionState) => void;
  constructor(private ticket: () => Promise<{ ticket: string }>, private url: string) {}

  subscribe(scope: string, run: () => Promise<void>) {
    const job: Job = { run, busy: false, dirty: false };
    this.jobs.set(scope, job);
    if (this.ready) this.refresh(scope);
    return () => { if (this.jobs.get(scope) === job) this.jobs.delete(scope); };
  }
  onChanges(run: (changes: ConversationChange[]) => Promise<void>) {
    this.changeHandler = run;
    return () => { if (this.changeHandler === run) this.changeHandler = undefined; };
  }
  onState(run: (state: ConnectionState) => void) { this.stateHandler = run; }
  refresh(scope: string) {
    const job = this.jobs.get(scope);
    if (!job) return;
    job.dirty = true;
    if (job.busy) return;
    job.busy = true;
    void (async () => {
      try {
        while (job.dirty && this.active && this.jobs.get(scope) === job) {
          job.dirty = false;
          try { await job.run(); } catch { /* Each consumer retains data and presents its own retry. */ }
        }
      } finally { job.busy = false; }
    })();
  }
  refreshAll = () => { for (const key of this.jobs.keys()) if (key !== 'conversation_changes') this.refresh(key); };
  private foreground = () => {
    if (document.hidden) return;
    this.refreshAll();
    if (!this.socket || this.socket.readyState === WebSocket.CLOSED) { clearTimeout(this.timer); void this.connect(); }
  };
  start() {
    if (this.active) return;
    this.active = true;
    window.addEventListener('online', this.foreground);
    document.addEventListener('visibilitychange', this.foreground);
    void this.connect();
  }
  stop() {
    this.active = false; this.generation++; this.ready = false; this.connecting = false;
    clearTimeout(this.timer); clearTimeout(this.flushTimer); clearTimeout(this.authTimer);
    this.socket?.close(); this.socket = undefined; this.pending.clear(); this.jobs.clear();
    window.removeEventListener('online', this.foreground);
    document.removeEventListener('visibilitychange', this.foreground);
    this.stateHandler?.('stopped');
  }
  private async connect() {
    if (!this.active || this.connecting || (this.socket && this.socket.readyState < WebSocket.CLOSING)) return;
    if (Date.now() < this.nextAllowedAt) { clearTimeout(this.timer); this.timer = setTimeout(() => void this.connect(), this.nextAllowedAt - Date.now()); return; }
    this.connecting = true;
    const generation = ++this.generation;
    this.stateHandler?.(this.attempt ? 'reconnecting' : 'connecting');
    try {
      const { ticket } = await this.ticket();
      if (!this.active || generation !== this.generation) return;
      const socket = new WebSocket(this.url); this.socket = socket; this.connecting = false;
      this.authTimer = setTimeout(() => socket.close(), 10000);
      socket.onopen = () => socket.send(JSON.stringify({ type: 'authenticate', ticket }));
      socket.onmessage = event => {
        if (!this.active || generation !== this.generation || typeof event.data !== 'string') return;
        if (new TextEncoder().encode(event.data).length > 32768) { socket.close(); return; }
        let data: unknown;
        try { data = JSON.parse(event.data); } catch { return; }
        if (!data || typeof data !== 'object') return;
        const message = data as Record<string, unknown>;
        if (message.v !== 1) return;
        if (message.type === 'ready') {
          clearTimeout(this.authTimer); this.ready = true; this.attempt = 0;
          this.stateHandler?.('connected'); this.refreshAll(); return;
        }
        if (message.type !== 'invalidate' || !this.ready) return;
        const changes = Array.isArray(message.changes) ? message.changes : [];
        for (const change of changes.slice(0, 128)) {
          if (change && typeof change === 'object' && typeof change.conversation_id === 'string' && /^\d{1,20}$/.test(change.conversation_id) && typeof change.through_sequence === 'string' && /^\d{1,20}$/.test(change.through_sequence)) {
            if (this.pending.size >= 128 && !this.pending.has(change.conversation_id)) { this.refreshAll(); this.pending.clear(); break; }
            this.pending.set(change.conversation_id, change);
          }
        }
        if (Array.isArray(message.scopes)) for (const scope of message.scopes) {
          if (typeof scope === 'string' && scopes.has(scope) && !(scope === 'conversations' && changes.length)) this.refresh(scope);
        }
        if (changes.length > 128) this.refreshAll();
        if (this.pending.size) this.flushChanges();
      };
      socket.onerror = () => socket.close();
      socket.onclose = event => {
        if (!this.active || generation !== this.generation) return;
        clearTimeout(this.authTimer); this.ready = false; this.socket = undefined;
        if (event.code === 4401 || event.code === 4403) { this.stateHandler?.('stopped'); window.dispatchEvent(new Event('cargocare:unauthorized')); return; }
        this.retry();
      };
    } catch (error) {
      if (!this.active || generation !== this.generation) return;
      this.connecting = false;
      const failure = error as { status?: number; retryAfterMs?: number };
      if (failure.status === 401 || failure.status === 403) { this.stateHandler?.('stopped'); return; }
      this.refreshAll();
      this.retry(failure.status === 429 ? failure.retryAfterMs : 0);
    }
  }
  private retry(minimum = 0) {
    if (!this.active) return;
    this.stateHandler?.('reconnecting');
    this.nextAllowedAt = Date.now() + minimum;
    const cap = Math.min(30000, 1000 * 2 ** Math.min(this.attempt++, 5));
    clearTimeout(this.timer);
    this.timer = setTimeout(() => void this.connect(), Math.max(minimum, Math.random() * cap));
  }
  private flushChanges() {
    if (this.flushTimer) return;
    this.flushTimer = setTimeout(() => {
      this.flushTimer = undefined;
      const batch = [...this.pending.values()]; this.pending.clear();
      const handler = this.changeHandler;
      if (!handler) return;
      const key = 'conversation_changes';
      const existing = this.jobs.get(key);
      // A busy summary refresh keeps only the latest hint per conversation until it completes.
      if (existing?.busy) { for (const change of batch) this.pending.set(change.conversation_id, change); this.flushChanges(); return; }
      this.jobs.set(key, { run: () => handler(batch), busy: false, dirty: false });
      this.refresh(key);
    }, 100);
  }
}
