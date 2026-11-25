import { useEffect, useMemo, useRef, useState } from 'react';
import { useLocation, useNavigate } from 'react-router-dom';
import { api, ApiError, type CareNote, type Contact, type InstructionChangeRequest, type Invitation, type InstructionVersion, type Membership, type Participant, type Subject, type Workspace } from './api';
import { fieldsFor } from './receiver-fields';
import { ProfilePhotoEditor } from './ProfilePhoto';
import './receiver-management.css';

type Language = 'es' | 'en';
type Section = 'edit' | 'instructions' | 'updates' | 'access' | 'invite';
type ShortcutPanel = Extract<Section, 'updates' | 'access' | 'invite'>;
const shortcutPanel = (value: string | null): ShortcutPanel | null => value === 'updates' || value === 'access' || value === 'invite' ? value : null;

export default function ReceiverManagement({ subject, workspace, language, userId, onUpdated, onRefresh }: {
  subject: Subject; workspace: Workspace; language: Language; userId: string;
  onUpdated: (subject: Subject) => void; onRefresh: () => Promise<void>;
}) {
  const location = useLocation(); const navigate = useNavigate();
  const [section, setSection] = useState<Section | null>(() => shortcutPanel(new URLSearchParams(location.search).get('panel')));
  const es = language === 'es';
  const close = () => {
    setSection(null);
    const query = new URLSearchParams(location.search); query.delete('panel');
    navigate({ pathname: location.pathname, search: query.toString() ? `?${query}` : '' }, { replace: true });
  };
  const openPanel = (panel: ShortcutPanel) => {
    setSection(panel);
    const query = new URLSearchParams(location.search); query.set('panel', panel);
    navigate({ pathname: location.pathname, search: `?${query}` });
  };
  useEffect(() => {
    const panel = shortcutPanel(new URLSearchParams(location.search).get('panel'));
    if (panel) setSection(panel);
    else setSection(current => current === 'updates' || current === 'access' || current === 'invite' ? null : current);
  }, [location.search]);
  const openTask = (taskId: string) => navigate(`/espacios/${workspace.id}/receptores/${subject.id}/tareas/${taskId}`, { state: { from: `${location.pathname}${location.search}` } });
  return <>
    <div className="receiver-actions" aria-label={es ? 'Gestionar receptor' : 'Manage receiver'}>
      <button className="receiver-action-edit" type="button" onClick={() => setSection('edit')} aria-label={es ? 'Editar ficha' : 'Edit profile'} title={es ? 'Editar ficha' : 'Edit profile'}><Pencil /></button>
      <button type="button" onClick={() => setSection('instructions')}>{es ? 'Instrucciones' : 'Instructions'}</button>
      <button type="button" onClick={() => openPanel('updates')}>{es ? 'Novedades' : 'Updates'}</button>
      <button type="button" onClick={() => openPanel('access')}>{es ? 'Accesos' : 'Access'}</button>
      <button type="button" onClick={() => openPanel('invite')}>{es ? 'Invitar' : 'Invite'}</button>
    </div>
    {section && <Modal section={section} subject={subject} workspace={workspace} language={language} userId={userId} onClose={close} onUpdated={onUpdated} onRefresh={onRefresh} onOpenTask={openTask} />}
  </>;
}

