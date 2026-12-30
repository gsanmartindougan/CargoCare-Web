import React, {useEffect, useId, useRef, useState} from 'react';
import {api, collection} from './api.js';

const notesPath = '/v1/notes';
const foldersPath = `${notesPath}/folders`;
const itemPath = (path, id) => `${path}/${encodeURIComponent(id)}`;
const emptyNote = {title:'', content_markdown:'', folder_id:null};
const emptyFolder = {name:'', parent_folder_id:null};

function folderTrail(folder, byId) {
  const trail = [];
  const seen = new Set();
  while (folder && !seen.has(folder.id)) {
    trail.push(folder);
    seen.add(folder.id);
    folder = byId.get(folder.parent_folder_id);
  }
  return trail.reverse();
}

function FolderOptions({folders, byId, exclude}) {
  return folders.map(folder => {
    const trail = folderTrail(folder, byId);
    return trail.some(part => part.id === exclude) ? null :
      <option key={folder.id} value={folder.id}>{trail.map(part => part.name).join(' / ')}</option>;
  });
}

function NotesDialog({title, onClose, busy, children}) {
  const dialog = useRef(null);
  const heading = useId();
  useEffect(() => { dialog.current.showModal(); }, []);
  return <dialog className="drawer" ref={dialog} aria-labelledby={heading}
    onCancel={event => {event.preventDefault(); if (!busy) onClose();}}>
    <header className="drawer-head"><h2 id={heading} style={{overflowWrap:'anywhere'}}>{title}</h2></header>
    {children}
  </dialog>;
}

function NoteContent({token, id, byId, onEdit, onRemove, onClose}) {
  const [detail, setDetail] = useState(null);
  const [attempt, retry] = useState(0);
  useEffect(() => {
    const ctrl = new AbortController();
    api(itemPath(notesPath,id), {token,signal:ctrl.signal})
      .then(({note}) => setDetail({note}))
      .catch(error => {if (!ctrl.signal.aborted) setDetail({error});});
    return () => ctrl.abort();
  }, [token,id,attempt]);
  const note = detail?.note;
  const trail = folderTrail(byId.get(note?.folder_id),byId);
  return <>
    <div className="fields">
      {!detail && <p role="status">Cargando nota…</p>}
      {detail?.error && <><p className="error" role="alert">{detail.error.message}</p><button type="button" onClick={() => {setDetail(null); retry(n => n+1);}}>Reintentar</button></>}
      {note && <>
        <p>{trail.map(folder => folder.name).join(' / ') || 'Sin carpeta'}</p>
        <div style={{whiteSpace:'pre-wrap',overflowWrap:'anywhere'}}>{note.content_markdown || 'Nota sin contenido.'}</div>
      </>}
    </div>
    <footer className="drawer-foot" style={{flexWrap:'wrap'}}>
      <button type="button" onClick={onClose}>Cerrar nota</button>
      {note && <><button type="button" onClick={() => onEdit(note)}>Editar nota</button><button type="button" className="danger-button" onClick={() => onRemove(note)}>Eliminar nota</button></>}
    </footer>
  </>;
}

function NotesEditor({record, folder, folders, byId, busy, error, onClose, onSave}) {
  const [draft, setDraft] = useState(record);
  const assign = (field,value) => setDraft(current => ({...current,[field]:value}));
  const name = folder ? 'name' : 'title';
  const parent = folder ? 'parent_folder_id' : 'folder_id';
  const fields = folder ? [name,parent] : [name,'content_markdown',parent];
  const submit = event => {
    event.preventDefault();
    const value = draft[name].trim();
    if (!value) return;
    const cleaned = {...draft,[name]:value};
    const body = Object.fromEntries(fields.filter(key => !record.id || cleaned[key] !== record[key]).map(key => [key,cleaned[key]]));
    if (Object.keys(body).length) onSave(body);
  };
  return <form onSubmit={submit}>
    <fieldset className="fields" disabled={busy}>
      {error && <p className="error" role="alert">{error}</p>}
      <label>{folder?'Nombre':'Título'}<input value={draft[name]} required onChange={event => assign(name,event.target.value)}/></label>
      {!folder && <label>Contenido Markdown<textarea rows={10} value={draft.content_markdown} onChange={event => assign('content_markdown',event.target.value)}/></label>}
      <label>{folder?'Carpeta superior':'Carpeta'}<select aria-label={folder?'Carpeta superior':'Carpeta'} value={draft[parent] ?? ''} onChange={event => assign(parent,event.target.value || null)}>
        <option value="">{folder?'Nivel principal':'Sin carpeta'}</option>
        <FolderOptions folders={folders} byId={byId} exclude={folder ? record.id : undefined}/>
      </select></label>
    </fieldset>
    <footer className="drawer-foot"><button type="button" disabled={busy} onClick={onClose}>Cancelar</button>
      <button type="submit" className="primary" disabled={busy || !draft[name].trim() || (record.id && fields.every(key => (key===name ? draft[key].trim() : draft[key])===record[key]))}>Guardar</button></footer>
  </form>;
}

