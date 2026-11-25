import { useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Membership, type Subject, type Workspace } from './api';
import { fieldsFor } from './receiver-fields';
import './receiver-management.css';

type Language = 'es' | 'en';

export function WorkspaceCreateModal({ language, onClose, onCreated }: {
  language: Language; onClose: () => void; onCreated: (workspace: Workspace) => void;
}) {
  const es = language === 'es';
  const [kind, setKind] = useState<Workspace['kind']>('personal');
  const [name, setName] = useState('');
  const [timezone, setTimezone] = useState(() => Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useDialog(onClose, busy);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true); setError('');
    try { const result = await api.createWorkspace({ kind, name: name.trim(), timezone: timezone.trim() || 'UTC' }); onCreated(result.workspace); }
    catch (cause) { setError(creationError(cause, es)); }
    finally { setBusy(false); }
  };
  return <div className="receiver-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="receiver-modal entity-create-modal" role="dialog" aria-modal="true" aria-labelledby="entity-create-title" ref={dialog}>
      <header><div><h2 id="entity-create-title">{es ? 'Crear espacio' : 'Create space'}</h2><p>{es ? 'Organiza aquí las fichas y tareas de cuidado.' : 'Organize care profiles and tasks here.'}</p></div><button type="button" className="receiver-modal-close" aria-label={es ? 'Cerrar' : 'Close'} onClick={onClose} disabled={busy}>×</button></header>
      <div className="receiver-modal-content">
        <form className="receiver-form" onSubmit={submit}>
          <label>{es ? 'Nombre del espacio' : 'Space name'}<input value={name} onChange={event => setName(event.target.value)} maxLength={200} required autoFocus /></label>
          <label>{es ? 'Tipo de espacio' : 'Space type'}<select value={kind} onChange={event => setKind(event.target.value as Workspace['kind'])}><option value="personal">{es ? 'Personal' : 'Personal'}</option><option value="business">{es ? 'Negocio' : 'Business'}</option></select></label>
          <label>{es ? 'Zona horaria' : 'Time zone'}<input value={timezone} onChange={event => setTimezone(event.target.value)} maxLength={100} required /></label>
          {error && <p className="error" role="alert">{error}</p>}
          <div className="receiver-modal-footer"><button type="button" className="secondary" onClick={onClose} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button><button className="primary" disabled={busy || !name.trim()}>{busy ? (es ? 'Creando…' : 'Creating…') : (es ? 'Crear espacio' : 'Create space')}</button></div>
        </form>
      </div>
    </section>
  </div>;
}

export function WorkspaceEditModal({ workspace, language, onClose, onUpdated }: {
  workspace: Workspace; language: Language; onClose: () => void; onUpdated: (workspace: Workspace) => void;
}) {
  const es = language === 'es';
  const [name, setName] = useState(workspace.name);
  const [timezone, setTimezone] = useState(workspace.timezone);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useDialog(onClose, busy);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || !timezone.trim() || busy) return;
    setBusy(true); setError('');
    try {
      const result = await api.updateWorkspace(workspace.id, { name: name.trim(), timezone: timezone.trim() });
      onUpdated(result.workspace);
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.code : '';
      setError(code === 'forbidden' ? (es ? 'Solo la administración puede editar este espacio.' : 'Only administrators can edit this space.')
        : code === 'workspace_archived' ? (es ? 'Este espacio está archivado.' : 'This space is archived.')
          : code === 'validation_failed' ? (es ? 'Revisa el nombre y la zona horaria.' : 'Check the name and time zone.')
            : es ? 'No se pudo guardar el espacio. Vuelve a intentarlo.' : 'Could not save the space. Try again.');
    } finally { setBusy(false); }
  };
  return <div className="receiver-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="receiver-modal entity-create-modal" role="dialog" aria-modal="true" aria-labelledby="workspace-edit-title" ref={dialog}>
      <header><div><h2 id="workspace-edit-title">{es ? 'Editar espacio' : 'Edit space'}</h2><p>{es ? 'Actualiza el nombre y la zona horaria del espacio.' : 'Update the space name and time zone.'}</p></div><button type="button" className="receiver-modal-close" aria-label={es ? 'Cerrar' : 'Close'} onClick={onClose} disabled={busy}>×</button></header>
      <div className="receiver-modal-content"><form className="receiver-form" onSubmit={submit}>
        <label>{es ? 'Nombre' : 'Name'}<input value={name} onChange={event => setName(event.target.value)} maxLength={200} required /></label>
        <label>{es ? 'Zona horaria' : 'Time zone'}<input value={timezone} onChange={event => setTimezone(event.target.value)} maxLength={100} placeholder="Europe/Madrid" required /></label>
        <label>{es ? 'Tipo de espacio' : 'Space type'}<input value={workspace.kind === 'personal' ? (es ? 'Personal' : 'Personal') : (es ? 'Negocio' : 'Business')} readOnly disabled /></label>
        <p className="muted workspace-timezone-help">{es ? 'La zona horaria determina cómo se muestran los horarios de este espacio. El tipo no se puede cambiar.' : 'The time zone controls how this space’s schedules are displayed. The space type cannot be changed.'}</p>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="receiver-modal-footer"><button type="button" className="secondary" onClick={onClose} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button><button className="primary" disabled={busy || !name.trim() || !timezone.trim()}>{busy ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Guardar' : 'Save')}</button></div>
      </form></div>
    </section>
  </div>;
}

