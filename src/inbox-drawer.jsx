import {useLayoutEffect,useRef} from 'react';
import {Icon} from './icons.jsx';
import './inbox-drawer.css';

export function InboxDrawer({title,onClose,children}) {
  const dialog=useRef(null);
  const backdropDown=useRef(false);
  function dismiss() {
    dialog.current.close();
    onClose();
  }
  useLayoutEffect(()=>{
    const node=dialog.current;
    node.showModal();
    return ()=>node.close();
  },[]);
  return <dialog ref={dialog} className="inbox-drawer" aria-label={title} onCancel={event=>{event.preventDefault();dismiss();}}
    onPointerDown={event=>{backdropDown.current=event.target===event.currentTarget;}}
    onClick={event=>{if(backdropDown.current&&event.target===event.currentTarget)dismiss();backdropDown.current=false;}}>
    <div className="inbox-frame">
      <header className="inbox-header"><h2>{title}</h2><button autoFocus type="button" className="icon-button" title="Cerrar panel" aria-label="Cerrar panel" onClick={dismiss}><Icon name="close"/></button></header>
      <div className="inbox-body">{children}</div>
    </div>
  </dialog>;
}

export function InboxLaunchers({onOpen}) {
  return <div className="inbox-launchers">
    <button type="button" aria-label="Notificaciones" title="Notificaciones" aria-haspopup="dialog" onClick={()=>onOpen('overview')}>
      <svg className="icon" width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.75" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="M18 8a6 6 0 0 0-12 0c0 7-3 7-3 9h18c0-2-3-2-3-9m-8 12a2 2 0 0 0 4 0"/></svg>
    </button>
    <button type="button" aria-label="Mensajes" title="Mensajes" aria-haspopup="dialog" onClick={()=>onOpen('communications')}><Icon name="comment"/></button>
  </div>;
}
