import { useCallback, useEffect, useRef, useState } from 'react';
import { Link, useLocation } from 'react-router-dom';
import { api, ApiError, type Contact, type ContactRequest, type Conversation, type ConversationMember, type Message, type User } from './api';
import { useCommunications } from './CommunicationsContext';
import NotificationCenter from './NotificationCenter';
import PersonalNotesPanel from './PersonalNotesPanel';
import { latestSequence, mergeMessages, requestKey, syncCursor } from './message-state';
import './messaging.css';

type Language = 'es' | 'en';
type Thread = { messages: Message[]; before: string | null; loaded: boolean };
const emptyThread = (): Thread => ({ messages: [], before: null, loaded: false });
function errorText(error: unknown, es: boolean) {
  const code = error instanceof ApiError ? error.code : '';
  const values: Record<string, [string, string]> = {
    contact_required: ['La persona debe aceptar tu solicitud antes de conversar.', 'This person must accept your request before you can chat.'],
    workspace_link_inactive: ['El vínculo con el espacio ya no permite enviar mensajes.', 'Your workspace connection no longer allows messaging.'],
    last_admin: ['Debe quedar al menos un administrador.', 'At least one administrator must remain.'],
    membership_conflict: ['Los permisos han cambiado. Recarga la conversación.', 'Permissions changed. Reload the conversation.'],
    idempotency_conflict: ['Ese intento de envío ya tiene otro contenido. Revisa el mensaje.', 'That send attempt already has different content. Check the message.'],
    forbidden: ['No tienes permiso para esta acción.', 'You do not have permission for this action.'],
    member_limit: ['Se ha alcanzado el límite de participantes.', 'The participant limit has been reached.'],
    rate_limited: ['Demasiadas peticiones. Espera antes de reintentar.', 'Too many requests. Wait before retrying.'],
    not_found: ['La conversación o el contacto ya no están disponibles.', 'The conversation or contact is no longer available.'],
  };
  return values[code]?.[es ? 0 : 1] ?? (es ? 'No se pudo completar la acción. Reintenta; tus datos se conservan.' : 'Could not complete the action. Retry; your data is preserved.');
}
function Initials({ name }: { name: string }) { return <span className="chat-avatar" aria-hidden="true">{name.trim().split(/\s+/).slice(0, 2).map(part => part[0]).join('').toLocaleUpperCase()}</span>; }

