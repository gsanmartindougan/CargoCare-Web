import assert from 'node:assert/strict';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const account={id:'41',display_name:'Ana Vidal'};
const endpoint='https://push.example.test/device';
const keys={p256dh:'browser-public-key',auth:'browser-auth-key'};
const item={id:'71',workspace_id:'11',workspace_name:'Equipo Norte',workspace_timezone:'Europe/Madrid',subject_id:'3',subject_name:'Centro',title:'Visita programada',scheduled_start:'2026-12-29T15:00:00Z',status:'pending'};
const notifications=['assignment:71:41','reply:82'].map((id,index)=>({id,title:`Aviso ${index+1}`,summary:'Actividad del equipo',created_at:item.scheduled_start,read_at:null,workspace_name:item.workspace_name}));
notifications[1].invitation_id='82';

test('overview loads account-wide data and reads back notification changes',async()=>{
  const server=await createServer({server:{port:0,strictPort:false},plugins:[{
    name:'overview-fixture',
    resolveId:id=>id==='/overview-fixture.js'?'\0overview-fixture':null,
    load:id=>id==='\0overview-fixture'?`
      import React from 'react';
      import {createRoot} from 'react-dom/client';
      import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
      import {Overview} from '/src/overview.jsx';
      import {useSessionRealtime} from '/src/communications-realtime.js';
      function Fixture(){useSessionRealtime('overview-fixture');return React.createElement(Overview,{token:'overview-fixture',account:${JSON.stringify(account)}});}
      createRoot(document.querySelector('#root')).render(React.createElement(QueryClientProvider,{client:new QueryClient({defaultOptions:{queries:{retry:false}}})},React.createElement(Fixture)));
    `:null,
  }]});
  await server.listen();
  let browser;
  try {
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage();
    page.setDefaultTimeout(4000);
    const base=`http://127.0.0.1:${server.httpServer.address().port}`;
    await page.addInitScript(({endpoint,keys})=>{
      sessionStorage.setItem('cargocare.session','overview-fixture');
      Notification.requestPermission=async()=>'granted';
      const read=()=>localStorage.getItem('fixture.subscription') ? subscription : null;
      const subscription={endpoint,toJSON:()=>({endpoint,keys}),unsubscribe:async()=>{localStorage.removeItem('fixture.subscription');return true;}};
      const registration={active:{},pushManager:{getSubscription:async()=>read(),subscribe:async options=>{
        if(!options.userVisibleOnly||options.applicationServerKey[0]!==4) throw Error('Opciones push incorrectas');
        localStorage.setItem('fixture.subscription','1');return subscription;
      }}};
      navigator.serviceWorker.register=async path=>{
        if(path!=='/cargocare-push.js') throw Error('Worker inesperado');
        return registration;
      };
      navigator.serviceWorker.getRegistration=async()=>registration;
    },{endpoint,keys});
    await page.route(`${base}/`,route=>route.fulfill({contentType:'text/html',body:'<div id="root"></div><script type="module" src="/overview-fixture.js"></script>'}));
    const unexpected=[],writes=[],errors=[];
    let subscribed=false,socket,offerInvitation=false;
    await page.routeWebSocket('**/v1/realtime',route=>route.onMessage(message=>{
      assert.deepEqual(JSON.parse(message),{type:'authenticate',ticket:'test-ticket'});
      socket=route;
      route.send(JSON.stringify({v:1,type:'ready'}));
    }));
    page.on('pageerror',error=>errors.push(error.message));
    await page.route('**/v1/**',async route=>{
      const req=route.request(), url=new URL(req.url()), method=req.method(), path=url.pathname;
      if(req.headers().authorization==='Bearer overview-fixture') {
        if(method==='GET'&&path==='/v1/me') return route.fulfill({json:{user:account}});
        if(method==='GET'&&path==='/v1/workspaces') return route.fulfill({json:{workspaces:[]}});
        if(method==='GET'&&path==='/v1/invitations/incoming') return route.fulfill({json:{invitations:[{id:'82',workspace_name:item.workspace_name,inviter_name:'Marta'}]}});
        if(method==='GET'&&path==='/v1/dashboard/today') {
          const cursor=url.searchParams.get('after');
          if(cursor==='page-two') return route.fulfill({json:{tasks:[{...item,id:'72',title:'Segunda visita'}],next_cursor:null}});
          if(!cursor) return route.fulfill({json:{tasks:[item],next_cursor:'page-two'}});
        }
        if(method==='GET'&&path==='/v1/search'&&url.searchParams.get('q')==='Visita'&&url.searchParams.get('scope')==='tasks') return route.fulfill({json:{results:[{...item,type:'task'}],has_more:false}});
        if(method==='POST'&&path==='/v1/realtime/ticket') return route.fulfill({json:{ticket:'test-ticket'}});
        if(method==='GET'&&path==='/v1/notifications') {
          const visible=offerInvitation?notifications:notifications.slice(0,1);
          return route.fulfill({json:{notifications:visible,unread_count:visible.filter(row=>!row.read_at).length,next_refresh_at:null}});
        }
        if(method==='GET'&&path==='/v1/push/public-key') return route.fulfill({json:{public_key:'BA'}});
        if(method==='POST'&&path==='/v1/push/subscriptions') {
          assert.deepEqual(req.postDataJSON(),{endpoint,keys});subscribed=true;return route.fulfill({status:204});
        }
        if(method==='DELETE'&&path==='/v1/push/subscriptions') {
          assert.deepEqual(req.postDataJSON(),{endpoint});subscribed=false;return route.fulfill({status:204});
        }
        if(method==='POST'&&path===`/v1/notifications/${encodeURIComponent(notifications[0].id)}/read`) {
          writes.push(path);notifications[0].read_at=item.scheduled_start;return route.fulfill({json:{status:'read'}});
        }
        if(method==='POST'&&path==='/v1/notifications/read-all') {
          writes.push(path);notifications.forEach(row=>row.read_at=item.scheduled_start);return route.fulfill({json:{status:'read'}});
        }
      }
      unexpected.push(`${method} ${url.pathname}${url.search}`);return route.fulfill({status:500,json:{error:{message:'Ruta inesperada'}}});
    });
    await page.goto(base);
    await page.getByText('Visita programada',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Cargar más tareas'}).click();
    await page.getByText('Segunda visita',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Buscar',exact:true}).click();
    await page.getByRole('searchbox').fill('Visita');
    await page.getByRole('button',{name:'Buscar',exact:true}).last().click();
    await page.getByRole('table',{name:'Resultados de búsqueda'}).getByText('Visita programada').waitFor();
    await page.getByRole('button',{name:'Notificaciones',exact:true}).click();
    await page.getByText('1 sin leer',{exact:true}).waitFor();
    assert.ok(socket,'authenticated notification socket');
    offerInvitation=true;
    socket.send(JSON.stringify({v:1,type:'invalidate',scopes:['notifications']}));
    await page.getByText('2 sin leer',{exact:true}).waitFor();
    assert.equal(await page.getByRole('link',{name:'Ver invitaciones recibidas'}).getAttribute('href'),'/espacios');
    await page.getByRole('button',{name:'Marcar como leída',exact:true}).first().click();
    await page.getByText('1 sin leer',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Marcar todo como leído'}).click();
    await page.getByText('0 sin leer',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Activar avisos push',exact:true}).click();
    await page.getByRole('button',{name:'Desactivar avisos push',exact:true}).waitFor();
    assert.equal(subscribed,true);
    await page.reload();
    await page.getByRole('button',{name:'Notificaciones',exact:true}).click();
    await page.getByText('0 sin leer',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Desactivar avisos push',exact:true}).click();
    await page.getByRole('button',{name:'Activar avisos push',exact:true}).waitFor();
    assert.equal(subscribed,false);
    assert.equal(await page.evaluate(()=>localStorage.getItem('fixture.subscription')),null);
    assert.deepEqual(writes,['/v1/notifications/assignment%3A71%3A41/read','/v1/notifications/read-all']);
    await page.goto(`${base}/notificaciones`);
    await page.getByRole('link',{name:'Ver invitaciones recibidas'}).click();
    await page.getByRole('button',{name:`Aceptar invitación de ${item.workspace_name}`}).waitFor();
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {await browser?.close();await server.close();}
});
