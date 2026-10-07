import { getSession } from "@/lib/auth/session";
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { AdminLayoutClient } from "./AdminLayoutClient";
import { cookies, headers } from "next/headers";
import type { Metadata } from "next";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function AdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const requestPath = (await headers()).get("x-eats-request-pathname");
  const session = requestPath === "/admin/login"
    ? await getSession()
    : await verifySessionOrRedirect(["admin", "manager"]);
  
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
