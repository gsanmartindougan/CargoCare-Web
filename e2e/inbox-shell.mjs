import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {mkdtemp,readFile,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import test from 'node:test';
import {chromium} from 'playwright-core';
import {build} from 'vite';

test('global inboxes retain the underlying route and support both legacy URLs',async t=>{
  const outDir=await mkdtemp(join(tmpdir(),'cc-inbox-build-'));
  t.after(()=>rm(outDir,{recursive:true,force:true}));
  await build({configFile:false,envFile:false,esbuild:{jsx:'automatic'},logLevel:'error',build:{outDir}});
  const server=createServer(async(req,res)=>{
    const {pathname}=new URL(req.url,'http://fixture');
    const type=pathname.endsWith('.js')?'text/javascript':pathname.endsWith('.css')?'text/css':'text/html';
    try {
      if(pathname.startsWith('/v1/')) throw Error('Unmocked API');
      const body=await readFile(join(outDir,pathname.startsWith('/assets/')?pathname:'index.html'));
      res.writeHead(200,{'content-type':type}).end(body);
    } catch {res.writeHead(404).end();}
  });
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  t.after(()=>new Promise(resolve=>server.close(resolve)));
  const base=`http://127.0.0.1:${server.address().port}`;
  const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
  try {
    const page=await browser.newPage({viewport:{width:1440,height:840}});
    page.setDefaultTimeout(5000);
    await page.addInitScript(()=>sessionStorage.setItem('cargocare.session','inbox-fixture'));
    const created_at='2026-01-02T10:00:00Z';
    const peer={user_id:'peer',display_name:'Ana Ruiz'};
    const notice={id:'assignment:42',title:'Aviso inicial',summary:'Equipo de cuidado',created_at};
    const messages=[{sequence:'1',sender_user_id:'peer',body:'Mensaje inicial',created_at}];
    const unexpected=[],writes=[],errors=[];
    let socket;
    page.on('pageerror',error=>errors.push(error.message));
    await page.routeWebSocket('**/v1/realtime',route=>route.onMessage(message=>{
      assert.deepEqual(JSON.parse(message),{type:'authenticate',ticket:'inbox-ticket'});
      socket=route;
      route.send(JSON.stringify({v:1,type:'ready'}));
    }));
    await page.route('**/v1/**',async route=>{
      const req=route.request(), {pathname}=new URL(req.url()), method=req.method();
      const reply=json=>route.fulfill({json});
      const conversation={id:'thread',kind:'direct',title:peer.display_name,can_send:true,unread_count:1,last_message:messages.at(-1)};
      if(req.headers().authorization==='Bearer inbox-fixture') switch(`${method} ${pathname}`) {
        case 'GET /v1/me': return reply({user:{id:'self',display_name:'Usuario de pruebas',profile_photo_url:'/v1/me/profile-photo'}});
        case 'GET /v1/me/profile-photo': return route.fulfill({contentType:'image/png',body:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR4kAAAAASUVORK5CYII=','base64')});
        case 'GET /v1/auth/totp': return reply({enabled:false});
        case 'POST /v1/auth/logout': return reply({status:'logged_out'});
        case 'GET /v1/dashboard/today': return reply({tasks:[]});
        case 'GET /v1/notes': return reply({notes:[]});
        case 'GET /v1/notes/folders': return reply({folders:[]});
        case 'POST /v1/realtime/ticket': return reply({ticket:'inbox-ticket'});
        case 'GET /v1/conversations': return reply({conversations:[conversation]});
        case 'GET /v1/contacts': return reply({contacts:[peer]});
        case 'GET /v1/conversations/thread': return reply({conversation,members:[peer]});
        case 'GET /v1/conversations/thread/messages': return reply({messages});
        case 'POST /v1/conversations/thread/messages': {
          const payload=req.postDataJSON();writes.push(payload);
          const message={sequence:'3',sender_user_id:'self',body:payload.body,created_at};messages.push(message);
          return reply({message});
        }
        case 'GET /v1/notifications': return reply({notifications:[notice],unread_count:notice.read_at?0:1});
        case 'POST /v1/notifications/assignment%3A42/read': notice.read_at=created_at;writes.push(pathname);return reply({status:'read'});
        case 'GET /v1/push/public-key': return reply({public_key:null});
      }
      unexpected.push(`${method} ${pathname}`);return route.abort();
    });
    await page.goto(`${base}/hoy`);
    await page.waitForFunction(()=>document.querySelector('.account-avatar img')?.naturalWidth>0);
    const launch=page.getByRole('button',{name:'Mensajes',exact:true});
    await launch.click();
    const chat=page.getByRole('dialog',{name:'Mensajes y contactos'});
    const history=chat.getByRole('region',{name:'Historial de mensajes'});
    const list=chat.getByRole('region',{name:'Conversaciones'});
    await list.getByRole('button',{name:/Ana Ruiz.*Mensaje inicial/}).click();
    await history.getByText('Mensaje inicial',{exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/hoy');
    assert.ok(await list.isVisible());
    const desktop=await chat.boundingBox();
    assert.ok(desktop.x>0&&desktop.x+desktop.width===1440);
    assert.ok(socket);
    messages.push({sequence:'2',sender_user_id:'peer',body:'Mensaje en directo',created_at});
    socket.send(JSON.stringify({v:1,type:'invalidate',changes:[{conversation_id:'thread'}]}));
    await history.getByText('Mensaje en directo',{exact:true}).waitFor();
    await page.setViewportSize({width:320,height:560});
    assert.equal(await list.isVisible(),false);
    assert.equal((await chat.boundingBox()).width,320);
    assert.equal(await chat.evaluate(el=>el.scrollWidth>el.clientWidth),false);
    await chat.getByRole('textbox',{name:'Mensaje'}).fill('Respuesta móvil');
    await chat.getByRole('button',{name:'Enviar mensaje'}).click();
    await history.getByText('Respuesta móvil',{exact:true}).waitFor();
    await chat.getByRole('button',{name:'Volver a conversaciones'}).click();
    await list.getByRole('button',{name:/Ana Ruiz.*Respuesta móvil/}).waitFor();
    await page.keyboard.press('Escape');
    await chat.waitFor({state:'hidden'});
    assert.equal(await launch.evaluate(el=>el===document.activeElement),true);
    const footer=page.getByRole('complementary').locator('footer');
    const bell=footer.getByRole('button',{name:'Notificaciones',exact:true});
    await bell.click();
    const notifications=page.getByRole('dialog',{name:'Notificaciones'});
    await notifications.getByText('Aviso inicial',{exact:true}).waitFor();
    assert.equal(await notifications.getByRole('navigation',{name:'Resumen'}).count(),0);
    assert.equal(await notifications.getByRole('searchbox').count(),0);
    assert.equal(await notifications.getByRole('heading',{name:'Notificaciones',exact:true}).count(),1);
    await notifications.getByRole('button',{name:'Marcar como leída',exact:true}).click();
    await notifications.getByText('0 sin leer',{exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/hoy');
    assert.equal((await notifications.boundingBox()).width,320);
    assert.equal(await notifications.locator('.inbox-body').evaluate(el=>el.scrollWidth>el.clientWidth),false);
    await notifications.getByRole('button',{name:'Cerrar panel'}).click();
    assert.equal(await bell.evaluate(el=>el===document.activeElement),true);
    await page.goto(`${base}/mensajes`);
    await chat.getByText('Respuesta móvil',{exact:true}).waitFor();
    await page.goto(`${base}/notificaciones`);
    await notifications.getByText('0 sin leer',{exact:true}).waitFor();
    await notifications.getByRole('button',{name:'Cerrar panel'}).click();
    await page.getByRole('heading',{name:'Hoy',exact:true}).waitFor();
    assert.equal(new URL(page.url()).pathname,'/hoy');
    const messagesButton=footer.getByRole('button',{name:'Mensajes',exact:true});
    const avatar=footer.getByRole('link',{name:/Mi cuenta/});
    const logout=footer.getByRole('button',{name:'Cerrar sesión',exact:true});
    const notes=footer.getByRole('link',{name:'Notas',exact:true});
    for (const width of [320,860,861,1440]) {
      await page.setViewportSize({width,height:840});
      for (const control of [bell,messagesButton,avatar,notes,logout]) {
        const box=await control.boundingBox();
        assert.ok(box&&box.width>=44&&box.height>=44&&box.x>=0&&box.x+box.width<=width);
      }
      assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth),width);
    }
    await page.setViewportSize({width:320,height:560});
    await page.getByRole('button',{name:'Menú'}).click();
    await page.getByRole('navigation',{name:'Módulos'}).getByRole('link',{name:'Buscar'}).click();
    await page.getByRole('heading',{name:'Buscar',exact:true}).waitFor();
    await page.getByRole('searchbox').waitFor();
    assert.equal(new URL(page.url()).pathname,'/buscar');
    await notes.click();
    await page.getByRole('heading',{name:'Notas personales'}).waitFor();
    await avatar.click();
    assert.equal(new URL(page.url()).pathname,'/cuenta');
    await page.getByRole('heading',{name:'Mi cuenta'}).waitFor();
    await logout.focus();
    await page.keyboard.press('Enter');
    await page.getByRole('heading',{name:'Iniciar sesión'}).waitFor();
    assert.equal(await page.evaluate(()=>sessionStorage.getItem('cargocare.session')),null);
    assert.equal(writes.length,2);
    assert.equal(writes[0].body,'Respuesta móvil');
    assert.match(writes[0].client_request_id,/^[\da-f-]{36}$/);
    assert.equal(writes[1],'/v1/notifications/assignment%3A42/read');
    assert.deepEqual(unexpected,[]);
    assert.deepEqual(errors,[]);
  } finally {await browser.close();}
});
