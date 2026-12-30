import React,{useEffect,useId,useLayoutEffect,useRef,useState} from 'react';
import {useInfiniteQuery,useQuery,useQueryClient} from '@tanstack/react-query';
import {api,collection,contactsPath,sameId,spacePath} from './api.js';
import {communicationsKey,conversationTitleLimit,conversationsPath,conversationPath,messagePage,mergeMessages,notificationsPath,requestsPath,validConversationTitle} from './communications-api.js';
import {liveQueryOptions as options} from './communications-realtime.js';
import {navigate} from './navigation.js';
import {Icon} from './icons.jsx';
import './communications-inbox.css';
import './contacts-directory.css';

const views={messages:'Mensajes',contacts:'Contactos',notifications:'Notificaciones'};
const kinds={direct:'Individual',group:'Grupo',channel:'Canal'};
const roles={admin:'Administrador',member:'Miembro'};
const time=value=>value ? new Date(value).toLocaleString('es') : '';
const clock=value=>value?new Date(value).toLocaleTimeString('es',{hour:'2-digit',minute:'2-digit'}):'';
const titleOf=conversation=>conversation.title||kinds[conversation.kind];
const initials=title=>title.trim().split(/\s+/).slice(0,2).map(word=>Array.from(word)[0]).join('').toLocaleUpperCase('es');

function useAction() {
  const running=useRef(false);
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  async function run(action) {
    if (running.current) return;
    running.current=true;
    setBusy(true);setError('');
    try {await action();} catch (err) {setError(err.message);} finally {running.current=false;setBusy(false);}
  }
  return {busy,run,error};
}

function QueryState({query,children}) {
  if (query.isPending) return <p role="status">Cargando…</p>;
  if (query.isError) return <><p className="error" role="alert">{query.error.message}</p><button disabled={query.isFetching} onClick={()=>query.refetch()}>Reintentar</button></>;
  return children(query.data);
}

function ActionError({action}) {
  return action.error ? <p className="error" role="alert">{action.error}</p> : null;
}

// Keep correlation IDs for an unchanged draft when a response is lost.
function useRequestID() {
  const current=useRef(null);
  return {
    get(payload) {
      const key=JSON.stringify(payload);
      if (current.current?.key!==key) current.current={key,id:crypto.randomUUID()};
      return current.current.id;
    },
    reset(){current.current=null;},
  };
}

export function Communications({token,account}) {
  return <CommunicationsSession key={token} token={token} account={account}/>;
}

function CommunicationsSession({token,account}) {
  const [view,setView]=useState('messages');
  const [selected,setSelected]=useState('');
  const client=useQueryClient();
  const key=(...parts)=>communicationsKey(token,...parts);
  const refresh=(...scopes)=>Promise.all(scopes.map(scope=>client.invalidateQueries({queryKey:key(scope)})));
  const auth={token};
  const query=(scope,fn,enabled=true)=>({queryKey:key(scope),queryFn:({signal})=>fn({...auth,signal}),enabled,...options});
  const conversations=useQuery(query('conversations',auth=>collection(conversationsPath,'conversations',auth),view==='messages'));
  const contacts=useQuery(query('contacts',auth=>collection(contactsPath,'contacts',auth),view!=='notifications'));
  const requests=useQuery({...query('contacts',auth=>collection(`${requestsPath}/incoming`,'requests',auth),view==='contacts'),queryKey:key('contacts','incoming')});
  const notifications=useQuery(query('notifications',auth=>api(notificationsPath,auth),view==='notifications'));
  function open(id) {setSelected(id);setView('messages');}
  function leave() {setSelected('');refresh('conversations');}
  return <div className="communications">
    <nav className="actions communications-tabs" aria-label="Comunicaciones">
      {Object.entries(views).map(([id,label])=><button type="button" key={id} aria-pressed={view===id} onClick={()=>setView(id)}>{label}</button>)}
      <button type="button" className="text-button" onClick={()=>refresh(...(view==='messages'?['conversations','thread','contacts']:view==='contacts'?['contacts']:['notifications']))}>Actualizar</button>
    </nav>
    {view==='messages'&&<div className="communications-inbox" data-thread-open={!!selected}>
      <section className="panel communications-list" aria-label="Conversaciones">
        <h2>Conversaciones</h2>
        <ConversationStart auth={auth} contacts={contacts} account={account} onOpen={id=>{open(id);refresh('conversations');}}/>
        <QueryState query={conversations}>{items=>items.length?<ul className="communications-rows">{items.map(item=>{
          const title=titleOf(item), last=item.last_message;
          return <li key={item.id}><button className="communications-row" type="button" aria-pressed={sameId(item.id,selected)} onClick={()=>open(item.id)}>
            <span className="communications-avatar" aria-hidden="true">{initials(title)}</span>
            <span className="communications-preview"><strong>{title}</strong><span>{last?<>{sameId(last.sender_user_id,account?.id)&&'Tú: '}<span>{last.body}</span></>:'Sin mensajes'}</span></span>
            <span className="communications-row-meta">{last?.created_at&&<time dateTime={last.created_at}>{clock(last.created_at)}</time>}{item.unread_count>0&&<span className="communications-count" aria-label={`${item.unread_count} sin leer`}>{item.unread_count}</span>}</span>
          </button></li>;
        })}</ul>:<p>No hay conversaciones.</p>}</QueryState>
      </section>
      {selected ? <Thread key={selected} id={selected} account={account} auth={auth} keyFor={key} options={options} contacts={contacts} refresh={refresh} leave={leave} back={()=>setSelected('')}/> : <section className="communications-placeholder"><p>Selecciona una conversación para leer sus mensajes.</p></section>}
    </div>}
    {view==='contacts'&&<ContactsPage auth={auth} contacts={contacts} requests={requests} account={account} refresh={refresh} open={open}/>}
    {view==='notifications'&&<NotificationsPage auth={auth} notifications={notifications} refresh={refresh}/>}
  </div>;
}

