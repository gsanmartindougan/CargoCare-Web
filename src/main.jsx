import {useEffect,useState} from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
import {api,collection,projectsPath,spacesPath} from './api.js';
import {isAccountRoute,navigate,readLocation,resolveSpace} from './navigation.js';
import {Icon} from './icons.jsx';
import {Tasks} from './tasks.jsx';
import {ProjectMembers} from './project-members.jsx';
import {GlobalSearch,Today,taskResultLink} from './discovery.jsx';
import {Account,AccessExtras,useProfilePhoto} from './account.jsx';
import {WorkspaceAdmin} from './workspace-admin.jsx';
import {ProjectDetails} from './project-detail.jsx';
import {Communications} from './communications.jsx';
import {useSessionRealtime} from './communications-realtime.js';
import {PersonalNotes} from './personal-notes.jsx';
import {Notifications} from './overview.jsx';
import {ServiceStatus} from './service-status.jsx';
import {InboxDrawer,InboxLaunchers} from './inbox-drawer.jsx';
import './styles.css';

const sessionKey='cargocare.session';
const client=new QueryClient({defaultOptions:{queries:{retry:false,staleTime:30_000},mutations:{retry:false}}});
const routes={tasks:'Tareas',projects:'Proyectos',personal:'Tareas personales',today:'Hoy',search:'Buscar',notes:'Notas',communications:'Mensajes y contactos',overview:'Notificaciones',admin:'Espacios e invitaciones',account:'Cuenta',service:'Estado del servicio'};
const navIcons={personal:'tasks',today:'tasks',notes:'edit',communications:'comment',overview:'incident',admin:'projects',account:'members',service:'result'};
const current=()=>window.location.pathname+window.location.search;
const inboxTitles={communications:'Mensajes y contactos',overview:'Notificaciones'};

function Login({onLogin}) {
  const [challenge,setChallenge]=useState('');
  const [recovery,setRecovery]=useState(false);
  const [error,setError]=useState('');
  const [busy,setBusy]=useState(false);
  async function submit(event) {
    event.preventDefault(); setBusy(true);setError('');
    const data=new FormData(event.currentTarget);
    try {
      const body=challenge ? {challenge_token:challenge,[recovery?'recovery_code':'code']:String(data.get('code')).trim()} : {email:data.get('email'),password:data.get('password')};
      const result=await api(challenge ? '/v1/auth/login/totp':'/v1/auth/login',{method:'POST',body});
      if (result.status==='totp_required') setChallenge(result.challenge_token);
      else onLogin(result.access_token);
    } catch (e) {setError(e.message);} finally {setBusy(false);}
  }
  return <main className="login"><form className="login-card" onSubmit={submit} key={challenge||'login'}>
    <div className="brand"><b>CC</b>CargoCare</div><h1>{challenge?'Verifica tu acceso':'Iniciar sesión'}</h1>
    {challenge ? <><label>{recovery?'Código de recuperación':'Código de autenticación'}<input key={String(recovery)} name="code" required autoComplete="one-time-code" inputMode={recovery?'text':'numeric'}/></label>
    <button type="button" className="text-button" onClick={()=>setRecovery(!recovery)}>{recovery?'Usar la app de autenticación':'Usar un código de recuperación'}</button></> : <>
    <label>Correo electrónico<input name="email" type="email" autoComplete="username" required/></label><label>Contraseña<input name="password" type="password" autoComplete="current-password" required/></label></>}
    {error&&<p role="alert" className="error">{error}</p>}
    <button className="primary" disabled={busy}>{busy?'Verificando…':challenge?'Verificar':'Entrar'}</button>
    {challenge&&<button type="button" onClick={()=>{setChallenge('');setRecovery(false);setError('');}}>Volver al inicio de sesión</button>}
  </form>{!challenge&&<><AccessExtras onLogin={onLogin}/><a href="/estado">Estado del servicio</a></>}</main>;
}

function App() {
  const [token,setToken]=useState(()=>sessionStorage.getItem(sessionKey));
  function session(next) {
    client.clear();
    if (next) sessionStorage.setItem(sessionKey,next); else sessionStorage.removeItem(sessionKey);
    setToken(next);
  }
  if(token)return <Dashboard token={token} onLogout={()=>session(null)}/>;
  if(readLocation(current()).module==='service')return <main className="page"><a href="/">Volver al inicio de sesión</a><ServiceStatus/></main>;
  return <Login onLogin={session}/>;
}

