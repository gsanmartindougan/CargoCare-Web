import { useCallback, useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { api, ApiError, type IncomingInvitation } from './api';
import './workspace-members.css';

type Language = 'es' | 'en';

export default function IncomingInvitationsPanel({ language }: { language: Language }) {
  const es = language === 'es';
  const [items, setItems] = useState<IncomingInvitation[] | null>(null);
  const [loading, setLoading] = useState(true);
  const [cursor, setCursor] = useState<string | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [moreBusy, setMoreBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState<{ workspaceId: string; workspaceName: string } | null>(null);

  const load = useCallback(async (after?: string) => {
    setError('');
    if (after) setMoreBusy(true);
    else setLoading(true);
    try {
      const page = await api.incomingInvitations(after);
      setItems(current => after ? [...(current ?? []), ...page.invitations] : page.invitations);
      setCursor(page.next_cursor);
    } catch {
      setError(es ? 'No se pudieron cargar las invitaciones.' : 'Could not load invitations.');
    } finally {
      setMoreBusy(false);
      if (!after) setLoading(false);
    }
  }, [es]);

  useEffect(() => { void load(); }, [load]);

  const accept = async (invitation: IncomingInvitation) => {
    setBusyId(invitation.id); setError(''); setNotice(null);
    try {
      await api.acceptIncomingInvitation(invitation.id);
      setItems(current => (current ?? []).filter(item => item.id !== invitation.id));
      setNotice({ workspaceId: invitation.workspace_id, workspaceName: invitation.workspace_name });
    } catch (cause) {
      const code = cause instanceof ApiError ? cause.code : '';
      setError(code === 'invitation_recipient_mismatch'
        ? (es ? 'La invitación se envió a otro correo. Inicia sesión con el correo verificado que la recibió.' : 'This invitation was sent to another email. Sign in with the verified email that received it.')
        : code === 'invitation_expired' ? (es ? 'La invitación ha caducado. Pide que te envíen otra.' : 'This invitation has expired. Ask for a new one.')
          : code === 'invitation_revoked' || code === 'invitation_unavailable' || code === 'workspace_archived'
            ? (es ? 'La invitación ya no está disponible. Actualiza la lista.' : 'This invitation is no longer available. Refresh the list.')
            : es ? 'No se pudo aceptar la invitación. Vuelve a intentarlo.' : 'Could not accept the invitation. Try again.');
    } finally { setBusyId(null); }
  };

  return <section className="panel incoming-invitations-panel">
    <div className="panel-head"><div><h2>{es ? 'Invitaciones recibidas' : 'Invitations received'}</h2><p className="workspace-panel-help">{es ? 'Invitaciones dirigidas a tu cuenta de CargoCare.' : 'Invitations sent to your CargoCare account.'}</p></div><Link className="text-link" to="/aceptar-invitacion">{es ? 'Usar código' : 'Use a code'} →</Link></div>
    {error && <p className="error" role="alert">{error} <button type="button" className="text-button" onClick={() => void load()}>{es ? 'Reintentar' : 'Retry'}</button></p>}
    {notice && <p className="receiver-notice" role="status">{es ? 'Invitación aceptada.' : 'Invitation accepted.'} <Link to={`/espacios/${notice.workspaceId}`}>{es ? `Abrir ${notice.workspaceName}` : `Open ${notice.workspaceName}`} →</Link></p>}
    {items === null && loading ? <p className="muted">{es ? 'Cargando invitaciones…' : 'Loading invitations…'}</p>
      : items === null ? null
      : items.length ? <div className="incoming-invitation-list">{items.map(invitation => {
        const access = invitation.subject_role && invitation.subject_name
          ? `${es ? 'Acceso a' : 'Access to'} ${invitation.subject_name} ${invitation.subject_role === 'caregiver' ? (es ? 'como cuidador/a' : 'as caregiver') : (es ? 'como responsable' : 'as responsible')}`
          : es ? 'Acceso al espacio' : 'Workspace access';
        const expires = new Intl.DateTimeFormat(es ? 'es-ES' : 'en-US', { dateStyle: 'medium' }).format(new Date(invitation.expires_at));
        return <article className="incoming-invitation" key={invitation.id}>
          <div className="incoming-invitation-main"><h3>{invitation.workspace_name}</h3><p>{es ? 'Invita:' : 'Invited by:'} {invitation.inviter_name}</p><p>{invitation.workspace_role === 'admin' ? (es ? 'Administración del espacio' : 'Workspace administrator') : (es ? 'Miembro del espacio' : 'Workspace member')} · {access}</p><small>{es ? 'Caduca' : 'Expires'} · {expires}</small></div>
          <button type="button" className="primary" disabled={busyId !== null} onClick={() => void accept(invitation)}>{busyId === invitation.id ? (es ? 'Aceptando…' : 'Accepting…') : (es ? 'Aceptar' : 'Accept')}</button>
        </article>;
      })}</div>
      : <p className="muted">{es ? 'No tienes invitaciones pendientes.' : 'You have no pending invitations.'}</p>}
    {cursor && <button type="button" className="secondary load-more" disabled={moreBusy} onClick={() => void load(cursor)}>{moreBusy ? (es ? 'Cargando…' : 'Loading…') : (es ? 'Cargar más invitaciones' : 'Load more invitations')}</button>}
  </section>;
}
