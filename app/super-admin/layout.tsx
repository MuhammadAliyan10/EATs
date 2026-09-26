import { getSession } from "@/lib/auth/session";
import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { SuperAdminLayoutClient } from "./SuperAdminLayoutClient";

export default async function SuperAdminLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const session = await getSession();

  // Strict God Mode Verification
  if (!session || session.role !== "admin" || session.restaurantId !== null) {
    redirect("/admin/login");
  }

  const cookieStore = await cookies();
  const sidebarState = cookieStore.get("sidebar_state")?.value;
  const defaultOpen = sidebarState ? sidebarState === "true" : true;

  return (
    <SuperAdminLayoutClient session={session} defaultOpen={defaultOpen}>
      {children}
    </SuperAdminLayoutClient>
  );
}