function Dashboard({token,onLogout}) {
  const [location,setLocation]=useState(current);
  const [menu,setMenu]=useState(false);
  const [openInbox,setOpenInbox]=useState('');
  const [logoutError,setLogoutError]=useState('');
  const [loggingOut,setLoggingOut]=useState(false);
  const view=readLocation(location);
  const personal=isAccountRoute(view.module);
  const legacyInbox=Object.hasOwn(inboxTitles,view.module);
  const inbox=openInbox||(legacyInbox?view.module:'');
  useEffect(()=>{const pop=()=>{setLocation(current());setMenu(false);setOpenInbox('');};window.addEventListener('popstate',pop);return()=>window.removeEventListener('popstate',pop);},[]);
  function go(change,replace=false) {
    const next=navigate(location,change);
    if(next!==location) window.history[replace?'replaceState':'pushState'](null,'',next);
    setLocation(next);
  }
  function closeInbox() {
    setOpenInbox('');
    if(legacyInbox) go({module:'today'},true);
  }
  function navigateFromInbox(change) {
    setOpenInbox('');
    setMenu(false);
    go(change);
  }
  const profile=useQuery({queryKey:['me'],queryFn:({signal})=>api('/v1/me',{token,signal})});
  const spaces=useQuery({queryKey:['spaces'],enabled:!personal,queryFn:({signal})=>collection(spacesPath,'workspaces',{token,signal})});
  const account=profile.data?.user;
  const {image:avatarPhoto}=useProfilePhoto(token,Boolean(account?.profile_photo_url));
  const accountName=account?.display_name?.trim();
  const initials=accountName?.split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('es');
  useSessionRealtime(token,!!account&&(!!inbox||view.module==='admin'));
  const remember=account ? `cargocare.space.${account.id}` : '';
  const id=resolveSpace(spaces.data||[],view.space,remember ? localStorage.getItem(remember) : '');
  const space=spaces.data?.find(item=>String(item.id)===id);
  const authExpired=[profile.error,personal?null:spaces.error].some(error=>error?.status===401);
  useEffect(()=>{if(authExpired) onLogout();},[authExpired,onLogout]);
  useEffect(()=>{
    if(personal || !id || !remember) return;
    localStorage.setItem(remember,id);
    if(view.space!==id) {const next=navigate(location,{space:id});window.history.replaceState(null,'',next);setLocation(next);}
  },[id,remember,location,view.space,personal]);
  useEffect(()=>{
    if(!personal) return;
    const next=navigate(location,{});
    if(next!==location) {window.history.replaceState(null,'',next);setLocation(next);}
  },[location,personal]);
  const projects=useQuery({queryKey:['projects',id],enabled:['tasks','projects'].includes(view.module)&&!!id,queryFn:({signal})=>collection(projectsPath(id),'subjects',{token,signal})});
  const accountViews={account:Account,notes:PersonalNotes};
  const AccountView=accountViews[view.module];
  async function logout() {
    setLogoutError('');setLoggingOut(true);
    try {await api('/v1/auth/logout',{token,method:'POST'});onLogout();}
    catch(e) {if(e.status===401) onLogout(); else setLogoutError('No se pudo cerrar la sesión. Inténtalo de nuevo.');}
    finally {setLoggingOut(false);}
  }
  return <div className="shell"><aside className="sidebar">
    <div className="brand"><b>CC</b>CargoCare</div>
    {!personal&&<label className="workspace">Espacio<select aria-label="Espacio" value={id} disabled={!spaces.data?.length} onChange={e=>go({space:e.target.value})}><option value="" disabled>Seleccionar espacio</option>{spaces.data?.map(item=><option key={item.id} value={item.id}>{item.name}{item.archived_at?' (archivado)':''}</option>)}</select></label>}
    <button type="button" className="mobile-toggle" aria-expanded={menu} aria-controls="main-nav" onClick={()=>setMenu(!menu)}><Icon name={menu?'close':'menu'}/> Menú</button>
    <nav id="main-nav" data-open={menu} aria-label="Módulos">{Object.entries(routes).filter(([module])=>!['account','service','notes'].includes(module)&&!Object.hasOwn(inboxTitles,module)).map(([module,name])=><a key={module} aria-current={module===view.module?'page':undefined} href={navigate(location,{module,space:id})} onClick={e=>{if(e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();go({module,space:id});setMenu(false);}}><Icon name={navIcons[module]||module}/> {module==='personal'?'Personal':name}</a>)}</nav>
    <footer className="account">
      <a className="account-profile" href={navigate(location,{module:'account'})} aria-current={view.module==='account'?'page':undefined} aria-label={accountName?`Mi cuenta: ${accountName}`:'Mi cuenta'} title={accountName||'Mi cuenta'} onClick={e=>{if(e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();go({module:'account'});setMenu(false);}}><span className="account-avatar" aria-hidden="true">{avatarPhoto?<img src={avatarPhoto} alt=""/>:initials||<Icon name="members"/>}</span><strong className="account-name">{accountName||'Mi cuenta'}</strong></a>
      <div className="account-shortcuts">
        {account&&<InboxLaunchers onOpen={setOpenInbox}/>}
        <a href={navigate(location,{module:'notes'})} aria-label="Notas" title="Notas" aria-current={view.module==='notes'?'page':undefined} onClick={e=>{if(e.button||e.ctrlKey||e.metaKey||e.shiftKey||e.altKey)return;e.preventDefault();go({module:'notes'});setMenu(false);}}><Icon name="edit"/></a>
        <button type="button" disabled={loggingOut} aria-label="Cerrar sesión" title="Cerrar sesión" onClick={logout}><Icon name="logout"/></button>
      </div>
    </footer>
  </aside><div className="body"><header className="topbar"><span>{personal?'CargoCare':space?.name || 'CargoCare'}</span><span aria-hidden="true"> / </span><strong>{routes[view.module]}</strong></header>
  <main className="page">{logoutError&&<p role="alert" className="error">{logoutError}</p>}
    {view.module==='service'?<ServiceStatus/>:profile.isError||!personal&&spaces.isError ? <><p className="error" role="alert">{(profile.error||spaces.error).message}</p><button onClick={()=>{profile.refetch();if(!personal)spaces.refetch();}}>Reintentar</button></> :
    personal ? (profile.isPending?<p role="status">Cargando cuenta…</p>:legacyInbox?null:AccountView?<AccountView token={token} account={account}/>:view.module==='today'?<Today token={token} onTask={item=>go(taskResultLink(item))}/>:view.module==='search'?<GlobalSearch token={token} onTask={item=>go(taskResultLink(item))} onProject={item=>go({module:'projects',space:item.workspace_id,project:item.subject_id||''})}/>:<Tasks key="personal" token={token} account={account} view={view} go={go}/>) :
    profile.isPending||spaces.isPending ? <p role="status">Cargando espacios…</p> : view.module==='admin'?<WorkspaceAdmin token={token} account={account} space={space}/> : !space ? <p className="empty">No tienes acceso a ningún espacio.</p> :
    view.module==='projects' ? <Projects key={id} query={projects} token={token} space={space} account={account} projectId={view.project} onDetail={project=>go({project})} onOpen={project=>go({module:'tasks',project})}/> :
    <Tasks key={id} token={token} space={space} account={account} projects={projects} view={view} go={go}/>}
  </main></div>{account&&inbox&&<InboxDrawer key={inbox} title={inboxTitles[inbox]} onClose={closeInbox}>
    {inbox==='communications'?<Communications token={token} account={account} onNavigate={navigateFromInbox}/>:<div className="inbox-notification-content"><Notifications token={token} account={account} showHeading={false} onNavigate={navigateFromInbox}/></div>}
  </InboxDrawer>}</div>;
}

function Projects({query,token,space,account,onOpen,projectId,onDetail}) {
  const [selected,setSelected]=useState(null);
  const [includeArchived,setIncludeArchived]=useState(false);
  const archive=useQuery({queryKey:['projects',space.id,'include-archived'],enabled:includeArchived||!!projectId&&!query.isPending&&!query.data?.some(item=>String(item.id)===projectId),queryFn:({signal})=>collection(`${projectsPath(space.id)}?include_archived=true`,'subjects',{token,signal})});
  const rows=includeArchived?archive:query;
  const detailProjects=(includeArchived||projectId&&!query.data?.some(item=>String(item.id)===projectId))&&archive.data?archive:query;
  const active=rows.data?.find(project=>project.id===selected);
  return <><div className="heading"><h1>Proyectos</h1><ProjectDetails {...{space,token,account,projectId}} projects={detailProjects} onCloseProject={()=>onDetail('')}/></div><section className="panel">
    <div className="filters"><label><input type="checkbox" checked={includeArchived} onChange={event=>setIncludeArchived(event.target.checked)}/> Incluir proyectos archivados</label></div>
    {rows.isPending?<p className="empty" role="status">Cargando proyectos…</p>:rows.isError?<div className="empty"><p className="error" role="alert">{rows.error.message}</p><button onClick={()=>rows.refetch()}>Reintentar</button></div>:
      !rows.data.length?<p className="empty">No hay proyectos en este espacio.</p>:<table aria-label="Proyectos"><thead><tr><th>Proyecto</th><th>Acciones</th></tr></thead><tbody>{rows.data.map(project=><tr key={project.id}><td data-label="Proyecto"><strong>{project.display_name}</strong>{project.archived_at&&<> <span className="badge">Archivado</span></>}</td><td data-label="Acciones"><div className="actions"><button className="text-button icon-button" title="Ver tareas del proyecto" aria-label={`Ver tareas de ${project.display_name}`} onClick={()=>onOpen(String(project.id))}><Icon name="open"/></button>
        <button type="button" className="text-button icon-button" title="Ver participantes del proyecto" aria-label={`Participantes de ${project.display_name}`} aria-haspopup="dialog" onClick={()=>setSelected(project.id)}><Icon name="members"/></button>
        <button type="button" className="text-button icon-button" title="Ver ficha del proyecto" aria-label={`Ver ficha de ${project.display_name}`} aria-haspopup="dialog" onClick={()=>onDetail(String(project.id))}><Icon name="projects"/></button>
      </div></td></tr>)}</tbody></table>}
  </section>{active&&<ProjectMembers key={active.id} token={token} space={space} project={active} account={account} onClose={()=>setSelected(null)}/>}</>;
}

createRoot(document.getElementById('root')).render(<QueryClientProvider client={client}><App/></QueryClientProvider>);
