import { createContext, lazy, Suspense, useCallback, useContext, useEffect, useMemo, useRef, useState } from 'react';
import { Link, Navigate, NavLink, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom';
import { api, ApiError, getToken, setToken, type SearchResult, type Subject, type Task, type User, type Workspace } from './api';
import AgendaCalendar from './AgendaCalendar';
import ReceiverManagement from './ReceiverManagement';
import { SubjectCreateModal, WorkspaceCreateModal, WorkspaceEditModal } from './EntityCreateModal';
import TaskCreateModal from './TaskCreateModal';
import ScopedTaskCreateModal from './ScopedTaskCreateModal';
import TaskDetailPage from './TaskDetailPage';
import ScopedTaskDetailPage from './ScopedTaskDetailPage';
import WorkspaceTeamPanel from './WorkspaceMembersPage';
import IncomingInvitationsPanel from './IncomingInvitationsPanel';
import { ProfileAvatar, ProfilePhotoEditor } from './ProfilePhoto';
import CargoCareBrand from './CargoCareBrand';
import MessagingPanel from './MessagingPanel';
import { CommunicationsProvider } from './CommunicationsContext';
import ContactCode from './ContactCode';
import TotpSettings from './TotpSettings';
const AttachmentSection = lazy(() => import('./AttachmentSection'));

type Language = 'es' | 'en';
type Palette = { id: string; name: [string, string]; colors: string[]; primary: string };
const palettes: Palette[] = [
  { id: 'dulce_azul', name: ['Dulce azul', 'Sweet blue'], colors: ['#fff2c6', '#fff8de', '#aac4f5', '#8ca9ff'], primary: '#435d9a' },
  { id: 'niebla_lavanda', name: ['Niebla lavanda', 'Lavender mist'], colors: ['#555879', '#98a1bc', '#ded3c4', '#f4ebd3'], primary: '#555879' },
  { id: 'verde_agua', name: ['Verde agua', 'Sea green'], colors: ['#287a74', '#55a9a0', '#aeeed3', '#fff8b0'], primary: '#1d625b' },
  { id: 'ciruela_lima', name: ['Ciruela y lima', 'Plum and lime'], colors: ['#450c3f', '#b9d175', '#d9efbd', '#f5fbda'], primary: '#450c3f' },
  { id: 'bosque_suave', name: ['Bosque suave', 'Soft forest'], colors: ['#e8f5e9', '#a5d6a7', '#66bb6a', '#1b5e20'], primary: '#1b5e20' },
  { id: 'salvia', name: ['Salvia', 'Sage'], colors: ['#659287', '#88bda4', '#b1d3b9', '#e6f2dd'], primary: '#315e50' },
  { id: 'malva', name: ['Malva', 'Mauve'], colors: ['#4c2365', '#7f5d99', '#9e7eb5', '#c4a4da'], primary: '#4c2365' },
];
type Auth = { user: User | null; setUser: (value: User | null) => void; language: Language; setLanguage: (value: Language) => void; signOut: () => Promise<void>; paletteId: string; setPaletteId: (value: string) => void; whiteBackground: boolean; setWhiteBackground: (value: boolean) => void };
const AuthContext = createContext<Auth | null>(null);
const useAuth = () => {
  const value = useContext(AuthContext);
  if (!value) throw new Error('AuthProvider missing');
  return value;
};

const copy = {
  es: { home: 'Inicio', spaces: 'Espacios', search: 'Buscar', agenda: 'Agenda', account: 'Cuenta', loading: 'Cargando…', retry: 'Reintentar', today: 'Tus tareas de hoy', noTasks: 'No hay tareas programadas para hoy.', spacesTitle: 'Tus espacios', openSpaces: 'Ver todos tus espacios', login: 'Iniciar sesión', register: 'Crear una cuenta', email: 'Correo electrónico', password: 'Contraseña', name: 'Nombre', welcome: 'Bienvenido/a', intro: 'Tareas coordinadas, con toda la información en su sitio.', homeIntro: 'Este es el resumen de tus tareas.', firstTime: '¿Primera vez?', signOut: 'Cerrar sesión', verify: 'Verificar correo', verifyIntro: 'Introduce el código que enviamos a tu correo para empezar a usar CargoCare.', code: 'Código de verificación', sendCode: 'Enviar código', confirmCode: 'Confirmar código', details: 'Datos de', instructions: 'Instrucciones', allergies: 'Alergias', preferences: 'Preferencias', files: 'Archivos', openAgenda: 'Agenda del receptor', back: 'Volver a espacios', emptySpaces: 'Todavía no tienes espacios.', emptySubjects: 'Este espacio todavía no tiene receptores.', todayCount: 'Tareas hoy', pendingCount: 'Pendientes', spacesCount: 'Espacios', pendingHelp: 'Esperan resultado', activeSpaceHelp: 'Con acceso activo', nextCare: 'Próximas tareas', next7Days: 'Próximos 7 días', noUpcoming: 'No hay más tareas programadas esta semana.', quickAccess: 'Accesos rápidos', agendaHelp: 'Revisa y filtra todas las tareas', searchHelp: 'Encuentra espacios, fichas o tareas', createSpace: 'Crear espacio', createSpaceHelp: 'Organiza nuevos espacios y tareas', createSpaceTitle: 'Crear espacio', tomorrow: 'Mañana', todayLabel: 'Hoy', verification_sent: 'Hemos enviado un código de verificación.', already_verified: 'El correo ya está verificado.', verified: 'Correo verificado.', invalid_verification: 'El código no es válido o ha caducado.', verification_rate_limited: 'Espera antes de solicitar otro código.', network_error: 'No se pudo conectar. Comprueba la conexión y vuelve a intentarlo.', invalid_credentials: 'Correo o contraseña incorrectos.', email_unverified: 'Verifica tu correo antes de continuar.', account_unverified: 'Activa la autenticación en dos pasos desde Cuenta para continuar.', invalid_totp_code: 'El código del autenticador no es válido o ha caducado.', totp_already_enabled: 'La autenticación en dos pasos ya está activa.', invalid_totp_challenge: 'La verificación ha caducado. Inicia sesión de nuevo.', totp_rate_limited: 'Se han introducido demasiados códigos. Espera antes de volver a intentarlo.', totp_unavailable: 'La autenticación en dos pasos no está disponible temporalmente.', validation_failed: 'Revisa los datos del formulario.', invalid_search_scope: 'Elige un ámbito de búsqueda válido.', invalid_search_query: 'Escribe al menos dos caracteres.', server_error: 'No se pudo completar la operación. Vuelve a intentarlo.', other: 'No se pudo completar la operación. Vuelve a intentarlo.' },
  en: { home: 'Home', spaces: 'Spaces', search: 'Search', agenda: 'Agenda', account: 'Account', loading: 'Loading…', retry: 'Retry', today: 'Your tasks today', noTasks: 'No tasks are scheduled for today.', spacesTitle: 'Your spaces', openSpaces: 'See all spaces', login: 'Sign in', register: 'Create an account', email: 'Email', password: 'Password', name: 'Name', welcome: 'Welcome', intro: 'Coordinated tasks, with all the information in one place.', homeIntro: 'Here is an overview of your tasks.', firstTime: 'First time here?', signOut: 'Sign out', verify: 'Verify email', verifyIntro: 'Enter the code we sent to your email to start using CargoCare.', code: 'Verification code', sendCode: 'Send code', confirmCode: 'Confirm code', details: 'Details for', instructions: 'Instructions', allergies: 'Allergies', preferences: 'Preferences', files: 'Files', openAgenda: 'Receiver agenda', back: 'Back to spaces', emptySpaces: 'You do not have any spaces yet.', emptySubjects: 'This space has no receivers yet.', todayCount: 'Tasks today', pendingCount: 'Pending', spacesCount: 'Spaces', pendingHelp: 'Awaiting an outcome', activeSpaceHelp: 'With active access', nextCare: 'Upcoming tasks', next7Days: 'Next 7 days', noUpcoming: 'No more tasks are scheduled this week.', quickAccess: 'Quick access', agendaHelp: 'Review and filter all tasks', searchHelp: 'Find spaces, recipients or tasks', createSpace: 'Create space', createSpaceHelp: 'Organize new spaces and tasks', createSpaceTitle: 'Create space', tomorrow: 'Tomorrow', todayLabel: 'Today', verification_sent: 'We sent you a verification code.', already_verified: 'Your email is already verified.', verified: 'Email verified.', invalid_verification: 'The code is invalid or has expired.', verification_rate_limited: 'Wait before requesting another code.', network_error: 'Could not connect. Check your connection and try again.', invalid_credentials: 'Email or password is incorrect.', email_unverified: 'Verify your email before continuing.', account_unverified: 'Enable two-factor authentication from Account to continue.', invalid_totp_code: 'The authenticator code is invalid or expired.', totp_already_enabled: 'Two-factor authentication is already active.', invalid_totp_challenge: 'This verification expired. Sign in again.', totp_rate_limited: 'Too many codes were entered. Wait before trying again.', totp_unavailable: 'Two-factor authentication is temporarily unavailable.', validation_failed: 'Check the form details.', invalid_search_scope: 'Choose a valid search area.', invalid_search_query: 'Enter at least two characters.', server_error: 'Could not complete the request. Try again.', other: 'Could not complete the request. Try again.' },
} as const;
const tError = (language: Language, error: unknown) => {
  const code = error instanceof ApiError ? error.code : 'other';
  return copy[language][code as keyof typeof copy.es] ?? copy[language].other;
};

export default function App() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(Boolean(getToken()));
  const [language, setLanguage] = useState<Language>(() => localStorage.getItem('cargocare.language') === 'en' ? 'en' : 'es');
  const [paletteId, setPaletteId] = useState(() => palettes.some(item => item.id === localStorage.getItem('cargocare.palette')) ? localStorage.getItem('cargocare.palette')! : 'bosque_suave');
  const [whiteBackground, setWhiteBackground] = useState(() => localStorage.getItem('cargocare.white-background') === 'true');
  const navigate = useNavigate();
  useEffect(() => {
    let alive = true;
    if (getToken()) api.me().then(({ user: current }) => { if (alive) setUser(current); }).catch(() => { if (alive) setToken(null); }).finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, []);
  useEffect(() => {
    const expired = () => { setUser(null); navigate('/login', { replace: true }); };
    window.addEventListener('cargocare:unauthorized', expired);
    return () => window.removeEventListener('cargocare:unauthorized', expired);
  }, [navigate]);
  const changeLanguage = (value: Language) => { localStorage.setItem('cargocare.language', value); setLanguage(value); };
  const changePalette = (value: string) => { if (!palettes.some(item => item.id === value)) return; localStorage.setItem('cargocare.palette', value); setPaletteId(value); };
  const changeWhiteBackground = (value: boolean) => { localStorage.setItem('cargocare.white-background', String(value)); setWhiteBackground(value); };
  useEffect(() => {
    const palette = palettes.find(item => item.id === paletteId) ?? palettes[4];
    const hexRgb = (hex: string) => hex.match(/[\da-f]{2}/gi)!.map(value => parseInt(value, 16));
    const mix = (a: string, b: string, amount: number) => `#${hexRgb(a).map((value, index) => Math.round(value * (1 - amount) + hexRgb(b)[index] * amount).toString(16).padStart(2, '0')).join('')}`;
    const lightest = palette.colors.reduce((light, color) => hexRgb(color).reduce((sum, channel) => sum + channel, 0) > hexRgb(light).reduce((sum, channel) => sum + channel, 0) ? color : light);
    const root = document.documentElement;
    const paletteCanvas = mix('#f7f5f0', lightest, .42);
    root.style.setProperty('--canvas', whiteBackground ? '#ffffff' : paletteCanvas);
    root.style.setProperty('--surface', whiteBackground ? paletteCanvas : '#ffffff');
    root.style.setProperty('--primary', palette.primary);
    root.style.setProperty('--pressed', mix(palette.primary, '#000000', .16));
    root.style.setProperty('--line', mix('#dde3db', palette.primary, .12));
    root.style.setProperty('--control', mix('#7b8c83', palette.primary, .24));
    root.style.setProperty('--mint', mix('#ffffff', palette.colors[2], .36));
    root.style.setProperty('--brand-accent', palette.colors[1]);
  }, [paletteId, whiteBackground]);
  const signOut = async () => { try { await api.logout(); } finally { setToken(null); setUser(null); navigate('/login', { replace: true }); } };
  const auth = useMemo(() => ({ user, setUser, language, setLanguage: changeLanguage, signOut, paletteId, setPaletteId: changePalette, whiteBackground, setWhiteBackground: changeWhiteBackground }), [user, language, paletteId, whiteBackground]);
  if (checking) return <div className="center-state"><Spinner /></div>;
  return <AuthContext.Provider value={auth}>
    <Routes>
      <Route path="/login" element={user ? <Navigate to={user.email_verified_at ? '/' : '/verificar-correo'} replace /> : <AuthPage mode="login" onSuccess={setUser} />} />
      <Route path="/register" element={user ? <Navigate to={user.email_verified_at ? '/' : '/verificar-correo'} replace /> : <AuthPage mode="register" onSuccess={setUser} />} />
      <Route path="/recuperar" element={user ? <Navigate to="/" replace /> : <PasswordRecoveryPage />} />
      <Route path="/verificar-correo" element={user ? <VerifyEmailPage /> : <Navigate to="/login" replace />} />
      <Route element={<PrivateShell />}>
        <Route index element={<HomePage />} />
        <Route path="aceptar-invitacion" element={<AcceptInvitationPage />} />
        <Route path="espacios" element={<SpacesPage />} />
        <Route path="espacios/:workspaceId" element={<WorkspacePage />} />
        <Route path="espacios/:workspaceId/equipo" element={<WorkspaceTeamRedirect />} />
        <Route path="espacios/:workspaceId/receptores/:subjectId" element={<SubjectPage />} />
        <Route path="espacios/:workspaceId/receptores/:subjectId/tareas/:taskId" element={<TaskDetailRoute />} />
        <Route path="espacios/:workspaceId/tareas/:taskId" element={<ScopedTaskDetailRoute />} />
        <Route path="tareas/:taskId" element={<ScopedTaskDetailRoute />} />
        <Route path="espacios/:workspaceId/receptores/:subjectId/:section" element={<SubjectSectionPage />} />
        <Route path="agenda" element={<AgendaPage />} />
        <Route path="buscar" element={<Navigate to="/" replace state={{ openSearch: true }} />} />
        <Route path="cuenta" element={<AccountPage />} />
        <Route path="mensajes" element={<HomePage />} />
        <Route path="*" element={<NotFound />} />
      </Route>
    </Routes>
  </AuthContext.Provider>;
}

function PrivateShell(){const {user}=useAuth();const location=useLocation();return user?<CommunicationsProvider key={user.id}><AppShell/></CommunicationsProvider>:<Navigate to="/login" state={{from:location}} replace/>;}

function TaskDetailRoute(){const {workspaceId='',subjectId='',taskId=''}=useParams();const {language}=useAuth();return <TaskDetailPage workspaceId={workspaceId} subjectId={subjectId} taskId={taskId} language={language}/>;}
function ScopedTaskDetailRoute(){const {workspaceId,taskId=''}=useParams();const {language,user}=useAuth();return <ScopedTaskDetailPage taskId={taskId} workspaceId={workspaceId} language={language} creatorUserId={user?.id} creatorName={user?.display_name}/>;}
function WorkspaceTeamRedirect(){const {workspaceId=''}=useParams();return <Navigate to={`/espacios/${workspaceId}`} replace/>;}

function AppShell() {
  const { language, setLanguage, user } = useAuth(); const s = copy[language]; const location = useLocation(); const navigate = useNavigate();
  const [searchOpen, setSearchOpen] = useState(Boolean((location.state as { openSearch?: boolean } | null)?.openSearch));
  const [communicationsOpen, setCommunicationsOpen] = useState(false);
  const [hasUnreadCommunications, setHasUnreadCommunications] = useState(false);
  const closeSearch = useCallback(() => setSearchOpen(false), []);
  const closeCommunications = useCallback(() => setCommunicationsOpen(false), []);
  useEffect(() => {
    if ((location.state as { openSearch?: boolean } | null)?.openSearch) {
      setSearchOpen(true);
      navigate(location.pathname, { replace: true, state: null });
    }
  }, [location.key, location.pathname, location.state, navigate]);
  return <div className={`app-shell ${location.pathname === '/mensajes' ? 'communications-route' : ''}`}>
    <header className="topbar"><Link className="brand" to="/" aria-label="CargoCare"><CargoCareBrand /></Link><nav aria-label="Main navigation"><NavLink to="/" end title={s.home} aria-label={s.home}><Icon name="home" /></NavLink><NavLink to="/espacios" title={s.spaces} aria-label={s.spaces}><Icon name="spaces" /></NavLink><button type="button" className="search-nav-button" onClick={() => setSearchOpen(true)} aria-label={s.search} title={s.search}><Icon name="search" /></button><NavLink to="/agenda" title={s.agenda} aria-label={s.agenda}><Icon name="agenda" /></NavLink></nav><Link className="communications-launcher communications-route-launcher" to="/mensajes" title={language==='es'?'Comunicaciones':'Communications'} aria-label={`${language==='es'?'Comunicaciones':'Communications'}${hasUnreadCommunications ? language==='es' ? ', tienes avisos sin leer' : ', you have unread activity' : ''}` }><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 4h16v12H9l-5 4V4Z"/></svg>{hasUnreadCommunications && <span className="communications-alert" aria-hidden="true">!</span>}</Link><button type="button" className="communications-launcher communications-drawer-launcher" onClick={() => setCommunicationsOpen(true)} aria-haspopup="dialog" aria-expanded={communicationsOpen} title={language==='es'?'Comunicaciones':'Communications'} aria-label={`${language==='es'?'Comunicaciones':'Communications'}${hasUnreadCommunications ? language==='es' ? ', tienes avisos sin leer' : ', you have unread activity' : ''}` }><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 4h16v12H9l-5 4V4Z"/></svg>{hasUnreadCommunications && <span className="communications-alert" aria-hidden="true">!</span>}</button><button type="button" className="language-toggle" onClick={() => setLanguage(language === 'es' ? 'en' : 'es')} aria-label={language === 'es' ? 'Cambiar idioma a inglés' : 'Change language to Spanish'} title={language === 'es' ? 'English' : 'Español'}>{language === 'es' ? 'EN' : 'ES'}</button><Link className="avatar" to="/cuenta" aria-label={s.account} title={s.account}><ProfileAvatar className="avatar" name={user?.display_name ?? 'CargoCare'} photoUrl={user?.profile_photo_url} /></Link></header>
    <div className="authenticated-body"><main className="page"><Outlet /></main>{user && <MessagingPanel language={language} user={user} drawerOpen={communicationsOpen} onDrawerClose={closeCommunications} onUnreadActivity={setHasUnreadCommunications}/>}</div>
    <nav className="mobile-dock" aria-label="Main navigation"><NavLink to="/" end title={s.home} aria-label={s.home}><Icon name="home" /></NavLink><NavLink to="/espacios" title={s.spaces} aria-label={s.spaces}><Icon name="spaces" /></NavLink><button type="button" title={s.search} aria-label={s.search} onClick={() => setSearchOpen(true)}><Icon name="search" /></button><NavLink to="/agenda" title={s.agenda} aria-label={s.agenda}><Icon name="agenda" /></NavLink><NavLink className="communications-mobile-link" to="/mensajes" title={language==='es'?'Comunicaciones':'Communications'} aria-label={`${language==='es'?'Comunicaciones':'Communications'}${hasUnreadCommunications ? language==='es' ? ', tienes avisos sin leer' : ', you have unread activity' : ''}` }><svg aria-hidden="true" viewBox="0 0 24 24"><path d="M4 4h16v12H9l-5 4V4Z"/></svg>{hasUnreadCommunications && <span className="communications-alert" aria-hidden="true">!</span>}</NavLink><NavLink to="/cuenta" title={s.account} aria-label={s.account}><Icon name="account" /></NavLink></nav>
    {searchOpen && <SearchModal onClose={closeSearch} />}
  </div>;
}

function AuthPage({ mode, onSuccess }: { mode: 'login' | 'register'; onSuccess: (user: User) => void }) {
  const { language, setLanguage } = useAuth(); const s = copy[language]; const [error, setError] = useState(''); const [busy, setBusy] = useState(false); const [totpChallenge, setTotpChallenge] = useState(''); const [recoveryMode, setRecoveryMode] = useState(false); const [showPassword, setShowPassword] = useState(false); const navigate = useNavigate(); const location=useLocation();
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError(''); const form = new FormData(event.currentTarget);
    if (mode === 'register' && form.get('password') !== form.get('password_confirmation')) {
      setError(language === 'es' ? 'Las contraseñas no coinciden.' : 'Passwords do not match.');
      setBusy(false);
      return;
    }
    try { const response = totpChallenge
      ? await api.completeTotpLogin(totpChallenge, String(form.get('totp_code') ?? ''), recoveryMode)
      : mode === 'login' ? await api.login(String(form.get('email')), String(form.get('password'))) : await api.register(String(form.get('name')), String(form.get('email')), String(form.get('password')), language);
      if ('status' in response && response.status === 'totp_required') { setTotpChallenge(response.challenge_token); return; }
      setToken(response.access_token);
      if (!response.user.email_verified_at) {
        let verificationSent = false;
        let verificationError = '';
        try { await api.requestVerification(); verificationSent = true; }
        catch (verificationFailure) { verificationError = tError(language, verificationFailure); }
        onSuccess(response.user);
        navigate('/verificar-correo', { replace: true, state: { verificationSent, verificationError } });
      }
      else { onSuccess(response.user);
        const from=(location.state as {from?:Location})?.from; navigate(from ? `${from.pathname}${from.search}${from.hash}` : '/', { replace: true }); }
    }
    catch (err) { setError(tError(language, err)); } finally { setBusy(false); }
  };
  return <div className="auth-wrap"><header className="auth-head"><Link className="brand" to="/" aria-label="CargoCare"><CargoCareBrand /></Link><select aria-label="Language" value={language} onChange={e => setLanguage(e.target.value as Language)}><option value="es">Español</option><option value="en">English</option></select></header>
    <form className="auth-card" onSubmit={submit}><h1>{totpChallenge ? (language === 'es' ? 'Verificación en dos pasos' : 'Two-step verification') : mode === 'login' ? s.welcome : s.register}</h1><p>{totpChallenge ? (language === 'es' ? 'Introduce el código de tu aplicación autenticadora.' : 'Enter the code from your authenticator app.') : s.intro}</p>
      {!totpChallenge && mode === 'register' && <label>{s.name}<input name="name" required maxLength={200} autoComplete="name" /></label>}
      {!totpChallenge && <label>{s.email}<input name="email" type="email" required maxLength={320} autoComplete="email" /></label>}
      {!totpChallenge && <div className="password-control"><label htmlFor="auth-password">{s.password}</label><div className="password-field"><input id="auth-password" name="password" type={showPassword ? 'text' : 'password'} required minLength={12} maxLength={128} autoComplete={mode === 'login' ? 'current-password' : 'new-password'} /><button type="button" className="text-link" aria-pressed={showPassword} onClick={() => setShowPassword(value => !value)}>{showPassword ? (language === 'es' ? 'Ocultar' : 'Hide') : (language === 'es' ? 'Mostrar' : 'Show')}</button></div></div>}
      {!totpChallenge && mode === 'register' && <div className="password-control"><label htmlFor="auth-password-confirmation">{language === 'es' ? 'Repetir contraseña' : 'Confirm password'}</label><div className="password-field"><input id="auth-password-confirmation" name="password_confirmation" type={showPassword ? 'text' : 'password'} required minLength={12} maxLength={128} autoComplete="new-password" /></div></div>}
      {totpChallenge && <><label>{recoveryMode ? (language === 'es' ? 'Código de recuperación' : 'Recovery code') : (language === 'es' ? 'Código de seis dígitos' : 'Six-digit code')}<input name="totp_code" autoComplete="one-time-code" inputMode={recoveryMode ? 'text' : 'numeric'} minLength={recoveryMode ? 8 : 6} maxLength={recoveryMode ? 32 : 6} required autoFocus /></label><button className="text-link" type="button" onClick={() => setRecoveryMode(value => !value)}>{recoveryMode ? (language === 'es' ? 'Usar código del autenticador' : 'Use authenticator code') : (language === 'es' ? 'Usar código de recuperación' : 'Use a recovery code')}</button></>}
      {error && <p className="error" role="alert">{error}</p>}
      <button className="primary" disabled={busy}>{busy ? s.loading : totpChallenge ? (language === 'es' ? 'Verificar e iniciar sesión' : 'Verify and sign in') : mode === 'login' ? s.login : s.register}</button>
      {!totpChallenge && mode === 'login' && <Link className="text-link" to="/recuperar">{language === 'es' ? 'He olvidado mi contraseña' : 'Forgot password'}</Link>}
      {!totpChallenge && <p className="auth-switch">{mode === 'login' ? s.firstTime : s.login} <Link to={mode === 'login' ? '/register' : '/login'}>{mode === 'login' ? s.register : s.login}</Link></p>}
      {totpChallenge && <button type="button" className="text-link" onClick={() => { setTotpChallenge(''); setRecoveryMode(false); setError(''); }}>{language === 'es' ? 'Volver' : 'Back'}</button>}
    </form>
  </div>;
}

