import { Redirect } from "expo-router";

/**
 * `nightdock://signed-in`: where the link in a sign-in email lands. The
 * session gate has already kept the session that the link carried by the time
 * this shows, so it only goes home.
 */
export default function SignedIn() {
  return <Redirect href="/" />;
}
