// app/waiter/layout.tsx
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { UtensilsCrossed } from "lucide-react";
import { StaffSignOutButton } from "@/components/auth/staff-signout-button";
import type { Metadata } from "next";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function WaiterLayout({ children }: { children: React.ReactNode }) {
  const session = await verifySessionOrRedirect(["waiter", "admin"]);

  return (
    <div className="min-h-screen bg-background flex flex-col">
      {/* Slim header */}
      <header className="flex h-11 items-center justify-between border-b px-4 bg-card shrink-0">
        <div className="flex items-center gap-2">
          <UtensilsCrossed className="w-4 h-4 text-primary" />
          <span className="text-sm font-black tracking-tight">Floor Map</span>
          <span className="text-xs text-muted-foreground">·</span>
          <span className="text-xs font-semibold text-muted-foreground">{session.name}</span>
        </div>
        <StaffSignOutButton />
      </header>
      {/* Full-width content — no max-width constraint */}
      <main className="flex-1 p-3 sm:p-4 overflow-auto">{children}</main>
    </div>
  );
}
