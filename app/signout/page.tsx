import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { destroySession, SESSION_COOKIE } from "@/lib/auth-server";
import { safeRelativeReturnPath } from "@/lib/safe-return-path";

export const dynamic = "force-dynamic";

export default async function SignOutPage({
  searchParams,
}: {
  searchParams: Promise<{ return_to?: string }>;
}) {
  const returnTo = safeRelativeReturnPath((await searchParams).return_to || "/");
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE)?.value;
  if (token) {
    await destroySession(token);
    try {
      cookieStore.delete(SESSION_COOKIE);
    } catch {
      // Server components may be forbidden from mutating cookies; the
      // destroyed session row already invalidates the token, so the stale
      // cookie is harmless.
    }
  }
  redirect(returnTo);
}
