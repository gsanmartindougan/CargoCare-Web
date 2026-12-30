import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {chromium} from 'playwright-core';
import {createServer as createVite} from 'vite';

const html=`<meta name="viewport" content="width=device-width, initial-scale=1"><div id="root" style="height: 500px; width: min(100%, 520px)"></div><script type="module" src="/communications-fixture.jsx"></script>`;
const entry=`import React from 'react';
import {createRoot} from 'react-dom/client';
import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
import {Communications} from '/src/communications.jsx';
import styles from '/src/styles.css?raw';
const style=document.createElement('style');style.textContent=styles;document.head.append(style);
createRoot(document.querySelector('#root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Communications token="fixture" account={{id:'self',contact_code:'MY-CODE'}}/></QueryClientProvider>);`;

async function fixture(t) {
  const cacheDir=await mkdtemp(join(tmpdir(),'cc-chat-'));
  t.after(()=>rm(cacheDir,{recursive:true,force:true}));
  const vite=await createVite({configFile:false,cacheDir,server:{middlewareMode:true,ws:false},plugins:[{
    name:'communications-fixture',load(id){if(id.endsWith('/communications-fixture.jsx'))return entry;},
    resolveId(id){if(id==='/communications-fixture.jsx')return process.cwd()+id;},
  }]});
  const server=createServer((req,res)=>{if(req.url==='/fixture'){res.setHeader('content-type','text/html');res.end(html);}else vite.middlewares(req,res);});
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(async()=>{await vite.close();await new Promise(resolve=>server.close(resolve));});
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  return {browser,url:`http://127.0.0.1:${server.address().port}/fixture`};
}

test('messages show real previews and return from a narrow thread after sending',async t=>{
  const {browser,url}=await fixture(t);
  try {
    const page=await browser.newPage({viewport:{width:320,height:560}});
    const created_at='2026-01-02T10:00:00Z';
    const makeMessage=(sequence,sender_user_id,body)=>({sequence:String(sequence),sender_user_id,body,created_at});
    const history=Array.from({length:20},(_,i)=>makeMessage(i+1,i%2?'self':'peer',i===19?'Real preview':`Earlier message ${i}`));
    const conversation={id:'chat',kind:'direct',title:'Ana Ruiz',can_send:true,unread_count:2};
    const unexpected=[],writes=[];
    await page.route('**/v1/**',async route=>{
      const {pathname}=new URL(route.request().url());
      const method=route.request().method();
      const item={...conversation,last_message:history.at(-1)};
      if(method==='GET'&&pathname==='/v1/conversations')return route.fulfill({json:{conversations:[item]}});
      if(method==='GET'&&pathname==='/v1/contacts')return route.fulfill({json:{contacts:[]}});
      if(method==='GET'&&pathname==='/v1/conversations/chat')return route.fulfill({json:{conversation:item,members:[{user_id:'peer',display_name:'Ana Ruiz'}]}});
      if(pathname==='/v1/conversations/chat/messages'){
        if(method==='GET')return route.fulfill({json:{messages:history}});
        if(method==='POST'){
          const payload=route.request().postDataJSON();writes.push(payload);
          const message=makeMessage(history.length+1,'self',payload.body);history.push(message);
          return route.fulfill({json:{message}});
        }
      }
      unexpected.push(`${method} ${pathname}`);return route.abort();
    });
    await page.goto(url);
    await page.getByText('Real preview',{exact:true}).waitFor({timeout:5000});
    const row=page.getByRole('button',{name:/Ana Ruiz.*Real preview/});
    await row.click();
    const back=page.getByRole('button',{name:'Volver a conversaciones'});
    await back.waitFor();
    assert.equal(await row.isVisible(),false);
    const historyPane=page.getByRole('region',{name:'Historial de mensajes'});
    const own=historyPane.getByText('Real preview',{exact:true});
    const peer=historyPane.getByText('Earlier message 18',{exact:true});
    await own.waitFor();
    assert.ok((await own.boundingBox()).x>(await peer.boundingBox()).x);
    const composer=page.getByRole('textbox',{name:'Mensaje'});
    const original=await composer.boundingBox();
    assert.ok(original.y+original.height<=500);
    for(const width of [320,1024]){
      await page.setViewportSize({width,height:560});
      assert.equal(await historyPane.evaluate(el=>el.scrollHeight>el.clientHeight),true);
      await historyPane.evaluate(el=>{el.scrollTop=0;});
      assert.equal((await composer.boundingBox()).y,original.y);
      assert.equal(await page.locator('.communications').evaluate(el=>el.scrollWidth>el.clientWidth),false);
    }
    await composer.fill('Fixture reply');
    await page.getByRole('button',{name:'Enviar mensaje'}).click();
    await historyPane.getByText('Fixture reply',{exact:true}).waitFor();
    assert.equal(writes.length,1);
    assert.equal(writes[0].body,'Fixture reply');
    assert.match(writes[0].client_request_id,/^[\da-f-]{36}$/);
    await back.click();
    await page.getByRole('button',{name:/Ana Ruiz.*Fixture reply/}).waitFor();
    assert.deepEqual(unexpected,[]);
  } finally {await browser.close();}
});

