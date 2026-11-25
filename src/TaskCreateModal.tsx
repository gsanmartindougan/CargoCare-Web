import { useEffect, useRef, useState } from 'react';
import { api, ApiError, type Subject, type Task, type Workspace } from './api';
import './receiver-management.css';
import './task-creation.css';

type Language = 'es' | 'en';
type Frequency = 'none' | 'daily' | 'weekly';
type ProcessDraft = { id?: string; title: string; steps: { id?: string; title: string; completed?: boolean }[] }[];
const isoDays = [1, 2, 3, 4, 5, 6, 7];
const pad = (value: number) => String(value).padStart(2, '0');
const dateKey = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
const plusDays = (key: string, count: number) => {
  const [year, month, day] = key.split('-').map(Number);
  const date = new Date(year, month - 1, day + count);
  return dateKey(date);
};
const weekdayOf = (key: string) => {
  const [year, month, day] = key.split('-').map(Number);
  return (new Date(year, month - 1, day).getDay() + 6) % 7 + 1;
};

export function zonedParts(instant: number, zone: string) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: zone, calendar: 'iso8601', numberingSystem: 'latn', year: 'numeric',
    month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit', hourCycle: 'h23',
  }).formatToParts(new Date(instant));
  const value = (type: string) => Number(parts.find(part => part.type === type)?.value);
  return { year: value('year'), month: value('month'), day: value('day'), hour: value('hour'), minute: value('minute') };
}

export function toWorkspaceInstant(date: string, time: string, zone: string) {
  const [year, month, day] = date.split('-').map(Number);
  const [hour, minute] = time.split(':').map(Number);
  if (![year, month, day, hour, minute].every(Number.isFinite)) throw new Error('invalid_date');
  const wall = Date.UTC(year, month - 1, day, hour, minute);
  const offsets = new Set<number>();
  for (let delta = -36; delta <= 36; delta += 6) {
    const sample = wall + delta * 60 * 60 * 1000;
    const local = zonedParts(sample, zone);
    offsets.add(Date.UTC(local.year, local.month - 1, local.day, local.hour, local.minute) - sample);
  }
  const matches = [...offsets].map(offset => wall - offset).filter(instant => {
    const local = zonedParts(instant, zone);
    return local.year === year && local.month === month && local.day === day && local.hour === hour && local.minute === minute;
  }).sort((a, b) => a - b);
  if (!matches.length) throw new Error('invalid_local_time');
  return new Date(matches[0]);
}

function occurrences(start: string, until: string, frequency: Exclude<Frequency, 'none'>, weekdays: number[]) {
  let count = 0;
  for (let day = start; day <= until; day = plusDays(day, 1)) {
    if (frequency === 'daily' || weekdays.includes(weekdayOf(day))) count++;
  }
  return count;
}

