"use client";

import { useQuery } from "@tanstack/react-query";
import { getCoverageData } from "@/server/actions/super-admin/coverage";
import { PageHeader } from "@/components/shared/page-header";
import { Skeleton } from "@/components/ui/skeleton";
import dynamic from "next/dynamic";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Map, Zap, EyeOff } from "lucide-react";

// Dynamically import the map to prevent SSR issues with Leaflet
const DynamicCoverageMap = dynamic(() => import("./coverage-map"), {
  ssr: false,
  loading: () => <Skeleton className="h-[600px] w-full rounded-xl" />
});

export function CoverageClient() {
  const { data: restaurants = [], isLoading } = useQuery({
    queryKey: ["super-admin", "coverage"],
    queryFn: () => getCoverageData(),
    staleTime: 5 * 60 * 1000,
  });

  if (isLoading) {
    return <CoverageSkeleton />;
  }

  const activeCount = restaurants.filter(r => r.isActive).length;
  const inactiveCount = restaurants.length - activeCount;

  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Geospatial Coverage" 
        description="Visualize platform delivery zones and tenant density."
      />

      <div className="grid gap-4 md:grid-cols-3">
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Mapped Tenants</CardTitle>
            <Map className="h-4 w-4 text-zinc-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold">{restaurants.length}</div>
            <p className="text-xs text-zinc-500 mt-1">Total geofenced points</p>
          </CardContent>
        </Card>
        
        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Active Zones</CardTitle>
            <Zap className="h-4 w-4 text-orange-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-orange-600">{activeCount}</div>
            <p className="text-xs text-zinc-500 mt-1">Live delivery radii</p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
            <CardTitle className="text-sm font-medium">Dark Stores</CardTitle>
            <EyeOff className="h-4 w-4 text-zinc-500" />
          </CardHeader>
          <CardContent>
            <div className="text-2xl font-bold text-zinc-600">{inactiveCount}</div>
            <p className="text-xs text-zinc-500 mt-1">Inactive delivery radii (dashed)</p>
          </CardContent>
        </Card>
      </div>

      <div className="relative">
        <DynamicCoverageMap restaurants={restaurants} />
      </div>
    </div>
  );
}

function CoverageSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="grid gap-4 md:grid-cols-3">
        {[1, 2, 3].map(i => (
          <Card key={i}>
            <CardHeader className="pb-2"><Skeleton className="h-4 w-32" /></CardHeader>
            <CardContent><Skeleton className="h-8 w-24 mb-2" /><Skeleton className="h-3 w-40" /></CardContent>
          </Card>
        ))}
      </div>
      <Skeleton className="h-[600px] w-full rounded-xl" />
    </div>
  );
}
