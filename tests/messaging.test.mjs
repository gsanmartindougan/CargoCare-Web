import assert from 'node:assert/strict';
import { test } from 'node:test';
import { mkdtempSync, readFileSync, writeFileSync, symlinkSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { MemoryRouter } from 'react-router-dom';

// Compile the real client modules with the already installed compiler; no extra test runtime.
const directory = mkdtempSync(join(tmpdir(), 'cargocare-web-test-'));
symlinkSync(resolve('node_modules'), join(directory, 'node_modules'), 'dir');
const compiled = new Set();
function compile(name) {
  if (compiled.has(name)) return;
  compiled.add(name);
  let code = readFileSync(join('node_modules/.tmp/messaging-tests', `${name}.js`), 'utf8').replaceAll('import.meta.env.VITE_API_URL', "''");
  code = code.replace(/import ['"]\.\/[^'"]+\.css['"];?/g, '');
  code = code.replace(/from ['"]\.\/([^'"]+)['"]/g, (_, dependency) => { compile(dependency); return `from './${dependency}.mjs'`; });
  writeFileSync(join(directory, `${name}.mjs`), code);
}
compile('message-state'); compile('realtime'); compile('MessagingPanel'); compile('CommunicationsContext'); compile('ContactCode');
const { mergeMessages, latestSequence, requestKey, syncCursor } = await import(pathToFileURL(join(directory, 'message-state.mjs')));
const { RealtimeClient } = await import(pathToFileURL(join(directory, 'realtime.mjs')));
const { default: MessagingPanel } = await import(pathToFileURL(join(directory, 'MessagingPanel.mjs')));
const { CommunicationsProvider } = await import(pathToFileURL(join(directory, 'CommunicationsContext.mjs')));
const { default: ContactCode } = await import(pathToFileURL(join(directory, 'ContactCode.mjs')));
process.on('exit', () => rmSync(directory, { recursive: true, force: true }));
const tick = () => new Promise(resolve => setImmediate(resolve));
const wait = ms => new Promise(resolve => setTimeout(resolve, ms));

test('message replay merges by ID and orders decimal sequences beyond JS safe integers', () => {
  const old = { id: '1', sequence: '9007199254740992', body: 'old' };
  const next = { id: '2', sequence: '9007199254740993', body: 'new' };
  const result = mergeMessages([next, old], [{ ...old, body: 'confirmed' }, next]);
  assert.deepEqual(result.map(item => item.id), ['1', '2']);
  assert.equal(result[0].body, 'confirmed'); assert.equal(latestSequence(result), next.sequence);
  assert.equal(latestSequence([]), '0');
  assert.equal(syncCursor({ loaded: true, messages: [] }), undefined);
  assert.equal(syncCursor({ loaded: true, messages: result }), next.sequence);
});
test('failed identical sends retain UUID; changed content gets a fresh attempt', () => {
  let count = 0; const uuid = () => String(++count);
  const first = requestKey(null, 'same message', uuid);
  assert.equal(requestKey(first, 'same message', uuid), first);
  assert.notEqual(requestKey(first, 'changed message', uuid).id, first.id);
});

function environment() {
  const browser = new EventTarget(); browser.location = { href: 'https://care.example/' }; browser.matchMedia = () => ({ matches: false });
  globalThis.window = browser;
  const document = new EventTarget(); document.hidden = false; globalThis.document = document;
  const sockets = [];
  class Socket {
    static CLOSED = 3; static CLOSING = 2;
    constructor(url) { this.url = url; this.readyState = 0; this.sent = []; sockets.push(this); }
    send(value) { this.sent.push(JSON.parse(value)); }
    open() { this.readyState = 1; this.onopen?.(); }
    message(value) { this.onmessage?.({ data: typeof value === 'string' ? value : JSON.stringify(value) }); }
    close(code = 1000) { this.readyState = 3; this.onclose?.({ code }); }
  }
  globalThis.WebSocket = Socket;
  return { browser, document, sockets };
}
test('one authenticated socket, ready snapshot, dirty resync and coalesced hints without exposing ticket in URL', async () => {
  const { sockets } = environment(); let calls = 0; let release;
  const client = new RealtimeClient(async () => ({ ticket: 'single-use-secret' }), 'wss://care.example/v1/realtime');
  client.subscribe('notifications', async () => { calls++; if (calls === 1) await new Promise(resolve => { release = resolve; }); });
  let batches = [];
  client.onChanges(async changes => { batches.push(changes); });
  client.start(); client.start(); await tick(); assert.equal(sockets.length, 1); assert.equal(calls, 0);
  sockets[0].open(); assert.deepEqual(sockets[0].sent, [{ type: 'authenticate', ticket: 'single-use-secret' }]);
  assert.equal(sockets[0].url.includes('secret'), false);
  sockets[0].message({ v: 1, type: 'ready' }); await tick(); assert.equal(calls, 1);
  sockets[0].message({ v: 1, type: 'invalidate', scopes: ['notifications'], changes: [] });
  release(); await tick(); assert.equal(calls, 2, 'invalidation during snapshot triggers another snapshot');
  for (const through_sequence of ['7', '8', '9']) sockets[0].message({ v: 1, type: 'invalidate', scopes: ['conversations'], changes: [{ conversation_id: '12', through_sequence }] });
  await wait(130); assert.equal(batches.length, 1); assert.deepEqual(batches[0], [{ conversation_id: '12', through_sequence: '9' }]);
  sockets[0].message('{broken'); sockets[0].message({ v: 2, type: 'ready' }); sockets[0].message({ v: 1, type: 'unknown', scopes: ['notifications'] });
  await tick(); assert.equal(calls, 2);
  client.stop(); assert.equal(sockets[0].readyState, 3);
});
test('429 Retry-After survives foreground events and stop prevents further tickets', async () => {
  const { document } = environment(); let tickets = 0;
  const client = new RealtimeClient(async () => { tickets++; throw { status: 429, retryAfterMs: 1000 }; }, 'wss://care.example/v1/realtime');
  client.start(); await tick(); assert.equal(tickets, 1);
  document.dispatchEvent(new Event('visibilitychange')); await wait(30); assert.equal(tickets, 1);
  client.stop(); await wait(30); assert.equal(tickets, 1);
});
test('foreground cannot mint concurrent tickets and unauthorized tickets do not reconnect', async () => {
  const { document, sockets } = environment(); let tickets = 0; let release;
  const client = new RealtimeClient(() => { tickets++; return new Promise(resolve => { release = resolve; }); }, 'wss://care.example/v1/realtime');
  client.start(); document.dispatchEvent(new Event('visibilitychange')); assert.equal(tickets, 1);
  release({ ticket: 'ephemeral' }); await tick(); assert.equal(sockets.length, 1); client.stop();
  const unauthorized = new RealtimeClient(async () => { tickets++; throw { status: 401 }; }, 'wss://care.example/v1/realtime');
  unauthorized.start(); await wait(40); assert.equal(tickets, 2); unauthorized.stop();
});
test('React panel renders accessible separate tabs and public identifier is escaped', () => {
  environment();
  const user = { id: '1', display_name: 'Test', email: 'test@example.com', locale: 'es', timezone: 'UTC', email_verified_at: '2026-01-01', contact_code: 'SAFE123' };
  const render = language => renderToStaticMarkup(React.createElement(MemoryRouter, { initialEntries: ['/mensajes'] }, React.createElement(CommunicationsProvider, null, React.createElement(MessagingPanel, { language, user }))));
  const es = render('es'); const en = render('en');
  assert.match(es, /role="tablist"/); assert.match(es, /id="notifications-tab"[^>]*aria-selected="true"/); assert.match(es, /id="chats-tab"[^>]*aria-selected="false"/);
  assert.match(es, /aria-controls="communications-chats"/); assert.match(es, /Volver al inicio/); assert.match(en, /New conversation/);
  const identifier = renderToStaticMarkup(React.createElement(ContactCode, { language: 'es', code: '<script>alert(1)</script>' }));
  assert.equal(identifier.includes('<script>'), false); assert.match(identifier, /&lt;script&gt;/);
});
