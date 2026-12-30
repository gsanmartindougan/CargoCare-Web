import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createServer as createHTTPServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const project='/v1/workspaces/11/subjects/3';
const taskPath=`${project}/tasks/9`;
const inputLabel='Fecha y hora del resultado';
const entry=`
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
import {api} from '/src/api.js';
import {TaskActivity} from '/src/task-activity.jsx';
const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
function Fixture(){
  const {data:task}=useQuery({queryKey:['task','11','3','9'],queryFn:()=>api('${taskPath}',{token:'fixture'})});
  return task&&<TaskActivity task={task} space={{id:'11',role:'admin',membership_id:'7'}} account={{id:'1'}} token="fixture" archivedProject={location.search==='?archived'}/>;
}
createRoot(document.querySelector('#root')).render(<QueryClientProvider client={client}><Fixture/></QueryClientProvider>);
`;

async function fixture(run) {
  const cacheDir=await mkdtemp(join(tmpdir(),'task-results-'));
  const vite=await createServer({cacheDir,configFile:false,esbuild:{jsx:'automatic'},server:{middlewareMode:true,ws:false},
    optimizeDeps:{noDiscovery:true,include:['react','react-dom/client','react/jsx-dev-runtime','@tanstack/react-query']},plugins:[{
      name:'task-results-fixture',resolveId:id=>id==='/fixture-entry.jsx'?id:null,load:id=>id==='/fixture-entry.jsx'?entry:null,
    }]});
  const http=createHTTPServer(vite.middlewares);
  let browser;
  try {
    await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage({timezoneId:'Europe/Madrid'});
    page.setDefaultTimeout(4000);
    const unexpected=[],errors=[],writes=[],events=[],notes=[];
    const task={id:'9',subject_id:'3',status:'pending',revision:4,instruction_version_id:'21'};
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/task-results-fixture*',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/fixture-entry.jsx"></script>'}));
    await page.route('**/v1/**',async route=>{
      const request=route.request(),url=new URL(request.url()),method=request.method();
      const json=(value,status=200)=>route.fulfill({json:value,status});
      if(request.headers().authorization==='Bearer fixture'){
        if(method==='GET'&&url.pathname===taskPath) return json(task);
        if(method==='GET'&&url.pathname===`${taskPath}/activity`) return json({items:[],next_cursor:null});
        if(method==='GET'&&url.pathname===`${taskPath}/events`) return json({events,next_cursor:null});
        if(method==='GET'&&url.pathname===`${project}/notes`&&url.searchParams.get('task_id')==='9') return json({notes,next_cursor:null});
        if(method==='POST'&&[`${taskPath}/events`,`${project}/notes`].includes(url.pathname)){
          const body=request.postDataJSON();
          writes.push({path:url.pathname,body});
          if(url.pathname.endsWith('/notes')){
            const note={...body,id:'31',author_membership_id:'7'};
            notes.push(note);return json({note},201);
          }
          const event={...body,id:String(41+events.length)};
          events.unshift(event);
          Object.assign(task,{status:'completed',revision:task.revision+1,latest_event:event,head_event_id:event.id});
          return json({event},201);
        }
      }
      unexpected.push(`${method} ${url.pathname}${url.search}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    const url=`http://127.0.0.1:${http.address().port}/task-results-fixture`;
    await page.goto(url);
    await run({page,writes,url});
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await new Promise(resolve=>http.close(resolve));
    await vite.close();
    await rm(cacheDir,{recursive:true,force:true});
  }
}

function checkWrite(write,path,expected) {
  assert.equal(write.path,path);
  const {client_request_id,...body}=write.body;
  assert.match(client_request_id,/^[0-9a-f]{8}-(?:[0-9a-f]{4}-){3}[0-9a-f]{12}$/);
  assert.deepEqual(body,expected);
}

test('project result converts local care time to UTC and correction preserves it',()=>fixture(async({page,writes})=>{
  await page.getByRole('button',{name:'Registrar resultado',exact:true}).click();
  const performedAt=page.getByLabel(inputLabel);
  await performedAt.fill('2025-07-12T10:35');
  await page.getByLabel('Nota del resultado').fill('Resultado inicial');
  await page.getByRole('button',{name:'Guardar resultado'}).click();
  await page.getByText('Cambios guardados.').waitFor();
  const expected={event_type:'completed',note:'Resultado inicial',performed_at:'2025-07-12T08:35:00.000Z',expected_task_revision:4,instruction_version_id:'21',supersedes_event_id:null,corrects_event_id:null};
  checkWrite(writes[0],`${taskPath}/events`,expected);
  await page.getByText('Historial de resultados').click();
  await page.getByText('Resultado inicial',{exact:true}).waitFor();
  await page.getByRole('button',{name:'Corregir resultado #41',exact:true}).click();
  assert.equal(await performedAt.count(),0);
  await page.getByLabel('Motivo de corrección').fill('Resultado corregido');
  await page.getByRole('button',{name:'Guardar resultado'}).click();
  await page.getByText('Resultado corregido',{exact:true}).waitFor();
  checkWrite(writes[1],`${taskPath}/events`,{...expected,note:'Resultado corregido',expected_task_revision:5,supersedes_event_id:'41',corrects_event_id:'41'});
  assert.equal(writes.length,2);
}));

test('project task publishes a linked observation and refreshes the open notes list',()=>fixture(async({page,writes,url})=>{
  await page.getByText('Notas e incidencias de la tarea').click();
  await page.getByText('No hay notas asociadas a esta tarea.').waitFor();
  await page.getByRole('button',{name:'Añadir observación',exact:true}).click();
  await page.getByLabel('Observación',{exact:true}).fill('  Observación vinculada  ');
  await page.getByRole('button',{name:'Publicar observación'}).click();
  await page.getByText('Observación #31',{exact:true}).waitFor();
  await page.getByText('Observación vinculada',{exact:true}).waitFor();
  checkWrite(writes[0],`${project}/notes`,{kind:'observation',body:'Observación vinculada',task_id:'9'});
  assert.equal(writes.length,1);
  await page.goto(`${url}?archived`);
  await page.getByRole('heading',{name:'Actividad'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Añadir observación',exact:true}).count(),0);
}));