function PeopleSelect({people,label,value,onChange,multiple=false,required=false}) {
  return <label>{label}<select multiple={multiple} value={value} required={required} onChange={event=>onChange(multiple?[...event.target.selectedOptions].map(option=>option.value):event.target.value)}>
    {!multiple&&<option value="">Seleccionar…</option>}
    {people.map(person=><option key={person.user_id} value={person.user_id}>{person.display_name}</option>)}
  </select></label>;
}

function ConversationStart({auth,contacts,account,onOpen}) {
  const [expanded,setExpanded]=useState(false);
  const [kind,setKind]=useState('direct');
  const [recipient,setRecipient]=useState('');
  const [members,setMembers]=useState([]);
  const [title,setTitle]=useState('');
  const [workspace,setWorkspace]=useState('');
  const [source,setSource]=useState('contacts');
  const action=useAction();
  const requestID=useRequestID();
  const directory=useQuery({queryKey:['communications',auth.token,'admin-spaces'],enabled:expanded&&kind==='direct'&&source==='workspace',queryFn:({signal})=>collection('/v1/workspaces','workspaces',{...auth,signal})});
  const roster=useQuery({queryKey:['communications',auth.token,'memberships',workspace],enabled:expanded&&kind==='direct'&&source==='workspace'&&!!workspace,queryFn:({signal})=>collection(`${spacePath(workspace)}/memberships`,'memberships',{...auth,signal})});
  const people=source==='workspace' ? (roster.data||[]).filter(person=>person.status==='active'&&person.account_status==='active'&&!sameId(person.user_id,account?.id)) : contacts.data||[];
  function submit(event) {
    event.preventDefault();
    if(kind!=='direct'&&!validConversationTitle(title))return;
    action.run(async()=>{
      const payload=kind==='direct'?{kind,recipient_user_id:recipient,...(source==='workspace'?{workspace_id:workspace}:{})}:{kind,title:title.trim(),member_user_ids:members};
      const {conversation}=await api(conversationsPath,{...auth,method:'POST',body:kind==='direct'?payload:{...payload,client_request_id:requestID.get(payload)}});
      requestID.reset();setTitle('');setMembers([]);setRecipient('');setExpanded(false);onOpen(conversation.id);
    });
  }
  return <>
    <button type="button" aria-expanded={expanded} onClick={()=>setExpanded(!expanded)}>Nueva conversación</button>
    {expanded&&<form className="fields communications-form" onSubmit={submit}>
      <fieldset className="fields" disabled={action.busy}>
        <label>Tipo<select value={kind} onChange={event=>{setKind(event.target.value);setRecipient('');}}>{Object.entries(kinds).map(([id,label])=><option key={id} value={id}>{label}</option>)}</select></label>
        {kind==='direct'?<>
          <label>Buscar en<select value={source} onChange={event=>{setSource(event.target.value);setRecipient('');}}><option value="contacts">Contactos</option><option value="workspace">Espacios que administro</option></select></label>
          {source==='workspace'&&<QueryState query={directory}>{spaces=><label>Espacio<select value={workspace} onChange={event=>{setWorkspace(event.target.value);setRecipient('');}}><option value="">Seleccionar…</option>{spaces.filter(space=>space.role==='admin'&&!space.archived_at).map(space=><option key={space.id} value={space.id}>{space.name}</option>)}</select></label>}</QueryState>}
          {source==='contacts' ? <QueryState query={contacts}>{()=> <PeopleSelect people={people} label="Destinatario" value={recipient} onChange={setRecipient} required/>}</QueryState> : workspace&&<QueryState query={roster}>{()=> <PeopleSelect people={people} label="Destinatario" value={recipient} onChange={setRecipient} required/>}</QueryState>}
        </>:<>
          <label>Nombre<input required value={title} onChange={event=>setTitle(event.target.value)}/></label>
          <small>Máximo {conversationTitleLimit} caracteres.</small>
          <QueryState query={contacts}>{people=><PeopleSelect people={people} label="Participantes" value={members} onChange={setMembers} multiple/>}</QueryState>
        </>}
        <button className="primary" disabled={kind==='direct'?!people.some(person=>sameId(person.user_id,recipient)):!validConversationTitle(title)}>{kind==='direct'?'Abrir conversación':'Crear conversación'}</button>
      </fieldset>
      <ActionError action={action}/>
    </form>}
  </>;
}

