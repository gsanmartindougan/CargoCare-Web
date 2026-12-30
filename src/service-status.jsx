import {useQuery} from '@tanstack/react-query';
import {api} from './api.js';

const checks=[['live','Proceso de la API','ok'],['ready','Base de datos y esquema','ready']];

function Check({name,label,expected}) {
  const query=useQuery({queryKey:['service-status',name],queryFn:async({signal})=>{
    const result=await api(`/health/${name}`,{signal});
    if(result.status!==expected)throw new Error('Respuesta inesperada');
    return result;
  }});
  return <section className="panel empty"><h2>{label}</h2><p role="status">{query.isFetching?'Comprobando…':query.isError?(query.error.status===503?'No disponible':'No se pudo comprobar'):'Disponible'}</p><button disabled={query.isFetching} onClick={()=>query.refetch()}>Comprobar de nuevo</button></section>;
}

export function ServiceStatus() {
  return <><div className="heading"><h1>Estado del servicio</h1></div>{checks.map(([name,label,expected])=><Check key={name} {...{name,label,expected}}/>)}</>;
}
