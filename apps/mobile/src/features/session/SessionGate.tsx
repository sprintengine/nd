import * as Linking from "expo-linking";
import { type ReactNode, useCallback, useEffect, useState } from "react";
import { ActivityIndicator, Platform, StyleSheet, View } from "react-native";

import type { Session, SessionState } from "../../data/api/session.ts";
import { useApiClient } from "../../data/DataProvider.tsx";
import { color, pad } from "../../theme/tokens.ts";
import { Button } from "../../ui/Button.tsx";
import { Field } from "../../ui/Controls.tsx";
import { useBreath, Wash } from "../../ui/Lamp.tsx";
import { LoadState } from "../../ui/LoadState.tsx";
import { Logo } from "../../ui/Logo.tsx";
import { Notice } from "../../ui/Notice.tsx";
import { Screen } from "../../ui/Screen.tsx";
import { Span, T } from "../../ui/T.tsx";
import { useToast } from "../../ui/Toast.tsx";
import { ScaledZappi } from "../journey2/ScaledZappi.tsx";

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
        <LoadState error={error} onRetry={retry} />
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
export function SignIn({
  session,
  problem,
}: {
  readonly session: Pick<Session, "sendLink">;
  /** Why the last link that was opened did not sign the person in. */
  readonly problem: string | undefined;
}) {
  const toast = useToast();
  const glow = useBreath("green");
  const mailApp = useMailApp();
  const [email, setEmail] = useState("");
  const [sentTo, setSentTo] = useState<string | undefined>();
  const [busy, setBusy] = useState(false);
  const [failure, setFailure] = useState<string | undefined>();
  const address = email.trim().toLowerCase();

  const send = (to: string) => {
    if (busy) return;
    setBusy(true);
    setFailure(undefined);
    session.sendLink(to).then(
      () => {
        if (sentTo !== undefined) toast("Sent again", "check");
        setSentTo(to);
        setBusy(false);
      },
      (error: unknown) => {
        setFailure(messageOf(error));
        setBusy(false);
      },
    );
  };
  const submit = () => {
    if (EMAIL.test(address)) send(address);
    else setFailure("Enter your full email address");
  };
  // Under the field stands what is wrong with it; a card says the rest.
  const notice = sentTo === undefined ? (failure === undefined ? problem : undefined) : failure;

  return (
    <Screen black testID="session-signed-out">
      <Wash light="green" strength={glow} />
      <View style={styles.logo}>
        <Logo height={26} />
      </View>
      <View style={styles.block}>
        <View style={styles.words}>
          <T v="xl" accessibilityRole="header">
            {sentTo === undefined ? "Sign in or join" : "Check your email"}
          </T>
          {sentTo === undefined ? (
            <T tone="fg2">We'll email you a link. No password.</T>
          ) : (
            <T tone="fg2">
              We sent a link to{" "}
              <Span tone="fg" w="medium">
                {sentTo}
              </Span>
              .{"\n"}Open it on this phone within 15 minutes.
            </T>
          )}
        </View>
        {sentTo === undefined ? (
          <Field
            label="Email"
            value={email}
            onChange={(text) => {
              setEmail(text);
              setFailure(undefined);
            }}
            placeholder="you@example.com"
            maxLength={254}
            kind="email"
            error={failure}
            onSubmit={submit}
          />
        ) : null}
        {notice === undefined ? null : (
          <Notice tone="bad" style={styles.problem} testID="sign-in-problem">
            {notice}
          </Notice>
        )}
        {sentTo === undefined ? (
          <Button label="Email me a link" busy={busy} onPress={submit} />
        ) : (
          <View style={styles.buttons}>
            {mailApp ? (
              <Button
                label="Open email app"
                onPress={() => {
                  Linking.openURL(MAIL_APP).catch(() => {
                    toast("Open your email app to find the link", "mail");
                  });
                }}
              />
            ) : null}
            <Button
              kind="fill"
              label="Send it again"
              busy={busy}
              onPress={() => {
                send(sentTo);
              }}
            />
            <Button
              kind="ghost"
              label="Use a different email"
              onPress={() => {
                setSentTo(undefined);
                setFailure(undefined);
              }}
            />
          </View>
        )}
      </View>
      <View style={styles.charger}>
        <ScaledZappi model="glo" finish="black" state="available" width={160} lamp={glow} />
      </View>
    </Screen>
  );
}

/** Opens the iPhone's Mail app at its inbox. Android has no address for this. */
const MAIL_APP = "message://";

/** Whether the phone can open its email app for the person. */
function useMailApp(): boolean {
  const [there, setThere] = useState(false);
  useEffect(() => {
    if (Platform.OS !== "ios") return;
    Linking.canOpenURL(MAIL_APP).then(setThere, () => undefined);
  }, []);
  return there;
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: color.bg, justifyContent: "center" },
  logo: { paddingTop: 20, paddingHorizontal: pad },
  block: { marginTop: 56, marginHorizontal: pad, gap: 20 },
  words: { gap: 8 },
  // The block has the margin already.
  problem: { marginHorizontal: 0 },
  buttons: { gap: 10, marginTop: 8 },
  // Low enough for its glow to end under the buttons.
  charger: { alignItems: "center", marginTop: 112 },
});
