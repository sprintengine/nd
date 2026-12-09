import * as Linking from "expo-linking";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ActivityIndicator, KeyboardAvoidingView, Platform, StyleSheet, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";

import type { Session, SessionState } from "../../data/api/session.ts";
import { useApiClient } from "../../data/DataProvider.tsx";
import { color, pad } from "../../theme/tokens.ts";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Controls.tsx";
import { LoadFailed } from "../../ui/LoadFailed.tsx";
import { Logo } from "../../ui/Logo.tsx";
import { T } from "../../ui/T.tsx";
import { Tap } from "../../ui/Tap.tsx";

/**
 * Shows the app to a signed-in person. On the API, it first asks who is
 * signed in, and someone signed out signs in with a link sent to their email.
 * The mock is always signed in.
 */
export function SessionGate({ children }: { readonly children: ReactNode }) {
  const api = useApiClient();
  if (api === undefined) return children;
  return <Gate session={api.auth}>{children}</Gate>;
}

function Gate({ session, children }: { readonly session: Session; readonly children: ReactNode }) {
  const [state, setState] = useState<SessionState>(() => session.state());
  const [error, setError] = useState<unknown>(undefined);
  const [linkProblem, setLinkProblem] = useState<string | undefined>();
  const retry = useCallback(() => {
    setError(undefined);
    session.refresh().then(setState, setError);
  }, [session]);
  useEffect(() => session.subscribe(setState), [session]);
  useEffect(() => {
    session.refresh().then(setState, setError);
  }, [session]);

  // The link in a sign-in email opens the app, whether or not it was running.
  const url = Linking.useLinkingURL();
  useEffect(() => {
    if (url === null) return;
    session.openedLink(url).then(
      (next) => {
        if (next === undefined) return;
        setLinkProblem(undefined);
        setState(next);
      },
      (problem: unknown) => {
        setLinkProblem(messageOf(problem));
      },
    );
  }, [session, url]);

  if (state.status === "signed-in") return children;
  if (state.status === "signed-out") return <SignIn session={session} problem={linkProblem} />;
  return (
    <View style={styles.page} testID="session-unknown">
      {error === undefined ? (
        <ActivityIndicator color={color.fg2} />
      ) : (
        <LoadFailed error={error} onRetry={retry} />
      )}
    </View>
  );
}

const messageOf = (problem: unknown): string =>
  problem instanceof Error && problem.message !== ""
    ? problem.message
    : "Something went wrong. Try again.";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/**
 * Signing in with a link: the person gives their email, and the link that we
 * send opens the app signed in. A new email makes a new account, so there is
 * no separate step for signing up.
 */
function SignIn({
  session,
  problem,
}: {
  readonly session: Session;
  /** Why the last link that was opened did not sign the person in. */
  readonly problem: string | undefined;
}) {
  const insets = useSafeAreaInsets();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  const address = email.trim().toLowerCase();
  const valid = EMAIL.test(address);

  const send = (to: string) => {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    session.sendLink(to).then(
      () => {
        setSentTo(to);
        setBusy(false);
      },
      (error: unknown) => {
        setFailure(messageOf(error));
        setBusy(false);
      },
    );
  };
  const shown = failure ?? problem;

  return (
    <KeyboardAvoidingView
      style={styles.page}
      behavior={Platform.OS === "ios" ? "padding" : undefined}
      testID="session-signed-out"
    >
      <View style={[styles.signIn, { paddingTop: insets.top + 24 }]}>
        <Logo height={24} />
        {sentTo === undefined ? (
          <View style={styles.block}>
            <T v="xl" accessibilityRole="header">
              What's your email?
            </T>
            <T v="s">We'll send you a link that signs you in. There's no password.</T>
            <Field
              value={email}
              onChange={setEmail}
              placeholder="Email"
              maxLength={254}
              email
              onSubmit={() => {
                if (valid) send(address);
              }}
            />
            {shown === undefined ? null : (
              <T v="s" tone="bad" testID="sign-in-problem">
                {shown}
              </T>
            )}
            <Button
              label="Email me a link"
              disabled={!valid}
              busy={busy}
              onPress={() => {
                send(address);
              }}
            />
          </View>
        ) : (
          <View style={styles.block}>
            <T v="xl" accessibilityRole="header">
              Check your email
            </T>
            <T v="s">
              We sent a link to {sentTo}. Open it on this phone to sign in. It works for 15 minutes.
            </T>
            {shown === undefined ? null : (
              <T v="s" tone="bad" testID="sign-in-problem">
                {shown}
              </T>
            )}
            <Button
              kind="fill"
              label="Send it again"
              busy={busy}
              onPress={() => {
                send(sentTo);
              }}
            />
            <Tap
              accessibilityRole="button"
              testID="Use a different email"
              onPress={() => {
                setSentTo(undefined);
                setFailure(undefined);
              }}
              style={styles.other}
            >
              <T v="s" tone="fg">
                Use a different email
              </T>
            </Tap>
          </View>
        )}
      </View>
    </KeyboardAvoidingView>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.bg, alignItems: "stretch", justifyContent: "center" },
  signIn: { flex: 1, paddingHorizontal: pad },
  block: { marginTop: 56, gap: 16 },
  other: { alignSelf: "center", paddingVertical: 12, paddingHorizontal: 16 },
});
