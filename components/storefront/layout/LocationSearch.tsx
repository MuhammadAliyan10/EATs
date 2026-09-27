"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { MapPin, Search, Navigation } from "lucide-react";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";

export function LocationSearch() {
  const [city, setCity] = useState("");
  const router = useRouter();

  const handleSearch = (e: React.FormEvent) => {
    e.preventDefault();
    if (city.trim()) {
      const slug = city.trim().toLowerCase().replace(/\s+/g, "-");
      router.push(`/${slug}`);
    }
  };

  const handleUseCurrentLocation = () => {
    if ("geolocation" in navigator) {
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          const lat = pos.coords.latitude;
          const lng = pos.coords.longitude;
          router.push(`/sillanwalieats?lat=${lat}&lng=${lng}`);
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

  return (
    <form onSubmit={handleSearch} className="w-full max-w-2xl mx-auto space-y-4">
      <div className="relative flex items-center shadow-lg rounded-2xl overflow-hidden bg-white p-1.5 md:p-2 border border-zinc-200 focus-within:ring-2 focus-within:ring-primary/20 transition-all">
        <div className="pl-4 pr-2 text-zinc-400">
          <MapPin className="w-6 h-6" />
        </div>
        <Input
          value={city}
          onChange={(e) => setCity(e.target.value)}
          placeholder="Enter your city or area..."
          className="border-none shadow-none focus-visible:ring-0 text-lg md:text-xl h-14 md:h-16 rounded-none bg-transparent"
        />
        <Button 
          type="submit" 
          size="lg" 
          className="h-14 md:h-16 px-8 rounded-xl font-bold text-base md:text-lg hidden sm:flex shrink-0"
        >
          Find Food
        </Button>
        <Button 
          type="submit" 
          size="icon" 
          className="h-12 w-12 rounded-xl sm:hidden shrink-0"
        >
          <Search className="w-5 h-5" />
        </Button>
      </div>

      <div className="flex justify-center">
        <Button 
          type="button" 
          variant="ghost" 
          onClick={handleUseCurrentLocation}
          className="text-primary font-semibold text-sm md:text-base hover:bg-primary/5"
        >
          <Navigation className="w-4 h-4 mr-2" />
          Use current location
        </Button>
      </div>
    </form>
  );
}
