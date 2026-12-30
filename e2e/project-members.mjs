import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const workspace='/v1/workspaces/11';
const projects=`${workspace}/subjects`;
const participants=`${projects}/3/participants`;
const member=(id,name,extra={})=>({id,display_name:name,status:'active',account_status:'active',account_verified:true,...extra});
const grant=(id,membership_id,display_name,role)=>({id,membership_id,display_name,role,revoked_at:null});

async function fixture(scenario,visit) {
  const server=await createServer({server:{port:0,strictPort:false},clearScreen:false});
  let browser;
  try {
    await server.listen();
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage({viewport:{width:390,height:844},reducedMotion:'reduce'});
    page.setDefaultTimeout(4000);
    const errors=[],unexpected=[],writes=[],reads=[];
    const roster=[grant('80','21','Ana Vidal','responsible'),grant('81','23','Marta Ruiz','caregiver')];
    const revoked=[];
    const directory=[member('21','Ana Vidal'),member('23','Marta Ruiz'),member('24','Sin verificar',{account_verified:false}),member('25','Suspendida',{account_status:'disabled'}),member('26','Revocada',{status:'revoked'})];
    page.on('pageerror',error=>errors.push(error.message));
    await page.addInitScript(()=>sessionStorage.setItem('cargocare.session','membership-fixture'));
    await page.route('**/v1/**',async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname, method=req.method();
      const json=(value,status=200)=>route.fulfill({json:value,status});
      if(req.headers().authorization==='Bearer membership-fixture') {
        if(method==='GET') {
          reads.push(path+url.search);
          if(path==='/v1/me')return json({user:{id:'41',display_name:'Ana Vidal',account_verified:scenario.verified!==false}});
          if(path===`${projects}/3/tasks`&&url.searchParams.get('limit')==='50')return json({tasks:[],next_cursor:null});
          if(url.searchParams.get('limit')==='100') {
            if(path==='/v1/workspaces')return json({workspaces:[{id:'11',name:'Equipo',kind:scenario.kind||'business',role:scenario.role||'admin',membership_id:scenario.membership||'21'},{id:'12',name:'Otro'}],next_cursor:null});
            if(path===`${workspace.replace('/11','/12')}/subjects`)return json({subjects:[],next_cursor:null});
            if(path===projects)return json({subjects:[{id:'3',display_name:'Agenda',archived_at:scenario.archived?'2026-03-01T00:00:00Z':null}],next_cursor:null});
            if(path===participants)return json({participants:url.searchParams.get('include_revoked')==='true'?[...roster,...revoked]:roster,next_cursor:null});
            if(path===`${workspace}/memberships`&&(!scenario.role||scenario.role==='admin')) {
              if(url.searchParams.get('after')==='26')return json({memberships:[member('27','Lucía Ramos')],next_cursor:null});
              return json({memberships:directory,next_cursor:'26'});
            }
          }
        }
        if(method==='POST'&&scenario.allowWrites) {
          if(path===participants) {
            const body=req.postDataJSON();writes.push({path,body});
            const participant={...grant('87',body.membership_id,'Lucía Ramos',body.role),relationship_label:body.relationship_label};
            roster.push(participant);return json({participant},201);
          }
          const match=path.match(new RegExp(`^${participants}/(81|87)/revoke$`));
          if(match) {
            writes.push({path,body:req.postData()});
            if(scenario.failRevoke)return json({error:{message:'No se pudo retirar el acceso.'}},403);
            const [participant]=roster.splice(roster.findIndex(item=>item.id===match[1]),1);
            const removed={...participant,revoked_at:'2026-03-01T00:00:00Z'};
            revoked.push(removed);
            return json({participant:removed});
          }
        }
      }
      unexpected.push(`${method} ${path}${url.search}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/proyectos?espacio=11`);
    await page.getByRole('button',{name:'Ver tareas de Agenda'}).waitFor();
    await page.getByRole('button',{name:'Participantes de Agenda'}).click();
    const dialog=page.getByRole('dialog',{name:'Participantes de Agenda'});
    await dialog.getByRole('cell',{name:'Ana Vidal',exact:true}).waitFor();
    await visit({page,dialog,writes,reads});
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await server.close();
  }
}

test('administrator adds an eligible workspace member and revokes by access ID',()=>fixture({allowWrites:true},async({page,dialog,writes,reads})=>{
  const form=dialog.getByRole('group',{name:'Añadir participante'});
  const chooser=form.getByLabel('Miembro del espacio');
  await chooser.getByRole('option',{name:'Lucía Ramos'}).waitFor({state:'attached'});
  assert.ok(await dialog.evaluate(element=>element.scrollWidth<=element.clientWidth));
  await form.getByLabel('Rol').selectOption('responsible');
  assert.deepEqual(await chooser.locator('option').evaluateAll(options=>options.map(option=>option.value)),['','23','27']);
  await form.getByLabel('Rol').selectOption('caregiver');
  assert.deepEqual(await chooser.locator('option').evaluateAll(options=>options.map(option=>option.value)),['','21','27']);
  await chooser.selectOption('27');
  await form.getByLabel('Relación (opcional)').fill(' Coordinación ');
  await form.getByRole('button',{name:'Añadir participante'}).click();
  await dialog.getByRole('row',{name:/Lucía Ramos.*Cuidador.*Coordinación/}).waitFor();
  assert.deepEqual(writes,[{path:participants,body:{membership_id:'27',role:'caregiver',relationship_label:'Coordinación'}}]);
  const remove=dialog.getByRole('button',{name:'Retirar acceso de Lucía Ramos (Cuidador)'});
  await remove.click();
  await dialog.getByRole('button',{name:'Conservar acceso'}).click();
  assert.equal(writes.length,1);
  await remove.click();
  await dialog.getByRole('button',{name:'Confirmar retirada'}).click();
  await dialog.getByRole('row',{name:/Lucía Ramos.*Cuidador/}).waitFor({state:'detached'});
  assert.deepEqual(writes[1],{path:`${participants}/87/revoke`,body:null});
  assert.equal(reads.filter(read=>read.startsWith(`${participants}?`)).length,3);
  await dialog.getByText('Historial de accesos retirados',{exact:true}).click();
  await dialog.getByText('Retirado el', {exact:false}).waitFor();
  assert.ok(reads.some(read=>read.includes('include_revoked=true')));
  await page.keyboard.press('Escape');
  await dialog.waitFor({state:'detached'});
  await page.getByRole('button',{name:'Participantes de Agenda'}).click();
  await dialog.getByRole('cell',{name:'Ana Vidal',exact:true}).waitFor();
  await dialog.getByRole('button',{name:'Cerrar participantes'}).click();
  await Promise.all([
    page.waitForResponse(response=>new URL(response.url()).pathname===`${projects}/3/tasks`&&response.ok()),
    page.getByRole('button',{name:'Ver tareas de Agenda'}).click(),
  ]);
  assert.equal(new URL(page.url()).searchParams.get('proyecto'),'3');
  await page.getByRole('button',{name:'Menú'}).click();
  await page.getByRole('link',{name:'Proyectos',exact:true}).click();
  await page.getByRole('heading',{name:'Proyectos',exact:true}).waitFor();
  await page.getByLabel('Espacio',{exact:true}).selectOption('12');
  await page.getByText('No hay proyectos en este espacio.').waitFor();
}));

test('business members get a read-only roster and no directory request',()=>fixture({role:'member'},async({dialog,reads,writes})=>{
  assert.equal(await dialog.getByRole('button',{name:/Retirar acceso/}).count(),0);
  assert.equal(await dialog.getByLabel('Miembro del espacio').count(),0);
  assert.ok(!reads.some(read=>read.includes('/memberships')));
  assert.deepEqual(writes,[]);
}));

test('a personal responsible can revoke only caregiver access, including on an archived project',()=>fixture({role:'member',kind:'personal',archived:true,allowWrites:true},async({dialog,reads,writes})=>{
  assert.equal(await dialog.getByLabel('Miembro del espacio').count(),0);
  assert.equal(await dialog.getByRole('button',{name:/Retirar acceso de Ana/}).count(),0);
  await dialog.getByRole('button',{name:/Retirar acceso de Marta/}).click();
  await dialog.getByRole('button',{name:'Confirmar retirada'}).click();
  await dialog.getByRole('row',{name:/Marta Ruiz/}).waitFor({state:'detached'});
  assert.ok(!reads.some(read=>read.includes('/memberships')));
  assert.deepEqual(writes,[{path:`${participants}/81/revoke`,body:null}]);
}));

test('an unverified administrator cannot grant access, and a denied revoke leaves the roster unchanged',()=>fixture({verified:false,allowWrites:true,failRevoke:true},async({dialog,reads,writes})=>{
  await dialog.getByText(/Verifica tu cuenta/).waitFor();
  assert.equal(await dialog.getByLabel('Miembro del espacio').count(),0);
  assert.ok(!reads.some(read=>read.includes('/memberships')));
  const row=dialog.getByRole('row',{name:/Marta Ruiz/});
  await row.getByRole('button',{name:/Retirar acceso/}).click();
  await dialog.getByRole('button',{name:'Confirmar retirada'}).click();
  await dialog.getByRole('alert').getByText('No se pudo retirar el acceso.').waitFor();
  assert.ok(await row.isVisible());
  assert.deepEqual(writes,[{path:`${participants}/81/revoke`,body:null}]);
}));