function Thread({id,account,auth,keyFor,options,contacts,refresh,leave,back}) {
  const path=conversationPath(id);
  const detail=useQuery({queryKey:keyFor('thread',id,'detail'),queryFn:({signal})=>api(path,{...auth,signal}),...options});
  const messages=useInfiniteQuery({queryKey:keyFor('thread',id,'messages'),initialPageParam:null,
    queryFn:({pageParam,signal})=>api(messagePage(id,'before',pageParam),{...auth,signal}),
    getNextPageParam:page=>page.next_cursor||undefined,enabled:detail.isSuccess,...options});
  const [draft,setDraft]=useState('');
  const action=useAction();
  const requestID=useRequestID();
  const history=mergeMessages(...(messages.data?.pages||[]).map(page=>page.messages));
  const last=history.at(-1);
  function write(endpoint,body,method='POST',after) {
    return action.run(async()=>{
      await api(`${path}${endpoint}`,{...auth,method,body});
      after?.();
      await refresh('conversations');
      if (endpoint!=='/leave') await Promise.all([detail.refetch(),messages.refetch()]);
    });
  }
  function send(event) {
    event.preventDefault();
    const body=draft.trim();
    if (body) write('/messages',{body,client_request_id:requestID.get(body)},'POST',()=>{setDraft('');requestID.reset();});
  }
  return <section className="communications-thread"><header className="communications-thread-head">
    <button className="text-button" type="button" aria-label="Volver a conversaciones" onClick={back}>←</button>
    {detail.data&&<h2>{titleOf(detail.data.conversation)}</h2>}
  </header><QueryState query={detail}>{({conversation,members})=>{
    const {can_send,unread_count,send_disabled_reason}=conversation;
    return <><ActionError action={action}/>
      {conversation.kind!=='direct'&&<ThreadMembers conversation={conversation} members={members} account={account} contacts={contacts} action={action} write={write} leave={leave}/>}
      <ThreadHistory {...{messages,history,account,members}}/>
      {!!unread_count&&last&&<button className="text-button communications-mark" disabled={action.busy} onClick={()=>write('/read',{through_sequence:last.sequence})}>Marcar mensajes como leídos</button>}
      {can_send?<form className="communications-composer" onSubmit={send}>
        <textarea aria-label="Mensaje" placeholder="Escribe un mensaje" rows={2} required maxLength={4000} value={draft} disabled={action.busy} onChange={event=>setDraft(event.target.value)}/>
        <button className="primary" disabled={action.busy||!draft.trim()}>Enviar mensaje</button>
      </form>:<p>{({contact_required:'Añade a esta persona a tus contactos para enviar mensajes.',workspace_link_inactive:'El acceso al espacio ya no permite enviar mensajes.'})[send_disabled_reason]||'No puedes publicar en esta conversación.'}</p>}
    </>;
  }}</QueryState></section>;
}

