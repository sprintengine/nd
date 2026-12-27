import { Redirect } from "expo-router";

import { useClient } from "../../data/DataProvider.tsx";
import { SignIn } from "../../features/session/SessionGate.tsx";

/** A session that says every email was sent. */
const session = { sendLink: () => Promise.resolve() };

/**
 * `nightdock://demo/sign-in`: the page that a signed-out person sees. The
 * demo person is always signed in, so the screenshot walk opens it here.
 */
export default function DemoSignIn() {
  const { demo } = useClient();
  if (demo === undefined) return <Redirect href="/" />;
  return <SignIn session={session} problem={undefined} />;
}
