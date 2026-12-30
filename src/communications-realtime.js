import {useEffect,useRef,useState} from 'react';
import {api} from './api.js';
import {useQueryClient} from '@tanstack/react-query';
import {invalidateRealtime} from './communications-api.js';

const polling=import.meta.env.VITE_COMMUNICATIONS_TRANSPORT==='polling';
export const liveQueryOptions={refetchInterval:polling?15000:false,refetchIntervalInBackground:false,refetchOnWindowFocus:'always',refetchOnReconnect:'always'};

export function useSessionRealtime(token,enabled=true) {
  const client=useQueryClient();
  useCommunicationsRealtime(token,enabled&&!polling,event=>invalidateRealtime(client,token,event));
}

export function useCommunicationsRealtime(token,enabled,onEvent) {
  const callback=useRef(onEvent);
  callback.current=onEvent;
  const [connected,setConnected]=useState(false);
  useEffect(()=>{
    setConnected(false);
    if (!token || !enabled || !window.WebSocket) return;
    const controller=new AbortController();
    let socket,timer,connecting=false,stopped=false,delay=1000;
    function retry() {
      if (stopped || controller.signal.aborted || document.hidden || timer) return;
      timer=setTimeout(()=>{timer=null;connect();},delay);
      delay=Math.min(delay*2,30000);
    }
    async function connect() {
      if (stopped || controller.signal.aborted || document.hidden || socket || connecting || timer) return;
      connecting=true;
      try {
        const {ticket}=await api('/v1/realtime/ticket',{token,method:'POST',signal:controller.signal});
        if (controller.signal.aborted || document.hidden) return;
        const url=new URL('/v1/realtime',window.location.href);
        url.protocol=url.protocol==='https:'?'wss:':'ws:';
        socket=new WebSocket(url);
        socket.onopen=()=>socket.send(JSON.stringify({type:'authenticate',ticket}));
        socket.onmessage=({data})=>{
          let event;
          try {event=JSON.parse(data);} catch {return;}
          if (event?.v===1 && event.type==='ready') {setConnected(true);delay=1000;}
          if (!document.hidden) callback.current(event);
        };
        socket.onclose=()=>{socket=null;if (!controller.signal.aborted) {setConnected(false);retry();}};
      } catch (error) {
        stopped=[401,403,404].includes(error.status)||error.code==='feature_unavailable';
        retry();
      } finally {connecting=false;}
    }
    function foreground() {
      if (document.hidden) return;
      callback.current({v:1,type:'ready'});
      connect();
    }
    connect();
    document.addEventListener('visibilitychange',foreground);
    window.addEventListener('online',foreground);
    return ()=>{
      controller.abort();clearTimeout(timer);
      if (socket) {socket.onopen=null;socket.onmessage=null;socket.onclose=null;socket.close();}
      document.removeEventListener('visibilitychange',foreground);
      window.removeEventListener('online',foreground);
    };
  },[token,enabled]);
  return connected;
}