function Modal({ section, subject, workspace, language, userId, onClose, onUpdated, onRefresh, onOpenTask }: {
  section: Section; subject: Subject; workspace: Workspace; language: Language; userId: string;
  onClose: () => void; onUpdated: (subject: Subject) => void; onRefresh: () => Promise<void>; onOpenTask: (taskId: string) => void;
}) {
  const es = language === 'es';
  const [busy, setBusy] = useState(false);
  const busyRef = useRef(busy); busyRef.current = busy;
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [versions, setVersions] = useState<InstructionVersion[] | null>(null);
  const [versionsCursor, setVersionsCursor] = useState<string | null>(null);
  const [changeRequests, setChangeRequests] = useState<InstructionChangeRequest[]>([]);
  const [changeCursor, setChangeCursor] = useState<string | null>(null);
  const [notes, setNotes] = useState<CareNote[] | null>(null);
  const [notesCursor, setNotesCursor] = useState<string | null>(null);
  const [replies, setReplies] = useState<Record<string, CareNote[]>>({});
  const [repliesLoading, setRepliesLoading] = useState<Record<string, boolean>>({});
  const [repliesExpanded, setRepliesExpanded] = useState<Set<string>>(() => new Set());
  const [repliesError, setRepliesError] = useState<Record<string, string>>({});
  const [participants, setParticipants] = useState<Participant[] | null>(null);
  const [participantsCursor, setParticipantsCursor] = useState<string | null>(null);
  const [invitations, setInvitations] = useState<Invitation[]>([]);
  const [invitationsCursor, setInvitationsCursor] = useState<string | null>(null);
  const [canManage, setCanManage] = useState(workspace.role === 'admin');
  const [name, setName] = useState(subject.display_name);
  const [details, setDetails] = useState<Record<string, string>>(() => Object.fromEntries(Object.entries(subject.details).map(([key, value]) => [key, value ?? ''])));
  const [instructionText, setInstructionText] = useState('');
  const [expectedVersion, setExpectedVersion] = useState<string | null>(null);
  const [noteKind, setNoteKind] = useState<CareNote['kind']>('observation');
  const [proposalText, setProposalText] = useState(''); const [proposalReason, setProposalReason] = useState(''); const [reviewComment, setReviewComment] = useState('');
  const [moreBusy, setMoreBusy] = useState(false);
  const [inviteQuery, setInviteQuery] = useState('');
  const [selectedInvitees, setSelectedInvitees] = useState<Set<string>>(() => new Set());
  const [inviteMembers, setInviteMembers] = useState<Membership[]>([]);
  const [inviteContacts, setInviteContacts] = useState<Contact[]>([]);
  const [inviteTeamUserIds, setInviteTeamUserIds] = useState<Set<string>>(() => new Set());
  const title: Record<Section, string> = {
    edit: es ? 'Editar ficha' : 'Edit profile', instructions: es ? 'Instrucciones' : 'Instructions',
    updates: es ? 'Novedades' : 'Updates', access: es ? 'Accesos' : 'Access', invite: es ? 'Invitar persona' : 'Invite a person',
  };

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const key = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busyRef.current) onClose();
      if (event.key !== 'Tab') return;
      const items = document.querySelectorAll<HTMLElement>('.receiver-modal button:not([disabled]),.receiver-modal input:not([disabled]),.receiver-modal textarea:not([disabled]),.receiver-modal select:not([disabled]),.receiver-modal [href]');
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last?.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first?.focus(); }
    };
    document.addEventListener('keydown', key);
    document.body.classList.add('receiver-modal-open');
    return () => { document.removeEventListener('keydown', key); document.body.classList.remove('receiver-modal-open'); previousFocus?.focus(); };
  }, [onClose]);

  useEffect(() => {
    let active = true;
    setBusy(true); setError('');
    const run = async () => {
      try {
        if (section === 'instructions') {
          const [current, history, access] = await Promise.all([api.instructions(workspace.id, subject.id), api.instructionVersions(workspace.id, subject.id), workspace.role === 'admin' ? Promise.resolve(null) : api.subjectParticipants(workspace.id, subject.id)]);
          if (!active) return;
          const currentVersion = current.current_version;
          setExpectedVersion(currentVersion?.id ?? null); setInstructionText(currentVersion?.content ?? ''); setProposalText(currentVersion?.content ?? ''); setVersions(history.versions); setVersionsCursor(history.next_cursor);
          const responsible = Boolean(access && workspace.kind === 'personal' && access.participants.some(item => item.user_id === userId && item.role === 'responsible' && !item.revoked_at));
          const allowed = workspace.role === 'admin' || responsible; setCanManage(allowed);
          if (allowed) { const requests = await api.instructionChangeRequests(workspace.id, subject.id); if (!active) return; setChangeRequests(requests.change_requests); setChangeCursor(requests.next_cursor); }
        } else if (section === 'updates') {
          const result = await api.careNotes(workspace.id, subject.id);
          if (active) { setNotes(result.notes); setNotesCursor(result.next_cursor); }
        } else if (section === 'access' || section === 'invite') {
          const result = await api.subjectParticipants(workspace.id, subject.id);
          if (!active) return;
          setParticipants(result.participants); setParticipantsCursor(result.next_cursor);
          const allowed = workspace.role === 'admin' || workspace.kind === 'personal' && result.participants.some(item => item.user_id === userId && item.role === 'responsible' && !item.revoked_at);
          setCanManage(allowed);
          if (allowed && section === 'access') {
            const pending = await api.invitations(workspace.id);
            if (active) { setInvitations(pending.invitations.filter(item => item.subject_id === subject.id && item.subject_role === 'caregiver')); setInvitationsCursor(pending.next_cursor); }
          } else if (allowed && section === 'invite') {
            const [contacts, team] = await Promise.all([
              api.contacts(),
              workspace.role === 'admin' ? api.memberships(workspace.id) : Promise.resolve(null),
            ]);
            if (!active) return;
            setInviteContacts(contacts.contacts);
            setInviteTeamUserIds(new Set(team?.memberships.filter(item => item.status === 'active' && item.account_status === 'active').map(item => item.user_id) ?? []));
            setInviteMembers(team?.memberships.filter(item => item.status === 'active' && item.account_status === 'active' && (item.account_verified || item.email_verified_at !== null)) ?? []);
          }
        }
      } catch (cause) { if (active) setError(errorText(cause, es)); }
      finally { if (active) setBusy(false); }
    };
    if (section !== 'edit') void run(); else setBusy(false);
    return () => { active = false; };
  }, [section, subject.id, workspace.id, workspace.kind, workspace.role, userId, es]);

  const fields = useMemo(() => fieldsFor(subject.kind, es), [subject.kind, es]);
  const saveSubject = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      const result = await api.updateSubject(workspace.id, subject.id, { display_name: name, details, expected_revision: subject.revision });
      onUpdated(result.subject); setNotice(es ? 'Ficha actualizada.' : 'Profile updated.'); onClose();
    } catch (cause) { setError(cause instanceof ApiError && cause.code === 'revision_conflict' ? (es ? 'La ficha cambió mientras la editabas. Recarga para ver la versión actual.' : 'The profile changed while you were editing. Reload to see the current version.') : errorText(cause, es)); }
    finally { setBusy(false); }
  };
  const saveInstructions = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('');
    try { await api.publishInstructions(workspace.id, subject.id, instructionText, expectedVersion); onClose(); }
    catch (cause) { setError(cause instanceof ApiError && cause.code === 'version_conflict' ? (es ? 'Las instrucciones han cambiado. Cierra y vuelve a abrir para cargar la versión vigente.' : 'Instructions changed. Close and reopen to load the current version.') : errorText(cause, es)); }
    finally { setBusy(false); }
  };
  const proposeInstructions = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const result = await api.createInstructionChangeRequest(workspace.id, subject.id, { proposed_content: proposalText, base_version_id: expectedVersion, reason: proposalReason }); setChangeRequests(current => [result.change_request, ...current]); setProposalReason(''); setNotice(es ? 'Propuesta enviada para revisión.' : 'Proposal sent for review.'); }
    catch (cause) { setError(cause instanceof ApiError && cause.code === 'version_conflict' ? (es ? 'Las instrucciones cambiaron. Cierra y abre de nuevo para comparar con la versión vigente.' : 'Instructions changed. Reopen this dialog to compare the latest version.') : errorText(cause, es)); }
    finally { setBusy(false); }
  };
  const resolveProposal = async (requestId: string, action: 'approve' | 'reject' | 'withdraw') => {
    setBusy(true); setError(''); setNotice('');
    try { const result = await api.resolveInstructionChangeRequest(workspace.id, subject.id, requestId, action, reviewComment); setChangeRequests(current => current.map(item => item.id === requestId ? result.change_request : item)); setReviewComment(''); if (action === 'approve') { const current = await api.instructions(workspace.id, subject.id); setExpectedVersion(current.current_version?.id ?? null); setInstructionText(current.current_version?.content ?? ''); setProposalText(current.current_version?.content ?? ''); } }
    catch (cause) { setError(cause instanceof ApiError && cause.code === 'version_conflict' ? (es ? 'La versión vigente cambió; vuelve a comparar antes de resolver.' : 'The current version changed; compare again before resolving.') : errorText(cause, es)); }
    finally { setBusy(false); }
  };
  const loadMore = async (kind: 'requests' | 'versions' | 'notes' | 'participants' | 'invitations') => {
    const after = kind === 'requests' ? changeCursor : kind === 'versions' ? versionsCursor : kind === 'notes' ? notesCursor : kind === 'participants' ? participantsCursor : invitationsCursor;
    if (!after) return; setMoreBusy(true); setError('');
    try {
      if (kind === 'requests') { const result = await api.instructionChangeRequests(workspace.id, subject.id, after); setChangeRequests(current => [...current, ...result.change_requests]); setChangeCursor(result.next_cursor); }
      else if (kind === 'versions') { const result = await api.instructionVersions(workspace.id, subject.id, after); setVersions(current => [...(current ?? []), ...result.versions]); setVersionsCursor(result.next_cursor); }
      else if (kind === 'notes') { const result = await api.careNotes(workspace.id, subject.id, { after }); setNotes(current => [...(current ?? []), ...result.notes]); setNotesCursor(result.next_cursor); }
      else if (kind === 'participants') { const result = await api.subjectParticipants(workspace.id, subject.id, false, after); setParticipants(current => [...(current ?? []), ...result.participants]); setParticipantsCursor(result.next_cursor); }
      else { const result = await api.invitations(workspace.id, after); setInvitations(current => [...current, ...result.invitations.filter(item => item.subject_id === subject.id && item.subject_role === 'caregiver')]); setInvitationsCursor(result.next_cursor); }
    } catch (cause) { setError(errorText(cause, es)); } finally { setMoreBusy(false); }
  };
  const addNote = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); const form = event.currentTarget; const body = String(new FormData(form).get('body') ?? '');
    setBusy(true); setError('');
    try { const result = await api.createCareNote(workspace.id, subject.id, noteKind, body); setNotes(current => [result.note, ...(current ?? [])]); form.reset(); }
    catch (cause) { setError(errorText(cause, es)); }
    finally { setBusy(false); }
  };
  const loadReplies = async (note: CareNote) => {
    setRepliesLoading(current => ({ ...current, [note.id]: true })); setRepliesError(current => ({ ...current, [note.id]: '' }));
    try { const page = await api.careNotes(workspace.id, subject.id, { replyToNoteId: note.id }); setReplies(current => ({ ...current, [note.id]: page.notes })); }
    catch (cause) { setRepliesError(current => ({ ...current, [note.id]: errorText(cause, es) })); }
    finally { setRepliesLoading(current => ({ ...current, [note.id]: false })); }
  };
  const toggleReplies = async (note: CareNote) => {
    if (repliesExpanded.has(note.id)) { setRepliesExpanded(current => { const next = new Set(current); next.delete(note.id); return next; }); return; }
    setRepliesExpanded(current => new Set(current).add(note.id));
    if (Object.prototype.hasOwnProperty.call(replies, note.id)) return;
    await loadReplies(note);
  };
  const sendSelected = async () => {
    const selected = inviteCandidates.filter(item => selectedInvitees.has(item.userId));
    if (!selected.length || busy) return;
    setBusy(true); setError(''); setNotice('');
    const completed: string[] = [];
    let failure: unknown; let invited = 0; let granted = 0;
    for (const item of selected) {
      try {
        if (item.memberId) {
          const result = await api.grantSubjectParticipant(workspace.id, subject.id, item.memberId);
          setParticipants(current => [...(current ?? []), result.participant]);
          granted++;
        } else { await api.inviteCaregiverContact(workspace.id, subject.id, item.userId); invited++; }
        completed.push(item.userId);
      } catch (cause) { failure ??= cause; }
    }
    setSelectedInvitees(current => new Set([...current].filter(id => !completed.includes(id))));
    setInviteContacts(current => current.filter(item => !completed.includes(item.user_id)));
    if (completed.length) setNotice(es
      ? `${invited ? `Invitaciones enviadas en CargoCare: ${invited}. ` : ''}${granted ? `Accesos concedidos: ${granted}.` : ''}`
      : `${invited ? `In-app invitations sent: ${invited}. ` : ''}${granted ? `Access granted: ${granted}.` : ''}`);
    if (failure) setError(errorText(failure, es));
    setBusy(false);
  };
  const revokeParticipant = async (id: string) => {
    setBusy(true); setError('');
    try { await api.revokeSubjectParticipant(workspace.id, subject.id, id); setParticipants(current => current?.filter(item => item.id !== id) ?? []); }
    catch (cause) { setError(errorText(cause, es)); }
    finally { setBusy(false); }
  };
  const revokeInvite = async (id: string) => {
    setBusy(true); setError('');
    try { await api.revokeInvitation(workspace.id, id); setInvitations(current => current.map(item => item.id === id ? { ...item, status: 'revoked', revoked_at: new Date().toISOString() } : item)); }
    catch (cause) { setError(errorText(cause, es)); }
    finally { setBusy(false); }
  };
  const assignedUsers = new Set((participants ?? []).map(item => item.user_id));
  const query = inviteQuery.trim().toLocaleLowerCase();
  const inviteCandidates = [
    ...inviteMembers.filter(item => item.user_id !== userId).map(item => ({ userId: item.user_id, displayName: item.display_name, email: item.email, memberId: item.id })),
    ...inviteContacts.filter(item => !inviteTeamUserIds.has(item.user_id)).map(item => ({ userId: item.user_id, displayName: item.display_name, email: '', memberId: undefined })),
  ].filter(item => !assignedUsers.has(item.userId) && (!query || `${item.displayName} ${item.email}`.toLocaleLowerCase().includes(query)));
  const selectedCount = selectedInvitees.size;

  return <div className="receiver-modal-backdrop" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="receiver-modal" role="dialog" aria-modal="true" aria-labelledby="receiver-modal-title">
      <header><div><h2 id="receiver-modal-title">{title[section]}</h2><p>{subject.display_name} · {workspace.name}</p></div><button type="button" className="receiver-modal-close" aria-label={es ? 'Cerrar' : 'Close'} onClick={onClose} autoFocus disabled={busy}>×</button></header>
      <div className="receiver-modal-content">
        {busy && <p className="muted" role="status">{es ? 'Cargando…' : 'Loading…'}</p>}
        {error && <p className="error" role="alert">{error}</p>}
        {notice && <p className="receiver-notice" role="status">{notice}</p>}
        {section === 'edit' && <form className="receiver-form" onSubmit={saveSubject}>
          <ProfilePhotoEditor name={name} photoUrl={subject.profile_photo_url} language={language} subject workspaceId={workspace.id} subjectId={subject.id} onChanged={profile_photo_url => onUpdated({ ...subject, profile_photo_url })} />
          <label>{es ? 'Nombre' : 'Name'}<input value={name} onChange={event => setName(event.target.value)} required maxLength={200} /></label>
          {fields.map(field => <label key={field.key}>{field.label}{field.multiline ? <textarea value={details[field.key] ?? ''} onChange={event => setDetails(current => ({ ...current, [field.key]: event.target.value }))} maxLength={5000} rows={field.key === 'care_preferences' ? 3 : 2} /> : <input type={field.type ?? 'text'} value={details[field.key] ?? ''} onChange={event => setDetails(current => ({ ...current, [field.key]: event.target.value }))} maxLength={field.key === 'birth_date' ? 10 : 200} />}</label>)}
          <div className="receiver-modal-footer"><button className="secondary" type="button" onClick={onClose} disabled={busy}>{es ? 'Cancelar' : 'Cancel'}</button><button className="primary" disabled={busy}>{es ? 'Guardar cambios' : 'Save changes'}</button></div>
          {error.includes('cambió') || error.includes('changed') ? <button className="text-button" type="button" onClick={() => void onRefresh().then(onClose)}>{es ? 'Recargar ficha' : 'Reload profile'}</button> : null}
        </form>}
        {section === 'instructions' && !busy && <>
          {canManage ? <form className="receiver-form" onSubmit={saveInstructions}><label>{es ? 'Instrucciones' : 'Instructions'}<textarea rows={8} value={instructionText} onChange={event => setInstructionText(event.target.value)} maxLength={100000} required /></label><div className="receiver-modal-footer"><button type="button" className="secondary" onClick={onClose} disabled={busy}>{es ? 'Cerrar' : 'Close'}</button><button className="primary" disabled={busy}>{es ? 'Publicar versión' : 'Publish version'}</button></div></form> : <p className="muted">{es ? 'Solo la administración o la persona responsable puede publicar instrucciones.' : 'Only an administrator or the responsible person can publish instructions.'}</p>}
          {canManage && <form className="receiver-form receiver-proposal-form" onSubmit={proposeInstructions}><h3>{es ? 'Proponer cambios' : 'Propose changes'}</h3><label>{es ? 'Texto propuesto' : 'Proposed instructions'}<textarea rows={5} value={proposalText} onChange={event => setProposalText(event.target.value)} maxLength={100000} required /></label><label>{es ? 'Motivo (opcional)' : 'Reason (optional)'}<textarea rows={2} value={proposalReason} onChange={event => setProposalReason(event.target.value)} maxLength={5000} /></label><div className="receiver-modal-footer"><button className="secondary" disabled={busy}>{es ? 'Enviar para revisión' : 'Submit for review'}</button></div></form>}
          {changeRequests.length > 0 && <div className="receiver-history"><h3>{es ? 'Propuestas de cambio' : 'Change proposals'}</h3>{changeRequests.slice().reverse().map(item => <article key={item.id}><div className="proposal-compare"><section><strong>{es ? 'Versión vigente' : 'Current version'}</strong><p>{versions?.[0]?.content ?? (es ? 'Sin instrucciones publicadas.' : 'No published instructions.')}</p></section><section className="proposal-text"><strong>{es ? 'Propuesta' : 'Proposal'}</strong><p>{item.proposed_content}</p></section></div><time>{formatDate(item.created_at, language)} · {item.status}</time>{item.reason && <p>{item.reason}</p>}{item.review_comment && <p className="muted">{item.review_comment}</p>}{item.status === 'pending' && <div className="receiver-modal-footer proposal-actions">{canManage && workspace.role === 'admin' ? <><input aria-label={es ? 'Comentario de revisión' : 'Review comment'} placeholder={es ? 'Comentario opcional' : 'Optional comment'} value={reviewComment} onChange={event => setReviewComment(event.target.value)} /><button type="button" className="secondary" disabled={busy} onClick={() => void resolveProposal(item.id, 'reject')}>{es ? 'Rechazar' : 'Reject'}</button><button type="button" className="primary" disabled={busy} onClick={() => void resolveProposal(item.id, 'approve')}>{es ? 'Aprobar' : 'Approve'}</button></> : item.requested_by_membership_id === workspace.membership_id && <button type="button" className="secondary" disabled={busy} onClick={() => void resolveProposal(item.id, 'withdraw')}>{es ? 'Retirar propuesta' : 'Withdraw proposal'}</button>}</div>}</article>)}</div>}
          {changeCursor && <button className="secondary load-more" disabled={moreBusy} onClick={() => void loadMore('requests')}>{es ? 'Cargar más propuestas' : 'Load more proposals'}</button>}
          <div className="receiver-history"><h3>{es ? 'Versiones publicadas' : 'Published versions'}</h3>{versions?.length ? versions.slice().reverse().map(version => <article key={version.id}><strong>{es ? `Versión ${version.version_number}` : `Version ${version.version_number}`}</strong><time>{formatDate(version.created_at, language)}</time><p>{version.content}</p></article>) : <p className="muted">{es ? 'Todavía no hay instrucciones publicadas.' : 'No instructions have been published yet.'}</p>}</div>
          {versionsCursor && <button className="secondary load-more" disabled={moreBusy} onClick={() => void loadMore('versions')}>{moreBusy ? (es ? 'Cargando…' : 'Loading…') : (es ? 'Cargar versiones anteriores' : 'Load earlier versions')}</button>}
        </>}
        {section === 'updates' && !busy && <>
          <form className="receiver-form" onSubmit={addNote}><label>{es ? 'Tipo de novedad' : 'Update type'}<select value={noteKind} onChange={event => setNoteKind(event.target.value as CareNote['kind'])}><option value="observation">{es ? 'Observación' : 'Observation'}</option><option value="incident">{es ? 'Incidencia' : 'Incident'}</option><option value="comment">{es ? 'Comentario' : 'Comment'}</option></select></label><label>{es ? 'Descripción' : 'Description'}<textarea name="body" rows={3} maxLength={20000} required /></label><div className="receiver-modal-footer"><button className="primary" disabled={busy}>{es ? 'Añadir novedad' : 'Add update'}</button></div></form>
          <div className="receiver-history">{notes?.filter(note => !note.thread_parent_note_id).length ? notes.filter(note => !note.thread_parent_note_id).map(note => <article key={note.id}>
            <div className="receiver-note-heading"><strong>{note.kind === 'incident' ? (es ? 'Incidencia' : 'Incident') : note.kind === 'observation' ? (es ? 'Observación' : 'Observation') : (es ? 'Comentario' : 'Comment')}</strong>{note.task_id && <button type="button" className="text-button" onClick={() => onOpenTask(note.task_id!)}>{es ? 'Ver tarea vinculada' : 'View linked task'}</button>}</div>
            <time>{formatDate(note.created_at, language)} · {note.author_display_name}</time><p>{note.body}</p>
            {(note.reply_count ?? 0) > 0 && <button type="button" className="text-button receiver-replies-toggle" aria-expanded={repliesExpanded.has(note.id)} onClick={() => void toggleReplies(note)}>{repliesExpanded.has(note.id) ? (es ? 'Ocultar respuestas' : 'Hide replies') : es ? `Ver ${note.reply_count} respuestas` : `View ${note.reply_count} replies`}</button>}
            {repliesExpanded.has(note.id) && <div className="receiver-replies">{repliesLoading[note.id] ? <p className="muted" role="status">{es ? 'Cargando respuestas…' : 'Loading replies…'}</p> : repliesError[note.id] ? <p className="error" role="alert">{repliesError[note.id]} <button type="button" className="text-button" onClick={() => void loadReplies(note)}>{es ? 'Reintentar' : 'Retry'}</button></p> : (replies[note.id] ?? []).map(reply => <article key={reply.id}><strong>{reply.author_display_name}</strong><time>{formatDate(reply.created_at, language)}</time><p>{reply.body}</p></article>)}</div>}
          </article>) : <p className="muted">{es ? 'Todavía no hay novedades.' : 'There are no updates yet.'}</p>}</div>
          {notesCursor && <button className="secondary load-more" disabled={moreBusy} onClick={() => void loadMore('notes')}>{moreBusy ? (es ? 'Cargando…' : 'Loading…') : (es ? 'Cargar novedades anteriores' : 'Load earlier updates')}</button>}
        </>}
        {section === 'access' && !busy && <div className="receiver-history">
          {!canManage && <p className="muted">{es ? 'Puedes consultar quién tiene acceso a esta ficha.' : 'You can see who has access to this profile.'}</p>}
          <h3>{es ? 'Personas con acceso' : 'People with access'}</h3>
          {participants?.length ? participants.map(item => <article className="receiver-person" key={item.id}><div><strong>{item.display_name}</strong><p>{roleLabel(item.role, es)}{item.relationship_label ? ` · ${item.relationship_label}` : ''}</p></div>{canManage && item.user_id !== userId && <button className="text-button danger-text" type="button" disabled={busy} onClick={() => void revokeParticipant(item.id)}>{es ? 'Retirar acceso' : 'Revoke access'}</button>}</article>) : <p className="muted">{es ? 'No hay participantes activos.' : 'No active participants.'}</p>}
          {canManage && <><h3>{es ? 'Invitaciones' : 'Invitations'}</h3>{invitations.length ? invitations.slice().reverse().map(item => <article className="receiver-person" key={item.id}><div><strong>{item.email}</strong><p>{invitationStatus(item.status, es)} · {es ? `Caduca ${formatDate(item.expires_at, language)}` : `Expires ${formatDate(item.expires_at, language)}`}</p></div>{item.status === 'pending' && <button className="text-button danger-text" type="button" disabled={busy} onClick={() => void revokeInvite(item.id)}>{es ? 'Revocar' : 'Revoke'}</button>}</article>) : <p className="muted">{es ? 'No hay invitaciones para esta ficha.' : 'No invitations for this profile.'}</p>}</>}
          {participantsCursor && <button className="secondary load-more" disabled={moreBusy} onClick={() => void loadMore('participants')}>{es ? 'Cargar más accesos' : 'Load more access'}</button>}
          {canManage && invitationsCursor && <button className="secondary load-more" disabled={moreBusy} onClick={() => void loadMore('invitations')}>{es ? 'Cargar más invitaciones' : 'Load more invitations'}</button>}
        </div>}
        {section === 'invite' && <div className="receiver-form">
          <p className="muted">{es ? `Selecciona quién tendrá acceso a ${subject.display_name}.` : `Select who should have access to ${subject.display_name}.`}</p>
          <label>{es ? 'Buscar' : 'Search'}<input type="search" value={inviteQuery} onChange={event => setInviteQuery(event.target.value)} placeholder={es ? 'Nombre o correo' : 'Name or email'} /></label>
          <div className="receiver-invite-checkbox-list">
            {inviteCandidates.map(item => <label className="receiver-invite-checkbox" key={item.userId}><input type="checkbox" checked={selectedInvitees.has(item.userId)} disabled={busy} onChange={event => setSelectedInvitees(current => { const next = new Set(current); event.target.checked ? next.add(item.userId) : next.delete(item.userId); return next; })} /><span><strong>{item.displayName}</strong><small>{item.memberId ? (es ? 'Miembro del espacio' : 'Workspace member') : (es ? 'Contacto' : 'Contact')}{item.email ? ` · ${item.email}` : ''}</small></span></label>)}
            {!inviteCandidates.length && <p className="muted">{es ? 'No hay personas disponibles.' : 'No people available.'}</p>}
          </div>
          <div className="receiver-modal-footer"><button type="button" className="secondary" onClick={onClose} disabled={busy}>{es ? 'Cerrar' : 'Close'}</button><button type="button" className="primary" disabled={busy || selectedCount === 0} onClick={() => void sendSelected()}>{es ? `Invitar o dar acceso (${selectedCount})` : `Invite or grant access (${selectedCount})`}</button></div>
        </div>}
      </div>
    </section>
  </div>;
}

