export type CareNotification = {
  id: string; type: 'invitation' | 'assignment' | 'reply'; title: string; summary: string;
  workspace_id: string; workspace_name: string; subject_id: string | null; subject_name: string | null;
  task_id: string | null; invitation_id: string | null; created_at: string; read_at: string | null;
};

export type User = {
  id: string;
  email: string;
  display_name: string;
  locale: string;
  timezone: string;
  email_verified_at: string | null;
  totp_enabled?: boolean;
  account_verified?: boolean;
  profile_photo_url?: string | null;
  contact_code: string;
};

export type LoginResponse =
  | { access_token: string; user: User }
  | { status: 'totp_required'; challenge_token: string; expires_at: string };

export type Workspace = {
  id: string;
  kind: 'personal' | 'business';
  name: string;
  timezone: string;
  role: 'admin' | 'member';
  membership_id: string;
  archived_at?: string | null;
};

export type Subject = {
  id: string;
  workspace_id: string;
  kind: 'person' | 'pet' | 'place' | 'object';
  display_name: string;
  details: Record<string, string | null>;
  archived_at: string | null;
  revision: number;
  profile_photo_url?: string | null;
};

export type TaskStep = { id: string; title: string; position: number; completed: boolean };
export type TaskPhase = { id: string; title: string; position: number; steps: TaskStep[] };
export type TaskProcess = { phases: TaskPhase[]; completed_steps: number; total_steps: number };
export type TaskActivity = {
  id: string; kind: 'change' | 'result' | 'comment' | 'incident'; action: string;
  actor_membership_id: string | null; actor_display_name: string | null; created_at: string;
  detail: string; before?: unknown; after?: unknown; source_id: string; source_kind?: string;
  event_type?: string; target_id?: string;
};

export type Task = {
  id: string;
  workspace_id: string | null;
  subject_id: string | null;
  subject_name: string | null;
  title: string;
  scheduled_start: string;
  status: string;
  workspace_name?: string;
  workspace_timezone?: string;
  timezone?: string;
  workspace_membership_id?: string;
  workspace_role?: 'admin' | 'member';
  assigned_membership_id?: string | null;
  assigned_membership_ids?: string[];
  created_by_membership_id?: string;
  created_by_user_id?: string | null;
  overdue?: boolean;
  description?: string | null;
  scheduled_end?: string | null;
  instruction_version_id?: string | null;
  cancellation_reason?: string | null;
  revision?: number;
  head_event_id?: string | null;
  latest_event?: TaskEvent | null;
  process?: TaskProcess;
  assigned_user_ids?: string[];
  assigned_names?: string[];
  scope_instructions?: string;
};

export type NoteFolder = { id: string; name: string; parent_folder_id: string | null; created_at: string; updated_at: string };
export type Note = { id: string; folder_id: string | null; title: string; content_markdown: string; created_at: string; updated_at: string };

export type TaskEvent = {
  id: string;
  event_type: string;
  note: string | null;
  performed_at: string;
  created_at?: string;
  actor_membership_id: string;
  corrects_event_id?: string | null;
  supersedes_event_id?: string | null;
  void?: { id: string; actor_membership_id: string; reason: string; created_at: string } | null;
};

export type TaskPage = { tasks: Task[]; next_cursor: string | null };
export type Page<T, K extends string> = { [P in K]: T[] } & { next_cursor: string | null };

export type Attachment = {
  id: string;
  subject_id?: string;
  task_id: string | null;
  uploader_membership_id?: string;
  uploader_user_id?: string;
  uploader_display_name: string;
  filename: string;
  media_type: string;
  size_bytes: number;
  created_at: string;
};

export type AttachmentPage = { attachments: Attachment[]; next_cursor: string | null };

export type InstructionVersion = { id: string; version_number: number; content: string; created_at: string };
export type InstructionChangeRequest = {
  id: string; base_version_id: string | null; proposed_content: string; reason: string | null;
  requested_by_membership_id: string; status: 'pending' | 'approved' | 'rejected' | 'withdrawn';
  reviewed_by_membership_id: string | null; reviewed_at: string | null; review_comment: string | null; created_at: string;
};
export type CareNote = {
  id: string; workspace_id?: string; subject_id?: string; kind: 'observation' | 'incident' | 'comment';
  body: string; author_display_name: string; created_at: string; task_id: string | null;
  author_membership_id?: string; reply_to_note_id?: string | null; thread_parent_note_id?: string | null;
  supersedes_note_id?: string | null; root_note_id?: string; reply_count?: number;
};
export type Participant = { id: string; membership_id: string; user_id: string; display_name: string; role: string; relationship_label: string | null; revoked_at: string | null };
export type Invitation = { id: string; email: string; subject_id: string | null; subject_role: string | null; status: string; expires_at: string; accepted_at: string | null; revoked_at: string | null };
export type IncomingInvitation = {
  id: string; workspace_id: string; workspace_name: string; inviter_name: string;
  workspace_role: 'admin' | 'member'; subject_name: string | null; subject_role: 'responsible' | 'caregiver' | null;
  created_at: string; expires_at: string;
};
export type Membership = {
  id: string; user_id: string; display_name: string; email: string; role: 'admin' | 'member'; status: 'active' | 'revoked';
  account_status: string; email_verified_at: string | null; totp_enabled?: boolean; account_verified?: boolean; revoked_at: string | null; created_at: string;
};

