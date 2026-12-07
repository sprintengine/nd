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
import { StyleSheet, View } from "react-native";

import { color } from "../theme/tokens.ts";
import { LoadFailed } from "../ui/LoadFailed.tsx";
import type { ApiClient } from "./api/client.ts";
import type { NdClient } from "./client.ts";
import { createMockClient } from "./mock/client.ts";

const ClientContext = createContext<NdClient | null>(null);

/**
 * The API the app talks to, set when the app is built. Without it the app
 * runs on the mock, with its demo scenarios. Expo inlines `EXPO_PUBLIC_`
 * variables only when they are written out in full like this.
 */
// eslint-disable-next-line @typescript-eslint/no-unsafe-assignment -- React Native types process.env loosely, and Expo only inlines the plain expression.
const API_URL: string = process.env.EXPO_PUBLIC_ND_API_URL ?? "";

/**
 * Provides the back end to every screen: the API client when
 * `EXPO_PUBLIC_ND_API_URL` is set, and the mock otherwise. The API client is
 * loaded only when it is used, so the mock never loads the native modules
 * that the session needs (the keychain, the browser for sign-in). If it
 * cannot be loaded, the app says so and offers to try again.
 */
export function DataProvider({
  children,
  client,
}: {
  readonly children: ReactNode;
  readonly client?: NdClient;
}) {
  const [value, setValue] = useState<NdClient | undefined>(
    () => client ?? (API_URL === "" ? createMockClient() : undefined),
  );
  const [failure, setFailure] = useState<unknown>(undefined);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => {
    if (value !== undefined) return;
    let live = true;
    import("./api/native.ts")
      .then(({ createNativeApiClient }) => {
        if (live) setValue(createNativeApiClient(API_URL));
      })
      .catch((error: unknown) => {
        if (live) setFailure(error);
      });
    return () => {
      live = false;
    };
  }, [value, attempt]);
  const retry = useCallback(() => {
    setFailure(undefined);
    setAttempt((n) => n + 1);
  }, []);
  if (value === undefined) {
    if (failure === undefined) return null;
    return (
      <View style={styles.page}>
        <LoadFailed error={failure} onRetry={retry} />
      </View>
    );
  }
  return <ClientContext value={value}>{children}</ClientContext>;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.bg, justifyContent: "center" },
});

/** The API client, with its session; undefined on the mock. */
export function useApiClient(): ApiClient | undefined {
  const client = useClient();
  return client.kind === "api" && "auth" in client ? (client as ApiClient) : undefined;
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
 * change (a mutation, or a realtime update from the API). Keeps the last data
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

/** The back end's clock, ticking every `ms`: the mock's demo clock, or real time. */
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