function PersonalNotesPanel({token}) {
  const [data, setData] = useState(null);
  const [loadError, setLoadError] = useState('');
  const [generation, reload] = useState(0);
  const [filter, setFilter] = useState('');
  const [dialog, setDialog] = useState(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  useEffect(() => {
    const ctrl = new AbortController();
    const auth = {token,signal:ctrl.signal};
    Promise.all([collection(notesPath,'notes',auth),collection(foldersPath,'folders',auth)])
      .then(([notes,folders]) => setData({notes,folders,generation}))
      .catch(error => {if (!ctrl.signal.aborted) setLoadError(error.message);});
    return () => ctrl.abort();
  }, [token,generation]);

  const folders = data?.folders ?? [];
  const byId = new Map(folders.map(folder => [folder.id,folder]));
  const notes = (data?.notes ?? []).filter(note => !filter || (filter==='unfiled' ? note.folder_id===null : note.folder_id===filter));
  const ready = data?.generation === generation;
  const show = (mode,record,folder=false) => {setError('');setDialog({mode,record,folder});};
  const close = () => setDialog(null);
  const refresh = () => {setLoadError('');reload(n => n+1);};
  const save = async body => {
    const {mode,record,folder} = dialog;
    const path = folder ? foldersPath : notesPath;
    const method = mode==='delete' ? 'DELETE' : record.id ? 'PATCH' : 'POST';
    setBusy(true);setError('');setNotice('');
    try {
      await api(record.id ? itemPath(path,record.id) : path,{token,method,body});
      if (mode==='delete' && folder && record.id===filter) setFilter(record.parent_folder_id ?? 'unfiled');
      close();refresh();
      setNotice(folder ? (mode==='delete'?'Carpeta eliminada.':'Carpeta guardada.') : (mode==='delete'?'Nota eliminada.':'Nota guardada.'));
    } catch (error) {
      setError(error.message);
    } finally {setBusy(false);}
  };
  const dialogTitle = dialog && (dialog.mode==='view' ? dialog.record.title : dialog.mode==='delete' ?
    `Eliminar ${dialog.folder ? 'carpeta' : 'nota'}` : dialog.folder ? (dialog.record.id ? 'Editar carpeta' : 'Nueva carpeta') : (dialog.record.id ? 'Editar nota' : 'Nueva nota'));

  return <>
    <div className="heading"><h1>Notas personales</h1></div>
    {notice && <p className="notice" role="status">{notice}</p>}
    {loadError ? <div className="panel fields"><p className="error" role="alert">{loadError}</p><button type="button" onClick={refresh}>Reintentar</button></div> :
      !ready && <p role="status">Cargando notas y carpetas…</p>}
    {ready && <>
      <section className="panel fields" aria-label="Notas">
        <div className="actions"><button className="primary" type="button" onClick={() => show('edit',{...emptyNote,folder_id:byId.has(filter)?filter:null})}>Nueva nota</button></div>
        <label>Mostrar notas<select aria-label="Mostrar notas" value={filter} onChange={event => setFilter(event.target.value)}>
          <option value="">Todas las notas</option><option value="unfiled">Sin carpeta</option>
          <FolderOptions folders={folders} byId={byId}/>
        </select></label>
        {!notes.length ? <p>No hay notas en esta vista.</p> : <ul>{notes.map(note => <li key={note.id} className="actions" style={{overflowWrap:'anywhere'}}>
          <button type="button" className="text-button" onClick={() => show('view',note)}>{note.title}</button>
        </li>)}</ul>}
      </section>
      <section className="panel fields" aria-label="Carpetas">
        <h2>Carpetas</h2>
        <div className="actions"><button type="button" onClick={() => show('edit',{...emptyFolder,parent_folder_id:byId.has(filter)?filter:null},true)}>Nueva carpeta</button></div>
        {!folders.length ? <p>No hay carpetas.</p> : <ul>{folders.map(folder => <li key={folder.id} style={{overflowWrap:'anywhere'}}>
          {folderTrail(folder,byId).map(part => part.name).join(' / ')}
          <div className="actions"><button type="button" className="text-button" aria-label={`Editar carpeta ${folder.name}`} onClick={() => show('edit',folder,true)}>Editar</button>
          <button type="button" className="text-button danger-button" aria-label={`Eliminar carpeta ${folder.name}`} onClick={() => show('delete',folder,true)}>Eliminar</button></div>
        </li>)}</ul>}
      </section>
    </>}
    {dialog && <NotesDialog key={dialog.mode} title={dialogTitle} onClose={close} busy={busy}>
      {dialog.mode==='view' && <NoteContent token={token} id={dialog.record.id} byId={byId} onClose={close}
        onEdit={note => show('edit',note)} onRemove={note => show('delete',note)}/>}
      {dialog.mode==='edit' && <NotesEditor record={dialog.record} folder={dialog.folder} folders={folders} byId={byId} busy={busy} error={error} onClose={close} onSave={save}/>}
      {dialog.mode==='delete' && <>
        <div className="fields"><p style={{overflowWrap:'anywhere'}}>¿Eliminar «{dialog.record.name || dialog.record.title}»?</p>
          <p>{dialog.folder ? 'Las notas y subcarpetas pasarán a la carpeta superior o al nivel principal.' : 'Esta acción es permanente.'}</p>
          {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer className="drawer-foot" style={{flexWrap:'wrap'}}><button type="button" disabled={busy} onClick={close}>Cancelar</button>
          <button type="button" className="danger-button" disabled={busy} onClick={() => save()}>Confirmar eliminación</button></footer>
      </>}
    </NotesDialog>}
  </>;
}

export function PersonalNotes({token,account}) {
  return <PersonalNotesPanel key={JSON.stringify([account?.id,token])} token={token}/>;
}