function PasswordRecoveryPage() {
  const { language } = useAuth(); const es = language === 'es'; const navigate = useNavigate();
  const [email, setEmail] = useState(''); const [requested, setRequested] = useState(false);
  const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const requestCode = async (event: React.FormEvent) => {
    event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const result = await api.requestPasswordReset(email); setRequested(true); setNotice(result.message || (es ? 'Si la cuenta existe, enviaremos un código de recuperación.' : 'If the account exists, a recovery code will be sent.')); }
    catch (cause) { setError(tError(language, cause)); } finally { setBusy(false); }
  };
  const reset = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('');
    const form = new FormData(event.currentTarget);
    try { await api.confirmPasswordReset(String(form.get('token')), String(form.get('password')), String(form.get('confirmation'))); setNotice(es ? 'Contraseña actualizada. Inicia sesión con la nueva contraseña.' : 'Password updated. Sign in with your new password.'); setTimeout(() => navigate('/login', { replace: true }), 900); }
    catch (cause) { setError(tError(language, cause)); } finally { setBusy(false); }
  };
  return <div className="auth-wrap"><header className="auth-head"><Link className="brand" to="/login" aria-label="CargoCare"><CargoCareBrand /></Link></header><section className="auth-card"><h1>{es ? 'Recuperar contraseña' : 'Reset password'}</h1><p>{es ? 'Solicita un código y úsalo para crear una contraseña nueva.' : 'Request a code and use it to create a new password.'}</p>
    <form className="stack" onSubmit={requestCode}><label>{es ? 'Correo electrónico' : 'Email'}<input type="email" autoComplete="email" value={email} onChange={event => setEmail(event.target.value)} maxLength={320} required /></label><button className="secondary" disabled={busy}>{es ? 'Enviar código' : 'Send code'}</button></form>
    {notice && <p role="status">{notice}</p>}
    {requested && <form className="stack" onSubmit={reset}><label>{es ? 'Código de recuperación' : 'Recovery code'}<input name="token" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={256} required /></label><label>{es ? 'Nueva contraseña' : 'New password'}<input name="password" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label><label>{es ? 'Repetir contraseña' : 'Confirm password'}<input name="confirmation" type="password" autoComplete="new-password" minLength={12} maxLength={128} required /></label><button className="primary" disabled={busy}>{busy ? (es ? 'Actualizando…' : 'Updating…') : (es ? 'Cambiar contraseña' : 'Change password')}</button></form>}
    {error && <p className="error" role="alert">{error}</p>}<Link className="text-link" to="/login">{es ? 'Volver a iniciar sesión' : 'Back to sign in'}</Link>
  </section></div>;
}

