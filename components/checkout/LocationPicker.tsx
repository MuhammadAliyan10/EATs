"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { MapContainer, Marker, TileLayer, useMap, useMapEvents } from "react-leaflet";
import type { LeafletMouseEvent, LatLngExpression } from "leaflet";
import L from "leaflet";
import { LocateFixed, MapPin } from "lucide-react";
import { Button } from "@/components/ui/button";

import "leaflet/dist/leaflet.css";

interface LocationPickerProps {
  onLocationSelect: (latitude: number, longitude: number) => void;
  mapCenter: { latitude: number; longitude: number };
  selectedLocation: { latitude: number; longitude: number } | null;
  disabled?: boolean;
}

const markerIcon = L.divIcon({
  className: "checkout-map-marker",
  html: '<span style="display:block;width:24px;height:24px;border:3px solid white;border-radius:9999px;background:#f4512a;box-shadow:0 2px 8px #0005"></span>',
  iconSize: [24, 24],
  iconAnchor: [12, 12],
});

function MapClickHandler({ onLocationSelect }: { onLocationSelect: (latitude: number, longitude: number) => void }) {
  useMapEvents({ click: (event: LeafletMouseEvent) => onLocationSelect(event.latlng.lat, event.latlng.lng) });
  return null;
}

function RecenterMap({ location }: { location: { latitude: number; longitude: number } | null }) {
  const map = useMap();
  useEffect(() => {
    if (location) map.setView([location.latitude, location.longitude], Math.max(map.getZoom(), 15));
  }, [location, map]);
  return null;
}

export function LocationPicker({ onLocationSelect, mapCenter, selectedLocation, disabled = false }: LocationPickerProps) {
  const [locationError, setLocationError] = useState<string | null>(null);
  const [isLocating, setIsLocating] = useState(false);
  const center = useMemo<LatLngExpression>(() => [mapCenter.latitude, mapCenter.longitude], [mapCenter.latitude, mapCenter.longitude]);
  const handleLocate = useCallback(() => {
    if (!navigator.geolocation) {
      setLocationError("Your browser does not support location. Tap the map to set your delivery pin.");
      return;
    }
    setLocationError(null);
    setIsLocating(true);
    navigator.geolocation.getCurrentPosition(
      ({ coords }) => {
        onLocationSelect(coords.latitude, coords.longitude);
        setIsLocating(false);
      },
      (error) => {
        setLocationError(error.code === error.PERMISSION_DENIED
          ? "Location permission was denied. Tap the map to set your delivery pin."
          : "Could not get your location. Tap the map to set your delivery pin.");
        setIsLocating(false);
      },
      { enableHighAccuracy: true, timeout: 12_000, maximumAge: 30_000 },
    );
  }, [onLocationSelect]);

  return <section aria-label="Delivery map location" className="space-y-2">
    <div className="flex items-center justify-between gap-3">
      <p className="text-sm font-medium">Delivery pin <span className="font-normal text-muted-foreground">(optional)</span></p>
      <Button type="button" variant="outline" size="sm" className="h-9 gap-2" onClick={handleLocate} disabled={disabled || isLocating}>
        <LocateFixed className="size-4" aria-hidden="true" />{isLocating ? "Locating…" : "Use my location"}
      </Button>
    </div>
    <div className="h-52 overflow-hidden rounded-lg border bg-muted sm:h-60">
      <MapContainer center={center} zoom={13} scrollWheelZoom={false} className="h-full w-full" aria-label="Tap to choose your delivery location">
        <TileLayer attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>' url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png" />
        <MapClickHandler onLocationSelect={onLocationSelect} />
        <RecenterMap location={selectedLocation} />
        {selectedLocation ? <Marker
          position={[selectedLocation.latitude, selectedLocation.longitude]}
          icon={markerIcon}
          draggable={!disabled}
          eventHandlers={{ dragend(event) {
            const position = event.target.getLatLng();
            onLocationSelect(position.lat, position.lng);
          } }}
        /> : null}
      </MapContainer>
    </div>
    <p className="flex items-center gap-1.5 text-xs text-muted-foreground"><MapPin className="size-3.5 text-primary" aria-hidden="true" />Tap the map or use your current location for an exact delivery fee. You can continue without a pin.</p>
    {locationError ? <p role="alert" className="text-sm text-destructive">{locationError}</p> : null}
  </section>;
}
