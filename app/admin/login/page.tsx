import { redirect } from "next/navigation";
import { PortalLogin } from "@/components/features/auth/portal-login";
import { checkStaffLoginEmail, loginStaff } from "@/server/actions/auth";
import { getSession, PORTAL_ROUTES } from "@/lib/auth/session";

export default async function AdminLoginPage() {
  const session = await getSession();
  if (session && session.role !== "customer") redirect(PORTAL_ROUTES[session.role]);
  return <PortalLogin kind="restaurant" checkEmail={checkStaffLoginEmail} login={loginStaff} />;
}