export function SubjectCreateModal({ workspace, language, onClose, onCreated }: {
  workspace: Workspace; language: Language; onClose: () => void; onCreated: (subject: Subject) => void;
}) {
  const es = language === 'es';
  const [kind, setKind] = useState<Subject['kind']>('person');
  const [name, setName] = useState('');
  const [details, setDetails] = useState<Record<string, string>>({});
  const [members, setMembers] = useState<Membership[]>([]);
  const [membershipIds, setMembershipIds] = useState<Set<string>>(() => new Set());
  const [membersLoading, setMembersLoading] = useState(false);
  const [membersLoadError, setMembersLoadError] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const dialog = useDialog(onClose, busy);
  const fields = useMemo(() => fieldsFor(kind, es), [kind, es]);
  const changeKind = (value: Subject['kind']) => { setKind(value); setDetails({}); setError(''); };
  useEffect(() => {
    if (workspace.role !== 'admin') return;
    let active = true; setMembersLoading(true); setMembersLoadError(false);
    void api.memberships(workspace.id, { status: 'active' }).then(page => {
      if (active) setMembers(page.memberships.filter(member => member.account_status === 'active' && member.account_verified));
    }).catch(() => { if (active) { setMembersLoadError(true); setError(es ? 'No se pudo cargar el equipo para asignar miembros.' : 'Could not load the team to assign members.'); } })
      .finally(() => { if (active) setMembersLoading(false); });
    return () => { active = false; };
  }, [workspace.id, workspace.role, es]);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!name.trim() || busy) return;
    setBusy(true); setError('');
    const nonEmptyDetails = Object.fromEntries(Object.entries(details).filter(([, value]) => value.trim()));
    try { const result = await api.createSubject(workspace.id, { kind, display_name: name.trim(), details: nonEmptyDetails, membership_ids: [...membershipIds] }); onCreated(result.subject); }
    catch (cause) { setError(creationError(cause, es)); }
    finally { setBusy(false); }
  };
  return <div className="receiver-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="receiver-modal entity-create-modal" role="dialog" aria-modal="true" aria-labelledby="entity-create-title" ref={dialog}>
      <header><div><h2 id="entity-create-title">{es ? 'Crear receptor' : 'Create care recipient'}</h2><p>{workspace.name}</p></div><button type="button" className="receiver-modal-close" aria-label={es ? 'Cerrar' : 'Close'} onClick={onClose} disabled={busy}>×</button></header>
      <div className="receiver-modal-content">
        <form className="receiver-form" onSubmit={submit}>
          <label>{es ? 'Tipo de receptor' : 'Recipient type'}<select value={kind} onChange={event => changeKind(event.target.value as Subject['kind'])}><option value="person">{es ? 'Persona' : 'Person'}</option><option value="pet">{es ? 'Mascota' : 'Pet'}</option><option value="place">{es ? 'Vivienda' : 'Home'}</option><option value="object">{es ? 'Objeto' : 'Object'}</option></select></label>
          <label>{es ? 'Nombre' : 'Name'}<input value={name} onChange={event => setName(event.target.value)} maxLength={200} required autoFocus /></label>
          {fields.map(field => <label key={field.key}>{field.label}{field.key === 'size' ? <select value={details[field.key] ?? ''} onChange={event => setDetails(current => ({ ...current, [field.key]: event.target.value }))}><option value="">{es ? 'Sin especificar' : 'Unspecified'}</option><option value="small">{es ? 'Pequeño' : 'Small'}</option><option value="medium">{es ? 'Mediano' : 'Medium'}</option><option value="large">{es ? 'Grande' : 'Large'}</option></select> : field.multiline ? <textarea value={details[field.key] ?? ''} onChange={event => setDetails(current => ({ ...current, [field.key]: event.target.value }))} maxLength={field.key === 'description' ? 5000 : 2000} rows={field.key === 'care_preferences' ? 3 : 2} /> : <input type={field.type ?? 'text'} value={details[field.key] ?? ''} onChange={event => setDetails(current => ({ ...current, [field.key]: event.target.value }))} maxLength={field.key === 'birth_date' ? 10 : field.key === 'species' ? 100 : 200} required={field.key === 'species'} />}</label>)}
          {workspace.role === 'admin' && <fieldset className="subject-create-members"><legend>{es ? 'Asignar miembros' : 'Assign members'}</legend><p className="muted">{es ? 'Puedes conceder acceso al receptor al crearlo.' : 'You can grant recipient access while creating it.'}</p>{membersLoading ? <p className="muted">{es ? 'Cargando equipo…' : 'Loading team…'}</p> : membersLoadError ? <p className="error">{es ? 'No se pudo cargar el equipo; cierra y vuelve a abrir el formulario.' : 'Could not load the team; close and reopen this form.'}</p> : members.filter(member => member.id !== workspace.membership_id).map(member => <label key={member.id}><input type="checkbox" checked={membershipIds.has(member.id)} disabled={busy} onChange={event => setMembershipIds(current => { const next = new Set(current); event.target.checked ? next.add(member.id) : next.delete(member.id); return next; })} /><span>{member.display_name} <small>{member.email}</small></span></label>)}</fieldset>}
          {error && <p className="error" role="alert">{error}</p>}
          <div className="receiver-modal-footer"><button type="button" className="secondary" onClick={onClose} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button><button className="primary" disabled={busy || !name.trim() || workspace.role === 'admin' && (membersLoading || membersLoadError)}>{busy ? (es ? 'Creando…' : 'Creating…') : (es ? 'Crear receptor' : 'Create care recipient')}</button></div>
        </form>
      </div>
    </section>
  </div>;
}

