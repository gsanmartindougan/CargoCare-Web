import { useCallback, useEffect, useRef, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, type CareNotification } from './api';
import { useCommunications } from './CommunicationsContext';

function pushKeyBytes(value: string) {
  const padded = value.replace(/-/g, '+').replace(/_/g, '/') + '='.repeat((4 - value.length % 4) % 4);
  return Uint8Array.from(atob(padded), character => character.charCodeAt(0));
}

function pushSubscriptionData(subscription: PushSubscription) {
  const { endpoint, keys } = subscription.toJSON();
  if (!endpoint || !keys?.p256dh || !keys.auth) throw new Error('invalid_push_subscription');
  return { endpoint, keys: { p256dh: keys.p256dh, auth: keys.auth } };
}

export default function NotificationCenter({ language, onUnread, visible }: { language: 'es' | 'en'; onUnread: (count: number) => void; visible: boolean }) {
  const es = language === 'es'; const navigate = useNavigate(); const { realtime } = useCommunications();
  const [items, setItems] = useState<CareNotification[]>([]); const [unread, setUnread] = useState(0);
  const [pushState, setPushState] = useState<'checking' | 'off' | 'on' | 'denied' | 'unavailable' | 'error' | 'busy'>('checking');
  const [error, setError] = useState(false); const [loading, setLoading] = useState(true); const [busy, setBusy] = useState(false);
  const expiry = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  const alive = useRef(true); const scroll = useRef<HTMLDivElement>(null); const offset = useRef(0);
  const load = useCallback(async () => {
    try {
      const data = await api.notifications(); if (!alive.current) return;
      setItems(data.notifications); setUnread(data.unread_count); onUnread(data.unread_count); setError(false);
      clearTimeout(expiry.current);
      if (data.next_refresh_at) {
        const delay = Date.parse(data.next_refresh_at) - Date.now();
        if (Number.isFinite(delay)) expiry.current = setTimeout(() => realtime.refresh('notifications'), Math.min(2147483647, Math.max(1000, delay)));
      }
    } catch { if (alive.current) setError(true); }
    finally { if (alive.current) setLoading(false); }
  }, [onUnread, realtime]);
  useEffect(() => { alive.current = true; const unsubscribe = realtime.subscribe('notifications', load); return () => { alive.current = false; unsubscribe(); clearTimeout(expiry.current); }; }, [load, realtime]);
  useEffect(() => {
    let active = true;
    if (!('serviceWorker' in navigator) || !('PushManager' in window) || !('Notification' in window)) { setPushState('unavailable'); return () => { active = false; }; }
    void (async () => {
      try {
        const { public_key } = await api.pushPublicKey();
        if (!active) return;
        if (!public_key) { setPushState('unavailable'); return; }
        if (Notification.permission === 'denied') { setPushState('denied'); return; }
        if (Notification.permission === 'granted') {
          const registration = await navigator.serviceWorker.register('/service-worker.js');
          const subscription = await registration.pushManager.getSubscription();
          if (subscription) { await api.savePushSubscription(pushSubscriptionData(subscription)); if (active) { setPushState('on'); return; } }
        }
        if (active) setPushState('off');
      } catch { if (active) setPushState('error'); }
    })();
    return () => { active = false; };
  }, []);
  useEffect(() => { if (visible && scroll.current) scroll.current.scrollTop = offset.current; }, [visible]);
  const activatePush = async () => {
    setPushState('busy');
    try {
      const permission = Notification.permission === 'granted' ? 'granted' : await Notification.requestPermission();
      if (permission !== 'granted') { setPushState(permission === 'denied' ? 'denied' : 'off'); return; }
      const { public_key } = await api.pushPublicKey();
      if (!public_key) { setPushState('unavailable'); return; }
      const registration = await navigator.serviceWorker.register('/service-worker.js');
      const subscription = await registration.pushManager.getSubscription() ?? await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: pushKeyBytes(public_key) });
      await api.savePushSubscription(pushSubscriptionData(subscription));
      setPushState('on');
    } catch { setPushState('error'); }
  };
  const deactivatePush = async () => {
    setPushState('busy');
    try {
      const registration = await navigator.serviceWorker.getRegistration();
      const subscription = await registration?.pushManager.getSubscription();
      if (subscription) {
        await api.deletePushSubscription(subscription.endpoint);
        await subscription.unsubscribe();
      }
      setPushState('off');
    } catch { setPushState('error'); }
  };
  const mark = async (item?: CareNotification) => {
    setBusy(true);
    try { if (item) await api.readNotification(item.id); else await api.readAllNotifications(); realtime.refresh('notifications'); }
    catch { setError(true); } finally { setBusy(false); }
  };
  const open = async (item: CareNotification) => {
    await mark(item);
    const base = `/espacios/${item.workspace_id}/receptores/${item.subject_id}`;
    navigate(item.type === 'invitation' ? '/espacios' : item.type === 'assignment' && item.task_id ? `${base}/tareas/${item.task_id}` : `${base}?panel=updates`);
  };
  return <section hidden={!visible} className="communications-section" role="tabpanel" id="communications-notifications" aria-labelledby="notifications-tab">
    {pushState === 'on' ? <div className="push-control"><p className="push-status" role="status">{es ? 'Notificaciones push activas en este navegador.' : 'Push notifications are active in this browser.'}</p><button className="text-button" onClick={() => void deactivatePush()}>{es ? 'Desactivar' : 'Turn off'}</button></div> : pushState === 'unavailable' ? <p className="push-status">{es ? 'Las notificaciones push no están configuradas.' : 'Push notifications are not configured.'}</p> : pushState === 'denied' ? <p className="push-status">{es ? 'Permiso bloqueado. Cámbialo en los ajustes del navegador.' : 'Permission blocked. Change it in browser settings.'}</p> : <button className="text-button push-enable" disabled={pushState === 'checking' || pushState === 'busy'} onClick={() => void activatePush()}>{pushState === 'busy' ? (es ? 'Activando…' : 'Enabling…') : pushState === 'error' ? (es ? 'Reintentar notificaciones push' : 'Retry push notifications') : (es ? 'Activar notificaciones push' : 'Enable push notifications')}</button>}
    <button className="text-button notifications-read-all" disabled={busy || !unread} onClick={() => void mark()}>{es ? 'Marcar todas leídas' : 'Mark all as read'}</button>
    {error && <p className="error" role="alert">{es ? 'No se pudieron actualizar las notificaciones.' : 'Could not update notifications.'} <button className="text-button" onClick={() => realtime.refresh('notifications')}>{es ? 'Reintentar' : 'Retry'}</button></p>}
    {loading && <p role="status">{es ? 'Cargando…' : 'Loading…'}</p>}
    {!loading && !error && !items.length && <p>{es ? 'No hay notificaciones.' : 'No notifications.'}</p>}
    <div className="communications-scroll notification-list" ref={scroll} onScroll={event => { offset.current = event.currentTarget.scrollTop; }}>{items.map(item => <article key={item.id} className={`communication-notice ${item.read_at ? '' : 'unread'}`}>
      <strong>{!item.read_at && <span className="unread-dot" aria-label={es ? 'Sin leer' : 'Unread'} />}{es ? item.title : item.type === 'invitation' ? 'Invitation received' : item.type === 'assignment' ? 'Task assignment' : 'New reply'}</strong>
      <p>{es ? item.summary : item.type === 'invitation' ? 'You received an invitation.' : item.type === 'assignment' ? 'A task was assigned to you.' : 'There is a reply to an update.'}</p>
      <small>{item.workspace_name} · {new Date(item.created_at).toLocaleString(es ? 'es-ES' : 'en-GB')}</small>
      <div className="communication-actions"><button className="text-button" disabled={busy} onClick={() => void open(item)}>{es ? 'Abrir' : 'Open'}</button><button className="text-button" disabled={busy || !!item.read_at} onClick={() => void mark(item)}>{item.read_at ? (es ? 'Leída' : 'Read') : (es ? 'Marcar leída' : 'Mark as read')}</button></div>
    </article>)}</div>
  </section>;
}
