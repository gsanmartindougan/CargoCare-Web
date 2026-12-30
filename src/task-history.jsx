import {useState} from 'react';
import {useInfiniteQuery,useQuery,useMutation,useQueryClient} from '@tanstack/react-query';
import {api,collection,pagePath,sameId} from './api.js';
import {incidentActions,noteRequest,taskNotesPage} from './task-history-api.js';
import {LinkedAttachments} from './task-attachments.jsx';

const date=value=>value?new Date(value).toLocaleString('es-ES'):'';
const metadata=(name,at)=>[name,date(at)].filter(Boolean).join(' — ');
const pagination={initialPageParam:'',getNextPageParam:page=>page.next_cursor||undefined};

function HistoryDisclosure({label,children}) {
  const [open,setOpen]=useState(false);
  return <details onToggle={e=>setOpen(e.currentTarget.open)}><summary>{label}</summary>{open&&children}</details>;
}

function HistoryList({query,field,empty,render}) {
  if(query.isPending) return <p role="status">Cargando…</p>;
  if(query.isError&&!query.data) return <p role="alert" className="error">{query.error.message} <button type="button" onClick={()=>query.refetch()}>Reintentar</button></p>;
  const rows=query.data.pages.flatMap(page=>page[field]);
  return <>
    {rows.length?<ol className="task-timeline">{rows.map(render)}</ol>:<p>{empty}</p>}
    {query.isFetchNextPageError&&<p role="alert" className="error">{query.error.message}</p>}
    {query.hasNextPage&&<button type="button" disabled={query.isFetchingNextPage} onClick={()=>query.fetchNextPage()}>Cargar más</button>}
  </>;
}

function EndpointHistory({path,token,empty,render}) {
  const query=useInfiniteQuery({queryKey:['task-history',path],...pagination,
    queryFn:({signal,pageParam})=>api(pagePath(path,pageParam,20),{token,signal})});
  return <HistoryList {...{query,empty,render}} field={path.endsWith('/history')?'notes':'events'}/>;
}

