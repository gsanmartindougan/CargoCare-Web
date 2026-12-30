import {useState} from 'react';
import {useInfiniteQuery,useQuery} from '@tanstack/react-query';
import {api,pagePath,projectPath,taskRequest} from './api.js';
import {Icon} from './icons.jsx';

const scopes={workspaces:'Espacios',subjects:'Proyectos',tasks:'Tareas',instructions:'Instrucciones',updates:'Incidencias y observaciones'};
const status={pending:'Pendiente',completed:'Completada',not_done:'No realizada',cancelled:'Cancelada'};
const todayPath='/v1/dashboard/today';

export function Today({token,onTask}) {
  const query=useInfiniteQuery({queryKey:['today'],initialPageParam:'',queryFn:({signal,pageParam})=>api(pagePath(todayPath,pageParam,30),{token,signal}),getNextPageParam:page=>page.next_cursor||undefined});
  const rows=query.data?.pages.flatMap(page=>page.tasks)||[];
  return <><div className="heading"><h1>Hoy</h1></div><section className="panel" aria-label="Tareas de hoy">
    {query.isPending?<p className="empty" role="status">Cargando tareas…</p>:query.isError&&!query.data?<Failure query={query}/>:rows.length?<table><thead><tr>{['Tarea','Espacio','Proyecto','Hora local','Estado','Acciones'].map(label=><th key={label} scope="col">{label}</th>)}</tr></thead><tbody>
      {rows.map(item=><tr key={`${item.workspace_id}-${item.id}`}><td data-label="Tarea">{item.title}</td><td data-label="Espacio">{item.workspace_name}</td><td data-label="Proyecto">{item.subject_name}</td><td data-label="Hora local">{new Intl.DateTimeFormat('es-ES',{timeStyle:'short',timeZone:item.workspace_timezone}).format(new Date(item.scheduled_start))}</td><td data-label="Estado">{status[item.status]||item.status}</td><td data-label="Acciones"><div className="actions"><button className="icon-button text-button" title="Abrir tarea" aria-label={`Abrir ${item.title}`} onClick={()=>onTask(item)}><Icon name="open"/></button></div></td></tr>)}
    </tbody></table>:<p className="empty">No hay tareas de proyecto programadas para hoy.</p>}
    {query.isFetchNextPageError&&<Failure query={query} retry={query.fetchNextPage}/>}
    {query.hasNextPage&&<div className="foot"><button onClick={()=>query.fetchNextPage()} disabled={query.isFetchingNextPage}>Cargar más tareas</button></div>}
  </section></>;
}

function Failure({query,retry=query.refetch}) {
  return <div className="empty"><p className="error" role="alert">{query.error.message}</p><button onClick={()=>retry()}>Reintentar</button></div>;
}

export function GlobalSearch({token,onTask,onProject}) {
  const [submitted,setSubmitted]=useState(null);
  const [selected,setSelected]=useState(null);
  const query=useQuery({queryKey:['global-search',submitted],enabled:!!submitted,queryFn:({signal})=>api(`/v1/search?${new URLSearchParams(submitted)}`,{token,signal})});
  function search(event) {
    event.preventDefault();const fields=new FormData(event.currentTarget);const q=String(fields.get('q')).trim();
    if(q.length<2) {event.currentTarget.elements.q.reportValidity();return;}
    setSelected(null);setSubmitted({q,scope:fields.get('scope')});
  }
  function open(item) {
    if(item.type==='task') onTask(item);
    else if(item.type==='workspace'||item.type==='subject') onProject(item);
    else setSelected(item);
  }
  return <><div className="heading"><h1>Buscar</h1></div><section className="panel">
    <form className="filters" onSubmit={search}><input type="search" name="q" aria-label="Término de búsqueda" placeholder="Buscar…" minLength={2} maxLength={100} required/><select name="scope" aria-label="Buscar en" defaultValue="tasks">{Object.entries(scopes).map(([key,label])=><option key={key} value={key}>{label}</option>)}</select><button className="primary"><Icon name="search"/>Buscar</button></form>
    {submitted&&(query.isPending?<p className="empty" role="status">Buscando…</p>:query.isError?<Failure query={query}/>:query.data.results.length?<><table aria-label="Resultados de búsqueda"><thead><tr><th>Resultado</th><th>Ubicación</th><th>Acciones</th></tr></thead><tbody>{query.data.results.map(item=><tr key={`${item.type}-${item.id}`}><td data-label="Resultado"><strong>{item.title}</strong>{item.snippet&&<p>{item.snippet}</p>}</td><td data-label="Ubicación">{item.subject_name||item.workspace_name}</td><td data-label="Acciones"><div className="actions"><button className="icon-button text-button" title="Abrir resultado" aria-label={`Abrir ${item.title}`} onClick={()=>open(item)}><Icon name="open"/></button></div></td></tr>)}</tbody></table>{query.data.has_more&&<p className="foot">Acota la búsqueda para ver otros resultados.</p>}</>:<p className="empty">No hay coincidencias.</p>)}
  </section>{selected&&<SearchDetail key={selected.id} token={token} item={selected} onClose={()=>setSelected(null)}/>}</>;
}

function SearchDetail({token,item,onClose}) {
  const subject=projectPath(item.workspace_id,item.subject_id);
  const url=item.type==='instructions'?`${subject}/instructions`:`${subject}/notes/${encodeURIComponent(item.id)}`;
  const query=useQuery({queryKey:['search-detail',url],queryFn:({signal})=>api(url,{token,signal})});
  const data=query.data;
  return <section className="panel fields" aria-label={`Detalle de ${item.title}`}><div className="heading"><h2>{item.title}</h2><button className="icon-button" title="Cerrar" aria-label="Cerrar resultado" onClick={onClose}><Icon name="close"/></button></div>
    {query.isPending?<p role="status">Cargando…</p>:query.isError?<Failure query={query}/>:<p className="record-text">{data.note?.body??data.current_version?.content??item.snippet}</p>}
  </section>;
}

export function taskResultLink(item) {
  return {module:'tasks',space:String(item.workspace_id),project:String(item.subject_id||''),task:String(item.id)};
}
