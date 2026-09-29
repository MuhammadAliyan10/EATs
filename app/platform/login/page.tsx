import { PortalLogin } from "@/components/features/auth/portal-login";
import { loginPlatformAdmin } from "@/server/actions/auth";

export default function PlatformLoginPage() {
  return <PortalLogin kind="platform" login={loginPlatformAdmin} />;
}