export default function MessagingPanel({ language, user, drawerOpen, onDrawerClose, onUnreadActivity }: { language: Language; user: User; drawerOpen: boolean; onDrawerClose: () => void; onUnreadActivity: (unread: boolean) => void }) {
  const es = language === 'es'; const { realtime, state, opened, openDirect } = useCommunications(); const location = useLocation();
  const [tab, setTab] = useState<'notifications' | 'chats' | 'contacts' | 'notes'>('notes'); const [mode, setMode] = useState<'list' | 'create' | 'manage'>('list');
  const [notesOpened, setNotesOpened] = useState(true);
  const [notificationCount, setNotificationCount] = useState(0); const [conversations, setConversations] = useState<Conversation[]>([]);
  const [convCursor, setConvCursor] = useState<string | null>(null); const [selected, setSelected] = useState<string | null>(null);
  const [members, setMembers] = useState<ConversationMember[]>([]); const [contacts, setContacts] = useState<Contact[]>([]);
  const [contactCursor, setContactCursor] = useState<string | null>(null); const [requests, setRequests] = useState<ContactRequest[]>([]);
  const [requestCursor, setRequestCursor] = useState<string | null>(null); const [threads, setThreads] = useState<Record<string, Thread>>({});
  const [drafts, setDrafts] = useState<Record<string, string>>({}); const [query, setQuery] = useState(''); const [error, setError] = useState('');
  const [busy, setBusy] = useState(false); const [sending, setSending] = useState(false); const [loading, setLoading] = useState(true);
  const [wide, setWide] = useState(() => window.matchMedia('(min-width: 1440px)').matches);
  const [compact, setCompact] = useState(() => window.matchMedia('(max-width: 800px)').matches);
  const drawerRef = useRef<HTMLDialogElement>(null);
  const selectedRef = useRef(selected); selectedRef.current = selected;
  const threadsRef = useRef(threads); threadsRef.current = threads;
  const draftsRef = useRef(drafts); draftsRef.current = drafts;
  const activeRef = useRef(true); const initialFetch = useRef(new Set<string>()); const dirtyThreads = useRef(new Set<string>());
  const sendingAttempt = useRef<Record<string, { key: string; id: string }>>({});
  const listScroll = useRef<HTMLDivElement>(null); const listOffset = useRef(0);
  const detailGeneration = useRef(0);
  const conversation = conversations.find(item => item.id === selected);
  const directRoute = location.pathname === '/mensajes'; const drawerMode = !wide && !compact && !directRoute;
  const panelVisible = wide || directRoute || (drawerMode && drawerOpen);
  const messagesVisible = panelVisible && tab === 'chats' && mode === 'list' && !!selected;
  const upsert = useCallback((item: Conversation) => setConversations(current => current.some(value => value.id === item.id) ? current.map(value => value.id === item.id ? item : value) : [...current, item]), []);
  useEffect(() => {
    const desktop = window.matchMedia('(min-width: 1440px)'); const mobile = window.matchMedia('(max-width: 800px)');
    const update = () => { setWide(desktop.matches); setCompact(mobile.matches); };
    desktop.addEventListener('change', update); mobile.addEventListener('change', update);
    return () => { desktop.removeEventListener('change', update); mobile.removeEventListener('change', update); };
  }, []);
  useEffect(() => {
    const dialog = drawerRef.current; if (!dialog) return;
    if (drawerMode && drawerOpen) { if (!dialog.open) dialog.showModal(); }
    else if (dialog.open) dialog.close();
  }, [drawerMode, drawerOpen]);
  useEffect(() => { if (!drawerMode && drawerOpen) onDrawerClose(); }, [drawerMode, drawerOpen, onDrawerClose]);
  useEffect(() => { activeRef.current = true; return () => { activeRef.current = false; detailGeneration.current++; }; }, []);
  const loadConversations = useCallback(async () => {
    try { const page = await api.conversations(); if (!activeRef.current) return; setConversations(page.conversations); setConvCursor(page.next_cursor); }
    catch (cause) { if (activeRef.current) setError(errorText(cause, es)); } finally { if (activeRef.current) setLoading(false); }
  }, [es]);
  const loadContacts = useCallback(async () => {
    try { const page = await api.contacts(); if (!activeRef.current) return; setContacts(page.contacts); setContactCursor(page.next_cursor); }
    catch (cause) { if (activeRef.current) setError(errorText(cause, es)); }
  }, [es]);
  const loadRequests = useCallback(async () => {
    try { const page = await api.contactRequests(); if (!activeRef.current) return; setRequests(page.requests); setRequestCursor(page.next_cursor); }
    catch (cause) { if (activeRef.current) setError(errorText(cause, es)); }
  }, [es]);
  const refreshDetail = useCallback(async (id: string) => {
    try {
      const data = await api.conversation(id); if (!activeRef.current) return;
      upsert(data.conversation); if (selectedRef.current === id) setMembers(data.members);
    } catch (cause) {
      if (!activeRef.current) return;
      if (cause instanceof ApiError && (cause.status === 403 || cause.status === 404)) {
        setConversations(current => current.filter(item => item.id !== id));
        setThreads(current => { const next = { ...current }; delete next[id]; return next; });
        initialFetch.current.delete(id);
        if (selectedRef.current === id) { setSelected(null); setMode('list'); setMembers([]); }
      }
      setError(errorText(cause, es)); throw cause;
    }
  }, [upsert, es]);
  const syncMessages = useCallback(async function synchronizeThread(id: string): Promise<void> {
    if (initialFetch.current.has(id)) { dirtyThreads.current.add(id); return; }
    initialFetch.current.add(id);
    try {
      const thread = threadsRef.current[id] ?? emptyThread();
      let after = syncCursor(thread);
      const incremental = after !== undefined;
      const seen = new Set<string>(); let first = true;
      do {
        if (after && seen.has(after)) throw new Error('Repeated message cursor');
        if (after) seen.add(after);
        const page = await api.messages(id, after ? { after } : undefined);
        if (!activeRef.current) return;
        setThreads(current => {
          const existing = current[id] ?? emptyThread();
          return { ...current, [id]: { messages: mergeMessages(existing.messages, page.messages), before: !incremental && first ? page.next_cursor : existing.before, loaded: true } };
        });
        // A latest-page snapshot's cursor points backwards; only incremental pages continue forward.
        after = incremental ? page.next_cursor ?? undefined : undefined; first = false;
      } while (after);
    } catch (cause) { if (activeRef.current) setError(errorText(cause, es)); }
    finally { initialFetch.current.delete(id); if (dirtyThreads.current.delete(id) && activeRef.current) await synchronizeThread(id); }
  }, [es]);
  useEffect(() => {
    const unsubscribers = [realtime.subscribe('conversations', async () => { await loadConversations(); const id = selectedRef.current; if (id) { await refreshDetail(id); await syncMessages(id); } }), realtime.subscribe('contacts', loadContacts), realtime.subscribe('contact_requests', loadRequests)];
    const off = realtime.onChanges(async changes => {
      for (const change of changes) {
        try { await refreshDetail(change.conversation_id); if (selectedRef.current === change.conversation_id) await syncMessages(change.conversation_id); } catch { /* An inaccessible thread has already been removed. */ }
      }
    });
    return () => { unsubscribers.forEach(unsubscribe => unsubscribe()); off(); };
  }, [realtime, loadConversations, loadContacts, loadRequests, refreshDetail, syncMessages]);
  useEffect(() => {
    if (!opened) return;
    upsert(opened); setSelected(opened.id); setTab('chats'); setMode('list'); setError('');
  }, [opened, upsert]);
  useEffect(() => {
    if (!selected) return;
    const generation = ++detailGeneration.current;
    void (async () => { try { await refreshDetail(selected); if (generation === detailGeneration.current) await syncMessages(selected); } catch { /* Error is displayed by the shared detail loader. */ } })();
  }, [selected, refreshDetail, syncMessages]);
  useEffect(() => { if (panelVisible && tab === 'chats' && !selected && listScroll.current) listScroll.current.scrollTop = listOffset.current; }, [panelVisible, tab, selected, mode]);
  const action = async (run: () => Promise<unknown>) => {
    if (busy) return; setBusy(true); setError('');
    try { await run(); return true; } catch (cause) { setError(errorText(cause, es)); return false; } finally { if (activeRef.current) setBusy(false); }
  };
  const moreConversations = () => action(async () => { const page = await api.conversations(convCursor); setConversations(current => [...new Map([...current, ...page.conversations].map(item => [item.id, item])).values()]); setConvCursor(page.next_cursor); });
  const send = async () => {
    if (!selected || !conversation?.can_send || sending) return;
    const id = selected; const body = (drafts[id] ?? '').trim(); if (!body || body.length > 4000) return;
    const attempt = requestKey(sendingAttempt.current[id], body, () => crypto.randomUUID()); sendingAttempt.current[id] = attempt;
    setSending(true); setError('');
    try {
      const { message } = await api.sendMessage(id, body, attempt.id);
      if (!activeRef.current) return;
      setThreads(current => { const thread = current[id] ?? emptyThread(); return { ...current, [id]: { ...thread, loaded: true, messages: mergeMessages(thread.messages, [message]) } }; });
      if ((draftsRef.current[id] ?? '').trim() === body) setDrafts(current => ({ ...current, [id]: '' }));
      delete sendingAttempt.current[id]; await refreshDetail(id);
    } catch (cause) { if (activeRef.current) setError(errorText(cause, es)); }
    finally { if (activeRef.current) setSending(false); }
  };
  const read = useCallback(async (id: string, sequence: string) => {
    try { const result = await api.readConversation(id, sequence); if (!activeRef.current) return; setConversations(current => current.map(item => item.id === id ? { ...item, ...result } : item)); }
    catch (cause) { if (activeRef.current) setError(errorText(cause, es)); throw cause; }
  }, [es]);
  const moreMessages = () => action(async () => {
    if (!selected) return; const id = selected; const before = threads[id]?.before; if (!before) return;
    const page = await api.messages(id, { before });
    setThreads(current => ({ ...current, [id]: { messages: mergeMessages(current[id]?.messages ?? [], page.messages), before: page.next_cursor, loaded: true } }));
  });
  const onContactChange = () => { realtime.refresh('contacts'); realtime.refresh('contact_requests'); realtime.refresh('conversations'); };
  const unreadChats = conversations.reduce((sum, item) => sum + item.unread_count, 0);
  const hasUnreadActivity = notificationCount > 0 || unreadChats > 0;
  useEffect(() => { onUnreadActivity(hasUnreadActivity); }, [hasUnreadActivity, onUnreadActivity]);
  const changeTab = (value: typeof tab) => { setTab(value); setError(''); if (value === 'notes') setNotesOpened(true); if (value === 'contacts') { void loadContacts(); void loadRequests(); } };
  const panel = <aside className={`communications-panel ${panelVisible ? 'is-visible' : ''}`} aria-label={es ? 'Comunicaciones' : 'Communications'}>
    {directRoute && !wide && <Link className="text-link communications-back" to="/">{es ? 'Volver al inicio' : 'Back to home'}</Link>}
    <div className="communications-tabs" role="tablist" aria-label={es ? 'Comunicaciones' : 'Communications'} onKeyDown={event => { if (event.key === 'ArrowLeft' || event.key === 'ArrowRight') { event.preventDefault(); const tabs = ['notes', 'notifications', 'chats', 'contacts'] as const; const index = tabs.indexOf(tab); const next = tabs[(index + (event.key === 'ArrowRight' ? 1 : tabs.length - 1)) % tabs.length]; changeTab(next); document.getElementById(`${next}-tab`)?.focus(); } }}>
      <button id="notes-tab" role="tab" type="button" title={es ? 'Notas' : 'Notes'} aria-label={es ? 'Notas personales' : 'Personal notes'} aria-selected={tab === 'notes'} aria-controls="communications-notes" tabIndex={tab === 'notes' ? 0 : -1} onClick={() => changeTab('notes')}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M5 3.5h14v17H5zM8 8h8M8 12h8M8 16h5" /></svg></button>
      <button id="notifications-tab" role="tab" type="button" title={es ? 'Notificaciones' : 'Notifications'} aria-label={`${es ? 'Notificaciones' : 'Notifications'}, ${notificationCount} ${es ? 'sin leer' : 'unread'}`} aria-selected={tab === 'notifications'} aria-controls="communications-notifications" tabIndex={tab === 'notifications' ? 0 : -1} onClick={() => changeTab('notifications')}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9M10 21h4" /></svg><span className="chat-count">{notificationCount}</span></button>
      <button id="chats-tab" role="tab" type="button" title="Chats" aria-label={`Chats, ${unreadChats} ${es ? 'sin leer' : 'unread'}`} aria-selected={tab === 'chats'} aria-controls="communications-chats" tabIndex={tab === 'chats' ? 0 : -1} onClick={() => changeTab('chats')}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 5h13v10H9l-5 4V5Zm5 4h11v10l-3-2h-3" /></svg><span className="chat-count">{unreadChats}</span></button>
      <button id="contacts-tab" role="tab" type="button" title={es ? 'Contactos' : 'Contacts'} aria-label={`${es ? 'Contactos' : 'Contacts'}${requests.length > 0 ? `, ${requests.length} ${es ? 'solicitudes' : 'requests'}` : ''}`} aria-selected={tab === 'contacts'} aria-controls="communications-contacts" tabIndex={tab === 'contacts' ? 0 : -1} onClick={() => changeTab('contacts')}><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M17 11h6" /></svg></button>
    </div>
    {state !== 'connected' && <p className="connection-state" role="status">{state === 'connecting' ? (es ? 'Conectando…' : 'Connecting…') : (es ? 'Reconectando… Tus borradores se conservan.' : 'Reconnecting… Your drafts are preserved.')}</p>}
    <NotificationCenter language={language} onUnread={setNotificationCount} visible={panelVisible && tab === 'notifications'} />
    <section hidden={tab !== 'chats'} className="communications-section" role="tabpanel" id="communications-chats" aria-labelledby="chats-tab">
      {error && <div className="chat-error" role="alert"><p>{error}</p><button className="text-button" onClick={() => { setError(''); realtime.refreshAll(); }}>{es ? 'Actualizar' : 'Refresh'}</button></div>}
      {mode !== 'list' && <button className="text-button chat-back" onClick={() => { setMode('list'); setError(''); }}>{es ? 'Volver a Chats' : 'Back to Chats'}</button>}
      {mode === 'create' && <CreateConversation language={language} contacts={contacts} busy={busy} action={action} onMoreContacts={contactCursor ? () => action(async () => { const page = await api.contacts(contactCursor); setContacts(current => [...new Map([...current, ...page.contacts].map(item => [item.user_id, item])).values()]); setContactCursor(page.next_cursor); }) : undefined} onDirect={contact => action(() => openDirect(contact.user_id))} onCreated={item => { upsert(item); setSelected(item.id); setMode('list'); }} />}
      {mode === 'manage' && conversation && <ManageConversation language={language} userId={user.id} conversation={conversation} members={members} contacts={contacts} busy={busy} action={action} onReload={() => refreshDetail(conversation.id)} onLeft={() => { setConversations(current => current.filter(item => item.id !== conversation.id)); setSelected(null); setMembers([]); setMode('list'); }} />}
      {mode === 'list' && !selected && <>
        <div className="chat-list-controls"><button className="primary" onClick={() => { setMode('create'); setError(''); }}>{es ? 'Nueva conversación' : 'New conversation'}</button><label><span className="sr-only">{es ? 'Buscar conversaciones' : 'Search conversations'}</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={es ? 'Buscar en tus conversaciones' : 'Search your conversations'} /></label></div>
        {loading && <p role="status">{es ? 'Cargando…' : 'Loading…'}</p>}
        <div ref={listScroll} className="communications-scroll chat-list" onScroll={event => { listOffset.current = event.currentTarget.scrollTop; }}>
          {conversations.filter(item => item.title.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(item => <button className="chat-row" key={item.id} onClick={() => { setSelected(item.id); setError(''); }}><Initials name={item.title} /><span><strong>{item.title}</strong><small>{item.kind === 'group' ? (es ? 'Grupo' : 'Group') : item.kind === 'channel' ? (es ? 'Canal' : 'Channel') : (es ? 'Individual' : 'Direct')}</small><span className="chat-preview">{item.last_message?.body || (es ? 'Sin mensajes' : 'No messages')}</span></span><span className="chat-row-meta">{item.last_message && <time>{new Date(item.last_message.created_at).toLocaleTimeString(es ? 'es-ES' : 'en-GB', { hour: '2-digit', minute: '2-digit' })}</time>}{item.unread_count > 0 && <span className="chat-count">{item.unread_count}</span>}</span></button>)}
          {!loading && !conversations.length && <p>{es ? 'Aún no hay conversaciones. Comienza desde tus contactos.' : 'No conversations yet. Start from your contacts.'}</p>}
          {convCursor && <button className="secondary" disabled={busy} onClick={() => void moreConversations()}>{es ? 'Cargar más' : 'Load more'}</button>}
        </div>
      </>}
      {mode === 'list' && selected && <>
        <button className="text-button chat-back" onClick={() => { setSelected(null); setError(''); }}>{es ? 'Volver a Chats' : 'Back to Chats'}</button>
        {conversation ? <><header className="chat-thread-heading"><Initials name={conversation.title} /><div><h2>{conversation.title}</h2><small>{conversation.kind === 'direct' ? (es ? 'Conversación individual' : 'Direct conversation') : conversation.kind === 'channel' ? (es ? 'Canal' : 'Channel') : (es ? 'Grupo' : 'Group')}</small></div>{conversation.kind !== 'direct' && <button className="text-button" onClick={() => setMode('manage')}>{es ? 'Detalles' : 'Details'}</button>}</header>
          <MessageThread key={selected} id={selected} thread={threads[selected] ?? emptyThread()} members={members} userId={user.id} language={language} visible={messagesVisible} busy={busy} lastRead={conversation.last_read_sequence} onRead={read} onMore={() => void moreMessages()} />
          {conversation.can_send ? <form className="chat-composer" onSubmit={event => { event.preventDefault(); void send(); }}><label className="sr-only" htmlFor="chat-message">{es ? 'Mensaje' : 'Message'}</label><textarea id="chat-message" value={drafts[selected] ?? ''} maxLength={4000} rows={2} onChange={event => setDrafts(current => ({ ...current, [selected]: event.target.value }))} placeholder={es ? 'Escribe un mensaje…' : 'Write a message…'} /><button className="primary" disabled={sending || !(drafts[selected] ?? '').trim()}>{sending ? (es ? 'Enviando…' : 'Sending…') : (es ? 'Enviar' : 'Send')}</button></form> : <p className="chat-read-only">{conversation.kind === 'channel' && conversation.send_disabled_reason === 'channel_read_only' ? (es ? 'Solo los administradores del canal pueden publicar.' : 'Only channel administrators can post.') : conversation.kind === 'channel' ? (es ? 'Canal de solo lectura. Solo sus administradores publican.' : 'Read-only channel. Only its administrators post.') : (es ? 'No puedes enviar mensajes: se necesita un contacto aceptado o un vínculo vigente con el espacio.' : 'You cannot send messages: an accepted contact or active workspace connection is required.')}</p>}
        </> : <p role="status">{es ? 'Cargando conversación…' : 'Loading conversation…'}</p>}
      </>}
    </section>
    <section hidden={tab !== 'contacts'} className="communications-section" role="tabpanel" id="communications-contacts" aria-labelledby="contacts-tab">
      {error && <div className="chat-error" role="alert"><p>{error}</p><button className="text-button" onClick={() => { setError(''); void loadContacts(); void loadRequests(); }}>{es ? 'Actualizar' : 'Refresh'}</button></div>}
      <ContactsView language={language} contacts={contacts} requests={requests} contactCursor={contactCursor} requestCursor={requestCursor} busy={busy} action={action} onChange={onContactChange} onOpen={contact => action(() => openDirect(contact.user_id))} onMoreContacts={() => action(async () => { const page = await api.contacts(contactCursor); setContacts(current => [...new Map([...current, ...page.contacts].map(item => [item.user_id, item])).values()]); setContactCursor(page.next_cursor); })} onMoreRequests={() => action(async () => { const page = await api.contactRequests(requestCursor); setRequests(current => [...new Map([...current, ...page.requests].map(item => [item.id, item])).values()]); setRequestCursor(page.next_cursor); })} />
    </section>
    <section hidden={tab !== 'notes'} className="communications-section" role="tabpanel" id="communications-notes" aria-labelledby="notes-tab">{notesOpened && <PersonalNotesPanel language={language} />}</section>
  </aside>;
  if (!drawerMode) return panel;
  return <dialog id="communications-drawer" ref={drawerRef} className="communications-drawer" aria-labelledby="communications-drawer-title" onCancel={event => { event.preventDefault(); onDrawerClose(); }} onClose={onDrawerClose} onClick={event => { if (event.target === event.currentTarget) onDrawerClose(); }}>
    <header className="communications-drawer-heading"><h2 id="communications-drawer-title">{es ? 'Comunicaciones' : 'Communications'}</h2><button type="button" className="communications-drawer-close" onClick={onDrawerClose} aria-label={es ? 'Cerrar comunicaciones' : 'Close communications'}>{es ? 'Cerrar' : 'Close'}</button></header>
    {panel}
  </dialog>;
}

function MessageThread({ id, thread, members, userId, language, visible, busy, lastRead, onRead, onMore }: { id: string; thread: Thread; members: ConversationMember[]; userId: string; language: Language; visible: boolean; busy: boolean; lastRead: string; onRead: (id: string, sequence: string) => Promise<void>; onMore: () => void }) {
  const es = language === 'es'; const scroll = useRef<HTMLDivElement>(null); const last = useRef<HTMLLIElement>(null);
  const initialized = useRef(false); const reading = useRef(false); const confirmed = useRef(lastRead || '0');
  const sequence = latestSequence(thread.messages);
  const lastSender = thread.messages.at(-1)?.sender_user_id;
  if (BigInt(lastRead || '0') > BigInt(confirmed.current)) confirmed.current = lastRead;
  useEffect(() => { if (visible && thread.loaded && !initialized.current && scroll.current) { scroll.current.scrollTop = scroll.current.scrollHeight; initialized.current = true; } }, [visible, thread.loaded]);
  useEffect(() => {
    const area = scroll.current;
    if (!visible || !initialized.current || !area || sequence === '0') return;
    const nearBottom = area.scrollHeight - area.scrollTop - area.clientHeight < 96;
    if (lastSender === userId || nearBottom) area.scrollTo({ top: area.scrollHeight, behavior: 'smooth' });
  }, [lastSender, sequence, userId, visible]);
  useEffect(() => {
    if (!visible || sequence === '0' || !last.current || !scroll.current) return;
    const mark = () => {
      if (document.hidden || reading.current || BigInt(sequence) <= BigInt(confirmed.current)) return;
      const item = last.current?.getBoundingClientRect(); const area = scroll.current?.getBoundingClientRect();
      if (!item || !area || item.bottom > area.bottom + 1 || item.top < area.top) return;
      reading.current = true;
      void onRead(id, sequence).then(() => { confirmed.current = sequence; }).catch(() => { /* Leave unconfirmed so visibility/retry can confirm later. */ }).finally(() => { reading.current = false; });
    };
    const observer = new IntersectionObserver(mark, { root: scroll.current, threshold: 1 }); observer.observe(last.current);
    document.addEventListener('visibilitychange', mark); mark();
    return () => { observer.disconnect(); document.removeEventListener('visibilitychange', mark); };
  }, [visible, sequence, id, onRead]);
  return <div className="communications-scroll chat-history" ref={scroll} tabIndex={0} aria-label={es ? 'Historial de mensajes' : 'Message history'}>
    {thread.before && <button className="secondary" disabled={busy} onClick={onMore}>{es ? 'Mensajes anteriores' : 'Earlier messages'}</button>}
    {!thread.loaded && <p role="status">{es ? 'Cargando mensajes…' : 'Loading messages…'}</p>}
    {thread.loaded && !thread.messages.length && <p>{es ? 'Todavía no hay mensajes.' : 'No messages yet.'}</p>}
    <ol className="chat-messages">{thread.messages.map((message, index) => <li key={message.id} ref={index === thread.messages.length - 1 ? last : undefined} className={message.sender_user_id === userId ? 'own' : ''}>
      {message.sender_user_id !== userId && <strong>{members.find(member => member.user_id === message.sender_user_id)?.display_name ?? (es ? 'Participante' : 'Participant')}</strong>}
      <p>{message.body}</p><small><time dateTime={message.created_at}>{new Date(message.created_at).toLocaleString(es ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}</time>{message.sender_user_id === userId ? ` · ${es ? 'Enviado' : 'Sent'}` : ''}</small>
    </li>)}</ol>
  </div>;
}

type Action = (run: () => Promise<unknown>) => Promise<boolean | undefined>;
function ContactsView({ language, contacts, requests, contactCursor, requestCursor, busy, action, onChange, onOpen, onMoreContacts, onMoreRequests }: { language: Language; contacts: Contact[]; requests: ContactRequest[]; contactCursor: string | null; requestCursor: string | null; busy: boolean; action: Action; onChange: () => void; onOpen: (contact: Contact) => Promise<unknown>; onMoreContacts: () => Promise<unknown>; onMoreRequests: () => Promise<unknown> }) {
  const es = language === 'es'; const [target, setTarget] = useState(''); const [lookup, setLookup] = useState<{ display_name: string; contact_code: string } | null>(null);
  const [notice, setNotice] = useState(''); const attempt = useRef<{ key: string; id: string } | null>(null); const searchGeneration = useRef(0);
  const request = () => action(async () => {
    const value = target.trim(); const key = value.includes('@') ? value.toLocaleLowerCase() : value.toUpperCase();
    const pending = requestKey(attempt.current, key, () => crypto.randomUUID()); attempt.current = pending;
    await api.requestContact(value.includes('@') ? { email: value } : { contact_code: value }, pending.id);
    setNotice(es ? 'Si corresponde a una cuenta, recibirá tu solicitud. Aún no puedes conversar hasta que acepte.' : 'If it matches an account, they will receive your request. You can chat after they accept.'); onChange();
  });
  const search = () => action(async () => {
    const generation = ++searchGeneration.current; const result = await api.lookupContact(target.trim());
    if (generation !== searchGeneration.current) return;
    setLookup(result.user); setNotice(result.user ? '' : (es ? 'No encontramos ese identificador.' : 'No matching identifier found.'));
  });
  return <div className="communications-scroll contact-view">
    <h2>{es ? 'Contactos' : 'Contacts'}</h2>
    <form className="chat-form" onSubmit={event => { event.preventDefault(); void (target.includes('@') ? request() : search()); }}><label>{es ? 'Correo exacto o identificador público' : 'Exact email or public identifier'}<input value={target} maxLength={320} required autoCapitalize="none" autoComplete="off" onChange={event => { searchGeneration.current++; setTarget(event.target.value); setLookup(null); setNotice(''); }} /></label><button className="primary" disabled={busy || !target.trim()}>{target.includes('@') ? (es ? 'Enviar solicitud' : 'Send request') : (es ? 'Buscar identificador' : 'Find identifier')}</button></form>
    <p className="muted">{es ? 'Solo coincidencias exactas. No hay directorio abierto.' : 'Exact matches only. There is no public directory.'}</p>
    {lookup && <article className="contact-result"><strong>{lookup.display_name}</strong><span>{lookup.contact_code}</span><button className="secondary" disabled={busy} onClick={() => void request()}>{es ? 'Enviar solicitud' : 'Send request'}</button></article>}
    {notice && <p role="status">{notice}</p>}
    <h3>{es ? 'Solicitudes recibidas' : 'Incoming requests'}</h3>
    {requests.map(item => <article key={item.id} className="contact-result"><strong>{item.requester.display_name}</strong><small>{item.requester.contact_code}</small><div className="communication-actions"><button className="primary" disabled={busy} onClick={() => void action(async () => { await api.resolveContact(item.id, 'accept'); onChange(); })}>{es ? 'Aceptar' : 'Accept'}</button><button className="secondary" disabled={busy} onClick={() => void action(async () => { await api.resolveContact(item.id, 'decline'); onChange(); })}>{es ? 'Rechazar' : 'Decline'}</button></div></article>)}
    {!requests.length && <p className="muted">{es ? 'No tienes solicitudes pendientes.' : 'No pending requests.'}</p>}
    {requestCursor && <button className="secondary" disabled={busy} onClick={() => void onMoreRequests()}>{es ? 'Más solicitudes' : 'More requests'}</button>}
    <h3>{es ? 'Tu agenda' : 'Your contacts'}</h3>
    {contacts.map(contact => <article key={contact.user_id} className="contact-result"><strong>{contact.display_name}</strong><small>{contact.contact_code}</small><div className="communication-actions"><button className="secondary" disabled={busy} onClick={() => void onOpen(contact)}>{es ? 'Mensaje' : 'Message'}</button><button className="text-button danger-text" disabled={busy} onClick={() => { if (window.confirm(es ? `¿Retirar a ${contact.display_name} de tus contactos? El historial se conserva.` : `Remove ${contact.display_name} from contacts? History is preserved.`)) void action(async () => { await api.removeContact(contact.user_id); onChange(); }); }}>{es ? 'Retirar contacto' : 'Remove contact'}</button></div></article>)}
    {!contacts.length && <p className="muted">{es ? 'Tus contactos aparecerán al aceptar una solicitud.' : 'Contacts appear after a request is accepted.'}</p>}
    {contactCursor && <button className="secondary" disabled={busy} onClick={() => void onMoreContacts()}>{es ? 'Más contactos' : 'More contacts'}</button>}
  </div>;
}
function ContactPicker({ contacts, selected, onChange, disabled, language }: { contacts: Contact[]; selected: string[]; onChange: (ids: string[]) => void; disabled: boolean; language: Language }) {
  const [query, setQuery] = useState(''); const es = language === 'es';
  return <fieldset className="contact-picker" disabled={disabled}><legend>{es ? 'Seleccionar contactos' : 'Select contacts'}</legend><label><span className="sr-only">{es ? 'Buscar en tus contactos' : 'Search your contacts'}</span><input type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={es ? 'Buscar en tu agenda' : 'Search your contacts'} /></label>{contacts.filter(item => item.display_name.toLocaleLowerCase().includes(query.toLocaleLowerCase())).map(item => <label className="contact-choice" key={item.user_id}><input type="checkbox" checked={selected.includes(item.user_id)} onChange={event => onChange(event.target.checked ? [...selected, item.user_id] : selected.filter(id => id !== item.user_id))} /><span>{item.display_name}<small>{item.contact_code}</small></span></label>)}</fieldset>;
}
function CreateConversation({ language, contacts, busy, action, onMoreContacts, onDirect, onCreated }: { language: Language; contacts: Contact[]; busy: boolean; action: Action; onMoreContacts?: () => Promise<unknown>; onDirect: (contact: Contact) => Promise<unknown>; onCreated: (item: Conversation) => void }) {
  const es = language === 'es'; const [kind, setKind] = useState<'direct' | 'group' | 'channel'>('direct'); const [title, setTitle] = useState(''); const [selected, setSelected] = useState<string[]>([]); const attempt = useRef<{ key: string; id: string } | null>(null);
  return <div className="communications-scroll"><h2>{es ? 'Nueva conversación' : 'New conversation'}</h2><label className="chat-type">{es ? 'Tipo' : 'Type'}<select value={kind} onChange={event => setKind(event.target.value as typeof kind)}><option value="direct">{es ? 'Individual' : 'Direct'}</option><option value="group">{es ? 'Grupo' : 'Group'}</option><option value="channel">{es ? 'Canal' : 'Channel'}</option></select></label>
    {kind === 'direct' ? <div className="stack">{contacts.map(contact => <button className="chat-row" key={contact.user_id} disabled={busy} onClick={() => void onDirect(contact)}><Initials name={contact.display_name} /><strong>{contact.display_name}</strong></button>)}{!contacts.length && <p>{es ? 'Añade y acepta contactos para conversar.' : 'Add and accept contacts to start a conversation.'}</p>}</div> : <form className="chat-form" onSubmit={event => { event.preventDefault(); void action(async () => {
      const body = { kind, title: title.trim(), member_user_ids: [...selected].sort() }; const pending = requestKey(attempt.current, JSON.stringify(body), () => crypto.randomUUID()); attempt.current = pending;
      const result = await api.createConversation({ ...body, client_request_id: pending.id }); onCreated(result.conversation);
    }); }}><label>{es ? 'Nombre' : 'Name'}<input value={title} onChange={event => setTitle(event.target.value)} maxLength={200} required /></label><ContactPicker contacts={contacts} selected={selected} onChange={setSelected} disabled={busy} language={language} />
      {kind === 'channel' && <p className="muted">{es ? 'Tú administras el canal. Solo los administradores publican; los demás leen el mismo historial.' : 'You administer the channel. Only administrators post; other members read the same history.'}</p>}
      <button className="primary" disabled={busy || !title.trim()}>{es ? 'Crear' : 'Create'}</button></form>}
    {onMoreContacts && <button className="secondary" disabled={busy} onClick={() => void onMoreContacts()}>{es ? 'Cargar más contactos' : 'Load more contacts'}</button>}
  </div>;
}
function ManageConversation({ language, userId, conversation, members, contacts, busy, action, onReload, onLeft }: { language: Language; userId: string; conversation: Conversation; members: ConversationMember[]; contacts: Contact[]; busy: boolean; action: Action; onReload: () => Promise<void>; onLeft: () => void }) {
  const es = language === 'es'; const [title, setTitle] = useState(conversation.title); const [selected, setSelected] = useState<string[]>([]); const admin = conversation.role === 'admin';
  const update = (run: () => Promise<unknown>) => action(async () => { await run(); await onReload(); });
  return <div className="communications-scroll"><h2>{es ? 'Detalles de la conversación' : 'Conversation details'}</h2>
    {admin && <form className="chat-form" onSubmit={event => { event.preventDefault(); void update(() => api.renameConversation(conversation.id, title.trim())); }}><label>{es ? 'Nombre' : 'Name'}<input value={title} onChange={event => setTitle(event.target.value)} maxLength={200} required /></label><button className="secondary" disabled={busy || !title.trim()}>{es ? 'Guardar nombre' : 'Save name'}</button></form>}
    <h3>{es ? 'Participantes' : 'Participants'}</h3>
    {members.filter(item => item.status === 'active').map(member => <article key={member.user_id} className="contact-result"><strong>{member.display_name}{member.user_id === userId ? (es ? ' (tú)' : ' (you)') : ''}</strong><small>{member.contact_code}</small>{admin ? <><label>{es ? 'Rol' : 'Role'}<select value={member.role} disabled={busy} onChange={event => void update(() => api.changeConversationRole(conversation.id, member, event.target.value as 'admin' | 'member'))}><option value="admin">{es ? 'Administrador' : 'Administrator'}</option><option value="member">{es ? 'Miembro' : 'Member'}</option></select></label>{member.user_id !== userId && <button className="text-button danger-text" disabled={busy} onClick={() => { if (window.confirm(es ? `¿Retirar a ${member.display_name}?` : `Remove ${member.display_name}?`)) void update(() => api.removeConversationMember(conversation.id, member.user_id)); }}>{es ? 'Retirar' : 'Remove'}</button>}</> : <span>{member.role === 'admin' ? (es ? 'Administrador' : 'Administrator') : (es ? 'Miembro' : 'Member')}</span>}</article>)}
    {admin && <form className="chat-form" onSubmit={event => { event.preventDefault(); void update(async () => { await api.addConversationMembers(conversation.id, selected); setSelected([]); }); }}><ContactPicker contacts={contacts.filter(item => !members.some(member => member.user_id === item.user_id && member.status === 'active'))} selected={selected} onChange={setSelected} disabled={busy} language={language} /><button className="secondary" disabled={busy || !selected.length}>{es ? 'Añadir participantes' : 'Add participants'}</button></form>}
    <button className="secondary danger-text" disabled={busy} onClick={() => { if (window.confirm(es ? '¿Salir de esta conversación?' : 'Leave this conversation?')) void action(async () => { await api.leaveConversation(conversation.id); onLeft(); }); }}>{es ? 'Salir de la conversación' : 'Leave conversation'}</button>
  </div>;
}
