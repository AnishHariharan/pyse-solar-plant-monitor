import { useEffect, useRef, useState } from 'react';
import { WS_URL } from '../config';
import type { EnvUpdate, InverterUpdate, LiveMessage } from '../types';

export type ConnectionState = 'connecting' | 'open' | 'closed';

interface LiveDataState {
  connectionState: ConnectionState;
  inverterUpdates: Record<string, InverterUpdate>;
  env: EnvUpdate | null;
}

const RECONNECT_DELAY_MS = 2000;

export function useLiveData(): LiveDataState {
  const [connectionState, setConnectionState] = useState<ConnectionState>('connecting');
  const [inverterUpdates, setInverterUpdates] = useState<Record<string, InverterUpdate>>({});
  const [env, setEnv] = useState<EnvUpdate | null>(null);
  const reconnectTimer = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);

  useEffect(() => {
    let socket: WebSocket;
    let cancelled = false;

    function connect() {
      setConnectionState('connecting');
      socket = new WebSocket(WS_URL);

      socket.onopen = () => setConnectionState('open');

      socket.onmessage = (event) => {
        const message: LiveMessage = JSON.parse(event.data);
        if (message.type === 'inverter_update') {
          setInverterUpdates((prev) => ({ ...prev, [message.inverter_id]: message }));
        } else if (message.type === 'env_update') {
          setEnv(message);
        }
      };

      socket.onclose = () => {
        setConnectionState('closed');
        if (!cancelled) {
          reconnectTimer.current = setTimeout(connect, RECONNECT_DELAY_MS);
        }
      };

      socket.onerror = () => socket.close();
    }

    connect();

    return () => {
      cancelled = true;
      clearTimeout(reconnectTimer.current);
      socket?.close();
    };
  }, []);

  return { connectionState, inverterUpdates, env };
}