function ThreadHistory({messages,history,account,members}) {
  const scroll=useRef(null);
  const metrics=useRef({height:0,top:0,atBottom:true,first:null,last:null});
  const first=history[0]?.sequence, last=history.at(-1)?.sequence;
  function remember() {
    const {scrollHeight:height,scrollTop:top,clientHeight}=scroll.current;
    metrics.current={height,top,atBottom:height-top-clientHeight<64,first,last};
  }
  useLayoutEffect(()=>{
    const node=scroll.current;
    const before=metrics.current;
    if(first==null) return;
    if(before.last!==last&&before.atBottom) node.scrollTop=node.scrollHeight;
    else if(before.first!=null&&before.first!==first&&before.last===last) node.scrollTop=before.top+node.scrollHeight-before.height;
    remember();
  },[first,last]);
  return <section className="communications-history" aria-label="Historial de mensajes" ref={scroll} onScroll={remember} tabIndex={0}>
    <QueryState query={messages}>{()=> <>
      {messages.hasNextPage&&<button className="communications-older" type="button" disabled={messages.isFetching} onClick={()=>{remember();messages.fetchNextPage();}}>Cargar mensajes anteriores</button>}
      {history.length?<ol className="communications-messages">{history.map(message=>{
        const own=sameId(message.sender_user_id,account?.id);
        return <li key={message.sequence} data-own={own}><div className="communications-bubble">
          <strong>{own?'Tú':members.find(member=>sameId(member.user_id,message.sender_user_id))?.display_name||'Antiguo participante'}</strong>
          <p>{message.body}</p><time dateTime={message.created_at} title={time(message.created_at)}>{clock(message.created_at)}</time>
        </div></li>;
      })}</ol>:<p>No hay mensajes.</p>}
    </>}</QueryState>
  </section>;
}

function ThreadMembers({conversation,members,account,contacts,action,write,leave}) {
  const [title,setTitle]=useState(null);
  const [users,setUsers]=useState([]);
  const admin=conversation.role==='admin';
  const onlyAdmin=members.filter(member=>member.role==='admin').length===1;
  const available=(contacts.data||[]).filter(person=>!members.some(member=>sameId(member.user_id,person.user_id)));
  return <details className="communications-form">
    <summary>Participantes y configuración</summary>
    {admin&&<form className="fields" onSubmit={event=>{event.preventDefault();if(title!==null&&validConversationTitle(title))write('',{title:title.trim()},'PUT',()=>setTitle(null));}}>
      <label>Nombre<input value={title??conversation.title} disabled={action.busy} required onChange={event=>setTitle(event.target.value)}/></label>
      <small>Máximo {conversationTitleLimit} caracteres.</small>
      <div><button disabled={action.busy||title===null||!validConversationTitle(title)||title.trim()===conversation.title}>Cambiar nombre</button></div>
    </form>}
    <ul className="communications-records">{members.map(member=>{
      const path=`/members/${encodeURIComponent(member.user_id)}`;
      const self=sameId(member.user_id,account?.id);
      const canChange=admin&&!(onlyAdmin&&member.role==='admin');
      return <li key={member.user_id}><strong>{member.display_name}</strong> <span>{roles[member.role]}</span> {canChange&&<div className="actions">
        <button disabled={action.busy} onClick={()=>write(`${path}/role`,{role:member.role==='admin'?'member':'admin',expected_role:member.role},'PUT')}>{member.role==='admin'?'Cambiar a miembro':'Nombrar administrador'}</button>
        {!self&&<button disabled={action.busy} onClick={()=>{if(window.confirm(`¿Retirar a ${member.display_name}?`)) write(`${path}/remove`);}}>Retirar participante</button>}
      </div>}</li>;
    })}</ul>
    {admin&&available.length>0&&<form className="fields" onSubmit={event=>{event.preventDefault();write('/members',{user_ids:users},'POST',()=>setUsers([]));}}>
      <PeopleSelect people={available} label="Añadir contactos" value={users} onChange={setUsers} multiple required/>
      <div><button disabled={action.busy||!users.length}>Añadir participantes</button></div>
    </form>}
    {!(admin&&onlyAdmin)&&<button disabled={action.busy} onClick={()=>{if(window.confirm('¿Salir de esta conversación?')) write('/leave',undefined,'POST',leave);}}>Salir de la conversación</button>}
  </details>;
}

