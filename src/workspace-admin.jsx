import React, {useEffect, useState} from 'react';
import {useMutation, useQuery, useQueryClient} from '@tanstack/react-query';
import {api, collection, contactsPath, pagePath, projectPath, projectsPath, sameId, spacePath, spacesPath} from './api.js';
import {communicationsKey,incomingInvitationsKey} from './communications-api.js';
import {liveQueryOptions} from './communications-realtime.js';
import {Icon} from './icons.jsx';
import './workspace-admin.css';

const incomingPath='/v1/invitations/incoming';
const roleNames={admin:'Administrador',member:'Miembro'};
const inviteStatuses={pending:'Pendiente',accepted:'Aceptada',revoked:'Revocada',expired:'Caducada'};
const verified=account=>Boolean(account?.account_verified||account?.email_verified_at||account?.totp_enabled);
const fields=event=>{
  event.preventDefault();
  return Object.fromEntries(new FormData(event.currentTarget));
};

function useWrite(token, keys) {
  const client=useQueryClient();
  return useMutation({
    mutationFn:({path,method='POST',body})=>api(path,{token,method,body}),
    onSuccess:()=>Promise.all(keys.map(queryKey=>client.invalidateQueries({queryKey}))),
  });
}

function Feedback({write,message}) {
  if(write.isError)return <p className="error" role="alert">{write.error.message}</p>;
  if(write.isSuccess&&message)return <p role="status">{message}</p>;
  return null;
}

function Read({query,empty,children}) {
  if(query.isPending)return <p role="status">Cargando…</p>;
  if(query.isError)return <p className="error" role="alert">{query.error.message} <button type="button" onClick={()=>query.refetch()}>Reintentar</button></p>;
  return query.data.length ? children(query.data) : <p className="empty">{empty}</p>;
}

function WorkspaceForm({space,token}) {
  const write=useWrite(token,[['spaces']]);
  const legend=space?'Editar espacio':'Crear espacio';
  return <form onSubmit={event=>{
    const form=event.currentTarget;
    const {name,timezone,kind}=fields(event);
    if(!name.trim()||!timezone.trim())return;
    write.mutate({path:space?spacePath(space.id):spacesPath,method:space?'PUT':'POST',body:{name:name.trim(),timezone:timezone.trim(),...(!space&&{kind})}},
      {onSuccess:()=>{if(!space)form.reset();}});
  }}>
    <fieldset className="form-grid" disabled={write.isPending}>
      <legend>{legend}</legend>
      <label>Nombre<input key={space?.name} name="name" defaultValue={space?.name} required maxLength={200}/></label>
      {!space&&<label>Tipo<select name="kind" defaultValue="personal"><option value="personal">Personal</option><option value="business">Empresa</option></select></label>}
      <label>Zona horaria<input key={space?.timezone} name="timezone" defaultValue={space?.timezone||'UTC'} required/></label>
      <button className={space?undefined:'primary'}>{space?'Guardar cambios':legend}</button>
      <Feedback write={write} message={space?'Cambios guardados.':'Espacio creado.'}/>
    </fieldset>
  </form>;
}

function Incoming({token,account,query}) {
  const key=incomingInvitationsKey(token);
  const affected=[key,['spaces'],communicationsKey(token,'notifications')];
  const accept=useWrite(token,affected);
  const code=useWrite(token,affected);
  const canUseCode=Boolean(account?.email_verified_at);
  return <section className="wa-queue" aria-label="Invitaciones recibidas">
    <h2>Invitaciones recibidas</h2>
    <Read query={query} empty="No hay invitaciones recibidas.">{items=><ul className="wa-incoming">{items.map(item=><li key={item.id}>
      <div><strong>{item.workspace_name}</strong><span>De {item.inviter_name}</span>{item.subject_name&&<span>Proyecto: {item.subject_name}</span>}</div>
      <button type="button" aria-label={`Aceptar invitación de ${item.workspace_name}`} disabled={accept.isPending||code.isPending}
        onClick={()=>accept.mutate({path:`${incomingPath}/${encodeURIComponent(item.id)}/accept`})}>Aceptar</button>
    </li>)}</ul>}</Read>
    <Feedback write={accept} message="Invitación aceptada."/>
    {canUseCode?<details className="wa-disclosure"><summary>Tengo un código de invitación</summary><form onSubmit={event=>{
      const form=event.currentTarget;
      const value=fields(event).token.trim();
      if(value)code.mutate({path:'/v1/invitations/accept',body:{token:value}},{onSuccess:()=>form.reset()});
    }}><fieldset className="form-grid" disabled={accept.isPending||code.isPending}>
      <legend>Aceptar con código</legend>
      <label>Código de invitación<input name="token" required autoComplete="off"/></label>
      <button>Aceptar código</button><Feedback write={code} message="Invitación aceptada."/>
    </fieldset></form></details>:<p>Verifica tu correo para aceptar invitaciones enviadas por correo.</p>}
  </section>;
}

