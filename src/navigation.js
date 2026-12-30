const paths = {tasks:'/tareas', projects:'/proyectos',personal:'/tareas-personales',today:'/hoy',search:'/buscar',account:'/cuenta',admin:'/espacios',communications:'/mensajes',notes:'/notas',overview:'/notificaciones',service:'/estado'};
const params = {space:'espacio', project:'proyecto',filter:'estado',search:'q',cursor:'pagina',task:'tarea',from:'desde',to:'hasta',relation:'relacion'};
const defaults = {space:'',project:'',filter:'all',search:'',cursor:'',task:'',from:'',to:'',relation:''};
export const isAccountRoute=module=>['personal','today','search','account','communications','notes','overview','service'].includes(module);

export function readLocation(location) {
  const url = new URL(location, 'http://localhost');
  const module = Object.keys(paths).find(key=>paths[key]===url.pathname) || 'tasks';
  return {module, ...Object.fromEntries(Object.entries(params).map(([field,key])=>[field,isAccountRoute(module)&&['space','project'].includes(field)?defaults[field]:url.searchParams.get(key) || defaults[field]]))};
}

export function resolveSpace(spaces, requested, remembered) {
  return [requested,remembered].find(id=>spaces.some(space=>String(space.id)===id)) || String(spaces[0]?.id ?? '');
}

export function navigate(location, change) {
  const old = readLocation(location);
  const reset = (Object.hasOwn(change,'space') && old.space!==change.space) || (change.module && old.module!==change.module);
  const next = {...(reset ? {...old,...defaults,space:old.space} : old),...change};
  if(isAccountRoute(next.module)) {next.space='';next.project='';}
  const search = new URLSearchParams(Object.entries(params).filter(([field])=>next[field]!==defaults[field]).map(([field,key])=>[key,next[field]]));
  return paths[next.module] + (search.size ? `?${search}` : '');
}