export type SearchResult = {
  id: string;
  type: string;
  workspace_id: string;
  workspace_name: string;
  subject_id: string;
  subject_name: string;
  title: string;
  snippet: string;
  status: string;
};

export class ApiError extends Error {
  constructor(readonly code: string, readonly status = 0, readonly retryAfterMs = 0) {
    super(code);
  }
}

const TOKEN_KEY = 'cargocare.web.session';
export const API_BASE = import.meta.env.VITE_API_URL ?? '';

function retryAfter(value: string | null) {
  if (!value) return 0;
  const seconds = Number(value);
  return Number.isFinite(seconds) ? Math.max(0, seconds * 1000) : Math.max(0, Date.parse(value) - Date.now()) || 0;
}

export function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

export function setToken(token: string | null) {
  if (token) localStorage.setItem(TOKEN_KEY, token);
  else localStorage.removeItem(TOKEN_KEY);
}

export async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers = new Headers(init.headers);
  headers.set('Accept', 'application/json');
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  if (init.body != null && !(init.body instanceof FormData)) {
    headers.set('Content-Type', 'application/json');
  }
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { ...init, headers });
  } catch {
    throw new ApiError('network_error');
  }
  if (response.status === 401 && path !== '/v1/auth/login') {
    setToken(null);
    window.dispatchEvent(new Event('cargocare:unauthorized'));
  }
  if (response.status === 204) return {} as T;
  const data = await response.json().catch(() => null);
  if (!response.ok) {
    throw new ApiError(data?.error?.code ?? 'server_error', response.status, retryAfter(response.headers.get('Retry-After')));
  }
  return data as T;
}

async function requestBlob(path: string): Promise<Blob> {
  const headers = new Headers();
  const token = getToken();
  if (token) headers.set('Authorization', `Bearer ${token}`);
  let response: Response;
  try {
    response = await fetch(`${API_BASE}${path}`, { headers });
  } catch {
    throw new ApiError('network_error');
  }
  if (response.status === 401) {
    setToken(null);
    window.dispatchEvent(new Event('cargocare:unauthorized'));
  }
  if (!response.ok) {
    const data = await response.json().catch(() => null);
    throw new ApiError(data?.error?.code ?? 'server_error');
  }
  return response.blob();
}

export type Contact = { user_id: string; display_name: string; contact_code: string };
export type ContactRequest = { id: string; requester: { id: string; display_name: string; contact_code: string }; created_at: string };
export type Message = { id: string; sequence: string; sender_user_id: string; body: string; created_at: string; client_request_id?: string };
export type Conversation = { id: string; kind: 'direct' | 'group' | 'channel'; title: string; can_send: boolean; send_disabled_reason: string | null; unread_count: number; last_read_sequence: string; last_message: Message | null; role: 'admin' | 'member' };
export type ConversationMember = Contact & { role: 'admin' | 'member'; status: 'active' | 'removed' | 'left' };
const segment = encodeURIComponent;
const pageQuery = (after?: string | null) => after ? `?after=${segment(after)}` : '';

