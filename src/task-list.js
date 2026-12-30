import {api,pagePath,sameId,taskRequest} from './api.js';
import {taskDayBoundary} from './task-dates.js';

export const taskFilters={all:'Todas',pending:'Pendientes',completed:'Completadas',not_done:'No realizadas',cancelled:'Canceladas'};
export const taskAssignees=task=>task.subject_id?(task.assigned_membership_ids||[task.assigned_membership_id].filter(Boolean)):(task.assigned_user_ids||[]);

export function taskListRequest({space,project,view,zone}) {
  const from=taskDayBoundary(view.from,zone);
  const to=taskDayBoundary(view.to,zone,true);
  const params=new URLSearchParams();
  if(from)params.set('from',from);
  if(to)params.set('to',to);
  const status=Object.hasOwn(taskFilters,view.filter)&&view.filter!=='all'?view.filter:'';
  const relation=['mine','created','both'].includes(view.relation)?view.relation:'';
  // The workspace endpoint applies these flags only to project rows; the personal endpoint ignores them.
  if(space) {
    if(status)params.set('status',status);
    if(relation==='mine'||relation==='both')params.set('mine','true');
    if(relation==='created'||relation==='both')params.set('created_by_me','true');
  }
  const path=taskRequest(space?.id,project);
  return {path:params.size?`${path}?${params}`:path,status,relation,empty:Boolean(from&&to&&from>=to)};
}

export function matchesTask(task,{status,relation},space,account) {
  if(status&&status!==task.status)return false;
  if(!relation)return true;
  const actor=task.subject_id?space?.membership_id:account?.id;
  const assigned=taskAssignees(task).some(id=>sameId(id,actor));
  const created=sameId(task.subject_id?task.created_by_membership_id:task.created_by_user_id,actor);
  return relation==='mine'?assigned:relation==='created'?created:assigned||created;
}

export async function fetchTaskPage(request,cursor,space,account,auth) {
  if(request.empty)return {tasks:[],next_cursor:null};
  if(!request.status&&!request.relation)return api(pagePath(request.path,cursor),auth);
  const visited=new Set();
  async function findPage(after) {
    do {
      if(visited.has(after))throw new Error('El servidor devolvió una página repetida.');
      visited.add(after);
      const page=await api(pagePath(request.path,after),auth);
      const tasks=page.tasks.filter(task=>matchesTask(task,request,space,account));
      if(tasks.length)return {tasks,after,next:page.next_cursor};
      after=page.next_cursor;
    } while(after);
    return {tasks:[],after:null,next:null};
  }
  const first=await findPage(cursor);
  // Retain the opaque cursor of the next matching page, not the cursor of a skipped page.
  const next=first.next?await findPage(first.next):null;
  return {tasks:first.tasks,next_cursor:next?.after??null};
}
