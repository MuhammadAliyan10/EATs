"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { SuperAdminSidebar } from "@/components/features/super-admin/super-admin-sidebar";
import type { SessionPayload } from "@/lib/auth/session";
import { SessionProvider } from "@/lib/auth/session-context";

export function SuperAdminLayoutClient({
  children,
  session,
  defaultOpen = true,
}: {
  children: React.ReactNode;
  session: SessionPayload | null;
  defaultOpen?: boolean;
}) {
  const pathname = usePathname();

  useEffect(() => {
    document.body.classList.add("admin-theme");
    return () => {
      document.body.classList.remove("admin-theme");
    };
  }, []);

  return (
    <SessionProvider session={session}>
      <SidebarProvider defaultOpen={defaultOpen}>
        <div className="admin-theme super-admin-theme flex w-full min-h-screen">
          <SuperAdminSidebar session={session} />
          <main className="flex-1 flex flex-col min-h-screen bg-background w-full overflow-hidden">
            <header className="md:hidden flex h-14 items-center border-b bg-muted/20 px-4 shrink-0">
              <SidebarTrigger />
            </header>
            <div className="flex-1 p-4 sm:p-6 md:px-8 overflow-y-auto">
              {children}
            </div>
          </main>
        </div>
      </SidebarProvider>
    </SessionProvider>
  );
}
