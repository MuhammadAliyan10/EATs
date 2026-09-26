"use client";

import { useEffect, useState } from "react";
import { MapContainer, TileLayer, Circle, Popup, Tooltip, Marker } from "react-leaflet";
import "leaflet/dist/leaflet.css";
import L from "leaflet";
import { Card } from "@/components/ui/card";

// Fix for default marker icon in nextjs
delete (L.Icon.Default.prototype as any)._getIconUrl;
L.Icon.Default.mergeOptions({
  iconRetinaUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon-2x.png',
  iconUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-icon.png',
  shadowUrl: 'https://cdnjs.cloudflare.com/ajax/libs/leaflet/1.7.1/images/marker-shadow.png',
});

interface RestaurantMapProps {
  restaurants: {
    id: string;
    name: string;
    slug: string;
    latitude: string | number | null;
    longitude: string | number | null;
    maxDeliveryRadiusKm: string | number | null;
    isActive: boolean;
  }[];
}

export default function CoverageMap({ restaurants }: RestaurantMapProps) {
  // Center map on average coords or a default (e.g., Karachi, Pakistan as example, but we'll try to find avg of points)
  const validRestaurants = restaurants.filter(
    (r) => r.latitude && r.longitude && !isNaN(Number(r.latitude)) && !isNaN(Number(r.longitude))
  );

  const defaultCenter: [number, number] = validRestaurants.length > 0 
    ? [Number(validRestaurants[0].latitude), Number(validRestaurants[0].longitude)]
    : [24.8607, 67.0011]; // Fallback coordinates

  return (
    <Card className="h-[600px] w-full overflow-hidden border">
      <MapContainer 
        center={defaultCenter} 
        zoom={12} 
        scrollWheelZoom={true} 
        style={{ height: '100%', width: '100%' }}
      >
        <TileLayer
          url="https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png"
          attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
        />

        {validRestaurants.map((restaurant) => {
          const lat = Number(restaurant.latitude);
          const lng = Number(restaurant.longitude);
          const radiusKm = Number(restaurant.maxDeliveryRadiusKm || 5); // Default to 5km if unset
          const radiusMeters = radiusKm * 1000;
          
          const isActive = restaurant.isActive;
          const color = isActive ? "#f97316" : "#71717a"; // Primary Orange vs Zinc
          const fillColor = isActive ? "#f97316" : "#71717a";

          return (
            <div key={restaurant.id}>
              <Marker position={[lat, lng]}>
                <Popup>
                  <div className="font-medium text-sm">{restaurant.name}</div>
                  <div className="text-xs text-muted-foreground">{restaurant.slug}</div>
                  <div className="text-xs mt-1">Status: {isActive ? "Active" : "Inactive"}</div>
                  <div className="text-xs">Coverage: {radiusKm} km</div>
                </Popup>
              </Marker>
              
              <Circle 
                center={[lat, lng]} 
                radius={radiusMeters} 
                pathOptions={{ 
                  color: color, 
                  fillColor: fillColor, 
                  fillOpacity: 0.15,
                  weight: 2,
                  dashArray: isActive ? undefined : "5, 5"
                }}
              >
                <Tooltip direction="center" opacity={0.8} permanent className="!bg-transparent !border-0 !shadow-none !text-xs !font-bold !text-primary drop-shadow-md">
                  {restaurant.name}
                </Tooltip>
              </Circle>
            </div>
          );
        })}
      </MapContainer>
    </Card>
  );
}
