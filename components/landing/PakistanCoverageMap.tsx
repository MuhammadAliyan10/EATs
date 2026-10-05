"use client";

import { useEffect, useMemo, useState } from "react";
import { feature as topojsonFeature } from "topojson-client";
import type { FeatureCollection, Geometry } from "geojson";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { ChoroplethChart, ChoroplethFeatureComponent, ChoroplethTooltip } from "@/components/charts/choropleth";
import { Button } from "@/components/ui/button";
import { createCoverageIndex, getCoverageActivation, getCoverageRegionInfo, coverageCityHref, type CoverageCity, type CoverageRegion } from "@/lib/storefront/pakistan-coverage";
import pakistanRegions from "@/data/pakistan-tehsil-regions.json";

interface PakistanTehsilTopology {
  type: "Topology";
  objects: { PAKADM3gbOpen: { type: "GeometryCollection"; geometries: readonly unknown[] } };
  arcs: readonly unknown[];
  transform?: { scale: [number, number]; translate: [number, number] };
}

interface TehsilProperties {
  id: string;
  name: string;
}

interface TehsilFeature {
  id?: string | number;
  properties?: Partial<TehsilProperties>;
}

const regionLabels: CoverageRegion[] = pakistanRegions;

function humanize(value: string) {
  return value.toLocaleLowerCase().replace(/\b\p{L}/gu, (letter) => letter.toLocaleUpperCase());
}

