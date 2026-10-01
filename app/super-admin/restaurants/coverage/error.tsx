"use client";

import { useEffect } from "react";
import { AlertTriangle, RefreshCw } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function CoverageError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error("Super Admin Coverage failed to render", error); }, [error]);
  return <div role="alert" className="mx-auto flex max-w-xl flex-col items-start gap-3 border bg-card p-5"><AlertTriangle className="size-5 text-destructive" /><div><h2 className="font-semibold">Coverage could not be opened</h2><p className="text-sm text-muted-foreground">The rest of Super Admin is still available. Retry this page to load the map again.</p></div><Button onClick={reset}><RefreshCw className="mr-2 size-4" />Retry</Button></div>;
}
