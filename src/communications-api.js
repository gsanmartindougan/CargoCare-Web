import {sameId} from './api.js';

export const conversationsPath='/v1/conversations';
export const conversationPath=id=>`${conversationsPath}/${encodeURIComponent(id)}`;
export const notificationsPath='/v1/notifications';
export const requestsPath='/v1/contact-requests';
export const pushPath='/v1/push/subscriptions';
export const communicationsKey=(token,...parts)=>['communications',token,...parts];
export const incomingInvitationsKey=token=>['workspace-incoming',token];

export const conversationTitleLimit=200;
export function validConversationTitle(title) {
  const text=title.trim();
  return !!text && !text.includes('\0') && [...text].length<=conversationTitleLimit;
}

export function messagePage(id,direction,cursor) {
  const params=new URLSearchParams({limit:'50'});
  if (cursor) params.set(direction,cursor);
  return `${conversationPath(id)}/messages?${params}`;
}

export function mergeMessages(...pages) {
  const bySequence=new Map(pages.flat().map(message=>[message.sequence,message]));
  return [...bySequence.values()].sort((a,b)=>a.sequence.length-b.sequence.length || a.sequence.localeCompare(b.sequence));
}

export function realtimeTargets(event,thread) {
  const targets=new Set();
  if (event?.v!==1) return targets;
  if (event.type==='ready') return new Set(['conversations','contacts','notifications',...(thread ? ['thread'] : [])]);
  if (event.type!=='invalidate') return targets;
  for (const scope of ['conversations','contacts','notifications']) {
    if (event.scopes?.includes(scope)) targets.add(scope);
  }
  if (event.changes?.length) targets.add('conversations');
  if (thread && (event.scopes?.includes('conversations') || event.changes?.some(change=>sameId(change.conversation_id,thread)))) targets.add('thread');
  return targets;
}

export function invalidateRealtime(client,token,event) {
  const targets=realtimeTargets(event);
  const requests=event?.v===1&&event.type==='invalidate'&&event.scopes?.includes('contact_requests');
  return client.invalidateQueries({predicate:({queryKey:[domain,owner,scope,id]})=>{
    if(owner!==token)return false;
    if(domain==='workspace-incoming')return targets.has('notifications');
    if(domain!=='communications')return false;
    if(scope==='thread')return realtimeTargets(event,id).has('thread');
    return targets.has(scope)||(scope==='contacts'&&id==='incoming'&&requests);
  }});
}
