import { useEffect, useState } from 'react';
import { api, ApiError, type Task, type TaskActivity, type TaskProcess, type Workspace } from './api';

type Language = 'es' | 'en';
type Draft = { id?: string; title: string; steps: { id?: string; title: string; completed: boolean }[] }[];
const copy = {
  es: { process: 'Proceso a seguir', progress: 'Progreso del proceso', edit: 'Editar proceso', addPhase: 'Añadir fase', addStep: 'Añadir paso', phase: 'Fase', step: 'Paso', moveUp: 'Subir', moveDown: 'Bajar', remove: 'Eliminar', save: 'Guardar proceso', cancel: 'Cancelar', activity: 'Actividad', description: 'Descripción', noDescription: 'Sin descripción.', addComment: '+ Comentario', collapse: 'Plegar', expand: 'Desplegar', comment: 'Añadir comentario', placeholder: 'Escribe un comentario…', send: 'Enviar', more: 'Cargar actividad anterior', retry: 'Reintentar', empty: 'Todavía no hay actividad.', confirmDelete: '¿Eliminar este elemento? Su acción quedará registrada en la actividad.', closed: 'El proceso queda en solo lectura cuando la tarea se cancela o recibe un resultado.', conflict: 'La tarea cambió. Se ha actualizado la vista; revisa el proceso antes de volver a guardar.', error: 'No se pudo completar la operación. Vuelve a intentarlo.', outcome: 'Resultado', completed: 'Realizado', notDone: 'No realizado', system: 'Sistema', values: 'Valores anteriores y nuevos' },
  en: { process: 'Process to follow', progress: 'Process progress', edit: 'Edit process', addPhase: 'Add phase', addStep: 'Add step', phase: 'Phase', step: 'Step', moveUp: 'Move up', moveDown: 'Move down', remove: 'Delete', save: 'Save process', cancel: 'Cancel', activity: 'Activity', description: 'Description', noDescription: 'No description.', addComment: '+ Comment', collapse: 'Collapse', expand: 'Expand', comment: 'Add comment', placeholder: 'Write a comment…', send: 'Send', more: 'Load earlier activity', retry: 'Retry', empty: 'There is no activity yet.', confirmDelete: 'Delete this item? The action will remain in the activity.', closed: 'The process is read-only after the task is cancelled or has an outcome.', conflict: 'The task changed. The view is current; review the process before saving again.', error: 'Could not complete the request. Try again.', outcome: 'Outcome', completed: 'Completed', notDone: 'Not done', system: 'System', values: 'Previous and new values' },
};
const actionLabels: Record<Language, Record<string, string>> = {
  es: { 'task.created': 'Tarea creada', 'task.updated': 'Tarea actualizada', 'task.cancelled': 'Tarea cancelada', 'task.process.updated': 'Proceso actualizado', 'task.process.step_completed': 'Paso completado', 'task.process.step_reopened': 'Paso reabierto', 'task.result_recorded': 'Resultado registrado', 'task.result_corrected': 'Resultado corregido', 'task.result_voided': 'Resultado anulado', 'comment.added': 'Comentario añadido', 'comment.corrected': 'Comentario corregido', 'incident.opened': 'Incidencia abierta', 'incident.assigned': 'Incidencia asignada', 'incident.unassigned': 'Incidencia sin asignar', 'incident.started': 'Incidencia iniciada', 'incident.resolved': 'Incidencia resuelta', 'incident.reopened': 'Incidencia reabierta' },
  en: { 'task.created': 'Task created', 'task.updated': 'Task updated', 'task.cancelled': 'Task cancelled', 'task.process.updated': 'Process updated', 'task.process.step_completed': 'Step completed', 'task.process.step_reopened': 'Step reopened', 'task.result_recorded': 'Outcome recorded', 'task.result_corrected': 'Outcome corrected', 'task.result_voided': 'Outcome voided', 'comment.added': 'Comment added', 'comment.corrected': 'Comment corrected', 'incident.opened': 'Incident opened', 'incident.assigned': 'Incident assigned', 'incident.unassigned': 'Incident unassigned', 'incident.started': 'Incident started', 'incident.resolved': 'Incident resolved', 'incident.reopened': 'Incident reopened' },
};
const move = <T,>(items: T[], index: number, delta: number) => { const next = [...items]; const target = index + delta; if (target < 0 || target >= next.length) return items; [next[index], next[target]] = [next[target], next[index]]; return next; };

