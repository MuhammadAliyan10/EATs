"use client";

import { Button } from "@/components/ui/button";

export default function RestaurantDirectoryError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="mx-auto flex min-h-[50svh] max-w-xl flex-col items-center justify-center px-6 text-center">
    <h1 className="text-xl font-bold">Restaurants couldn’t load</h1>
    <p className="mt-2 text-sm text-muted-foreground">Check your connection and try again.</p>
    <Button type="button" onClick={reset} className="mt-4">Try again</Button>
  </main>;
}
