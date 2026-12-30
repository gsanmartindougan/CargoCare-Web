import {pagePath} from './api.js';

export function resultRequest(path,task,target,eventType,note,requestId,now) {
  return {url:`${path}/events`,body:{event_type:eventType,note,expected_task_revision:task.revision,
    performed_at:target?.performed_at||now,client_request_id:requestId,
    instruction_version_id:target ? target.instruction_version_id??null : task.instruction_version_id??null,
    supersedes_event_id:task.head_event_id??null,corrects_event_id:target?.id??null}};
}

export function noteRequest(note,action,body,requestId) {
  return {kind:action==='reply'?'comment':note.kind,body,task_id:note.task_id,client_request_id:requestId,
    [action==='reply'?'reply_to_note_id':'supersedes_note_id']:note.id};
}

export function taskNotesPage(path,taskId,cursor) {
  return `${pagePath(path,cursor,20)}&${new URLSearchParams({task_id:taskId})}`;
}

export function incidentActions(incident) {
  if (incident.status==='resolved') return incident.can_manage?['reopen']:[];
  return [...(incident.can_manage?['assign',...(incident.assigned_membership_id?['unassign']:[])]:[]),
    ...(incident.can_update?[...(incident.status==='open'?['start']:[]),'resolve']:[])];
}
