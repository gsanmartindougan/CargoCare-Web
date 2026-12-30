import assert from 'node:assert/strict';
import { test } from 'node:test';
import { taskRequest, taskPayload } from '../src/api.js';

test('una tarea de proyecto usa el proyecto y sus identificadores de pertenencia',()=>{
  assert.equal(taskRequest('22','91','73'), '/v1/workspaces/22/subjects/91/tasks/73');
  assert.deepEqual(taskPayload({title:' Alta ',description:'',start:'2026-12-29T15:00:00Z',end:null,assignees:['701'],project:'91',revision:4}),{title:'Alta',description:'',scheduled_start:'2026-12-29T15:00:00Z',scheduled_end:null,assigned_membership_ids:['701'],expected_revision:4});
});
test('las tareas de espacio usan IDs de cuenta, sin sobrescribir el proyecto',()=>{
  assert.equal(taskRequest('22','','73'), '/v1/workspaces/22/tasks/73');
  assert.deepEqual(taskPayload({title:'Alta',description:'',start:'2026-12-29T15:00:00Z',end:null,assignees:['41'],project:''}).assigned_user_ids,['41']);
});
