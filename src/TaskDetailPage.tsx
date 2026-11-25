import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, type CareNote, type InstructionVersion, type Participant, type Subject, type Task, type TaskEvent, type Workspace } from './api';
import { toWorkspaceInstant, zonedParts } from './TaskCreateModal';
import TaskCreateModal from './TaskCreateModal';
import TaskProcessPanel from './TaskProcessPanel';
import './task-detail.css';

const AttachmentSection = lazy(() => import('./AttachmentSection'));
type Language = 'es' | 'en';
const strings = {
  es: { back: 'Volver', task: 'Tarea', loading: 'Cargando tarea…', retry: 'Reintentar', details: 'Detalles', instructions: 'Instrucciones', history: 'Historial', updates: 'Novedades', files: 'Archivos', result: 'Registrar resultado', report: 'Añadir novedad', noInstructions: 'La tarea se creó sin instrucciones publicadas.', instructionsIntro: 'Versión vigente al crear esta tarea.', noHistory: 'Todavía no hay resultados.', noUpdates: 'No hay novedades vinculadas a esta tarea.', noDescription: 'Sin descripción.', pending: 'Pendiente', completed: 'Realizado', not_done: 'No realizado', cancelled: 'Cancelada', overdue: 'Vencida', creator: 'Creada por', assigned: 'Asignada a', unassigned: 'Sin asignar', resultTitle: 'Registrar resultado', incidentTitle: 'Añadir novedad', outcome: 'Resultado', note: 'Nota (opcional)', noteDescription: 'Descripción', noteType: 'Tipo de novedad', observation: 'Observación', comment: 'Comentario', incident: 'Incidencia', cancel: 'Cancelar', save: 'Guardar', close: 'Cerrar', error: 'No se pudo completar la operación. Vuelve a intentarlo.', loadingSection: 'Cargando…' },
  en: { back: 'Back', task: 'Task', loading: 'Loading task…', retry: 'Retry', details: 'Details', instructions: 'Instructions', history: 'History', updates: 'Updates', files: 'Files', result: 'Record outcome', report: 'Add update', noInstructions: 'This task was created without published instructions.', instructionsIntro: 'Version in effect when this task was created.', noHistory: 'There are no outcomes yet.', noUpdates: 'No updates are linked to this task.', noDescription: 'No description.', pending: 'Pending', completed: 'Completed', not_done: 'Not done', cancelled: 'Cancelled', overdue: 'Overdue', creator: 'Created by', assigned: 'Assigned to', unassigned: 'Unassigned', resultTitle: 'Record outcome', incidentTitle: 'Add update', outcome: 'Outcome', note: 'Note (optional)', noteDescription: 'Description', noteType: 'Update type', observation: 'Observation', comment: 'Comment', incident: 'Incident', cancel: 'Cancel', save: 'Save', close: 'Close', error: 'Could not complete the request. Try again.', loadingSection: 'Loading…' },
};

