import {useEffect,useId,useRef,useState} from 'react';
import {createPortal} from 'react-dom';
import {useQuery,useQueryClient} from '@tanstack/react-query';
import {api,ApiError} from './api.js';

const auth='/v1/auth';
const photo='/v1/me/profile-photo';
const compactFields={padding:0,justifyItems:'start'};
const send=(path,body,token)=>api(`${auth}/${path}`,{method:'POST',body,token});
const value=(form,name)=>String(form.get(name)||'');

function useAction() {
  const [busy,setBusy]=useState(false);
  const [error,setError]=useState('');
  const [notice,setNotice]=useState('');
  const pending=useRef(false);
  async function run(action) {
    if(pending.current)return;
    pending.current=true;
    setBusy(true);setError('');setNotice('');
    try {setNotice(await action()||'');}
    catch(e){setError(e.message);}
    finally {pending.current=false;setBusy(false);}
  }
  return {busy,error,notice,run};
}

function Feedback({error,notice}) {
  return <>{error&&<p role="alert" className="error">{error}</p>}{notice&&<p role="status">{notice}</p>}</>;
}

function handle(action,submit) {
  return event=>{
    event.preventDefault();
    event.stopPropagation();
    const form=event.currentTarget;
    const fields=new FormData(form);
    action.run(()=>submit(fields,form));
  };
}

export function AccessExtras({onLogin}={}) {
  const [view,setView]=useState(null);
  const dialog=useRef(null);
  const titleId=useId();
  useEffect(()=>{
    if(view&&!dialog.current.open)dialog.current.showModal();
  },[view]);
  return <><div role="group" aria-label="Opciones de acceso">
    <button type="button" className="text-button" onClick={()=>setView('register')}>Crear cuenta</button>
    <button type="button" className="text-button" onClick={()=>setView('reset')}>¿Olvidaste tu contraseña?</button>
  </div>{createPortal(<dialog ref={dialog} className="login-card" style={{maxWidth:'calc(100% - 32px)',color:'inherit'}} aria-labelledby={titleId} onClose={()=>setView(null)}>
    {view==='register'?<Register onLogin={onLogin} titleId={titleId}/>:view==='reset'?<Reset titleId={titleId}/>:null}
    {view&&<button type="button" className="text-button" onClick={()=>dialog.current.close()}>Volver al inicio de sesión</button>}
  </dialog>,document.body)}</>;
}

function Register({onLogin,titleId}) {
  const action=useAction();
  const [done,setDone]=useState(false);
  const timezone=Intl.DateTimeFormat().resolvedOptions().timeZone||'UTC';
  const timezones=[...new Set(['UTC',...(Intl.supportedValuesOf?.('timeZone')??['Europe/Madrid','America/New_York','Asia/Tokyo']),timezone])];
  return <><h1 id={titleId}>Crear cuenta</h1>{!done&&<form onSubmit={handle(action,async form=>{
    const result=await send('register',{
      display_name:value(form,'name').trim(),email:value(form,'email').trim(),password:value(form,'password'),
      locale:value(form,'locale'),timezone:value(form,'timezone'),
    });
    if(onLogin){onLogin(result.access_token);return;}
    setDone(true);
    return 'Cuenta creada. Ya puedes iniciar sesión.';
  })}>
    <label>Nombre<input name="name" autoComplete="name" required maxLength={200}/></label>
    <label>Correo electrónico<input name="email" type="email" autoComplete="email" required/></label>
    <label>Contraseña<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label>
    <label>Idioma<select name="locale" defaultValue="es"><option value="es">Español</option><option value="en">English</option></select></label>
    <label>Zona horaria<select name="timezone" defaultValue={timezone}>{timezones.map(zone=><option key={zone} value={zone}>{zone}</option>)}</select></label>
    <button className="primary" disabled={action.busy}>Registrarme</button>
  </form>}<Feedback {...action}/></>;
}

