const dayMs=86_400_000;

export const taskZone=(space,account)=>space?.timezone||account?.timezone||Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';

function dateFormatter(zone) {
  return new Intl.DateTimeFormat('en-CA',{timeZone:zone,year:'numeric',month:'2-digit',day:'2-digit',hour:'2-digit',minute:'2-digit',second:'2-digit',hourCycle:'h23'});
}

function wallTime(format,instant) {
  const {year,month,day,hour,minute,second}=Object.fromEntries(format.formatToParts(instant).map(({type,value})=>[type,value]));
  return `${year.padStart(4,'0')}-${month}-${day}T${hour}:${minute}:${second}`;
}

const parseWall=value=>Date.parse(`${value}Z`);

function matchingInstants(format,wall) {
  const naive=parseWall(wall);
  if(!Number.isFinite(naive))return [];
  // Probe offsets on either side of the civil time, then round-trip candidates across gaps/folds.
  const offsets=new Set([-2,-1,0,1,2].map(days=>{
    const probe=naive+days*dayMs;
    return parseWall(wallTime(format,probe))-probe;
  }));
  return [...offsets].map(offset=>naive-offset).filter(instant=>wallTime(format,instant)===wall).sort((a,b)=>a-b);
}

export function taskDateInput(value,zone) {
  return value?wallTime(dateFormatter(zone),new Date(value)).slice(0,16):'';
}

export function taskTimestamp(value,original,zone) {
  if(value===taskDateInput(original,zone))return original||null;
  if(!value)return null;
  const wall=/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/.test(value)?`${value}:00`:value;
  if(!/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(wall))throw new Error('Indica una fecha y hora válidas.');
  const [instant]=matchingInstants(dateFormatter(zone),wall);
  if(instant===undefined)throw new Error(`La fecha y hora seleccionadas no existen en ${zone}.`);
  // New ambiguous times take the earlier instant; unchanged edits preserve the stored instant.
  return new Date(instant).toISOString();
}

export function taskDayBoundary(date,zone,exclusive=false) {
  if(!/^\d{4}-\d{2}-\d{2}$/.test(date))return null;
  const naive=parseWall(`${date}T00:00:00`);
  if(!Number.isFinite(naive)||new Date(naive).toISOString().slice(0,10)!==date)return null;
  const target=naive+(exclusive?dayMs:0);
  const day=new Date(target).toISOString().slice(0,10);
  const format=dateFormatter(zone);
  const [midnight]=matchingInstants(format,`${day}T00:00:00`);
  if(midnight!==undefined)return new Date(midnight).toISOString();
  // A forward clock change can skip midnight or the whole day. Find the first instant after the gap.
  let lower=target-2*dayMs,upper=target+2*dayMs;
  while(upper-lower>1000) {
    const middle=lower+Math.floor((upper-lower)/2000)*1000;
    if(wallTime(format,middle).slice(0,10)<day)lower=middle;
    else upper=middle;
  }
  return new Date(upper).toISOString();
}