function AcceptInvitationPage() {
  const { language, user } = useAuth(); const es = language === 'es'; const navigate = useNavigate();
  const [token, setTokenValue] = useState(''); const [busy, setBusy] = useState(false); const [error, setError] = useState(''); const [notice, setNotice] = useState('');
  const submit = async (event: React.FormEvent) => { event.preventDefault(); setBusy(true); setError(''); setNotice('');
    try { const result = await api.acceptInvitation(token); setNotice(es ? 'Invitación aceptada.' : 'Invitation accepted.'); setTimeout(() => navigate(`/espacios/${result.workspace_id}`, { replace: true }), 500); }
    catch (cause) { const code = cause instanceof ApiError ? cause.code : ''; setError(code === 'invitation_recipient_mismatch' ? (es ? 'Esta invitación se envió a otro correo. Inicia sesión con ese correo verificado.' : 'This invitation was sent to another email. Sign in with that verified email.') : code === 'invitation_expired' ? (es ? 'La invitación ha caducado. Pide que te envíen otra.' : 'This invitation has expired. Ask for a new one.') : code === 'invitation_revoked' ? (es ? 'La invitación fue retirada.' : 'This invitation was revoked.') : tError(language, cause)); }
    finally { setBusy(false); }
  };
  return <div className="auth-wrap"><header className="auth-head"><Link className="brand" to="/" aria-label="CargoCare"><CargoCareBrand /></Link></header><form className="auth-card" onSubmit={submit}><h1>{es ? 'Aceptar invitación' : 'Accept invitation'}</h1><p>{es ? `Has iniciado sesión como ${user?.email}. Pega el código completo recibido por correo.` : `You are signed in as ${user?.email}. Paste the full code received by email.`}</p><label>{es ? 'Código de invitación' : 'Invitation code'}<input value={token} onChange={event => setTokenValue(event.target.value)} autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} maxLength={256} required /></label>{error && <p className="error" role="alert">{error}</p>}{notice && <p className="receiver-notice" role="status">{notice}</p>}<button className="primary" disabled={busy || !token.trim()}>{busy ? (es ? 'Aceptando…' : 'Accepting…') : (es ? 'Aceptar invitación' : 'Accept invitation')}</button><p className="muted">{es ? 'Se requiere el mismo correo verificado al que se envió la invitación.' : 'The invitation must match your verified email address.'}</p></form></div>;
}

