import { createContext, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { useNavigate } from 'react-router-dom';
import { api, API_BASE, type Conversation } from './api';
import { RealtimeClient, type ConnectionState } from './realtime';

type Communications = { realtime: RealtimeClient; state: ConnectionState; opened: Conversation | null; openDirect: (userId: string, workspaceId?: string) => Promise<void> };
const Context = createContext<Communications | null>(null);
export function useCommunications() {
  const value = useContext(Context);
  if (!value) throw new Error('CommunicationsProvider missing');
  return value;
}
export function CommunicationsProvider({ children }: { children: ReactNode }) {
  const navigate = useNavigate();
  const [state, setState] = useState<ConnectionState>('connecting');
  const [opened, setOpened] = useState<Conversation | null>(null);
  const [realtime] = useState(() => {
    const url = new URL(`${API_BASE}/v1/realtime`, window.location.href);
    url.protocol = url.protocol === 'https:' ? 'wss:' : 'ws:';
    return new RealtimeClient(api.realtimeTicket, url.toString());
  });
  useEffect(() => { realtime.onState(setState); realtime.start(); return () => realtime.stop(); }, [realtime]);
  const value = useMemo(() => ({ realtime, state, opened, openDirect: async (userId: string, workspaceId?: string) => {
    const result = await api.createConversation({ kind: 'direct', recipient_user_id: userId, ...(workspaceId ? { workspace_id: workspaceId } : {}) });
    setOpened(result.conversation);
    if (!window.matchMedia('(min-width: 1200px)').matches) navigate('/mensajes');
  } }), [realtime, state, opened, navigate]);
  return <Context.Provider value={value}>{children}</Context.Provider>;
}
