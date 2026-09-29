// lib/auth/verify-session.ts
/**
 * DB-side session verification for instant revocation.
 * Call this at the top of every portal layout.tsx (Server Component).
 * NOT run in middleware (edge DB restriction).
 */
import { redirect } from "next/navigation";
import { getSession, type UserRole } from "./session";

export async function verifySessionOrRedirect(
  allowedRoles: UserRole[],
  loginPath = "/admin/login"
): Promise<import("./session").SessionPayload> {
  const session = await getSession();

  if (!session) {
    redirect(`${loginPath}?clear_session=1`);
  }

  if (!allowedRoles.includes(session.role)) {
    redirect(loginPath);
  }

  return session;
}
