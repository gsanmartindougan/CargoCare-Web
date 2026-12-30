import test from 'node:test';
import assert from 'node:assert/strict';
import {invalidateRealtime,messagePage,mergeMessages,realtimeTargets,validConversationTitle} from './communications-api.js';
import {QueryClient} from '@tanstack/react-query';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';
import {fileURLToPath} from 'node:url';

test('notification invalidations stale both inboxes, but not another session',async()=>{
  const cache=new QueryClient();
  const keys=[['communications','fixture','notifications'],['workspace-incoming','fixture'],['communications','other','notifications']];
  keys.forEach(key=>cache.setQueryData(key,[]));
  await invalidateRealtime(cache,'fixture',{v:1,type:'invalidate',scopes:['notifications']});
  assert.deepEqual(keys.map(key=>cache.getQueryState(key).isInvalidated),[true,true,false]);
});

test('conversation titles use the API limit of 200 Unicode code points after trimming',()=>{
  const limit='😀'.repeat(200);
  assert.equal(validConversationTitle(` ${limit} `),true);
  assert.equal(validConversationTitle(`${limit}x`),false);
  assert.equal(validConversationTitle('   '),false);
  assert.equal(validConversationTitle('a\0b'),false);
});

test('message cursors are direction-specific and sequences stay exact', () => {
  const a = {sequence:'9007199254740992',body:'first'};
  const b = {sequence:'9007199254740993',body:'second'};
  assert.equal(messagePage('17','before',b.sequence),'/v1/conversations/17/messages?limit=50&before=9007199254740993');
  assert.equal(messagePage('17','after',a.sequence),'/v1/conversations/17/messages?limit=50&after=9007199254740992');
  assert.deepEqual(mergeMessages([b],[a,b]),[a,b]);
});

test('message changes refresh the conversation list but not an unrelated open thread', () => {
  const event={v:1,type:'invalidate',changes:[{conversation_id:'28',through_sequence:'19'}]};
  assert.deepEqual([...realtimeTargets(event,'17')],['conversations']);
  assert.deepEqual([...realtimeTargets(event,'28')],['conversations','thread']);
  assert.deepEqual([...realtimeTargets({v:1,type:'ready'},'17')],['conversations','contacts','notifications','thread']);
});

