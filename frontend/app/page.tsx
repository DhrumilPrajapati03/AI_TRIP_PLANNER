import { cookies } from "next/headers";
import { connection } from "next/server";
import { AuthGate } from "@/components/AuthGate";
import { Landing } from "@/components/landing/Landing";

// Neon Auth keeps the session in cookies with this prefix (see @neondatabase/auth).
const SESSION_COOKIE = "__Secure-neon-auth";

export default async function Home({ searchParams }: PageProps<"/">) {
  await connection();
  const [jar, params] = await Promise.all([cookies(), searchParams]);
  const maybeSignedIn = jar.getAll().some((cookie) => cookie.name.startsWith(SESSION_COOKIE));
  // Visitors without a session get the product page at once, with no account check or loading state.
  // A password reset link carries a token and always goes to the account screens.
  if (!maybeSignedIn && !params.token) return <Landing />;
  return <AuthGate />;
}