function useDialog(onClose: () => void, busy: boolean) {
  const dialog = useRef<HTMLElement>(null);
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    dialog.current?.querySelector<HTMLElement>('input,select,textarea')?.focus();
    document.body.classList.add('receiver-modal-open');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) onClose();
      if (event.key === 'Tab') {
        const items = dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),textarea:not([disabled])');
        if (!items?.length) return;
        const first = items[0], last = items[items.length - 1];
        if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
        else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
      }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('receiver-modal-open'); previous?.focus(); };
  }, [onClose, busy]);
  return dialog;
}

function creationError(cause: unknown, es: boolean) {
  if (cause instanceof ApiError && cause.code === 'forbidden') return es ? 'Solo la administración puede crear fichas en este espacio.' : 'Only administrators can create profiles in this space.';
  if (cause instanceof ApiError && cause.code === 'workspace_archived') return es ? 'Este espacio está archivado.' : 'This space is archived.';
  if (cause instanceof ApiError && cause.code === 'validation_failed') return es ? 'Revisa los campos e inténtalo de nuevo.' : 'Check the fields and try again.';
  if (cause instanceof ApiError && cause.code === 'network_error') return es ? 'No se pudo conectar. Vuelve a intentarlo.' : 'Could not connect. Try again.';
  return es ? 'No se pudo crear. Vuelve a intentarlo.' : 'Could not create it. Try again.';
}
