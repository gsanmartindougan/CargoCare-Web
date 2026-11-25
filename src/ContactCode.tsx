import { useState } from 'react';
export default function ContactCode({ code, language }: { code: string; language: 'es' | 'en' }) {
  const es = language === 'es'; const [notice, setNotice] = useState('');
  return <section className="panel public-contact-code"><h2>{es ? 'Tu identificador público' : 'Your public identifier'}</h2><code>{code}</code><p className="muted">{es ? 'Compártelo para que puedan enviarte una solicitud de contacto.' : 'Share it so people can send you a contact request.'}</p><button className="secondary" onClick={() => { void navigator.clipboard.writeText(code).then(() => setNotice(es ? 'Identificador copiado.' : 'Identifier copied.')).catch(() => setNotice(es ? 'No se pudo copiar. Selecciona el identificador y cópialo.' : 'Could not copy. Select and copy the identifier.')); }}>{es ? 'Copiar identificador' : 'Copy identifier'}</button>{notice && <p role="status">{notice}</p>}</section>;
}
