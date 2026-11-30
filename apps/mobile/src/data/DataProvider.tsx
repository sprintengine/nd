import {
  createContext,
  type DependencyList,
  type ReactNode,
  use,
  useCallback,
  useEffect,
  useRef,
  useState,
} from "react";

import type { NdClient } from "./client.ts";
import { createMockClient } from "./mock/client.ts";

const ClientContext = createContext<NdClient | null>(null);

/**
 * Provides the back end to every screen. Phase 1 always uses the mock; phase 2
 * picks the API client here (for example from `EXPO_PUBLIC_ND_API_URL`).
 */
export function DataProvider({
  children,
  client,
}: {
  readonly children: ReactNode;
  readonly client?: NdClient;
}) {
  const [value] = useState<NdClient>(() => client ?? createMockClient());
  return <ClientContext value={value}>{children}</ClientContext>;
}

export function useClient(): NdClient {
  const client = use(ClientContext);
  if (client === null) throw new Error("useClient needs a DataProvider");
  return client;
}

export interface Loaded<T> {
  readonly data: T | undefined;
  readonly error: unknown;
  readonly reload: () => void;
}

/**
 * Loads data for a screen and loads it again whenever the client reports a
 * change (a mutation, or a realtime update in phase 2). Keeps the last data
 * while reloading, so screens never flash empty.
 */
export function useData<T>(
  load: (client: NdClient) => Promise<T>,
  deps: DependencyList,
): Loaded<T> {
  const client = useClient();
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(undefined);
  const [tick, setTick] = useState(0);
  const loadRef = useRef(load);
  useEffect(() => {
    loadRef.current = load;
  });
  const reload = useCallback(() => {
    setTick((n) => n + 1);
  }, []);

  useEffect(() => client.onChange(reload), [client, reload]);

  useEffect(() => {
    let live = true;
    loadRef.current(client).then(
      (next) => {
        if (live) {
          setData(next);
          setError(undefined);
        }
      },
      (reason: unknown) => {
        if (live) setError(reason);
      },
    );
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- the caller's deps decide when to reload
  }, [client, tick, ...deps]);

  return { data, error, reload };
}

/** The demo clock, ticking every `ms`; real time in phase 2. */
export function useNow(ms = 1000): Date {
  const client = useClient();
  const [now, setNow] = useState(() => client.now());
  useEffect(() => {
    const timer = setInterval(() => {
      setNow(client.now());
    }, ms);
    return () => {
      clearInterval(timer);
    };
  }, [client, ms]);
  return now;
}