export const api = {
  realtimeTicket: () => request<{ ticket: string; expires_at: string }>('/v1/realtime/ticket', { method: 'POST' }),
  contacts: (after?: string | null) => request<Page<Contact, 'contacts'>>(`/v1/contacts${pageQuery(after)}`),
  contactRequests: (after?: string | null) => request<Page<ContactRequest, 'requests'>>(`/v1/contact-requests/incoming${pageQuery(after)}`),
  lookupContact: (contact_code: string) => request<{ user: { display_name: string; contact_code: string } | null }>('/v1/contacts/lookup', { method: 'POST', body: JSON.stringify({ contact_code }) }),
  requestContact: (target: { email: string } | { contact_code: string }, client_request_id: string) => request('/v1/contact-requests', { method: 'POST', body: JSON.stringify({ ...target, client_request_id }) }),
  resolveContact: (id: string, action: 'accept' | 'decline') => request(`/v1/contact-requests/${segment(id)}/${action}`, { method: 'POST' }),
  removeContact: (id: string) => request(`/v1/contacts/${segment(id)}/remove`, { method: 'POST' }),
  conversations: (after?: string | null) => request<Page<Conversation, 'conversations'>>(`/v1/conversations${pageQuery(after)}`),
  conversation: (id: string) => request<{ conversation: Conversation; members: ConversationMember[] }>(`/v1/conversations/${segment(id)}`),
  createConversation: (body: { kind: 'direct'; recipient_user_id: string; workspace_id?: string } | { kind: 'group' | 'channel'; title: string; member_user_ids: string[]; client_request_id: string }) => request<{ conversation: Conversation }>('/v1/conversations', { method: 'POST', body: JSON.stringify(body) }),
  renameConversation: (id: string, title: string) => request<{ conversation: Conversation }>(`/v1/conversations/${segment(id)}`, { method: 'PUT', body: JSON.stringify({ title }) }),
  addConversationMembers: (id: string, user_ids: string[]) => request(`/v1/conversations/${segment(id)}/members`, { method: 'POST', body: JSON.stringify({ user_ids }) }),
  changeConversationRole: (id: string, member: ConversationMember, role: 'admin' | 'member') => request(`/v1/conversations/${segment(id)}/members/${segment(member.user_id)}/role`, { method: 'PUT', body: JSON.stringify({ role, expected_role: member.role }) }),
  removeConversationMember: (id: string, userId: string) => request(`/v1/conversations/${segment(id)}/members/${segment(userId)}/remove`, { method: 'POST' }),
  leaveConversation: (id: string) => request(`/v1/conversations/${segment(id)}/leave`, { method: 'POST' }),
  messages: (id: string, cursor?: { before?: string; after?: string }) => request<Page<Message, 'messages'>>(`/v1/conversations/${segment(id)}/messages${cursor?.before ? `?before=${segment(cursor.before)}` : cursor?.after ? `?after=${segment(cursor.after)}` : ''}`),
  sendMessage: (id: string, body: string, client_request_id: string) => request<{ message: Message }>(`/v1/conversations/${segment(id)}/messages`, { method: 'POST', body: JSON.stringify({ body, client_request_id }) }),
  readConversation: (id: string, through_sequence: string) => request<{ last_read_sequence: string; unread_count: number }>(`/v1/conversations/${segment(id)}/read`, { method: 'POST', body: JSON.stringify({ through_sequence }) }),
  notifications: () => request<{ notifications: CareNotification[]; unread_count: number; next_refresh_at?: string | null }>('/v1/notifications'),
  readNotification: (id: string) => request<void>(`/v1/notifications/${encodeURIComponent(id)}/read`, { method: 'POST' }),
  readAllNotifications: () => request<void>('/v1/notifications/read-all', { method: 'POST' }),
  pushPublicKey: () => request<{ public_key: string | null }>('/v1/push/public-key'),
  savePushSubscription: (subscription: { endpoint: string; keys: { p256dh: string; auth: string } }) => request<void>('/v1/push/subscriptions', { method: 'POST', body: JSON.stringify(subscription) }),
  deletePushSubscription: (endpoint: string) => request<void>('/v1/push/subscriptions', { method: 'DELETE', body: JSON.stringify({ endpoint }) }),
  profilePhoto: (path: string) => requestBlob(path),
  uploadUserProfilePhoto: (file: File) => {
    const body = new FormData(); body.append('file', file);
    return request<void>('/v1/me/profile-photo', { method: 'PUT', body });
  },
  deleteUserProfilePhoto: () => request<void>('/v1/me/profile-photo/delete', { method: 'POST' }),
  notes: (folderId?: string | null, after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (folderId !== undefined && folderId !== null) query.set('folder_id', folderId);
    if (after) query.set('after', after);
    return request<Page<Note, 'notes'>>(`/v1/notes?${query}`);
  },
  createNote: (input: { title: string; content_markdown: string; folder_id: string | null }) =>
    request<{ note: Note }>('/v1/notes', { method: 'POST', body: JSON.stringify(input) }),
  updateNote: (id: string, input: { title: string; content_markdown: string; folder_id: string | null }) =>
    request<{ note: Note }>(`/v1/notes/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify(input) }),
  deleteNote: (id: string) => request<void>(`/v1/notes/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  noteFolders: (after?: string) => request<Page<NoteFolder, 'folders'>>(`/v1/notes/folders?limit=100${after ? `&after=${encodeURIComponent(after)}` : ''}`),
  createNoteFolder: (name: string, parentFolderId: string | null = null) =>
    request<{ folder: NoteFolder }>('/v1/notes/folders', { method: 'POST', body: JSON.stringify({ name, parent_folder_id: parentFolderId }) }),
  updateNoteFolder: (id: string, name: string, parentFolderId?: string | null) =>
    request<{ folder: NoteFolder }>(`/v1/notes/folders/${encodeURIComponent(id)}`, { method: 'PATCH', body: JSON.stringify({ name, ...(parentFolderId !== undefined ? { parent_folder_id: parentFolderId } : {}) }) }),
  deleteNoteFolder: (id: string) => request<void>(`/v1/notes/folders/${encodeURIComponent(id)}`, { method: 'DELETE' }),
  uploadSubjectProfilePhoto: (workspaceId: string, subjectId: string, file: File) => {
    const body = new FormData(); body.append('file', file);
    return request<void>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/subjects/${encodeURIComponent(subjectId)}/profile-photo`, { method: 'PUT', body });
  },
  deleteSubjectProfilePhoto: (workspaceId: string, subjectId: string) =>
    request<void>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/subjects/${encodeURIComponent(subjectId)}/profile-photo/delete`, { method: 'POST' }),
  me: () => request<{ user: User }>('/v1/me'),
  login: (email: string, password: string) =>
    request<LoginResponse>('/v1/auth/login', {
      method: 'POST', body: JSON.stringify({ email: email.trim(), password }),
    }),
  completeTotpLogin: (challengeToken: string, code: string, recovery = false) =>
    request<{ access_token: string; user: User }>('/v1/auth/login/totp', {
      method: 'POST', body: JSON.stringify(recovery
        ? { challenge_token: challengeToken, recovery_code: code.trim() }
        : { challenge_token: challengeToken, code: code.trim() }),
    }),
  totpStatus: () => request<{ enabled: boolean; enrolled_at: string | null }>('/v1/auth/totp'),
  beginTotpSetup: (password: string) =>
    request<{ secret: string; otpauth_url: string }>('/v1/auth/totp/setup', {
      method: 'POST', body: JSON.stringify({ password }),
    }),
  confirmTotpSetup: (code: string) =>
    request<{ status: 'enabled'; recovery_codes: string[] }>('/v1/auth/totp/confirm', {
      method: 'POST', body: JSON.stringify({ code: code.trim() }),
    }),
  disableTotp: (password: string, code: string, recovery = false) =>
    request<{ status: 'disabled' }>('/v1/auth/totp/disable', {
      method: 'POST', body: JSON.stringify(recovery
        ? { password, recovery_code: code.trim() }
        : { password, code: code.trim() }),
    }),
  register: (name: string, email: string, password: string, locale: string) =>
    request<{ access_token: string; user: User }>('/v1/auth/register', {
      method: 'POST', body: JSON.stringify({
        display_name: name.trim(), email: email.trim(), password, locale,
      }),
    }),
  requestPasswordReset: (email: string) =>
    request<{ status: 'recovery_requested'; message: string }>('/v1/auth/password-reset/request', {
      method: 'POST', body: JSON.stringify({ email: email.trim() }),
    }),
  confirmPasswordReset: (token: string, password: string, confirmation: string) =>
    request<{ status: 'password_reset'; sessions_revoked: boolean; notification_sent: boolean }>('/v1/auth/password-reset/confirm', {
      method: 'POST', body: JSON.stringify({ token: token.trim(), new_password: password, new_password_confirmation: confirmation }),
    }),
  logout: () => request('/v1/auth/logout', { method: 'POST' }),
  requestVerification: () => request<{ status: 'verification_sent' | 'already_verified' }>('/v1/auth/email-verification/request', { method: 'POST' }),
  confirmVerification: (token: string) => request<{ status: 'verified' }>('/v1/auth/email-verification/confirm', { method: 'POST', body: JSON.stringify({ token: token.trim() }) }),
  workspaces: (after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    return request<Page<Workspace, 'workspaces'>>(`/v1/workspaces?${query}`);
  },
  createWorkspace: (input: { kind: Workspace['kind']; name: string; timezone: string }) =>
    request<{ workspace: Workspace }>('/v1/workspaces', { method: 'POST', body: JSON.stringify(input) }),
  updateWorkspace: (workspaceId: string, input: { name: string; timezone: string }) =>
    request<{ workspace: Workspace }>(`/v1/workspaces/${workspaceId}`, { method: 'PUT', body: JSON.stringify(input) }),
  incomingInvitations: (after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    return request<Page<IncomingInvitation, 'invitations'>>(`/v1/invitations/incoming?${query}`);
  },
  acceptIncomingInvitation: (invitationId: string) =>
    request<{ status: 'accepted' | 'already_accepted'; workspace_id: string; membership_id: string }>(`/v1/invitations/incoming/${invitationId}/accept`, { method: 'POST' }),
  subjects: (workspaceId: string, after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    return request<Page<Subject, 'subjects'>>(`/v1/workspaces/${workspaceId}/subjects?${query}`);
  },
  createSubject: (workspaceId: string, input: { kind: Subject['kind']; display_name: string; details: Record<string, string>; membership_ids?: string[] }) =>
    request<{ subject: Subject }>(`/v1/workspaces/${workspaceId}/subjects`, { method: 'POST', body: JSON.stringify(input) }),
  subject: (workspaceId: string, subjectId: string) =>
    request<{ subject: Subject }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}`),
  updateSubject: (workspaceId: string, subjectId: string, input: { display_name: string; details: Record<string, string>; expected_revision: number }) =>
    request<{ subject: Subject }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}`, { method: 'PUT', body: JSON.stringify(input) }),
  instructions: (workspaceId: string, subjectId: string) =>
    request<{ care_plan_id: string; current_version: InstructionVersion | null }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/instructions`),
  instructionVersions: (workspaceId: string, subjectId: string, after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    return request<Page<InstructionVersion, 'versions'>>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/instruction-versions?${query}`);
  },
  publishInstructions: (workspaceId: string, subjectId: string, content: string, expectedVersionId: string | null) =>
    request<{ version: InstructionVersion }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/instructions`, { method: 'PUT', body: JSON.stringify({ content, expected_version_id: expectedVersionId }) }),
  instructionChangeRequests: (workspaceId: string, subjectId: string, after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    return request<Page<InstructionChangeRequest, 'change_requests'>>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/instruction-change-requests?${query}`);
  },
  createInstructionChangeRequest: (workspaceId: string, subjectId: string, input: { proposed_content: string; base_version_id: string | null; reason: string }) =>
    request<{ change_request: InstructionChangeRequest }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/instruction-change-requests`, { method: 'POST', body: JSON.stringify(input) }),
  resolveInstructionChangeRequest: (workspaceId: string, subjectId: string, requestId: string, action: 'approve' | 'reject' | 'withdraw', comment = '') =>
    request<{ change_request: InstructionChangeRequest; version?: InstructionVersion | null }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/instruction-change-requests/${requestId}/${action}`, {
      method: 'POST', ...(action === 'withdraw' ? {} : { body: JSON.stringify({ review_comment: comment }) }),
    }),
  careNotes: (workspaceId: string, subjectId: string, filters: { kind?: CareNote['kind']; taskId?: string; replyToNoteId?: string; after?: string; includeHistory?: boolean } = {}) => {
    const query = new URLSearchParams({ limit: '100' });
    if (filters.kind) query.set('kind', filters.kind);
    if (filters.taskId) query.set('task_id', filters.taskId);
    if (filters.replyToNoteId) query.set('reply_to_note_id', filters.replyToNoteId);
    if (filters.after) query.set('after', filters.after);
    if (filters.includeHistory) query.set('include_history', 'true');
    return request<Page<CareNote, 'notes'>>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/notes?${query}`);
  },
  createCareNote: (workspaceId: string, subjectId: string, kind: CareNote['kind'], body: string, taskId?: string, replyToNoteId?: string) =>
    request<{ note: CareNote }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/notes`, { method: 'POST', body: JSON.stringify({ kind, body, ...(taskId ? { task_id: taskId } : {}), ...(replyToNoteId ? { reply_to_note_id: replyToNoteId } : {}), client_request_id: crypto.randomUUID() }) }),
  subjectParticipants: (workspaceId: string, subjectId: string, includeRevoked = false, after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (includeRevoked) query.set('include_revoked', 'true');
    if (after) query.set('after', after);
    return request<Page<Participant, 'participants'>>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/participants?${query}`);
  },
  grantSubjectParticipant: (workspaceId: string, subjectId: string, membershipId: string, role: 'caregiver' | 'responsible' = 'caregiver') =>
    request<{ participant: Participant }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/participants`, { method: 'POST', body: JSON.stringify({ membership_id: membershipId, role }) }),
  revokeSubjectParticipant: (workspaceId: string, subjectId: string, accessId: string) =>
    request(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/participants/${accessId}/revoke`, { method: 'POST' }),
  invitations: (workspaceId: string, after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    return request<Page<Invitation, 'invitations'>>(`/v1/workspaces/${workspaceId}/invitations?${query}`);
  },
  acceptInvitation: (token: string) =>
    request<{ status: 'accepted' | 'already_accepted'; workspace_id: string; membership_id: string }>('/v1/invitations/accept', { method: 'POST', body: JSON.stringify({ token: token.trim() }) }),
  inviteCaregiverContact: (workspaceId: string, subjectId: string, contactUserId: string) =>
    request(`/v1/workspaces/${workspaceId}/invitations`, { method: 'POST', body: JSON.stringify({ contact_user_id: contactUserId, workspace_role: 'member', subject_id: subjectId, subject_role: 'caregiver' }) }),
  inviteWorkspaceContact: (workspaceId: string, target: { contact_user_id: string } | { email: string } | { contact_code: string }) =>
    request<{ invitation: Invitation }>(`/v1/workspaces/${workspaceId}/invitations`, { method: 'POST', body: JSON.stringify({ ...target, workspace_role: 'member' }) }),
  revokeInvitation: (workspaceId: string, invitationId: string) =>
    request(`/v1/workspaces/${workspaceId}/invitations/${invitationId}/revoke`, { method: 'POST' }),
  memberships: (workspaceId: string, options: { after?: string; status?: 'active' | 'revoked' | 'all' } = {}) => {
    const query = new URLSearchParams({ limit: '100', status: options.status ?? 'active' });
    if (options.after) query.set('after', options.after);
    return request<Page<Membership, 'memberships'>>(`/v1/workspaces/${workspaceId}/memberships?${query}`);
  },
  changeMembershipRole: (workspaceId: string, membershipId: string, role: Membership['role'], expectedRole: Membership['role']) =>
    request<{ membership: Membership }>(`/v1/workspaces/${workspaceId}/memberships/${membershipId}/role`, { method: 'PUT', body: JSON.stringify({ role, expected_role: expectedRole }) }),
  revokeMembership: (workspaceId: string, membershipId: string) =>
    request(`/v1/workspaces/${workspaceId}/memberships/${membershipId}/revoke`, { method: 'POST' }),
  dashboardToday: () => request<{ tasks: Task[] }>('/v1/dashboard/today?limit=100'),
  tasks: (workspaceId: string, subjectId: string, after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    return request<TaskPage>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks?${query}`);
  },
  personalTasks: (options: { from: string; to: string; after?: string }) => {
    const query = new URLSearchParams({ from: options.from, to: options.to, limit: '100' });
    if (options.after) query.set('after', options.after);
    return request<TaskPage>(`/v1/tasks?${query}`);
  },
  createScopedTask: (input: { title: string; description: string; scheduled_start: string; scheduled_end: string | null; assigned_user_ids?: string[]; process?: { phases: Array<{ title: string; steps: Array<{ title: string }> }> } }, workspaceId?: string) =>
    request<{ task: Task }>(workspaceId
      ? `/v1/workspaces/${workspaceId}/tasks`
      : '/v1/tasks', { method: 'POST', body: JSON.stringify(input) }),
  updateScopedTask: (taskId: string, input: { title: string; description: string; scheduled_start: string; scheduled_end: string | null; assigned_user_ids: string[]; expected_revision: number }, workspaceId?: string) =>
    request<{ task: Task }>(workspaceId
      ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}`
      : `/v1/tasks/${segment(taskId)}`, { method: 'PUT', body: JSON.stringify(input) }),
  updateScopedTaskInstructions: (taskId: string, content: string, expectedRevision: number, workspaceId?: string) => {
    const base = workspaceId ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `/v1/tasks/${segment(taskId)}`;
    return request<{ content: string; revision: number }>(`${base}/instructions`, { method: 'PUT', body: JSON.stringify({ content, expected_revision: expectedRevision }) });
  },
  cancelScopedTask: (taskId: string, input: { expected_revision: number; reason: string }, workspaceId?: string) =>
    request<{ task: Task }>(workspaceId
      ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}/cancel`
      : `/v1/tasks/${segment(taskId)}/cancel`, { method: 'POST', body: JSON.stringify(input) }),
  scopedTask: (taskId: string, workspaceId?: string) => request<{ task: Task }>(workspaceId
    ? `/v1/workspaces/${workspaceId}/tasks/${segment(taskId)}`
    : `/v1/tasks/${segment(taskId)}`),
  scopedTaskActivity: (taskId: string, after?: string | null, workspaceId?: string) => {
    const query = new URLSearchParams({ limit: '50' });
    if (after) query.set('after', after);
    return request<Page<TaskActivity, 'items'>>(`${workspaceId ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `/v1/tasks/${segment(taskId)}`}/activity?${query}`);
  },
  addScopedTaskComment: (taskId: string, detail: string, workspaceId?: string) =>
    request(`/v1/${workspaceId ? `workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `tasks/${segment(taskId)}`}/activity`, { method: 'POST', body: JSON.stringify({ detail }) }),
  addScopedTaskUpdate: (taskId: string, detail: string, workspaceId?: string) =>
    request(`/v1/${workspaceId ? `workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `tasks/${segment(taskId)}`}/updates`, { method: 'POST', body: JSON.stringify({ detail }) }),
  updateScopedTaskProcess: (taskId: string, input: { expected_revision: number; process: { phases: Array<{ id?: string; title: string; steps: Array<{ id?: string; title: string; completed?: boolean }> }> } }, workspaceId?: string) =>
    request<{ process: TaskProcess; revision: number }>(`${workspaceId ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `/v1/tasks/${segment(taskId)}`}/process`, { method: 'PUT', body: JSON.stringify(input) }),
  updateScopedTaskStep: (taskId: string, stepId: string, input: { expected_revision: number; completed: boolean }, workspaceId?: string) =>
    request<{ process: TaskProcess; revision: number }>(`${workspaceId ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `/v1/tasks/${segment(taskId)}`}/process/steps/${segment(stepId)}`, { method: 'PUT', body: JSON.stringify(input) }),
  scopedTaskEvents: (taskId: string, workspaceId?: string) => request<{ events: TaskEvent[] }>(workspaceId
    ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}/events`
    : `/v1/tasks/${segment(taskId)}/events`),
  recordScopedTaskEvent: (taskId: string, input: { event_type: 'completed' | 'not_done'; note: string; expected_task_revision: number }, workspaceId?: string) =>
    request<{ status: string }>(workspaceId
      ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}/events`
      : `/v1/tasks/${segment(taskId)}/events`, { method: 'POST', body: JSON.stringify(input) }),
  task: (workspaceId: string, subjectId: string, taskId: string) =>
    request<{ task: Task }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}`),
  updateTask: (workspaceId: string, subjectId: string, taskId: string, input: { title: string; description: string; scheduled_start: string; scheduled_end: string | null; assigned_membership_ids: string[]; expected_revision: number }) =>
    request<{ task: Task }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}`, { method: 'PUT', body: JSON.stringify(input) }),
  updateTaskProcess: (workspaceId: string, subjectId: string, taskId: string, input: { expected_revision: number; phases: Array<{ id?: string; title: string; steps: Array<{ id?: string; title: string; completed?: boolean }> }> }) =>
    request<{ task: Task; process: TaskProcess }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}/process`, { method: 'PUT', body: JSON.stringify(input) }),
  updateTaskStep: (workspaceId: string, subjectId: string, taskId: string, stepId: string, input: { expected_revision: number; completed: boolean }) =>
    request<{ process: TaskProcess; revision: number }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}/process/steps/${segment(stepId)}`, { method: 'PUT', body: JSON.stringify(input) }),
  taskActivity: (workspaceId: string, subjectId: string, taskId: string, after?: string | null) => {
    const query = new URLSearchParams({ limit: '50' });
    if (after) query.set('after', after);
    return request<Page<TaskActivity, 'items'>>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}/activity?${query}`);
  },
  cancelTask: (workspaceId: string, subjectId: string, taskId: string, expectedRevision: number, reason: string) =>
    request<{ task: Task }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}/cancel`, { method: 'POST', body: JSON.stringify({ expected_revision: expectedRevision, reason }) }),
  taskEvents: (workspaceId: string, subjectId: string, taskId: string, after?: string) => {
    const query = new URLSearchParams({ limit: '100' });
    if (after) query.set('after', after);
    return request<Page<TaskEvent, 'events'>>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}/events?${query}`);
  },
  recordTaskEvent: (workspaceId: string, subjectId: string, taskId: string, input: { event_type: 'completed' | 'not_done'; note: string; performed_at: string; instruction_version_id: string | null; supersedes_event_id: string | null; corrects_event_id: string | null; client_request_id: string; expected_task_revision: number }) =>
    request<{ event: TaskEvent }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}/events`, { method: 'POST', body: JSON.stringify(input) }),
  voidTaskEvent: (workspaceId: string, subjectId: string, taskId: string, eventId: string, input: { reason: string; client_request_id: string; expected_task_revision: number }) =>
    request<{ void: NonNullable<TaskEvent['void']> }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks/${taskId}/events/${eventId}/void`, { method: 'POST', body: JSON.stringify(input) }),
  createTask: (workspaceId: string, subjectId: string, input: {
    title: string; description: string; scheduled_start: string; scheduled_end: string | null;
    assigned_membership_ids: string[];
    recurrence?: { frequency: 'daily' | 'weekly'; weekdays: number[]; until: string };
    process?: { phases: Array<{ title: string; steps: Array<{ title: string }> }> };
    client_request_id?: string;
  }) => request<{ task?: Task; tasks?: Task[] }>(`/v1/workspaces/${workspaceId}/subjects/${subjectId}/tasks`, { method: 'POST', body: JSON.stringify(input) }),
  agendaTasks: (workspaceId: string, options: { from: string; to: string; subjectId?: string; after?: string; mine?: boolean; createdByMe?: boolean }) => {
    const query = new URLSearchParams({ from: options.from, to: options.to, limit: '100' });
    if (options.subjectId) query.set('subject_id', options.subjectId);
    if (options.after) query.set('after', options.after);
    if (options.mine) query.set('mine', 'true');
    if (options.createdByMe) query.set('created_by_me', 'true');
    const path = options.subjectId
      ? `/v1/workspaces/${workspaceId}/subjects/${options.subjectId}/tasks?${query}`
      : `/v1/workspaces/${workspaceId}/tasks?${query}`;
    return request<TaskPage>(path);
  },
  attachments: (workspaceId: string, subjectId: string, after?: string, taskId?: string) => {
    const query = new URLSearchParams({ limit: '10' });
    if (after) query.set('after', after);
    if (taskId) query.set('task_id', taskId);
    return request<AttachmentPage>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/subjects/${encodeURIComponent(subjectId)}/attachments?${query}`);
  },
  uploadAttachment: (workspaceId: string, subjectId: string, file: File, clientRequestId: string, taskId?: string) => {
    const body = new FormData();
    body.append('file', file, file.name);
    const query = new URLSearchParams({ client_request_id: clientRequestId });
    if (taskId) query.set('task_id', taskId);
    return request<{ attachment: Attachment }>(`/v1/workspaces/${encodeURIComponent(workspaceId)}/subjects/${encodeURIComponent(subjectId)}/attachments?${query}`, { method: 'POST', body });
  },
  attachmentContent: (workspaceId: string, subjectId: string, attachmentId: string) =>
    requestBlob(`/v1/workspaces/${encodeURIComponent(workspaceId)}/subjects/${encodeURIComponent(subjectId)}/attachments/${encodeURIComponent(attachmentId)}/content`),
  deleteAttachment: (workspaceId: string, subjectId: string, attachmentId: string) =>
    request(`/v1/workspaces/${encodeURIComponent(workspaceId)}/subjects/${encodeURIComponent(subjectId)}/attachments/${encodeURIComponent(attachmentId)}/delete`, { method: 'POST' }),
  scopedTaskAttachments: (taskId: string, after?: string | null, workspaceId?: string) => {
    const query = new URLSearchParams({ limit: '10' });
    if (after) query.set('after', after);
    const base = workspaceId ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `/v1/tasks/${segment(taskId)}`;
    return request<AttachmentPage>(`${base}/attachments?${query}`);
  },
  uploadScopedTaskAttachment: (taskId: string, file: File, clientRequestId: string, workspaceId?: string) => {
    const body = new FormData(); body.append('file', file, file.name);
    const query = new URLSearchParams({ client_request_id: clientRequestId });
    const base = workspaceId ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `/v1/tasks/${segment(taskId)}`;
    return request<{ attachment: Attachment }>(`${base}/attachments?${query}`, { method: 'POST', body });
  },
  scopedTaskAttachmentContent: (taskId: string, attachmentId: string, workspaceId?: string) => {
    const base = workspaceId ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `/v1/tasks/${segment(taskId)}`;
    return requestBlob(`${base}/attachments/${segment(attachmentId)}/content`);
  },
  deleteScopedTaskAttachment: (taskId: string, attachmentId: string, workspaceId?: string) => {
    const base = workspaceId ? `/v1/workspaces/${segment(workspaceId)}/tasks/${segment(taskId)}` : `/v1/tasks/${segment(taskId)}`;
    return request(`${base}/attachments/${segment(attachmentId)}/delete`, { method: 'POST' });
  },
  search: (scope: string, query: string) =>
    request<{ results: SearchResult[]; has_more: boolean }>(`/v1/search?${new URLSearchParams({ scope, q: query })}`),
};
