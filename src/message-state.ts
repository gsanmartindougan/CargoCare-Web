import type { Message } from './api';

export function mergeMessages(current: Message[], incoming: Message[]) {
  const messages = new Map(current.map(item => [item.id, item]));
  for (const item of incoming) messages.set(item.id, item);
  return [...messages.values()].sort((a, b) => BigInt(a.sequence) < BigInt(b.sequence) ? -1 : BigInt(a.sequence) > BigInt(b.sequence) ? 1 : 0);
}
export function latestSequence(messages: Message[]) { return messages.at(-1)?.sequence ?? '0'; }
export function syncCursor(thread: { loaded: boolean; messages: Message[] }) {
  return thread.loaded && thread.messages.length ? latestSequence(thread.messages) : undefined;
}
export function requestKey(previous: { key: string; id: string } | null, key: string, randomUUID: () => string) {
  return previous?.key === key ? previous : { key, id: randomUUID() };
}
