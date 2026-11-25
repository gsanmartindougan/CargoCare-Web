import { useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { api, ApiError } from './api';

export default function TotpSettings({ language, emailVerified }: { language: 'es' | 'en'; emailVerified: boolean }) {
  const es = language === 'es';
  const [enabled, setEnabled] = useState(false);
  const [recoveryMode, setRecoveryMode] = useState(false);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [password, setPassword] = useState('');
  const [code, setCode] = useState('');
  const [secret, setSecret] = useState('');
  const [qrCode, setQrCode] = useState('');
  const [recoveryCodes, setRecoveryCodes] = useState<string[]>([]);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  useEffect(() => {
    let active = true;
    void api.totpStatus().then(result => {
      if (active) setEnabled(result.enabled);
    }).catch(() => {
      if (active) setError(es ? 'No se pudo cargar el estado de 2FA.' : 'Could not load 2FA status.');
    }).finally(() => { if (active) setLoading(false); });
    return () => { active = false; };
  }, [es]);

  const startSetup = async () => {
    setBusy(true); setError(''); setNotice('');
    try {
      const result = await api.beginTotpSetup(password);
      const qr = await QRCode.toDataURL(result.otpauth_url, { width: 224, margin: 2 });
      setSecret(result.secret);
      setQrCode(qr);
      setPassword('');
    } catch (cause) { setError(errorText(cause, es)); }
    finally { setBusy(false); }
  };

  const confirmSetup = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError('');
    try {
      const result = await api.confirmTotpSetup(code);
      setRecoveryCodes(result.recovery_codes);
      setEnabled(true); setSecret(''); setQrCode(''); setCode('');
    } catch (cause) { setError(errorText(cause, es)); }
    finally { setBusy(false); }
  };

  const disable = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try {
      await api.disableTotp(password, code, recoveryMode);
      setEnabled(false); setPassword(''); setCode('');
      setNotice(es ? 'La autenticación en dos pasos está desactivada.' : 'Two-factor authentication is disabled.');
    } catch (cause) { setError(errorText(cause, es)); }
    finally { setBusy(false); }
  };

  return <section className="panel totp-settings">
    <h2>{es ? 'Autenticación en dos pasos' : 'Two-factor authentication'}</h2>
    <p className="muted">{es
      ? 'Usa Google Authenticator, Authy, 1Password u otra aplicación compatible con TOTP. También sirve para verificar tu cuenta si no tienes correo configurado.'
      : 'Use Google Authenticator, Authy, 1Password, or another TOTP-compatible app. It can also verify your account when email is unavailable.'}</p>
    {loading ? <p role="status">{es ? 'Cargando…' : 'Loading…'}</p> : enabled ? <>
      <p role="status">{es ? 'La autenticación en dos pasos está activa.' : 'Two-factor authentication is active.'}</p>
      {recoveryCodes.length > 0 ? <div className="totp-recovery-codes" role="status">
        <strong>{es ? 'Guarda estos códigos de recuperación. Solo se muestran ahora.' : 'Save these recovery codes. They are shown only now.'}</strong>
        <p>{recoveryCodes.join(' · ')}</p>
        <button className="secondary" type="button" onClick={() => setRecoveryCodes([])}>{es ? 'Ya los he guardado' : 'I have saved them'}</button>
      </div> : <form className="stack" onSubmit={disable}>
        <label>{es ? 'Contraseña' : 'Password'}<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
        <label>{recoveryMode ? (es ? 'Código de recuperación' : 'Recovery code') : (es ? 'Código del autenticador' : 'Authenticator code')}<input inputMode={recoveryMode ? 'text' : 'numeric'} autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value)} minLength={recoveryMode ? 8 : 6} maxLength={recoveryMode ? 32 : 8} required /></label>
        <button className="text-link" type="button" onClick={() => { setRecoveryMode(value => !value); setCode(''); }}>{recoveryMode ? (es ? 'Usar código del autenticador' : 'Use authenticator code') : (es ? 'Usar código de recuperación' : 'Use recovery code')}</button>
        <button className="secondary" disabled={busy}>{es ? 'Desactivar 2FA' : 'Disable 2FA'}</button>
      </form>}
    </> : secret ? <form className="stack" onSubmit={confirmSetup}>
      <p>{es ? 'Escanea este QR con Google Authenticator, Authy o 1Password. Si no puedes escanearlo, añade una cuenta manualmente con la clave de abajo. Introduce el código de seis dígitos de la aplicación y guarda los códigos de recuperación al activar 2FA.' : 'Scan this QR code with Google Authenticator, Authy, or 1Password. If you cannot scan it, add an account manually with the key below. Enter the six-digit code from the app and save the recovery codes after enabling 2FA.'}</p>
      {qrCode && <img className="totp-qr" src={qrCode} alt={es ? 'Código QR para configurar el autenticador' : 'QR code to set up the authenticator'} />}
      <label>{es ? 'Clave de configuración' : 'Setup key'}<code className="totp-secret">{secret}</code></label>
      <label>{es ? 'Código del autenticador' : 'Authenticator code'}<input inputMode="numeric" autoComplete="one-time-code" value={code} onChange={event => setCode(event.target.value)} minLength={6} maxLength={6} required /></label>
      <button className="primary" disabled={busy}>{es ? 'Activar 2FA' : 'Enable 2FA'}</button>
    </form> : <form className="stack" onSubmit={event => { event.preventDefault(); void startSetup(); }}>
      {!emailVerified && <p role="note">{es ? 'Activa 2FA para verificar tu cuenta y habilitar las funciones protegidas.' : 'Enable 2FA to verify your account and unlock protected features.'}</p>}
      <p>{es ? 'Necesitas Google Authenticator, Authy, 1Password u otra app compatible. Introduce tu contraseña y pulsa «Configurar autenticador»; luego añade la clave que aparecerá en esa app y confirma su código.' : 'You need Google Authenticator, Authy, 1Password, or another compatible app. Enter your password and select “Set up authenticator”; then add the displayed key to that app and confirm its code.'}</p>
      <label>{es ? 'Contraseña actual' : 'Current password'}<input type="password" autoComplete="current-password" value={password} onChange={event => setPassword(event.target.value)} required /></label>
      <button className="primary" disabled={busy}>{es ? 'Configurar autenticador' : 'Set up authenticator'}</button>
    </form>}
    {notice && <p role="status">{notice}</p>}
    {error && <p className="error" role="alert">{error}</p>}
  </section>;
}

function errorText(cause: unknown, es: boolean) {
  const code = cause instanceof ApiError ? cause.code : '';
  if (code === 'invalid_totp_code') return es ? 'El código no es válido.' : 'The code is invalid.';
  if (code === 'invalid_credentials') return es ? 'La contraseña o el código no son correctos.' : 'The password or code is incorrect.';
  if (code === 'totp_already_enabled') return es ? 'La autenticación en dos pasos ya está activa.' : 'Two-factor authentication is already active.';
  if (code === 'totp_unavailable') return es ? 'El servidor no tiene configurada la clave de cifrado TOTP. Configura CARGOCARE_TOTP_ENCRYPTION_KEY y reinicia la API.' : 'The server is missing its TOTP encryption key. Configure CARGOCARE_TOTP_ENCRYPTION_KEY and restart the API.';
  return es ? 'No se pudo actualizar la autenticación en dos pasos. Inténtalo de nuevo.' : 'Could not update two-factor authentication. Try again.';
}
