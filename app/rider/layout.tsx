// app/rider/layout.tsx
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { Bike } from "lucide-react";
import { StaffSignOutButton } from "@/components/auth/staff-signout-button";
import type { Metadata } from "next";

export const metadata: Metadata = { robots: { index: false, follow: false } };

export default async function RiderLayout({ children }: { children: React.ReactNode }) {
  const session = await verifySessionOrRedirect(["rider", "admin"]);

  return (
    <div className="min-h-screen bg-background">
      <header className="flex h-14 items-center justify-between border-b px-6 bg-card">
        <div className="flex items-center gap-3">
          <div className="h-7 w-7 bg-blue-600 flex items-center justify-center">
            <Bike className="w-4 h-4 text-white" />
          </div>
          <div>
            <p className="text-sm font-bold leading-tight">Classy Crave Delivery</p>
            <p className="text-[10px] text-muted-foreground">Rider · {session.name}</p>
          </div>
        </div>
        <StaffSignOutButton />
      </header>
      <main className="p-4 max-w-md mx-auto">{children}</main>
    </div>
  );
}