function VerifyEmailPage(){const {language,user,setUser}=useAuth();const s=copy[language];const navigate=useNavigate();const location=useLocation();const routeState=location.state as {from?:Location;verificationSent?:boolean;verificationError?:string}|null;const [code,setCode]=useState('');const [message,setMessage]=useState(routeState?.verificationSent?s.verification_sent:'');const [error,setError]=useState(routeState?.verificationError??'');const [busy,setBusy]=useState(false);const from=routeState?.from;const done=()=>navigate(from?`${from.pathname}${from.search}${from.hash}`:'/',{replace:true});const requestCode=async()=>{setBusy(true);setError('');try{const result=await api.requestVerification();setMessage(s[result.status]);if(result.status==='already_verified'){const profile=await api.me();setUser(profile.user);done();}}catch(err){setError(tError(language,err));}finally{setBusy(false);}};const confirm=async(event:React.FormEvent)=>{event.preventDefault();setBusy(true);setError('');try{await api.confirmVerification(code);const profile=await api.me();setUser(profile.user);setMessage(s.verified);done();}catch(err){setError(tError(language,err));}finally{setBusy(false);}};return <div className="auth-wrap"><header className="auth-head"><Link className="brand" to="/" aria-label="CargoCare"><CargoCareBrand /></Link></header><section className="auth-card"><h1>{s.verify}</h1><p>{s.verifyIntro} {user?.email}</p><button className="secondary" disabled={busy} onClick={()=>void requestCode()}>{s.sendCode}</button>{message&&<p role="status">{message}</p>}<form onSubmit={confirm} className="stack"><label>{s.code}<input value={code} onChange={e=>setCode(e.target.value)} inputMode="text" autoComplete="one-time-code" autoCapitalize="none" spellCheck={false} minLength={6} maxLength={128} required /></label>{error&&<p className="error" role="alert">{error}</p>}<button className="primary" disabled={busy}>{busy?s.loading:s.confirmCode}</button></form></section></div>;}