test('contact and message writes read back, and socket changes refresh the active view', {skip:!process.env.CHROMIUM_PATH,timeout:15000}, async()=>{
  const server=await createServer({root:fileURLToPath(new URL('../',import.meta.url)),configFile:false,clearScreen:false,
    server:{host:'127.0.0.1',port:0,hmr:false},optimizeDeps:{noDiscovery:true,include:['react','react/jsx-dev-runtime','react-dom/client','@tanstack/react-query']},esbuild:{jsx:'automatic'},plugins:[{name:'communications-fixture',configureServer(server){
      server.middlewares.use('/communications-view',(_req,res)=>{
        res.setHeader('content-type','text/html');
        res.end('<div id="root"></div><script type="module" src="/fixture.jsx"></script>');
      });
    },resolveId(id){if(id==='/fixture.jsx')return fileURLToPath(new URL('../fixture.jsx',import.meta.url));},load(id){
      if(!id.endsWith('/fixture.jsx'))return;
      return `import {createRoot} from 'react-dom/client';
        import {QueryClient,QueryClientProvider} from '@tanstack/react-query';
        import {Communications} from './src/communications.jsx';
        import {useSessionRealtime} from './src/communications-realtime.js';
        function Fixture(){useSessionRealtime('fixture');return <Communications token="fixture" account={{id:'1',contact_code:'CC-FIXTURE'}}/>;}
        createRoot(document.querySelector('#root')).render(<QueryClientProvider client={new QueryClient({defaultOptions:{queries:{retry:false}}})}><Fixture/></QueryClientProvider>);`;
    }}]});
  let browser;
  try {
    await server.listen();
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH});
    const page=await browser.newPage();
    page.setDefaultTimeout(3500);
    const unexpected=[],writes=[],messages=[];
    const request={id:'5',requester:{id:'2',display_name:'Ana',contact_code:'CC-ANA'}};
    let incoming=[],contacts=[],thread=null,authenticate;
    const authenticated=new Promise(resolve=>{authenticate=resolve;});
    await page.routeWebSocket('**/v1/realtime',route=>route.onMessage(message=>{
      assert.deepEqual(JSON.parse(message),{type:'authenticate',ticket:'fixture-ticket'});
      route.send(JSON.stringify({v:1,type:'ready'}));
      authenticate(route);
    }));
    await page.route('**/v1/**',async route=>{
      const req=route.request(),{pathname:path}=new URL(req.url()),method=req.method();
      if(req.headers().authorization==='Bearer fixture') {
        if(method==='GET') {
          if(path==='/v1/contacts')return route.fulfill({json:{contacts}});
          if(path==='/v1/contact-requests/incoming')return route.fulfill({json:{requests:incoming}});
          if(path==='/v1/conversations')return route.fulfill({json:{conversations:thread?[thread]:[]}});
          if(path==='/v1/conversations/8'&&thread)return route.fulfill({json:{conversation:thread,members:contacts}});
          if(path==='/v1/conversations/8/messages'&&thread)return route.fulfill({json:{messages}});
        }
        if(method==='POST') {
          if(path==='/v1/realtime/ticket')return route.fulfill({json:{ticket:'fixture-ticket'}});
          writes.push([path,req.postDataJSON()]);
          if(path==='/v1/contact-requests/5/accept') {
            incoming=[];contacts=[{...request.requester,user_id:'2'}];
            return route.fulfill({status:204});
          }
          if(path==='/v1/conversations') {
            thread={id:'8',kind:'direct',title:'Ana',can_send:true,unread_count:0};
            return route.fulfill({status:201,json:{conversation:thread}});
          }
          if(path==='/v1/conversations/8/messages') {
            const message={...req.postDataJSON(),sequence:'1',sender_user_id:'1',created_at:'2026-03-01T00:00:00Z'};
            messages.push(message);
            return route.fulfill({status:201,json:{message}});
          }
        }
      }
      unexpected.push(`${method} ${path}`);
      return route.fulfill({status:500,json:{error:{message:'Unexpected fixture request'}}});
    });
    await page.goto(`http://127.0.0.1:${server.httpServer.address().port}/communications-view`);
    await page.getByRole('button',{name:'Contactos',exact:true}).click();
    await page.getByRole('button',{name:/Solicitudes recibidas/}).click();
    await page.getByText('No hay solicitudes pendientes.').waitFor();
    const socket=await authenticated;
    incoming=[request];
    socket.send(JSON.stringify({v:1,type:'invalidate',scopes:['contact_requests']}));
    await page.getByRole('button',{name:'Aceptar',exact:true}).click();
    await page.getByText('No hay solicitudes pendientes.').waitFor();
    await page.getByRole('button',{name:'Abrir conversación'}).click();
    await page.getByRole('textbox',{name:'Mensaje',exact:true}).fill('  Hola Ana  ');
    await page.getByRole('button',{name:'Enviar mensaje'}).click();
    await page.getByText('Hola Ana',{exact:true}).waitFor();
    messages.push({sequence:'2',sender_user_id:'2',body:'Hola de vuelta',created_at:'2026-03-01T00:01:00Z'});
    socket.send(JSON.stringify({v:1,type:'invalidate',changes:[{conversation_id:'8',through_sequence:'2'}]}));
    await page.getByText('Hola de vuelta',{exact:true}).waitFor();
    await page.getByRole('button',{name:'Nueva conversación'}).click();
    await page.getByRole('combobox',{name:/^Tipo/}).selectOption('group');
    const title=page.getByRole('textbox',{name:'Nombre',exact:true});
    const create=page.getByRole('button',{name:'Crear conversación',exact:true});
    await title.fill('😀'.repeat(201));
    assert.equal(await create.isDisabled(),true);
    await title.fill('😀'.repeat(200));
    assert.equal(await create.isEnabled(),true);
    assert.deepEqual(writes.slice(0,2),[['/v1/contact-requests/5/accept',null],['/v1/conversations',{kind:'direct',recipient_user_id:'2'}]]);
    assert.equal(writes.length,3);
    assert.equal(writes[2][0],'/v1/conversations/8/messages');
    assert.equal(writes[2][1].body,'Hola Ana');
    assert.match(writes[2][1].client_request_id,/^[0-9a-f-]{36}$/);
    assert.deepEqual(unexpected,[]);
  } finally {
    await browser?.close();
    await server.close();
  }
});
