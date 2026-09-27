"use client";

import React, { useEffect, useState, useRef } from "react";
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Button } from "@/components/ui/button";
import { LocateFixed } from "lucide-react";

// Fix for Leaflet marker icons in Next.js
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png",
  iconUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png",
  shadowUrl: "https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png",
});

interface LocationPickerProps {
  onLocationSelect: (lat: number, lng: number) => void;
  defaultLocation?: { lat: number; lng: number };
}

function LocationMarker({ position, setPosition, onLocationSelect }: any) {
  const map = useMap();
  const markerRef = useRef<L.Marker>(null);

  useMapEvents({
    click(e) {
      setPosition(e.latlng);
      onLocationSelect(e.latlng.lat, e.latlng.lng);
      map.flyTo(e.latlng, map.getZoom());
    },
  });

  const eventHandlers = React.useMemo(
    () => ({
      dragend() {
        const marker = markerRef.current;
        if (marker != null) {
          const latlng = marker.getLatLng();
          setPosition(latlng);
          onLocationSelect(latlng.lat, latlng.lng);
        }
      },
    }),
    [setPosition, onLocationSelect]
  );

  return position === null ? null : (
    <Marker
      draggable={true}
      eventHandlers={eventHandlers}
      position={position}
      ref={markerRef}
    />
  );
}

export function LocationPicker({ onLocationSelect, defaultLocation }: LocationPickerProps) {
  const [mounted, setMounted] = useState(false);
  const defaultPos = defaultLocation || { lat: 31.8228, lng: 72.6865 }; // Default to Sillanwali
  const [position, setPosition] = useState<L.LatLng | null>(
    defaultLocation ? new L.LatLng(defaultLocation.lat, defaultLocation.lng) : null
  );
  
  useEffect(() => {
    setMounted(true);
  }, []);

  const handleLocateMe = () => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          setPosition(new L.LatLng(lat, lng));
          onLocationSelect(lat, lng);
        },
        (err) => {
          console.error("Error getting location:", err);
          alert("Could not get your location. Please check your browser permissions.");
        }
      );
    } else {
      alert("Geolocation is not supported by your browser.");
    }
  };

  if (!mounted) {
    return <div className="h-[300px] w-full bg-muted flex items-center justify-center border border-border">Loading map...</div>;
  }

  return (
    <div className="relative w-full border border-border flex flex-col gap-2">
      <div className="flex justify-between items-center p-2 bg-muted/50 border-b border-border">
        <span className="text-sm font-bold text-foreground">Select Delivery Location</span>
        <Button variant="outline" size="sm" onClick={handleLocateMe} type="button" className="gap-2 h-8">
          <LocateFixed className="w-4 h-4" /> Find My Location
        </Button>
      </div>
      <div className="h-[300px] w-full z-0">
        <MapContainer 
          center={position || [defaultPos.lat, defaultPos.lng]} 
          zoom={14} 
          style={{ height: "100%", width: "100%" }}
        >
          <TileLayer
            attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
            url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          />
          <LocationMarker 
            position={position} 
            setPosition={setPosition} 
            onLocationSelect={onLocationSelect} 
          />
          {/* Component to re-center map if geolocation is clicked */}
          <RecenterMap position={position} />
        </MapContainer>
      </div>
      {!position && (
        <div className="text-xs text-destructive p-2 font-medium bg-destructive/10">
          Please select a location on the map.
        </div>
      )}
    </div>
  );
}

function RecenterMap({ position }: { position: L.LatLng | null }) {
  const map = useMap();
  useEffect(() => {
    if (position) {
      map.flyTo(position, map.getZoom());
    }
  }, [position, map]);
  return null;
}
