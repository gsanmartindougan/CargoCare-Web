import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { api, ApiError, type Contact, type Membership, type User, type Workspace } from './api';
import './workspace-members.css';
import { useCommunications } from './CommunicationsContext';

type Language = 'es' | 'en';

export default function WorkspaceTeamPanel({ workspace, language, user }: { workspace: Workspace; language: Language; user: User | null }) {
  const { openDirect } = useCommunications();
  const message = async (member: Membership) => { setBusyId(member.id); setError(''); try { await openDirect(member.user_id, workspace.id); } catch { setError(language === 'es' ? 'No se pudo abrir la conversación. Comprueba que el acceso sigue activo.' : 'Could not open the conversation. Check that access is still active.'); } finally { setBusyId(null); } };
  const es = language === 'es'; const [items, setItems] = useState<Membership[]>([]);
  const [cursor, setCursor] = useState<string | null>(null); const [status, setStatus] = useState<'active' | 'revoked' | 'all'>('active');
  const [query, setQuery] = useState(''); const [loading, setLoading] = useState(true); const [moreBusy, setMoreBusy] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const [inviteOpen, setInviteOpen] = useState(false);
  const load = useCallback(async (after?: string) => {
    setError(''); if (after) setMoreBusy(true); else setLoading(true);
    try {
      const page = await api.memberships(workspace.id, { after, status });
      setItems(current => after ? [...current, ...page.memberships] : page.memberships); setCursor(page.next_cursor);
    } catch (cause) { setError(cause instanceof ApiError && cause.code === 'forbidden' ? (es ? 'Solo la administración del espacio puede gestionar sus miembros.' : 'Only workspace administrators can manage members.') : (es ? 'No se pudo cargar el equipo. Vuelve a intentarlo.' : 'Could not load the team. Try again.')); }
    finally { setLoading(false); setMoreBusy(false); }
  }, [workspace.id, status, es]);
  useEffect(() => { if (workspace.role === 'admin') void load(); else setLoading(false); }, [load, workspace.role]);
  const filtered = useMemo(() => { const value = query.trim().toLocaleLowerCase(); return value ? items.filter(item => `${item.display_name} ${item.email}`.toLocaleLowerCase().includes(value)) : items; }, [items, query]);

  const changeRole = async (member: Membership, role: Membership['role']) => {
    setBusyId(member.id); setError(''); setNotice('');
    try { const result = await api.changeMembershipRole(workspace.id, member.id, role, member.role); setItems(current => current.map(item => item.id === member.id ? result.membership : item)); setNotice(es ? 'Rol actualizado.' : 'Role updated.'); }
    catch (cause) { setError(cause instanceof ApiError && cause.code === 'last_administrator' ? (es ? 'El espacio debe conservar al menos una persona administradora.' : 'The workspace must keep at least one administrator.') : es ? 'No se pudo cambiar el rol. Recarga y vuelve a intentarlo.' : 'Could not change the role. Reload and try again.'); }
    finally { setBusyId(null); }
  };
  const revoke = async (member: Membership) => {
    if (!window.confirm(es ? `¿Retirar a ${member.display_name} del espacio?` : `Remove ${member.display_name} from this workspace?`)) return;
    setBusyId(member.id); setError(''); setNotice('');
    try { await api.revokeMembership(workspace.id, member.id); setItems(current => current.map(item => item.id === member.id ? { ...item, status: 'revoked', revoked_at: new Date().toISOString() } : item)); setNotice(es ? 'Acceso retirado.' : 'Access revoked.'); }
    catch (cause) { setError(cause instanceof ApiError && cause.code === 'last_administrator' ? (es ? 'No se puede retirar a la última persona administradora.' : 'The last administrator cannot be removed.') : es ? 'No se pudo retirar el acceso.' : 'Could not revoke access.'); }
    finally { setBusyId(null); }
  };

  return <section className="panel workspace-overview-panel workspace-members-panel">
    <div className="panel-head"><h2>{es ? 'Equipo' : 'Team'}</h2>{workspace.role === 'admin' && <button className="primary" onClick={() => setInviteOpen(true)}>＋ {es ? 'Invitar miembro' : 'Invite member'}</button>}</div>
    {workspace.role === 'admin' ? <>
      <p className="workspace-panel-help">{es ? 'Personas con acceso a este espacio. El acceso a receptores se administra por separado.' : 'People with access to this workspace. Recipient access is managed separately.'}</p>
      <div className="workspace-members-toolbar"><label>{es ? 'Buscar por nombre o correo' : 'Search name or email'}<input type="search" value={query} onChange={event => setQuery(event.target.value)} /></label><label>{es ? 'Estado' : 'Status'}<select value={status} onChange={event => setStatus(event.target.value as typeof status)}><option value="active">{es ? 'Activos' : 'Active'}</option><option value="revoked">{es ? 'Retirados' : 'Revoked'}</option><option value="all">{es ? 'Todos' : 'All'}</option></select></label></div>
      {error && <p className="error" role="alert">{error} <button className="text-button" onClick={() => void load()}>{es ? 'Reintentar' : 'Retry'}</button></p>}{notice && <p className="receiver-notice" role="status">{notice}</p>}
      {loading ? <p className="muted">{es ? 'Cargando equipo…' : 'Loading team…'}</p> : filtered.length ? <div className="workspace-member-list">{filtered.map(member => <article className="workspace-member" key={member.id}><div className="workspace-member-info"><strong>{member.display_name}</strong><span>{member.email}</span><small>{member.account_status === 'active' ? (es ? 'Cuenta activa' : 'Active account') : (es ? 'Cuenta suspendida' : 'Suspended account')}</small></div><div className="workspace-member-controls">{member.status === 'active' && member.account_status === 'active' && member.user_id !== user?.id && !workspace.archived_at && <button className="secondary" disabled={busyId === member.id} onClick={() => void message(member)}>{es ? 'Mensaje' : 'Message'}</button>}<select aria-label={es ? `Rol de ${member.display_name}` : `${member.display_name} role`} value={member.role} disabled={member.status !== 'active' || busyId === member.id} onChange={event => void changeRole(member, event.target.value as Membership['role'])}><option value="admin">{es ? 'Administrador/a' : 'Administrator'}</option><option value="member">{es ? 'Miembro' : 'Member'}</option></select>{member.status === 'active' ? <button className="text-button danger-text" disabled={busyId === member.id || member.user_id === user?.id} title={member.user_id === user?.id ? (es ? 'No puedes retirar tu propio acceso desde aquí.' : 'You cannot remove your own access here.') : undefined} onClick={() => void revoke(member)}>{busyId === member.id ? (es ? 'Guardando…' : 'Saving…') : (es ? 'Retirar' : 'Remove')}</button> : <span className="muted">{es ? 'Acceso retirado' : 'Access revoked'}</span>}</div></article>)}</div> : <p className="muted">{query ? (es ? 'No hay coincidencias en los miembros cargados.' : 'No matches in the loaded members.') : es ? 'No hay miembros para mostrar.' : 'There are no members to display.'}</p>}
      {cursor && <button className="secondary load-more" disabled={moreBusy} onClick={() => void load(cursor)}>{moreBusy ? (es ? 'Cargando…' : 'Loading…') : (es ? 'Cargar más miembros' : 'Load more members')}</button>}
    </> : <><p className="workspace-panel-help">{es ? 'Tu acceso al espacio.' : 'Your access to this workspace.'}</p><div className="workspace-member"><div className="workspace-member-info"><strong>{user?.display_name}</strong><span>{user?.email}</span><small>{es ? 'Miembro · Activo' : 'Member · Active'}</small></div></div></>}
    {inviteOpen && workspace.role === 'admin' && <InviteWorkspaceMemberModal workspace={workspace} language={language} onClose={() => setInviteOpen(false)} onSent={count => { setInviteOpen(false); setError(''); setNotice(es ? `Invitaciones enviadas en CargoCare: ${count}.` : `In-app invitations sent: ${count}.`); }} />}
  </section>;
}

