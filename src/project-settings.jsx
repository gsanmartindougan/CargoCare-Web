import React, {useEffect,useId,useRef,useState} from 'react';
import {useInfiniteQuery,useIsMutating,useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {api,ApiError,collection,pagePath,projectPath,projectsPath,sameId,spacePath} from './api.js';
import {Icon} from './icons.jsx';
import {incidentActions,noteRequest} from './task-history-api.js';
import {LinkedAttachments} from './task-attachments.jsx';

const kinds={person:'Persona',pet:'Mascota',place:'Lugar',object:'Objeto'};
const preference=['care_preferences','Preferencias de cuidado',2000,true];
const allergy=['allergies','Alergias',2000,true];
const birth=['birth_date','Fecha de nacimiento','date'];
const detailFields={
  person:[birth,allergy,preference],
  pet:[['species','Especie',100,false,true],['breed','Raza',200],birth,['size','Tamaño','size'],allergy,preference],
  place:[['address_text','Dirección',1000],preference],
  object:[['category','Categoría',200],['description','Descripción',5000,true],preference],
};
const sizes={small:'Pequeño',medium:'Mediano',large:'Grande'};
const noteKinds={observation:'Observación',incident:'Incidencia',comment:'Comentario'};
const requestStates={pending:'Pendiente',approved:'Aprobada',rejected:'Rechazada',withdrawn:'Retirada'};
const incidentStates={open:'Pendiente',in_progress:'En curso',resolved:'Resuelta'};
const incidentLabels={assign:'Asignar incidencia',unassign:'Retirar asignación',start:'Iniciar incidencia',resolve:'Resolver incidencia',reopen:'Reabrir incidencia'};
const eventLabels={opened:'Incidencia registrada',assigned:'Asignada',unassigned:'Asignación retirada',started:'Iniciada',resolved:'Resuelta',reopened:'Reabierta'};
const textStyle={whiteSpace:'pre-wrap',overflowWrap:'anywhere'};
const field=(data,key)=>String(data.get(key)??'').trim();
const stamp=value=>value?new Date(value).toLocaleString('es-ES'):'';
const writeKey=spaceId=>['project-settings-write',spaceId];

function ErrorText({error}) {
  return error?<p className="error" role="alert">{error.message}</p>:null;
}

function Loading({query,label='Cargando…'}) {
  return <>{query.isPending&&<p role="status">{label}</p>}{query.isError&&<><ErrorText error={query.error}/><button type="button" onClick={()=>query.isFetchNextPageError?query.fetchNextPage():query.refetch()}>Reintentar</button></>}</>;
}

function useEndpoint(path,token,enabled=true) {
  return useQuery({queryKey:['project-settings',path,token],queryFn:({signal})=>api(path,{token,signal}),enabled});
}

function usePages(path,token,readPage=({signal,pageParam})=>api(pagePath(path,pageParam,20),{token,signal})) {
  return useInfiniteQuery({queryKey:['project-settings',path,token],initialPageParam:'',
    queryFn:readPage,getNextPageParam:page=>page.next_cursor||undefined});
}

function PagedList({query,name,render,empty}) {
  const items=query.data?.pages.flatMap(page=>page[name])??[];
  return <><Loading query={query}/>{items.length>0?<ul className="task-timeline">{items.map(render)}</ul>:query.isSuccess&&<p>{empty}</p>}
    {query.hasNextPage&&!query.isFetchNextPageError&&<button type="button" disabled={query.isFetching} onClick={()=>query.fetchNextPage()}>Cargar más</button>}</>;
}

function Disclosure({label,children}) {
  const [open,setOpen]=useState(false);
  return <details onToggle={event=>setOpen(event.currentTarget.open)}><summary>{label}</summary>{open&&children}</details>;
}

function useWrite(spaceId,mutationFn,onSuccess) {
  return useMutation({mutationKey:writeKey(spaceId),mutationFn,onSuccess});
}

export function ProjectSettings(props) {
  return <SettingsDrawer key={JSON.stringify([props.token,props.space.id,props.project?.id])} {...props}/>;
}

function SettingsDrawer({token,space,project,account,onClose}) {
  const ref=useRef(null), title=useId();
  const [projectId,setProjectId]=useState(project?.id);
  const [mode,setMode]=useState(project?'detail':'create');
  const path=projectId?projectPath(space.id,projectId):projectsPath(space.id);
  const detail=useEndpoint(path,token,Boolean(projectId));
  const subject=detail.data?.subject;
  const cache=useQueryClient();
  const busy=useIsMutating({mutationKey:writeKey(space.id)})>0;
  const admin=space.role==='admin';
  const active=!space.archived_at&&!subject?.archived_at;
  const refreshList=()=>cache.invalidateQueries({queryKey:['projects',space.id]});
  const refresh=async()=>{await Promise.all([detail.refetch(),refreshList()]);};
  const archive=useWrite(space.id,revision=>api(`${path}/archive`,{token,method:'POST',body:{expected_revision:revision}}),refresh);
  const context={token,space,path,admin,active};
  useEffect(()=>{
    const dialog=ref.current;
    dialog.showModal();
    return ()=>dialog.close();
  },[]);

  function requestClose() {if(!busy) onClose();}
  async function saved(result) {
    const record=result.subject;
    const savedPath=projectPath(space.id,record.id);
    // Seed the exact detail immediately; the enabled detail query then verifies the saved record.
    cache.setQueryData(['project-settings',savedPath,token],result);
    await cache.invalidateQueries({queryKey:['project-settings',savedPath,token],exact:true});
    setProjectId(record.id);
    setMode('detail');
    await refreshList();
  }
  return <dialog ref={ref} className="drawer" aria-labelledby={title} onCancel={event=>{event.preventDefault();requestClose();}}>
    <header className="drawer-head"><h2 id={title}>{mode==='create'?'Nuevo proyecto':mode==='edit'?'Editar proyecto':subject?.display_name??project?.display_name??'Proyecto'}</h2>
      <button type="button" className="icon-button" aria-label="Cerrar panel" disabled={busy} onClick={requestClose}><Icon name="close"/></button></header>
    <div className="fields" aria-busy={busy}>
      {mode==='create'&&(admin&&active?<ProjectForm {...context} account={account} onSaved={saved}/>:<p>No tienes permiso para crear un proyecto en este espacio.</p>)}
      {projectId&&<Loading query={detail} label="Cargando proyecto…"/>}
      {subject&&mode==='edit'&&<ProjectForm {...context} subject={subject} onSaved={saved} onCancel={()=>setMode('detail')} reload={detail.refetch}/>}
      {subject&&mode==='detail'&&<>
        <section className="task-section" aria-label="Datos del proyecto">
          <p>{kinds[subject.kind]??subject.kind}</p>
          {subject.archived_at&&<p role="status">Proyecto archivado.</p>}
          <ProjectPhoto {...context} visible={Boolean(subject.profile_photo_url)} refresh={refresh}/>
          <dl>{(detailFields[subject.kind]??[]).filter(([key])=>subject.details?.[key]).map(([key,label])=><React.Fragment key={key}>
            <dt>{label}</dt><dd style={textStyle}>{key==='size'?sizes[subject.details[key]]??subject.details[key]:subject.details[key]}</dd>
          </React.Fragment>)}</dl>
          {admin&&active&&<div className="task-tools">
            <button type="button" disabled={busy} onClick={()=>setMode('edit')}>Editar proyecto</button>
            <button type="button" className="danger-button" disabled={busy} onClick={()=>{if(window.confirm(`¿Archivar «${subject.display_name}»?`))archive.mutate(subject.revision);}}>Archivar proyecto</button>
          </div>}
          <ErrorText error={archive.error}/>
          {archive.error?.status===409&&<button type="button" onClick={()=>{detail.refetch();archive.reset();}}>Actualizar ficha</button>}
        </section>
        <ProjectContent {...context}/>
      </>}
    </div>
  </dialog>;
}

function ProjectForm({token,path,space,subject,account,onSaved,onCancel,reload}) {
  // Pin the revision to this draft, rather than silently updating it after a background refetch.
  const [original,setOriginal]=useState(subject);
  const [kind,setKind]=useState(subject?.kind??'person');
  const [draft,setDraft]=useState(subject?.details??{});
  const [name,setName]=useState(subject?.display_name??'');
  const [validation,setValidation]=useState(null);
  const [selected,setSelected]=useState([]);
  const canAssign=!subject&&account?.account_verified===true;
  const members=useQuery({queryKey:['project-settings-memberships',space.id,token],enabled:canAssign,
    queryFn:({signal})=>collection(`${spacePath(space.id)}/memberships`,'memberships',{token,signal})});
  const eligible=(members.data??[]).filter(member=>member.status==='active'&&member.account_status==='active'&&member.account_verified);
  const membershipIds=canAssign?selected.filter(id=>eligible.some(member=>sameId(member.id,id))):[];
  const write=useWrite(space.id,body=>api(path,{token,method:subject?'PUT':'POST',body}),onSaved);
  const fields=detailFields[kind]??[];
  function submit(event) {
    event.preventDefault();
    const details=Object.fromEntries(fields.map(([key])=>[key,String(draft[key]??'').trim()||(key==='birth_date'?null:'')]));
    if(!name.trim()||(kind==='pet'&&!details.species)) {
      setValidation(new Error('Indica el nombre del proyecto y, para una mascota, su especie.'));
      return;
    }
    setValidation(null);
    write.mutate({display_name:name.trim(),details,...(subject?{expected_revision:original.revision}:{kind}),
      ...(membershipIds.length?{membership_ids:membershipIds}:{})});
  }
  async function discardAndReload() {
    const current=(await reload()).data?.subject;
    if(!current) return;
    if(current.archived_at) {onCancel();return;}
    setOriginal(current);setName(current.display_name);setDraft(current.details??{});write.reset();
  }
  return <form className="task-inline-form" onSubmit={submit}>
    <label>Nombre del proyecto<input required maxLength={200} value={name} onChange={event=>setName(event.target.value)} disabled={write.isPending}/></label>
    {!subject&&<label>Tipo de proyecto<select value={kind} onChange={event=>{setKind(event.target.value);setDraft({});}} disabled={write.isPending}>
      {Object.entries(kinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>}
    {fields.map(([key,label,limit,multiline,required])=>{
      const props={value:draft[key]??'',onChange:event=>setDraft({...draft,[key]:event.target.value}),disabled:write.isPending,required};
      return <label key={key}>{label}{limit==='size'?<select {...props}><option value="">Sin indicar</option>{Object.entries(sizes).map(([id,size])=><option key={id} value={id}>{size}</option>)}</select>
        :multiline?<textarea {...props} maxLength={limit}/>:<input {...props} type={limit==='date'?'date':'text'} maxLength={typeof limit==='number'?limit:undefined}/>}</label>;
    })}
    {!subject&&<fieldset className="fields" disabled={write.isPending}><legend>Cuidadores (opcional)</legend>
      {canAssign?<><Loading query={members} label="Cargando miembros del espacio…"/>
        {members.isSuccess&&!eligible.length&&<p>No hay miembros activos y verificados disponibles.</p>}
        {eligible.map(member=>{
          const checked=membershipIds.includes(member.id);
          return <label key={member.id}><input type="checkbox" checked={checked} disabled={!checked&&membershipIds.length>=100}
            onChange={event=>setSelected(event.target.checked?[...membershipIds,member.id]:membershipIds.filter(id=>id!==member.id))}/> {member.display_name}</label>;
        })}
        {membershipIds.length>=100&&<p>Has seleccionado el máximo de 100 cuidadores.</p>}
      </>:<p>Verifica tu cuenta para añadir cuidadores al crear el proyecto.</p>}
    </fieldset>}
    <ErrorText error={validation??write.error}/>
    {write.error?.status===409&&subject&&<button type="button" onClick={discardAndReload}>Descartar borrador y cargar ficha actual</button>}
    <div className="task-tools"><button type="submit" disabled={write.isPending}>{subject?'Guardar proyecto':'Crear proyecto'}</button>
      {subject&&<button type="button" disabled={write.isPending} onClick={onCancel}>Cancelar edición</button>}</div>
  </form>;
}

async function fileRequest(path,token,options={}) {
  const response=await fetch(path,{...options,headers:{Authorization:`Bearer ${token}`},cache:'no-store'});
  if(!response.ok) throw new ApiError(response.status,(await response.json().catch(()=>null))?.error);
  return response;
}

function uploadFile(path,token,method,file) {
  const body=new FormData();
  body.append('file',file);
  return fileRequest(path,token,{method,body});
}

function FileForm({photo=false,write}) {
  const input=useRef(null), [selection,setSelection]=useState(null), [validation,setValidation]=useState(null);
  const extensions=photo?'.jpg,.jpeg,.png,.webp':'.jpg,.jpeg,.png,.webp,.pdf';
  const max=photo?10:20;
  function select(event) {
    const file=event.target.files[0];
    const extension=file?.name.split('.').pop()?.toLowerCase();
    const message=file&&(!file.size||file.size>max*1024*1024?`El archivo debe tener entre 1 byte y ${max} MB.`:
      !extensions.split(',').includes(`.${extension}`)?`Selecciona un archivo ${photo?'JPG, PNG o WebP':'JPG, PNG, WebP o PDF'}.`:'');
    setValidation(message?new Error(message):null);
    setSelection(file&&!message?{file,requestId:crypto.randomUUID()}:null);
    write.reset();
  }
  return <form className="task-inline-form" onSubmit={event=>{
    event.preventDefault();
    if(selection) write.mutate(selection,{onSuccess:()=>{setSelection(null);if(input.current)input.current.value='';},
      onError:error=>{if(error.code==='attachment_failed')setSelection({...selection,requestId:crypto.randomUUID()});}});
  }}>
    <label>{photo?'Foto del proyecto':'Archivo del proyecto'}<input ref={input} type="file" accept={extensions} onChange={select} disabled={write.isPending}/></label>
    <ErrorText error={validation??write.error}/><div className="task-tools"><button type="submit" disabled={!selection||write.isPending}>{photo?'Subir foto':'Subir archivo'}</button></div>
  </form>;
}

function ProjectPhoto({path,token,space,admin,active,visible,refresh}) {
  const photo=`${path}/profile-photo`;
  const cache=useQueryClient();
  const key=['project-settings',photo,token];
  const query=useQuery({queryKey:key,enabled:visible,queryFn:async({signal})=>(await fileRequest(photo,token,{signal})).blob()});
  const [src,setSrc]=useState(null);
  useEffect(()=>{
    if(!query.data||!visible) {setSrc(null);return;}
    const url=URL.createObjectURL(query.data);
    setSrc(url);
    return ()=>URL.revokeObjectURL(url);
  },[query.data,visible]);
  const upload=useWrite(space.id,({file})=>uploadFile(photo,token,'PUT',file),async()=>{
    await Promise.all([refresh(),cache.invalidateQueries({queryKey:key,exact:true})]);
  });
  const remove=useWrite(space.id,()=>api(`${photo}/delete`,{token,method:'POST'}),async()=>{await refresh();cache.removeQueries({queryKey:key,exact:true});});
  return <>{visible&&<><Loading query={query} label="Cargando foto…"/>{src&&<img src={src} alt="Foto de perfil del proyecto" width="120" height="120" style={{objectFit:'cover',borderRadius:12}}/>}</>}
    {admin&&active&&<><FileForm photo write={upload}/>{visible&&<div className="task-tools"><button type="button" className="danger-button" disabled={remove.isPending||upload.isPending} onClick={()=>{if(window.confirm('¿Eliminar la foto del proyecto?'))remove.mutate();}}>Eliminar foto</button></div>}
      <ErrorText error={remove.error}/></>}</>;
}

function ProjectContent(context) {
  const {path,token,space,admin,active}=context;
  const participants=useQuery({queryKey:['participants',space.id,path.split('/').at(-1)],enabled:!admin,
    queryFn:({signal})=>collection(`${path}/participants`,'participants',{token,signal})});
  const responsible=participants.data?.some(item=>!item.revoked_at&&item.role==='responsible'&&sameId(item.membership_id,space.membership_id))??false;
  const manager=admin||space.kind==='personal'&&responsible;
  return <>
    {!admin&&participants.isError&&<Loading query={participants}/>}
    <Instructions {...context} responsible={responsible} manager={manager}/>
    <section className="task-section"><Disclosure label="Notas e incidencias del proyecto"><ProjectNotes {...context}/></Disclosure></section>
    <section className="task-section"><Disclosure label="Archivos adjuntos del proyecto"><ProjectFiles {...context} canWrite={active&&manager}/></Disclosure></section>
  </>;
}

function Instructions(context) {
  const {path,token,active,admin,responsible,manager}=context;
  const endpoint=`${path}/instructions`, versions=`${path}/instruction-versions`, requests=`${path}/instruction-change-requests`;
  const current=useEndpoint(endpoint,token);
  const cache=useQueryClient();
  const [draft,setDraft]=useState(null);
  const version=current.data?.current_version;
  const mayPropose=admin||responsible;
  const refresh=()=>Promise.all([current.refetch(),...([versions,requests].map(target=>cache.invalidateQueries({queryKey:['project-settings',target,token]})))]);
  return <section className="task-section">
    <h3>Instrucciones del proyecto</h3>
    <Loading query={current}/>
    {current.data&&<>{version?<><strong>Versión vigente: {version.version_number}</strong><p style={textStyle}>{version.content}</p></>:<p>No hay instrucciones publicadas.</p>}
      {active&&(draft?<InstructionDraft key={draft.mode} {...context} {...{draft,endpoint,requests,refresh}} current={current} onClose={()=>setDraft(null)}/>
        :<div className="task-tools">{manager&&<button type="button" onClick={()=>setDraft({mode:'publish',version})}>Editar instrucciones</button>}
          {mayPropose&&<button type="button" onClick={()=>setDraft({mode:'propose',version})}>Proponer cambio</button>}</div>)}</>}
    <Disclosure label="Versiones publicadas"><InstructionVersions path={versions} token={token}/></Disclosure>
    {mayPropose&&<Disclosure label="Solicitudes de cambio"><InstructionRequests {...context} path={requests} version={version} ready={Boolean(current.data)} refresh={refresh}/></Disclosure>}
  </section>;
}

function InstructionDraft({space,token,draft,endpoint,requests,refresh,current,onClose}) {
  const proposed=draft.mode==='propose';
  const [base,setBase]=useState(draft.version?.id??null);
  const [content,setContent]=useState(draft.version?.content??'');
  const version=current.data?.current_version;
  const observed=version?.id??null;
  const stale=Boolean(current.data)&&base!==observed;
  const write=useWrite(space.id,({content,reason})=>proposed
    ?api(requests,{token,method:'POST',body:{proposed_content:content,base_version_id:base,reason}})
    :api(endpoint,{token,method:'PUT',body:{content,expected_version_id:base}}),async()=>{await refresh();onClose();});
  return <form className="task-inline-form" onSubmit={event=>{
    event.preventDefault();
    if(!stale&&content.trim()) write.mutate({content:content.trim(),reason:field(new FormData(event.currentTarget),'reason')});
  }}>
    <label>Contenido de las instrucciones<textarea required maxLength={100000} rows={6} disabled={write.isPending} value={content} onChange={event=>setContent(event.target.value)}/></label>
    {proposed&&<label>Motivo de la propuesta<textarea name="reason" maxLength={5000} disabled={write.isPending}/></label>}
    <ErrorText error={write.error}/>
    {write.error?.status===409&&!stale&&<button type="button" onClick={()=>current.refetch()}>Consultar versión vigente</button>}
    {stale&&<><p role="alert">Las instrucciones cambiaron. Compara tu borrador con la versión vigente antes de continuar.</p>
      <button type="button" disabled={write.isPending} onClick={()=>{setBase(observed);write.reset();}}>Usar la versión vigente como base</button></>}
    <div className="task-tools"><button type="submit" disabled={stale||write.isPending||!content.trim()}>{proposed?'Enviar propuesta':'Publicar instrucciones'}</button>
      <button type="button" disabled={write.isPending} onClick={onClose}>Cancelar borrador</button></div>
  </form>;
}

function InstructionVersions({path,token}) {
  const query=usePages(path,token);
  return <PagedList {...{query}} name="versions" empty="No hay versiones publicadas." render={version=><li key={version.id}>
    <strong>Versión {version.version_number}</strong><small>{stamp(version.created_at)}</small><p style={textStyle}>{version.content}</p></li>}/>;
}

function InstructionRequests(context) {
  const query=usePages(context.path,context.token);
  return <PagedList {...{query}} name="change_requests" empty="No hay solicitudes de cambio." render={request=><InstructionRequest key={request.id} {...context} request={request}/>}/>;
}

function InstructionRequest({path,token,space,active,admin,request,version,ready,refresh}) {
  const [review,setReview]=useState('');
  const write=useWrite(space.id,({action,comment})=>api(`${path}/${encodeURIComponent(request.id)}/${action}`,{token,method:'POST',
    body:action==='withdraw'?undefined:{review_comment:comment}}),async()=>{await refresh();setReview('');});
  const pending=active&&request.status==='pending';
  const stale=ready&&(request.base_version_id??null)!==(version?.id??null);
  return <li><strong>{requestStates[request.status]??request.status}</strong><small>{stamp(request.created_at)}</small>
    <p style={textStyle}>{request.proposed_content}</p>{request.reason&&<p style={textStyle}>Motivo: {request.reason}</p>}
    {request.review_comment&&<p style={textStyle}>Comentario de revisión: {request.review_comment}</p>}
    {pending&&stale&&<p>La propuesta se basa en una versión anterior.</p>}
    {pending&&admin&&(review?<form className="task-inline-form" onSubmit={event=>{
      event.preventDefault();write.mutate({action:review,comment:field(new FormData(event.currentTarget),'comment')});
    }}><label>Comentario de revisión<textarea name="comment" maxLength={5000} disabled={write.isPending}/></label><div className="task-tools">
      <button type="submit" disabled={write.isPending||review==='approve'&&(!ready||stale)}>{review==='approve'?'Confirmar aprobación':'Confirmar rechazo'}</button>
      <button type="button" disabled={write.isPending} onClick={()=>{setReview('');write.reset();}}>Cancelar revisión</button>
    </div></form>:<div className="task-tools">
      <button type="button" disabled={!ready||stale||write.isPending} onClick={()=>{write.reset();setReview('approve');}}>Aprobar propuesta</button>
      <button type="button" disabled={write.isPending} onClick={()=>{write.reset();setReview('reject');}}>Rechazar propuesta</button>
    </div>)}
    {pending&&!review&&sameId(request.requested_by_membership_id,space.membership_id)&&<button type="button" disabled={write.isPending} onClick={()=>write.mutate({action:'withdraw'})}>Retirar propuesta</button>}
    <ErrorText error={write.error}/>{write.error?.status===409&&<button type="button" onClick={refresh}>Actualizar propuestas</button>}
  </li>;
}

async function standaloneNotePage(path,token,signal,after) {
  const visited=new Set();
  // The endpoint also returns task notes. Advance opaque cursors until we can show a row or reach the end.
  while(true) {
    if(visited.has(after)) throw new Error('El servidor devolvió una página repetida.');
    visited.add(after);
    const page=await api(pagePath(path,after,20),{token,signal});
    const notes=page.notes.filter(note=>note.task_id==null);
    if(notes.length||!page.next_cursor) return {...page,notes};
    after=page.next_cursor;
  }
}

function ProjectNotes(context) {
  const {path,token,space,active}=context;
  const endpoint=`${path}/notes`;
  const [kind,setKind]=useState('');
  const [history,setHistory]=useState(false);
  const params=new URLSearchParams();
  if(kind)params.set('kind',kind);
  if(history)params.set('include_history','true');
  const listPath=params.size?`${endpoint}?${params}`:endpoint;
  const query=usePages(listPath,token,({signal,pageParam})=>standaloneNotePage(listPath,token,signal,pageParam));
  const refresh=()=>query.refetch();
  const write=useWrite(space.id,body=>api(endpoint,{token,method:'POST',body}),refresh);
  return <>{active&&<form className="task-inline-form" onSubmit={event=>{
    event.preventDefault();
    const form=event.currentTarget, values=new FormData(form), body=field(values,'body');
    if(body) write.mutate({kind:field(values,'kind'),body,client_request_id:crypto.randomUUID()},{onSuccess:()=>form.reset()});
  }}><label>Tipo de nota<select name="kind" disabled={write.isPending}>{Object.entries(noteKinds).map(([kind,label])=><option key={kind} value={kind}>{label}</option>)}</select></label>
    <label>Texto de la nota<textarea name="body" required maxLength={20000} disabled={write.isPending}/></label>
    <ErrorText error={write.error}/><div className="task-tools"><button type="submit" disabled={write.isPending}>Publicar nota</button></div>
  </form>}
    <div className="filters"><label>Filtrar por tipo<select aria-label="Filtrar notas por tipo" value={kind} onChange={event=>setKind(event.target.value)}><option value="">Todos los tipos</option>{Object.entries(noteKinds).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select></label>
      <label><input type="checkbox" checked={history} onChange={event=>setHistory(event.target.checked)}/> Incluir versiones anteriores</label></div>
    <PagedList {...{query}} name="notes" empty="No hay notas sin tarea." render={note=><ProjectNote key={note.id} {...context} {...{endpoint,refresh,note}}/>}/>
  </>;
}

function ProjectNote(context) {
  const {path,endpoint,token,space,admin,active,refresh,note}=context;
  const [action,setAction]=useState('');
  const write=useWrite(space.id,body=>api(endpoint,{token,method:'POST',body}),async()=>{await refresh();setAction('');});
  return <li><strong>{noteKinds[note.kind]??'Nota'} #{note.root_note_id??note.id}</strong>
    {note.superseded_by_note_id&&<> <span className="badge">Versión anterior</span></>}
    <small>{[note.author_display_name,stamp(note.created_at)].filter(Boolean).join(' · ')}</small>
    {note.thread_parent_note_id&&<p>En respuesta a la nota #{note.thread_parent_note_id}.</p>}<p style={textStyle}>{note.body}</p>
    <Disclosure label="Archivos de la nota"><LinkedAttachments subjectPath={path} {...{token,space}} target="care_note_id" targetId={note.id} label="Archivos de la nota" mutationKey={writeKey(space.id)} readOnly={!active}/></Disclosure>
    <Disclosure label="Consultar nota original"><NoteSnapshot path={`${endpoint}/${encodeURIComponent(note.id)}`} token={token}/></Disclosure>
    {note.supersedes_note_id&&<Disclosure label="Ver versiones de la nota"><NoteHistory path={`${endpoint}/${encodeURIComponent(note.id)}/history`} token={token}/></Disclosure>}
    {active&&!note.superseded_by_note_id&&(action?<form className="task-inline-form" key={action} onSubmit={event=>{
      event.preventDefault();const body=field(new FormData(event.currentTarget),'body');
      if(body) write.mutate(noteRequest(note,action,body,crypto.randomUUID()));
    }}><label>{action==='reply'?'Respuesta':'Corrección'}<textarea name="body" required maxLength={20000} defaultValue={action==='correct'?note.body:''} disabled={write.isPending}/></label>
      <ErrorText error={write.error}/><div className="task-tools"><button type="submit" disabled={write.isPending}>{action==='reply'?'Publicar respuesta':'Guardar corrección'}</button>
        <button type="button" disabled={write.isPending} onClick={()=>{write.reset();setAction('');}}>Cancelar</button></div></form>
      :<div className="task-tools"><button type="button" onClick={()=>setAction('reply')}>Responder</button>
        {(admin||sameId(note.author_membership_id,space.membership_id))&&<button type="button" onClick={()=>setAction('correct')}>Corregir nota</button>}</div>)}
    {note.incident_case&&<ProjectIncident {...context} incident={note.incident_case}/>}
  </li>;
}

function NoteSnapshot({path,token}) {
  const query=useQuery({queryKey:['project-note',path],queryFn:({signal})=>api(path,{token,signal}),staleTime:0});
  if(query.isPending)return <p role="status">Cargando nota…</p>;
  if(query.isError)return <><ErrorText error={query.error}/><button type="button" onClick={()=>query.refetch()}>Reintentar</button></>;
  const {note}=query.data;
  return <dl><dt>Autor</dt><dd>{note.author_display_name||'No disponible'}</dd><dt>Publicación</dt><dd>{stamp(note.created_at)}</dd><dt>Contenido registrado</dt><dd style={textStyle}>{note.body}</dd>{note.superseded_by_note_id&&<><dt>Corregida por</dt><dd>Nota #{note.superseded_by_note_id}</dd></>}</dl>;
}

function NoteHistory({path,token}) {
  const query=usePages(path,token);
  return <PagedList {...{query}} name="notes" empty="No hay versiones." render={note=><li key={note.id}><small>{stamp(note.created_at)}</small><p style={textStyle}>{note.body}</p></li>}/>;
}

function ProjectIncident({path,token,space,incident,active,refresh}) {
  const [action,setAction]=useState('');
  const target=`${path}/incidents/${encodeURIComponent(incident.id)}`;
  const events=`${target}/events`;
  const client=useQueryClient();
  const actions=active?incidentActions(incident):[];
  const roster=useQuery({queryKey:['participants',space.id,path.split('/').at(-1)],enabled:action==='assign',
    queryFn:({signal})=>collection(`${path}/participants`,'participants',{token,signal})});
  const eligible=(roster.data??[]).filter(person=>person.role==='caregiver'&&!person.revoked_at&&!sameId(person.membership_id,incident.assigned_membership_id));
  const write=useWrite(space.id,body=>api(`${target}/actions`,{token,method:'POST',body}),async()=>{
    await Promise.all([refresh(),client.invalidateQueries({queryKey:['project-settings',events,token]})]);setAction('');
  });
  function submit(event) {
    event.preventDefault();
    const values=new FormData(event.currentTarget), comment=field(values,'comment');
    if(action==='resolve'&&!comment) return;
    write.mutate({action,expected_revision:incident.revision,client_request_id:crypto.randomUUID(),
      ...(action==='resolve'?{comment}:action==='assign'?{assigned_membership_id:field(values,'member')}:{})});
  }
  return <><p><strong>{incidentStates[incident.status]??incident.status}</strong> · {incident.assigned_display_name??'Sin asignar'}</p>
    <Disclosure label="Archivos de la incidencia"><LinkedAttachments subjectPath={path} {...{token,space}} target="incident_case_id" targetId={incident.id} label="Archivos de la incidencia" mutationKey={writeKey(space.id)} readOnly={!active}/></Disclosure>
    <Disclosure label="Historial de la incidencia"><IncidentEvents path={events} token={token}/></Disclosure>
    {actions.includes(action)?<form className="task-inline-form" key={action} onSubmit={submit}>
      {action==='resolve'&&<label>Comentario de resolución<textarea name="comment" required maxLength={20000} disabled={write.isPending}/></label>}
      {action==='assign'&&<><Loading query={roster}/>{roster.isSuccess&&(eligible.length?<label>Cuidador<select name="member" required defaultValue="" disabled={write.isPending}>
        <option value="" disabled>Seleccionar…</option>{eligible.map(person=><option key={person.membership_id} value={person.membership_id}>{person.display_name}</option>)}</select></label>:<p>No hay otros cuidadores disponibles.</p>)}</>}
      <ErrorText error={write.error}/>{write.error?.status===409&&<button type="button" onClick={refresh}>Actualizar incidencia</button>}
      <div className="task-tools"><button type="submit" disabled={write.isPending||action==='assign'&&!eligible.length}>Confirmar: {incidentLabels[action]}</button>
        <button type="button" disabled={write.isPending} onClick={()=>{write.reset();setAction('');}}>Cancelar</button></div>
    </form>:<div className="task-tools">{actions.map(action=><button type="button" key={action} onClick={()=>{write.reset();setAction(action);}}>{incidentLabels[action]}</button>)}</div>}
  </>;
}

function IncidentEvents({path,token}) {
  const query=usePages(path,token);
  return <PagedList {...{query}} name="events" empty="No hay cambios registrados." render={event=><li key={event.id}><strong>{eventLabels[event.action]??event.action}</strong>
    <small>{[event.actor_display_name,stamp(event.created_at)].filter(Boolean).join(' · ')}</small>{event.to_display_name&&<p>{event.to_display_name}</p>}
    {event.resolution_comment&&<p style={textStyle}>{event.resolution_comment}</p>}</li>}/>;
}

function ProjectFiles({path,token,space,canWrite}) {
  const endpoint=`${path}/attachments`;
  const query=usePages(endpoint,token);
  const itemPath=id=>`${endpoint}/${encodeURIComponent(id)}`;
  const upload=useWrite(space.id,async({file,requestId})=>{
    const response=await uploadFile(`${endpoint}?${new URLSearchParams({client_request_id:requestId})}`,token,'POST',file);
    const result=await response.json();
    if(result.status==='failed'||result.status==='deleted') throw new ApiError(response.status,{code:'attachment_failed',message:'No se pudo guardar el archivo. Vuelve a intentarlo.'});
    if(response.status===202||result.status==='pending') throw new Error('El archivo todavía se está procesando. Vuelve a intentarlo.');
  },()=>query.refetch());
  const remove=useWrite(space.id,id=>api(`${itemPath(id)}/delete`,{token,method:'POST'}),()=>query.refetch());
  const download=useMutation({mutationFn:async item=>{
    const response=await fileRequest(`${itemPath(item.id)}/content`,token);
    const url=URL.createObjectURL(await response.blob());
    const link=document.createElement('a');
    link.href=url;link.download=item.filename;document.body.append(link);link.click();link.remove();
    setTimeout(()=>URL.revokeObjectURL(url),1000);
  }});
  return <>{canWrite&&<FileForm write={upload}/>}
    <PagedList {...{query}} name="attachments" empty="No hay archivos adjuntos al proyecto." render={item=><li key={item.id}>
      <strong style={textStyle}>{item.filename}</strong><small>{item.uploader_display_name}</small>
      <div className="task-tools"><button type="button" disabled={download.isPending} aria-label={`Descargar ${item.filename}`} onClick={()=>download.mutate(item)}>Descargar</button>
        {canWrite&&<button type="button" className="danger-button" disabled={remove.isPending} aria-label={`Eliminar ${item.filename}`} onClick={()=>{if(window.confirm(`¿Eliminar «${item.filename}»?`))remove.mutate(item.id);}}>Eliminar</button>}</div>
      <ErrorText error={download.variables?.id===item.id?download.error:null}/><ErrorText error={remove.variables===item.id?remove.error:null}/>
    </li>}/>
  </>;
}
