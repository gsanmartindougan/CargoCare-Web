import {useEffect,useRef,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {api,collection,contactsPath,projectPath,sameId,spacePath,taskPayload,taskRequest} from './api.js';
import {Icon} from './icons.jsx';
import {TaskActivity} from './task-activity.jsx';
import {ProcessFields,TaskProcess} from './task-process.jsx';
import {TaskAttachments} from './task-attachments.jsx';
import {RecurrenceFields,recurrencePayload} from './task-recurrence.jsx';
import {taskDateInput,taskTimestamp,taskZone} from './task-dates.js';
import {fetchTaskPage,taskAssignees as ids,taskFilters as filters,taskListRequest} from './task-list.js';

const statuses={pending:'Pendiente',completed:'Completada',not_done:'No realizada',cancelled:'Cancelada'};
const formatDate=(value,zone)=>value ? new Intl.DateTimeFormat('es-ES',{dateStyle:'medium',timeStyle:'short',timeZone:zone}).format(new Date(value)) : 'Sin fecha';
const taskStatus=task=>task.overdue&&task.status==='pending'?'Vencida':statuses[task.status]||task.status;
const memberQuery=(space,token)=>({queryKey:['members',space?.id],enabled:space?.role==='admin',queryFn:({signal})=>collection(`${spacePath(space.id)}/memberships`,'memberships',{token,signal})});
const participantQuery=(space,project,token)=>({queryKey:['participants',space?.id,project],enabled:!!space&&!!project,queryFn:({signal})=>collection(`${projectPath(space.id,project)}/participants`,'participants',{token,signal})});
const wasCreatedBy=(task,space,account)=>space?sameId(task.created_by_membership_id,space.membership_id):sameId(task.created_by_user_id,account?.id);

export function Tasks({token,space,account,projects={},view,go}) {
  const [dialog,setDialog]=useState(null);
  const [notice,setNotice]=useState('');
  const admin=space?.role==='admin';
  const project=space?view.project:'';
  const zone=taskZone(space,account);
  const request=taskListRequest({space,project,view,zone});
  const invalidRange=Boolean(view.from&&view.to&&view.from>view.to);
  const list=useQuery({queryKey:['tasks',space?.id,request,view.cursor,account?.id,space?.membership_id],enabled:!invalidRange,queryFn:({signal})=>fetchTaskPage(request,view.cursor,space,account,{token,signal})});
  const members=useQuery(memberQuery(space,token));
  const names=new Map((members.data||[]).map(member=>[String(member.id),member.display_name]));
  const search=view.search.trim().toLocaleLowerCase('es');
  const rows=(list.data?.tasks||[]).filter(task=>`${task.title} ${task.subject_name||''}`.toLocaleLowerCase('es').includes(search));
  const selected=dialog||(view.task?{mode:'read',task:{id:view.task,subject_id:project}}:null);
  function open(mode,task) {setNotice('');setDialog({mode,task});}
  function close() {setDialog(null);if(view.task)go({task:''});}
  return <><div className="heading"><h1>{space?'Tareas':'Tareas personales'}</h1>{!space?.archived_at&&(!space||admin||space.kind==='personal'&&projects.data?.length>0)&&<button className="primary" aria-label="+ Nueva tarea" onClick={()=>open('create')}><Icon name="plus"/>Nueva tarea</button>}</div>
    {notice&&<p role="status" className="notice">{notice}</p>}
    <section className="panel" aria-label="Registro de tareas">
      <div className="tabs" aria-label="Estado">{Object.entries(filters).map(([key,label])=><button type="button" key={key} aria-pressed={view.filter===key} onClick={()=>go({filter:key,cursor:''})}>{label}</button>)}</div>
      <div className="filters"><label className="task-search"><Icon name="search"/><input type="search" aria-label="Buscar en esta página" placeholder="Buscar en esta página" value={view.search} onChange={event=>go({search:event.target.value},true)}/></label>
        {space&&<select aria-label="Filtrar por proyecto" value={project} onChange={e=>go({project:e.target.value,cursor:''})}><option value="">Todos los proyectos</option>{project&&!projects.data?.some(item=>String(item.id)===project)&&<option value={project}>Proyecto seleccionado</option>}{projects.data?.map(item=><option key={item.id} value={item.id}>{item.display_name}</option>)}</select>}
        <label>Desde <input type="date" value={view.from} onChange={e=>go({from:e.target.value,cursor:''})}/></label>
        <label>Hasta <input type="date" value={view.to} onChange={e=>go({to:e.target.value,cursor:''})}/></label>
        <select aria-label="Relación con la tarea" value={view.relation} onChange={e=>go({relation:e.target.value,cursor:''})}><option value="">Cualquier relación</option><option value="mine">Asignadas a mí</option><option value="created">Creadas por mí</option><option value="both">Asignadas a mí o creadas por mí</option></select></div>
      {invalidRange?<p className="empty error" role="alert">La fecha final no puede ser anterior a la inicial.</p>:list.isPending?<p className="empty" role="status">Cargando tareas…</p>:list.isError?<div className="empty"><p className="error" role="alert">{list.error.message}</p><button onClick={()=>list.refetch()}>Reintentar</button></div>:!rows.length?<p className="empty">No hay tareas en esta vista.</p>:
      <table aria-label="Tareas"><thead><tr>{['Tarea',...(space?['Proyecto']:[]),'Fecha programada','Responsables','Estado','Acciones'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
      {rows.map(task=>{const assigned=ids(task);const label=taskStatus(task);const matchingProject=projects.data?.find(p=>String(p.id)===String(task.subject_id));const canEdit=!space?.archived_at&&!matchingProject?.archived_at&&task.status==='pending'&&(admin||(task.subject_id?space?.kind==='personal':wasCreatedBy(task,space,account)));
      return <tr key={task.id}><td data-label="Tarea"><button className="text-button task-title" onClick={()=>open('read',task)}>{task.title}</button></td>{space&&<td data-label="Proyecto">{task.subject_name||'Sin proyecto'}</td>}<td data-label="Fecha programada">{formatDate(task.scheduled_start,taskZone(space,account))}</td><td data-label="Responsables">{!assigned.length?<span className="badge warning">Sin asignar</span>:(task.subject_id?assigned.map(x=>names.get(String(x))).filter(Boolean):task.assigned_names||[]).join(', ')||`${assigned.length} ${assigned.length===1?'asignado':'asignados'}`}</td><td data-label="Estado">{label==='Vencida'?<span className="badge overdue">{label}</span>:label}</td><td data-label="Acciones"><div className="actions"><button className="text-button icon-button" title="Abrir tarea" aria-label={`Abrir ${task.title}`} onClick={()=>open('read',task)}><Icon name="open"/></button>{canEdit&&<button className="text-button icon-button" title="Editar tarea" aria-label={`Editar ${task.title}`} onClick={()=>open('edit',task)}><Icon name="edit"/></button>}</div></td></tr>;})}
      </tbody></table>}
      {list.data&&<div className="foot"><span>{rows.length} {rows.length===1?'tarea':'tareas'} en esta página</span><div className="actions">{view.cursor&&<button onClick={()=>go({cursor:''})}>Primera página</button>}{list.data.next_cursor&&<button onClick={()=>go({cursor:list.data.next_cursor})}>Siguiente página</button>}</div></div>}
    </section>{selected&&<TaskDrawer token={token} space={space} account={account} projects={projects.data||[]} startingProject={project} selected={selected} onEdit={task=>open('assign',task)} onClose={close} onSaved={message=>{close();setNotice(message);}}/>}
  </>;
}

function TaskDrawer({token,space,account,projects,startingProject,selected,onClose,onEdit,onSaved}) {
  const ref=useRef(null);
  useEffect(()=>{const dialog=ref.current;dialog.showModal();return()=>dialog.close();},[]);
  const creating=selected.mode==='create';
  const project=String(selected.task?.subject_id||'');
  const detail=useQuery({queryKey:['task',space?.id,project,selected.task?.id],enabled:!creating,staleTime:0,queryFn:({signal})=>api(taskRequest(space?.id,project,selected.task.id),{token,signal})});
  const title={create:'Nueva tarea',edit:'Editar tarea',read:'Detalle de tarea',assign:'Asignar responsables'}[selected.mode];
  return <dialog ref={ref} className="drawer" aria-labelledby="drawer-title" onCancel={e=>{e.preventDefault();if(!e.currentTarget.querySelector('[aria-busy="true"]'))onClose();}}>
    <header className="drawer-head"><h2 id="drawer-title">{title}</h2><button className="icon-button" aria-label="Cerrar panel" onClick={e=>{if(!e.currentTarget.closest('dialog').querySelector('[aria-busy="true"]'))onClose();}}><Icon name="close"/></button></header>
    {creating?<TaskForm {...{token,space,account,projects,startingProject,onClose,onSaved}}/>:detail.isFetching&&!detail.data?<p className="empty" role="status">Cargando tarea…</p>:detail.isError?<div className="empty"><p role="alert" className="error">{detail.error.message}</p><button onClick={()=>detail.refetch()}>Reintentar</button></div>:
    detail.data&&(selected.mode==='read'?<TaskDetail task={detail.data.task} {...{space,account,token,onEdit}} archivedProject={projects.some(p=>sameId(p.id,project)&&p.archived_at)}/>:<TaskForm task={detail.data.task} assignmentsOnly={selected.mode==='assign'} {...{token,space,account,projects,startingProject,onClose,onSaved}}/>)}
  </dialog>;
}

function TaskDetail({task,space,account,token,onEdit,archivedProject}) {
  const participants=useQuery(participantQuery(space,String(task.subject_id||''),token));
  const ownRole=participants.data?.find(p=>sameId(p.membership_id,space?.membership_id)&&!p.revoked_at)?.role;
  const assigned=ids(task);
  const canEdit=!space?.archived_at&&!archivedProject&&task.status==='pending'&&(space?.role==='admin'||(task.subject_id?space?.kind==='personal'&&ownRole==='responsible':wasCreatedBy(task,space,account)));
  return <div className="fields"><h3>{task.title}</h3><dl>{space&&<><dt>Proyecto</dt><dd>{task.subject_name||'Sin proyecto'}</dd></>}<dt>Estado</dt><dd>{taskStatus(task)}</dd><dt>Fecha programada</dt><dd>{formatDate(task.scheduled_start,taskZone(space,account))}</dd>{task.scheduled_end&&<><dt>Fin programado</dt><dd>{formatDate(task.scheduled_end,taskZone(space,account))}</dd></>}
    <dt className="task-members-label"><Icon name="members"/>Responsables</dt><dd className="task-members">{!assigned.length?'Sin asignar':task.subject_id&&participants.isPending?'Cargando responsables…':<ul>{assigned.map((id,index)=>{
      const name=task.subject_id?participants.data?.find(p=>sameId(p.membership_id,id))?.display_name:task.assigned_names?.[index];
      return <li key={id}>{name||'Responsable no disponible'}</li>;
    })}</ul>}{canEdit&&<button type="button" className="icon-button task-icon" title="Editar responsables" aria-label="Editar responsables" onClick={()=>onEdit(task)}><Icon name="edit"/></button>}</dd></dl><p>{task.description||'Sin descripción'}</p><TaskActivity {...{task,space,account,token,ownRole,archivedProject}}/><TaskProcess {...{task,account,token,ownRole}} space={space??{}}/><TaskAttachments {...{task,space,account,token,ownRole}}/></div>;
}

function TaskForm({task,token,space,account,projects,startingProject,onClose,onSaved,assignmentsOnly=false}) {
  const admin=space?.role==='admin';
  const zone=taskZone(space,account);
  const seriesRequest=useRef(null);
  const [phases,setPhases]=useState([]);
  const [project,setProject]=useState(task ? String(task.subject_id||'') : startingProject||(!admin?String(projects[0]?.id||''):''));
  const [assignees,setAssignees]=useState(()=>!task&&!space&&account?[String(account.id)]:ids(task||{}).map(String));
  const participants=useQuery(participantQuery(space,project,token));
  const members=useQuery(memberQuery(space,token));
  const contacts=useQuery({queryKey:['contacts',account?.id],enabled:!space,queryFn:({signal})=>collection(contactsPath,'contacts',{token,signal})});
  const roster=!space?contacts:project?participants:members;
  const available=!space?[{id:String(account.id),name:`${account.display_name} (tú)`},...(contacts.data||[]).map(p=>({id:String(p.user_id),name:p.display_name}))]:project?(roster.data||[]).filter(p=>p.role==='caregiver'&&!p.revoked_at).map(p=>({id:String(p.membership_id),name:p.display_name})):(roster.data||[]).filter(p=>p.status==='active'&&p.account_status==='active').map(p=>({id:String(p.user_id),name:p.display_name}));
  const ownGrant=participants.data?.find(p=>sameId(p.membership_id,space?.membership_id)&&!p.revoked_at);
  const allowed=!space?.archived_at&&(!space?(!task||wasCreatedBy(task,space,account)):project?admin||space.kind==='personal'&&ownGrant?.role==='responsible':admin||task&&wasCreatedBy(task,space,account));
  const queryClient=useQueryClient();
  const mutation=useMutation({mutationFn:body=>api(taskRequest(space?.id,project,task?.id),{token,method:task?'PUT':'POST',body}),onSuccess:async(_,body)=>{
    await Promise.all([queryClient.invalidateQueries({queryKey:['tasks',space?.id]}),queryClient.invalidateQueries({queryKey:['task',space?.id,project,task?.id]}),queryClient.invalidateQueries({queryKey:['activity',taskRequest(space?.id,project,task?.id)]})]);
    onSaved(assignmentsOnly?'Responsables actualizados.':task?'Cambios guardados.':body.recurrence?`Serie creada: ${body.title}.`:`Tarea creada: ${body.title}.`);
  }});
  const [validation,setValidation]=useState('');
  function submit(e) {
    e.preventDefault(); if(!allowed||mutation.isPending||assignmentsOnly&&(roster.isFetching||roster.isError))return;
    if(assignmentsOnly) {
      mutation.mutate(taskPayload({title:task.title,description:task.description||'',start:task.scheduled_start,end:task.scheduled_end,assignees,project,revision:task.revision}));
      return;
    }
    const data=new FormData(e.currentTarget);
    const title=String(data.get('title'));
    let body;
    try {
      const start=taskTimestamp(data.get('start'),task?.scheduled_start,zone);
      const end=taskTimestamp(data.get('end'),task?.scheduled_end,zone);
      if(!title.trim()||!start||end&&new Date(end)<new Date(start))throw new Error('Indica un título y fechas válidas. El fin no puede ser anterior al inicio.');
      body=taskPayload({title,description:data.get('description'),start,end,assignees,project,revision:task?.revision});
      if (!task&&phases.length) {
        const draft=phases.map(phase=>({title:phase.title.trim(),steps:phase.steps.map(step=>({title:step.title.trim()}))}));
        if(draft.some(phase=>!phase.title||!phase.steps.length||phase.steps.some(step=>!step.title))) throw new Error('Cada fase necesita un título y al menos un paso con nombre.');
        body.process={phases:draft};
      }
      if (!task&&project) {
        const {recurrence,client_request_id}=recurrencePayload(data,start,zone);
        if (recurrence) {
          body.recurrence=recurrence;
          const key=JSON.stringify([project,body]);
          if (seriesRequest.current?.key!==key) seriesRequest.current={key,id:client_request_id};
          body.client_request_id=seriesRequest.current.id;
        }
      }
    } catch (error) {setValidation(error.message);return;}
    setValidation('');mutation.mutate(body);
  }
  return <form onSubmit={submit} aria-busy={mutation.isPending}>
    <fieldset className="fields" disabled={mutation.isPending}>
      {assignmentsOnly?<h3>{task.title}</h3>:<>
      {space&&<label>Proyecto<select aria-label="Proyecto" value={project} disabled={!!task} onChange={e=>{setProject(e.target.value);setAssignees([]);}}>{(admin||task&&!project)&&<option value="">Sin proyecto</option>}{!admin&&!project&&<option value="">Seleccionar proyecto</option>}{project&&!projects.some(item=>String(item.id)===project)&&<option value={project}>{task?.subject_name||'Proyecto seleccionado'}</option>}{projects.map(item=><option key={item.id} value={item.id}>{item.display_name}</option>)}</select></label>}
      <label>Título<input name="title" autoFocus required maxLength={300} defaultValue={task?.title}/></label>
      <div className="field-pair"><label>Inicio programado<input type="datetime-local" name="start" required defaultValue={taskDateInput(task?.scheduled_start,zone)}/></label><label>Fin programado<input type="datetime-local" name="end" defaultValue={taskDateInput(task?.scheduled_end,zone)}/></label></div>
      <small>Zona horaria: {zone}.</small>
      {!task&&project&&<RecurrenceFields timezone={zone}/>}
      {!task&&<details className="task-section"><summary>Proceso (opcional)</summary><div className="process-editor"><ProcessFields phases={phases} onChange={setPhases} required={false}/></div></details>}
      </>}
      <div className="assignment"><span>Responsables</span>{roster.isFetching?<p role="status">Cargando responsables…</p>:roster.isError?<p role="alert" className="error">No se pudieron cargar los responsables. <button type="button" onClick={()=>roster.refetch()}>Reintentar</button></p>:null}
      {!roster.isFetching&&[...available,...assignees.filter(x=>!available.some(a=>a.id===x)).map(x=>({id:x,name:'Responsable asignado (no disponible)'}))].map(item=><label key={item.id}><input type="checkbox" checked={assignees.includes(item.id)} onChange={e=>setAssignees(e.target.checked?[...assignees,item.id]:assignees.filter(x=>x!==item.id))}/>{item.name}</label>)}
      {!roster.isFetching&&!roster.isError&&!available.length&&!assignees.length&&<p>No hay responsables disponibles.</p>}</div>
      {!assignmentsOnly&&<label>Descripción<textarea name="description" rows={3} maxLength={10000} defaultValue={task?.description||''}/></label>}
      {!allowed&&!participants.isFetching&&<p className="error" role="alert">No tienes permisos para guardar en este destino.</p>}
      {(validation||mutation.error)&&<p className="error" role="alert">{validation||mutation.error.message}</p>}
    </fieldset><footer className="drawer-foot"><button type="button" onClick={onClose} disabled={mutation.isPending}>Cancelar</button><button className="primary" disabled={!allowed||mutation.isPending||assignmentsOnly&&(roster.isFetching||roster.isError)}>{mutation.isPending?'Guardando…':assignmentsOnly?'Guardar responsables':task?'Guardar cambios':'Crear tarea'}</button></footer>
  </form>;
}
