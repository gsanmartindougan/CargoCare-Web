import { useEffect, useState } from 'react';
import { api, ApiError, type Attachment } from './api';
import './attachments.css';

type Props = {
  workspaceId?: string;
  subjectId?: string;
  membershipId?: string;
  scopedTaskId?: string;
  scopedWorkspaceId?: string;
  uploaderId?: string;
  language: 'es' | 'en';
  canUpload: boolean;
  canDeleteOthers: boolean;
  taskId?: string;
  layout?: 'list' | 'gallery';
  title?: string;
};

const maxFileSize = 20 * 1024 * 1024;
const acceptedTypes = new Set(['image/jpeg', 'image/png', 'image/webp', 'application/pdf']);

export default function AttachmentSection({ workspaceId, subjectId, membershipId, scopedTaskId, scopedWorkspaceId, uploaderId, language, canUpload, canDeleteOthers, taskId, layout = 'list', title }: Props) {
  const es = language === 'es';
  const [files, setFiles] = useState<Attachment[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [loadingMore, setLoadingMore] = useState(false);
  const [uploading, setUploading] = useState(false);
  const [busyFileId, setBusyFileId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const [retryFile, setRetryFile] = useState<File | null>(null);
  const [retryRequestId, setRetryRequestId] = useState<string | null>(null);
  const [deleting, setDeleting] = useState<Attachment | null>(null);
  const [preview, setPreview] = useState<{ name: string; url: string } | null>(null);

  const load = async (more = false) => {
    setError('');
    if (more) setLoadingMore(true); else setLoading(true);
    try {
      const result = scopedTaskId
        ? await api.scopedTaskAttachments(scopedTaskId, more ? cursor : undefined, scopedWorkspaceId)
        : await api.attachments(workspaceId!, subjectId!, more ? cursor ?? undefined : undefined, taskId);
      setFiles(current => more ? [...current, ...result.attachments] : result.attachments);
      setCursor(result.next_cursor);
    } catch (cause) {
      setError(errorText(cause, es));
    } finally {
      setLoading(false);
      setLoadingMore(false);
    }
  };

  useEffect(() => { void load(); }, [workspaceId, subjectId, taskId, scopedTaskId, scopedWorkspaceId]);
  useEffect(() => () => { if (preview) URL.revokeObjectURL(preview.url); }, [preview]);
  useEffect(() => {
    if (!preview && !deleting) return;
    const closeOnEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape') { setPreview(null); setDeleting(null); }
    };
    window.addEventListener('keydown', closeOnEscape);
    return () => window.removeEventListener('keydown', closeOnEscape);
  }, [preview, deleting]);

  const upload = async (file: File, requestId: string) => {
    setUploading(true);
    setError('');
    setRetryFile(file);
    setRetryRequestId(requestId);
    try {
      if (scopedTaskId) await api.uploadScopedTaskAttachment(scopedTaskId, file, requestId, scopedWorkspaceId);
      else await api.uploadAttachment(workspaceId!, subjectId!, file, requestId, taskId);
      setRetryFile(null);
      setRetryRequestId(null);
      await load();
    } catch (cause) {
      setError(errorText(cause, es));
    } finally {
      setUploading(false);
    }
  };

  const chooseFile = (file: File | undefined) => {
    if (!file) return;
    const extension = file.name.split('.').pop()?.toLowerCase();
    if (!file.size || file.size > maxFileSize || (!acceptedTypes.has(file.type) && !['jpg', 'jpeg', 'png', 'webp', 'pdf'].includes(extension ?? ''))) {
      setError(es ? 'Elige un JPEG, PNG, WebP o PDF de hasta 20 MiB.' : 'Choose a JPEG, PNG, WebP, or PDF up to 20 MiB.');
      return;
    }
    void upload(file, crypto.randomUUID());
  };

  const openFile = async (file: Attachment) => {
    setBusyFileId(file.id);
    setError('');
    try {
      const blob = scopedTaskId
        ? await api.scopedTaskAttachmentContent(scopedTaskId, file.id, scopedWorkspaceId)
        : await api.attachmentContent(workspaceId!, subjectId!, file.id);
      const url = URL.createObjectURL(blob);
      if (file.media_type.startsWith('image/')) setPreview({ name: file.filename, url });
      else {
        const anchor = document.createElement('a');
        anchor.href = url;
        anchor.download = file.filename;
        document.body.append(anchor);
        anchor.click();
        anchor.remove();
        URL.revokeObjectURL(url);
      }
    } catch (cause) {
      setError(errorText(cause, es));
    } finally {
      setBusyFileId(null);
    }
  };

  const deleteFile = async () => {
    if (!deleting) return;
    setBusyFileId(deleting.id);
    setError('');
    try {
      if (scopedTaskId) await api.deleteScopedTaskAttachment(scopedTaskId, deleting.id, scopedWorkspaceId);
      else await api.deleteAttachment(workspaceId!, subjectId!, deleting.id);
      setDeleting(null);
      await load();
    } catch (cause) {
      setError(errorText(cause, es));
    } finally {
      setBusyFileId(null);
    }
  };

  const size = (bytes: number) => bytes < 1024 * 1024 ? `${Math.ceil(bytes / 1024)} KB` : `${(bytes / (1024 * 1024)).toFixed(1)} MB`;

  return <section className={`panel attachment-section${layout === 'gallery' ? ' attachment-section-gallery' : ''}`}>
    <header className="attachment-heading"><div><h2>{title ?? (es ? 'Archivos' : 'Files')}</h2><p>{es ? 'Documentos e imágenes de esta ficha.' : 'Documents and images for this record.'}</p></div>{canUpload && <label className="primary attachment-add">＋ {es ? 'Añadir archivo' : 'Add file'}<input type="file" accept=".jpg,.jpeg,.png,.webp,.pdf,image/jpeg,image/png,image/webp,application/pdf" disabled={uploading || loading} onChange={event => { chooseFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} /></label>}</header>
    {canUpload && <p className="attachment-hint">JPEG, PNG, WebP o PDF · máximo 20 MiB.</p>}
    {error && <div className="attachment-error" role="alert"><span>{error}</span><button className="text-link" onClick={() => void load()}>{es ? 'Reintentar' : 'Retry'}</button></div>}
    {uploading && <div className="attachment-progress" role="status">{es ? `Subiendo ${retryFile?.name ?? 'archivo'}…` : `Uploading ${retryFile?.name ?? 'file'}…`}</div>}
    {retryFile && error && canUpload && <button className="secondary attachment-retry" disabled={uploading || !retryRequestId} onClick={() => retryRequestId && void upload(retryFile, retryRequestId)}>{es ? 'Reintentar carga' : 'Retry upload'}</button>}
    {loading ? <p className="muted">{es ? 'Cargando archivos…' : 'Loading files…'}</p> : !error && files.length === 0 ? <p className="muted">{es ? 'Todavía no hay archivos.' : 'No files yet.'}</p> : files.length > 0 && <div className={`attachment-list${layout === 'gallery' ? ' attachment-gallery-grid' : ''}`}>{files.map(file => <article className={`attachment-row${layout === 'gallery' ? ' attachment-gallery-card' : ''}`} key={file.id}>
      <AttachmentThumbnail file={file} workspaceId={workspaceId} subjectId={subjectId} scopedTaskId={scopedTaskId} scopedWorkspaceId={scopedWorkspaceId} onClick={() => void openFile(file)} />
      <button className="attachment-open" onClick={() => void openFile(file)} disabled={busyFileId === file.id}><strong>{file.filename}</strong><span>{size(file.size_bytes)} · {file.uploader_display_name}</span></button>
      {busyFileId === file.id && <span className="muted attachment-working">{es ? 'Abriendo…' : 'Opening…'}</span>}
      {(canDeleteOthers || file.uploader_membership_id === membershipId || file.uploader_user_id === uploaderId) && <button className="icon-control attachment-delete" title={es ? 'Eliminar archivo' : 'Delete file'} aria-label={es ? `Eliminar ${file.filename}` : `Delete ${file.filename}`} disabled={busyFileId === file.id} onClick={() => setDeleting(file)}><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M4 7h16M10 11v6m4-6v6M6 7l1 14h10l1-14M9 7V4h6v3" /></svg></button>}
    </article>)}</div>}
    {cursor && !loading && <button className="secondary attachment-more" disabled={loadingMore} onClick={() => void load(true)}>{loadingMore ? (es ? 'Cargando…' : 'Loading…') : (es ? 'Cargar más archivos' : 'Load more files')}</button>}
    {deleting && <div className="attachment-overlay" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setDeleting(null); }}><section className="attachment-dialog" role="dialog" aria-modal="true" aria-labelledby="attachment-delete-title"><h2 id="attachment-delete-title">{es ? 'Eliminar archivo' : 'Delete file'}</h2><p>{es ? `Se quitará «${deleting.filename}» de la ficha.` : `“${deleting.filename}” will be removed from this record.`}</p><div><button className="secondary" onClick={() => setDeleting(null)}>{es ? 'Cancelar' : 'Cancel'}</button><button className="danger-button" disabled={busyFileId === deleting.id} onClick={() => void deleteFile()}>{es ? 'Eliminar' : 'Delete'}</button></div></section></div>}
    {preview && <div className="attachment-preview" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget) setPreview(null); }}><button className="icon-control" aria-label={es ? 'Cerrar vista previa' : 'Close preview'} onClick={() => setPreview(null)}>×</button><img src={preview.url} alt={preview.name} /></div>}
  </section>;
}