export default function TaskDetailPage({ workspaceId, subjectId, taskId, language }: { workspaceId: string; subjectId: string; taskId: string; language: Language }) {
  const s = strings[language];
  const location = useLocation();
  const navigate = useNavigate();
  const [task, setTask] = useState<Task | null>(null);
  const [activityRefresh, setActivityRefresh] = useState(0);
  const [subject, setSubject] = useState<Subject | null>(null);
  const [workspace, setWorkspace] = useState<Workspace | null>(null);
  const [participants, setParticipants] = useState<Participant[]>([]);
  const [version, setVersion] = useState<InstructionVersion | null>(null);
  const [events, setEvents] = useState<TaskEvent[]>([]);
  const [eventsCursor, setEventsCursor] = useState<string | null>(null);
  const [notes, setNotes] = useState<CareNote[]>([]);
  const [notesCursor, setNotesCursor] = useState<string | null>(null);
  const [replies, setReplies] = useState<Record<string, CareNote[]>>({});
  const [repliesExpanded, setRepliesExpanded] = useState<Set<string>>(() => new Set());
  const [repliesLoading, setRepliesLoading] = useState<Record<string, boolean>>({});
  const [repliesError, setRepliesError] = useState<Record<string, string>>({});
  const [moreBusy, setMoreBusy] = useState(false);
  const [section, setSection] = useState<'details' | 'instructions' | 'history' | 'updates' | 'files'>('details');
  const [detailTab, setDetailTab] = useState<'instructions' | 'history'>('instructions');
  const [updatesTab, setUpdatesTab] = useState<'updates' | 'files'>('updates');
  const [detailPanelCollapsed, setDetailPanelCollapsed] = useState(false);
  const [updatesPanelCollapsed, setUpdatesPanelCollapsed] = useState(false);
  const [modal, setModal] = useState<'result' | 'incident' | 'reschedule' | 'cancel' | 'void' | null>(null);
  const [noteBody, setNoteBody] = useState('');
  const [noteKind, setNoteKind] = useState<CareNote['kind']>('observation');
  const [resultType, setResultType] = useState<'completed' | 'not_done'>('completed');
  const [resultNote, setResultNote] = useState('');
  const [correctionTarget, setCorrectionTarget] = useState<TaskEvent | null>(null);
  const [voidTarget, setVoidTarget] = useState<TaskEvent | null>(null);
  const [voidReason, setVoidReason] = useState('');
  const voidRequestId = useRef('');
  const [cancelReason, setCancelReason] = useState('');
  const [editing, setEditing] = useState(false);
  const [rescheduleDate, setRescheduleDate] = useState('');
  const [rescheduleTime, setRescheduleTime] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  const load = async () => {
    setError('');
    try {
      const [taskResult, subjectResult, spaces] = await Promise.all([
        api.task(workspaceId, subjectId, taskId), api.subject(workspaceId, subjectId), api.workspaces(),
      ]);
      const current = taskResult.task;
      setTask(current);
      setActivityRefresh(value => value + 1);
      setSubject(subjectResult.subject);
      setWorkspace(spaces.workspaces.find(item => item.id === workspaceId) ?? null);
      const [eventResult, noteResult, versions, participantResult] = await Promise.all([
        api.taskEvents(workspaceId, subjectId, taskId),
        api.careNotes(workspaceId, subjectId, { taskId }),
        current.instruction_version_id ? api.instructionVersions(workspaceId, subjectId) : Promise.resolve({ versions: [] }),
        api.subjectParticipants(workspaceId, subjectId),
      ]);
      setEvents(eventResult.events); setEventsCursor(eventResult.next_cursor);
      setNotes(noteResult.notes); setNotesCursor(noteResult.next_cursor);
      setParticipants(participantResult.participants);
      setVersion(versions.versions.find(item => item.id === current.instruction_version_id) ?? null);
    } catch (cause) {
      setError(cause instanceof ApiError && cause.code === 'network_error' ? 'network_error' : s.error);
    }
  };
  const loadMore = async (kind: 'events' | 'updates') => {
    const cursor = kind === 'events' ? eventsCursor : notesCursor;
    if (!cursor || moreBusy) return;
    setMoreBusy(true); setError('');
    try {
      if (kind === 'events') { const page = await api.taskEvents(workspaceId, subjectId, taskId, cursor); setEvents(current => [...current, ...page.events]); setEventsCursor(page.next_cursor); }
      else { const page = await api.careNotes(workspaceId, subjectId, { taskId, after: cursor }); setNotes(current => [...current, ...page.notes]); setNotesCursor(page.next_cursor); }
    } catch { setError(s.error); } finally { setMoreBusy(false); }
  };
  useEffect(() => { void load(); }, [workspaceId, subjectId, taskId, language]);
  const loadReplies = async (note: CareNote) => {
    setRepliesLoading(current => ({ ...current, [note.id]: true })); setRepliesError(current => ({ ...current, [note.id]: '' }));
    try { const page = await api.careNotes(workspaceId, subjectId, { replyToNoteId: note.id }); setReplies(current => ({ ...current, [note.id]: page.notes })); }
    catch { setRepliesError(current => ({ ...current, [note.id]: s.error })); }
    finally { setRepliesLoading(current => ({ ...current, [note.id]: false })); }
  };
  const toggleReplies = (note: CareNote) => {
    if (repliesExpanded.has(note.id)) { setRepliesExpanded(current => { const next = new Set(current); next.delete(note.id); return next; }); return; }
    setRepliesExpanded(current => new Set(current).add(note.id));
    if (!Object.prototype.hasOwnProperty.call(replies, note.id)) void loadReplies(note);
  };
  useEffect(() => {
    if (!modal) return;
    const previous = document.activeElement as HTMLElement | null;
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape' && !busy) { setModal(null); setCorrectionTarget(null); setVoidTarget(null); } };
    document.addEventListener('keydown', onKey);
    document.body.classList.add('receiver-modal-open');
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('receiver-modal-open'); previous?.focus(); };
  }, [modal, busy]);

  const canRecord = Boolean(task && workspace && task.status === 'pending' && (workspace.role === 'admin' || task.assigned_membership_ids?.includes(workspace.membership_id) || task.assigned_membership_id === workspace.membership_id));
  const canManage = Boolean(task && workspace && task.status === 'pending' && !task.latest_event && (workspace.role === 'admin' || task.created_by_membership_id === workspace.membership_id));
  const canManageResults = Boolean(task && workspace && task.status !== 'cancelled' && (workspace.role === 'admin' || task.assigned_membership_ids?.includes(workspace.membership_id) || task.assigned_membership_id === workspace.membership_id));
  const assignedIds = task?.assigned_membership_ids?.length
    ? task.assigned_membership_ids
    : task?.assigned_membership_id ? [task.assigned_membership_id] : [];
  const assignedMembers = assignedIds.map(id => id === workspace?.membership_id
    ? (language === 'es' ? 'Tú' : 'You')
    : participants.find(person => person.membership_id === id)?.display_name ?? `#${id}`);
  const saveTaskNote = async (event: React.FormEvent) => {
    event.preventDefault(); if (!noteBody.trim() || busy) return;
    setBusy(true); setError('');
    try { await api.createCareNote(workspaceId, subjectId, noteKind, noteBody.trim(), taskId); setNoteBody(''); setNoteKind('observation'); setModal(null); await load(); setSection('details'); }
    catch { setError(s.error); } finally { setBusy(false); }
  };
  const saveResult = async (event: React.FormEvent) => {
    event.preventDefault(); if (!task || busy || (correctionTarget && !resultNote.trim())) return;
    setBusy(true); setError('');
    try {
      await api.recordTaskEvent(workspaceId, subjectId, taskId, {
        event_type: resultType, note: resultNote.trim(), performed_at: new Date().toISOString(),
        instruction_version_id: task.instruction_version_id ?? null,
        supersedes_event_id: correctionTarget ? task.head_event_id ?? null : task.latest_event ? null : task.head_event_id ?? null,
        corrects_event_id: correctionTarget?.id ?? null, client_request_id: crypto.randomUUID(), expected_task_revision: task.revision ?? 1,
      });
      setResultNote(''); setCorrectionTarget(null); setModal(null); await load(); setSection('details');
    } catch { setError(s.error); } finally { setBusy(false); }
  };
  const openCorrection = (item: TaskEvent) => { setResultType(item.event_type as 'completed' | 'not_done'); setResultNote(''); setVoidTarget(null); setCorrectionTarget(item); setModal('result'); };
  const openVoid = (item: TaskEvent) => { setVoidTarget(item); setCorrectionTarget(null); setVoidReason(''); voidRequestId.current = crypto.randomUUID(); setModal('void'); };
  const saveVoid = async (event: React.FormEvent) => {
    event.preventDefault(); if (!task || !voidTarget || !voidReason.trim() || busy) return;
    setBusy(true); setError('');
    try {
      await api.voidTaskEvent(workspaceId, subjectId, taskId, voidTarget.id, { reason: voidReason.trim(), client_request_id: voidRequestId.current, expected_task_revision: task.revision ?? 1 });
      setVoidReason(''); setVoidTarget(null); setModal(null); await load(); setSection('details');
    } catch { setError(s.error); } finally { setBusy(false); }
  };
  const openReschedule = () => {
    if (!task || !workspace) return;
    const local = zonedParts(Date.parse(task.scheduled_start), workspace.timezone);
    setRescheduleDate(`${local.year}-${String(local.month).padStart(2, '0')}-${String(local.day).padStart(2, '0')}`);
    setRescheduleTime(`${String(local.hour).padStart(2, '0')}:${String(local.minute).padStart(2, '0')}`);
    setModal('reschedule');
  };
  const saveReschedule = async (event: React.FormEvent) => {
    event.preventDefault(); if (!task || !workspace || busy) return;
    setBusy(true); setError('');
    try {
      const start = toWorkspaceInstant(rescheduleDate, rescheduleTime, workspace.timezone);
      const duration = task.scheduled_end ? Date.parse(task.scheduled_end) - Date.parse(task.scheduled_start) : 0;
      await api.updateTask(workspaceId, subjectId, taskId, {
        title: task.title, description: task.description ?? '', scheduled_start: start.toISOString(),
        scheduled_end: duration > 0 ? new Date(start.getTime() + duration).toISOString() : null,
        assigned_membership_ids: task.assigned_membership_ids ?? (task.assigned_membership_id ? [task.assigned_membership_id] : []),
        expected_revision: task.revision ?? 1,
      });
      setModal(null); await load();
    } catch { setError(s.error); } finally { setBusy(false); }
  };
  const saveCancellation = async (event: React.FormEvent) => {
    event.preventDefault(); if (!task || busy || !cancelReason.trim()) return;
    setBusy(true); setError('');
    try { await api.cancelTask(workspaceId, subjectId, taskId, task.revision ?? 1, cancelReason.trim()); setCancelReason(''); setModal(null); await load(); }
    catch { setError(s.error); } finally { setBusy(false); }
  };
  const correctionsByEvent = new Map<string, TaskEvent[]>();
  for (const event of events) if (event.corrects_event_id) correctionsByEvent.set(event.corrects_event_id, [...(correctionsByEvent.get(event.corrects_event_id) ?? []), event]);
  const eventIds = new Set(events.map(event => event.id));
  const rootEvents = events.filter(event => !event.corrects_event_id || !eventIds.has(event.corrects_event_id));
  const renderEvent = (item: TaskEvent, nested = false): ReactNode => {
    const eventLabel = s[item.event_type as keyof typeof s] ?? item.event_type;
    const recordedAt = new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'full', timeStyle: 'short', timeZone: workspace?.timezone }).format(new Date(item.performed_at));
    return <article className={`panel task-result-record${nested ? ' task-result-correction' : ''}${item.void ? ' task-result-voided' : ''}`} key={item.id}>
      <strong>{item.void ? `${language === 'es' ? 'Anulado · ' : 'Voided · '}${eventLabel}` : eventLabel}</strong>
      <time>{recordedAt}</time>
      {nested && <small>{language === 'es' ? 'Corrección de este resultado' : 'Correction of this result'}</small>}
      {item.note && <p className="preserve-lines">{item.note}</p>}
      {item.void && <div className="task-result-void-details"><strong>{language === 'es' ? 'Motivo de anulación' : 'Reason for voiding'}</strong><p className="preserve-lines">{item.void.reason}</p><small>{new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: workspace?.timezone }).format(new Date(item.void.created_at))}</small></div>}
      {canManageResults && !item.void && <div className="task-result-actions"><button type="button" className="task-result-action correct" aria-label={language === 'es' ? 'Corregir este resultado' : 'Correct this result'} title={language === 'es' ? 'Corregir este resultado' : 'Correct this result'} onClick={() => openCorrection(item)}><CheckIcon /></button><button type="button" className="task-result-action void" aria-label={language === 'es' ? 'Anular este resultado' : 'Void this result'} title={language === 'es' ? 'Anular este resultado' : 'Void this result'} onClick={() => openVoid(item)}><TrashIcon /></button></div>}
      {(correctionsByEvent.get(item.id) ?? []).map(child => renderEvent(child, true))}
    </article>;
  };

  return <>
    <div className="task-detail-view">
      {error && <div className="task-detail-error" role="alert"><span>{error === 'network_error' ? (language === 'es' ? 'No se pudo conectar. Comprueba la conexión y vuelve a intentarlo.' : 'Could not connect. Check the connection and try again.') : s.error}</span><button className="secondary" onClick={() => void load()}>{s.retry}</button></div>}
      {!task || !subject || !workspace ? <div className="loading" role="status">{error ? null : s.loading}</div> : <>
        <section className="panel task-detail-summary">
          <div className="task-detail-heading"><h1>{task.title}</h1>
          {(canRecord || canManage) && <div className="task-detail-actions" aria-label={language === 'es' ? 'Acciones de la tarea' : 'Task actions'}>{canManage && <><button type="button" className="task-action-icon" onClick={() => setEditing(true)} aria-label={language === 'es' ? 'Editar tarea' : 'Edit task'} title={language === 'es' ? 'Editar tarea' : 'Edit task'}><PencilIcon /></button><button type="button" className="task-action-icon" onClick={openReschedule} aria-label={language === 'es' ? 'Reprogramar' : 'Reschedule'} title={language === 'es' ? 'Reprogramar' : 'Reschedule'}><CalendarClockIcon /></button><button type="button" className="task-action-icon danger" onClick={() => setModal('cancel')} aria-label={language === 'es' ? 'Cancelar tarea' : 'Cancel task'} title={language === 'es' ? 'Cancelar tarea' : 'Cancel task'}><TrashIcon /></button></>}{canRecord && <button type="button" className="task-action-icon result" onClick={() => { setCorrectionTarget(null); setModal('result'); }} aria-label={s.result} title={s.result}><CheckIcon /></button>}</div>}
          </div>
        </section>
        <nav className="task-detail-section-nav" aria-label={language === 'es' ? 'Secciones de la tarea' : 'Task sections'}>
          {([['instructions', s.instructions], ['history', s.history], ['updates', s.updates], ['files', s.files]] as const).map(([value, label]) => <button type="button" key={value} className={section === value ? 'selected' : ''} aria-current={section === value ? 'page' : undefined} onClick={() => setSection(value)}>{label}</button>)}
        </nav>
        <div className={`task-detail-content${section === 'details' ? ' is-detail' : ' is-section'}`}>
          {section === 'details' && <div className={`task-detail-workspace task-detail-four-panel${task.process?.phases.length ? ' has-process' : ''}`}><TaskProcessPanel task={task} workspace={workspace} language={language} canEdit={canManage} canAdvance={canRecord} refreshKey={activityRefresh} onRefresh={load} assignedNames={assignedMembers} />
<section className={`panel task-detail-group-panel${detailPanelCollapsed ? ' is-collapsed' : ''}`}>
  <div className="task-detail-group-heading">
    <div className="task-detail-group-tabs" role="tablist">{(['instructions', 'history'] as const).map(value => <button type="button" role="tab" aria-selected={detailTab === value} className={detailTab === value ? 'selected' : ''} onClick={() => setDetailTab(value)} key={value}>{s[value]}</button>)}</div>
    <button type="button" className="task-panel-toggle" aria-expanded={!detailPanelCollapsed} aria-label={detailPanelCollapsed ? (language === 'es' ? 'Desplegar panel' : 'Expand panel') : (language === 'es' ? 'Plegar panel' : 'Collapse panel')} onClick={() => setDetailPanelCollapsed(value => !value)}>{detailPanelCollapsed ? '⌄' : '⌃'}</button>
  </div>
  {!detailPanelCollapsed && <div className="task-detail-group-body">{detailTab === 'instructions' ? version ? <article className="task-detail-inline-content"><small>{language === 'es' ? `Versión ${version.version_number}` : `Version ${version.version_number}`}</small><p className="preserve-lines">{version.content}</p></article> : <p className="muted">{s.noInstructions}</p> : rootEvents.length ? <div className="task-detail-timeline">{rootEvents.map(item => renderEvent(item))}</div> : <p className="muted">{s.noHistory}</p>}</div>}
</section>
<section className={`panel task-detail-group-panel${updatesPanelCollapsed ? ' is-collapsed' : ''}`}>
  <div className="task-detail-group-heading">
    <div className="task-detail-group-tabs" role="tablist">{(['updates', 'files'] as const).map(value => <button type="button" role="tab" aria-selected={updatesTab === value} className={updatesTab === value ? 'selected' : ''} onClick={() => setUpdatesTab(value)} key={value}>{s[value]}</button>)}</div>
    <button type="button" className="task-panel-toggle" aria-expanded={!updatesPanelCollapsed} aria-label={updatesPanelCollapsed ? (language === 'es' ? 'Desplegar panel' : 'Expand panel') : (language === 'es' ? 'Plegar panel' : 'Collapse panel')} onClick={() => setUpdatesPanelCollapsed(value => !value)}>{updatesPanelCollapsed ? '⌄' : '⌃'}</button>
  </div>
  {!updatesPanelCollapsed && <div className="task-detail-group-body">{updatesTab === 'updates' ? notes.filter(note => !note.thread_parent_note_id).length ? <div className="task-detail-timeline">{notes.filter(note => !note.thread_parent_note_id).map(item => <article className="panel" key={item.id}><div className="task-note-heading"><strong>{item.kind === 'incident' ? s.incident : item.kind === 'observation' ? s.observation : s.comment}</strong><small>{item.author_display_name} · {new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: workspace.timezone }).format(new Date(item.created_at))}</small></div><p className="preserve-lines">{item.body}</p></article>)}</div> : <p className="muted">{s.noUpdates}</p> : <Suspense fallback={<p className="muted">{s.loadingSection}</p>}><AttachmentSection workspaceId={workspaceId} subjectId={subjectId} taskId={taskId} membershipId={workspace.membership_id} language={language} canUpload={workspace.role === 'admin' || canRecord} canDeleteOthers={workspace.role === 'admin'} title={`${s.files} · ${task.title}`} /></Suspense>}</div>}