const contactSort=new Intl.Collator('es',{sensitivity:'base'});
const searchText=value=>value.normalize('NFD').replace(/\p{M}/gu,'').toLocaleLowerCase('es');

function ContactRows({items,search,busy,onMessage,onRemove}) {
  if (!items.length) return <p>Aún no tienes contactos.</p>;
  const term=searchText(search.trim());
  const groups=new Map();
  const sorted=[...items].sort((a,b)=>contactSort.compare(a.display_name.trim(),b.display_name.trim()));
  for(const person of sorted){
    if (![person.display_name,person.contact_code||''].some(value=>searchText(value).includes(term))) continue;
    const first=Array.from(person.display_name.trim().normalize('NFC'))[0]||'';
    const upper=first.toLocaleUpperCase('es');
    const letter=/\p{L}/u.test(first)?(upper==='Ñ'?upper:searchText(first).toLocaleUpperCase('es')):'#';
    if (!groups.has(letter)) groups.set(letter,[]);
    groups.get(letter).push(person);
  }
  if (!groups.size) return <p role="status">No se encontraron contactos.</p>;
  return <div className="contact-groups">{[...groups].map(([letter,people])=><section key={letter}>
    <h3>{letter}</h3>
    <ul className="contact-rows">{people.map(person=><li key={person.user_id}>
      <button type="button" className="contact-row" disabled={busy} aria-label={`Abrir conversación con ${person.display_name}`} title="Abrir conversación" onClick={()=>onMessage(person)}>
        <span className="communications-avatar" aria-hidden="true">{initials(person.display_name)}</span>
        <span className="contact-identity"><strong>{person.display_name}</strong>{person.contact_code&&<span>{person.contact_code}</span>}</span>
        <Icon name="comment"/>
      </button>
      <button type="button" className="contact-remove" disabled={busy} aria-label={`Retirar a ${person.display_name} de tus contactos`} title="Retirar contacto" onClick={()=>onRemove(person)}><Icon name="trash"/></button>
    </li>)}</ul>
  </section>)}</div>;
}