async function allMemberships(path, auth) {
  const items=[];
  const seen=new Set();
  let after='';
  do {
    if(seen.has(after))throw new Error('El servidor devolvió una página repetida.');
    seen.add(after);
    const result=await api(`${pagePath(path,after,100)}&status=all`,auth);
    items.push(...result.memberships);
    after=result.next_cursor;
  } while(after);
  return items;
}

function RowAction({icon,label,target,...props}) {
  return <button type="button" className="wa-icon" aria-label={`${label}: ${target}`} title={label} {...props}><Icon name={icon}/></button>;
}

function Confirmation({columns,label,write,apply,action,cancel,children}) {
  return <tr className="wa-confirm" role="row"><td role="cell" colSpan={columns}><div role="group" aria-label={label}>
    <p>{children}</p>
    <div className="wa-confirm-actions">
      <button type="button" disabled={write.isPending} onClick={cancel}>Cancelar</button>
      <button type="button" disabled={write.isPending} onClick={apply}>{action}</button>
    </div>
    <Feedback write={write}/>
  </div></td></tr>;
}

function Members({space,account,token}) {
  const path=`${spacePath(space.id)}/memberships`;
  const key=['workspace-admin-members',space.id,token];
  const query=useQuery({queryKey:key,queryFn:({signal})=>allMemberships(path,{token,signal})});
  const write=useWrite(token,[key,['spaces'],['workspace-admin-invitations',space.id],['members',space.id]]);
  const [confirm,setConfirm]=useState(null);
  function choose(member,action){
    write.reset();
    setConfirm({member,action});
  }
  function apply(){
    const {member,action}=confirm;
    const memberPath=`${path}/${encodeURIComponent(member.id)}`;
    write.mutate(action==='role'?{path:`${memberPath}/role`,method:'PUT',body:{role:member.role==='admin'?'member':'admin',expected_role:member.role}}:
      {path:`${memberPath}/revoke`},{onSuccess:()=>setConfirm(null),onError:error=>{if(error.status===409)query.refetch();}});
  }
  return <section><h2>Miembros</h2>
    <Read query={query} empty="No hay miembros.">{members=><table className="wa-register" role="table" aria-label="Miembros del espacio">
      <thead><tr><th>Nombre</th><th>Rol</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>{members.map(member=>{
        const lastAdmin=member.role==='admin'&&member.account_status==='active'&&!members.some(other=>other.id!==member.id&&other.role==='admin'&&other.status==='active'&&other.account_status==='active');
        const active=member.status==='active';
        const canChange=active&&!lastAdmin&&!space.archived_at&&(member.role==='admin'||verified(account)&&member.account_verified&&member.account_status==='active');
        return <React.Fragment key={member.id}><tr role="row"><td role="cell"><strong>{member.display_name}{sameId(member.id,space.membership_id)&&' (tú)'}</strong><span className="wa-secondary">{member.email}</span></td>
          <td role="cell"><span className="wa-mobile-label" aria-hidden="true">Rol: </span><span>{roleNames[member.role]}</span></td><td role="cell"><span className="wa-mobile-label" aria-hidden="true">Estado: </span><span>{active?'Activo':'Retirado'}</span></td><td role="cell" className="wa-row-controls">
            {canChange&&<RowAction icon="edit" label="Cambiar rol" target={member.display_name} disabled={write.isPending} onClick={()=>choose(member,'role')}/>}
            {active&&!lastAdmin&&<RowAction icon="trash" label="Retirar miembro" target={member.display_name} disabled={write.isPending} onClick={()=>choose(member,'revoke')}/>}
            {lastAdmin&&active&&'Último administrador'}
          </td></tr>
          {confirm?.member.id===member.id&&<Confirmation columns={4} label="Confirmar cambio de miembro" write={write} apply={apply}
            action={confirm.action==='role'?'Confirmar cambio':'Confirmar retirada'} cancel={()=>{setConfirm(null);write.reset();}}>{confirm.action==='role'?
            `Cambiar el rol de ${confirm.member.display_name} a ${roleNames[confirm.member.role==='admin'?'member':'admin']}.`:
            `Retirar a ${confirm.member.display_name} de este espacio.`}</Confirmation>}
        </React.Fragment>;
      })}</tbody></table>}</Read>
  </section>;
}

