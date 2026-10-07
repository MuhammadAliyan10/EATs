"use client";

import { useEffect } from "react";
import { AlertTriangle } from "lucide-react";
import { Button } from "@/components/ui/button";

export default function DashboardError({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    console.error("Admin dashboard failed to load.", { digest: error.digest });
  }, [error]);

  return (
    <div className="flex min-h-[50vh] items-center justify-center p-6">
      <div className="max-w-md space-y-3 text-center">
        <AlertTriangle className="mx-auto h-9 w-9 text-amber-600" />
        <h1 className="text-xl font-bold">Dashboard couldn’t load</h1>
        <p className="text-sm text-muted-foreground">Your data is safe. Try loading the dashboard again.</p>
        <Button onClick={reset}>Try again</Button>
      </div>
    </div>
  );
}
