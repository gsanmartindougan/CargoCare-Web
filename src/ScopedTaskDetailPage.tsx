import { lazy, Suspense, useEffect, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, type Task, type TaskEvent, type Workspace } from './api';
import TaskCreateModal from './TaskCreateModal';
import TaskProcessPanel from './TaskProcessPanel';
import './task-detail.css';

const AttachmentSection = lazy(() => import('./AttachmentSection'));

export default function ScopedTaskDetailPage({ taskId, workspaceId, language, creatorUserId, creatorName }: {
  taskId: string; workspaceId?: string; language: 'es' | 'en'; creatorUserId?: string; creatorName?: string;
}) {
  const es = language === 'es';
  const navigate = useNavigate();
  const location = useLocation();
  const [task, setTask] = useState<Task | null>(null);
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [resultOpen, setResultOpen] = useState(false);
  const [resultType, setResultType] = useState<'completed' | 'not_done'>('completed');
  const [resultNote, setResultNote] = useState('');
  const [updateBody, setUpdateBody] = useState('');
  const [instructionDraft, setInstructionDraft] = useState('');
  const [editingInstructions, setEditingInstructions] = useState(false);
  const [editing, setEditing] = useState(false);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(true);
  const [section, setSection] = useState<'details' | 'instructions' | 'history' | 'updates' | 'files'>('details');
  const [detailTab, setDetailTab] = useState<'instructions' | 'history'>('instructions');
  const [updatesTab, setUpdatesTab] = useState<'updates' | 'files'>('updates');
  const [detailPanelCollapsed, setDetailPanelCollapsed] = useState(false);
  const [updatesPanelCollapsed, setUpdatesPanelCollapsed] = useState(false);
  const load = async () => {
    setBusy(true); setError('');
    try {
      const [taskResult, eventResult] = await Promise.all([api.scopedTask(taskId, workspaceId), api.scopedTaskEvents(taskId, workspaceId)]);
      setTask(taskResult.task); setInstructionDraft(taskResult.task.scope_instructions ?? ''); setEvents(eventResult.events);
    }
    catch (cause) { setError(cause instanceof ApiError && cause.code === 'network_error' ? (es ? 'No se pudo conectar. Comprueba la conexión.' : 'Could not connect. Check your connection.') : (es ? 'No se pudo cargar la tarea.' : 'Could not load the task.')); }
    finally { setBusy(false); }
  };
  useEffect(() => { void load(); }, [taskId, workspaceId]);
  const zone = task?.workspace_timezone || task?.timezone || 'UTC';
  const date = task ? new Intl.DateTimeFormat(es ? 'es-ES' : 'en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: zone }).format(new Date(task.scheduled_start)) : '';
  const statuses: Record<string, string> = es
    ? { pending: 'Pendiente', completed: 'Realizada', not_done: 'No realizada', cancelled: 'Cancelada' }
    : { pending: 'Pending', completed: 'Completed', not_done: 'Not done', cancelled: 'Cancelled' };
  const labels = es
    ? { details: 'Detalles', instructions: 'Instrucciones', history: 'Historial / resultados', updates: 'Novedades / incidencias', files: 'Archivos', noInstructions: 'La tarea se creó sin instrucciones publicadas.', noHistory: 'Todavía no hay resultados.', noUpdates: 'No hay novedades vinculadas a esta tarea.', noFiles: 'No hay archivos adjuntos.', noProcess: 'Esta tarea no tiene proceso.' }
    : { details: 'Details', instructions: 'Instructions', history: 'History / outcomes', updates: 'Updates / incidents', files: 'Files', noInstructions: 'The task was created without published instructions.', noHistory: 'There are no outcomes yet.', noUpdates: 'No updates are linked to this task.', noFiles: 'No files attached.', noProcess: 'This task has no process.' };
  const hasProcess = Boolean(task?.process?.phases.length);
  const canEdit = task?.status === 'pending' && (task.created_by_user_id === creatorUserId || task.workspace_role === 'admin');
  const canAct = Boolean(task && task.status === 'pending' && task.assigned_user_ids?.includes(creatorUserId ?? ''));
  const detailWorkspace: Workspace = { id: workspaceId ?? '', kind: workspaceId ? 'business' : 'personal', name: task?.workspace_name ?? (es ? 'Personal' : 'Personal'), timezone: zone, role: canEdit ? 'admin' : 'member', membership_id: '' };
  const saveResult = async (event: React.FormEvent) => {
    event.preventDefault(); if (!task || busy || !canAct) return;
    setBusy(true); setError('');
    try { await api.recordScopedTaskEvent(task.id, { event_type: resultType, note: resultNote.trim(), expected_task_revision: task.revision ?? 1 }, workspaceId); setResultOpen(false); setResultNote(''); await load(); }
    catch { setError(es ? 'No se pudo registrar el resultado.' : 'Could not record the outcome.'); }
    finally { setBusy(false); }
  };
  const saveUpdate = async (event: React.FormEvent) => {
    event.preventDefault(); if (!task || busy || !updateBody.trim()) return;
    setBusy(true); setError('');
    try { await api.addScopedTaskUpdate(task.id, updateBody.trim(), workspaceId); setUpdateBody(''); await load(); }
    catch { setError(es ? 'No se pudo publicar la novedad.' : 'Could not publish the update.'); }
    finally { setBusy(false); }
  };
  const saveInstructions = async (event: React.FormEvent) => {
    event.preventDefault(); if (!task || busy || !canEdit) return;
    setBusy(true); setError('');
    try {
      const result = await api.updateScopedTaskInstructions(task.id, instructionDraft, task.revision ?? 1, workspaceId);
      setTask(current => current ? { ...current, scope_instructions: result.content, revision: result.revision } : current);
      setEditingInstructions(false);
    } catch { setError(es ? 'No se pudieron guardar las instrucciones.' : 'Could not save the instructions.'); }
    finally { setBusy(false); }
  };
  const instructionsContent = task?.scope_instructions ?? '';
  const instructionEditor = <form className="task-instructions-editor" onSubmit={saveInstructions}>
    <label htmlFor="scoped-task-instructions">{es ? 'Instrucciones de la tarea' : 'Task instructions'}</label>
    <textarea id="scoped-task-instructions" rows={8} maxLength={100000} value={instructionDraft} onChange={event => setInstructionDraft(event.target.value)} disabled={busy} />
    <div className="task-detail-summary-controls"><button type="button" className="secondary" disabled={busy} onClick={() => { setInstructionDraft(instructionsContent); setEditingInstructions(false); }}>{es ? 'Cancelar' : 'Cancel'}</button><button className="primary" disabled={busy || instructionDraft === instructionsContent}>{es ? 'Guardar instrucciones' : 'Save instructions'}</button></div>
  </form>;
  const instructionsView = <>{instructionsContent ? <article className="task-detail-inline-content"><p className="preserve-lines">{instructionsContent}</p></article> : <p className="muted">{labels.noInstructions}</p>}{canEdit && !editingInstructions && <button type="button" className="secondary" onClick={() => setEditingInstructions(true)}>{instructionsContent ? (es ? 'Editar instrucciones' : 'Edit instructions') : (es ? 'Añadir instrucciones' : 'Add instructions')}</button>}{editingInstructions && instructionEditor}</>;
  const cancelTask = async () => {
    if (!task || busy || !canEdit) return;
    const reason = window.prompt(es ? 'Motivo para cancelar la tarea' : 'Reason for cancelling this task')?.trim();
    if (!reason) return;
    setBusy(true); setError('');
    try { await api.cancelScopedTask(task.id, { expected_revision: task.revision ?? 1, reason }, workspaceId); await load(); }
    catch { setError(es ? 'No se pudo cancelar la tarea.' : 'Could not cancel the task.'); }
    finally { setBusy(false); }
  };
  const creator = task?.created_by_user_id && task.created_by_user_id === creatorUserId
    ? creatorName ?? (es ? 'Tú' : 'You')
    : task?.created_by_membership_id
    ? task.created_by_membership_id === task.workspace_membership_id
      ? (es ? 'Tú' : 'You')
      : `#${task.created_by_membership_id}`
    : (es ? 'No disponible' : 'Unavailable');
  return <>
    <div className="task-detail-view scoped-task-detail-view">
      {error && <div className="task-detail-error" role="alert"><span>{error}</span><button className="secondary" onClick={() => void load()}>{es ? 'Reintentar' : 'Retry'}</button></div>}
      {busy && !task ? <div className="loading" role="status">{es ? 'Cargando tarea…' : 'Loading task…'}</div> : task && <>
        <section className="panel task-detail-summary">
          <div className="task-detail-heading"><h1>{task.title}</h1><div className="task-detail-summary-controls">{canAct && <button type="button" className="primary" onClick={() => setResultOpen(true)}>{es ? 'Registrar resultado' : 'Record outcome'}</button>}{canEdit && task.status === 'pending' && <><button type="button" className="primary" onClick={() => setEditing(true)}>{es ? 'Editar tarea' : 'Edit task'}</button><button type="button" className="secondary" disabled={busy} onClick={() => void cancelTask()}>{es ? 'Cancelar tarea' : 'Cancel task'}</button></>}</div></div>
        </section>
        <nav className="task-detail-section-nav" aria-label={es ? 'Secciones de la tarea' : 'Task sections'}>
          {(['instructions', 'history', 'updates', 'files'] as const).map(value => <button type="button" key={value} className={section === value ? 'selected' : ''} aria-current={section === value ? 'page' : undefined} onClick={() => setSection(value)}>{labels[value]}</button>)}
        </nav>
        <div className={`task-detail-content${section === 'details' ? ' is-detail' : ' is-section'}`}>
          {section === 'details' && <div className={`task-detail-workspace task-detail-four-panel scoped-task-workspace${hasProcess ? ' has-process' : ''}`}>
            <TaskProcessPanel task={task} workspace={detailWorkspace} language={language} canEdit={canEdit} canAdvance={canAct} refreshKey={task.revision ?? 0} onRefresh={load} assignedNames={task.assigned_names ?? []} />
<section className={`panel task-detail-group-panel${detailPanelCollapsed ? ' is-collapsed' : ''}`}>
  <div className="task-detail-group-heading">
    <div className="task-detail-group-tabs" role="tablist">{(['instructions', 'history'] as const).map(value => <button type="button" role="tab" aria-selected={detailTab === value} className={detailTab === value ? 'selected' : ''} onClick={() => setDetailTab(value)} key={value}>{labels[value]}</button>)}</div>
    <button type="button" className="task-panel-toggle" aria-expanded={!detailPanelCollapsed} aria-label={detailPanelCollapsed ? (es ? 'Desplegar panel' : 'Expand panel') : (es ? 'Plegar panel' : 'Collapse panel')} onClick={() => setDetailPanelCollapsed(value => !value)}>{detailPanelCollapsed ? '⌄' : '⌃'}</button>
  </div>
  {!detailPanelCollapsed && <div className="task-detail-group-body">{detailTab === 'instructions' ? instructionsView : events.length ? <ol className="task-detail-timeline">{events.map(item => <li className="panel" key={item.id}><strong>{item.event_type === 'completed' ? (es ? 'Realizada' : 'Completed') : (es ? 'No realizada' : 'Not done')}</strong><time>{new Intl.DateTimeFormat(es ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: zone }).format(new Date(item.performed_at))}</time>{item.note && <p>{item.note}</p>}</li>)}</ol> : <p className="muted">{labels.noHistory}</p>}</div>}
</section>
<section className={`panel task-detail-group-panel${updatesPanelCollapsed ? ' is-collapsed' : ''}`}>
  <div className="task-detail-group-heading">
    <div className="task-detail-group-tabs" role="tablist">{(['updates', 'files'] as const).map(value => <button type="button" role="tab" aria-selected={updatesTab === value} className={updatesTab === value ? 'selected' : ''} onClick={() => setUpdatesTab(value)} key={value}>{labels[value]}</button>)}</div>
    <button type="button" className="task-panel-toggle" aria-expanded={!updatesPanelCollapsed} aria-label={updatesPanelCollapsed ? (es ? 'Desplegar panel' : 'Expand panel') : (es ? 'Plegar panel' : 'Collapse panel')} onClick={() => setUpdatesPanelCollapsed(value => !value)}>{updatesPanelCollapsed ? '⌄' : '⌃'}</button>
  </div>
  {!updatesPanelCollapsed && <div className="task-detail-group-body">{updatesTab === 'updates' ? <><form className="task-activity-comment" onSubmit={saveUpdate}><label htmlFor="scoped-task-update">{es ? 'Añadir novedad' : 'Add update'}</label><textarea id="scoped-task-update" value={updateBody} onChange={event => setUpdateBody(event.target.value)} rows={2} maxLength={20000} /><button className="primary" disabled={busy || !updateBody.trim()}>{es ? 'Publicar' : 'Post update'}</button></form>{events.some(item => item.event_type === 'incident') ? <ol className="task-detail-timeline">{events.filter(item => item.event_type === 'incident').map(item => <li className="panel" key={item.id}><time>{new Date(item.performed_at).toLocaleString(es ? 'es-ES' : 'en-GB')}</time><p>{item.note}</p></li>)}</ol> : <p className="muted">{labels.noUpdates}</p>}</> : <Suspense fallback={<p className="muted">{es ? 'Cargando archivos…' : 'Loading files…'}</p>}><AttachmentSection scopedTaskId={task.id} scopedWorkspaceId={workspaceId} language={language} canUpload={canEdit || canAct} canDeleteOthers={canEdit} uploaderId={creatorUserId} title={labels.files} /></Suspense>}</div>}
</section>
          </div>}
          {section !== 'details' && <button type="button" className="task-detail-section-back" onClick={() => setSection('details')}>‹ {es ? 'Volver a la tarea' : 'Back to task'}</button>}
          {section === 'instructions' && <section className="task-detail-section task-detail-scroll"><h2>{labels.instructions}</h2>{instructionsView}</section>}
          {section === 'history' && <section className="task-detail-section task-detail-scroll"><h2>{labels.history}</h2>{events.length ? <ol className="task-detail-timeline">{events.map(item => <li className="panel" key={item.id}><strong>{item.event_type === 'completed' ? (es ? 'Realizada' : 'Completed') : (es ? 'No realizada' : 'Not done')}</strong><time>{new Date(item.performed_at).toLocaleString(es ? 'es-ES' : 'en-GB')}</time>{item.note && <p>{item.note}</p>}</li>)}</ol> : <p className="muted">{labels.noHistory}</p>}</section>}
          {section === 'updates' && <section className="task-detail-section task-detail-scroll"><h2>{labels.updates}</h2><form className="task-activity-comment" onSubmit={saveUpdate}><textarea aria-label={labels.updates} value={updateBody} onChange={event => setUpdateBody(event.target.value)} rows={3} maxLength={20000} /><button className="primary" disabled={busy || !updateBody.trim()}>{es ? 'Publicar' : 'Post update'}</button></form></section>}
          {section === 'files' && <section className="task-detail-section task-detail-scroll"><Suspense fallback={<p className="muted">{es ? 'Cargando archivos…' : 'Loading files…'}</p>}><AttachmentSection scopedTaskId={task.id} scopedWorkspaceId={workspaceId} language={language} canUpload={canEdit || canAct} canDeleteOthers={canEdit} uploaderId={creatorUserId} title={`${labels.files} · ${task.title}`} /></Suspense></section>}
        </div>
      </>}
    </div>
    {resultOpen && task && <div className="task-detail-modal-backdrop"><section className="task-detail-modal" role="dialog" aria-modal="true"><header><h2>{es ? 'Registrar resultado' : 'Record outcome'}</h2><button type="button" className="icon-control" onClick={() => setResultOpen(false)} aria-label={es ? 'Cerrar' : 'Close'}>×</button></header><form onSubmit={saveResult}><label>{es ? 'Resultado' : 'Outcome'}<select value={resultType} onChange={event => setResultType(event.target.value as 'completed' | 'not_done')}><option value="completed">{es ? 'Realizada' : 'Completed'}</option><option value="not_done">{es ? 'No realizada' : 'Not done'}</option></select></label><label>{es ? 'Nota (opcional)' : 'Note (optional)'}<textarea rows={3} value={resultNote} onChange={event => setResultNote(event.target.value)} maxLength={20000}/></label>{error && <p className="error" role="alert">{error}</p>}<footer><button type="button" className="secondary" onClick={() => setResultOpen(false)}>{es ? 'Cancelar' : 'Cancel'}</button><button type="submit" className="primary" disabled={busy}>{es ? 'Guardar resultado' : 'Save outcome'}</button></footer></form></section></div>}
    {editing && task && <TaskCreateModal
      subject={undefined}
      timezone={zone}
      language={language}
      initialDate={new Date(task.scheduled_start)}
      initialTask={task}
      onClose={() => setEditing(false)}
      onCreated={() => { setEditing(false); void load(); }}
    />}
  </>;
}
