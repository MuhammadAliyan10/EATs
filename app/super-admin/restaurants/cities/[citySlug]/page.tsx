import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { getCityDetail } from "@/server/actions/super-admin/cities";
import { CityDetailClient } from "../_components/city-detail-client";

export const metadata: Metadata = { title: "City Marketplace" };

export default async function CityDetailPage({ params }: { params: Promise<{ citySlug: string }> }) {
  const { citySlug } = await params;
  const data = await getCityDetail(citySlug);
  if (!data) notFound();
  return <CityDetailClient data={data} />;
}