function AttachmentThumbnail({ file, workspaceId, subjectId, scopedTaskId, scopedWorkspaceId, onClick }: { file: Attachment; workspaceId?: string; subjectId?: string; scopedTaskId?: string; scopedWorkspaceId?: string; onClick: () => void }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    if (!file.media_type.startsWith('image/') || file.size_bytes > 2 * 1024 * 1024) return;
    let active = true;
    let objectUrl = '';
    (scopedTaskId
      ? api.scopedTaskAttachmentContent(scopedTaskId, file.id, scopedWorkspaceId)
      : api.attachmentContent(workspaceId!, subjectId!, file.id)).then(blob => {
      objectUrl = URL.createObjectURL(blob);
      if (active) setSrc(objectUrl); else URL.revokeObjectURL(objectUrl);
    }).catch(() => undefined);
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [file, workspaceId, subjectId, scopedTaskId, scopedWorkspaceId]);
  if (!file.media_type.startsWith('image/')) return <span className="attachment-file-icon" aria-hidden="true">PDF</span>;
  return <button className="attachment-thumbnail" onClick={onClick} aria-label={`Previsualizar ${file.filename}`}>{src ? <img src={src} alt="" /> : <span aria-hidden="true">▧</span>}</button>;
}

function errorText(error: unknown, es: boolean) {
  const code = error instanceof ApiError ? error.code : 'server_error';
  const messages: Record<string, [string, string]> = {
    network_error: ['No se pudo conectar. Comprueba la conexión y vuelve a intentarlo.', 'Could not connect. Check your connection and try again.'],
    file_too_large: ['El archivo supera el límite de 20 MiB.', 'The file exceeds the 20 MiB limit.'],
    invalid_file: ['El formato o el contenido del archivo no es válido.', 'The file format or content is not valid.'],
    unsupported_media_type: ['Este formato de archivo no es compatible.', 'This file format is not supported.'],
    forbidden: ['No tienes permiso para realizar esta acción.', 'You do not have permission to do this.'],
    not_found: ['No se encontró el archivo.', 'The file could not be found.'],
    server_error: ['No se pudo completar la operación. Vuelve a intentarlo.', 'Could not complete the operation. Try again.'],
  };
  const message = messages[code] ?? messages.server_error;
  return message[es ? 0 : 1];
}