test('contacts are searchable in alphabetic order and actions update the directory',async t=>{
  const {browser,url}=await fixture(t);
  try {
    const page=await browser.newPage({viewport:{width:320,height:560}});
    const ana={user_id:'ana',display_name:'Ána Ruiz',contact_code:'ANA-CODE'};
    const zoe={user_id:'zoe',display_name:'Zoé Vera',contact_code:'ZOE-CODE'};
    const bea={user_id:'bea',display_name:'Beatriz Gil',contact_code:'BEA-CODE'};
    let contacts=[zoe,ana],requests=[{id:'pending',requester:bea},{id:'decline',requester:{display_name:'Diego Gil'}}];
    const writes=[],unexpected=[];
    await page.route('**/v1/**',async route=>{
      const {pathname}=new URL(route.request().url()),method=route.request().method();
      const chat={id:'chat',kind:'direct',title:zoe.display_name,can_send:true};
      if(method==='GET'){
        if(pathname==='/v1/contacts')return route.fulfill({json:{contacts}});
        if(pathname==='/v1/contact-requests/incoming')return route.fulfill({json:{requests}});
        if(pathname==='/v1/conversations')return route.fulfill({json:{conversations:[chat]}});
        if(pathname==='/v1/conversations/chat')return route.fulfill({json:{conversation:chat,members:[zoe]}});
        if(pathname==='/v1/conversations/chat/messages')return route.fulfill({json:{messages:[]}});
      }
      if(method==='POST'){
        writes.push([pathname,route.request().postDataJSON()]);
        if(pathname==='/v1/contacts/lookup')return route.fulfill({json:{user:bea}});
        if(pathname==='/v1/contact-requests')return route.fulfill({json:{}});
        if(pathname==='/v1/contact-requests/pending/accept'){
          contacts=[...contacts,bea];requests=requests.filter(item=>item.id!=='pending');return route.fulfill({json:{}});
        }
        if(pathname==='/v1/contact-requests/decline/decline'){
          requests=[];return route.fulfill({json:{}});
        }
        if(pathname==='/v1/contacts/ana/remove'){
          contacts=contacts.filter(person=>person!==ana);return route.fulfill({json:{}});
        }
        if(pathname==='/v1/conversations')return route.fulfill({json:{conversation:chat}});
      }
      unexpected.push(`${method} ${pathname}`);return route.abort();
    });
    await page.goto(url);
    await page.getByRole('button',{name:'Contactos',exact:true}).click();
    const search=page.getByRole('searchbox',{name:'Buscar contactos'});
    const message=page.getByRole('button',{name:/^Abrir conversación con /});
    await search.waitFor({timeout:4000});
    await message.last().waitFor();
    assert.deepEqual(await message.evaluateAll(rows=>rows.map(row=>row.getAttribute('aria-label'))),['Abrir conversación con Ána Ruiz','Abrir conversación con Zoé Vera']);
    assert.equal(await page.getByText('MY-CODE',{exact:true}).isVisible(),false);
    for(const width of [320,480,1024]){
      await page.setViewportSize({width,height:560});
      assert.equal(await page.locator('.communications-directory').evaluate(el=>el.scrollWidth>el.clientWidth),false);
      assert.ok((await message.first().boundingBox()).height>=44);
    }
    await search.fill('ana');
    assert.equal(await message.count(),1);
    await search.fill('ZOE-CODE');
    assert.equal(await message.getAttribute('aria-label'),'Abrir conversación con Zoé Vera');
    await search.fill('missing');
    await page.getByText('No se encontraron contactos.').waitFor();
    await search.fill('');
    await page.setViewportSize({width:320,height:560});
    await page.getByRole('button',{name:'Añadir contacto'}).click();
    await page.getByText('MY-CODE',{exact:true}).waitFor();
    assert.equal(await page.locator('.communications-directory').evaluate(el=>el.scrollWidth>el.clientWidth),false);
    await page.getByRole('textbox',{name:'Código de contacto',exact:true}).fill('BEA-CODE');
    await page.getByRole('button',{name:'Buscar código'}).click();
    await page.getByRole('status').getByText('Beatriz Gil').waitFor();
    await page.getByRole('button',{name:'Enviar solicitud'}).click();
    await page.getByText(/Solicitud recibida\./).waitFor();
    await page.getByRole('combobox',{name:'Identificar por'}).selectOption('email');
    await page.getByRole('textbox',{name:'Correo electrónico',exact:true}).fill('fixture@example.test');
    await page.getByRole('button',{name:'Enviar solicitud'}).click();
    await page.getByText(/Solicitud recibida\./).waitFor();
    await page.getByRole('button',{name:/Solicitudes recibidas/}).click();
    await page.getByRole('listitem').filter({hasText:'Beatriz Gil'}).getByRole('button',{name:'Aceptar',exact:true}).click();
    await page.getByRole('button',{name:'Abrir conversación con Beatriz Gil'}).waitFor();
    await page.getByRole('listitem').filter({hasText:'Diego Gil'}).getByRole('button',{name:'Rechazar',exact:true}).click();
    await page.getByText('No hay solicitudes pendientes.').waitFor();
    assert.equal(await page.getByRole('button',{name:'Abrir conversación con Diego Gil'}).count(),0);
    page.once('dialog',dialog=>dialog.accept());
    await page.getByRole('button',{name:'Retirar a Ána Ruiz de tus contactos'}).click();
    await page.getByRole('button',{name:'Abrir conversación con Ána Ruiz'}).waitFor({state:'hidden'});
    await page.getByRole('button',{name:'Abrir conversación con Zoé Vera'}).click();
    await page.getByRole('textbox',{name:'Mensaje'}).waitFor();
    assert.deepEqual(writes.map(([path])=>path),['/v1/contacts/lookup','/v1/contact-requests','/v1/contact-requests','/v1/contact-requests/pending/accept','/v1/contact-requests/decline/decline','/v1/contacts/ana/remove','/v1/conversations']);
    assert.deepEqual(writes[0][1],{contact_code:'BEA-CODE'});
    assert.equal(writes[1][1].contact_code,'BEA-CODE');
    assert.match(writes[1][1].client_request_id,/^[\da-f-]{36}$/);
    assert.equal(writes[2][1].email,'fixture@example.test');
    assert.deepEqual(writes.at(-1)[1],{kind:'direct',recipient_user_id:'zoe'});
    assert.deepEqual(unexpected,[]);
  } finally {await browser.close();}
});
