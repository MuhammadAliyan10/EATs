"use client";

import { Button } from "@/components/ui/button";

export default function ReadinessReviewError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div role="alert" className="rounded-lg border border-destructive/30 p-6"><h2 className="font-semibold">Restaurant review is unavailable</h2><p className="mt-1 text-sm text-muted-foreground">We couldn’t verify this tenant’s current setup. Try again before taking a launch action.</p><Button className="mt-4" variant="outline" onClick={reset}>Try again</Button></div>;
}
