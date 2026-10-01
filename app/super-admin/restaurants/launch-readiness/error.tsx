"use client";

import { Button } from "@/components/ui/button";

export default function LaunchReadinessError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div role="alert" className="rounded-lg border border-destructive/30 p-6"><h2 className="font-semibold">Launch readiness is unavailable</h2><p className="mt-1 text-sm text-muted-foreground">We couldn’t verify restaurant setup. No restaurant will be shown as ready until the data can be checked.</p><Button className="mt-4" variant="outline" onClick={reset}>Try again</Button></div>;
}
