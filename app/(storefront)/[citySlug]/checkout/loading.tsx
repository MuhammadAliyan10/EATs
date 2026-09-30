import { Skeleton } from "@/components/ui/skeleton";

export default function CheckoutLoading() {
  return (
    <main
      aria-label="Loading checkout"
      className="mx-auto w-full max-w-2xl space-y-7 px-4 py-5 sm:px-6"
    >
      <Skeleton className="h-8 w-40" />
      <section className="space-y-3" aria-label="Loading your order">
        <Skeleton className="h-5 w-32" />
        <Skeleton className="h-24 w-full rounded-xl" />
      </section>
      <section className="space-y-3" aria-label="Loading checkout details">
        <Skeleton className="h-5 w-36" />
        <Skeleton className="h-11 w-full rounded-lg" />
        <Skeleton className="h-11 w-full rounded-lg" />
      </section>
      <Skeleton className="h-36 w-full rounded-xl" />
    </main>
  );
}
