"use client";

import { usePathname } from "next/navigation";
import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { exitImpersonation } from "@/server/actions/super-admin/users";
import { Button } from "@/components/ui/button";
import { toast } from "sonner";
import { SidebarProvider, SidebarTrigger } from "@/components/ui/sidebar";
import { AppSidebar } from "@/components/features/admin/app-sidebar";
import type { SessionPayload } from "@/lib/auth/session";
import { SessionProvider } from "@/lib/auth/session-context";
import { TenantProvider } from "@/components/providers/tenant-provider";

export function AdminLayoutClient({
  children,
  session,
  defaultOpen = true,
  isImpersonating = false,
}: {
  children: React.ReactNode;
  session: SessionPayload | null;
  defaultOpen?: boolean;
  isImpersonating?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const [isExiting, startExit] = useTransition();

  useEffect(() => {
    document.body.classList.add("admin-theme");
    return () => {
      document.body.classList.remove("admin-theme");
    };
  }, []);

  if (pathname === "/admin/login") {
    return <>{children}</>;
  }

  return (
    <SessionProvider session={session}>
      <TenantProvider restaurantId={session && session.role !== "super-admin" ? session.restaurantId : ""}>
        <SidebarProvider defaultOpen={defaultOpen}>
          <div className="admin-theme flex w-full min-h-screen">
            <AppSidebar session={session} />
            <main className="flex-1 flex flex-col min-h-screen bg-background w-full">
              <header className="md:hidden flex h-14 items-center border-b bg-muted/20 px-4 shrink-0">
                <SidebarTrigger />
              </header>
              {isImpersonating && (
                <div className="flex items-center justify-between gap-4 border-b border-amber-400/40 bg-amber-100 px-4 py-2 text-sm text-amber-950 dark:bg-amber-950 dark:text-amber-100">
                  <span>Support impersonation is active. Actions are performed as this restaurant administrator.</span>
                  <Button size="sm" variant="outline" disabled={isExiting} onClick={() => startExit(async () => {
                    try {
                      const result = await exitImpersonation();
                      router.replace(result.redirectTo);
                    } catch (error) {
                      toast.error(error instanceof Error ? error.message : "Could not end impersonation.");
                    }
                  })}>
                    {isExiting ? "Ending…" : "End session"}
                  </Button>
                </div>
              )}
              <div className="flex-1 p-4 sm:p-6 md:px-8 overflow-auto">
                {children}
              </div>
            </main>
          </div>
        </SidebarProvider>
      </TenantProvider>
    </SessionProvider>
  );
}