function HomePage() {
  const { language, user } = useAuth(); const s = copy[language]; const navigate = useNavigate();
  const [data, setData] = useState<{ tasks: Task[]; workspaces: Workspace[] } | null>(null);
  const [upcoming, setUpcoming] = useState<Task[] | null>(null); const [upcomingError, setUpcomingError] = useState('');
  const [error, setError] = useState(''); const [createOpen, setCreateOpen] = useState(false); const requestId = useRef(0);
  const load = useCallback(async () => {
    const currentRequest = ++requestId.current; setError(''); setUpcomingError(''); setUpcoming(null);
    try {
      const [today, spaces] = await Promise.all([api.dashboardToday(), api.workspaces()]);
      if (currentRequest !== requestId.current) return;
      const workspaceById = new Map(spaces.workspaces.map(space => [space.id, space]));
      const tasks = today.tasks.map(task => {
        const space = task.workspace_id ? workspaceById.get(task.workspace_id) : undefined;
        return { ...task, workspace_name: task.workspace_name ?? space?.name, workspace_timezone: task.workspace_timezone ?? space?.timezone };
      });
      setData({ tasks, workspaces: spaces.workspaces });
      try { setUpcoming(await loadUpcomingTasks(spaces.workspaces, tasks)); }
      catch (err) { if (currentRequest === requestId.current) setUpcomingError(tError(language, err)); }
    } catch (err) { if (currentRequest === requestId.current) setError(tError(language, err)); }
  }, [language]);
  useEffect(() => { void load(); return () => { requestId.current++; }; }, [load]);
  const pendingCount = data?.tasks.filter(task => task.status === 'pending').length ?? 0;
  const dateLabel = (task: Task) => new Intl.DateTimeFormat(language === 'es' ? 'es-ES' : 'en-GB', { weekday: 'short', hour: '2-digit', minute: '2-digit', ...(task.workspace_timezone ? { timeZone: task.workspace_timezone } : {}) }).format(new Date(task.scheduled_start));
  const tomorrowLabel = (task: Task) => {
    const zone = task.workspace_timezone || Intl.DateTimeFormat().resolvedOptions().timeZone;
    const dayKey = (date: Date) => new Intl.DateTimeFormat('en-CA', { timeZone: zone, year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
    const today = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric', day: 'numeric' }).formatToParts(new Date());
    const year = Number(today.find(part => part.type === 'year')?.value); const month = Number(today.find(part => part.type === 'month')?.value); const day = Number(today.find(part => part.type === 'day')?.value);
    const tomorrow = new Date(Date.UTC(year, month - 1, day + 1));
    return dayKey(new Date(task.scheduled_start)) === dayKey(tomorrow) ? s.tomorrow : dateLabel(task);
  };
  return <>
    {error && <ErrorPanel message={error} retry={() => void load()} label={s.retry} />}
    <div className="page-heading home-heading"><div><h1>{user?.display_name ? `${s.welcome}, ${user.display_name}` : s.welcome}</h1><p>{s.homeIntro}</p></div><div className="home-heading-actions"><Link className="secondary" to="/aceptar-invitacion">{language === 'es' ? 'Aceptar invitación' : 'Accept invitation'}</Link><button type="button" className="primary" onClick={() => setCreateOpen(true)} aria-label={s.createSpace}><span aria-hidden="true">＋</span><span className="home-create-label">{s.createSpace}</span></button></div></div>
    {!data ? <Spinner /> : <>
      <section className="home-metrics" aria-label={language === 'es' ? 'Resumen de tareas' : 'Task summary'}>
        <article className="home-metric"><span>{s.todayCount}</span><strong>{data.tasks.length}</strong><small>{language === 'es' ? 'En todos tus espacios' : 'Across all your spaces'}</small></article>
        <article className="home-metric"><span>{s.pendingCount}</span><strong>{pendingCount}</strong><small>{s.pendingHelp}</small></article>
        <article className="home-metric"><span>{s.spacesCount}</span><strong>{data.workspaces.length}</strong><small>{s.activeSpaceHelp}</small></article>
      </section>
      <div className="home-dashboard-grid">
        <div className="home-main-column">
          <section className="panel home-today-panel"><div className="panel-head"><h2>{s.today}</h2><Link className="text-link" to="/agenda">{s.agenda} →</Link></div>
            {data.tasks.length ? <div className="task-list">{data.tasks.slice(0, 3).map(task => <TaskRow key={`${task.workspace_id}:${task.id}`} task={task} language={language} />)}</div> : <p className="muted">{s.noTasks}</p>}
          </section>
          <section className="panel home-upcoming-panel"><div className="panel-head"><h2>{s.nextCare}</h2><span className="muted">{s.next7Days}</span></div>
            {upcomingError ? <div className="home-upcoming-error"><p className="muted">{upcomingError}</p><button type="button" className="secondary" onClick={() => void load()}>{s.retry}</button></div> : !upcoming ? <Spinner /> : upcoming.length ? <div className="home-upcoming-list">{upcoming.map(task => <Link className="home-upcoming-row" key={`${task.workspace_id}:${task.id}`} to={`/espacios/${task.workspace_id}/receptores/${task.subject_id}/tareas/${task.id}`} state={{ from: '/' }}><time>{tomorrowLabel(task)}</time><strong>{task.title}</strong><span>{task.workspace_name} · {task.subject_name}</span></Link>)}</div> : <p className="muted">{s.noUpcoming}</p>}
          </section>
        </div>
        <aside className="home-side-column">
          <section className="panel home-spaces-panel"><div className="panel-head"><h2>{s.spacesTitle}</h2><Link className="text-link" to="/espacios">{s.openSpaces} →</Link></div>
            {data.workspaces.length ? <div className="stack">{data.workspaces.slice(0, 3).map(space => <WorkspaceCard key={space.id} workspace={space} language={language} />)}</div> : <p className="muted">{s.emptySpaces}</p>}
          </section>
          <section className="panel home-shortcuts-panel"><h2>{s.quickAccess}</h2><Link to="/agenda"><span aria-hidden="true">›</span><strong>{s.agenda}</strong><small>{s.agendaHelp}</small></Link><Link to="/buscar"><span aria-hidden="true">›</span><strong>{s.search}</strong><small>{s.searchHelp}</small></Link><button type="button" onClick={() => setCreateOpen(true)}><span aria-hidden="true">›</span><strong>{s.createSpace}</strong><small>{s.createSpaceHelp}</small></button></section>
        </aside>
      </div>
    </>}
    {createOpen && <WorkspaceCreateModal language={language} onClose={() => setCreateOpen(false)} onCreated={workspace => { setData(current => ({ tasks: current?.tasks ?? [], workspaces: [...(current?.workspaces ?? []), workspace] })); setCreateOpen(false); navigate(`/espacios/${workspace.id}`); }} />}
  </>;
}

function SpacesPage() {
  const { language } = useAuth(); const s = copy[language]; const navigate = useNavigate(); const [items, setItems] = useState<Workspace[] | null>(null); const [cursor, setCursor] = useState<string | null>(null); const [moreBusy,setMoreBusy]=useState(false); const [error, setError] = useState(''); const [createOpen, setCreateOpen] = useState(false);
  const load = async (after?: string) => { setError(''); if(after)setMoreBusy(true); try { const data=await api.workspaces(after); setItems(current=>after?[...(current??[]),...data.workspaces]:data.workspaces);setCursor(data.next_cursor); }catch(err){setError(tError(language,err));}finally{setMoreBusy(false);} }; useEffect(()=>{void load();}, [language]);
  return <><div className="page-heading"><h1>{s.spacesTitle}</h1><button type="button" className="primary" onClick={() => setCreateOpen(true)}>{language === 'es' ? '+ Crear espacio' : '+ Create space'}</button></div><IncomingInvitationsPanel language={language} /><ErrorPanel message={error} retry={() => void load()} label={s.retry} />{!items ? <Spinner /> : items.length ? <><div className="card-grid">{items.map(workspace => <WorkspaceCard key={workspace.id} workspace={workspace} language={language} />)}</div>{cursor&&<button className="secondary load-more" disabled={moreBusy} onClick={()=>void load(cursor)}>{moreBusy?(language==='es'?'Cargando…':'Loading…'):(language==='es'?'Cargar más':'Load more')}</button>}</> : <section className="panel"><p>{s.emptySpaces}</p><Link to="/aceptar-invitacion" className="text-link">{language==='es'?'Aceptar invitación':'Accept invitation'} →</Link></section>}{createOpen && <WorkspaceCreateModal language={language} onClose={() => setCreateOpen(false)} onCreated={workspace => { setItems(current => [...(current ?? []), workspace]); setCreateOpen(false); navigate(`/espacios/${workspace.id}`); }} />}</>;
}

function WorkspacePage() {
  const { workspaceId = '' } = useParams(); const { language, user } = useAuth(); const s = copy[language]; const navigate = useNavigate(); const [workspace, setWorkspace] = useState<Workspace | null>(null); const [subjects, setSubjects] = useState<Subject[] | null>(null); const [cursor,setCursor]=useState<string|null>(null);const [moreBusy,setMoreBusy]=useState(false); const [error, setError] = useState(''); const [createOpen, setCreateOpen] = useState(false); const [editOpen, setEditOpen] = useState(false); const [tab, setTab] = useState<'overview'|'agenda'>('overview'); const [createTaskFor, setCreateTaskFor] = useState<Date|null>(null); const [agendaRefresh, setAgendaRefresh] = useState(0);
  const load = async (after?:string) => { setError(''); if(after)setMoreBusy(true); try { const [spaces,result]=await Promise.all([api.workspaces(),api.subjects(workspaceId,after)]); setWorkspace(spaces.workspaces.find(x=>x.id===workspaceId)??null);setSubjects(items=>after?[...(items??[]),...result.subjects]:result.subjects);setCursor(result.next_cursor);}catch(err){setError(tError(language,err));}finally{setMoreBusy(false);} }; useEffect(()=>{void load();}, [workspaceId, language]);
  const loadTasks = useCallback((month:Date, _id:string|null) => workspace ? loadAgendaMonth(month,[workspace],workspace.id,undefined,undefined,true) : Promise.resolve([]),[workspace]);
  const es=language==='es';
  return <><Breadcrumbs items={[[s.spaces, '/espacios'], ...(workspace ? [[workspace.name, `/espacios/${workspaceId}`] as [string,string]] : [])]} /><div className="page-heading workspace-page-heading"><div><h1>{workspace?.name ?? s.spaces}</h1>{workspace && <p>{workspace.kind === 'personal' ? (es ? 'Personal' : 'Personal') : (es ? 'Negocio' : 'Business')}</p>}</div>{workspace?.role === 'admin' && workspace.archived_at == null && <button type="button" className="secondary" onClick={() => setEditOpen(true)}>{es ? 'Editar espacio' : 'Edit space'}</button>}</div>{error && <ErrorPanel message={error} retry={() => void load()} label={s.retry} />}{!workspace || !subjects ? <Spinner /> : <>
    <nav className="receiver-tabs workspace-tabs" aria-label={es?'Secciones del espacio':'Workspace sections'}><button type="button" aria-pressed={tab==='overview'} className={tab==='overview'?'selected':''} onClick={()=>setTab('overview')}>{es?'Resumen':'Overview'}</button><button type="button" aria-pressed={tab==='agenda'} className={tab==='agenda'?'selected':''} onClick={()=>setTab('agenda')}>{s.agenda}</button></nav>
    {tab==='overview' ? <div className="workspace-overview-grid"><WorkspaceTeamPanel workspace={workspace} language={language} user={user} /><section className="panel workspace-overview-panel"><div className="panel-head"><h2>{es?'Receptores':'Recipients'}</h2>{workspace.role==='admin'&&<button type="button" className="primary workspace-panel-action" onClick={()=>setCreateOpen(true)}>{es?'+ Crear receptor':'+ Create recipient'}</button>}</div>{subjects.length ? <><div className="workspace-overview-list">{subjects.map(subject=><SubjectCard key={subject.id} workspace={workspace} subject={subject} language={language} />)}</div>{cursor&&<button className="secondary load-more" disabled={moreBusy} onClick={()=>void load(cursor)}>{moreBusy?(es?'Cargando…':'Loading…'):(es?'Cargar más':'Load more')}</button>}</> : <div className="workspace-empty"><p>{s.emptySubjects}</p></div>}</section></div> : <AgendaCalendar language={language} workspaces={[workspace]} fixedWorkspaceId={workspace.id} loadTasks={loadTasks} refreshKey={agendaRefresh} onCreateTask={workspace.role==='admin'&&workspace.archived_at==null?date=>setCreateTaskFor(date):undefined} />}
  </>}{createOpen && workspace?.role === 'admin' && <SubjectCreateModal workspace={workspace} language={language} onClose={() => setCreateOpen(false)} onCreated={subject => { setSubjects(current => [...(current ?? []), subject]); setCreateOpen(false); navigate(`/espacios/${workspaceId}/receptores/${subject.id}`); }} />}{createTaskFor&&workspace&&<ScopedTaskCreateModal language={language} initialDate={createTaskFor} timezone={workspace.timezone} workspace={workspace} onClose={()=>setCreateTaskFor(null)} onCreated={()=>{setCreateTaskFor(null);setAgendaRefresh(value=>value+1);}} />}{editOpen && workspace && <WorkspaceEditModal workspace={workspace} language={language} onClose={() => setEditOpen(false)} onUpdated={updated => { setWorkspace(updated); setEditOpen(false); }} />}</>;
}

function SubjectPage() {
  const { workspaceId = '', subjectId = '' } = useParams(); const { language, user } = useAuth(); const s = copy[language]; const [subject, setSubject] = useState<Subject | null>(null); const [workspace, setWorkspace] = useState<Workspace | null>(null); const [error, setError] = useState('');
  const [receiverTab, setReceiverTab] = useState<'agenda' | 'files'>('agenda'); const [filesTabVisited, setFilesTabVisited] = useState(false);
  const [creatingTaskFor, setCreatingTaskFor] = useState<Date | null>(null); const [agendaRefresh, setAgendaRefresh] = useState(0);
  const load = async () => { setError(''); try { const [result, spaces] = await Promise.all([api.subject(workspaceId, subjectId), api.workspaces()]); setSubject(result.subject); setWorkspace(spaces.workspaces.find(item => item.id === workspaceId) ?? null); } catch (err) { setError(tError(language, err)); } }; useEffect(() => { void load(); }, [workspaceId, subjectId, language]);
  useEffect(() => { setReceiverTab('agenda'); setFilesTabVisited(false); }, [workspaceId, subjectId]);
  const loadTasks = useCallback((month: Date, _workspaceId: string | null, targetSubjectId?: string) => loadAgendaMonth(month, workspace ? [workspace] : [], workspaceId, targetSubjectId), [workspace, workspaceId]);
  const chooseTab = (tab: 'agenda' | 'files') => { setReceiverTab(tab); if (tab === 'files') setFilesTabVisited(true); };
  const handleTabKeyDown = (event: React.KeyboardEvent<HTMLDivElement>) => {
    if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight') return;
    event.preventDefault();
    const next = receiverTab === 'agenda' ? 'files' : 'agenda';
    chooseTab(next);
    document.getElementById(`receiver-tab-${next}`)?.focus();
  };
  const details = subject?.details ?? {};
  return <><Breadcrumbs items={[[s.spaces, '/espacios'], [s.back, `/espacios/${workspaceId}`]]} />{error && <ErrorPanel message={error} retry={load} label={s.retry} />}{!subject || !workspace ? <Spinner /> : <div className="receiver-layout">
    <section className="panel receiver-summary"><div className="receiver-title"><ProfileAvatar name={subject.display_name} photoUrl={subject.profile_photo_url} /><div><h1>{subject.display_name}</h1><p>{kindLabel(language, subject.kind)}</p></div></div><hr /><h2>{s.details} {subject.display_name}</h2><dl className="details">{Object.entries(details).filter(([key, value]) => value && key !== 'allergies' && key !== 'care_preferences').map(([key,value]) => <div key={key}><dt>{detailLabel(language,key)}</dt><dd>{value}</dd></div>)}</dl><ReceiverManagement subject={subject} workspace={workspace} language={language} userId={user?.id ?? ''} onUpdated={setSubject} onRefresh={async () => { const result = await api.subject(workspaceId, subjectId); setSubject(result.subject); }} /><section className="panel warning-panel receiver-summary-extra"><h2>{s.allergies}</h2><p>{details.allergies || (language === 'es' ? 'No hay información registrada.' : 'No information recorded.')}</p></section><section className="panel receiver-summary-extra"><h2>{s.preferences}</h2><p>{details.care_preferences || (language === 'es' ? 'No hay información registrada.' : 'No information recorded.')}</p></section></section>
    <section className="receiver-workspace">
      <div className="receiver-tabs" role="tablist" aria-label={language === 'es' ? `Contenido de ${subject.display_name}` : `${subject.display_name} content`} onKeyDown={handleTabKeyDown}>
        <button id="receiver-tab-agenda" type="button" role="tab" aria-selected={receiverTab === 'agenda'} aria-controls="receiver-panel-agenda" tabIndex={receiverTab === 'agenda' ? 0 : -1} onClick={() => chooseTab('agenda')}>{s.agenda}</button>
        <button id="receiver-tab-files" type="button" role="tab" aria-selected={receiverTab === 'files'} aria-controls="receiver-panel-files" tabIndex={receiverTab === 'files' ? 0 : -1} onClick={() => chooseTab('files')}>{s.files}</button>
      </div>
      <div id="receiver-panel-agenda" role="tabpanel" aria-labelledby="receiver-tab-agenda" hidden={receiverTab !== 'agenda'}>
        <AgendaCalendar language={language} fixedWorkspaceId={workspace.id} subjectId={subjectId} subjectName={subject.display_name} loadTasks={loadTasks} embedded refreshKey={agendaRefresh} onCreateTask={date => setCreatingTaskFor(date)} />
      </div>
      <div id="receiver-panel-files" role="tabpanel" aria-labelledby="receiver-tab-files" hidden={receiverTab !== 'files'}>
        {filesTabVisited && <Suspense fallback={<p className="muted">{language === 'es' ? 'Cargando archivos…' : 'Loading files…'}</p>}><AttachmentSection workspaceId={workspace.id} subjectId={subject.id} membershipId={workspace.membership_id} language={language} canUpload={workspace.role === 'admin'} canDeleteOthers={workspace.role === 'admin'} layout="gallery" title={language === 'es' ? `Archivos de ${subject.display_name}` : `Files for ${subject.display_name}`} /></Suspense>}
      </div>
    </section>
  </div>}{creatingTaskFor && subject && workspace && <TaskCreateModal subject={subject} workspace={workspace} language={language} initialDate={creatingTaskFor} onClose={() => setCreatingTaskFor(null)} onCreated={() => { setCreatingTaskFor(null); setAgendaRefresh(value => value + 1); }} />}</>;
}

function SubjectSectionPage() {
  const { workspaceId = '', subjectId = '', section = '' } = useParams(); const { language } = useAuth(); const s = copy[language]; const [subject,setSubject] = useState<Subject | null>(null); const [workspace,setWorkspace] = useState<Workspace | null>(null); const [error,setError] = useState('');
  const load = () => { setError(''); Promise.all([api.subject(workspaceId, subjectId),api.workspaces()]).then(([result,spaces]) => { setSubject(result.subject); setWorkspace(spaces.workspaces.find(item=>item.id===workspaceId) ?? null); }).catch(err => setError(tError(language,err))); };
  useEffect(load,[workspaceId,subjectId,section,language]);
  const loadTasks = useCallback((month: Date, _workspaceId: string | null, targetSubjectId?: string) => loadAgendaMonth(month, workspace ? [workspace] : [], workspaceId, targetSubjectId), [workspace,workspaceId]);
  const titles: Record<string,string> = {agenda:s.openAgenda,allergies:s.allergies,preferences:s.preferences,files:s.files}; const details = subject?.details ?? {}; const value = section === 'allergies' ? details.allergies : section === 'preferences' ? details.care_preferences : null;
  return <><Breadcrumbs items={[[s.spaces,'/espacios'],[subject?.display_name ?? s.spaces,`/espacios/${workspaceId}/receptores/${subjectId}`]]} /><PageTitle title={titles[section] ?? s.files} subtitle={subject?.display_name ?? ''} />{error && <ErrorPanel message={error} retry={load} label={s.retry} />}{section === 'agenda' ? workspace ? <AgendaCalendar language={language} fixedWorkspaceId={workspace.id} subjectId={subjectId} subjectName={subject?.display_name} loadTasks={loadTasks} /> : <Spinner /> : section === 'allergies' || section === 'preferences' ? <section className={`panel ${section === 'allergies' ? 'warning-panel' : ''}`}><p>{value || (language === 'es' ? 'No hay información registrada.' : 'No information recorded.')}</p></section> : workspace ? <Suspense fallback={<Spinner />}><AttachmentSection workspaceId={workspace.id} subjectId={subjectId} membershipId={workspace.membership_id} language={language} canUpload={workspace.role === 'admin'} canDeleteOthers={workspace.role === 'admin'} /></Suspense> : <Spinner />}</>;
}

function AgendaPage() {
  const { language, user }=useAuth(); const [workspaces,setWorkspaces]=useState<Workspace[]|null>(null); const [error,setError]=useState(''); const [createDate,setCreateDate]=useState<Date|null>(null); const [pickerOpen,setPickerOpen]=useState(false); const [target,setTarget]=useState<AgendaTaskTarget|null>(null); const [refreshKey,setRefreshKey]=useState(0); const load=()=>{setError('');api.workspaces().then(result=>setWorkspaces(result.workspaces)).catch(err=>setError(tError(language,err)));}; useEffect(load,[language]);
  const loadTasks = useCallback((month: Date, workspaceId: string | null) => loadAgendaMonth(month, workspaces ?? [], workspaceId, undefined, user?.timezone), [workspaces,user?.timezone]);
  return <><div className="page-heading agenda-page-heading"><div><h1>{copy[language].agenda}</h1><p>{language==='es'?'Calendario de tareas en todos tus espacios.':'Task calendar across your spaces.'}</p></div><button type="button" className="primary" onClick={()=>{setCreateDate(new Date());setPickerOpen(true);}}>{language==='es'?'＋ Crear tarea':'＋ Create task'}</button></div>{error&&<ErrorPanel message={error} retry={load} label={copy[language].retry}/ >}{!workspaces?<Spinner/>:<AgendaCalendar language={language} workspaces={workspaces} loadTasks={loadTasks} refreshKey={refreshKey} onCreateTask={date=>{setCreateDate(date);setPickerOpen(true);}}/>}{pickerOpen&&workspaces&&<AgendaTaskTargetModal workspaces={workspaces} language={language} onClose={()=>setPickerOpen(false)} onSelect={value=>{setTarget(value);setPickerOpen(false);}}/>}{target?.kind==='subject'&&createDate&&<TaskCreateModal workspace={target.workspace} subject={target.subject} language={language} initialDate={createDate} onClose={()=>setTarget(null)} onCreated={()=>{setTarget(null);setRefreshKey(value=>value+1);}}/>}{target&&target.kind!=='subject'&&createDate&&<ScopedTaskCreateModal language={language} initialDate={createDate} timezone={target.kind==='workspace'?target.workspace.timezone:user?.timezone??'UTC'} workspace={target.kind==='workspace'?target.workspace:undefined} onClose={()=>setTarget(null)} onCreated={()=>{setTarget(null);setRefreshKey(value=>value+1);}}/>}</>;
}

type AgendaTaskTarget = {kind:'personal'} | {kind:'workspace';workspace:Workspace} | {kind:'subject';workspace:Workspace;subject:Subject};
function AgendaTaskTargetModal({workspaces,language,onClose,onSelect}:{workspaces:Workspace[];language:Language;onClose:()=>void;onSelect:(target:AgendaTaskTarget)=>void}){
  const [targets,setTargets]=useState<{workspace:Workspace;subject:Subject}[]>([]);const [busy,setBusy]=useState(true);const [error,setError]=useState('');const [scope,setScope]=useState<'personal'|'workspace'|'subject'>('personal');const [selectedWorkspace,setSelectedWorkspace]=useState('');const [selected,setSelected]=useState('');
  useEffect(()=>{let active=true;void(async()=>{try{const groups=await Promise.all(workspaces.map(async workspace=>{let after:string|undefined;const subjects:Subject[]=[];do{const page=await api.subjects(workspace.id,after);subjects.push(...page.subjects);after=page.next_cursor??undefined;}while(after);return subjects.map(subject=>({workspace,subject}));}));if(active){const values=groups.flat();setTargets(values);setSelectedWorkspace(workspaces[0]?.id??'');setSelected(values[0]?`${values[0].workspace.id}/${values[0].subject.id}`:'');}}catch(cause){if(active)setError(tError(language,cause));}finally{if(active)setBusy(false);}})();return()=>{active=false;};},[workspaces,language]);
  useEffect(()=>{const key=(event:KeyboardEvent)=>{if(event.key==='Escape')onClose();};document.addEventListener('keydown',key);return()=>document.removeEventListener('keydown',key);},[onClose]);
  const es=language==='es';const choice=targets.find(item=>`${item.workspace.id}/${item.subject.id}`===selected);const admins=workspaces.filter(item=>item.role==='admin'&&!item.archived_at);const canContinue=scope==='personal'||(scope==='workspace'?Boolean(admins.find(item=>item.id===selectedWorkspace)):Boolean(choice));
  return <div className="receiver-modal-backdrop" onMouseDown={event=>{if(event.target===event.currentTarget)onClose();}}><section className="receiver-modal agenda-target-modal" role="dialog" aria-modal="true" aria-labelledby="agenda-target-title"><header><div><h2 id="agenda-target-title">{es?'Crear tarea':'Create task'}</h2><p>{es?'Elige dónde se guardará.':'Choose where to save the task.'}</p></div><button type="button" className="receiver-modal-close" aria-label={es?'Cerrar':'Close'} onClick={onClose}>×</button></header><div className="receiver-modal-content">{error&&<p className="error" role="alert">{error}</p>}<label>{es?'Alcance':'Scope'}<select value={scope} onChange={event=>setScope(event.target.value as typeof scope)}><option value="personal">{es?'Personal':'Personal'}</option><option value="workspace" disabled={!admins.length}>{es?'Espacio':'Workspace'}</option><option value="subject">{es?'Receptor':'Recipient'}</option></select></label>{scope==='workspace'&&<label>{es?'Espacio':'Workspace'}<select value={selectedWorkspace} onChange={event=>setSelectedWorkspace(event.target.value)}>{admins.map(item=><option key={item.id} value={item.id}>{item.name}</option>)}</select></label>}{scope==='subject'&&(busy?<p className="muted">{es?'Cargando receptores…':'Loading recipients…'}</p>:targets.length?<label>{es?'Espacio · Receptor':'Workspace · Recipient'}<select value={selected} onChange={event=>setSelected(event.target.value)}>{targets.map(item=><option key={`${item.workspace.id}/${item.subject.id}`} value={`${item.workspace.id}/${item.subject.id}`}>{item.workspace.name} · {item.subject.display_name}</option>)}</select></label>:<p className="muted">{es?'No hay receptores disponibles.':'No recipients available.'}</p>)}</div><footer className="receiver-modal-footer"><button type="button" className="secondary" onClick={onClose}>{es?'Cancelar':'Cancel'}</button><button type="button" className="primary" disabled={!canContinue||(busy&&scope==='subject')} onClick={()=>{if(scope==='personal')onSelect({kind:'personal'});else if(scope==='workspace'){const workspace=admins.find(item=>item.id===selectedWorkspace);if(workspace)onSelect({kind:'workspace',workspace});}else if(choice)onSelect({kind:'subject',...choice});}}>{es?'Continuar':'Continue'}</button></footer></section></div>;
}

async function loadAgendaMonth(month: Date, workspaces: Workspace[], workspaceId: string | null, subjectId?: string, userTimezone?: string, includeAll = false): Promise<Task[]> {
  const targets = workspaces.filter(space => !workspaceId || space.id === workspaceId);
  const year = month.getFullYear();
  const monthIndex = month.getMonth();
  const from = new Date(Date.UTC(year, monthIndex, 1) - 2 * 86400000).toISOString();
  const to = new Date(Date.UTC(year, monthIndex + 1, 1) + 2 * 86400000).toISOString();
  const pages = await Promise.all(targets.map(async space => {
    const rows: Task[] = [];
    const cursors = new Set<string>();
    let after: string | undefined;
    do {
      const page = await api.agendaTasks(space.id, { from, to, subjectId, after, mine: !includeAll && space.role !== 'admin', createdByMe: !includeAll && space.role !== 'admin' });
      for (const task of page.tasks) {
        const dateParts = new Intl.DateTimeFormat('en-US', { timeZone: space.timezone, year: 'numeric', month: 'numeric' }).formatToParts(new Date(task.scheduled_start));
        const localYear = Number(dateParts.find(part => part.type === 'year')?.value);
        const localMonth = Number(dateParts.find(part => part.type === 'month')?.value) - 1;
        if (localYear === year && localMonth === monthIndex && task.status !== 'cancelled') {
          rows.push({ ...task, workspace_name: space.name, workspace_timezone: space.timezone, workspace_membership_id: space.membership_id, workspace_role: space.role });
        }
      }
      after = page.next_cursor ?? undefined;
      if (after && cursors.has(after)) throw new ApiError('invalid_pagination');
      if (after) cursors.add(after);
    } while (after);
    return rows;
  }));
  const rows = pages.flat();
  if (!workspaceId && !subjectId) {
    const personal: Task[] = []; const cursors = new Set<string>(); let after: string | undefined;
    do {
      const page = await api.personalTasks({ from, to, after });
      for (const task of page.tasks) {
        const zone = task.timezone || userTimezone || 'UTC';
        const dateParts = new Intl.DateTimeFormat('en-US', { timeZone: zone, year: 'numeric', month: 'numeric' }).formatToParts(new Date(task.scheduled_start));
        if (Number(dateParts.find(part => part.type === 'year')?.value) === year && Number(dateParts.find(part => part.type === 'month')?.value) - 1 === monthIndex) personal.push({ ...task, workspace_name: 'Personal', workspace_timezone: zone });
      }
      after = page.next_cursor ?? undefined; if (after && cursors.has(after)) throw new ApiError('invalid_pagination'); if (after) cursors.add(after);
    } while (after);
    rows.push(...personal);
  }
  return rows.sort((a,b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start) || Number(a.id) - Number(b.id));
}

async function loadUpcomingTasks(workspaces: Workspace[], todayTasks: Task[]): Promise<Task[]> {
  const now = Date.now(); const end = now + 7 * 86400000;
  const from = new Date(now - 86400000).toISOString(); const to = new Date(end + 86400000).toISOString();
  const todayIds = new Set(todayTasks.map(task => `${task.workspace_id}:${task.id}`));
  const pages = await Promise.all(workspaces.map(async space => {
    const rows: Task[] = []; const cursors = new Set<string>(); let after: string | undefined;
    do {
      const page = await api.agendaTasks(space.id, { from, to, after, mine: space.role !== 'admin', createdByMe: space.role !== 'admin' });
      for (const task of page.tasks) {
        const startsAt = Date.parse(task.scheduled_start);
        if (task.status === 'cancelled' || !Number.isFinite(startsAt) || startsAt <= now || startsAt > end || todayIds.has(`${task.workspace_id}:${task.id}`)) continue;
        rows.push({ ...task, workspace_name: task.workspace_name ?? space.name, workspace_timezone: task.workspace_timezone ?? space.timezone, workspace_membership_id: space.membership_id, workspace_role: space.role });
      }
      after = page.next_cursor ?? undefined;
      if (after && cursors.has(after)) throw new ApiError('invalid_pagination');
      if (after) cursors.add(after);
    } while (after);
    return rows;
  }));
  const seen = new Set<string>();
  return pages.flat().filter(task => { const key = `${task.workspace_id}:${task.id}`; if (seen.has(key)) return false; seen.add(key); return true; })
    .sort((a, b) => Date.parse(a.scheduled_start) - Date.parse(b.scheduled_start) || Number(a.id) - Number(b.id)).slice(0, 5);
}

function SearchModal({ onClose }: { onClose: () => void }) {
  const { language } = useAuth();
  const location = useLocation();
  const dialog = useRef<HTMLElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState('');
  const [scope, setScope] = useState('workspaces');
  const [results, setResults] = useState<SearchResult[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const es = language === 'es';

  useEffect(() => {
    const previous = document.activeElement as HTMLElement | null;
    input.current?.focus();
    document.body.classList.add('receiver-modal-open');
    const onKey = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !busy) { onClose(); return; }
      if (event.key !== 'Tab') return;
      const items = dialog.current?.querySelectorAll<HTMLElement>('button:not([disabled]),input:not([disabled]),select:not([disabled]),a[href]');
      if (!items?.length) return;
      const first = items[0], last = items[items.length - 1];
      if (event.shiftKey && document.activeElement === first) { event.preventDefault(); last.focus(); }
      else if (!event.shiftKey && document.activeElement === last) { event.preventDefault(); first.focus(); }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      document.body.classList.remove('receiver-modal-open');
      previous?.focus();
    };
  }, [busy, onClose]);

  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); setBusy(true); setError('');
    try { const data = await api.search(scope, query); setResults(data.results); }
    catch (cause) { setError(tError(language, cause)); }
    finally { setBusy(false); }
  };

  return <div className="receiver-modal-backdrop global-search-backdrop" role="presentation" onMouseDown={event => { if (event.target === event.currentTarget && !busy) onClose(); }}>
    <section className="receiver-modal global-search-modal" role="dialog" aria-modal="true" aria-labelledby="global-search-title" ref={dialog}>
      <header><div><h2 id="global-search-title">{copy[language].search}</h2><p>{es ? 'Elige dónde buscar y escribe qué necesitas encontrar.' : 'Choose where to search and enter what you need to find.'}</p></div><button type="button" className="receiver-modal-close" aria-label={es ? 'Cerrar' : 'Close'} onClick={onClose}>×</button></header>
      <div className="receiver-modal-content">
        <form onSubmit={submit} className="search-form">
          <label>{es ? 'Buscar en' : 'Search in'}<select value={scope} onChange={event => setScope(event.target.value)}><option value="workspaces">{es ? 'Espacios' : 'Spaces'}</option><option value="subjects">{es ? 'Receptores' : 'Receivers'}</option><option value="tasks">{es ? 'Tareas' : 'Tasks'}</option><option value="instructions">{es ? 'Instrucciones' : 'Instructions'}</option><option value="updates">{es ? 'Novedades' : 'Updates'}</option></select></label>
          <label>{es ? 'Qué necesitas encontrar' : 'What are you looking for'}<input ref={input} value={query} onChange={event => setQuery(event.target.value)} minLength={2} maxLength={100} required /></label>
          <button className="primary" disabled={busy}>{busy ? copy[language].loading : copy[language].search}</button>
        </form>
        {error && <p className="error" role="alert">{error}</p>}
        {results && <section className="global-search-results" aria-live="polite"><h3>{results.length} {es ? 'resultados' : 'results'}</h3><div className="stack">{results.map(item => <Link className="search-result" key={`${item.type}-${item.id}`} to={searchResultPath(item)} state={{ from: `${location.pathname}${location.search}` }} onClick={onClose}><strong>{item.title}</strong><span>{item.workspace_name}{item.subject_name ? ` · ${item.subject_name}` : ''}</span>{item.snippet && <p>{item.snippet}</p>}</Link>)}</div></section>}
      </div>
    </section>
  </div>;
}

