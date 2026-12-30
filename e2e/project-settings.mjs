import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {createServer as createHTTPServer} from 'node:http';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const projects='/v1/workspaces/11/subjects';
const path=`${projects}/3`;

async function fixture(visit,{creating=false,role='admin',responsible=false,notePages}={}) {
  const cacheDir=await mkdtemp(join(tmpdir(),'cargocare-project-settings-'));
  const entry=`import React from 'react';
    import {createRoot} from 'react-dom/client';
    import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
    import {ProjectSettings} from '/src/project-settings.jsx';
    import css from '/src/styles.css?raw';
    document.head.append(Object.assign(document.createElement('style'),{textContent:css}));
    const root=createRoot(document.querySelector('#root'));
    root.render(React.createElement(QueryClientProvider,{client:new QueryClient({defaultOptions:{queries:{retry:false}}})},React.createElement(ProjectSettings,{
      token:'fixture',space:{id:'11',role:${JSON.stringify(role)},kind:'business',membership_id:'7'},account:{id:'9',account_verified:true},project:${creating?'undefined':'{id:"3",display_name:"Proyecto inicial"}'},onClose:()=>root.unmount()
    })));`;
  const server=await createServer({configFile:false,cacheDir,server:{middlewareMode:true,ws:false},appType:'custom',esbuild:{jsx:'automatic'},
    optimizeDeps:{noDiscovery:true,include:['react','react/jsx-runtime','react/jsx-dev-runtime','react-dom/client','@tanstack/react-query']},
    plugins:[{name:'project-settings-fixture',load:id=>id.endsWith('/project-settings-entry.jsx')?entry:null}]});
  const http=createHTTPServer(server.middlewares);
  let browser;
  try {
    await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(4000);
    let subject={id:'3',kind:'person',display_name:'Proyecto inicial',details:{allergies:'Polen'},revision:1};
    let version=null, notes=[], requests=[];
    const writes=[],unexpected=[],errors=[],noteCursors=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/project-settings-fixture',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/project-settings-entry.jsx"></script>'}));
    await page.route('**/v1/**',async route=>{
      const req=route.request(), url=new URL(req.url()), method=req.method();
      const json=(value,status=200)=>route.fulfill({json:value,status});
      if(req.headers().authorization==='Bearer fixture') {
        if(method==='GET') {
          if(url.pathname==='/v1/workspaces/11/memberships'&&creating) {
            const member=(id,display_name,overrides={})=>({id,display_name,status:'active',account_status:'active',account_verified:true,...overrides});
            return url.searchParams.get('after')==='14'?json({memberships:[member('16','Eva')],next_cursor:null}):json({memberships:[
              member('12','Ana'),member('13','No verificado',{account_verified:false}),member('14','Revocado',{status:'revoked'})],next_cursor:'14'});
          }
          if(url.pathname===path) return json({subject});
          if(url.pathname===`${path}/instructions`) return json({current_version:version});
          if(url.pathname===`${path}/instruction-versions`) return json({versions:version?[version]:[],next_cursor:null});
          if(url.pathname===`${path}/instruction-change-requests`&&(role==='admin'||responsible)) return json({change_requests:requests,next_cursor:null});
          if(url.pathname===`${path}/participants`&&role!=='admin') return json({participants:[{role:responsible?'responsible':'caregiver',membership_id:'7'}],next_cursor:null});
          if(url.pathname===`${path}/attachments`) return json({attachments:[],next_cursor:null});
          if(url.pathname===`${path}/notes`&&!url.searchParams.has('task_id')) {
            const cursor=url.searchParams.get('after')??'';
            noteCursors.push(cursor);
            if(!notePages) return json({notes:[{id:'98',task_id:'55',body:'Nota de tarea'},...notes],next_cursor:null});
            if(Object.hasOwn(notePages,cursor)) return json(notePages[cursor]);
          }
        } else {
          const body=req.postDataJSON();
          writes.push({method,path:url.pathname,body});
          if(method==='POST'&&url.pathname===projects) { subject={...subject,...body};return json({subject},201); }
          if(method==='PUT'&&url.pathname===path) {
            subject={...subject,display_name:body.display_name,details:body.details,revision:2};return json({subject});
          }
          if(method==='POST'&&url.pathname===`${path}/archive`) {
            subject={...subject,archived_at:'2026-03-01T00:00:00Z',revision:3};return json({subject});
          }
          if(method==='PUT'&&url.pathname===`${path}/instructions`) {
            version={id:'21',version_number:1,content:body.content};return json({version},201);
          }
          if(method==='POST'&&url.pathname===`${path}/instruction-change-requests`) {
            const change_request={id:'30',status:'pending',requested_by_membership_id:'7',...body};
            requests=[change_request];return json({change_request},201);
          }
          if(method==='POST'&&url.pathname===`${path}/instruction-change-requests/30/withdraw`) {
            requests=[{...requests[0],status:'withdrawn'}];return json({change_request:requests[0]});
          }
          if(method==='POST'&&url.pathname===`${path}/notes`) {
            const note={id:'99',...body};notes=[note];return json({note},201);
          }
        }
      }
      unexpected.push(`${method} ${url.pathname}${url.search}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    await page.goto(`http://127.0.0.1:${http.address().port}/project-settings-fixture`);
    const dialog=page.getByRole('dialog');
    await dialog.waitFor();
    await visit({dialog,page,writes,noteCursors});
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await new Promise(resolve=>http.close(resolve));
    await server.close();
    await rm(cacheDir,{recursive:true,force:true});
  }
}

test('creates a project and opens the saved detail',()=>fixture(async({dialog,writes})=>{
  await dialog.getByLabel('Nombre del proyecto').fill(' Proyecto nuevo ');
  await dialog.getByLabel('Tipo de proyecto').selectOption('pet');
  await dialog.getByLabel('Especie').fill('Gato');
  await dialog.getByRole('button',{name:'Crear proyecto'}).click();
  await dialog.getByRole('heading',{name:'Proyecto nuevo'}).waitFor();
  assert.deepEqual(writes,[{method:'POST',path:projects,body:{kind:'pet',display_name:'Proyecto nuevo',details:{species:'Gato',breed:'',birth_date:null,size:'',allergies:'',care_preferences:''}}}]);
},{creating:true}));

test('creates a project with the selected eligible caregiver membership IDs',()=>fixture(async({dialog,writes})=>{
  await dialog.getByLabel('Nombre del proyecto').fill('Proyecto con equipo');
  await dialog.getByRole('checkbox',{name:'Ana',exact:true}).check();
  await dialog.getByRole('checkbox',{name:'Eva',exact:true}).check();
  assert.equal(await dialog.getByRole('checkbox',{name:/No verificado|Revocado/}).count(),0);
  await dialog.getByRole('button',{name:'Crear proyecto'}).click();
  await dialog.getByRole('heading',{name:'Proyecto con equipo'}).waitFor();
  assert.deepEqual(writes.map(({body})=>body.membership_ids),[['12','16']]);
},{creating:true}));

test('updates and archives with the last observed revision',()=>fixture(async({dialog,page,writes})=>{
  await dialog.getByRole('button',{name:'Editar proyecto'}).click();
  await dialog.getByLabel('Nombre del proyecto').fill('Proyecto editado');
  await dialog.getByRole('button',{name:'Guardar proyecto'}).click();
  await dialog.getByRole('heading',{name:'Proyecto editado'}).waitFor();
  page.once('dialog',prompt=>prompt.accept());
  await dialog.getByRole('button',{name:'Archivar proyecto'}).click();
  await dialog.getByText('Proyecto archivado.',{exact:true}).waitFor();
  assert.deepEqual(writes.map(item=>item.body.expected_revision),[1,2]);
  assert.equal(writes[0].body.details.allergies,'Polen');
  assert.equal(await dialog.getByRole('button',{name:'Editar proyecto'}).count(),0);
}));

test('publishes the first project instructions with an explicit null version',()=>fixture(async({dialog,writes})=>{
  await dialog.getByRole('button',{name:'Editar instrucciones'}).click();
  await dialog.getByLabel('Contenido de las instrucciones').fill('Llamar antes de salir');
  await dialog.getByRole('button',{name:'Publicar instrucciones'}).click();
  await dialog.getByText('Versión vigente: 1').waitFor();
  await dialog.getByText('Versiones publicadas').click();
  await dialog.getByText('Versión 1',{exact:true}).waitFor();
  assert.deepEqual(writes,[{method:'PUT',path:`${path}/instructions`,body:{content:'Llamar antes de salir',expected_version_id:null}}]);
}));

test('a business responsible can propose and withdraw, not directly publish',()=>fixture(async({dialog,writes})=>{
  await dialog.getByRole('button',{name:'Proponer cambio'}).click();
  assert.equal(await dialog.getByRole('button',{name:'Editar instrucciones'}).count(),0);
  await dialog.getByLabel('Contenido de las instrucciones').fill('Avisar al equipo');
  await dialog.getByLabel('Motivo de la propuesta').fill('Nuevo turno');
  await dialog.getByRole('button',{name:'Enviar propuesta'}).click();
  await dialog.getByText('Solicitudes de cambio').click();
  await dialog.getByRole('button',{name:'Retirar propuesta'}).click();
  await dialog.getByText('Retirada',{exact:true}).waitFor();
  assert.deepEqual(writes,[{method:'POST',path:`${path}/instruction-change-requests`,body:{proposed_content:'Avisar al equipo',base_version_id:null,reason:'Nuevo turno'}},{method:'POST',path:`${path}/instruction-change-requests/30/withdraw`,body:null}]);
},{role:'member',responsible:true}));

test('caregiver posts a standalone note without task linkage',()=>fixture(async({dialog,writes})=>{
  await dialog.getByText('Notas e incidencias del proyecto').click();
  await dialog.getByLabel('Texto de la nota').fill('Observación general');
  await dialog.getByRole('button',{name:'Publicar nota'}).click();
  await dialog.getByText('Observación general',{exact:true}).waitFor();
  assert.equal(await dialog.getByText('Nota de tarea',{exact:true}).count(),0);
  assert.equal(await dialog.getByText('Solicitudes de cambio').count(),0);
  const [write]=writes;
  assert.match(write.body.client_request_id,/^[0-9a-f-]{36}$/);
  delete write.body.client_request_id;
  assert.deepEqual(write,{method:'POST',path:`${path}/notes`,body:{kind:'observation',body:'Observación general'}});
},{role:'member'}));

const taskNote={id:'98',task_id:'55',body:'Nota de tarea'};
test('skips task-only pages on opening notes and after clicking load more',()=>fixture(async({dialog,noteCursors})=>{
  await dialog.getByText('Notas e incidencias del proyecto').click();
  await dialog.getByText('Primera nota independiente',{exact:true}).waitFor();
  assert.deepEqual(noteCursors,['','cursor:1']);
  await dialog.getByRole('button',{name:'Cargar más'}).click();
  await dialog.getByText('Segunda nota independiente',{exact:true}).waitFor();
  assert.deepEqual(noteCursors,['','cursor:1','cursor:2','cursor:3']);
  assert.equal(await dialog.getByText('Primera nota independiente',{exact:true}).count(),1);
  assert.equal(await dialog.getByText('Nota de tarea',{exact:true}).count(),0);
  assert.equal(await dialog.getByRole('button',{name:'Cargar más'}).count(),0);
},{notePages:{
  '':{notes:[taskNote],next_cursor:'cursor:1'},
  'cursor:1':{notes:[{id:'91',body:'Primera nota independiente'}],next_cursor:'cursor:2'},
  'cursor:2':{notes:[taskNote],next_cursor:'cursor:3'},
  'cursor:3':{notes:[{id:'90',task_id:null,body:'Segunda nota independiente'}],next_cursor:null},
}}));

test('shows the empty state only after exhausting task-only notes',()=>fixture(async({dialog,noteCursors})=>{
  await dialog.getByText('Notas e incidencias del proyecto').click();
  await dialog.getByText('No hay notas sin tarea.',{exact:true}).waitFor();
  assert.deepEqual(noteCursors,['','cursor:1']);
  assert.equal(await dialog.getByRole('button',{name:'Cargar más'}).count(),0);
},{notePages:{'':{notes:[taskNote],next_cursor:'cursor:1'},'cursor:1':{notes:[taskNote],next_cursor:null}}}));