function InviteWorkspaceMemberModal({ workspace, language, onClose, onSent }: {
  workspace: Workspace; language: Language; onClose: () => void; onSent: (count: number) => void;
}) {
  const es = language === 'es';
  const dialog = useRef<HTMLElement>(null); const input = useRef<HTMLInputElement>(null);
  const closeRef = useRef(onClose); const busyRef = useRef(false);
  const [contacts, setContacts] = useState<Contact[]>([]); const [members, setMembers] = useState<Membership[]>([]);
  const [selected, setSelected] = useState<Set<string>>(new Set()); const [query, setQuery] = useState('');
  const [directTarget, setDirectTarget] = useState('');
  const [busy, setBusy] = useState(false); const [loading, setLoading] = useState(true); const [error, setError] = useState('');
  closeRef.current = onClose; busyRef.current = busy;
  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    input.current?.focus(); document.body.classList.add('receiver-modal-open');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) { closeRef.current(); return; }
      if (event.key !== 'Tab') return;
      const items = dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled])');
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => { document.removeEventListener('keydown', onKey); document.body.classList.remove('receiver-modal-open'); previous?.focus(); };
  }, []);
  useEffect(() => {
    let active = true;
    void Promise.all([api.contacts(), api.memberships(workspace.id, { status: 'active' })]).then(([contactPage, memberPage]) => {
      if (!active) return;
      setContacts(contactPage.contacts);
      setMembers(memberPage.memberships);
    }).catch(() => { if (active) setError(es ? 'No se pudieron cargar los contactos. Vuelve a intentarlo.' : 'Could not load contacts. Try again.'); })
      .finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [workspace.id, es]);
  const activeMemberIds = new Set(members.filter(item => item.status === 'active').map(item => item.user_id));
  const normalizedQuery = query.trim().toLocaleLowerCase();
  const available = contacts.filter(item => !activeMemberIds.has(item.user_id) && (!normalizedQuery || item.display_name.toLocaleLowerCase().includes(normalizedQuery)));
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (busy || (!selected.size && !directTarget.trim())) return;
    setBusy(true); setError('');
    let sent = 0; let failure: unknown; let directSent = false; const sentIds: string[] = [];
    const target = directTarget.trim();
    if (target) {
      try {
        const normalized = target.toUpperCase();
        await api.inviteWorkspaceContact(workspace.id, target.includes('@') ? { email: target } : { contact_code: normalized });
        sent++; directSent = true;
      } catch (cause) { failure = cause; }
    }
    for (const id of selected) {
      try { await api.inviteWorkspaceContact(workspace.id, { contact_user_id: id }); sent++; sentIds.push(id); }
      catch (cause) { failure ??= cause; }
    }
    if (sent && !failure) { onSent(sent); return; }
    if (sent) {
      if (directSent) setDirectTarget('');
      setContacts(current => current.filter(item => !sentIds.includes(item.user_id)));
      setSelected(current => new Set([...current].filter(id => !sentIds.includes(id))));
    }
    if (failure) setError(failure instanceof ApiError && failure.code === 'invitation_rate_limited'
      ? (es ? 'Alguna invitación se acaba de enviar. Espera un minuto y vuelve a intentarlo.' : 'An invitation was just sent. Wait a minute and try again.')
      : failure instanceof ApiError && failure.code === 'account_unverified'
        ? (es ? 'Verifica tu cuenta por correo o activa TOTP antes de invitar.' : 'Verify your account by email or enable TOTP before inviting people.')
        : es ? `Se enviaron ${sent}; no se pudieron enviar algunas invitaciones.` : `${sent} sent; some invitations could not be sent.`);
    setBusy(false);
  };
  return <div className="receiver-modal-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="receiver-modal entity-create-modal" role="dialog" aria-modal="true" aria-labelledby="workspace-invite-title" ref={dialog}>
      <header><div><h2 id="workspace-invite-title">{es ? 'Invitar al equipo' : 'Invite to the team'}</h2><p>{workspace.name}</p></div><button type="button" className="receiver-modal-close" aria-label={es ? 'Cerrar' : 'Close'} onClick={onClose} disabled={busy}>×</button></header>
      <div className="receiver-modal-content"><form className="receiver-form" onSubmit={submit}>
        <p className="muted">{es ? 'Invita a un contacto de CargoCare o introduce un correo o identificador público.' : 'Invite a CargoCare contact or enter an email address or public identifier.'}</p>
        <label>{es ? 'Invitar por correo o identificador público' : 'Invite by email or public identifier'}<input type="text" value={directTarget} onChange={event => setDirectTarget(event.target.value)} placeholder={es ? 'correo@ejemplo.com o código de 16 caracteres' : 'email@example.com or 16-character code'} autoCapitalize="none" autoComplete="off" disabled={busy} /></label>
        <label>{es ? 'Buscar contactos' : 'Search contacts'}<input ref={input} type="search" value={query} onChange={event => setQuery(event.target.value)} placeholder={es ? 'Nombre' : 'Name'} disabled={busy} /></label>
        {loading ? <p className="muted">{es ? 'Cargando contactos…' : 'Loading contacts…'}</p> : available.length ? <div className="workspace-invite-contacts">{available.map(contact => <label key={contact.user_id}><input type="checkbox" checked={selected.has(contact.user_id)} disabled={busy} onChange={event => setSelected(current => { const next = new Set(current); if (event.target.checked) next.add(contact.user_id); else next.delete(contact.user_id); return next; })} /><span><strong>{contact.display_name}</strong><small>{es ? 'Contacto' : 'Contact'}</small></span></label>)}</div> : error && !contacts.length ? null : <p className="muted">{es ? 'No hay contactos disponibles para añadir.' : 'There are no contacts available to add.'}</p>}
        <div className="workspace-invite-access"><strong>{es ? 'Se añadirá como miembro del espacio' : 'They will join as a workspace member'}</strong><p>{es ? 'El acceso a cada receptor se concede después desde su ficha.' : 'Access to each care recipient can be granted later from its profile.'}</p></div>
        {error && <p className="error" role="alert">{error}</p>}
        <div className="receiver-modal-footer"><button type="button" className="secondary" onClick={onClose} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button><button className="primary" disabled={busy || loading || (!selected.size && !directTarget.trim())}>{busy ? (es ? 'Enviando…' : 'Sending…') : (es ? `Enviar invitaciones (${selected.size + (directTarget.trim() ? 1 : 0)})` : `Send invitations (${selected.size + (directTarget.trim() ? 1 : 0)})`)}</button></div>
      </form></div>
    </section>
  </div>;
}
