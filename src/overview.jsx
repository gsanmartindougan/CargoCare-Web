import {useEffect,useState} from 'react';
import {useMutation,useQuery,useQueryClient} from '@tanstack/react-query';
import {api} from './api.js';
import {GlobalSearch,Today,taskResultLink} from './discovery.jsx';
import {navigate} from './navigation.js';
import {communicationsKey,notificationsPath as inbox} from './communications-api.js';
import {liveQueryOptions} from './communications-realtime.js';
const subscriptions='/v1/push/subscriptions';
const worker='/cargocare-push.js';
const views={today:'Hoy',search:'Buscar',notifications:'Notificaciones'};

function openRoute(change) {
  window.location.assign(navigate(window.location.href,change));
}

// Today and search are account-wide; the sidebar's active workspace is not an API filter.
export function Overview({token,account,space,onNavigate=openRoute,initialView='today'}) {
  const [view,setView]=useState(initialView);
  return <>
    <nav className="tabs" aria-label="Resumen">
      {Object.entries(views).map(([id,label])=><button type="button" key={id} aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}
    </nav>
    {view==='today'&&<Today token={token} onTask={item=>onNavigate(taskResultLink(item))}/>}
    {view==='search'&&<GlobalSearch token={token} onTask={item=>onNavigate(taskResultLink(item))}
      onProject={item=>onNavigate({module:'projects',space:String(item.workspace_id),project:String(item.subject_id||'')})}/>}
    {view==='notifications'&&<Notifications token={token} account={account} onNavigate={onNavigate}/>}
  </>;
}

export function Notifications({token,account,onNavigate=openRoute,showHeading=true}) {
  const client=useQueryClient();
  const key=communicationsKey(token,'notifications');
  const query=useQuery({queryKey:key,queryFn:({signal})=>api(inbox,{token,signal}),...liveQueryOptions});
  const mark=useMutation({mutationFn:suffix=>api(`${inbox}/${suffix}`,{token,method:'POST'}),onSuccess:()=>client.invalidateQueries({queryKey:key})});
  const next=query.data?.next_refresh_at;
  useEffect(()=>{
    const delay=next ? Date.parse(next)-Date.now() : NaN;
    if(!Number.isFinite(delay) || delay<0 || delay>=2147483000) return;
    const timer=setTimeout(()=>{if(!document.hidden) query.refetch();},delay+200);
    return ()=>clearTimeout(timer);
  },[next,query.refetch]);
  const data=query.data;
  return <>{showHeading&&<div className="heading"><h1>Notificaciones</h1></div>}<section className="panel fields" aria-label="Bandeja de notificaciones">
    {query.isPending&&<p role="status">Cargando notificaciones…</p>}
    {query.isError&&<p role="alert" className="error">{query.error.message}</p>}
    {mark.isError&&<p role="alert" className="error">{mark.error.message}</p>}
    <div className="actions">
      {data&&<span role="status">{data.unread_count} sin leer</span>}
      <button type="button" disabled={query.isFetching||mark.isPending} onClick={()=>query.refetch()}>Actualizar</button>
      {!!data?.unread_count&&<button type="button" disabled={mark.isPending} onClick={()=>mark.mutate('read-all')}>Marcar todo como leído</button>}
    </div>
    {data&&(data.notifications.length?<table aria-label="Notificaciones"><thead><tr><th>Notificación</th><th>Ubicación</th><th>Fecha</th><th>Acciones</th></tr></thead><tbody>
      {data.notifications.map(item=><tr key={item.id}>
        <td data-label="Notificación"><strong>{item.title}</strong><p>{item.summary}</p>{!item.read_at&&<span>Sin leer</span>}</td>
        <td data-label="Ubicación">{[item.workspace_name,item.subject_name].filter(Boolean).join(' / ')}</td>
        <td data-label="Fecha"><time dateTime={item.created_at}>{new Date(item.created_at).toLocaleString('es')}</time></td>
        <td data-label="Acciones"><div className="actions">
          {!!item.task_id&&<button type="button" onClick={()=>onNavigate(taskResultLink({...item,id:item.task_id}))}>Abrir tarea</button>}
          {!item.task_id&&item.subject_id&&!item.invitation_id&&<button type="button" onClick={()=>onNavigate({module:'projects',space:String(item.workspace_id),project:String(item.subject_id)})}>Abrir proyecto</button>}
          {!!item.invitation_id&&<a href={navigate('/',{module:'admin'})}>Ver invitaciones recibidas</a>}
          {!item.read_at&&<button type="button" disabled={mark.isPending} onClick={()=>mark.mutate(`${encodeURIComponent(item.id)}/read`)}>Marcar como leída</button>}
        </div></td>
      </tr>)}
    </tbody></table>:<p className="empty">No hay notificaciones.</p>)}
  </section><section className="panel fields" aria-label="Configuración push"><PushControls key={account?.id} token={token} account={account}/></section></>;
}

function decodePublicKey(key) {
  return Uint8Array.from(atob(key.replace(/-/g,'+').replace(/_/g,'/')),char=>char.charCodeAt(0));
}

export function PushControls({token,account}) {
  const supported=typeof window!=='undefined'&&window.isSecureContext&&'serviceWorker' in navigator&&'PushManager' in window&&'Notification' in window;
  const storageKey='cargocare.push.browser';
  const owner=`${account?.id}:`;
  function currentEndpoint() {
    const saved=supported&&account?.id ? localStorage.getItem(storageKey) : null;
    return saved?.startsWith(owner) ? saved.slice(owner.length) : null;
  }
  const [endpoint,setEndpoint]=useState(currentEndpoint);
  const publicKey=useQuery({queryKey:['push-key',token],enabled:supported&&!!account?.id,queryFn:({signal})=>api('/v1/push/public-key',{token,signal})});
  const change=useMutation({mutationFn:async enable=>{
    if(!enable) {
      await api(subscriptions,{token,method:'DELETE',body:{endpoint}});
      if(currentEndpoint()===endpoint) {
        const registration=await navigator.serviceWorker.getRegistration(worker);
        const subscription=await registration?.pushManager.getSubscription();
        if(subscription?.endpoint===endpoint) await subscription.unsubscribe();
        if(currentEndpoint()===endpoint) localStorage.removeItem(storageKey);
      }
      setEndpoint(null);
      return;
    }
    if(await Notification.requestPermission()!=='granted') throw new Error('El navegador no concedió permiso para mostrar notificaciones.');
    const registered=await navigator.serviceWorker.register(worker);
    const registration=registered.active ? registered : await navigator.serviceWorker.ready;
    const existing=await registration.pushManager.getSubscription();
    const subscription=existing||await registration.pushManager.subscribe({userVisibleOnly:true,applicationServerKey:decodePublicKey(publicKey.data.public_key)});
    const {endpoint:newEndpoint,keys}=subscription.toJSON();
    try {await api(subscriptions,{token,method:'POST',body:{endpoint:newEndpoint,keys}});}
    catch(error) {
      if(!existing) await subscription.unsubscribe().catch(()=>{});
      throw error;
    }
    localStorage.setItem(storageKey,owner+newEndpoint);setEndpoint(newEndpoint);
  }});
  return <>
    <h2>Notificaciones push</h2><p>Avisos de mensajes nuevos en este navegador.</p>
    {!supported?<p>Las notificaciones push no están disponibles en este navegador.</p>:
      publicKey.isPending&&account?.id?<p role="status">Comprobando disponibilidad…</p>:
      publicKey.isError?<><p role="alert" className="error">{publicKey.error.message}</p><button type="button" onClick={()=>publicKey.refetch()}>Reintentar</button></>:
      !publicKey.data?.public_key&&!endpoint?<p>El servidor no tiene configuradas las notificaciones push.</p>:null}
    {supported&&account?.id&&(endpoint||publicKey.data?.public_key)&&<>
      <p role="status">{endpoint?'Activadas para esta cuenta en este navegador.':'Desactivadas en este navegador.'}</p>
      <button type="button" disabled={change.isPending} onClick={()=>change.mutate(!endpoint)}>{endpoint?'Desactivar avisos push':'Activar avisos push'}</button>
    </>}
    {change.isError&&<p role="alert" className="error">{change.error.message}</p>}
  </>;
}