function searchResultPath(item:SearchResult){if(item.type==='workspace')return `/espacios/${item.workspace_id}`;const subject=`/espacios/${item.workspace_id}/receptores/${item.subject_id}`;return item.type==='task'?`${subject}/tareas/${item.id}`:subject;}
function AccountPage(){const {language,user,setUser,signOut,paletteId,setPaletteId,whiteBackground,setWhiteBackground}=useAuth();const s=copy[language];if(!user)return null;const en=language==='en';return <><PageTitle title={en?'Your account':'Tu cuenta'}/><div className="account-sections"><section className="panel account-card"><h2>{en?'Profile':'Perfil'}</h2><ProfilePhotoEditor name={user.display_name} photoUrl={user.profile_photo_url} language={language} onChanged={profile_photo_url=>setUser({...user,profile_photo_url})}/><div className="account-identity"><strong>{user.display_name}</strong><p className="muted">{user.email}</p></div></section><TotpSettings language={language} emailVerified={user.email_verified_at !== null}/>{user.contact_code && <ContactCode code={user.contact_code} language={language}/>}<section className="panel appearance-panel"><div><h2>{en?'Appearance':'Apariencia'}</h2><p className="muted">{en?'Choose a color palette for CargoCare.':'Elige una paleta de color para CargoCare.'}</p></div><label className="white-background-toggle"><span><strong>{en?'White background':'Fondo blanco'}</strong><small>{en?'Keep the palette on buttons and details.':'Conserva la paleta en botones y detalles.'}</small></span><input type="checkbox" checked={whiteBackground} onChange={event=>setWhiteBackground(event.target.checked)}/></label><div className="theme-options" role="group" aria-label={en?'Color palettes':'Paletas de color'}>{palettes.map(palette=><button type="button" key={palette.id} className="theme-option" aria-pressed={palette.id===paletteId} onClick={()=>setPaletteId(palette.id)}><span className="theme-swatches" aria-hidden="true">{palette.colors.map(color=><i key={color} style={{backgroundColor:color}}/>)}</span><strong>{palette.name[en?1:0]}</strong><small>{palette.id===paletteId?(en?'Selected':'Seleccionado'):palette.id==='bosque_suave'?(en?'Default palette':'Paleta predeterminada'):(en?'Choose palette':'Elegir paleta')}</small></button>)}</div></section></div><div className="account-footer"><button className="secondary" onClick={()=>void signOut()}>{s.signOut}</button></div></>;}

