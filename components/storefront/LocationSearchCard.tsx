"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search, Navigation, Loader2 } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { findCityByLocation } from "@/server/actions/storefront";
import { toast } from "sonner";

export function LocationSearchCard() {
  const [city, setCity] = useState("");
  const router = useRouter();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (city.trim()) {
      const slug = city.trim().toLowerCase().replace(/\s+/g, "-");
      router.push(`/${slug}`);
    }
  };

  const [isLoadingLocation, setIsLoadingLocation] = useState(false);

  const handleUseCurrentLocation = async () => {
    if ("geolocation" in navigator) {
      setIsLoadingLocation(true);
      navigator.geolocation.getCurrentPosition(
        async (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          
          try {
            const res = await findCityByLocation(lat, lng);
            if (res.success && res.citySlug) {
              router.push(`/${res.citySlug}?lat=${lat}&lng=${lng}`);
            } else {
              toast.error(res.error || "No restaurants deliver to this location.");
            }
          } catch (err) {
            toast.error("An error occurred while finding delivery zones.");
          } finally {
            setIsLoadingLocation(false);
          }
        },
        (err) => {
          console.error("Error getting location:", err);
          toast.error("Could not get your location. Please check browser permissions.");
          setIsLoadingLocation(false);
        }
      );
    } else {
      toast.error("Geolocation is not supported by your browser.");
    }
  };

  return (
    <div className="w-full max-w-2xl mx-auto space-y-4">
      <form 
        onSubmit={handleSearch} 
        className="relative flex items-center shadow-xl rounded-2xl md:rounded-full overflow-hidden bg-white border border-zinc-200 focus-within:border-primary transition-all duration-300 p-1.5 md:p-2"
      >
        <div className="pl-4 pr-2 text-zinc-500">
          <MapPin className="w-6 h-6" />
        </div>
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="Enter your delivery address..."
          className="border-none shadow-none focus-visible:ring-0 text-lg md:text-xl h-14 md:h-16 rounded-none bg-transparent text-zinc-900 placeholder:text-zinc-400 font-medium"
        />
        <Button 
          type="submit" 
          size="lg" 
          className="h-14 md:h-16 px-8 rounded-xl md:rounded-full font-bold text-base md:text-lg hidden sm:flex shrink-0 shadow-lg text-white"
        >
          Find Food
        </Button>
        <Button 
          type="submit" 
          size="icon" 
          className="h-12 w-12 rounded-xl sm:hidden shrink-0 shadow-lg text-white"
        >
          <Search className="w-5 h-5" />
        </Button>
      </form>

      <div className="flex justify-start pl-4 md:pl-6">
        <Button 
          type="button" 
          variant="ghost" 
          onClick={handleUseCurrentLocation}
          disabled={isLoadingLocation}
          className="text-primary hover:text-primary/80 font-semibold text-sm md:text-base hover:bg-primary/5 rounded-full transition-colors"
        >
          {isLoadingLocation ? (
            <Loader2 className="w-4 h-4 mr-2 animate-spin" />
          ) : (
            <Navigation className="w-4 h-4 mr-2" />
          )}
          Use my current location
        </Button>
      </div>
    </div>
  );
}
