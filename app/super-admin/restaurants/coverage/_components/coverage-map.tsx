"use client";

import { useEffect, useState } from "react";
import { Circle, MapContainer, Marker, Popup, TileLayer, useMap, useMapEvents } from "react-leaflet";
import L from "leaflet";
import "leaflet/dist/leaflet.css";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import type { getCoverageData } from "@/server/actions/super-admin/coverage";

type CoverageRestaurant = Awaited<ReturnType<typeof getCoverageData>>["restaurants"][number];
type MappableRestaurant = CoverageRestaurant & { latitude: number; longitude: number };

const MODEL_COLORS = { listing: "#0284c7", digital: "#7c3aed", commerce: "#ea580c" } as const;
const MODEL_LABELS = { listing: "Listing", digital: "Digital", commerce: "Full Commerce" } as const;

function markerIcon(restaurant: MappableRestaurant, selected: boolean) {
  const color = restaurant.active ? MODEL_COLORS[restaurant.type] : "#64748b";
  const indicator = restaurant.readinessStatus === "blocked" ? '<i style="position:absolute;right:-2px;top:-2px;width:10px;height:10px;border:2px solid white;border-radius:50%;background:#dc2626"></i>' : "";
  const label = restaurant.type === "listing" ? "L" : restaurant.type === "digital" ? "D" : "C";
  return L.divIcon({
    className: "coverage-map-marker",
    html: `<span style="position:relative;display:flex;align-items:center;justify-content:center;width:${selected ? 36 : 30}px;height:${selected ? 36 : 30}px;border:2px solid white;border-radius:50%;background:${selected ? "#111827" : color};box-shadow:0 1px 5px #0005;color:white;font:700 12px/1 system-ui">${label}${indicator}</span>`,
    iconSize: [selected ? 36 : 30, selected ? 36 : 30],
    iconAnchor: [selected ? 18 : 15, selected ? 18 : 15],
  });
}