function InviteForm({space,token,keyToRefresh,projects,projectsQuery}) {
  const [channel,setChannel]=useState('email');
  const contacts=useQuery({queryKey:['workspace-invite-contacts',token],enabled:channel==='contact_user_id',
    queryFn:({signal})=>collection(contactsPath,'contacts',{token,signal})});
  const write=useWrite(token,[keyToRefresh]);
  const admin=space.role==='admin';
  return <form onSubmit={event=>{
    const form=event.currentTarget;
    const input=fields(event);
    const target=input[channel]?.trim();
    if(!target||(!admin&&!input.project))return;
    write.mutate({path:`${spacePath(space.id)}/invitations`,body:{[channel]:target,workspace_role:'member',
      ...(input.project&&{subject_id:input.project,subject_role:'caregiver'})}}, {onSuccess:()=>form.reset()});
  }}><fieldset className="form-grid" disabled={write.isPending}>
    <legend>Enviar invitación</legend>
    <label>Enviar por<select aria-label="Enviar por" value={channel} onChange={event=>{setChannel(event.target.value);write.reset();}}>
      <option value="email">Correo electrónico</option><option value="contact_user_id">Contacto</option><option value="contact_code">Código de contacto</option>
    </select></label>
    {channel==='email'?<label>Correo electrónico<input name="email" type="email" required/></label>:
      channel==='contact_code'?<label>Código de contacto<input name="contact_code" required/></label>:
        <Read query={contacts} empty="No tienes contactos.">{items=><label>Contacto<select aria-label="Contacto" name="contact_user_id" defaultValue="" required>
          <option value="" disabled>Seleccionar contacto</option>{items.map(item=><option key={item.user_id} value={item.user_id}>{item.display_name}</option>)}
        </select></label>}</Read>}
    {projectsQuery.isError&&<p className="error" role="alert">{projectsQuery.error.message} <button type="button" onClick={()=>projectsQuery.refetch()}>Reintentar</button></p>}
    <label>{admin?'Proyecto (opcional)':'Proyecto'}<select name="project" defaultValue="" required={!admin}>
      <option value="" disabled={!admin}>{admin?'Sin proyecto':'Seleccionar proyecto'}</option>
      {projects.map(project=><option key={project.id} value={project.id}>{project.display_name}</option>)}
    </select></label>
    <button className="primary" disabled={channel==='contact_user_id'&&!contacts.data?.length}>Enviar invitación</button>
    <Feedback write={write} message="Invitación enviada."/>
  </fieldset></form>;
}

function Outgoing({space,account,token}) {
  const admin=space.role==='admin';
  const path=`${spacePath(space.id)}/invitations`;
  const key=['workspace-admin-invitations',space.id,token];
  const canInvite=verified(account)&&!space.archived_at;
  const query=useQuery({queryKey:key,queryFn:({signal})=>collection(path,'invitations',{token,signal})});
  const projectsQuery=useQuery({queryKey:['workspace-invite-projects',space.id,space.role,space.membership_id,token],enabled:canInvite,
    queryFn:async({signal})=>{
      const auth={token,signal};
      const projects=(await collection(projectsPath(space.id),'subjects',auth)).filter(project=>!project.archived_at);
      if(admin)return projects;
      const allowed=await Promise.all(projects.map(async project=>{
        const roster=await collection(`${projectPath(space.id,project.id)}/participants`,'participants',auth);
        return roster.some(member=>sameId(member.membership_id,space.membership_id)&&member.role==='responsible');
      }));
      return projects.filter((_,index)=>allowed[index]);
    }});
  const write=useWrite(token,[key]);
  const [confirm,setConfirm]=useState(null);
  const projects=projectsQuery.data||[];
  return <section><h2>Invitaciones enviadas</h2>
    {!verified(account)&&<p>Verifica tu correo o activa la autenticación de dos factores para invitar.</p>}
    {canInvite&&(admin||projects.length>0)&&<details className="wa-disclosure"><summary>Nueva invitación</summary><InviteForm space={space} token={token} keyToRefresh={key} projects={projects} projectsQuery={projectsQuery}/></details>}
    {canInvite&&!admin&&projectsQuery.isError&&<p className="error" role="alert">{projectsQuery.error.message} <button type="button" onClick={()=>projectsQuery.refetch()}>Reintentar</button></p>}
    <Read query={query} empty="No hay invitaciones enviadas.">{items=><table className="wa-register" role="table" aria-label="Invitaciones enviadas">
      <thead><tr><th>Correo electrónico</th><th>Estado</th><th>Acciones</th></tr></thead>
      <tbody>{items.map(item=><React.Fragment key={item.id}><tr role="row"><td role="cell">{item.email}</td><td role="cell"><span className="wa-mobile-label" aria-hidden="true">Estado: </span><span>{inviteStatuses[item.status]}</span></td><td role="cell" className="wa-row-controls">
        {['pending','expired'].includes(item.status)&&<RowAction icon="trash" label="Revocar invitación" target={item.email} disabled={write.isPending} onClick={()=>{write.reset();setConfirm(item);}}/>}
      </td></tr>
        {confirm?.id===item.id&&<Confirmation columns={3} label="Confirmar revocación" write={write} action="Confirmar revocación"
          apply={()=>write.mutate({path:`${path}/${encodeURIComponent(item.id)}/revoke`},{onSuccess:()=>setConfirm(null)})}
          cancel={()=>{setConfirm(null);write.reset();}}>Revocar la invitación de {confirm.email}.</Confirmation>}
      </React.Fragment>)}</tbody>
    </table>}</Read>
  </section>;
}