export default function TaskProcessPanel({ task, workspace, language, canEdit, canAdvance, refreshKey, onRefresh, assignedNames }: { task: Task; workspace: Workspace; language: Language; canEdit: boolean; canAdvance: boolean; refreshKey: number; onRefresh: () => Promise<void>; assignedNames: string[] }) {
  const s = copy[language];
  const scoped = task.subject_id == null;
  const process: TaskProcess = task.process ?? { phases: [], completed_steps: 0, total_steps: 0 };
  const orderedSteps = process.phases.flatMap(phase => phase.steps);
  const canToggleStepInOrder = (stepId: string, completed: boolean) => {
    const index = orderedSteps.findIndex(step => step.id === stepId);
    if (index < 0) return false;
    const hasLaterCompleted = orderedSteps.slice(index + 1).some(step => step.completed);
    if (completed) return !hasLaterCompleted;
    return !hasLaterCompleted && orderedSteps.slice(0, index).every(step => step.completed);
  };
  const [items, setItems] = useState<TaskActivity[]>([]);
  const [cursor, setCursor] = useState<string | null>(null);
  const [loading, setLoading] = useState(true);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState('');
  const [comment, setComment] = useState('');
  const [commentOpen, setCommentOpen] = useState(false);
  const [processCollapsed, setProcessCollapsed] = useState(false);
  const [activityCollapsed, setActivityCollapsed] = useState(false);
  const [activityTab, setActivityTab] = useState<'description' | 'activity'>('description');
  const [busy, setBusy] = useState(false);
  const [busyStep, setBusyStep] = useState('');
  const [editing, setEditing] = useState(false);
  const [draft, setDraft] = useState<Draft>([]);

  const loadActivity = async (after?: string | null) => {
    if (after) setMoreBusy(true); else setLoading(true);
    setError('');
    try {
      const page = scoped
        ? await api.scopedTaskActivity(task.id, after, task.workspace_id ?? undefined)
        : await api.taskActivity(workspace.id, task.subject_id!, task.id, after);
      setItems(current => after ? [...current, ...page.items] : page.items);
      setCursor(page.next_cursor);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.code === 'network_error' ? (language === 'es' ? 'Sin conexión.' : 'No connection.') : s.error);
    } finally { setLoading(false); setMoreBusy(false); }
  };
  useEffect(() => { void loadActivity(); }, [task.id, task.revision, workspace.id, language, refreshKey]);

  const startEdit = () => { setDraft(process.phases.map(phase => ({ id: phase.id, title: phase.title, steps: phase.steps.map(step => ({ id: step.id, title: step.title, completed: step.completed })) }))); setEditing(true); };
  const saveProcess = async () => {
    setBusy(true); setError('');
    try {
      const phases = draft.map(phase => ({ ...phase, title: phase.title.trim(), steps: phase.steps.map(step => ({ ...step, title: step.title.trim() })) }));
      if (scoped) await api.updateScopedTaskProcess(task.id, { expected_revision: task.revision ?? 1, process: { phases } }, task.workspace_id ?? undefined);
      else await api.updateTaskProcess(workspace.id, task.subject_id!, task.id, { expected_revision: task.revision ?? 1, phases });
      setEditing(false); await onRefresh();
    } catch (cause) {
      if (cause instanceof ApiError && cause.code === 'revision_conflict') { await onRefresh(); setError(s.conflict); }
      else setError(s.error);
    } finally { setBusy(false); }
  };
  const toggleStep = async (stepId: string, completed: boolean) => {
    if (!canAdvance || busyStep) return;
    setBusyStep(stepId); setError('');
    try {
      if (scoped) await api.updateScopedTaskStep(task.id, stepId, { expected_revision: task.revision ?? 1, completed }, task.workspace_id ?? undefined);
      else await api.updateTaskStep(workspace.id, task.subject_id!, task.id, stepId, { expected_revision: task.revision ?? 1, completed });
      await onRefresh();
    }
    catch (cause) { if (cause instanceof ApiError && cause.code === 'revision_conflict') { await onRefresh(); setError(s.conflict); } else setError(s.error); }
    finally { setBusyStep(''); }
  };
  const saveComment = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (!comment.trim() || busy) return;
    setBusy(true); setError('');
    try {
      if (scoped) await api.addScopedTaskComment(task.id, comment.trim(), task.workspace_id ?? undefined);
      else await api.createCareNote(workspace.id, task.subject_id!, 'comment', comment.trim(), task.id);
      setComment(''); setCommentOpen(false); await loadActivity();
    }
    catch { setError(s.error); } finally { setBusy(false); }
  };
  const when = (value: string) => new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit', timeZone: workspace.timezone }).format(new Date(value));
  const taskDate = new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: workspace.timezone }).format(new Date(task.scheduled_start));
  const taskStatus = ({ pending: language === 'es' ? 'Pendiente' : 'Pending', completed: language === 'es' ? 'Realizada' : 'Completed', not_done: language === 'es' ? 'No realizada' : 'Not done', cancelled: language === 'es' ? 'Cancelada' : 'Cancelled' } as Record<string, string>)[task.status] ?? task.status;
  const actionLabel = (item: TaskActivity) => item.action === 'task.result_recorded' && item.event_type ? `${s.outcome}: ${item.event_type === 'completed' ? s.completed : s.notDone}` : actionLabels[language][item.action] ?? item.action.replaceAll('.', ' ');
  const displayValue = (value: unknown, key = ''): string => {
    if (value == null) return language === 'es' ? 'Sin valor' : 'No value';
    if (key === 'scheduled_start' || key === 'scheduled_end') return typeof value === 'string' ? when(value) : String(value);
    if (typeof value === 'boolean') return value ? (language === 'es' ? 'Sí' : 'Yes') : 'No';
    if (Array.isArray(value)) return value.map(item => displayValue(item)).join(', ');
    if (typeof value === 'object') {
      const labels: Record<string, [string, string]> = { title: ['Título', 'Title'], description: ['Descripción', 'Description'], scheduled_start: ['Fecha y hora', 'Date and time'], scheduled_end: ['Fin', 'End'], assigned_names: ['Responsables', 'Assignees'], assigned_display_name: ['Responsable', 'Assignee'], assigned_membership_ids: ['Ids de responsables', 'Assignee IDs'], cancellation_reason: ['Motivo', 'Reason'], body: ['Comentario', 'Comment'], reason: ['Motivo', 'Reason'], status: ['Estado', 'Status'], event_type: ['Resultado', 'Outcome'], phase: ['Fase', 'Phase'], phases: ['Fases', 'Phases'], steps: ['Pasos', 'Steps'], completed: ['Completado', 'Completed'], position: ['Orden', 'Order'] };
      const entries = Object.entries(value as Record<string, unknown>).filter(([name]) => name !== 'assigned_membership_ids' || !('assigned_names' in (value as Record<string, unknown>)));
      return entries.map(([name, item]) => `${labels[name]?.[language === 'es' ? 0 : 1] ?? name.replaceAll('_', ' ')}: ${displayValue(item, name)}`).join(' · ');
    }
    return String(value);
  };

  return <>
    {(process.phases.length > 0 || editing) && <section className={`panel task-process-panel${processCollapsed ? ' is-collapsed' : ''}`} aria-label={s.process}>
      <header className="task-process-panel-heading"><div className="task-panel-heading-actions">{canEdit && !editing && <button type="button" className="text-button" onClick={startEdit}>{s.edit}</button>}{!editing && <button type="button" className="task-panel-toggle" aria-expanded={!processCollapsed} aria-label={processCollapsed ? s.expand : s.collapse} onClick={() => setProcessCollapsed(value => !value)}>{processCollapsed ? '⌄' : '⌃'}</button>}</div></header>
      {!processCollapsed && <>
      {process.total_steps > 0 && <div className="task-process-progress"><span>{s.progress}</span><strong>{process.completed_steps} {language === 'es' ? 'de' : 'of'} {process.total_steps} {language === 'es' ? 'pasos' : 'steps'}</strong><progress max={process.total_steps} value={process.completed_steps} aria-label={`${process.completed_steps} ${language === 'es' ? 'de' : 'of'} ${process.total_steps}`} /></div>}
      {editing ? <>
        <div className="task-process-editor">
        {draft.map((phase, phaseIndex) => <fieldset className="task-process-phase" key={phase.id ?? `new-phase-${phaseIndex}`}><legend>{s.phase} {phaseIndex + 1}</legend><label>{s.phase}<input value={phase.title} onChange={event => setDraft(current => current.map((item, index) => index === phaseIndex ? { ...item, title: event.target.value } : item))} maxLength={200} /></label><div className="task-process-phase-actions"><button type="button" className="text-button" onClick={() => setDraft(current => move(current, phaseIndex, -1))} disabled={phaseIndex === 0}>{s.moveUp}</button><button type="button" className="text-button" onClick={() => setDraft(current => move(current, phaseIndex, 1))} disabled={phaseIndex === draft.length - 1}>{s.moveDown}</button><button type="button" className="text-button danger-text" onClick={() => { if (!phase.id || window.confirm(s.confirmDelete)) setDraft(current => current.filter((_, index) => index !== phaseIndex)); }}>{s.remove}</button></div><ol className="task-process-steps">{phase.steps.map((step, stepIndex) => <li key={step.id ?? `new-step-${stepIndex}`}><label><span className="sr-only">{s.step} {stepIndex + 1}</span><input value={step.title} onChange={event => setDraft(current => current.map((item, index) => index === phaseIndex ? { ...item, steps: item.steps.map((entry, stepI) => stepI === stepIndex ? { ...entry, title: event.target.value } : entry) } : item))} maxLength={300} /></label><button type="button" className="text-button" aria-label={s.moveUp} onClick={() => setDraft(current => current.map((item, index) => index === phaseIndex ? { ...item, steps: move(item.steps, stepIndex, -1) } : item))} disabled={stepIndex === 0}>{s.moveUp}</button><button type="button" className="text-button" aria-label={s.moveDown} onClick={() => setDraft(current => current.map((item, index) => index === phaseIndex ? { ...item, steps: move(item.steps, stepIndex, 1) } : item))} disabled={stepIndex === phase.steps.length - 1}>{s.moveDown}</button><button type="button" className="text-button danger-text" onClick={() => { if (!step.id || window.confirm(s.confirmDelete)) setDraft(current => current.map((item, index) => index === phaseIndex ? { ...item, steps: item.steps.filter((_, stepI) => stepI !== stepIndex) } : item)); }}>{s.remove}</button></li>)}</ol><button type="button" className="text-button" onClick={() => setDraft(current => current.map((item, index) => index === phaseIndex ? { ...item, steps: [...item.steps, { title: '', completed: false }] } : item))}>＋ {s.addStep}</button></fieldset>)}
        {error && <p className="error" role="alert">{error}</p>}
        </div>
        <footer className="task-process-edit-actions"><button type="button" className="secondary" disabled={busy} onClick={() => setDraft(current => [...current, { title: '', steps: [{ title: '', completed: false }] }])}>{s.addPhase}</button><button type="button" className="secondary" disabled={busy} onClick={() => setEditing(false)}>{s.cancel}</button><button type="button" className="primary" disabled={busy || !draft.length || draft.some(phase => !phase.title.trim() || !phase.steps.length || phase.steps.some(step => !step.title.trim()))} onClick={() => void saveProcess()}>{busy ? (language === 'es' ? 'Guardando…' : 'Saving…') : s.save}</button></footer>
      </> : <>
        <ol className="task-process-view">{process.phases.map((phase, phaseIndex) => <li className="task-process-view-phase" key={phase.id}><div className="task-process-view-phase-heading"><strong>{String(phaseIndex + 1).padStart(2, '0')}　{phase.title}</strong><span>{phase.steps.filter(step => step.completed).length}/{phase.steps.length}</span></div><ul>{phase.steps.map(step => <li key={step.id}><label><input type="checkbox" checked={step.completed} onChange={event => void toggleStep(step.id, event.target.checked)} disabled={!canAdvance || busyStep === step.id || !canToggleStepInOrder(step.id, step.completed)} /><span>{step.title}</span></label></li>)}</ul></li>)}</ol>
        {error && <p className="error" role="alert">{error} <button type="button" className="text-button" onClick={() => void onRefresh()}>{s.retry}</button></p>}
        {(task.status !== 'pending' || task.latest_event) && <p className="muted">{s.closed}</p>}
      </>}
    </>}
    </section>}
    <section className={`panel task-activity-panel${activityCollapsed ? ' is-collapsed' : ''}`} aria-label={s.activity}>
      <header className="task-process-panel-heading"><div className="task-activity-tabs" role="tablist">{(['description', 'activity'] as const).map(value => <button type="button" role="tab" aria-selected={activityTab === value} className={activityTab === value ? 'selected' : ''} onClick={() => { setActivityTab(value); if (value === 'description') setCommentOpen(false); }} key={value}>{s[value]}</button>)}</div><div className="task-panel-heading-actions">{activityTab === 'activity' && <button type="button" className="text-button" aria-expanded={commentOpen} onClick={() => setCommentOpen(open => !open)}>{s.addComment}</button>}<button type="button" className="task-panel-toggle" aria-expanded={!activityCollapsed} aria-label={activityCollapsed ? s.expand : s.collapse} onClick={() => setActivityCollapsed(value => !value)}>{activityCollapsed ? '⌄' : '⌃'}</button></div></header>
      {!activityCollapsed && <>
      {activityTab === 'description' ? <div className="task-activity-description">
        <p className="task-detail-kicker">{[task.subject_name, workspace.name, taskStatus].filter(Boolean).join(' · ')}</p>
        <p className="task-detail-date">{taskDate}</p>
        <p className="task-detail-meta"><span>{language === 'es' ? 'Asignada a' : 'Assigned to'}: {assignedNames.length ? assignedNames.join(', ') : language === 'es' ? 'Sin asignar' : 'Unassigned'}</span></p>
        <p className="preserve-lines">{task.description?.trim() || s.noDescription}</p>
      </div> : <>
      {loading && !items.length ? <p className="muted" role="status">{language === 'es' ? 'Cargando…' : 'Loading…'}</p> : items.length ? <ol className="task-activity-list" tabIndex={0}>{items.map(item => <li key={item.id}><details className={`task-activity-item ${item.kind}`}><summary className="task-activity-meta"><strong>{actionLabel(item)} · {item.actor_display_name ?? s.system}</strong><time>{when(item.created_at)}</time></summary><div className="task-activity-entry-body">{item.detail && item.detail !== actionLabel(item) && <p>{item.detail}</p>}{(item.before !== undefined || item.after !== undefined) && <details><summary>{s.values}</summary><dl><dt>{language === 'es' ? 'Antes' : 'Before'}</dt><dd>{displayValue(item.before)}</dd><dt>{language === 'es' ? 'Después' : 'After'}</dt><dd>{displayValue(item.after)}</dd></dl></details>}</div></details></li>)}</ol> : !error && <p className="muted">{s.empty}</p>}
      {error && <p className="error" role="alert">{error} <button type="button" className="text-button" onClick={() => void loadActivity()}>{s.retry}</button></p>}
      {cursor && <button type="button" className="text-button" disabled={moreBusy} onClick={() => void loadActivity(cursor)}>{moreBusy ? (language === 'es' ? 'Cargando…' : 'Loading…') : s.more}</button>}
      {commentOpen && <form id="task-activity-comment-form" className="task-activity-comment" onSubmit={saveComment}><label htmlFor="task-activity-comment">{s.comment}</label><textarea id="task-activity-comment" autoFocus value={comment} onChange={event => setComment(event.target.value)} maxLength={20000} rows={2} placeholder={s.placeholder} /><button className="primary" disabled={busy || !comment.trim()}>{busy ? (language === 'es' ? 'Enviando…' : 'Sending…') : s.send}</button></form>}
      </>}
      </>}
    </section>
  </>;
}
