import type { Metadata } from "next";
import { verifySessionOrRedirect } from "@/lib/auth/verify-session";
import { getStoreStatus } from "@/server/actions/settings";
import { PageHeader } from "@/components/shared/page-header";
import { StoreStatusToggle } from "@/components/features/admin/dashboard/store-status-toggle";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Clock3, Store } from "lucide-react";
import Link from "next/link";

export const metadata: Metadata = {
  title: "Settings",
};

export const dynamic = "force-dynamic";

export default async function SettingsPage() {
  await verifySessionOrRedirect(["admin"]);
  const isStoreOpen = await getStoreStatus();

  return (
    <div className="space-y-6">
      <PageHeader
        heading="Store Settings"
        description="Manage whether customers can place orders and update your restaurant’s operating hours."
      />

      <div className="grid gap-6 lg:grid-cols-2">
        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Store className="h-5 w-5 text-emerald-600" />
              Store availability
            </CardTitle>
            <CardDescription>
              Control whether customers can place new orders. Closing the store disables checkout and rejects new order submissions.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <div className="flex flex-col justify-between gap-4 rounded-lg border bg-background p-4 sm:flex-row sm:items-center">
              <div className="space-y-1">
                <p className="text-sm font-medium">Accepting new orders</p>
                <p className="text-xs text-muted-foreground">Currently {isStoreOpen ? "open" : "closed"} for business.</p>
              </div>
              <StoreStatusToggle initialStatus={isStoreOpen} />
            </div>
          </CardContent>
        </Card>

        <Card className="border-border/60 shadow-sm">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-base">
              <Clock3 className="h-5 w-5 text-muted-foreground" />
              Business hours and profile
            </CardTitle>
            <CardDescription>
              Update the schedule customers see and the restaurant details shown on your storefront.
            </CardDescription>
          </CardHeader>
          <CardContent>
            <Button asChild variant="outline">
              <Link href="/admin/accounts/restaurant">Manage restaurant profile</Link>
            </Button>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
