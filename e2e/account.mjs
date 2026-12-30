import assert from 'node:assert/strict';
import {mkdtemp,rm} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {test} from 'node:test';
import {chromium} from 'playwright-core';
import {createServer} from 'vite';

const photo='/v1/me/profile-photo';
const auth='/v1/auth/';
const password='fixture-password';
const email='ana@example.test';
const user={id:'41',display_name:'Ana Vidal',email,email_verified_at:null,totp_enabled:false};

test('account access and settings use the CargoCare API contracts',async()=>{
  const cacheDir=await mkdtemp(join(tmpdir(),'cargocare-account-'));
  let entry;
  const server=await createServer({cacheDir,configFile:false,esbuild:{jsx:'automatic'},server:{host:'127.0.0.1',hmr:false},optimizeDeps:{include:['react','react/jsx-dev-runtime','react-dom','react-dom/client','@tanstack/react-query']},plugins:[{
    name:'account-fixture',
    resolveId:id=>id==='/account-fixture.mjs'?id:null,
    load:id=>id==='/account-fixture.mjs'?entry:null,
  }]});
  let browser;
  try {
    await server.listen();
    const base=`http://127.0.0.1:${server.httpServer.address().port}`;
    browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||'/usr/bin/chromium'});
    const page=await browser.newPage({viewport:{width:390,height:844},timezoneId:'Europe/Madrid'});
    page.setDefaultTimeout(5000);
    const failures=[],errors=[],writes=[];
    page.on('pageerror',error=>errors.push(error.message));
    const model={...user};
    const png=Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jR4kAAAAASUVORK5CYII=','base64');
    await page.route('**/account-fixture',route=>route.fulfill({contentType:'text/html',body:`<!doctype html><meta name="viewport" content="width=device-width, initial-scale=1"><div id="root"></div><script type="module" src="/account-fixture.mjs"></script>`}));
    entry=`
      import React from 'react';
      import ReactDOM from 'react-dom/client';
      import * as query from '@tanstack/react-query';
      import {AccessExtras,Account} from '/src/account.jsx';
      import '/src/styles.css';
      const client=new query.QueryClient({defaultOptions:{queries:{retry:false}}});
      function Login(){return React.createElement('h1',null,'Inicio de sesión de prueba');}
      function Fixture(){
        const [token,setToken]=React.useState(null);
        const profile=query.useQuery({queryKey:['me'],queryFn:async()=>({user:${JSON.stringify(user)}}),enabled:false});
        return token ? React.createElement(Account,{token,account:profile.data?.user||${JSON.stringify(user)}}) : React.createElement('main',{className:'login'},React.createElement('form',{className:'login-card',onSubmit:()=>{throw new Error('Unexpected login submission');}},React.createElement(Login),React.createElement(AccessExtras,{onLogin:setToken})));
      }
      ReactDOM.createRoot(document.getElementById('root')).render(React.createElement(query.QueryClientProvider,{client},React.createElement(Fixture)));
    `;
    await page.route('**/v1/**',async route=>{
      const request=route.request(), path=new URL(request.url()).pathname, method=request.method();
      const json=(data,status=200)=>route.fulfill({json:data,status});
      const bearer=request.headers().authorization==='Bearer account-fixture';
      if(method==='POST'&&!request.headers().authorization){
        const body=request.postDataJSON();
        if(path===auth+'register'){writes.push(body);return json({user,access_token:'account-fixture'},201);}
        if(path===auth+'password-reset/request'){writes.push(body);return json({status:'recovery_requested',message:'Si la dirección admite recuperación, recibirás un correo con las instrucciones'},202);}
        if(path===auth+'password-reset/confirm'){writes.push(body);return json({status:'password_reset',sessions_revoked:true});}
      }
      if(bearer){
        if(method==='GET'&&path==='/v1/me')return json({user:model});
        if(method==='GET'&&path===auth+'totp')return json({enabled:model.totp_enabled});
        if(method==='GET'&&path===photo&&model.profile_photo_url)return route.fulfill({body:png,contentType:'image/png'});
        if(method==='PUT'&&path===photo){writes.push(request.postData());model.profile_photo_url=photo;return route.fulfill({status:204});}
        if(method==='POST'){
          writes.push(request.postDataJSON());
          if(path===photo+'/delete'){delete model.profile_photo_url;return route.fulfill({status:204});}
          if(path===auth+'email-verification/request')return json({status:'verification_sent'},202);
          if(path===auth+'email-verification/confirm'){model.email_verified_at='2026-12-29T14:00:00Z';return json({status:'verified'});}
          if(path===auth+'totp/setup')return json({secret:'FIXTURESECRET',otpauth_url:'otpauth://totp/CargoCare?secret=FIXTURESECRET'});
          if(path===auth+'totp/confirm'){
            if(request.postDataJSON().code==='000000')return json({error:{message:'Código de autenticación inválido'}},422);
            model.totp_enabled=true;return json({status:'enabled',recovery_codes:['TEST-CODE']});
          }
          if(path===auth+'totp/disable'){model.totp_enabled=false;return json({status:'disabled'});}
        }
      }
      failures.push(`${method} ${path}`);return json({error:{message:'Ruta inesperada'}},500);
    });
    await page.goto(`${base}/account-fixture`);
    const heading=name=>page.getByRole('heading',{name,exact:true}).waitFor();
    const click=name=>page.getByRole('button',{name,exact:true}).click();
    const fill=(label,value)=>page.getByLabel(label,{exact:true}).fill(value);
    const visible=text=>page.getByText(text,{exact:true}).waitFor();
    await heading('Inicio de sesión de prueba').catch(error=>{throw errors.length?new Error(errors.join('\n')):error;});
    await click('¿Olvidaste tu contraseña?');
    await page.getByRole('dialog',{name:'Recuperar contraseña'}).waitFor();
    await page.setViewportSize({width:320,height:740});
    assert.equal(await page.locator('dialog').evaluate(el=>el.scrollWidth<=el.clientWidth),true);
    await page.keyboard.press('Escape');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await click('¿Olvidaste tu contraseña?');
    await fill('Correo electrónico',email);
    await click('Enviar código');
    await visible('Si la dirección admite recuperación, recibirás un correo con las instrucciones');
    await fill('Código de recuperación','reset-fixture');
    await fill('Nueva contraseña',password);
    await fill('Confirmar nueva contraseña',password);
    await click('Cambiar contraseña');
    await visible('Contraseña cambiada. Ya puedes iniciar sesión.');
    await click('Volver al inicio de sesión');
    await page.getByRole('dialog').waitFor({state:'hidden'});
    await click('Crear cuenta');
    assert.equal(await page.getByLabel('Zona horaria').inputValue(),'Europe/Madrid');
    await page.getByLabel('Idioma').selectOption('en');
    await page.getByLabel('Zona horaria').selectOption('America/New_York');
    await fill('Nombre','Ana Vidal');
    await fill('Correo electrónico',email);
    await fill('Contraseña',password);
    await click('Registrarme');
    await heading('Mi cuenta');
    await click('Enviar código de verificación');
    await visible('Código de verificación enviado.');
    await fill('Código de verificación','verify-fixture');
    await click('Verificar correo');
    await visible('Correo verificado');
    await fill('Contraseña actual',password);
    await click('Configurar autenticación');
    await visible('FIXTURESECRET');
    await fill('Código de autenticación','000000');
    await click('Activar autenticación');
    await page.getByRole('alert').getByText('Código de autenticación inválido').waitFor();
    await fill('Código de autenticación','012345');
    await click('Activar autenticación');
    await visible('TEST-CODE');
    await click('Ya guardé los códigos');
    await fill('Contraseña actual',password);
    await page.getByRole('checkbox',{name:'Usar código de recuperación'}).check();
    await fill('Código de recuperación','TEST-CODE');
    await click('Desactivar autenticación');
    await visible('Autenticación desactivada');
    await page.getByLabel('Elegir imagen').setInputFiles({name:'avatar.png',mimeType:'image/png',buffer:png});
    await click('Guardar foto');
    const image=page.getByRole('img',{name:'Foto de perfil'});
    await image.waitFor();
    await page.waitForFunction(()=>document.querySelector('img[alt="Foto de perfil"]')?.naturalWidth>0);
    await click('Eliminar foto');
    await image.waitFor({state:'detached'});
    await visible('Foto eliminada.');
    assert.equal(await page.evaluate(()=>document.documentElement.scrollWidth<=window.innerWidth),true);
    assert.deepEqual(writes.slice(0,-2),[{email},{token:'reset-fixture',new_password:password,new_password_confirmation:password},{email,password,display_name:'Ana Vidal',locale:'en',timezone:'America/New_York'},null,{token:'verify-fixture'},{password},{code:'000000'},{code:'012345'},{password,recovery_code:'TEST-CODE'}]);
    assert.match(writes.at(-2),/name="file"; filename="avatar\.png"/);
    assert.equal(writes.at(-1),null);
    assert.deepEqual(failures,[]);
    assert.deepEqual(errors,[]);
  } finally {
    await browser?.close();
    await server.close();
    await rm(cacheDir,{recursive:true,force:true});
  }
});
