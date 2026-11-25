import { useEffect, useMemo, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import type { Task, Workspace } from './api';
import './agenda.css';

type Props = {
  language: 'es' | 'en';
  workspaces?: Workspace[];
  fixedWorkspaceId?: string;
  subjectId?: string;
  subjectName?: string;
  embedded?: boolean;
  refreshKey?: number;
  onCreateTask?: (day: Date) => void;
  loadTasks: (month: Date, workspaceId: string | null, subjectId?: string) => Promise<Task[]>;
};

const pad = (value: number) => String(value).padStart(2, '0');
const keyOf = (date: Date) => `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

export default function AgendaCalendar({ language, workspaces = [], fixedWorkspaceId, subjectId, subjectName, embedded = false, refreshKey = 0, onCreateTask, loadTasks }: Props) {
  const location = useLocation();
  const navigate = useNavigate();
  const initialDay = () => {
    const raw = new URLSearchParams(location.search).get('dia');
    if (raw && /^\d{4}-\d{2}-\d{2}$/.test(raw)) {
      const [year, month, day] = raw.split('-').map(Number);
      const parsed = new Date(year, month - 1, day);
      if (parsed.getFullYear() === year && parsed.getMonth() === month - 1 && parsed.getDate() === day) return parsed;
    }
    return new Date();
  };
  const [day, setDay] = useState(initialDay);
  const [month, setMonth] = useState(() => new Date(day.getFullYear(), day.getMonth(), 1));
  const [filter, setFilter] = useState('');
  const [tasks, setTasks] = useState<Task[]>([]);
  const [busy, setBusy] = useState(true);
  const [error, setError] = useState('');
  const selectedWorkspace = fixedWorkspaceId ?? (filter || null);

  const reload = () => {
    setBusy(true);
    setError('');
    loadTasks(month, selectedWorkspace, subjectId).then(setTasks).catch(() => setError(language === 'es' ? 'No se pudo cargar la agenda. Vuelve a intentarlo.' : 'Could not load the agenda. Try again.')).finally(() => setBusy(false));
  };
  useEffect(() => {
    let active = true;
    setBusy(true);
    setError('');
    loadTasks(month, selectedWorkspace, subjectId).then(value => { if (active) setTasks(value); }).catch(() => { if (active) setError(language === 'es' ? 'No se pudo cargar la agenda. Vuelve a intentarlo.' : 'Could not load the agenda. Try again.'); }).finally(() => { if (active) setBusy(false); });
    return () => { active = false; };
  }, [month.getFullYear(), month.getMonth(), selectedWorkspace, subjectId, loadTasks, language, refreshKey]);

  const firstDay = new Date(month.getFullYear(), month.getMonth(), 1);
  const start = new Date(month.getFullYear(), month.getMonth(), 1 - ((firstDay.getDay() + 6) % 7));
  const cells = Array.from({ length: 42 }, (_, index) => new Date(start.getFullYear(), start.getMonth(), start.getDate() + index));
  const today = new Date();
  const tasksByDay = useMemo(() => {
    const grouped = new Map<string, Task[]>();
    for (const task of tasks) {
      const zone = task.workspace_timezone || task.timezone || 'UTC';
      const parts = new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(new Date(task.scheduled_start));
      const part = (type: string) => parts.find(item => item.type === type)?.value ?? '';
      const dateKey = `${part('year')}-${part('month')}-${part('day')}`;
      grouped.set(dateKey, [...(grouped.get(dateKey) ?? []), task]);
    }
    for (const rows of grouped.values()) rows.sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start));
    return grouped;
  }, [tasks]);
  const selectedTasks = tasksByDay.get(keyOf(day)) ?? [];
  const selectedSpaceName = workspaces.find(space => space.id === selectedWorkspace)?.name;
  const weekdays = Array.from({ length: 7 }, (_, index) => new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { weekday: 'narrow' }).format(new Date(2024, 0, 1 + index)));
  const fullDate = new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }).format(day);
  const monthLabel = `${pad(month.getMonth() + 1)}/${month.getFullYear()}`;

  const chooseDay = (value: Date) => {
    setDay(value);
    if (value.getMonth() !== month.getMonth() || value.getFullYear() !== month.getFullYear()) setMonth(new Date(value.getFullYear(), value.getMonth(), 1));
    const query = new URLSearchParams(location.search);
    query.set('dia', keyOf(value));
    navigate({ pathname: location.pathname, search: `?${query}` }, { replace: true, state: location.state });
  };
  const moveMonth = (amount: number) => {
    const next = new Date(month.getFullYear(), month.getMonth() + amount, 1);
    setMonth(next);
    setDay(new Date(next.getFullYear(), next.getMonth(), Math.min(day.getDate(), new Date(next.getFullYear(), next.getMonth() + 1, 0).getDate())));
  };
  const goToday = () => { const now = new Date(); setMonth(new Date(now.getFullYear(), now.getMonth(), 1)); setDay(now); };

  return <section className={`agenda-calendar${embedded ? ' embedded-receiver-agenda' : ''}`}>
    <div className="calendar-panel panel">
      <div className="calendar-toolbar">
        <button className="icon-control" onClick={() => moveMonth(-1)} aria-label={language === 'es' ? 'Mes anterior' : 'Previous month'}>‹</button>
        <strong>{monthLabel}</strong>
        {workspaces.length > 0 && !fixedWorkspaceId && <label className="calendar-filter"><span className="sr-only">{language === 'es' ? 'Espacio' : 'Space'}</span><select value={filter} onChange={event => setFilter(event.target.value)}><option value="">{language === 'es' ? 'Todos los espacios' : 'All spaces'}</option>{workspaces.map(space => <option key={space.id} value={space.id}>{space.name}</option>)}</select></label>}
        <button className="today-control" onClick={goToday}>{language === 'es' ? 'Hoy' : 'Today'}</button>
        <button className="icon-control" onClick={() => moveMonth(1)} aria-label={language === 'es' ? 'Mes siguiente' : 'Next month'}>›</button>
      </div>
      <div className="calendar-grid" role="grid" aria-label={monthLabel}>
        {weekdays.map((weekday, index) => <div className="weekday" role="columnheader" key={`${weekday}-${index}`}>{weekday}</div>)}
        {cells.map(date => {
          const dateKey = keyOf(date);
          const count = tasksByDay.get(dateKey)?.length ?? 0;
          const isSelected = dateKey === keyOf(day);
          const isToday = dateKey === keyOf(today);
          const inMonth = date.getMonth() === month.getMonth();
          return <button role="gridcell" aria-selected={isSelected} aria-label={`${new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'full' }).format(date)}, ${count} ${language === 'es' ? 'tareas' : 'tasks'}`} className={`calendar-day${isSelected ? ' selected' : ''}${isToday ? ' is-today' : ''}${!inMonth ? ' outside' : ''}`} onClick={() => chooseDay(date)} key={dateKey}>
            <span>{date.getDate()}</span>{count > 0 && <span className="calendar-dots" aria-hidden="true">{Array.from({ length: Math.min(3, count) }, (_, index) => <i key={index} />)}</span>}
          </button>;
        })}
      </div>
      {busy && <div className="calendar-progress" role="status">{language === 'es' ? 'Cargando agenda…' : 'Loading agenda…'}</div>}
    </div>
    <section className="day-panel panel" aria-live="polite">
      <header><div><h2>{fullDate}</h2><p>{selectedTasks.length} {language === 'es' ? (selectedTasks.length === 1 ? 'tarea' : 'tareas') : (selectedTasks.length === 1 ? 'task' : 'tasks')} · {subjectName ?? selectedSpaceName ?? (language === 'es' ? 'Todos los espacios' : 'All spaces')}</p></div>{onCreateTask && <button type="button" className="primary" onClick={() => onCreateTask(new Date(day))}>{language === 'es' ? '＋ Crear tarea' : '＋ Create task'}</button>}</header>
      {error ? <div className="calendar-error"><p role="alert">{error}</p><button className="secondary" onClick={reload}>{language === 'es' ? 'Reintentar' : 'Retry'}</button></div> : busy ? <div className="calendar-empty">{language === 'es' ? 'Cargando…' : 'Loading…'}</div> : selectedTasks.length === 0 ? <div className="calendar-empty">{language === 'es' ? 'No hay tareas programadas para este día.' : 'No tasks are scheduled for this day.'}</div> : <div className="day-task-list">{selectedTasks.map(task => <CalendarTask key={`${task.workspace_id}-${task.id}`} task={task} language={language} returnTo={`${location.pathname}${location.search}`} />)}</div>}
    </section>
  </section>;
}

function CalendarTask({ task, language, returnTo }: { task: Task; language: 'es' | 'en'; returnTo: string }) {
  const formatter = new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { hour: '2-digit', minute: '2-digit', timeZone: task.workspace_timezone || task.timezone || 'UTC' });
  const membershipId = task.workspace_membership_id;
  const createdByMe = task.created_by_membership_id === membershipId;
  const assignedToMe = task.assigned_membership_ids?.includes(membershipId ?? '') || task.assigned_membership_id === membershipId;
  const origin = createdByMe
    ? (language === 'es' ? 'Creada por mí' : 'Created by me')
    : assignedToMe
      ? (language === 'es' ? 'Asignada a mí' : 'Assigned to me')
      : (language === 'es' ? 'Creada por otra persona' : 'Created by someone else');
  const statuses: Record<string, [string, string]> = { pending: ['Pendiente', 'Pending'], completed: ['Realizado', 'Completed'], not_done: ['No realizado', 'Not done'], cancelled: ['Cancelada', 'Cancelled'] };
  const content = <><div className="calendar-task-time">{formatter.format(new Date(task.scheduled_start))}</div><div className="calendar-task-content"><strong>{task.title}</strong><span>{task.workspace_name ?? (language === 'es' ? 'Personal' : 'Personal')}{task.subject_name ? ` · ${task.subject_name}` : ''}</span><small>{statuses[task.status]?.[language === 'es' ? 0 : 1] ?? task.status}{task.overdue && <em>{language === 'es' ? 'Vencida' : 'Overdue'}</em>}</small></div><footer><span className={`task-origin ${createdByMe ? 'created' : assignedToMe ? 'assigned' : ''}`}>{origin}</span></footer></>;
  if (task.workspace_id && task.subject_id) return <Link className="calendar-task" to={`/espacios/${task.workspace_id}/receptores/${task.subject_id}/tareas/${task.id}`} state={{ from: returnTo }}>{content}</Link>;
  const path = task.workspace_id ? `/espacios/${task.workspace_id}/tareas/${task.id}` : `/tareas/${task.id}`;
  return <Link className="calendar-task scoped-calendar-task" to={path} state={{ from: returnTo }}>{content}</Link>;
}
