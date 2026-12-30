import {useState} from 'react';
import {useInfiniteQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {api,pagePath,projectPath,sameId,taskRequest} from './api.js';
import {Icon} from './icons.jsx';
import {LinkedTaskNotes,ResultHistory} from './task-history.jsx';
import {resultRequest} from './task-history-api.js';

function ActivityButton({icon,label,onClick,danger}) {
  return <button type="button" className={`icon-button task-icon${danger?' danger-button':''}`} title={label} aria-label={label} onClick={onClick}><Icon name={icon}/></button>;
}

function localNow() {
  const now=new Date();
  return new Date(now.getTime()-now.getTimezoneOffset()*60_000).toISOString().slice(0,16);
}

const linkedNoteActions=['comment','incident','observation'];
const actions={
  'task.created':'Tarea creada','task.updated':'Tarea editada','task.cancelled':'Tarea cancelada',
  'task.result_recorded':'Resultado registrado','task.result_corrected':'Resultado corregido','task.result_voided':'Resultado anulado',
  'comment.added':'Comentario','comment.corrected':'Comentario corregido','incident.opened':'Incidencia',
  'incident.assigned':'Incidencia asignada','incident.unassigned':'Asignación retirada','incident.started':'Incidencia iniciada',
  'incident.resolved':'Incidencia resuelta','incident.reopened':'Incidencia reabierta',
};

export function TaskActivity({task,space,account,token,ownRole,archivedProject=false}) {
  const [mode,setMode]=useState('');
  const [target,setTarget]=useState(null);
  const [notice,setNotice]=useState('');
  const client=useQueryClient();
  const project=String(task.subject_id||'');
  const path=taskRequest(space?.id,project,task.id);
  const subjectPath=project?projectPath(space?.id,project):null;
  const sessionUser=account?.id;
  const admin=space?.role==='admin';
  const creator=space?sameId(task.created_by_membership_id,space.membership_id):sameId(task.created_by_user_id,sessionUser);
  const assigned=project?(task.assigned_membership_ids||[task.assigned_membership_id]).some(id=>sameId(id,space?.membership_id))&&ownRole==='caregiver':(task.assigned_user_ids||[]).some(id=>sameId(id,sessionUser));
  const canWrite=!space?.archived_at&&!archivedProject;
  const writable=canWrite&&task.status!=='cancelled';
  const canCancel=writable&&task.status==='pending'&&(project?admin||space?.kind==='personal'&&ownRole==='responsible':admin||creator);
  const canResult=writable&&(admin||assigned)&&(task.status==='pending'||Boolean(project));
  const endpoint={cancel:'cancel',result:'events',comment:'activity',incident:'updates'};
  const activity=useInfiniteQuery({queryKey:['activity',path],initialPageParam:'',queryFn:({signal,pageParam})=>api(pagePath(`${path}/activity`,pageParam,20),{token,signal}),getNextPageParam:page=>page.next_cursor||undefined});
  async function refreshNotes() {
    await Promise.all([client.invalidateQueries({queryKey:['activity',path]}),
      client.invalidateQueries({queryKey:['task-history',`${subjectPath}/notes`,task.id]}),
      client.invalidateQueries({predicate:query=>query.queryKey[0]==='task-history'&&String(query.queryKey[1]).startsWith(`${subjectPath}/notes/`)})]);
  }
  const update=useMutation({mutationFn:({url,body})=>api(url,{token,method:'POST',body}),onSuccess:async(_response,{action})=>{
    await Promise.all([client.invalidateQueries({queryKey:['tasks',space?.id]}),client.invalidateQueries({queryKey:['task',space?.id,project,task.id]}),
      project&&linkedNoteActions.includes(action)?refreshNotes():client.invalidateQueries({queryKey:['activity',path]}),
      client.invalidateQueries({queryKey:['task-history',`${path}/events`]})]);
    setMode('');setTarget(null);setNotice('Cambios guardados.');
  }});
  function choose(action,event=null) {if(update.isPending)return;update.reset();setNotice('');setTarget(event);setMode(action);}
  const linkedNote=Boolean(project)&&linkedNoteActions.includes(mode);
  function submit(e) {
    e.preventDefault();
    const data=new FormData(e.currentTarget);
    const note=String(data.get('detail')||'').trim();
    if(mode==='result'&&project){
      const performedAt=target?.performed_at||new Date(data.get('performed_at')||Date.now()).toISOString();
      update.mutate({action:mode,...resultRequest(path,task,target,data.get('result'),note,crypto.randomUUID(),performedAt)});
      return;
    }
    const url=mode==='void'?`${path}/events/${encodeURIComponent(target.id)}/void`:linkedNote?`${subjectPath}/notes`:`${path}/${endpoint[mode]}`;
    const body=mode==='cancel'?{expected_revision:task.revision,reason:note}:mode==='void'?{reason:note,client_request_id:crypto.randomUUID(),expected_task_revision:task.revision}:mode==='result'?{
      event_type:data.get('result'),note,expected_task_revision:task.revision,
    }:linkedNote?{kind:mode,body:note,task_id:task.id,client_request_id:crypto.randomUUID()}:{detail:note};
    update.mutate({action:mode,url,body});
  }
  return <section className="task-section" aria-labelledby="activity-title"><h3 id="activity-title">Actividad</h3>
    {!mode&&<div className="task-tools">
      {canResult&&<ActivityButton icon={task.latest_event?'edit':'result'} label={task.latest_event?'Corregir resultado':'Registrar resultado'} onClick={()=>choose('result',task.latest_event)}/>}
      {canCancel&&<ActivityButton icon="cancel" label="Cancelar tarea" danger onClick={()=>choose('cancel')}/>}
      {project&&canResult&&task.latest_event?.id&&<ActivityButton icon="trash" label="Anular resultado" danger onClick={()=>choose('void',task.latest_event)}/>}
      {project&&canWrite&&<ActivityButton icon="plus" label="Añadir observación" onClick={()=>choose('observation')}/>}
      {canWrite&&<><ActivityButton icon="comment" label="Añadir comentario" onClick={()=>choose('comment')}/><ActivityButton icon="incident" label="Registrar incidencia" onClick={()=>choose('incident')}/></>}
    </div>}
    {mode&&<form className="task-inline-form" onSubmit={submit} aria-busy={update.isPending} key={`${mode}-${target?.id||''}`}>
      {target&&<p role="status">{mode==='void'?'Anular':'Corregir'} el resultado #{target.id}.</p>}
      {mode==='result'&&<label>Resultado<select name="result" defaultValue={target?.event_type||'completed'}><option value="completed">Completada</option><option value="not_done">No realizada</option></select></label>}
      {mode==='result'&&project&&!target&&<label>Fecha y hora del resultado<input type="datetime-local" name="performed_at" required defaultValue={localNow()}/></label>}
      <label>{({comment:'Comentario',observation:'Observación',incident:'Descripción de la incidencia',cancel:'Motivo de cancelación',void:'Motivo de anulación',result:target?'Motivo de corrección':'Nota del resultado'})[mode]}<textarea name="detail" autoFocus required={mode!=='result'||Boolean(project&&(!assigned||task.head_event_id))} maxLength={['cancel','void'].includes(mode)?5000:linkedNote?20000:10000}/></label>
      {update.error&&<p role="alert" className="error">{update.error.message}</p>}
      <div className="task-tools"><button type="submit" className={['cancel','void'].includes(mode)?'danger-button':'primary'} disabled={update.isPending}>{({cancel:'Confirmar cancelación',void:'Confirmar anulación',result:'Guardar resultado',comment:'Publicar comentario',observation:'Publicar observación',incident:'Guardar incidencia'})[mode]}</button><button type="button" disabled={update.isPending} onClick={()=>choose('')}>Volver</button></div>
    </form>}
    {notice&&<p role="status">{notice}</p>}
    {activity.isPending?<p role="status">Cargando actividad…</p>:activity.isError?<p role="alert" className="error">{activity.error.message} <button type="button" onClick={()=>activity.refetch()}>Reintentar</button></p>:<>
      {!activity.data.pages.some(page=>page.items.length)&&<p>No hay actividad registrada.</p>}
      <ol className="task-timeline">{activity.data.pages.flatMap(page=>page.items).map(item=><li key={`${item.kind}-${item.id}`}><strong>{actions[item.action]||'Cambio en la tarea'}</strong><small>{[item.actor_display_name,item.created_at&&new Date(item.created_at).toLocaleString('es-ES')].filter(Boolean).join(' — ')}</small>{item.event_type&&<p>{item.event_type==='completed'?'Completada':'No realizada'}</p>}{item.detail&&<p>{item.detail}</p>}</li>)}</ol>
      {activity.hasNextPage&&<button type="button" onClick={()=>activity.fetchNextPage()} disabled={activity.isFetchingNextPage}>Cargar más actividad</button>}
    </>}
    <ResultHistory key={path} {...{path,token,task}} canSelect={Boolean(project&&canResult)&&!mode} onSelect={choose}/>
    {project&&<LinkedTaskNotes {...{subjectPath,token,space,project,canWrite}} taskId={task.id} onSaved={refreshNotes}/>}
  </section>;
}