function Reset({titleId}) {
  const request=useAction(), confirm=useAction();
  const [sent,setSent]=useState(false);
  const [done,setDone]=useState(false);
  return <><h1 id={titleId}>Recuperar contraseña</h1>{!done&&<>
    <form onSubmit={handle(request,async form=>{
      const response=await send('password-reset/request',{email:value(form,'email').trim()});
      setSent(true);return response.message||'Si la dirección admite recuperación, recibirás un correo con las instrucciones';
    })}>
      <label>Correo electrónico<input name="email" type="email" autoComplete="email" required/></label>
      <button disabled={request.busy}>{sent?'Volver a enviar el código':'Enviar código'}</button><Feedback {...request}/>
    </form>
    {!sent&&<button type="button" className="text-button" onClick={()=>setSent(true)}>Ya tengo un código</button>}
    {sent&&<form onSubmit={handle(confirm,async form=>{
      const new_password=value(form,'password'),new_password_confirmation=value(form,'confirmation');
      if(new_password!==new_password_confirmation)throw new Error('Las contraseñas no coinciden.');
      await send('password-reset/confirm',{token:value(form,'code').trim(),new_password,new_password_confirmation});
      setDone(true);return 'Contraseña cambiada. Ya puedes iniciar sesión.';
    })}>
      <label>Código de recuperación<input name="code" autoComplete="one-time-code" required/></label>
      <label>Nueva contraseña<input name="password" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label>
      <label>Confirmar nueva contraseña<input name="confirmation" type="password" autoComplete="new-password" required minLength={12} maxLength={128}/></label>
      <button className="primary" disabled={confirm.busy}>Cambiar contraseña</button>
    </form>}
  </>}<Feedback {...confirm}/></>;
}

export function Account({token,account}) {
  return <AccountSettings key={token} token={token} account={account}/>;
}

function AccountSettings({token,account}) {
  const client=useQueryClient();
  const [updated,setUpdated]=useState(null);
  async function reload() {
    const result=await api('/v1/me',{token});
    setUpdated(result.user);
    client.setQueryData(['me'],result);
    return result.user;
  }
  const profile=updated||account;
  return <section className="panel fields">
    <header><h1>Mi cuenta</h1>
      {profile&&<><p>{profile.display_name}</p><p>{profile.email}</p>{profile.contact_code&&<p>Código de contacto: <code>{profile.contact_code}</code></p>}</>}
    </header>
    <Photo token={token} hasPhoto={!!profile?.profile_photo_url} reload={reload}/>
    <Verification token={token} verified={!!profile?.email_verified_at} reload={reload}/>
    <Totp token={token} enabled={profile?.totp_enabled} reload={reload}/>
  </section>;
}

function Verification({token,verified,reload}) {
  const action=useAction();
  return <section className="fields" style={compactFields}><h2>Correo electrónico</h2>
    {verified?<p>Correo verificado</p>:<>
      <p>Solicita un código e introdúcelo aquí para verificar tu correo.</p>
      <button type="button" disabled={action.busy} onClick={()=>action.run(async()=>{
        const result=await send('email-verification/request',undefined,token);
        if(result.status==='already_verified'){await reload();return;}
        return 'Código de verificación enviado.';
      })}>Enviar código de verificación</button>
      <form className="fields" style={compactFields} onSubmit={handle(action,async fields=>{
        await send('email-verification/confirm',{token:value(fields,'code').trim()},token);
        await reload();
      })}>
        <label>Código de verificación<input name="code" required autoComplete="one-time-code"/></label>
        <button disabled={action.busy}>Verificar correo</button>
      </form>
    </>}<Feedback {...action}/>
  </section>;
}