function ContactsPage({auth,contacts,requests,account,refresh,open}) {
  const [search,setSearch]=useState('');
  const [panel,setPanel]=useState('');
  const panelId=useId();
  const [method,setMethod]=useState('contact_code');
  const [target,setTarget]=useState('');
  const [found,setFound]=useState(undefined);
  const [notice,setNotice]=useState('');
  const action=useAction();
  const requestID=useRequestID();
  function change(actionFn) {action.run(async()=>{setNotice('');await actionFn();});}
  function submit(event) {
    event.preventDefault();
    change(async()=>{
      const body={[method]:target.trim()};
      await api(requestsPath,{...auth,method:'POST',body:{...body,client_request_id:requestID.get(body)}});
      requestID.reset();setTarget('');setFound(undefined);setNotice('Solicitud recibida. Si la persona tiene una cuenta activa, podrá responder.');
    });
  }
  function resolve(id,result) {
    change(async()=>{
      await api(`${requestsPath}/${encodeURIComponent(id)}/${result}`,{...auth,method:'POST'});
      await refresh('contacts','conversations','thread');
    });
  }
  function message(person) {
    change(async()=>{
      const {conversation}=await api(conversationsPath,{...auth,method:'POST',body:{kind:'direct',recipient_user_id:person.user_id}});
      await refresh('conversations');open(conversation.id);
    });
  }
  function remove(person) {
    if (!window.confirm(`¿Retirar a ${person.display_name} de tus contactos?`)) return;
    change(async()=>{
      await api(`${contactsPath}/${encodeURIComponent(person.user_id)}/remove`,{...auth,method:'POST'});
      await refresh('contacts','conversations','thread');
    });
  }
  const pending=requests.data?.length||0;
  return <section className="panel communications-directory contact-directory" aria-label="Agenda de contactos">
    <header className="contact-heading">
      <h2>Agenda de contactos</h2>
      <div className="contact-tools">
        <button type="button" aria-expanded={panel==='add'} aria-controls={`${panelId}-add`} onClick={()=>setPanel(panel==='add'?'':'add')}><Icon name="plus"/>Añadir contacto</button>
        <button type="button" aria-expanded={panel==='incoming'} aria-controls={`${panelId}-incoming`} onClick={()=>setPanel(panel==='incoming'?'':'incoming')}>Solicitudes recibidas{pending>0&&<span className="communications-count">{pending}</span>}</button>
      </div>
    </header>
    <label className="contact-search">
      <Icon name="search"/>
      <input type="search" aria-label="Buscar contactos" placeholder="Buscar por nombre o código" value={search} onChange={event=>setSearch(event.target.value)}/>
    </label>
    <ActionError action={action}/>{notice&&<p role="status">{notice}</p>}
    <div id={`${panelId}-add`} className="contact-secondary" hidden={panel!=='add'}>
      {account?.contact_code&&<p>Tu código de contacto: <strong>{account.contact_code}</strong></p>}
      <form className="fields communications-form" onSubmit={submit}>
        <fieldset className="fields" disabled={action.busy}>
          <legend>Solicitar contacto</legend>
          <label>Identificar por<select value={method} onChange={event=>{setMethod(event.target.value);setTarget('');setFound(undefined);}}><option value="contact_code">Código de contacto</option><option value="email">Correo electrónico</option></select></label>
          <label>{method==='email'?'Correo electrónico':'Código de contacto'}<input type={method==='email'?'email':'text'} required value={target} onChange={event=>{setTarget(event.target.value);setFound(undefined);}}/></label>
          {found!==undefined&&<p role="status">{found?.display_name||'No se encontró ese código.'}</p>}
          <div className="actions">
            <button className="primary" disabled={!target.trim()}>Enviar solicitud</button>
            {method==='contact_code'&&<button type="button" disabled={!target.trim()} onClick={()=>change(async()=>{
              const {user}=await api(`${contactsPath}/lookup`,{...auth,method:'POST',body:{contact_code:target.trim()}});setFound(user);
            })}>Buscar código</button>}
          </div>
        </fieldset>
      </form>
    </div>
    <div id={`${panelId}-incoming`} className="contact-secondary" hidden={panel!=='incoming'}>
      <QueryState query={requests}>{items=>items.length?<ul className="contact-requests">{items.map(({id,requester})=><li key={id}>
        <span className="communications-avatar" aria-hidden="true">{initials(requester.display_name)}</span>
        <strong>{requester.display_name}</strong><div className="actions"><button disabled={action.busy} onClick={()=>resolve(id,'accept')}>Aceptar</button><button disabled={action.busy} onClick={()=>resolve(id,'decline')}>Rechazar</button></div>
      </li>)}</ul>:<p>No hay solicitudes pendientes.</p>}</QueryState>
    </div>
    <QueryState query={contacts}>{items=><ContactRows items={items} search={search} busy={action.busy} onMessage={message} onRemove={remove}/>}</QueryState>
  </section>;
}

function NotificationsPage({auth,notifications,refresh}) {
  const action=useAction();
  const next=notifications.data?.next_refresh_at;
  useEffect(()=>{
    if (!next) return;
    const delay=new Date(next).getTime()-Date.now();
    if (!Number.isFinite(delay)||delay<=0) return;
    const timer=setTimeout(()=>{if(!document.hidden) notifications.refetch();},Math.min(delay+250,2147483647));
    return ()=>clearTimeout(timer);
  },[next,notifications.refetch]);
  function mark(suffix) {action.run(async()=>{await api(`${notificationsPath}/${suffix}`,{...auth,method:'POST'});await refresh('notifications');});}
  return <section className="panel communications-directory">
    <h2>Notificaciones</h2><ActionError action={action}/>
    <QueryState query={notifications}>{({notifications:items,unread_count})=><>
      {!!unread_count&&<button disabled={action.busy} onClick={()=>mark('read-all')}>Marcar todo como leído</button>}
      {items.length?<ul className="communications-records">{items.map(item=><li key={item.id}>
        <strong>{item.title}</strong>{!item.read_at&&<span className="communications-unread">Sin leer</span>}
        <p>{item.summary}</p>
        {!!item.invitation_id&&<a href={navigate('/',{module:'admin'})}>Ver invitaciones recibidas</a>}
        <div className="communications-message-meta"><span>{item.workspace_name}{item.subject_name&&` / ${item.subject_name}`}</span><time dateTime={item.created_at}>{time(item.created_at)}</time></div>
        {!item.read_at&&<button disabled={action.busy} onClick={()=>mark(`${encodeURIComponent(item.id)}/read`)}>Marcar como leída</button>}
      </li>)}</ul>:<p>No hay notificaciones.</p>}
    </>}</QueryState>
  </section>;
}
