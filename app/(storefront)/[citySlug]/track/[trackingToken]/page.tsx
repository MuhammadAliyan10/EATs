import { notFound } from "next/navigation";
import Link from "next/link";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { TrackingDetail } from "@/components/storefront/tracking/tracking-detail";
import { getOrderTrackingStatus } from "@/server/actions/tracking";

export default async function TrackingDetailPage({
  params,
}: {
  params: Promise<{ citySlug: string; trackingToken: string }>;
}) {
  const { citySlug, trackingToken } = await params;
  const result = await getOrderTrackingStatus(trackingToken);
  if (!result.success) {
    if (result.code === "not_found") notFound();

    return (
      <main className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col justify-center px-4 py-10">
        <Alert>
          <AlertTitle>We couldn&apos;t load this order right now</AlertTitle>
          <AlertDescription>{result.error}</AlertDescription>
        </Alert>
        <div className="mt-4 flex gap-3">
          <Button asChild><a href={`/${citySlug}/track/${encodeURIComponent(trackingToken)}`}>Try again</a></Button>
          <Button asChild variant="outline"><Link href={`/${citySlug}/track`}>Recent orders</Link></Button>
        </div>
      </main>
    );
  }
  if (result.data.citySlug !== citySlug) notFound();
  return <TrackingDetail initialOrder={result.data} />;
}
