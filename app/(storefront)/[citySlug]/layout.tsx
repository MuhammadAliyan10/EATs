import React from "react";
import { CityNavbar } from "@/components/storefront/layout/CityNavbar";
import { MobileBottomNav } from "@/components/storefront/layout/MobileBottomNav";

export default async function CityLayout({
  children,
  params,
}: {
  children: React.ReactNode;
  params: Promise<{ citySlug: string }>;
}) {
  const { citySlug } = await params;
  return (
    <div className="flex flex-col min-h-screen">
      <CityNavbar citySlug={citySlug} />
      <main className="flex-1 flex flex-col">
        {children}
      </main>
      <MobileBottomNav citySlug={citySlug} />
    </div>
  );
}