export default function PakistanCoverageMap({ cities }: { cities: CoverageCity[] }) {
  const router = useRouter();
  const [data, setData] = useState<FeatureCollection<Geometry, { id?: string; name?: string }> | null>(null);
  const [failed, setFailed] = useState(false);
  const [selected, setSelected] = useState<{ city: CoverageCity; name: string } | null>(null);
  const [mapScaleMultiplier, setMapScaleMultiplier] = useState(26);
  const index = useMemo(() => createCoverageIndex(cities, regionLabels), [cities]);

  useEffect(() => {
    const mobileViewport = window.matchMedia("(max-width: 767px)");
    const updateMapScale = () => setMapScaleMultiplier(mobileViewport.matches ? 18 : 26);
    updateMapScale();
    mobileViewport.addEventListener("change", updateMapScale);
    return () => mobileViewport.removeEventListener("change", updateMapScale);
  }, []);

  useEffect(() => {
    const abort = new AbortController();
    async function load() {
      try {
        const response = await fetch("/data/pakistan-tehsils.topo.json", { signal: abort.signal, cache: "force-cache" });
        if (!response.ok) throw new Error(`Boundary request failed (${response.status})`);
        const topology = await response.json() as PakistanTehsilTopology;
        const object = topology.objects.PAKADM3gbOpen;
        if (!object || object.type !== "GeometryCollection") throw new Error("Tehsil boundary object is missing");
        const collection = topojsonFeature(topology, object);
        if (collection.type !== "FeatureCollection") throw new Error("Tehsil boundary data is invalid");
        const features = collection.features.map((item) => {
          const id = item.properties?.id;
          const name = item.properties?.name;
          return { ...item, properties: { id: typeof id === "string" ? id : typeof item.id === "string" ? item.id : undefined, name: typeof name === "string" ? name : "Unknown tehsil" } };
        });
        setData({ type: "FeatureCollection", features });
      } catch (error) {
        if (abort.signal.aborted) return;
        console.error("[landing coverage] Pakistan tehsil map failed to load", error);
        setFailed(true);
      }
    }
    void load();
    return () => abort.abort();
  }, []);

  useEffect(() => {
    if (process.env.NODE_ENV !== "development" || !data || index.unmatchedCities.length === 0) return;
    console.warn("[landing coverage] Active cities missing a valid tehsil map assignment:", index.unmatchedCities.map((city) => city.slug));
  }, [data, index.unmatchedCities]);

  const getFeatureColor = (feature: { properties?: { id?: string | number }; id?: string | number }) => getCoverageRegionInfo(index, feature.properties?.id ?? feature.id, "").city ? "var(--primary)" : "var(--background)";
  const getFeatureHoverColor = (feature: { properties?: { id?: string | number }; id?: string | number }) => getCoverageRegionInfo(index, feature.properties?.id ?? feature.id, "").city ? "var(--primary)" : "var(--muted)";
  const getFeatureName = (feature: TehsilFeature) => humanize(feature.properties?.name ?? "Pakistan region");
  const selectFeature = (feature: TehsilFeature) => {
    const name = getFeatureName(feature);
    const city = getCoverageRegionInfo(index, feature.properties?.id ?? feature.id, name).city;
    setSelected(city ? { city, name } : null);
  };
  const activateFeature = (feature: TehsilFeature, _index: number, pointerType: string) => {
    const activation = getCoverageActivation(index, feature.properties?.id ?? feature.id, pointerType);
    if (!activation.city) return;
    if (!activation.href) { selectFeature(feature); return; }
    router.push(activation.href);
  };

  if (failed) return <MapLoadFallback cities={cities} />;
  if (!data) return <div aria-label="Loading Pakistan map" className="aspect-[1/0.82] animate-pulse rounded-xl bg-muted/50" />;

  return (
    <div>
      <div className="mx-auto h-[70vh] min-h-[28rem] max-h-[50rem] w-full">
        <ChoroplethChart data={data} center={[69.3, 30.5]} aspectRatio="auto" className="h-full w-full" scaleMultiplier={mapScaleMultiplier} fitScaleToHeight fitScaleToHeightRatio={0.36} translateXOffsetRatio={-0.025} animationDuration={180}>
          <ChoroplethFeatureComponent
            getFeatureColor={getFeatureColor}
            getFeatureHoverColor={getFeatureHoverColor}
            stroke="color-mix(in oklch, var(--foreground) 40%, var(--background))"
            strokeWidth={1.1}
            onFeaturePointerDown={(feature) => selectFeature(feature as TehsilFeature)}
            onFeatureActivate={(feature, featureIndex, pointerType) => activateFeature(feature as TehsilFeature, featureIndex, pointerType)}
          />
          <ChoroplethTooltip
            getFeatureName={(feature) => getFeatureName(feature as TehsilFeature)}
            content={({ feature }) => {
              const info = getCoverageRegionInfo(index, (feature as TehsilFeature).properties?.id ?? (feature as TehsilFeature).id, getFeatureName(feature as TehsilFeature));
              return <div className="min-w-40 px-3 py-2 text-left"><p className="text-sm font-semibold text-foreground">{info.title}</p><p className="mt-0.5 text-xs text-muted-foreground">{info.status}</p></div>;
            }}
            backgroundColor="var(--background)"
            panelStyle={{ backgroundColor: "var(--background)", color: "var(--foreground)", border: "1px solid var(--border)", boxShadow: "var(--shadow-md)" }}
          />
        </ChoroplethChart>
      </div>
      <div className="mt-2 flex items-center justify-center gap-2 text-xs text-muted-foreground"><span className="size-3 rounded-sm bg-primary" aria-hidden="true" /> Eats is available <span className="ml-3 size-3 rounded-sm border border-border bg-background" aria-hidden="true" /> Not available</div>
      {selected ? <div className="mx-auto mt-4 flex max-w-lg items-center justify-between gap-3 rounded-xl border border-primary/20 bg-primary/5 p-3"><div className="min-w-0"><p className="truncate text-sm font-semibold text-foreground">{selected.city.name}</p><p className="text-xs text-muted-foreground">Eats is available</p></div><Button size="sm" className="shrink-0 !text-white" onClick={() => router.push(coverageCityHref(selected.city.slug))}>Explore city <ArrowRight className="ml-1 size-4 text-white" /></Button></div> : null}
    </div>
  );
}

function MapLoadFallback({ cities }: { cities: CoverageCity[] }) {
  return <div role="status" className="flex aspect-[1/0.82] flex-col items-center justify-center rounded-xl bg-muted/40 p-6 text-center"><p className="font-semibold text-foreground">Map preview is temporarily unavailable.</p><p className="mt-1 text-sm text-muted-foreground">You can still open any available city below.</p><ul className="mt-4 flex flex-wrap justify-center gap-2">{cities.slice(0, 4).map((city) => <li key={city.slug}><Button asChild variant="outline" size="sm"><Link href={coverageCityHref(city.slug)}>{city.name}</Link></Button></li>)}</ul></div>;
}
