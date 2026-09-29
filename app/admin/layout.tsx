import { getSession } from "@/lib/auth/session";
import { AdminLayoutClient } from "./AdminLayoutClient";
import { cookies } from "next/headers";

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();
  
  const cookieStore = await cookies();
  const sidebarState = cookieStore.get("sidebar_state")?.value;
  const defaultOpen = sidebarState ? sidebarState === "true" : true;
  const isImpersonating = Boolean(cookieStore.get("cc_impersonation_return")?.value);

  return (
    <AdminLayoutClient session={session} defaultOpen={defaultOpen} isImpersonating={isImpersonating}>
      {children}
    </AdminLayoutClient>
  );
}
