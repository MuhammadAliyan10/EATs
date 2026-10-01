"use client";

import { Button } from "@/components/ui/button";

export default function CitiesError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <div className="mx-auto max-w-lg space-y-3 py-16 text-center"><h2 className="text-lg font-semibold">Cities could not load</h2><p className="text-sm text-muted-foreground">Retry the request. No city changes were assumed successful.</p><Button onClick={reset}>Try again</Button></div>;
}
