import test from 'node:test';
import assert from 'node:assert/strict';
import {resultRequest,noteRequest,incidentActions,taskNotesPage} from './task-history-api.js';

const path='/v1/workspaces/1/subjects/2/tasks/3';
const task={id:'3',revision:4,head_event_id:'45',instruction_version_id:'2'};
test('correction appends to the head but targets the selected historical result',()=>{
  const {url,body}=resultRequest(path,task,{id:'41',performed_at:'2025-01-02T03:04:05Z',instruction_version_id:null},'not_done','Motivo','request','now');
  assert.equal(url,`${path}/events`);
  assert.deepEqual(body,{event_type:'not_done',note:'Motivo',expected_task_revision:4,performed_at:'2025-01-02T03:04:05Z',client_request_id:'request',instruction_version_id:null,supersedes_event_id:'45',corrects_event_id:'41'});
});
test('note revisions preserve kind but replies are comments, filtered to task across pages',()=>{
  const note={id:'91',kind:'incident',task_id:'3'};
  assert.deepEqual(noteRequest(note,'reply','Respuesta','request'),{kind:'comment',body:'Respuesta',task_id:'3',reply_to_note_id:'91',client_request_id:'request'});
  assert.deepEqual(noteRequest(note,'correct','Corrección','request'),{kind:'incident',body:'Corrección',task_id:'3',supersedes_note_id:'91',client_request_id:'request'});
  const url=new URL(taskNotesPage('/notes','3','next'),'http://fixture');
  assert.deepEqual(Object.fromEntries(url.searchParams),{limit:'20',after:'next',task_id:'3'});
});
test('only backend-authorized incident transitions are offered',()=>{
  assert.deepEqual(incidentActions({status:'open',can_update:true}),['start','resolve']);
  assert.deepEqual(incidentActions({status:'in_progress',can_manage:true,can_update:true,assigned_membership_id:'7'}),['assign','unassign','resolve']);
  assert.deepEqual(incidentActions({status:'resolved',can_manage:true}),['reopen']);
  assert.deepEqual(incidentActions({status:'resolved',can_update:true}),[]);
});
