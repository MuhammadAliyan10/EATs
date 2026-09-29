import { PortalLogin } from "@/components/features/auth/portal-login";
import { loginStaff } from "@/server/actions/auth";

export default function AdminLoginPage() {
  return <PortalLogin kind="restaurant" login={loginStaff} />;
}
