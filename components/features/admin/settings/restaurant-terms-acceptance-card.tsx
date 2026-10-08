"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { acceptRestaurantPartnerTerms } from "@/server/actions/legal-acceptance";

type AcceptanceData = Awaited<ReturnType<typeof import("@/server/actions/legal-acceptance").getRestaurantPartnerTermsAcceptance>>;

export function RestaurantTermsAcceptanceCard({ data }: { data: AcceptanceData }) {
  const [accepted, setAccepted] = useState(Boolean(data?.acceptance));
  const [pending, startTransition] = useTransition();
  return <Card>
    <CardHeader><CardTitle>Restaurant Partner Terms</CardTitle><CardDescription>Review the terms that apply to your restaurant’s use of Eats.</CardDescription></CardHeader>
    <CardContent className="space-y-3">
      {data?.published ? data.acceptance ? <p className="text-sm text-muted-foreground">Accepted version {data.acceptance.version} by {data.acceptance.acceptedBy} on {new Date(data.acceptance.acceptedAt).toLocaleString()}.</p> : <>
        <p className="text-sm text-amber-900">The current Partner Terms need to be accepted by a restaurant administrator before commercial continuation.</p>
        <label className="flex items-start gap-2 text-sm leading-5"><input type="checkbox" className="mt-1 size-4 accent-primary" checked={accepted} onChange={(event) => setAccepted(event.target.checked)} /><span>I have authority to accept the <Link href="/legal/restaurant-terms" className="text-primary underline">Restaurant Partner Terms</Link> for this restaurant.</span></label>
        <Button disabled={!accepted || pending} onClick={() => startTransition(async () => { const result = await acceptRestaurantPartnerTerms(); if (!result.success) { toast.error(result.error); return; } toast.success("Partner Terms acceptance recorded."); window.location.reload(); })}>{pending ? "Saving…" : "Accept Partner Terms"}</Button>
      </> : <div role="status" className="rounded-md border border-amber-300 bg-amber-50 p-3 text-sm leading-6 text-amber-950">The Partner Terms are currently a review draft and are not effective. Acceptance will be requested when a reviewed version is published. <Link href="/legal/restaurant-terms" className="font-medium underline underline-offset-2">Read the draft</Link>.</div>}
    </CardContent>
  </Card>;
}