function Totp({token,enabled,reload}) {
  const action=useAction();
  const [setup,setSetup]=useState(null);
  const [codes,setCodes]=useState(null);
  const [recovery,setRecovery]=useState(false);
  const status=useQuery({queryKey:['account-totp',token],queryFn:({signal})=>api(`${auth}/totp`,{token,signal})});
  const active=status.data?.enabled??enabled;
  async function refresh(next) {
    await Promise.all([status.refetch(),reload()]);
    setRecovery(false);
    return next;
  }
  return <section className="fields" style={compactFields}><h2>Autenticación de dos factores</h2>
    <p>{active===undefined?'Consultando estado…':active?'Autenticación activada':'Autenticación desactivada'}</p>
    {status.isError&&<p role="alert" className="error">{status.error.message} <button type="button" onClick={()=>status.refetch()}>Reintentar</button></p>}
    {codes?<div><p>Guarda estos códigos en un lugar seguro. Solo se muestran una vez.</p>
      <ul>{codes.map(code=><li key={code}><code>{code}</code></li>)}</ul>
      <button type="button" onClick={()=>setCodes(null)}>Ya guardé los códigos</button>
    </div>:setup?<form className="fields" style={compactFields} onSubmit={handle(action,async form=>{
      const result=await send('totp/confirm',{code:value(form,'code').trim()},token);
      setCodes(result.recovery_codes);setSetup(null);
      return refresh();
    })}>
      <p>Añade CargoCare a tu app de autenticación con esta clave: <code>{setup.secret}</code></p>
      {setup.otpauth_url?.startsWith('otpauth://totp/')&&<p><a href={setup.otpauth_url}>Abrir app de autenticación</a></p>}
      <label>Código de autenticación<input name="code" autoComplete="one-time-code" inputMode="numeric" pattern="[0-9]{6}" required/></label>
      <button disabled={action.busy}>Activar autenticación</button>
      <button type="button" disabled={action.busy} onClick={()=>setSetup(null)}>Cancelar configuración</button>
    </form>:active!==undefined&&<form key={String(active)} className="fields" style={compactFields} onSubmit={handle(action,async (fields,form)=>{
      const password=value(fields,'password');
      if(!active){setSetup(await send('totp/setup',{password},token));return;}
      await send('totp/disable',{password,[recovery?'recovery_code':'code']:value(fields,'code').trim()},token);
      form.reset();return refresh();
    })}>
      <label>Contraseña actual<input name="password" type="password" autoComplete="current-password" required/></label>
      {active&&<><label><input type="checkbox" checked={recovery} onChange={event=>setRecovery(event.target.checked)}/> Usar código de recuperación</label>
        <label>{recovery?'Código de recuperación':'Código de autenticación'}<input key={String(recovery)} name="code" inputMode={recovery?'text':'numeric'} autoComplete={recovery?'off':'one-time-code'} pattern={recovery?undefined:'[0-9]{6}'} required/></label></>}
      <button disabled={action.busy}>{active?'Desactivar autenticación':'Configurar autenticación'}</button>
    </form>}
    <Feedback {...action}/>
  </section>;
}

async function photoRequest(token,options) {
  const response=await fetch(photo,{...options,headers:{Authorization:`Bearer ${token}`},cache:'no-store'});
  if(!response.ok){
    const data=await response.json().catch(()=>null);
    throw new ApiError(response.status,data?.error);
  }
  return response;
}

export function useProfilePhoto(token,hasPhoto) {
  const query=useQuery({queryKey:['profile-photo',token],enabled:hasPhoto,
    queryFn:async({signal})=>(await photoRequest(token,{signal})).blob()});
  const [image,setImage]=useState('');
  useEffect(()=>{
    const url=hasPhoto&&query.data?URL.createObjectURL(query.data):'';
    setImage(url);
    return ()=>{if(url)URL.revokeObjectURL(url);};
  },[hasPhoto,query.data]);
  return {image:hasPhoto?image:'',imageError:hasPhoto?query.error?.message:''};
}

function Photo({token,hasPhoto,reload}) {
  const action=useAction();
  const client=useQueryClient();
  const {image,imageError}=useProfilePhoto(token,hasPhoto);
  return <section className="fields" style={compactFields}><h2>Foto de perfil</h2>
    {image&&hasPhoto&&<img src={image} alt="Foto de perfil" width="96" height="96" style={{objectFit:'cover',borderRadius:'50%'}}/>}
    {imageError&&<p role="alert" className="error">{imageError}</p>}
    <form className="fields" style={compactFields} onSubmit={handle(action,async (fields,form)=>{
      const file=fields.get('file');
      if(!file?.size||file.size>10*1024*1024||!(/\.(jpe?g|png|webp)$/i.test(file.name)))throw new Error('Elige una imagen JPEG, PNG o WebP de hasta 10 MiB.');
      await photoRequest(token,{method:'PUT',body:fields});
      form.reset();await reload();await client.invalidateQueries({queryKey:['profile-photo',token]});
      return 'Foto guardada.';
    })}>
      <label>Elegir imagen<input name="file" type="file" accept="image/jpeg,image/png,image/webp,.jpeg,.jpg,.png,.webp" required/></label>
      <button disabled={action.busy}>Guardar foto</button>
    </form>
    {hasPhoto&&<button type="button" disabled={action.busy} onClick={()=>action.run(async()=>{
      await api(`${photo}/delete`,{method:'POST',token});await reload();client.removeQueries({queryKey:['profile-photo',token]});return 'Foto eliminada.';
    })}>Eliminar foto</button>}
    <Feedback {...action}/>
  </section>;
}