export function ResultHistory({path,token,task,canSelect,onSelect}) {
  return <HistoryDisclosure label="Historial de resultados"><EndpointHistory path={`${path}/events`} token={token} empty="No hay resultados registrados." render={event=><li key={event.id}>
    <strong>{event.event_type==='completed'?'Completada':'No realizada'} · #{event.id}{sameId(event.id,task.latest_event?.id)?' (vigente)':''}</strong>
    <small>{metadata(event.actor_display_name,event.performed_at||event.created_at)}</small>
    {event.corrects_event_id&&<p>Corrige el resultado #{event.corrects_event_id}.</p>}{event.note&&<p>{event.note}</p>}
    {event.void?<p><strong>Anulado:</strong> {event.void.reason} {date(event.void.created_at)}</p>:canSelect&&<div className="task-tools">
      <button type="button" onClick={()=>onSelect('result',event)}>Corregir resultado #{event.id}</button>
      <button type="button" className="danger-button" onClick={()=>onSelect('void',event)}>Anular resultado #{event.id}</button>
    </div>}
  </li>}/></HistoryDisclosure>;
}

const noteKinds={comment:'Comentario',incident:'Incidencia',observation:'Observación'};
const states={open:'Pendiente',in_progress:'En curso',resolved:'Resuelta'};
const actionLabels={assign:'Asignar incidencia',unassign:'Retirar asignación',start:'Iniciar incidencia',resolve:'Resolver incidencia',reopen:'Reabrir incidencia'};
const eventLabels={opened:'Incidencia registrada',assigned:'Asignada',unassigned:'Asignación retirada',started:'Iniciada',resolved:'Resuelta',reopened:'Reabierta'};

export function LinkedTaskNotes(props) {
  return <HistoryDisclosure label="Notas e incidencias de la tarea"><TaskNotesList {...props}/></HistoryDisclosure>;
}

function TaskNotesList({subjectPath,taskId,token,space,project,canWrite,onSaved}) {
  const path=`${subjectPath}/notes`;
  const query=useInfiniteQuery({queryKey:['task-history',path,taskId],...pagination,
    queryFn:({signal,pageParam})=>api(taskNotesPage(path,taskId,pageParam),{token,signal})});
  return <HistoryList {...{query}} field="notes" empty="No hay notas asociadas a esta tarea." render={note=><TaskNote key={note.root_note_id||note.id} {...{note,path,subjectPath,token,space,project,canWrite,onSaved}}/>}/>;
}

function TaskNote({note,path,subjectPath,token,space,project,canWrite,onSaved}) {
  const [action,setAction]=useState('');
  const update=useMutation({mutationFn:body=>api(path,{token,method:'POST',body}),onSuccess:async()=>{await onSaved();setAction('');}});
  const canCorrect=space.role==='admin'||sameId(space.membership_id,note.author_membership_id);
  function choose(action) {update.reset();setAction(action);}
  function submit(e) {
    e.preventDefault();
    const body=String(new FormData(e.currentTarget).get('body')).trim();
    if(body) update.mutate(noteRequest(note,action,body,crypto.randomUUID()));
  }
  return <li><strong>{noteKinds[note.kind]||'Nota'} #{note.root_note_id||note.id}</strong>
    <small>{metadata(note.author_display_name,note.created_at)}</small>
    {note.thread_parent_note_id&&<p>En respuesta a la nota #{note.thread_parent_note_id}.</p>}
    <p>{note.body}</p>
    <HistoryDisclosure label="Archivos de la nota"><LinkedAttachments {...{subjectPath,token,space}} target="care_note_id" targetId={note.id} label="Archivos de la nota" readOnly={!canWrite}/></HistoryDisclosure>
    {note.supersedes_note_id&&<HistoryDisclosure label="Ver versiones de la nota"><EndpointHistory path={`${path}/${encodeURIComponent(note.id)}/history`} token={token} empty="No hay versiones." render={entry=><li key={entry.id}><small>{metadata(entry.author_display_name,entry.created_at)}</small><p>{entry.body}</p>
      {!sameId(entry.id,note.id)&&<HistoryDisclosure label="Archivos de la versión"><LinkedAttachments {...{subjectPath,token,space}} target="care_note_id" targetId={entry.id} label="Archivos de la versión" readOnly/></HistoryDisclosure>}
    </li>}/></HistoryDisclosure>}
    {canWrite&&!note.superseded_by_note_id&&(action?<form key={`${note.id}-${action}`} className="task-inline-form" onSubmit={submit}>
      <label>{action==='reply'?'Respuesta':'Corrección'}<textarea name="body" required maxLength={20000} defaultValue={action==='correct'?note.body:''}/></label>
      {update.error&&<p role="alert" className="error">{update.error.message}</p>}
      <div className="task-tools"><button type="submit" disabled={update.isPending}>{action==='reply'?'Publicar respuesta':'Guardar corrección'}</button><button type="button" disabled={update.isPending} onClick={()=>choose('')}>Volver</button></div>
    </form>:<div className="task-tools"><button type="button" onClick={()=>choose('reply')}>Responder</button>{canCorrect&&<button type="button" onClick={()=>choose('correct')}>Corregir nota</button>}</div>)}
    {note.incident_case&&<TaskIncident incident={note.incident_case} {...{subjectPath,token,space,project,canWrite,onSaved}}/>}
  </li>;
}

function TaskIncident({incident,subjectPath,token,space,project,canWrite,onSaved}) {
  const [action,setAction]=useState('');
  const path=`${subjectPath}/incidents/${encodeURIComponent(incident.id)}`;
  const actions=canWrite?incidentActions(incident):[];
  const roster=useQuery({queryKey:['participants',space.id,project],enabled:action==='assign',
    queryFn:({signal})=>collection(`${subjectPath}/participants`,'participants',{token,signal})});
  const people=(roster.data||[]).filter(p=>p.role==='caregiver'&&!p.revoked_at&&!sameId(p.membership_id,incident.assigned_membership_id));
  const client=useQueryClient();
  const update=useMutation({mutationFn:body=>api(`${path}/actions`,{token,method:'POST',body}),onSuccess:async()=>{
    await Promise.all([onSaved(),client.invalidateQueries({queryKey:['task-history',`${path}/events`]})]);setAction('');
  }});
  function choose(action) {update.reset();setAction(action);}
  function submit(e) {
    e.preventDefault();
    const fields=new FormData(e.currentTarget);
    const comment=String(fields.get('comment')||'').trim();
    if(action==='resolve'&&!comment) return;
    update.mutate({action,expected_revision:incident.revision,client_request_id:crypto.randomUUID(),
      ...(action==='resolve'?{comment}:action==='assign'?{assigned_membership_id:fields.get('member')}: {})});
  }
  return <>
    <p><strong>{states[incident.status]||incident.status}</strong> · {incident.assigned_display_name||'Sin asignar'}</p>
    <HistoryDisclosure label="Archivos de la incidencia"><LinkedAttachments {...{subjectPath,token,space}} target="incident_case_id" targetId={incident.id} label="Archivos de la incidencia" readOnly={!canWrite}/></HistoryDisclosure>
    <HistoryDisclosure label="Historial de la incidencia"><EndpointHistory path={`${path}/events`} token={token} empty="No hay cambios registrados." render={event=><li key={event.id}><strong>{eventLabels[event.action]||event.action}</strong><small>{metadata(event.actor_display_name,event.created_at)}</small>{event.to_display_name&&<p>{event.to_display_name}</p>}{event.resolution_comment&&<p>{event.resolution_comment}</p>}</li>}/></HistoryDisclosure>
    {actions.includes(action)?<form key={action} className="task-inline-form" onSubmit={submit}>
      {action==='resolve'&&<label>Comentario de resolución<textarea name="comment" required maxLength={20000}/></label>}
      {action==='assign'&&<>
        {roster.isPending?<p role="status">Cargando cuidadores…</p>:roster.isError?<p role="alert" className="error">{roster.error.message} <button type="button" onClick={()=>roster.refetch()}>Reintentar</button></p>:people.length?<label>Cuidador<select name="member" required defaultValue=""><option value="" disabled>Seleccionar…</option>{people.map(p=><option key={p.membership_id} value={p.membership_id}>{p.display_name}</option>)}</select></label>:<p>No hay otros cuidadores disponibles.</p>}
      </>}
      {update.error&&<p role="alert" className="error">{update.error.message}</p>}
      <div className="task-tools"><button type="submit" disabled={update.isPending||action==='assign'&&!people.length}>Confirmar: {actionLabels[action]}</button><button type="button" disabled={update.isPending} onClick={()=>choose('')}>Volver</button></div>
    </form>:<div className="task-tools">{actions.map(action=><button type="button" key={action} onClick={()=>choose(action)}>{actionLabels[action]}</button>)}</div>}
  </>;
}
