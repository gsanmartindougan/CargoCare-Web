import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const workspaces='/v1/workspaces';
const ws=`${workspaces}/11`;
const incoming='/v1/invitations/incoming';

async function fixture(visit,role='admin') {
  const server=await createServer({server:{host:'127.0.0.1',port:0,strictPort:false},clearScreen:false,plugins:[{
    name:'workspace-settings-fixture',
    resolveId(id){if(id==='/fixture.jsx')return id;},
    load(id){if(id==='/fixture.jsx')return `
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {QueryClient,QueryClientProvider,useQuery} from '@tanstack/react-query';
      import {WorkspaceSettings} from '/src/workspace-settings.jsx';
      import {collection} from '/src/api.js';
      import '/src/styles.css';
      const token='fixture';
      function Fixture(){
        const spaces=useQuery({queryKey:['spaces'],queryFn:()=>collection('${workspaces}','workspaces',{token})});
        if(!spaces.data)return null;
        return <><output>{spaces.data.map(space=>space.name).join(' · ')}</output><WorkspaceSettings token={token} space={spaces.data[0]} account={{account_verified:true,email_verified_at:'2026-03-01'}}/></>;
      }
      createRoot(document.querySelector('main')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Fixture/></QueryClientProvider>);`;}
  }]});
  let browser;
  try {
    await server.listen();
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage({viewport:{width:390,height:844}});
    page.setDefaultTimeout(4000);
    const errors=[], unexpected=[], writes=[];
    const spaces=[{id:'11',name:'Equipo',timezone:'UTC',kind:'business',role,membership_id:'21'}];
    const members=[{id:'22',display_name:'Marta Ruiz',email:'marta@example.test',role:'member',status:'active',account_status:'active',account_verified:true}];
    const received=[{id:'42',workspace_name:'Otro equipo',inviter_name:'Ana',workspace_role:'member'}];
    const sent=[];
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/fixture.html',route=>route.fulfill({contentType:'text/html',body:'<main class="page"></main><script type="module" src="/fixture.jsx"></script>'}));
    await page.route('**/v1/**',async route=>{
      const req=route.request(), url=new URL(req.url()), path=url.pathname, method=req.method();
      const json=(value,status=200)=>route.fulfill({json:value,status});
      const list=(key,items)=>json({[key]:items,next_cursor:null});
      if(req.headers().authorization==='Bearer fixture') {
        if(method==='GET'&&url.searchParams.get('limit')==='100') {
          if(path===workspaces)return list('workspaces',spaces);
          if(path===incoming)return list('invitations',received);
          if(role==='admin') {
            if(path===`${ws}/memberships`&&url.searchParams.get('status')==='all')return list('memberships',members);
            if(path===`${ws}/invitations`)return list('invitations',sent);
            if(path===`${ws}/subjects`)return list('subjects',[{id:'3',display_name:'Agenda'}]);
            if(path==='/v1/contacts')return list('contacts',[{id:'35',display_name:'Luis'}]);
          }
        }
        const body=req.postDataJSON();
        const record=value=>{writes.push([method,path,body]);return json(value);};
        if(method==='POST'&&path===workspaces){const workspace={id:'12',role:'admin',...body};spaces.push(workspace);return record({workspace});}
        if(method==='PUT'&&path===ws){Object.assign(spaces[0],body);return record({workspace:spaces[0]});}
        if(method==='PUT'&&path===`${ws}/memberships/22/role`){members[0].role=body.role;return record({membership:members[0]});}
        if(method==='POST'&&path===`${ws}/memberships/22/revoke`){members[0].status='revoked';return record({membership:members[0]});}
        if(method==='POST'&&path===`${ws}/invitations`){const invitation={id:'51',email:body.email||'luis@example.test',status:'pending',workspace_role:body.workspace_role};sent.push(invitation);return record({invitation});}
        if(method==='POST'&&path===`${ws}/invitations/51/revoke`){sent[0].status='revoked';return record({invitation:sent[0]});}
        if(method==='POST'&&path===`${incoming}/42/accept`){received.pop();spaces.push({id:'42',name:'Otro equipo'});return record({status:'accepted'});}
        if(method==='POST'&&path==='/v1/invitations/accept'){spaces.push({id:'43',name:'Equipo por código'});return record({status:'accepted'});}
      }
      unexpected.push(`${method} ${path}${url.search}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/fixture.html`);
    await visit(page,writes);
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await server.close();
  }
}

test('creates and updates a workspace, refreshing the workspace selector data',()=>fixture(async(page,writes)=>{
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
  const row=page.getByRole('row').filter({hasText:'Marta Ruiz'});
  await row.getByRole('button',{name:'Cambiar rol'}).click();
  await page.getByRole('button',{name:'Confirmar cambio'}).click();
  await row.getByText('Administrador',{exact:true}).waitFor();
  await row.getByRole('button',{name:'Retirar miembro'}).click();
  await page.getByRole('button',{name:'Confirmar retirada'}).click();
  await row.getByText('Retirado',{exact:true}).waitFor();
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
  const code=page.getByRole('group',{name:'Aceptar con código'});
  await code.getByLabel('Código de invitación').fill('fixture-token');
  await code.getByRole('button',{name:'Aceptar código'}).click();
  await page.locator('output').getByText('Equipo por código',{exact:false}).waitFor();
  assert.equal(await page.getByRole('group',{name:'Editar espacio'}).count(),0);
  assert.deepEqual(writes,[['POST',`${incoming}/42/accept`,null],['POST','/v1/invitations/accept',{token:'fixture-token'}]]);
},'member'));
