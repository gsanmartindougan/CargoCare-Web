import assert from 'node:assert/strict';
import {createServer as createHTTPServer} from 'node:http';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const path='/v1/workspaces/11/subjects';
const detail=`${path}/3`;

test('project controls create, update and archive a project and manage standalone content',async()=>{
  const entry=`
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
      import {ProjectDetails} from '/src/project-detail.jsx';
      const client=new QueryClient({defaultOptions:{queries:{retry:false}}});
      function Fixture(){const projects=useQuery({queryKey:['projects','11'],queryFn:async()=> (await (await fetch('${path}',{headers:{Authorization:'Bearer fixture'}})).json()).subjects});
      return React.createElement(ProjectDetails,{projects,space:{id:'11',role:'admin',kind:'business'},account:{id:'7'},token:'fixture'});}
      createRoot(document.querySelector('#root')).render(React.createElement(QueryClientProvider,{client},React.createElement(Fixture)));
  `;
  const server=await createServer({configFile:false,esbuild:{jsx:'automatic'},server:{middlewareMode:true,ws:false},clearScreen:false,
    optimizeDeps:{include:['react','react-dom/client','react/jsx-dev-runtime','@tanstack/react-query']},plugins:[{
      name:'project-detail-fixture',resolveId:id=>id==='/fixture-entry.js'?id:null,load:id=>id==='/fixture-entry.js'?entry:null,
    }]});
  const http=createHTTPServer(server.middlewares);
  let browser;
  try {
    await new Promise(resolve=>http.listen(0,'127.0.0.1',resolve));
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage();
    page.setDefaultTimeout(5000);
    const errors=[], unexpected=[], writes=[];
    page.on('pageerror',error=>errors.push(error.message));
    let subject, version=null;
    const items=[], notes=[];
    await page.route('**/project-detail-fixture',route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/fixture-entry.js"></script>'}));
    await page.route('**/v1/**',async route=>{
      const request=route.request(), url=new URL(request.url()), method=request.method();
      const json=(value,status=200)=>route.fulfill({json:value,status});
      if(request.headers().authorization==='Bearer fixture'){
        if(method==='GET'&&url.pathname===path) return json({subjects:subject&&!subject.archived_at?[subject]:[]});
        if(method==='POST'&&url.pathname===path) {
          const body=request.postDataJSON();
          assert.equal(body.kind,'person');
          subject={...body,id:'3',revision:1};return json({subject},201);
        }
        if(method==='GET'&&url.pathname===detail) return json({subject});
        if(method==='PUT'&&url.pathname===detail) {
          const {expected_revision,...body}=request.postDataJSON();
          assert.equal(expected_revision,1);
          subject={...subject,...body,revision:2};return json({subject});
        }
        if(method==='POST'&&url.pathname===`${detail}/archive`) {
          assert.deepEqual(request.postDataJSON(),{expected_revision:2});
          subject={...subject,archived_at:'2026-03-01T00:00:00Z',revision:3};return json({subject});
        }
        if(url.pathname===`${detail}/instructions`){
          if(method==='GET') return json({current_version:version});
          assert.deepEqual(request.postDataJSON(),{content:'Instrucciones generales',expected_version_id:null});
          version={id:'21',version_number:1,content:'Instrucciones generales'};return json({version},201);
        }
        if(method==='GET'&&url.pathname===`${detail}/notes/15`&&notes.length) return json({note:{...notes[0],author_display_name:'Autora de prueba',created_at:'2026-03-01T10:00:00Z'}});
        if(url.pathname===`${detail}/notes`&&!url.searchParams.has('task_id')){
          if(method==='GET') {
            const kind=url.searchParams.get('kind');
            const history=url.searchParams.get('include_history')==='true'?[{id:'16',kind:'observation',body:'Texto anterior',superseded_by_note_id:'15'}]:[];
            return json({notes:[{id:'14',task_id:'9',body:'Nota de tarea'},...notes,...history].filter(note=>!kind||note.kind===kind),next_cursor:null});
          }
          const {client_request_id,...body}=request.postDataJSON();
          assert.ok(client_request_id);
          assert.deepEqual(body,{kind:'observation',body:'Nota general'});
          notes.push({id:'15',task_id:null,...body});return json({note:notes[0]},201);
        }
        if(url.pathname===`${detail}/attachments`){
          if(method==='GET'&&[...url.searchParams.keys()].join()==='limit') return json({attachments:items,next_cursor:null});
          if(method==='POST'&&[...url.searchParams.keys()].join()==='client_request_id'){
            writes.push(request.postData());
            items.push({id:'42',filename:'ficha.pdf',uploader_display_name:'Admin'});
            return json({status:'ready',attachment:items[0]},201);
          }
        }
      }
      unexpected.push(`${method} ${url.pathname}${url.search}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    await page.goto(`http://127.0.0.1:${http.address().port}/project-detail-fixture`);
    await page.getByRole('button',{name:'Nuevo proyecto'}).click();
    const dialog=page.getByRole('dialog');
    await dialog.getByLabel('Nombre del proyecto').fill('Proyecto inicial');
    await dialog.getByRole('button',{name:'Crear proyecto'}).click();
    await dialog.getByRole('heading',{name:'Proyecto inicial'}).waitFor();
    await dialog.getByRole('button',{name:'Cerrar panel'}).click();
    await page.getByRole('button',{name:'Ver ficha de Proyecto inicial'}).click();
    await dialog.getByRole('heading',{name:'Proyecto inicial'}).waitFor();
    await dialog.getByRole('button',{name:'Editar proyecto'}).click();
    await dialog.getByLabel('Nombre del proyecto').fill('Proyecto editado');
    await dialog.getByRole('button',{name:'Guardar proyecto'}).click();
    await dialog.getByRole('heading',{name:'Proyecto editado'}).waitFor();
    await dialog.getByRole('button',{name:'Editar instrucciones'}).click();
    await dialog.getByLabel('Contenido de las instrucciones').fill('Instrucciones generales');
    await dialog.getByRole('button',{name:'Publicar instrucciones'}).click();
    await dialog.getByText('Versión vigente: 1').waitFor();
    await dialog.getByText('Notas e incidencias del proyecto').click();
    await dialog.getByLabel('Texto de la nota').fill('Nota general');
    await dialog.getByRole('button',{name:'Publicar nota'}).click();
    await dialog.getByText('Nota general',{exact:true}).waitFor();
    assert.equal(await dialog.getByText('Nota de tarea').count(),0);
    await dialog.getByText('Consultar nota original',{exact:true}).click();
    await dialog.getByText('Autora de prueba',{exact:true}).waitFor();
    await dialog.getByLabel('Filtrar notas por tipo').selectOption('incident');
    await dialog.getByText('No hay notas sin tarea.',{exact:true}).waitFor();
    await dialog.getByLabel('Filtrar notas por tipo').selectOption('observation');
    await dialog.getByRole('checkbox',{name:'Incluir versiones anteriores'}).check();
    await dialog.getByText('Texto anterior',{exact:true}).waitFor();
    await dialog.getByText('Versión anterior',{exact:true}).waitFor();
    await dialog.getByText('Archivos adjuntos del proyecto').click();
    await dialog.getByLabel('Archivo del proyecto').setInputFiles({name:'ficha.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-1.4 fixture')});
    await dialog.getByRole('button',{name:'Subir archivo'}).click();
    await dialog.getByRole('button',{name:'Descargar ficha.pdf'}).waitFor();
    assert.equal(writes.length,1);
    assert.match(writes[0],/name="file"; filename="ficha.pdf"/);
    page.once('dialog',prompt=>prompt.accept());
    await dialog.getByRole('button',{name:'Archivar proyecto'}).click();
    await dialog.getByText('Proyecto archivado.').waitFor();
    await dialog.getByRole('button',{name:'Cerrar panel'}).click();
    await dialog.waitFor({state:'detached'});
    await page.getByRole('button',{name:'Ver ficha de Proyecto editado'}).waitFor({state:'detached'});
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await new Promise(resolve=>http.close(resolve));
    await server.close();
  }
});
