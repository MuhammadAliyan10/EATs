import { notFound } from "next/navigation";
import { TrackingDetail } from "@/components/storefront/tracking/tracking-detail";
import { getOrderTrackingStatus } from "@/server/actions/tracking";

export default async function TrackingDetailPage({
  params,
}: {
  params: Promise<{ citySlug: string; trackingToken: string }>;
}) {
  const { citySlug, trackingToken } = await params;
  const result = await getOrderTrackingStatus(trackingToken);
  if (!result.success || result.data.citySlug !== citySlug) notFound();
  return <TrackingDetail initialOrder={result.data} />;
}