function clusterIcon(count: number) {
  return L.divIcon({
    className: "coverage-map-cluster",
    html: `<span style="display:flex;align-items:center;justify-content:center;width:38px;height:38px;border:3px solid #fff;border-radius:50%;background:#1f2937;box-shadow:0 1px 6px #0005;color:#fff;font:700 12px/1 system-ui">${count}</span>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
  });
}

function MapFocus({ restaurants, selectedId, focusKey }: { restaurants: MappableRestaurant[]; selectedId: string | null; focusKey: string }) {
  const map = useMap();
  useEffect(() => {
    const selected = restaurants.find((restaurant) => restaurant.id === selectedId);
    if (selected) {
      map.setView([selected.latitude, selected.longitude], Math.max(map.getZoom(), 14), { animate: false });
      return;
    }
    if (restaurants.length === 1) {
      const restaurant = restaurants[0];
      map.setView([restaurant.latitude, restaurant.longitude], 13, { animate: false });
      return;
    }
    if (restaurants.length > 1) {
      const bounds = L.latLngBounds(restaurants.map((restaurant) => [restaurant.latitude, restaurant.longitude] as [number, number]));
      map.fitBounds(bounds, { padding: [36, 36], maxZoom: 13, animate: false });
    }
  }, [focusKey, map, restaurants, selectedId]);
  return null;
}

function CoverageMarkers({ restaurants, selectedId, onSelect, radiusRestaurant }: {
  restaurants: MappableRestaurant[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  radiusRestaurant: CoverageRestaurant | null;
}) {
  const map = useMap();
  const [, setViewVersion] = useState(0);
  useMapEvents({ moveend: () => setViewVersion((value) => value + 1), zoomend: () => setViewVersion((value) => value + 1) });

  const groups = (() => {
    const buckets = new Map<string, MappableRestaurant[]>();
    const cellSize = 56;
    restaurants.forEach((restaurant) => {
      const point = map.latLngToContainerPoint([restaurant.latitude, restaurant.longitude]);
      const key = `${Math.floor(point.x / cellSize)}:${Math.floor(point.y / cellSize)}`;
      const bucket = buckets.get(key) ?? [];
      bucket.push(restaurant);
      buckets.set(key, bucket);
    });
    return [...buckets.values()].map((items) => ({
      items,
      latitude: items.reduce((sum, item) => sum + item.latitude, 0) / items.length,
      longitude: items.reduce((sum, item) => sum + item.longitude, 0) / items.length,
    }));
  })();

  return <>
    {groups.map((group) => {
      if (group.items.length === 1) {
        const restaurant = group.items[0];
        const selected = restaurant.id === selectedId;
        return <Marker key={restaurant.id} position={[restaurant.latitude, restaurant.longitude]} icon={markerIcon(restaurant, selected)} title={`${restaurant.name}, ${restaurant.cityName ?? restaurant.citySlug}, ${restaurant.active ? "active" : "inactive"}, ${MODEL_LABELS[restaurant.type]}, ${restaurant.readinessStatus}`} alt={`Select ${restaurant.name}`} keyboard zIndexOffset={selected ? 1000 : 0} eventHandlers={{ click: () => onSelect(restaurant.id) }}>
          <Popup minWidth={230} maxWidth={270}>
            <div className="min-w-[220px] space-y-2 p-1 text-sm">
              <div className="font-semibold leading-tight">{restaurant.name}</div>
              <div className="text-xs text-slate-600">{restaurant.cityName ?? restaurant.citySlug} · {MODEL_LABELS[restaurant.type]}</div>
              <div className="flex flex-wrap gap-1 text-[11px]">
                <span className={`px-1.5 py-0.5 ${restaurant.active ? "bg-emerald-100 text-emerald-800" : "bg-slate-100 text-slate-700"}`}>{restaurant.active ? "Restaurant active" : "Restaurant inactive"}</span>
                <span className={`px-1.5 py-0.5 ${restaurant.readinessStatus === "blocked" ? "bg-red-100 text-red-800" : restaurant.readinessStatus === "warning" ? "bg-amber-100 text-amber-800" : "bg-emerald-100 text-emerald-800"}`}>{restaurant.readinessStatus === "blocked" ? "Blocked" : restaurant.readinessStatus === "warning" ? "Warnings" : "Ready"}</span>
              </div>
              <div className="text-xs text-slate-600">{[
                restaurant.capabilities.delivery && "Delivery",
                restaurant.capabilities.pickup && "Pickup",
                restaurant.capabilities.dineIn && "Dine-in",
              ].filter(Boolean).join(" · ") || "No ordering capability"}</div>
              <div className="text-xs text-slate-600">{restaurant.address?.trim() || "Address not provided"}</div>
              <div className="flex gap-2 pt-1"><Button asChild size="sm" className="!text-white"><Link href={`/super-admin/restaurants/${restaurant.id}?tab=profile`}>Manage</Link></Button>{restaurant.readinessStatus === "blocked" && <Button asChild size="sm" variant="outline"><Link href={`/super-admin/restaurants/${restaurant.id}/readiness`}>Readiness</Link></Button>}</div>
            </div>
          </Popup>
        </Marker>;
      }

      const bounds = L.latLngBounds(group.items.map((item) => [item.latitude, item.longitude] as [number, number]));
      return <Marker key={group.items.map((item) => item.id).sort().join(":")} position={[group.latitude, group.longitude]} icon={clusterIcon(group.items.length)} title={`${group.items.length} restaurants nearby`} alt={`Zoom to ${group.items.length} nearby restaurants`} keyboard eventHandlers={{ click: () => map.fitBounds(bounds, { padding: [40, 40], maxZoom: 16 }) }}>
        <Popup minWidth={190}><div className="space-y-2"><p className="font-semibold">{group.items.length} nearby restaurants</p><ul className="max-h-48 space-y-1 overflow-y-auto">{group.items.slice(0, 20).map((restaurant) => <li key={restaurant.id}><button className="text-left text-xs font-medium text-blue-700 underline" onClick={() => onSelect(restaurant.id)}>{restaurant.name} · {restaurant.cityName ?? restaurant.citySlug}</button></li>)}</ul>{group.items.length > 20 && <p className="text-xs text-slate-600">Zoom in to see the remaining locations.</p>}</div></Popup>
      </Marker>;
    })}
    {radiusRestaurant?.latitude !== null && radiusRestaurant?.latitude !== undefined && radiusRestaurant.longitude !== null && radiusRestaurant.deliveryRadiusKm !== null && <Circle center={[radiusRestaurant.latitude, radiusRestaurant.longitude]} radius={radiusRestaurant.deliveryRadiusKm * 1000} pathOptions={{ color: "#ea580c", fillColor: "#fb923c", fillOpacity: 0.12, weight: 2, dashArray: "5 5" }} />}
  </>;
}

function MapTiles({ onTileError, onTileLoad, retry }: { onTileError: () => void; onTileLoad: () => void; retry: number }) {
  return <TileLayer key={retry} url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" attribution='&copy; <a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">OpenStreetMap</a> contributors' eventHandlers={{ tileerror: onTileError, tileload: onTileLoad }} />;
}

export default function CoverageMap({ restaurants, selectedId, onSelect, focusKey, radiusRestaurant }: {
  restaurants: CoverageRestaurant[];
  selectedId: string | null;
  onSelect: (id: string) => void;
  focusKey: string;
  radiusRestaurant: CoverageRestaurant | null;
}) {
  const mappable = restaurants.filter((restaurant): restaurant is MappableRestaurant => restaurant.latitude !== null && restaurant.longitude !== null);
  const [tileError, setTileError] = useState(false);
  const [tileRetry, setTileRetry] = useState(0);
  if (!mappable.length) {
    return <Card className="flex min-h-[390px] items-center justify-center sm:min-h-[520px] lg:min-h-[650px]"><CardContent className="max-w-sm space-y-2 p-6 text-center"><div className="mx-auto flex size-11 items-center justify-center rounded-full bg-muted"><MapPinIcon /></div><p className="font-semibold">No mapped restaurants in this view</p><p className="text-sm text-muted-foreground">{restaurants.length ? "These restaurants need valid coordinates. They appear under Coverage Issues and remain available in the location list." : "No restaurants match the current filters. Clear a filter or choose another city."}</p></CardContent></Card>;
  }
  const first = mappable[0];
  return <div role="region" aria-label="Interactive restaurant coverage map" className="relative z-0 h-[390px] overflow-hidden border bg-muted sm:h-[520px] lg:h-[650px]">
    <MapContainer center={[first.latitude, first.longitude]} zoom={12} scrollWheelZoom className="h-full w-full">
      <MapTiles retry={tileRetry} onTileError={() => setTileError(true)} onTileLoad={() => setTileError(false)} />
      <MapFocus restaurants={mappable} selectedId={selectedId} focusKey={focusKey} />
      <CoverageMarkers restaurants={mappable} selectedId={selectedId} onSelect={onSelect} radiusRestaurant={radiusRestaurant} />
    </MapContainer>
    {tileError && <div role="status" className="absolute left-3 top-3 z-[1000] max-w-[calc(100%-1.5rem)] border bg-background p-2 text-xs shadow"><span>Base map tiles are unavailable. The location list is still usable.</span><button className="ml-2 font-semibold text-primary underline" onClick={() => { setTileError(false); setTileRetry((value) => value + 1); }}>Retry tiles</button></div>}
  </div>;
}

function MapPinIcon() {
  return <svg aria-hidden="true" viewBox="0 0 24 24" className="size-5 text-muted-foreground" fill="none" stroke="currentColor" strokeWidth="2"><path d="M20 10c0 5-8 12-8 12S4 15 4 10a8 8 0 1 1 16 0Z" /><circle cx="12" cy="10" r="2.5" /></svg>;
}