export default function TaskCreateModal({ subject, workspace, timezone, language, initialDate, initialTask, onClose, onCreated }: {
  subject?: Subject; workspace?: Workspace; timezone?: string; language: Language; initialDate: Date;
  initialTask?: Task;
  onClose: () => void; onCreated: () => void;
}) {
  const es = language === 'es';
  const zone = workspace?.timezone ?? timezone ?? 'UTC';
  const taskStart = initialTask ? zonedParts(Date.parse(initialTask.scheduled_start), zone) : null;
  const selectedDay = taskStart ? `${taskStart.year}-${pad(taskStart.month)}-${pad(taskStart.day)}` : dateKey(initialDate);
  const now = zonedParts(Date.now(), zone);
  const [title, setTitle] = useState(initialTask?.title ?? '');
  const [description, setDescription] = useState(initialTask?.description ?? '');
  const [startDate, setStartDate] = useState(selectedDay);
  const [startTime, setStartTime] = useState(taskStart ? `${pad(taskStart.hour)}:${pad(taskStart.minute)}` : `${pad(now.hour)}:${pad(now.minute)}`);
  const [duration, setDuration] = useState(() => initialTask?.scheduled_end ? String(Math.max(1, Math.round((Date.parse(initialTask.scheduled_end!) - Date.parse(initialTask.scheduled_start)) / 60_000))) : '');
  const [frequency, setFrequency] = useState<Frequency>('none');
  const [weekdays, setWeekdays] = useState<number[]>([]);
  const [until, setUntil] = useState(() => plusDays(selectedDay, 30));
  const [search, setSearch] = useState('');
  const [taskMode, setTaskMode] = useState<'quick' | 'detailed'>('quick');
  const [phases, setPhases] = useState<ProcessDraft>([]);
  const [selected, setSelected] = useState<string[]>(initialTask?.assigned_membership_ids ?? initialTask?.assigned_user_ids ?? (initialTask?.assigned_membership_id ? [initialTask.assigned_membership_id] : []));
  const [caregivers, setCaregivers] = useState<{ id: string; display_name: string }[]>([]);
  const [loaded, setLoaded] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const busyRef = useRef(false);
  const requestId = useRef('');
  const requestBody = useRef('');

  const loadCaregivers = async () => {
    setLoading(true); setError('');
    try {
      if (subject && workspace) {
        const result = await api.subjectParticipants(workspace.id, subject.id);
        const people = result.participants.filter(person => person.role === 'caregiver' && !person.revoked_at).map(person => ({ id: person.membership_id, display_name: person.display_name }));
        setCaregivers(people);
      } else if (workspace) {
        const me = await api.me();
        const people: { id: string; display_name: string }[] = [];
        let after: string | undefined;
        do {
          const result = await api.memberships(workspace.id, { after });
          people.push(...result.memberships.filter(person => person.status === 'active').map(person => ({ id: person.user_id, display_name: person.display_name })));
          after = result.next_cursor ?? undefined;
        } while (after);
        setCaregivers(people);
        if (!initialTask) setSelected(people.some(person => person.id === me.user.id) ? [me.user.id] : []);
      } else {
        const me = await api.me();
        const people = [{ id: me.user.id, display_name: `${me.user.display_name} (${es ? 'Tú' : 'You'})` }];
        let after: string | null = null;
        do {
          const result = await api.contacts(after);
          people.push(...result.contacts.map(person => ({ id: person.user_id, display_name: person.display_name })));
          after = result.next_cursor;
        } while (after);
        setCaregivers(people);
        if (!initialTask) setSelected([me.user.id]);
      }
      setLoaded(true);
    } catch (cause) {
      setLoaded(false);
      setError(message(cause, es));
    } finally { setLoading(false); }
  };

  useEffect(() => { void loadCaregivers(); }, [workspace?.id, subject?.id]);
  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) onClose();
      if (event.key !== 'Tab') return;
      const items = document.querySelectorAll<HTMLElement>('.task-create-modal button:not([disabled]),.task-create-modal input:not([disabled]),.task-create-modal textarea:not([disabled]),.task-create-modal select:not([disabled])');
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', key);
    document.body.classList.add('receiver-modal-open');
    return () => { document.removeEventListener('keydown', key); document.body.classList.remove('receiver-modal-open'); previousFocus?.focus(); };
  }, [onClose]);
  useEffect(() => { busyRef.current = busy; }, [busy]);

  const filtered = caregivers.filter(person => person.display_name.toLocaleLowerCase(language === 'es' ? 'es' : 'en').includes(search.trim().toLocaleLowerCase(language === 'es' ? 'es' : 'en')));
  const count = frequency === 'none' ? 1 : occurrences(startDate, until, frequency, weekdays);
  const recurringDateError = frequency !== 'none' && (until < startDate || until > plusDays(startDate, 366));
  const repeatTooMany = frequency !== 'none' && count > 366;

  const addPhase = () => setPhases(current => [...current, { title: '', steps: [{ title: '' }] }]);
  const movePhase = (index: number, delta: number) => setPhases(current => {
    const next = [...current]; const target = index + delta;
    if (target < 0 || target >= next.length) return current;
    [next[index], next[target]] = [next[target], next[index]]; return next;
  });
  const updatePhase = (index: number, title: string) => setPhases(current => current.map((phase, i) => i === index ? { ...phase, title } : phase));
  const updateStep = (phaseIndex: number, stepIndex: number, title: string) => setPhases(current => current.map((phase, i) => i === phaseIndex ? { ...phase, steps: phase.steps.map((step, j) => j === stepIndex ? { ...step, title } : step) } : phase));
  const moveStep = (phaseIndex: number, stepIndex: number, delta: number) => setPhases(current => current.map((phase, i) => {
    if (i !== phaseIndex) return phase;
    const steps = [...phase.steps]; const target = stepIndex + delta;
    if (target < 0 || target >= steps.length) return phase;
    [steps[stepIndex], steps[target]] = [steps[target], steps[stepIndex]]; return { ...phase, steps };
  }));

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
      if (!loaded || busy || (subject && (recurringDateError || repeatTooMany || (frequency === 'weekly' && weekdays.length === 0))) || (taskMode === 'detailed' && (!phases.length || phases.some(phase => !phase.title.trim() || !phase.steps.length || phase.steps.some(step => !step.title.trim()))))) return;
    setBusy(true); busyRef.current = true; setError('');
    try {
      const start = toWorkspaceInstant(startDate, startTime, zone);
      const minutes = duration.trim() ? Number(duration) : 0;
      if (duration.trim() && (!Number.isInteger(minutes) || minutes < 1)) throw new Error('invalid_duration');
      const end = minutes ? new Date(start.getTime() + minutes * 60_000) : null;
      if (end && !Number.isFinite(end.getTime())) throw new Error('invalid_duration');
      if (initialTask && subject && workspace) {
        await api.updateTask(workspace.id, subject.id, initialTask.id, {
          title: title.trim(), description: description.trim(), scheduled_start: start.toISOString(),
          scheduled_end: end?.toISOString() ?? null, assigned_membership_ids: selected.slice().sort(),
          expected_revision: initialTask.revision ?? 1,
        });
        onCreated();
        return;
      }
      if (initialTask && !subject) {
        await api.updateScopedTask(initialTask.id, {
          title: title.trim(), description: description.trim(), scheduled_start: start.toISOString(),
          scheduled_end: end?.toISOString() ?? null, assigned_user_ids: selected.slice().sort(),
          expected_revision: initialTask.revision ?? 1,
        }, workspace?.id);
        onCreated();
        return;
      }
      const body: Record<string, unknown> = {
        title: title.trim(), description: description.trim(), scheduled_start: start.toISOString(),
        scheduled_end: end?.toISOString() ?? null,
        ...(taskMode === 'detailed' ? { process: { phases: phases.map(phase => ({ title: phase.title.trim(), steps: phase.steps.map(step => ({ title: step.title.trim() })) })) } } : {}),
      };
      if (subject && workspace) Object.assign(body, { assigned_membership_ids: selected.slice().sort(), ...(frequency !== 'none' ? { recurrence: { frequency, weekdays: frequency === 'weekly' ? weekdays.slice().sort((a, b) => a - b) : [], until } } : {}) });
      else Object.assign(body, { assigned_user_ids: selected.slice().sort() });
      const encoded = JSON.stringify(body);
      if (subject && workspace && frequency !== 'none') {
        if (requestBody.current !== encoded) { requestBody.current = encoded; requestId.current = crypto.randomUUID(); }
        await api.createTask(workspace.id, subject.id, { ...body, client_request_id: requestId.current } as never);
      } else if (subject && workspace) {
        await api.createTask(workspace.id, subject.id, body as never);
      } else {
        await api.createScopedTask(body as Parameters<typeof api.createScopedTask>[0], workspace?.id);
      }
      onCreated();
    } catch (cause) { setError(message(cause, es, Boolean(initialTask))); }
    finally { setBusy(false); busyRef.current = false; }
  };

  const weekdaysLabel = es ? ['L', 'M', 'X', 'J', 'V', 'S', 'D'] : ['M', 'T', 'W', 'T', 'F', 'S', 'S'];
  return <div className="receiver-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="receiver-modal task-create-modal" role="dialog" aria-modal="true" aria-labelledby="task-create-title">
      <header><div><h2 id="task-create-title">{initialTask ? (es ? 'Editar tarea' : 'Edit task') : (es ? 'Crear tarea' : 'Create task')}</h2><p>{subject ? `${subject.display_name} · ${workspace?.name ?? ''}` : workspace?.name ?? (es ? 'Personal' : 'Personal')}</p></div><button type="button" className="receiver-modal-close" aria-label={es ? 'Cerrar' : 'Close'} onClick={onClose} autoFocus disabled={busy}>×</button></header>
      <div className="receiver-modal-content">
        {error && <p className="error" role="alert">{error}</p>}
        <form className="receiver-form" onSubmit={submit}>
          <label>{es ? 'Título' : 'Title'}<input value={title} onChange={event => setTitle(event.target.value)} required maxLength={300} autoFocus /></label>
          <label>{es ? 'Descripción (opcional)' : 'Description (optional)'}<textarea value={description} onChange={event => setDescription(event.target.value)} maxLength={10000} rows={3} /></label>
          <div className="task-create-date-grid">
            <label>{es ? 'Fecha de inicio' : 'Start date'}<input lang={es ? 'es-ES' : 'en-GB'} type="date" value={startDate} onChange={event => setStartDate(event.target.value)} required /></label>
            <label>{frequency === 'none' ? (es ? 'Fecha y hora' : 'Date and time') : (es ? 'Hora de repetición' : 'Repeat time')}<input lang={es ? 'es-ES' : 'en-GB'} type="time" value={startTime} onChange={event => setStartTime(event.target.value)} required /></label>
          </div>
          <label>{es ? 'Duración en minutos (opcional)' : 'Duration in minutes (optional)'}<input type="number" min="1" step="1" value={duration} onChange={event => setDuration(event.target.value)} inputMode="numeric" /></label>
          {!initialTask && subject && <label>{es ? 'Repetición' : 'Repeat'}<select value={frequency} onChange={event => { const next = event.target.value as Frequency; setFrequency(next); if (next === 'weekly' && !weekdays.length) setWeekdays([weekdayOf(startDate)]); if (next !== 'none' && until < startDate) setUntil(plusDays(startDate, 30)); }}><option value="none">{es ? 'No se repite' : 'Does not repeat'}</option><option value="daily">{es ? 'Cada día' : 'Daily'}</option><option value="weekly">{es ? 'Cada semana' : 'Weekly'}</option></select></label>}
          {!initialTask && subject && frequency !== 'none' && <>
            {frequency === 'weekly' && <fieldset className="task-create-weekdays"><legend>{es ? 'Días de la semana' : 'Days of the week'}</legend>{isoDays.map((weekday, index) => <label key={weekday}><input type="checkbox" checked={weekdays.includes(weekday)} onChange={event => setWeekdays(current => event.target.checked ? [...current, weekday].sort((a, b) => a - b) : current.filter(day => day !== weekday))} /><span>{weekdaysLabel[index]}</span></label>)}</fieldset>}
            <label>{es ? 'Hasta (inclusive)' : 'Until (inclusive)'}<input lang={es ? 'es-ES' : 'en-GB'} type="date" value={until} min={startDate} max={plusDays(startDate, 366)} onChange={event => setUntil(event.target.value)} required /></label>
            {recurringDateError && <p className="error" role="alert">{es ? 'El final debe estar entre la fecha inicial y un año después.' : 'The end date must be within one year of the start.'}</p>}
            {repeatTooMany && <p className="error" role="alert">{es ? 'Reduce el periodo a un máximo de 366 tareas.' : 'Shorten the period to at most 366 tasks.'}</p>}
            {!recurringDateError && !repeatTooMany && <p className="muted">{es ? `Se crearán ${count} tareas independientes.` : `${count} independent tasks will be created.`}</p>}
          </>}
          {!initialTask && <fieldset className="task-create-mode"><legend>{es ? 'Tipo de tarea' : 'Task type'}</legend><label><input type="radio" name="task-mode" checked={taskMode === 'quick'} onChange={() => setTaskMode('quick')} /><span>{es ? 'Tarea simple' : 'Simple task'}</span></label><label><input type="radio" name="task-mode" checked={taskMode === 'detailed'} onChange={() => setTaskMode('detailed')} /><span>{es ? 'Tarea detallada' : 'Detailed task'}</span></label></fieldset>}
          {!initialTask && taskMode === 'detailed' && <section className="task-create-process" aria-labelledby="task-process-title"><div className="task-process-heading"><div><h3 id="task-process-title">{es ? 'Proceso a seguir' : 'Process to follow'}</h3><p className="muted">{es ? 'Cada fase contiene pasos ordenados.' : 'Each phase contains ordered steps.'}</p></div><button type="button" className="secondary" onClick={addPhase} disabled={busy}>{es ? 'Añadir fase' : 'Add phase'}</button></div>
            {phases.map((phase, phaseIndex) => <fieldset className="task-process-phase" key={phase.id ?? `phase-${phaseIndex}`}><legend>{es ? `Fase ${phaseIndex + 1}` : `Phase ${phaseIndex + 1}`}</legend><label>{es ? 'Nombre de fase' : 'Phase name'}<input value={phase.title} onChange={event => updatePhase(phaseIndex, event.target.value)} required maxLength={200} /></label><div className="task-process-phase-actions"><button type="button" className="text-button" onClick={() => movePhase(phaseIndex, -1)} disabled={phaseIndex === 0 || busy}>{es ? 'Subir' : 'Move up'}</button><button type="button" className="text-button" onClick={() => movePhase(phaseIndex, 1)} disabled={phaseIndex === phases.length - 1 || busy}>{es ? 'Bajar' : 'Move down'}</button><button type="button" className="text-button danger-text" onClick={() => setPhases(current => current.filter((_, i) => i !== phaseIndex))} disabled={busy}>{es ? 'Eliminar fase' : 'Delete phase'}</button></div>
              <ol className="task-process-steps">{phase.steps.map((step, stepIndex) => <li key={step.id ?? `step-${phaseIndex}-${stepIndex}`}><label><span className="sr-only">{es ? `Paso ${stepIndex + 1}` : `Step ${stepIndex + 1}`}</span><input value={step.title} onChange={event => updateStep(phaseIndex, stepIndex, event.target.value)} required maxLength={300} /></label><button type="button" className="text-button" onClick={() => moveStep(phaseIndex, stepIndex, -1)} disabled={stepIndex === 0 || busy} aria-label={es ? 'Subir paso' : 'Move step up'}>↑</button><button type="button" className="text-button" onClick={() => moveStep(phaseIndex, stepIndex, 1)} disabled={stepIndex === phase.steps.length - 1 || busy} aria-label={es ? 'Bajar paso' : 'Move step down'}>↓</button><button type="button" className="text-button danger-text" onClick={() => setPhases(current => current.map((item, i) => i === phaseIndex ? { ...item, steps: item.steps.filter((_, j) => j !== stepIndex) } : item))} disabled={phase.steps.length === 1 || busy}>{es ? 'Eliminar' : 'Delete'}</button></li>)}</ol>
              <button type="button" className="text-button" onClick={() => setPhases(current => current.map((item, i) => i === phaseIndex ? { ...item, steps: [...item.steps, { title: '' }] } : item))} disabled={busy}>＋ {es ? 'Añadir paso' : 'Add step'}</button>
            </fieldset>)}
            {!phases.length && <p className="muted">{es ? 'Añade una fase para definir el proceso.' : 'Add a phase to define the process.'}</p>}
          </section>}
          <section className="task-create-caregivers" aria-labelledby="task-create-caregivers-title">
            <div className="task-create-caregivers-heading"><div><h3 id="task-create-caregivers-title">{es ? 'Personas asignadas' : 'Assigned people'}</h3><p>{subject ? (es ? 'Elige cuidadores con acceso a este receptor.' : 'Choose caregivers with access to this recipient.') : workspace ? (es ? 'Elige miembros del espacio.' : 'Choose workspace members.') : (es ? 'Tú estás asignado por defecto; también puedes elegir contactos.' : 'You are assigned by default; you can also choose contacts.')}</p></div><button type="button" className="secondary task-unassign" onClick={() => setSelected([])} disabled={!selected.length || busy}>{es ? 'Sin asignar' : 'Unassigned'}</button></div>
            <label className="task-caregiver-search">{es ? 'Buscar personas' : 'Search people'}<input type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder={es ? 'Nombre de la persona' : 'Person name'} disabled={loading} /></label>
            <p className="muted task-create-count" role="status">{loading ? (es ? 'Cargando equipo…' : 'Loading team…') : `${filtered.length} ${es ? 'personas' : 'people'} · ${selected.length} ${es ? 'seleccionadas' : 'selected'}`}</p>
            {!loaded && !loading && <button type="button" className="text-button" onClick={() => void loadCaregivers()}>{es ? 'Volver a cargar el equipo' : 'Reload team members'}</button>}
            <div className="task-caregiver-list" aria-label={es ? 'Personas del equipo' : 'Team members'}>
              {loading ? <p className="muted">{es ? 'Cargando…' : 'Loading…'}</p> : filtered.length ? filtered.map(person => <label className="task-caregiver-option" key={person.id}><input type="checkbox" checked={selected.includes(person.id)} onChange={event => setSelected(current => event.target.checked ? [...current, person.id] : current.filter(id => id !== person.id))} disabled={busy} /><span>{person.display_name}</span></label>) : <p className="muted">{caregivers.length ? (es ? 'No hay coincidencias.' : 'No matches.') : (es ? 'No hay personas disponibles para asignar.' : 'No people available to assign.')}</p>}
            </div>
          </section>
          <div className="receiver-modal-footer"><button type="button" className="secondary" onClick={onClose} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button><button className="primary" disabled={busy || !loaded || !title.trim() || (!initialTask && ((subject && (recurringDateError || repeatTooMany || (frequency === 'weekly' && !weekdays.length))) || (taskMode === 'detailed' && (!phases.length || phases.some(phase => !phase.title.trim() || !phase.steps.length || phase.steps.some(step => !step.title.trim()))))))}>{busy ? (initialTask ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Creando…' : 'Creating…')) : initialTask ? (es ? 'Guardar cambios' : 'Save changes') : subject && frequency !== 'none' ? (es ? `Crear ${count} tareas` : `Create ${count} tasks`) : (es ? 'Crear tarea' : 'Create task')}</button></div>
        </form>
      </div>
    </section>
  </div>;
}

function message(cause: unknown, es: boolean, editing = false) {
  if (cause instanceof Error && cause.message === 'invalid_local_time') return es ? 'Esta hora no existe por el cambio horario. Elige otra.' : 'This local time does not exist because of a clock change. Choose another.';
  if (cause instanceof Error && cause.message === 'invalid_duration') return es ? 'Indica una duración válida en minutos.' : 'Enter a valid duration in minutes.';
  if (cause instanceof ApiError) {
    if (cause.code === 'revision_conflict') return es ? 'La tarea cambió desde que la abriste. Cierra este formulario y vuelve a abrirla para cargar la versión actual.' : 'The task changed after you opened it. Close this form and reopen it to load the latest version.';
    if (cause.code === 'task_closed') return es ? 'Esta tarea ya no se puede editar porque está cerrada o tiene un resultado.' : 'This task can no longer be edited because it is closed or has an outcome.';
    if (cause.code === 'validation_failed') return es ? 'Revisa los datos de la tarea.' : 'Check the task details.';
    if (cause.code === 'recurrence_limit') return es ? 'El periodo supera el límite permitido.' : 'The recurrence period exceeds the allowed limit.';
    if (cause.code === 'unknown_timezone') return es ? 'No se reconoce la zona horaria del espacio.' : 'The space time zone is not recognized.';
    if (cause.code === 'network_error') return es ? 'No se pudo conectar. Vuelve a intentarlo.' : 'Could not connect. Try again.';
  }
  return editing ? (es ? 'No se pudieron guardar los cambios. Revisa los datos e inténtalo de nuevo.' : 'Could not save the changes. Check the details and try again.') : (es ? 'No se pudo crear la tarea. Revisa los datos e inténtalo de nuevo.' : 'Could not create the task. Check the details and try again.');
}