export function WorkspaceAdmin({space,account,token}) {
  const admin=space?.role==='admin';
  const [,setUrl]=useState(window.location.href);
  useEffect(()=>{
    const sync=()=>setUrl(window.location.href);
    window.addEventListener('popstate',sync);
    return ()=>window.removeEventListener('popstate',sync);
  },[]);
  const url=new URL(window.location.href);
  const tabs=[['configuracion','Configuración'],...(admin?[['miembros','Miembros']]:[]),['invitaciones','Invitaciones']];
  const requested=url.searchParams.get('vista');
  const active=tabs.some(([id])=>id===requested)?requested:'invitaciones';
  const incoming=useQuery({queryKey:incomingInvitationsKey(token),queryFn:({signal})=>collection(incomingPath,'invitations',{token,signal}),...liveQueryOptions});
  const pending=incoming.data?.length;
  return <section className="panel wa" key={token}>
    <header className="wa-header">
      <h1>{space?.name||'Espacios e invitaciones'}</h1>
      {space?.archived_at&&<span className="wa-archived">Archivado</span>}
    </header>
    <nav className="wa-tabs" aria-label="Administración de espacios">
      {tabs.map(([id,label])=>{
        const next=new URL(url);
        if(space)next.searchParams.set('espacio',space.id);
        next.searchParams.set('vista',id);
        const href=next.pathname+next.search;
        const hasPending=id==='invitaciones'&&pending>0;
        return <a key={id} href={href} aria-current={active===id?'page':undefined}
          aria-label={hasPending?`${label}: ${pending} ${pending===1?'recibida':'recibidas'}`:undefined} onClick={event=>{
          if(event.button||event.ctrlKey||event.metaKey||event.shiftKey||event.altKey)return;
          event.preventDefault();
          if(active!==id){
            window.history.pushState(null,'',href);
            // The shell and this view both track browser history.
            window.dispatchEvent(new PopStateEvent('popstate'));
          }
        }}>{label}{hasPending&&<span className="wa-pending" aria-hidden="true">{pending}</span>}</a>;
      })}
    </nav>
    <div className="wa-content">
      {active==='configuracion'&&<React.Fragment key={`config/${space?.id??''}`}>
        {space&&<section><h2>Datos del espacio</h2>
          {admin&&!space.archived_at?<WorkspaceForm space={space} token={token}/>:<dl className="wa-facts">
            <div><dt>Nombre</dt><dd>{space.name}</dd></div>
            <div><dt>Zona horaria</dt><dd>{space.timezone||'UTC'}</dd></div>
          </dl>}
        </section>}
        {space?<details className="wa-disclosure"><summary>Crear otro espacio</summary><WorkspaceForm token={token}/></details>:<WorkspaceForm token={token}/>}
      </React.Fragment>}
      {active==='miembros'&&admin&&<Members key={space.id} space={space} account={account} token={token}/>}
      {active==='invitaciones'&&<>
        <Incoming token={token} account={account} query={incoming}/>
        {space&&(admin||space.kind==='personal')&&<Outgoing key={space.id} space={space} account={account} token={token}/>}
      </>}
    </div>
  </section>;
}
