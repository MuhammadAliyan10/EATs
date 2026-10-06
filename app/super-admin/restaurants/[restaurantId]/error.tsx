"use client";

export default function RestaurantManageError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <main className="mx-auto max-w-xl p-6">
    <section className="rounded-lg border border-amber-300 bg-amber-50 p-5 text-amber-950">
      <h1 className="font-semibold">Restaurant information is temporarily unavailable.</h1>
      <p className="mt-2 text-sm">The restaurant or billing data could not be retrieved. Please retry.</p>
      <button type="button" onClick={reset} className="mt-4 rounded-md bg-amber-950 px-4 py-2 text-sm font-medium text-white">Retry</button>
    </section>
  </main>;
}
