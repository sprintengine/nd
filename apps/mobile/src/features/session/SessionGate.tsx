import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ActivityIndicator, StyleSheet, View } from "react-native";

import type { Session, SessionState } from "../../data/api/session.ts";
import { useApiClient } from "../../data/DataProvider.tsx";
import { color } from "../../theme/tokens.ts";
import { LoadFailed } from "../../ui/LoadFailed.tsx";
import { Logo } from "../../ui/Logo.tsx";
import { T } from "../../ui/T.tsx";

/**
 * Shows the app to a signed-in person. On the API, it first asks who is
 * signed in; someone signed out sees a plain placeholder until the sign-in
 * screens arrive. The mock is always signed in.
 */
export function SessionGate({ children }: { readonly children: ReactNode }) {
  const api = useApiClient();
  if (api === undefined) return children;
  return <Gate session={api.auth}>{children}</Gate>;
}

function Gate({ session, children }: { readonly session: Session; readonly children: ReactNode }) {
  const [state, setState] = useState<SessionState>(() => session.state());
  const [error, setError] = useState<unknown>(undefined);
  const retry = useCallback(() => {
    setError(undefined);
    session.refresh().then(setState, setError);
  }, [session]);
  useEffect(() => session.subscribe(setState), [session]);
  useEffect(() => {
    session.refresh().then(setState, setError);
  }, [session]);

  if (state.status === "signed-in") return children;
  return (
    <View style={styles.page} testID={`session-${state.status}`}>
      {state.status === "signed-out" ? (
        <View style={styles.signedOut}>
          <Logo height={30} />
          <T v="s" center>
            Signing in comes with the next version of the app.
          </T>
        </View>
      ) : error === undefined ? (
        <ActivityIndicator color={color.fg2} />
      ) : (
        <LoadFailed error={error} onRetry={retry} />
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.bg, alignItems: "stretch", justifyContent: "center" },
  signedOut: { alignItems: "center", gap: 20, paddingHorizontal: 32 },
});
