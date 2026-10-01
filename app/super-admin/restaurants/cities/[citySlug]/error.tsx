"use client";

import { Button } from "@/components/ui/button";

export default function CityError({ reset }: { error: Error & { digest?: string }; reset: () => void }) { return <div className="mx-auto max-w-lg space-y-3 py-16 text-center"><h2 className="text-lg font-semibold">City details could not load</h2><p className="text-sm text-muted-foreground">Retry to reload the latest assignment and readiness data.</p><Button onClick={reset}>Try again</Button></div>; }