function WorkspaceCard({workspace,language}:{workspace:Workspace;language:Language}){return <Link className="entity-card" to={`/espacios/${workspace.id}`}><div className="initials">{workspace.name.slice(0,2).toUpperCase()}</div><div><strong>{workspace.name}</strong><p>{workspace.kind==='personal'?'Personal':language==='es'?'Negocio':'Business'}</p></div><span aria-hidden="true">›</span></Link>;}
function SubjectCard({workspace,subject,language}:{workspace:Workspace;subject:Subject;language:Language}){
  const base=`/espacios/${workspace.id}/receptores/${subject.id}`;
  return <article className="entity-card subject-card"><Link className="subject-card-main" to={base}><ProfileAvatar name={subject.display_name} photoUrl={subject.profile_photo_url} /><div><strong>{subject.display_name}</strong><p>{kindLabel(language,subject.kind)}</p></div><span aria-hidden="true">›</span></Link></article>;
}
function TaskRow({task,language,timezone=task.workspace_timezone ?? task.timezone}:{task:Task;language:Language;timezone?:string}){const location=useLocation();const date=new Intl.DateTimeFormat(language==='es'?'es-ES':'en-GB',{weekday:'short',day:'numeric',month:'short',hour:'2-digit',minute:'2-digit',...(timezone?{timeZone:timezone}:{})}).format(new Date(task.scheduled_start));const status:Record<string,[string,string]>={pending:['Pendiente','Pending'],completed:['Realizado','Completed'],not_done:['No realizado','Not done'],cancelled:['Cancelada','Cancelled']};const content=<><time>{date}</time><strong>{task.title}</strong><span>{task.workspace_name ?? (language==='es'?'Personal':'Personal')}{task.subject_name?` · ${task.subject_name}`:''}</span><span className={`status ${task.status}`}>{status[task.status]?.[language==='es'?0:1]??task.status}</span></>;return task.workspace_id&&task.subject_id?<Link className="task-row" to={`/espacios/${task.workspace_id}/receptores/${task.subject_id}/tareas/${task.id}`} state={{from:`${location.pathname}${location.search}`}}>{content}</Link>:<article className="task-row">{content}</article>;}
function PageTitle({title,subtitle}:{title:string;subtitle?:string}){return <div className="page-title"><div><h1>{title}</h1>{subtitle&&<p>{subtitle}</p>}</div></div>;}
function Breadcrumbs({items}:{items:[string,string][]}){return <nav className="breadcrumbs" aria-label="Breadcrumb"><Link to="/">CargoCare</Link>{items.map(([label,href])=><span key={href}><span aria-hidden="true">/</span><Link to={href}>{label}</Link></span>)}</nav>;}
function ErrorPanel({message,retry,label}:{message:string;retry:()=>void;label:string}){return message?<section className="panel error-panel" role="alert"><p>{message}</p><button className="secondary" onClick={retry}>{label}</button></section>:null;}
function Spinner(){return <div className="loading" role="status">Cargando…</div>;}
function NotFound(){const {language}=useAuth();return <section className="panel"><h1>404</h1><Link to="/">{language==='es'?'Volver al inicio':'Back home'}</Link></section>;}
function kindLabel(language:Language,kind:string){const es:Record<string,string>={person:'Persona',pet:'Mascota',place:'Vivienda o espacio',object:'Objeto'};const en:Record<string,string>={person:'Person',pet:'Pet',place:'Home or place',object:'Object'};return (language==='es'?es:en)[kind]??kind;}
function detailLabel(language:Language,key:string){const es:Record<string,string>={species:'Especie',breed:'Raza',birth_date:'Fecha de nacimiento',size:'Tamaño',allergies:'Alergias',care_preferences:'Preferencias de cuidado',address_text:'Dirección',category:'Categoría',description:'Descripción'};const en:Record<string,string>={species:'Species',breed:'Breed',birth_date:'Date of birth',size:'Size',allergies:'Allergies',care_preferences:'Care preferences',address_text:'Address',category:'Category',description:'Description'};return (language==='es'?es:en)[key]??key;}
function Icon({name}:{name:string}){const paths:Record<string,string>={home:'M3 10.5 12 3l9 7.5M5 9v11h14V9M9 20v-7h6v7',spaces:'M3 3h7v7H3zM14 3h7v7h-7zM3 14h7v7H3zM14 14h7v7h-7z',search:'M11 19a8 8 0 1 1 0-16 8 8 0 0 1 0 16ZM17 17l4 4',agenda:'M4 5h16v16H4zM8 3v4M16 3v4M4 10h16M8 14h3M8 18h7',account:'M20 21a8 8 0 0 0-16 0M12 12a4 4 0 1 0 0-8 4 4 0 0 0 0 8',allergies:'M12 3 22 21H2L12 3ZM12 9v5M12 17h.01',preferences:'M4 7h9M17 7h3M4 17h3M11 17h9M13 4v6M7 14v6',files:'M3 6h7l2 2h9v11H3z',updates:'M4 5h16v12H8l-4 4zM8 9h8M8 13h5',access:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M20 8v6M17 11h6',invite:'M16 21v-2a4 4 0 0 0-4-4H8a4 4 0 0 0-4 4v2M10 11a4 4 0 1 0 0-8 4 4 0 0 0 0 8M19 8v6M16 11h6'};return <svg viewBox="0 0 24 24" aria-hidden="true"><path d={paths[name]??paths.home}/></svg>;}
