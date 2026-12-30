import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const workspaces='/v1/workspaces';
const ws=`${workspaces}/11`;
const incoming='/v1/invitations/incoming';

async function fixture(visit,role='admin',width=390,shell=false) {
  const cacheDir=await mkdtemp(join(tmpdir(),'cargocare-workspace-admin-'));
  const server=await createServer({configFile:false,cacheDir,esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',port:0,hmr:false},
    optimizeDeps:{include:['react','react/jsx-runtime','react/jsx-dev-runtime','react-dom','react-dom/client','@tanstack/react-query'],noDiscovery:true},clearScreen:false,plugins:[{
    name:'workspace-admin-fixture',
    resolveId(id){if(id==='/fixture.jsx')return id;},
    load(id){if(id==='/fixture.jsx')return `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
      import {WorkspaceAdmin} from '/src/workspace-admin.jsx';
      import {collection} from '/src/api.js';
      import '/src/styles.css';
      const token='fixture';
      function Fixture(){
        const spaces=useQuery({queryKey:['spaces'],queryFn:()=>collection('${workspaces}','workspaces',{token})});
        if(!spaces.data)return null;
        return <><output>{spaces.data.map(space=>space.name).join(' · ')}</output><WorkspaceAdmin token={token} space={spaces.data[0]} account={{account_verified:true,email_verified_at:'2026-03-01'}}/></>;
      }
      createRoot(document.querySelector('main')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Fixture/></QueryClientProvider>);`;}
  }]});
  let browser;
  try {
    await server.listen();
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage({viewport:{width,height:844}});
    page.setDefaultTimeout(4000);
    const errors=[], unexpected=[], writes=[];
    const spaces=role==='none'?[]:[{id:'11',name:'Equipo',timezone:'UTC',kind:'business',role,membership_id:'21'}];
    if(shell){
      spaces.push({id:'18',name:'Solo lectura',timezone:'UTC',kind:'business',role:'member',membership_id:'28'});
      await page.addInitScript(()=>{
        sessionStorage.setItem('cargocare.session','fixture');
        // The workspace tests use the REST boundary only.
        Object.defineProperty(window,'WebSocket',{value:undefined});
      });
    }
    const members=[{id:'22',user_id:'82',display_name:'Marta Ruiz',email:'marta@example.test',role:'member',status:'active',account_status:'active',account_verified:true},{id:'21',user_id:'81',display_name:'Ana Ruiz',email:'ana@example.test',role:'admin',status:'active',account_status:'active',account_verified:true}];
    const received=[{id:'42',workspace_name:'Otro equipo',inviter_name:'Ana',workspace_role:'member'}];
    const sent=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/fixture.html*',route=>route.fulfill({contentType:'text/html',body:'<meta name="viewport" content="width=device-width, initial-scale=1"><main class="page"></main><script type="module" src="/fixture.jsx"></script>'}));
    await page.route('**/v1/**',async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname, method=req.method();
      const json=(value,status=200)=>route.fulfill({json:value,status});
      const list=(key,items)=>json({[key]:items,next_cursor:null});
      if(req.headers().authorization==='Bearer fixture') {
        if(method==='GET'&&path==='/v1/me')return json({user:{id:'81',display_name:'Ana Ruiz',account_verified:true,email_verified_at:'2026-03-01'}});
        if(method==='GET'&&url.searchParams.get('limit')==='100') {
          if(path===workspaces)return list('workspaces',spaces);
          if(path===incoming)return list('invitations',received);
          if(role==='none'&&path.startsWith(`${workspaces}/12/`)){
            const key=path.split('/').at(-1);
            if(['memberships','invitations','subjects'].includes(key))return list(key,[]);
          }
          if(role==='admin') {
            if(path===`${ws}/memberships`&&url.searchParams.get('status')==='all')return list('memberships',members);
            if(path===`${ws}/invitations`)return list('invitations',sent);
            if(path===`${ws}/subjects`)return list('subjects',[{id:'3',display_name:'Agenda'}]);
            if(path==='/v1/contacts')return list('contacts',[{user_id:'35',display_name:'Luis',contact_code:'fixture-luis'}]);
          }
        }
        const body=req.postDataJSON();
        const record=value=>{writes.push([method,path,body]);return json(value);};
        if(method==='POST'&&path===workspaces){const workspace={id:'12',role:'admin',...body};spaces.push(workspace);return record({workspace});}
        if(method==='PUT'&&path===ws){Object.assign(spaces[0],body);return record({workspace:spaces[0]});}
        if(method==='PUT'&&path===`${ws}/memberships/22/role`){members[0].role=body.role;return record({membership:members[0]});}
        if(method==='POST'&&path===`${ws}/memberships/22/revoke`){members[0].status='revoked';return record({membership:members[0]});}
        if(method==='POST'&&path===`${ws}/invitations`){const invitation={id:String(51+sent.length),email:body.email||(body.contact_user_id?'luis@example.test':'bea@example.test'),status:'pending',workspace_role:body.workspace_role};sent.push(invitation);return record({invitation});}
        if(method==='POST'&&path===`${ws}/invitations/51/revoke`){sent[0].status='revoked';return record({invitation:sent[0]});}
        if(method==='POST'&&path===`${incoming}/42/accept`){received.pop();spaces.push({id:'43',name:'Otro equipo',kind:'business',role:'member',membership_id:'91'});return record({status:'accepted',workspace_id:'43',membership_id:'91'});}
        if(method==='POST'&&path==='/v1/invitations/accept'){spaces.push({id:'44',name:'Equipo por código',kind:'business',role:'member',membership_id:'92'});return record({status:'accepted',workspace_id:'44',membership_id:'92'});}
      }
      unexpected.push(`${method} ${path}${url.search}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    const entry=shell?'/espacios?espacio=11&vista=miembros':'/fixture.html';
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}${entry}`);
    try {await visit(page,writes);}
    catch(error){throw new Error(`${error.message}\nUnexpected API: ${unexpected.join(', ')}\nBrowser errors: ${errors.join(', ')}\nPage: ${await page.locator('body').innerText()}`,{cause:error});}
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await server.close();
    await rm(cacheDir,{recursive:true,force:true});
  }
}

test('creates and updates a workspace, refreshing the workspace selector data',()=>fixture(async(page,writes)=>{
  await page.getByRole('link',{name:'Configuración'}).click();
  await page.getByText('Crear otro espacio',{exact:true}).click();
  const create=page.getByRole('group',{name:'Crear espacio'});
  await create.getByLabel('Nombre').fill('Nuevo equipo');
  await create.getByLabel('Tipo').selectOption('business');
  await create.getByRole('button',{name:'Crear espacio'}).click();
  await page.locator('output').getByText('Nuevo equipo',{exact:false}).waitFor();
  const edit=page.getByRole('group',{name:'Editar espacio'});
  await edit.getByLabel('Nombre').fill('Equipo editado');
  await edit.getByLabel('Zona horaria').fill('Europe/Madrid');
  await edit.getByRole('button',{name:'Guardar cambios'}).click();
  await page.locator('output').getByText('Equipo editado',{exact:false}).waitFor();
  assert.deepEqual(writes,[['POST',workspaces,{name:'Nuevo equipo',kind:'business',timezone:'UTC'}],['PUT',ws,{name:'Equipo editado',timezone:'Europe/Madrid'}]]);
}));

test('promotes and removes directory members, and revokes an outgoing invitation',()=>fixture(async(page,writes)=>{
  await page.getByRole('link',{name:'Miembros'}).click();
  const row=page.getByRole('row').filter({hasText:'Marta Ruiz'});
  await row.getByRole('button',{name:'Cambiar rol'}).click();
  await page.getByRole('button',{name:'Confirmar cambio'}).click();
  await row.getByText('Administrador',{exact:true}).waitFor();
  await row.getByRole('button',{name:'Retirar miembro'}).click();
  await page.getByRole('button',{name:'Confirmar retirada'}).click();
  await row.getByText('Retirado',{exact:true}).waitFor();
  await page.getByRole('link',{name:/Invitaciones/}).click();
  await page.getByText('Nueva invitación',{exact:true}).click();
  const invite=page.getByRole('group',{name:'Enviar invitación'});
  await invite.getByLabel('Correo electrónico').fill('luis@example.test');
  await invite.getByLabel('Proyecto (opcional)').selectOption('3');
  await invite.getByRole('button',{name:'Enviar invitación'}).click();
  const sent=page.getByRole('row').filter({hasText:'luis@example.test'});
  await sent.getByText('Pendiente',{exact:true}).waitFor();
  await sent.getByRole('button',{name:'Revocar invitación'}).click();
  await page.getByRole('button',{name:'Confirmar revocación'}).click();
  await sent.getByText('Revocada',{exact:true}).waitFor();
  assert.deepEqual(writes,[['PUT',`${ws}/memberships/22/role`,{role:'admin',expected_role:'member'}],['POST',`${ws}/memberships/22/revoke`,null],['POST',`${ws}/invitations`,{email:'luis@example.test',workspace_role:'member',subject_id:'3',subject_role:'caregiver'}],['POST',`${ws}/invitations/51/revoke`,null]]);
}));

test('a non-admin accepts incoming invitations by ID and by token without administrator requests',()=>fixture(async(page,writes)=>{
  await page.getByRole('button',{name:'Aceptar invitación de Otro equipo'}).click();
  await page.getByText('No hay invitaciones recibidas.').waitFor();
  await page.getByText('Tengo un código de invitación',{exact:true}).click();
  const code=page.getByRole('group',{name:'Aceptar con código'});
  await code.getByLabel('Código de invitación').fill('fixture-token');
  await code.getByRole('button',{name:'Aceptar código'}).click();
  await page.locator('output').getByText('Equipo por código',{exact:false}).waitFor();
  assert.equal(await page.getByRole('group',{name:'Editar espacio'}).count(),0);
  assert.deepEqual(writes,[['POST',`${incoming}/42/accept`,null],['POST','/v1/invitations/accept',{token:'fixture-token'}]]);
},'member'));

test('creates the first workspace without a selected space',()=>fixture(async(page,writes)=>{
  await page.getByRole('link',{name:'Configuración'}).click();
  const create=page.getByRole('group',{name:'Crear espacio'});
  await create.getByLabel('Nombre').fill('Primer espacio');
  await create.getByRole('button',{name:'Crear espacio'}).click();
  await page.locator('output').getByText('Primer espacio',{exact:true}).waitFor();
  assert.deepEqual(writes,[['POST',workspaces,{name:'Primer espacio',kind:'personal',timezone:'UTC'}]]);
},'none'));

test('accepts an incoming invitation with no workspace selected',()=>fixture(async(page,writes)=>{
  await page.getByRole('button',{name:'Aceptar invitación de Otro equipo'}).click();
  await page.locator('output').getByText('Otro equipo',{exact:true}).waitFor();
  await page.getByText('No hay invitaciones recibidas.').waitFor();
  assert.deepEqual(writes,[['POST',`${incoming}/42/accept`,null]]);
},'none'));

test('invites by contact user ID or by public contact code',()=>fixture(async(page,writes)=>{
  await page.getByText('Nueva invitación',{exact:true}).click();
  const invite=page.getByRole('group',{name:'Enviar invitación'});
  await invite.getByLabel('Enviar por').selectOption('contact_user_id');
  await invite.getByLabel('Contacto',{exact:true}).selectOption('35');
  await invite.getByRole('button',{name:'Enviar invitación'}).click();
  await page.getByRole('row').filter({hasText:'luis@example.test'}).waitFor();
  await invite.getByLabel('Enviar por').selectOption('contact_code');
  await invite.getByLabel('Código de contacto',{exact:true}).fill('fixture-bea');
  await invite.getByRole('button',{name:'Enviar invitación'}).click();
  await page.getByRole('row').filter({hasText:'bea@example.test'}).waitFor();
  assert.deepEqual(writes,[['POST',`${ws}/invitations`,{contact_user_id:'35',workspace_role:'member'}],['POST',`${ws}/invitations`,{contact_code:'fixture-bea',workspace_role:'member'}]]);
}));

for(const width of [320,661,1280])test(`workspace tabs fit at ${width}px and survive reload and history`,()=>fixture(async(page,writes)=>{
  const nav=page.getByRole('navigation',{name:'Administración de espacios'});
  const received=page.getByRole('heading',{name:'Invitaciones recibidas'});
  const sent=page.getByRole('heading',{name:'Invitaciones enviadas'});
  await page.getByRole('button',{name:'Aceptar invitación de Otro equipo'}).waitFor();
  assert.ok((await received.boundingBox()).y<(await sent.boundingBox()).y);
  assert.equal(await nav.getByRole('link',{name:/Invitaciones/}).getAttribute('aria-current'),'page');
  const members=nav.getByRole('link',{name:'Miembros'});
  await members.focus();
  await page.keyboard.press('Enter');
  await page.getByRole('table',{name:'Miembros del espacio'}).waitFor();
  assert.equal(new URL(page.url()).searchParams.get('vista'),'miembros');
  await page.reload();
  const table=page.getByRole('table',{name:'Miembros del espacio'});
  await table.getByText('Marta Ruiz').waitFor();
  assert.equal(await members.getAttribute('aria-current'),'page');
  for(const area of [nav,table,page.locator('.wa')]){
    assert.ok(await area.evaluate(element=>element.scrollWidth<=element.clientWidth+1));
  }
  for(const tab of await nav.getByRole('link').all()){
    const bounds=await tab.boundingBox();
    assert.ok(bounds.x>=0&&bounds.x+bounds.width<=width&&bounds.height>=44);
  }
  await page.goBack();
  await received.waitFor();
  assert.deepEqual(writes,[]);
},'admin',width));

for(const width of [320,1280])test(`the real shell scopes administration at ${width}px`,()=>fixture(async(page,writes)=>{
  const nav=page.getByRole('navigation',{name:'Administración de espacios'});
  const selector=page.getByLabel('Espacio',{exact:true});
  await page.getByRole('table',{name:'Miembros del espacio'}).getByText('Marta Ruiz').waitFor();
  assert.ok(await page.locator('.wa').evaluate(element=>element.scrollWidth<=element.clientWidth+1));
  assert.equal(await selector.inputValue(),'11');
  await selector.selectOption('18');
  await page.getByRole('heading',{name:'Solo lectura'}).waitFor();
  await page.getByRole('button',{name:'Aceptar invitación de Otro equipo'}).waitFor();
  assert.equal(await nav.getByRole('link',{name:'Miembros'}).count(),0);
  assert.equal(await page.getByRole('heading',{name:'Invitaciones enviadas'}).count(),0);
  await nav.getByRole('link',{name:'Configuración'}).click();
  await page.reload();
  await page.getByRole('heading',{name:'Datos del espacio'}).waitFor();
  assert.equal(await page.getByRole('button',{name:'Guardar cambios'}).count(),0);
  assert.deepEqual(writes,[]);
},'admin',width,true));
