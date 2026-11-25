import { useEffect, useState } from 'react';
import { api, ApiError } from './api';

type Language = 'es' | 'en';

export function ProfileAvatar({ name, photoUrl, className = 'initials' }: { name: string; photoUrl?: string | null; className?: string }) {
  const [src, setSrc] = useState('');
  useEffect(() => {
    let active = true;
    let objectUrl = '';
    setSrc('');
    if (photoUrl) void api.profilePhoto(photoUrl).then(blob => {
      if (active) { objectUrl = URL.createObjectURL(blob); setSrc(objectUrl); }
    }).catch(() => {});
    return () => { active = false; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [photoUrl]);
  return <div className={`${className} profile-avatar`} aria-label={name}>
    {src ? <img src={src} alt="" /> : name.trim().slice(0, 2).toUpperCase()}
  </div>;
}

export function ProfilePhotoEditor({ name, photoUrl, language, subject, workspaceId, subjectId, onChanged }: {
  name: string; photoUrl?: string | null; language: Language; subject?: boolean;
  workspaceId?: string; subjectId?: string; onChanged: (photoUrl: string | null) => void;
}) {
  const es = language === 'es';
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const uploadPath = subject
    ? `/v1/workspaces/${encodeURIComponent(workspaceId!)}/subjects/${encodeURIComponent(subjectId!)}/profile-photo`
    : '/v1/me/profile-photo';
  const cacheBusted = () => `${uploadPath}?v=${Date.now()}`;

  const upload = async (file?: File) => {
    if (!file) return;
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 10 * 1024 * 1024) {
      setError(es ? 'Elige una imagen JPEG, PNG o WebP de hasta 10 MiB.' : 'Choose a JPEG, PNG or WebP image up to 10 MiB.');
      return;
    }
    setBusy(true); setError('');
    try {
      if (subject) await api.uploadSubjectProfilePhoto(workspaceId!, subjectId!, file);
      else await api.uploadUserProfilePhoto(file);
      onChanged(cacheBusted());
    } catch (cause) {
      setError(cause instanceof ApiError && cause.code === 'unauthenticated'
        ? (es ? 'Tu sesión ha caducado.' : 'Your session has expired.')
        : (es ? 'No se pudo subir la imagen.' : 'The image could not be uploaded.'));
    } finally { setBusy(false); }
  };

  const remove = async () => {
    setBusy(true); setError('');
    try {
      if (subject) await api.deleteSubjectProfilePhoto(workspaceId!, subjectId!);
      else await api.deleteUserProfilePhoto();
      onChanged(null);
    } catch {
      setError(es ? 'No se pudo quitar la imagen.' : 'The image could not be removed.');
    } finally { setBusy(false); }
  };

  return <div className="profile-photo-editor">
    <ProfileAvatar name={name} photoUrl={photoUrl} />
    <div className="profile-photo-actions">
      <label className={`secondary profile-photo-pick${busy ? ' disabled' : ''}`}>
        {busy ? (es ? 'Guardando…' : 'Saving…') : photoUrl ? (es ? 'Cambiar foto' : 'Change photo') : (es ? 'Añadir foto' : 'Add photo')}
        <input type="file" accept="image/jpeg,image/png,image/webp" disabled={busy} onChange={event => { void upload(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} />
      </label>
      {photoUrl && <button className="text-button danger-text" type="button" disabled={busy} onClick={() => void remove()}>{es ? 'Quitar' : 'Remove'}</button>}
      <small>{es ? 'JPEG, PNG o WebP · máximo 10 MiB' : 'JPEG, PNG or WebP · 10 MiB maximum'}</small>
      {error && <span className="error" role="alert">{error}</span>}
    </div>
  </div>;
}
