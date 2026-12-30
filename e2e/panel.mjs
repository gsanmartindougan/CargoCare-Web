import assert from 'node:assert/strict';
import { test } from 'node:test';
import { chromium } from 'playwright-core';
import { preview } from 'vite';

const workspaces=[{id:'11',name:'Casa Olivo',role:'admin',kind:'business',membership_id:'701',timezone:'Europe/Madrid'},{id:'22',name:'Estudio',role:'caregiver',kind:'business',membership_id:'702',timezone:'Europe/Madrid'}];
const user={id:'41',display_name:'Ana Vidal'};
const projects={11:[{id:'91',display_name:'Proyecto Alba'},{id:'92',display_name:'Proyecto Beta'}],22:[{id:'93',display_name:'Proyecto Brisa'}]};
const task=(id,subject,title)=>({id,subject_id:subject,subject_name:projects[11].find(p=>p.id===subject)?.display_name||null,title,description:'',scheduled_start:'2026-12-29T15:00:00Z',scheduled_end:null,revision:4,status:'pending',assigned_membership_ids:[]});

test('la aplicación compilada mantiene el espacio global, guarda en el destino correcto y relee las tareas',async()=>{
  const server=await preview({build:{outDir:process.env.CARGOCARE_OUT_DIR||'dist'},preview:{port:0}});
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage({viewport:{width:1440,height:900},timezoneId:'America/New_York'});
    const base=`http://127.0.0.1:${server.httpServer.address().port}`;
    const unexpected=[],writes=[],errors=[];
    const records={'11':[task('80','91','Tarea inicial')],'22':[]};
    const history=[],events=[],notes=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/v1/**',async route=>{
      const req=route.request();const path=new URL(req.url()).pathname;const method=req.method();
      const json=(value,status=200)=>route.fulfill({status,json:value});
      if(path==='/v1/auth/login'&&method==='POST') return json({status:'totp_required',challenge_token:'fixture-challenge'});
      if(path==='/v1/auth/login/totp'&&method==='POST') {
        assert.deepEqual(req.postDataJSON(),{challenge_token:'fixture-challenge',code:'123456'});
        return json({user,access_token:'fixture-token'});
      }
      if(req.headers().authorization==='Bearer fixture-token') {
        if(path==='/v1/auth/logout'&&method==='POST') return route.fulfill({status:204});
        if(path==='/v1/me') return json({user});
        if(path==='/v1/dashboard/today') return json({tasks:[{id:'98',workspace_id:'11',workspace_name:'Casa Olivo',workspace_timezone:'Europe/Madrid',subject_id:'91',subject_name:'Proyecto Alba',title:'Tarea fuera de página',scheduled_start:'2026-12-29T15:00:00Z',status:'pending'}],next_cursor:null});
        if(path==='/v1/search') {const params=new URL(req.url()).searchParams;assert.equal(params.get('scope'),'tasks');assert.equal(params.get('q'),'fuera');return json({results:[{id:'98',type:'task',workspace_id:'11',subject_id:'91',subject_name:'Proyecto Alba',title:'Tarea fuera de página'}],has_more:false});}
        if(path==='/v1/workspaces') return json({workspaces,next_cursor:null});
        const match=path.match(/^\/v1\/workspaces\/(11|22)\/(.+)$/);
        if(match) {
          const [,space,tail]=match;
          if(tail==='subjects') return json({subjects:new URL(req.url()).searchParams.get('include_archived')==='true'?[...projects[space],{id:'98',display_name:'Proyecto histórico',archived_at:'2026-01-01T00:00:00Z'}]:projects[space],next_cursor:null});
          if(tail==='memberships'&&space==='11') return json({memberships:[{id:'701',user_id:'41',display_name:'Ana Vidal',status:'active',account_status:'active'},{id:'771',user_id:'54',display_name:'Marta Ruiz',status:'active',account_status:'active'}]});
          if(/^subjects\/(91|92)\/participants$/.test(tail)&&space==='11') return json({participants:[{id:'995',membership_id:'771',user_id:'54',display_name:'Marta Ruiz',role:'caregiver'}]});
          if(tail==='subjects/91/attachments'&&space==='11'&&method==='GET'&&new URL(req.url()).searchParams.get('task_id')==='80') return json({attachments:[],next_cursor:null});
          if(tail==='subjects/92/attachments'&&space==='11'&&method==='GET'&&new URL(req.url()).searchParams.get('task_id')==='81') return json({attachments:[],next_cursor:null});
          if(tail==='subjects/92/tasks/81/activity'&&space==='11'&&method==='GET') return json({items:[],next_cursor:null});
          if(tail==='subjects/91/tasks/98/activity'&&space==='11'&&method==='GET') return json({items:[],next_cursor:null});
          if(tail==='subjects/91/attachments'&&space==='11'&&method==='GET'&&new URL(req.url()).searchParams.get('task_id')==='98') return json({attachments:[],next_cursor:null});
          if(tail==='subjects/91/tasks/98'&&space==='11'&&method==='GET') return json({task:task('98','91','Tarea fuera de página')});
          const activity=tail.match(/^subjects\/91\/tasks\/80\/(activity|events)$/);
          if(tail==='subjects/91/notes'&&space==='11') {
            if(method==='GET'&&new URL(req.url()).searchParams.get('task_id')==='80') return json({notes,next_cursor:null});
            if(method==='POST') {const body=req.postDataJSON();writes.push({method,path,body});const note={id:String(90+notes.length),author_membership_id:'701',...body};notes.unshift(note);return json({note},201);}
          }
          if(activity&&space==='11') {
            if(method==='GET'&&activity[1]==='activity')return json({items:history,next_cursor:null});
            if(method==='GET'&&activity[1]==='events')return json({events,next_cursor:null});
            if(method==='POST'&&activity[1]==='events') {
              const body=req.postDataJSON();writes.push({method,path,body});
              const record=records[space].find(r=>r.id==='80');
              record.status=body.event_type; record.revision++;
              record.head_event_id='785';record.latest_event={id:'785'};
              events.unshift({id:'785',...body});
              history.unshift({id:'785',kind:'result',action:'task.result_recorded',event_type:body.event_type,detail:body.note});
              return json({event:{id:'785'}},201);
            }
          }
          const target=tail.match(/^(?:subjects\/(\d+)\/)?tasks(?:\/(\d+))?$/);
          if(target) {
            const [,project,id]=target;
            if(method==='GET') {
              if(id) return json({task:records[space].find(r=>r.id===id)});
              const params=new URL(req.url()).searchParams;
              if(space==='11'&&!project&&params.has('from')) {
                assert.equal(params.get('from'),'2026-03-28T23:00:00.000Z');
                assert.equal(params.get('to'),'2026-03-29T22:00:00.000Z');
                assert.equal(params.get('status'),'completed');
                assert.equal(params.get('mine'),'true');
                assert.equal(params.get('created_by_me'),'true');
                const row=(id,subject,title,fields)=>({...task(id,subject,title),scheduled_start:'2026-03-29T18:00:00Z',status:'completed',...fields});
                const pages={
                  '':{tasks:[row('301','91','Proyecto asignado',{assigned_membership_ids:['701']}),row('302',null,'Otro usuario',{assigned_user_ids:['701'],created_by_user_id:'54'})],next_cursor:'skip+1='},
                  'skip+1=':{tasks:[row('303',null,'Pendiente propio',{assigned_user_ids:['41'],status:'pending'})],next_cursor:'mixed/2='},
                  'mixed/2=':{tasks:[row('304',null,'Espacio asignado',{assigned_user_ids:['41']}),row('305',null,'Espacio creado',{created_by_user_id:'41'})],next_cursor:'tail='},
                  'tail=':{tasks:[row('306',null,'Completada sin relación',{})],next_cursor:null},
                };
                assert.ok(Object.hasOwn(pages,params.get('after')||''));
                return json(pages[params.get('after')||'']);
              }
              return json({tasks:records[space].filter(r=>!project||r.subject_id===project),next_cursor:null});
            }
            if(space==='11'&&(method==='POST'||method==='PUT')) {
              const body=req.postDataJSON();writes.push({method,path,body});
              const saved={...task(id||String(80+records[space].length),project||null,body.title),...body,revision:(body.expected_revision||0)+1};
              records[space]=[...records[space].filter(r=>r.id!==saved.id),saved];
              return json({task:saved},method==='POST'?201:200);
            }
          }
        }
      }
      unexpected.push(`${method} ${path}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    await page.goto(`${base}/tareas?espacio=11`);
    await page.getByLabel('Correo electrónico').fill('demo@example.test');
    await page.getByLabel('Contraseña').fill('fixture-only-password');
    await page.getByRole('button',{name:'Entrar',exact:true}).click();
    await page.getByLabel('Código de autenticación').fill('123456');
    await page.getByRole('button',{name:'Verificar',exact:true}).click();
    await page.getByRole('button',{name:'Tarea inicial',exact:true}).waitFor();
    await page.goto(`${base}/tareas?espacio=11&desde=2026-03-29&hasta=2026-03-29&relacion=both&estado=completed`);
    await page.getByRole('button',{name:'Proyecto asignado',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Otro usuario',exact:true}).count(),0);
    await page.getByRole('button',{name:'Siguiente página'}).click();
    assert.equal(new URL(page.url()).searchParams.get('pagina'),'mixed/2=');
    await page.getByRole('button',{name:'Espacio asignado',exact:true}).waitFor();
    await page.getByRole('button',{name:'Espacio creado',exact:true}).waitFor();
    assert.equal(await page.getByRole('button',{name:'Pendiente propio',exact:true}).count(),0);
    assert.equal(await page.getByRole('button',{name:'Siguiente página'}).count(),0);
    await page.getByRole('button',{name:'Primera página'}).click();
    await page.getByRole('button',{name:'Proyecto asignado',exact:true}).waitFor();
    await page.goto(`${base}/tareas?espacio=11`);
    await page.getByRole('link',{name:'Proyectos'}).click();
    await page.getByText('Proyecto Alba',{exact:true}).waitFor();
    await page.getByRole('checkbox',{name:'Incluir proyectos archivados'}).check();
    await page.getByText('Proyecto histórico',{exact:true}).waitFor();
    await page.getByRole('checkbox',{name:'Incluir proyectos archivados'}).uncheck();
    await page.getByText('Proyecto histórico',{exact:true}).waitFor({state:'hidden'});
    await page.getByLabel('Espacio',{exact:true}).focus();
    await page.keyboard.press('Space');
    await page.keyboard.press('ArrowDown');
    await page.keyboard.press('Enter');
    await page.getByText('Proyecto Brisa',{exact:true}).waitFor();
    assert.match(page.url(),/\/proyectos\?espacio=22$/);
    await page.getByRole('link',{name:'Tareas'}).click();
    await page.getByText('No hay tareas en esta vista.').waitFor();
    assert.equal(await page.getByRole('button',{name:'+ Nueva tarea',exact:true}).count(),0);
    await page.getByLabel('Espacio',{exact:true}).selectOption('11');
    await page.getByRole('button',{name:'Tarea inicial',exact:true}).waitFor();
    const originating=page.url();
    await page.getByRole('button',{name:'+ Nueva tarea',exact:true}).click();
    assert.equal(await page.locator('.drawer').evaluate(el=>getComputedStyle(el).animationName),'drawer-in');
    await page.getByLabel('Título',{exact:true}).fill('Preparar el material');
    await page.getByLabel('Proyecto',{exact:true}).selectOption('92');
    assert.equal(await page.getByLabel('Título',{exact:true}).inputValue(),'Preparar el material');
    await page.getByLabel('Inicio programado').fill('2026-12-29T23:30');
    await page.locator('select[name="recurrence_frequency"]').selectOption('weekly');
    await page.getByRole('checkbox',{name:'Martes',exact:true}).check();
    await page.getByLabel('Repetir hasta').fill('2026-12-29');
    await page.getByText('Proceso (opcional)',{exact:true}).click();
    await page.getByRole('button',{name:'Añadir fase'}).click();
    await page.getByLabel('Título de la fase').fill('Preparación');
    await page.getByLabel('Paso 1',{exact:true}).fill('Preparar herramientas');
    await page.getByRole('checkbox',{name:'Marta Ruiz'}).check();
    await page.getByRole('button',{name:'Crear tarea',exact:true}).click();
    await page.getByRole('button',{name:'Preparar el material',exact:true}).waitFor();
    assert.equal(page.url(),originating);
    assert.equal(writes[0].path,'/v1/workspaces/11/subjects/92/tasks');
    assert.deepEqual(writes[0].body.assigned_membership_ids,['771']);
    assert.equal(writes[0].body.scheduled_start,'2026-12-29T22:30:00.000Z');
    assert.deepEqual(writes[0].body.recurrence,{frequency:'weekly',weekdays:[2],until:'2026-12-29'});
    assert.deepEqual(writes[0].body.process,{phases:[{title:'Preparación',steps:[{title:'Preparar herramientas'}]}]});
    await page.getByRole('button',{name:'Editar Tarea inicial'}).click();
    await page.getByLabel('Título',{exact:true}).fill('Tarea revisada');
    await page.getByRole('button',{name:'Guardar cambios',exact:true}).click();
    await page.getByRole('button',{name:'Tarea revisada',exact:true}).waitFor();
    assert.equal(writes[1].path,'/v1/workspaces/11/subjects/91/tasks/80');
    assert.equal(writes[1].body.expected_revision,4);
    await page.getByRole('button',{name:'+ Nueva tarea',exact:true}).click();
    await page.getByLabel('Proyecto',{exact:true}).selectOption('');
    await page.getByLabel('Título',{exact:true}).fill('Tarea de espacio');
    await page.getByLabel('Inicio programado').fill('2026-12-30T09:00');
    await page.getByRole('checkbox',{name:'Ana Vidal'}).check();
    await page.getByRole('button',{name:'Crear tarea',exact:true}).click();
    await page.getByRole('button',{name:'Tarea de espacio',exact:true}).waitFor();
    assert.equal(writes[2].path,'/v1/workspaces/11/tasks');
    assert.deepEqual(writes[2].body.assigned_user_ids,['41']);
    await page.reload();
    await page.getByRole('button',{name:'Tarea revisada',exact:true}).waitFor();
    assert.equal(await page.getByLabel('Espacio',{exact:true}).inputValue(),'11');
    if(process.env.CARGOCARE_SCREENSHOT) await page.screenshot({path:process.env.CARGOCARE_SCREENSHOT});
    await page.emulateMedia({reducedMotion:'reduce'});
    await page.getByRole('button',{name:'Editar Tarea revisada'}).click();
    assert.equal(await page.locator('.drawer').evaluate(el=>getComputedStyle(el).animationName),'none');
    await page.keyboard.press('Escape');
    await page.getByRole('button',{name:'Abrir Tarea revisada'}).click();
    await page.getByRole('button',{name:'Editar responsables'}).click();
    await page.getByRole('checkbox',{name:'Marta Ruiz'}).check();
    await page.getByRole('button',{name:'Guardar responsables'}).click();
    await page.getByText('Responsables actualizados.',{exact:true}).waitFor();
    const assignment=writes.at(-1);
    assert.equal(assignment.path,'/v1/workspaces/11/subjects/91/tasks/80');
    assert.deepEqual(assignment.body.assigned_membership_ids,['771']);
    assert.equal(assignment.body.title,'Tarea revisada');
    assert.equal(assignment.body.expected_revision,5);
    await page.getByRole('button',{name:'Abrir Preparar el material'}).click();
    await page.locator('.task-members').getByText('Marta Ruiz',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Cerrar panel'}).click();
    await page.getByRole('button',{name:'Abrir Tarea revisada'}).click();
    await page.getByRole('heading',{name:/proceso|pasos/i}).waitFor();
    await page.getByRole('heading',{name:/adjuntos/i}).waitFor();
    assert.equal(await page.locator('.drawer').evaluate(el=>el.offsetWidth),980);
    await page.getByRole('button',{name:'Añadir proceso'}).click();
    await page.getByRole('button',{name:'Añadir fase'}).click();
    await page.getByLabel('Título de la fase').fill('Preparación');
    await page.getByLabel('Paso 1',{exact:true}).fill('Comprobar el material');
    if(process.env.CARGOCARE_PROCESS_SCREENSHOT) await page.screenshot({path:process.env.CARGOCARE_PROCESS_SCREENSHOT});
    await page.setViewportSize({width:320,height:850});
    assert.ok(await page.locator('.drawer').evaluate(el=>el.offsetWidth===320&&el.scrollWidth<=el.clientWidth));
    await page.setViewportSize({width:1440,height:900});
    await page.getByRole('button',{name:'Cancelar edición'}).click();
    await page.getByRole('button',{name:'Registrar resultado',exact:true}).click();
    await page.getByLabel('Nota del resultado').fill('Revisión confirmada');
    await page.getByRole('button',{name:'Guardar resultado',exact:true}).click();
    await page.getByText('Revisión confirmada',{exact:true}).waitFor();
    assert.equal(writes.at(-1).path,'/v1/workspaces/11/subjects/91/tasks/80/events');
    assert.equal(writes.at(-1).body.expected_task_revision,6);
    assert.equal(writes.at(-1).body.event_type,'completed');
    await page.getByText('Historial de resultados',{exact:true}).click();
    await page.getByText('Completada · #785 (vigente)',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Añadir comentario',exact:true}).click();
    await page.getByLabel('Comentario',{exact:true}).fill('Nota de prueba');
    await page.getByRole('button',{name:'Publicar comentario',exact:true}).click();
    await page.getByText('Notas e incidencias de la tarea',{exact:true}).click();
    await page.getByText('Nota de prueba',{exact:true}).waitFor();
    assert.equal(writes.at(-1).body.task_id,'80');
    await page.getByRole('button',{name:'Cerrar panel'}).click();
    await page.getByRole('link',{name:'Hoy',exact:true}).click();
    await page.getByRole('button',{name:'Abrir Tarea fuera de página'}).click();
    await page.getByRole('dialog').getByRole('heading',{name:'Tarea fuera de página'}).waitFor();
    assert.match(page.url(),/espacio=11&proyecto=91&tarea=98/);
    await page.getByRole('button',{name:'Cerrar panel'}).click();
    await page.getByRole('link',{name:'Buscar',exact:true}).click();
    await page.getByRole('searchbox',{name:'Término de búsqueda'}).fill('fuera');
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    await page.getByRole('button',{name:'Abrir Tarea fuera de página'}).click();
    await page.getByRole('dialog').getByRole('heading',{name:'Tarea fuera de página'}).waitFor();
    await page.getByRole('button',{name:'Cerrar panel'}).click();
    for (const width of [1440,861,860,320]) {
      await page.setViewportSize({width,height:850});
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    }
    await page.getByRole('button',{name:'Menú',exact:true}).click();
    await page.getByRole('link',{name:'Proyectos'}).click();
    await page.getByText('Proyecto Beta',{exact:true}).waitFor();
    assert.equal(await page.getByLabel('Espacio',{exact:true}).inputValue(),'11');
    await page.getByRole('button',{name:'Menú',exact:true}).click();
    await page.getByRole('link',{name:'Tareas',exact:true}).click();
    await page.getByLabel('Filtrar por proyecto').selectOption('91');
    await page.getByLabel('Desde').fill('2026-12-29');
    await page.getByLabel('Hasta').fill('2026-12-29');
    await page.getByRole('button',{name:'Completadas',exact:true}).click();
    const filtered=page.waitForRequest(request=>new URL(request.url()).searchParams.has('mine'));
    await page.getByLabel('Relación con la tarea').selectOption('both');
    const filterParams=new URL((await filtered).url()).searchParams;
    assert.equal(filterParams.get('from'),'2026-12-28T23:00:00.000Z');
    assert.equal(filterParams.get('to'),'2026-12-29T23:00:00.000Z');
    assert.equal(filterParams.get('status'),'completed');
    assert.equal(filterParams.get('created_by_me'),'true');
    await page.getByRole('button',{name:'Cerrar sesión'}).click();
    await page.getByRole('heading',{name:'Iniciar sesión'}).waitFor();
    assert.deepEqual(unexpected,[]);assert.deepEqual(errors,[]);
  } finally {await browser?.close();await new Promise(resolve=>server.httpServer.close(resolve));}
});
