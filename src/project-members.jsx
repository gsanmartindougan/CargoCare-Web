import {useEffect,useId,useRef,useState} from 'react';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api,collection,projectPath,sameId,spacePath} from './api.js';
import {Icon} from './icons.jsx';

const roles={caregiver:'Cuidador',responsible:'Responsable'};

export function ProjectMembers({token,space,project,account,onClose}) {
  const dialog=useRef(null);
  const title=useId();
  const [role,setRole]=useState('caregiver');
  const [member,setMember]=useState('');
  const [relationship,setRelationship]=useState('');
  const [revoke,setRevoke]=useState(null);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const [showHistory,setShowHistory]=useState(false);
  const cache=useQueryClient();
  const projectId=String(project.id);
  const path=`${projectPath(space.id,projectId)}/participants`;
  const participantKey=['participants',space.id,projectId];
  const participants=useQuery({queryKey:participantKey,staleTime:0,queryFn:({signal})=>collection(path,'participants',{token,signal})});
  const roster=participants.data||[];
  const admin=space.role==='admin';
  const personalResponsible=space.kind==='personal'&&roster.some(person=>person.role==='responsible'&&!person.revoked_at&&sameId(person.membership_id,space.membership_id));
  const canSeeHistory=admin||personalResponsible;
  const history=useQuery({queryKey:[...participantKey,'history'],enabled:canSeeHistory&&showHistory,queryFn:({signal})=>collection(`${path}?include_revoked=true`,'participants',{token,signal})});
  const revoked=history.data?.filter(person=>person.revoked_at)||[];
  const archived=Boolean(space.archived_at||project.archived_at);
  const canGrant=admin&&!archived&&account?.account_verified===true;
  const members=useQuery({queryKey:['members',space.id],enabled:canGrant,queryFn:({signal})=>collection(`${spacePath(space.id)}/memberships`,'memberships',{token,signal})});
  const eligible=(members.data||[]).filter(person=>person.status==='active'&&person.account_status==='active'&&person.account_verified&&
    !roster.some(grant=>sameId(grant.membership_id,person.id)&&grant.role===role&&!grant.revoked_at));
  const canRevoke=person=>admin||(personalResponsible&&person.role==='caregiver');

  useEffect(()=>{
    const element=dialog.current;
    element.showModal();
    return ()=>element.close();
  },[]);

  async function changeAccess(target,body,after,message) {
    setBusy(true);setError('');setNotice('');
    try {
      await api(target,{token,method:'POST',body});
      after();
      await cache.invalidateQueries({queryKey:participantKey});
      setNotice(message);
    } catch (e) {setError(e.message);}
    finally {setBusy(false);}
  }

  function add(event) {
    event.preventDefault();
    if(busy||!canGrant||participants.isFetching||participants.isError||members.isError||!eligible.some(person=>sameId(person.id,member))) return;
    void changeAccess(path,{membership_id:member,role,relationship_label:relationship.trim()},()=>{setMember('');setRelationship('');},'Acceso añadido.');
  }

  function remove() {
    if(busy||!revoke||!canRevoke(revoke)||participants.isFetching||participants.isError) return;
    void changeAccess(`${path}/${encodeURIComponent(revoke.id)}/revoke`,undefined,()=>setRevoke(null),'Acceso retirado.');
  }

  return <dialog className="drawer" ref={dialog} aria-labelledby={title} onCancel={event=>{event.preventDefault();if(!busy) onClose();}}>
    <header className="drawer-head"><h2 id={title}>Participantes de {project.display_name}</h2>
      <button type="button" className="text-button icon-button" aria-label="Cerrar participantes" title="Cerrar participantes" disabled={busy} onClick={onClose}><Icon name="close"/></button></header>
    <div className="fields">
      {error&&<p className="error" role="alert">{error}</p>}
      {notice&&<p className="notice" role="status">{notice}</p>}
      {participants.isPending?<p role="status">Cargando participantes…</p>:participants.isError?<div><p className="error" role="alert">{participants.error.message}</p><button type="button" onClick={()=>participants.refetch()}>Reintentar participantes</button></div>:<>
        {roster.length?<table aria-label="Participantes"><thead><tr><th scope="col">Nombre</th><th scope="col">Rol</th><th scope="col">Relación</th>{(admin||personalResponsible)&&<th scope="col">Acciones</th>}</tr></thead><tbody>
          {roster.map(person=><tr key={person.id}><td data-label="Nombre"><strong>{person.display_name}</strong></td><td data-label="Rol">{roles[person.role]||person.role}</td><td data-label="Relación">{person.relationship_label||'—'}</td>
            {(admin||personalResponsible)&&<td data-label="Acciones">{canRevoke(person)&&<button type="button" className="text-button icon-button danger-button" title="Retirar acceso" aria-label={`Retirar acceso de ${person.display_name} (${roles[person.role]})`} disabled={busy||participants.isFetching||!!revoke} onClick={()=>{setRevoke(person);setError('');setNotice('');}}><Icon name="trash"/></button>}</td>}
          </tr>)}
        </tbody></table>:<p>No hay participantes con acceso activo.</p>}
        {canSeeHistory&&<details className="task-section" onToggle={event=>setShowHistory(event.currentTarget.open)}><summary>Historial de accesos retirados</summary>
          {showHistory&&(history.isPending?<p role="status">Cargando historial…</p>:history.isError?<p role="alert" className="error">{history.error.message} <button type="button" onClick={()=>history.refetch()}>Reintentar historial</button></p>:revoked.length?<ul className="task-timeline">{revoked.map(person=><li key={person.id}><strong>{person.display_name}</strong><small>{roles[person.role]||person.role} · Retirado el {new Date(person.revoked_at).toLocaleString('es-ES')}</small></li>)}</ul>:<p>No hay accesos retirados.</p>)}
        </details>}
        {revoke&&<section aria-label="Confirmación de retirada" className="task-section">
          <p>¿Retirar el acceso de <strong>{revoke.display_name}</strong> como {roles[revoke.role]} en este proyecto?</p>
          <div className="actions"><button type="button" disabled={busy} onClick={()=>{setRevoke(null);setError('');}}>Conservar acceso</button><button type="button" className="danger-button" disabled={busy||participants.isFetching} onClick={remove}>Confirmar retirada</button></div>
        </section>}
        {archived?<p>No se pueden añadir participantes a un proyecto o espacio archivado.</p>:admin&&!canGrant?<p>Verifica tu cuenta por correo o activa TOTP para añadir participantes.</p>:personalResponsible&&!admin?<p>Solo la administración del espacio puede consultar el directorio para añadir participantes.</p>:null}
        {canGrant&&(members.isPending?<p role="status">Cargando miembros del espacio…</p>:members.isError?<div><p className="error" role="alert">{members.error.message}</p><button type="button" onClick={()=>members.refetch()}>Reintentar miembros</button></div>:<form className="task-section" onSubmit={add}>
          <fieldset className="fields" disabled={busy||!!revoke}><legend>Añadir participante</legend>
            <label>Rol<select value={role} onChange={event=>{setRole(event.target.value);setMember('');}}>{Object.entries(roles).map(([value,label])=><option key={value} value={value}>{label}</option>)}</select></label>
            <label>Miembro del espacio<select required value={member} disabled={!eligible.length} onChange={event=>setMember(event.target.value)}><option value="">Seleccionar miembro</option>{eligible.map(person=><option key={person.id} value={person.id}>{person.display_name}</option>)}</select></label>
            {!eligible.length&&<p>No hay miembros activos y verificados disponibles para este rol.</p>}
            <label>Relación (opcional)<input value={relationship} maxLength={200} onChange={event=>setRelationship(event.target.value)}/></label>
            <button type="submit" className="primary" disabled={!member||participants.isFetching}><Icon name="plus"/> Añadir participante</button>
          </fieldset>
        </form>)}
      </>}
    </div>
  </dialog>;
}
