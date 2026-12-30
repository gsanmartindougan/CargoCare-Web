export class ApiError extends Error {
  constructor(status, details) {
    super(details?.message || `No se pudo completar la solicitud (${status}).`);
    this.status = status;
    this.code = details?.code;
  }
}

export async function api(path, {token, method='GET', body, signal} = {}) {
  const headers = {Accept:'application/json'};
  if (token) headers.Authorization = `Bearer ${token}`;
  if (body !== undefined) headers['Content-Type'] = 'application/json';
  const response = await fetch(path,{method,headers,signal,body:body===undefined ? undefined : JSON.stringify(body),cache:'no-store'});
  if (response.status===204) return null;
  const data = await response.json().catch(()=>null);
  if (!response.ok || !data) throw new ApiError(response.status,data?.error);
  return data;
}

export const spacesPath = '/v1/workspaces';
export const spacePath = space=>`${spacesPath}/${encodeURIComponent(space)}`;
export const projectsPath = space=>`${spacePath(space)}/subjects`;
export const projectPath = (space,project)=>`${projectsPath(space)}/${encodeURIComponent(project)}`;
export const sameId=(left,right)=>left!=null&&right!=null&&String(left)===String(right);
export const contactsPath = '/v1/contacts';
export const taskRequest = (space,project,task)=>`${space == null ? '/v1' : project ? projectPath(space,project) : spacePath(space)}/tasks${task ? `/${encodeURIComponent(task)}` : ''}`;

export function pagePath(path, after='', limit=50) {
  const [pathname,query] = path.split('?');
  const params = new URLSearchParams(query);
  params.set('limit',String(limit));
  if (after) params.set('after',after);
  else params.delete('after');
  return `${pathname}?${params}`;
}

export async function collection(path,key,auth) {
  const items = [];
  const visited = new Set();
  let after = '';
  do {
    if (visited.has(after)) throw new Error('El servidor devolvió una página repetida.');
    visited.add(after);
    const result = await api(pagePath(path,after,100),auth);
    items.push(...result[key]);
    after = result.next_cursor;
  } while (after);
  return items;
}

export function taskPayload({title,description,start,end,assignees,project,revision}) {
  return {title:title.trim(),description,scheduled_start:start,scheduled_end:end,
    [project ? 'assigned_membership_ids' : 'assigned_user_ids']:assignees,
    ...(revision ? {expected_revision:revision} : {})};
}