function errorText(error: unknown, es: boolean) { const code = error instanceof ApiError ? error.code : ''; if (code === 'account_unverified') return es ? 'Activa la autenticación en dos pasos desde Cuenta antes de invitar.' : 'Enable two-factor authentication from Account before inviting.'; if (code === 'email_unverified') return es ? 'Verifica el correo destinatario antes de aceptar la invitación.' : 'Verify the recipient email before accepting the invitation.'; if (code === 'mail_unavailable') return es ? 'No se pudo enviar el correo. Puedes volver a intentarlo más tarde.' : 'The email could not be sent. Try again later.'; if (code === 'invitation_rate_limited') return es ? 'La invitación acaba de enviarse. Espera antes de volver a intentarlo.' : 'The invitation was just sent. Wait before retrying.'; if (code === 'forbidden') return es ? 'No tienes permiso para realizar esta acción.' : 'You do not have permission to do this.'; return es ? 'No se pudo completar la operación. Vuelve a intentarlo.' : 'Could not complete the request. Try again.'; }
function formatDate(value: string, language: Language) { return new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { dateStyle: 'medium', timeStyle: 'short' }).format(new Date(value)); }
function roleLabel(role: string, es: boolean) { const labels: Record<string, [string, string]> = { responsible: ['Responsable', 'Responsible'], caregiver: ['Cuidador/a', 'Caregiver'] }; return labels[role]?.[es ? 0 : 1] ?? role; }
function invitationStatus(status: string, es: boolean) { const labels: Record<string, [string, string]> = { pending: ['Pendiente', 'Pending'], accepted: ['Aceptada', 'Accepted'], revoked: ['Revocada', 'Revoked'], expired: ['Caducada', 'Expired'] }; return labels[status]?.[es ? 0 : 1] ?? status; }
function Pencil() { return <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m4 16.5-.8 4.3 4.3-.8L20 7.5 16.5 4 4 16.5Zm10.9-10.9 3.5 3.5" /></svg>; }

