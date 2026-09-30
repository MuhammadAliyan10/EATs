import { TrackingHome } from "@/components/storefront/tracking/tracking-home";

export default async function TrackingHomePage({ params }: { params: Promise<{ citySlug: string }> }) {
  const { citySlug } = await params;
  return <TrackingHome citySlug={citySlug} />;
}
