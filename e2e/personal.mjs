import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {preview} from 'vite';

const user={id:'41',display_name:'Ana Vidal',timezone:'Asia/Tokyo'};
const contacts=[{user_id:'54',display_name:'Marta Ruiz'}];
const scheduled_start='2026-12-29T15:00:00Z';

test('personal tasks use account-scoped lists, contacts and mutations without a workspace',async()=>{
  const server=await preview({build:{outDir:process.env.CARGOCARE_OUT_DIR||'dist'},preview:{port:0}});
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage({timezoneId:'Europe/Madrid'});
    page.setDefaultTimeout(4500);
    const base=`http://127.0.0.1:${server.httpServer.address().port}`;
    await page.addInitScript(()=>sessionStorage.setItem('cargocare.session','personal-fixture'));
    const requests=[],unexpected=[],writes=[],errors=[],items=[],attachments=[];
    const tasks=[{id:'92',title:'Asignada por Marta',created_by_user_id:'54',assigned_user_ids:['41'],assigned_names:['Ana Vidal'],status:'pending',revision:4,scheduled_start}];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/v1/**',async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname, method=req.method();
      const json=(value,status=200)=>route.fulfill({json:value,status});
      requests.push(`${method} ${path}`);
      if(req.headers().authorization==='Bearer personal-fixture') {
        if(method==='GET'&&path==='/v1/me')return json({user});
        if(method==='GET'&&path==='/v1/contacts')return json({contacts,next_cursor:null});
        if(method==='GET'&&path==='/v1/tasks') {
          if(url.searchParams.has('from')) {
            assert.equal(url.searchParams.get('from'),'2026-12-29T15:00:00.000Z');
            assert.equal(url.searchParams.get('to'),'2026-12-30T15:00:00.000Z');
            const after=url.searchParams.get('after');
            if(!after)return json({tasks:[tasks[0]],next_cursor:'later+page='});
            assert.equal(after,'later+page=');
            return json({tasks:[tasks[1]],next_cursor:null});
          }
          return json({tasks,next_cursor:null});
        }
        if(method==='GET'&&path==='/v1/workspaces'&&!new URL(page.url()).pathname.includes('personales'))return json({workspaces:[]});
        if(method==='POST'&&path==='/v1/tasks') {
          const body=req.postDataJSON();writes.push({path,body});
          const task={...body,id:'91',created_by_user_id:'41',status:'pending',revision:1,assigned_names:['Ana Vidal','Marta Ruiz']};
          tasks.push(task);return json({task},201);
        }
        if(method==='POST'&&path==='/v1/tasks/91/attachments/73/delete') {attachments.length=0;return route.fulfill({status:204});}
        const match=path.match(/^\/v1\/tasks\/(91|92)(?:\/(activity|attachments|events|cancel|instructions))?$/);
        if(match) {
          const task=tasks.find(item=>item.id===match[1]);
          const section=match[2];
          if(method==='GET'&&!section)return json({task});
          if(method==='GET'&&section==='activity')return json({items,next_cursor:null});
          if(method==='GET'&&section==='attachments')return json({attachments,next_cursor:null});
          if(method==='POST'&&section==='attachments') {
            assert.ok(url.searchParams.get('client_request_id'));
            assert.match(req.postData(),/filename="agenda.pdf"/);
            attachments.push({id:'73',filename:'agenda.pdf',size_bytes:12,uploader_user_id:'41'});
            return json({status:'ready'},201);
          }
          const body=req.postDataJSON();writes.push({path,body});
          if(method==='PUT'&&section==='instructions') {task.scope_instructions=body.content;task.revision++;return json({task});}
          if(method==='PUT'&&!section) {Object.assign(task,body,{revision:task.revision+1});return json({task});}
          if(method==='POST'&&section==='activity') {items.push({id:'1',kind:'comment',action:'comment.added',detail:body.detail});return json({item:items[0]},201);}
          if(method==='POST'&&section==='events') {task.status=body.event_type;task.revision++;items.push({id:'2',kind:'result',action:'task.result_recorded',event_type:body.event_type,detail:body.note});return json({status:task.status},201);}
        }
      }
      unexpected.push(`${method} ${path}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    await page.goto(`${base}/tareas-personales?espacio=11&proyecto=3`);
    await page.getByRole('heading',{name:'Tareas personales',exact:true}).waitFor();
    assert.equal(new URL(page.url()).search,'');
    assert.equal(await page.getByLabel('Espacio',{exact:true}).count(),0);
    await page.getByRole('button',{name:'Asignada por Marta',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Editar Asignada por Marta'}).count(),0);
    await page.getByRole('button',{name:'+ Nueva tarea',exact:true}).click();
    assert.equal(await page.getByLabel('Proyecto',{exact:true}).count(),0);
    await page.getByLabel('Título',{exact:true}).fill('Preparar agenda personal');
    await page.getByLabel('Inicio programado').fill('2026-12-30T00:00');
    await page.getByRole('checkbox',{name:'Marta Ruiz'}).check();
    await page.getByRole('button',{name:'Crear tarea',exact:true}).click();
    await page.getByRole('button',{name:'Preparar agenda personal',exact:true}).waitFor();
    assert.deepEqual(writes[0],{path:'/v1/tasks',body:{title:'Preparar agenda personal',description:'',scheduled_start:'2026-12-29T15:00:00.000Z',scheduled_end:null,assigned_user_ids:['41','54']}});
    await page.getByRole('button',{name:'Editar Preparar agenda personal'}).click();
    assert.equal(await page.getByLabel('Inicio programado').inputValue(),'2026-12-30T00:00');
    await page.getByLabel('Título',{exact:true}).fill('Agenda revisada');
    await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
    await page.getByRole('button',{name:'Abrir Agenda revisada'}).click();
    assert.equal(writes[1].path,'/v1/tasks/91');
    assert.equal(writes[1].body.expected_revision,1);
    assert.equal(writes[1].body.scheduled_start,writes[0].body.scheduled_start);
    await page.getByText('No hay archivos adjuntos.').waitFor();
    await page.getByLabel('Archivo',{exact:true}).setInputFiles({name:'agenda.pdf',mimeType:'application/pdf',buffer:Buffer.from('%PDF-fixture')});
    await page.getByRole('button',{name:'Subir archivo'}).click();
    await page.getByText('agenda.pdf',{exact:true}).waitFor();
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'Eliminar agenda.pdf'}).click();
    await page.getByText('No hay archivos adjuntos.').waitFor();
    await page.getByRole('button',{name:'Añadir instrucciones'}).click();
    await page.getByLabel('Instrucciones de la tarea').fill('Revisar el calendario');
    await page.getByRole('button',{name:'Guardar instrucciones'}).click();
    await page.getByText('Revisar el calendario',{exact:true}).waitFor();
    assert.deepEqual(writes[2],{path:'/v1/tasks/91/instructions',body:{expected_revision:2,content:'Revisar el calendario'}});
    await page.getByRole('button',{name:'Añadir comentario'}).click();
    await page.getByLabel('Comentario',{exact:true}).fill('Recordatorio personal');
    await page.getByRole('button',{name:'Publicar comentario'}).click();
    await page.getByText('Recordatorio personal',{exact:true}).waitFor();
    assert.deepEqual(writes[3],{path:'/v1/tasks/91/activity',body:{detail:'Recordatorio personal'}});
    await page.getByRole('button',{name:'Registrar resultado'}).click();
    await page.getByLabel('Nota del resultado').fill('Agenda lista');
    await page.getByRole('button',{name:'Guardar resultado'}).click();
    await page.getByText('Agenda lista',{exact:true}).waitFor();
    assert.deepEqual(writes[4],{path:'/v1/tasks/91/events',body:{event_type:'completed',note:'Agenda lista',expected_task_revision:3}});
    await page.getByRole('button',{name:'Cerrar panel'}).click();
    await page.getByRole('button',{name:'Abrir Asignada por Marta'}).click();
    await page.getByRole('button',{name:'Registrar resultado'}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Cancelar tarea'}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Añadir instrucciones'}).count(),0);
    await page.getByRole('button',{name:'Cerrar panel'}).click();
    await page.reload();
    await page.getByRole('row',{name:/Agenda revisada.*Completada/}).waitFor();
    await page.goto(`${base}/tareas-personales?desde=2026-12-30&hasta=2026-12-30&relacion=created&estado=completed`);
    await page.getByRole('row',{name:/Agenda revisada.*Completada/}).waitFor();
    assert.equal(await page.getByLabel('Relación con la tarea').inputValue(),'created');
    assert.equal(await page.getByRole('button',{name:'Asignada por Marta',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Siguiente página'}).count(),0);
    assert.ok(requests.every(entry=>!entry.includes('/workspaces')));
    assert.ok(requests.includes('POST /v1/tasks/91/attachments'));
    assert.ok(requests.includes('POST /v1/tasks/91/attachments/73/delete'));
    await page.getByRole('link',{name:'Tareas',exact:true}).click();
    await page.getByText('No tienes acceso a ningún espacio.').waitFor();
    await page.getByRole('link',{name:'Personal',exact:true}).click();
    await page.getByRole('button',{name:'Agenda revisada',exact:true}).waitFor();
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {await browser?.close();await new Promise(resolve=>server.httpServer.close(resolve));}
});
