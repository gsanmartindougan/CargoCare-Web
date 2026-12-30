import React, {useId, useRef, useState} from 'react';
import {useInfiniteQuery, useMutation, useQueryClient} from '@tanstack/react-query';
import {api, ApiError, projectPath, sameId, taskRequest} from './api.js';
import {Icon} from './icons.jsx';

const extensions = '.jpg,.jpeg,.png,.webp,.pdf';
const maxBytes = 20 * 1024 * 1024;
const sizeFormat = new Intl.NumberFormat('es-ES', {maximumFractionDigits: 1});

function formatSize(bytes) {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${sizeFormat.format(bytes / 1024)} KB`;
  return `${sizeFormat.format(bytes / (1024 * 1024))} MB`;
}

function withParams(path, scope, params) {
  return `${path}?${new URLSearchParams({...scope, ...params})}`;
}

async function fileRequest(path, token, options) {
  const response = await fetch(path, {...options, headers: {Authorization: `Bearer ${token}`}, cache: 'no-store'});
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(response.status, data?.error);
  }
  return response;
}

export function TaskAttachments({task, space, account, token, ownRole}) {
  const userId = account?.id;
  const project = task.subject_id;
  const path = `${project ? projectPath(space?.id, project) : taskRequest(space?.id, null, task.id)}/attachments`;
  const scope = project ? {task_id: task.id} : {};
  const manager = space?.role === 'admin' || (project && space?.kind === 'personal' && ownRole === 'responsible');
  const creator = space ? sameId(task.created_by_membership_id, space?.membership_id) : sameId(task.created_by_user_id, userId);
  const assigned = (task.assigned_membership_ids ?? [task.assigned_membership_id])
    .some(id => sameId(id, space?.membership_id));
  const writable = Boolean(token) && !space?.archived_at;
  const canUpload = writable && (!project || manager || creator || assigned);
  const canDelete = item => writable && (project
    ? manager || (canUpload && sameId(item.uploader_membership_id, space?.membership_id))
    : manager || creator || sameId(item.uploader_user_id, userId));
  return <AttachmentSection key={JSON.stringify([path, task.id, token])} {...{path, scope, token}}
    viewerId={userId} permissions={() => ({canUpload, canDelete})}/>;
}

export function LinkedAttachments({subjectPath, token, space, target, targetId, label, mutationKey, readOnly=false}) {
  const path = `${subjectPath}/attachments`;
  const scope = {[target]: targetId};
  return <AttachmentSection key={JSON.stringify([path, scope, token])} {...{path, scope, token, label, mutationKey}}
    viewerId={space.membership_id}
    permissions={page => {
      const canUpload = !readOnly && page?.can_upload === true;
      return {canUpload, canDelete: item => canUpload &&
        (page.can_delete_others === true || sameId(item.uploader_membership_id, space.membership_id))};
    }}/>;
}

function AttachmentSection({path, scope, token, viewerId, label='Archivos adjuntos', mutationKey, permissions}) {
  const titleId = useId();
  const inputRef = useRef(null);
  const [selected, setSelected] = useState(null);
  const [validation, setValidation] = useState('');
  const client = useQueryClient();
  const queryKey = ['attachments', path, scope, viewerId];
  const attachmentPath = item => `${path}/${encodeURIComponent(item.id)}`;

  const list = useInfiniteQuery({
    queryKey,
    enabled: Boolean(token),
    initialPageParam: '',
    queryFn: ({signal, pageParam}) => api(withParams(path, scope, {limit: 10, ...(pageParam && {after: pageParam})}), {token, signal}),
    getNextPageParam: page => page.next_cursor ?? undefined,
  });
  const {canUpload, canDelete} = permissions(list.data?.pages[0]);
  const refresh = () => client.invalidateQueries({queryKey, exact: true});
  const upload = useMutation({
    mutationKey,
    mutationFn: async ({file, requestId}) => {
      const body = new FormData();
      body.append('file', file);
      const response = await fileRequest(withParams(path, scope, {client_request_id: requestId}), token, {method: 'POST', body});
      const result = await response.json();
      if (result.status === 'failed' || result.status === 'deleted') {
        setSelected({file, requestId: crypto.randomUUID()});
        throw new Error('No se pudo guardar el archivo. Vuelve a intentarlo.');
      }
      if (response.status === 202 || result.status === 'pending') {
        throw new Error('El archivo todavía se está procesando. Vuelve a intentarlo.');
      }
    },
    onSuccess: async () => {
      setSelected(null);
      if (inputRef.current) inputRef.current.value = '';
      await refresh();
    },
  });
  const remove = useMutation({
    mutationKey,
    mutationFn: item => api(`${attachmentPath(item)}/delete`, {method: 'POST', token}),
    onSuccess: refresh,
  });
  const download = useMutation({
    mutationFn: async item => {
      const response = await fileRequest(`${attachmentPath(item)}/content`, token);
      const url = URL.createObjectURL(await response.blob());
      const link = document.createElement('a');
      link.href = url;
      link.download = item.filename;
      document.body.append(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    },
  });

  function selectFile(event) {
    upload.reset();
    const file = event.target.files[0];
    const error = !file ? '' : !file.size || file.size > maxBytes
      ? 'El archivo debe tener entre 1 byte y 20 MB.'
      : !/\.(jpe?g|png|webp|pdf)$/i.test(file.name)
        ? 'Selecciona un archivo JPG, PNG, WebP o PDF.' : '';
    setValidation(error);
    setSelected(file && !error ? {file, requestId: crypto.randomUUID()} : null);
    if (error) event.target.value = '';
  }

  const uploadsDisabled = upload.isPending || remove.isPending;
  const items = list.data?.pages.flatMap(page => page.attachments) ?? [];
  return <section className="task-section" aria-labelledby={titleId}>
    <h3 id={titleId}>{label}</h3>
    {canUpload && <form className="task-inline-form" onSubmit={event => {
      event.preventDefault();
      if (selected && !uploadsDisabled) upload.mutate(selected);
    }}>
      <label>Archivo<input ref={inputRef} type="file" accept={extensions} onChange={selectFile} disabled={uploadsDisabled}/></label>
      {(validation || upload.error) && <p className="error" role="alert">{validation || upload.error.message}</p>}
      <div className="task-tools"><button type="submit" className="icon-button task-icon" title="Subir archivo" aria-label={upload.isPending?'Subiendo…':'Subir archivo'} disabled={!selected || uploadsDisabled}><Icon name="upload"/></button></div>
    </form>}
    {token && list.isPending && <p role="status">Cargando archivos…</p>}
    {list.isError && <p className="error" role="alert">{list.error.message} <button type="button" onClick={() => list.isFetchNextPageError ? list.fetchNextPage() : list.refetch()}>Reintentar</button></p>}
    {list.isSuccess && !items.length && <p>No hay archivos adjuntos.</p>}
    {items.length > 0 && <ul className="task-timeline">{items.map(item => <li key={item.id}>
      <strong style={{overflowWrap: 'anywhere'}}>{item.filename}</strong>
      <small>{formatSize(item.size_bytes)}{item.uploader_display_name && ` (${item.uploader_display_name})`}</small>
      <div className="task-tools">
        <button type="button" aria-label={`Descargar ${item.filename}`} disabled={download.isPending}
          onClick={() => download.mutate(item)}>Descargar</button>
        {canDelete(item) && <button type="button" className="danger-button" aria-label={`Eliminar ${item.filename}`}
          disabled={uploadsDisabled} onClick={() => {
            if (window.confirm(`¿Eliminar «${item.filename}»?`)) remove.mutate(item);
          }}>Eliminar</button>}
      </div>
      {download.variables?.id === item.id && download.error && <p className="error" role="alert">{download.error.message}</p>}
      {remove.variables?.id === item.id && remove.error && <p className="error" role="alert">{remove.error.message}</p>}
    </li>)}</ul>}
    {list.hasNextPage && !list.isFetchNextPageError && <button type="button" disabled={list.isFetching}
      onClick={() => list.fetchNextPage()}>Cargar más archivos</button>}
  </section>;
}
