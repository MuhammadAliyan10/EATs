import { redirect } from "next/navigation";
import { PortalLogin } from "@/components/features/auth/portal-login";
import { checkPlatformLoginEmail, loginPlatformAdmin } from "@/server/actions/auth";
import { getSession, PORTAL_ROUTES } from "@/lib/auth/session";

export default async function PlatformLoginPage() {
  const session = await getSession();
  if (session && session.role !== "customer") redirect(PORTAL_ROUTES[session.role]);
  return <PortalLogin kind="platform" checkEmail={checkPlatformLoginEmail} login={loginPlatformAdmin} />;
}