</section>
          </div>}
          {section !== 'details' && <button type="button" className="task-detail-section-back" onClick={() => setSection('details')}>‹ {language === 'es' ? 'Volver a la tarea' : 'Back to task'}</button>}
          {section === 'instructions' && <section className="task-detail-section task-detail-scroll"><h2>{s.instructions}</h2><p className="muted">{s.instructionsIntro}</p>{version ? <article className="panel"><small>{language === 'es' ? `Versión ${version.version_number}` : `Version ${version.version_number}`}</small><p className="preserve-lines">{version.content}</p></article> : <p className="muted">{s.noInstructions}</p>}</section>}
          {section === 'history' && <section className="task-detail-section task-detail-scroll"><div className="task-detail-section-heading"><h2>{s.history}</h2><span className="muted">{rootEvents.length} {language === 'es' ? 'resultados' : 'outcomes'}</span></div>{rootEvents.length ? <div className="task-detail-timeline">{rootEvents.map(item => renderEvent(item))}</div> : <p className="muted">{s.noHistory}</p>}{eventsCursor && <button className="secondary load-more" disabled={moreBusy} onClick={() => void loadMore('events')}>{moreBusy ? s.loadingSection : language === 'es' ? 'Cargar resultados anteriores' : 'Load earlier outcomes'}</button>}</section>}
          {section === 'updates' && <section className="task-detail-section task-detail-scroll"><div className="task-detail-section-heading"><h2>{s.updates}</h2><button className="secondary" onClick={() => setModal('incident')}>＋ {s.report}</button></div>{notes.filter(note => !note.thread_parent_note_id).length ? <div className="task-detail-timeline">{notes.filter(note => !note.thread_parent_note_id).map(item => <article className={`panel ${item.kind === 'incident' ? 'warning-panel' : ''}`} key={item.id}>
            <div className="task-note-heading"><strong>{item.kind === 'incident' ? (language === 'es' ? 'Incidencia' : 'Incident') : item.kind === 'observation' ? (language === 'es' ? 'Observación' : 'Observation') : (language === 'es' ? 'Comentario' : 'Comment')}</strong><small>{item.author_display_name} · {new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: workspace.timezone }).format(new Date(item.created_at))}</small></div>
            <p className="preserve-lines">{item.body}</p>
            {(item.reply_count ?? 0) > 0 && <button type="button" className="text-button task-replies-toggle" aria-expanded={repliesExpanded.has(item.id)} onClick={() => toggleReplies(item)}>{repliesExpanded.has(item.id) ? (language === 'es' ? 'Ocultar respuestas' : 'Hide replies') : language === 'es' ? `Ver ${item.reply_count} respuestas` : `View ${item.reply_count} replies`}</button>}
            {repliesExpanded.has(item.id) && <div className="task-replies">{repliesLoading[item.id] ? <p className="muted" role="status">{s.loadingSection}</p> : repliesError[item.id] ? <p className="error" role="alert">{repliesError[item.id]} <button type="button" className="text-button" onClick={() => void loadReplies(item)}>{s.retry}</button></p> : (replies[item.id] ?? []).map(reply => <article key={reply.id}><strong>{reply.author_display_name}</strong><small>{new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short', timeZone: workspace.timezone }).format(new Date(reply.created_at))}</small><p className="preserve-lines">{reply.body}</p></article>)}</div>}
          </article>)}</div> : <p className="muted">{s.noUpdates}</p>}{notesCursor && <button className="secondary load-more" disabled={moreBusy} onClick={() => void loadMore('updates')}>{moreBusy ? s.loadingSection : language === 'es' ? 'Cargar novedades anteriores' : 'Load earlier updates'}</button>}</section>}
          {section === 'files' && <section className="task-detail-section task-detail-scroll"><h2>{s.files}</h2><Suspense fallback={<p className="muted">{s.loadingSection}</p>}><AttachmentSection workspaceId={workspaceId} subjectId={subjectId} taskId={taskId} membershipId={workspace.membership_id} language={language} canUpload={workspace.role === 'admin' || canRecord} canDeleteOthers={workspace.role === 'admin'} title={`${s.files} · ${task.title}`} /></Suspense></section>}
        </div>
      </>}
    </div>
    {editing && task && subject && workspace && <TaskCreateModal subject={subject} workspace={workspace} language={language} initialDate={new Date(task.scheduled_start)} initialTask={task} onClose={() => setEditing(false)} onCreated={() => { setEditing(false); void load(); }} />}
    {modal && <div className="task-detail-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) { setModal(null); setCorrectionTarget(null); setVoidTarget(null); } }}>
      <section className="task-detail-modal" role="dialog" aria-modal="true" aria-labelledby="task-detail-modal-title">
        <header><h2 id="task-detail-modal-title">{modal === 'result' ? (correctionTarget ? (language === 'es' ? 'Corregir resultado' : 'Correct outcome') : s.resultTitle) : modal === 'incident' ? s.incidentTitle : modal === 'reschedule' ? (language === 'es' ? 'Reprogramar tarea' : 'Reschedule task') : modal === 'void' ? (language === 'es' ? 'Anular resultado' : 'Void outcome') : (language === 'es' ? 'Cancelar tarea' : 'Cancel task')}</h2><button className="icon-control" type="button" aria-label={s.close} onClick={() => { setModal(null); setCorrectionTarget(null); setVoidTarget(null); }} disabled={busy}>×</button></header>
        <form onSubmit={modal === 'result' ? saveResult : modal === 'incident' ? saveTaskNote : modal === 'reschedule' ? saveReschedule : modal === 'void' ? saveVoid : saveCancellation}>
          {modal === 'result' ? <>
            {correctionTarget && <p className="task-correction-target">{language === 'es' ? 'Vas a corregir este resultado:' : 'You are correcting this outcome:'} <strong>{s[correctionTarget.event_type as keyof typeof s] ?? correctionTarget.event_type}</strong></p>}
            <label>{s.outcome}<select value={resultType} onChange={event => setResultType(event.target.value as typeof resultType)}><option value="completed">{s.completed}</option><option value="not_done">{s.not_done}</option></select></label>
            <label>{correctionTarget ? (language === 'es' ? 'Motivo de la corrección' : 'Reason for correction') : s.note}<textarea rows={4} required={Boolean(correctionTarget)} maxLength={10000} value={resultNote} onChange={event => setResultNote(event.target.value)} /></label>
          </> : modal === 'incident' ? <><label>{s.noteType}<select value={noteKind} onChange={event => setNoteKind(event.target.value as CareNote['kind'])}><option value="observation">{s.observation}</option><option value="incident">{s.incident}</option><option value="comment">{s.comment}</option></select></label><label>{s.noteDescription}<textarea rows={5} required maxLength={20000} value={noteBody} onChange={event => setNoteBody(event.target.value)} autoFocus /></label></>
            : modal === 'reschedule' ? <div className="task-detail-reschedule-fields"><label>{language === 'es' ? 'Nueva fecha' : 'New date'}<input type="date" required value={rescheduleDate} onChange={event => setRescheduleDate(event.target.value)} /></label><label>{language === 'es' ? 'Nueva hora' : 'New time'}<input type="time" required value={rescheduleTime} onChange={event => setRescheduleTime(event.target.value)} /></label></div>
              : modal === 'void' ? <label>{language === 'es' ? 'Motivo de anulación' : 'Reason for voiding'}<textarea rows={4} required maxLength={5000} value={voidReason} onChange={event => setVoidReason(event.target.value)} /></label>
                : <label>{language === 'es' ? 'Motivo de cancelación' : 'Reason for cancellation'}<textarea rows={4} required maxLength={2000} value={cancelReason} onChange={event => setCancelReason(event.target.value)} /></label>}
          {error && <p className="error" role="alert">{s.error}</p>}
          <footer><button type="button" className="secondary" disabled={busy} onClick={() => { setModal(null); setCorrectionTarget(null); setVoidTarget(null); }}>{s.cancel}</button><button className={modal === 'cancel' || modal === 'void' ? 'danger-button' : 'primary'} disabled={busy || (modal === 'incident' && !noteBody.trim()) || (modal === 'cancel' && !cancelReason.trim()) || (modal === 'void' && !voidReason.trim()) || (modal === 'result' && correctionTarget !== null && !resultNote.trim())}>{busy ? s.loadingSection : s.save}</button></footer>
        </form>
      </section>
    </div>}
  </>;
}

function PencilIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Zm10.9-10.9 3.5 3.5" /></svg>; }
function CalendarClockIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M8 2v4m8-4v4M3 10h18M5 4h14a2 2 0 0 1 2 2v14H3V6a2 2 0 0 1 2-2Z" /><circle cx="15.5" cy="16" r="3.25" /><path d="M15.5 14.5V16l1.2.8" /></svg>; }
function TrashIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 7h16m-10 0V4h4v3m4 0-.8 14H6.8L6 7m4 4v6m4-6v6" /></svg>; }
function CheckIcon() { return <svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="9" /><path d="m8 12 2.7 2.7L16.5 9" /></svg>; }
