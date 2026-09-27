import Link from "next/link";
import { Footer } from "@/components/storefront/layout/Footer";
import { LocationSearchCard } from "@/components/storefront/LocationSearchCard";
import { TrendingItems } from "@/components/storefront/home/TrendingItems";
import { CityGrid } from "@/components/storefront/home/CityGrid";
import { PartnerBanner } from "@/components/storefront/home/PartnerBanner";
import { Button } from "@/components/ui/button";
import { MapPin, Sparkles } from "lucide-react";
import Aurora from "@/components/ui/Aurora";
import { HoverBorderGradient } from "@/components/ui/hover-border-gradient";

export default async function GlobalLandingPage() {
  // Mock array for now as requested
  const activeCities = [
    { name: "Sillanwali", slug: "sillanwalieats" },
    { name: "Sargodha", slug: "sargodha" },
    { name: "Lahore", slug: "lahore" },
  ];

  return (
    <div className="min-h-screen bg-zinc-50 flex flex-col font-sans selection:bg-primary/30">
      {/* Light Theme 40/60 Hero Section */}
      <section className="relative w-full min-h-screen flex items-center pt-20 overflow-hidden border-b border-zinc-200">
        <div className="absolute inset-0 z-0">
          <Aurora
            colorStops={["#6d28d9", "#ec4899", "#06b6d4"]}
            blend={0.5}
            amplitude={1.0}
            speed={1}
            lightMode={true}
          />
        </div>
        
        <div className="container relative z-10 mx-auto px-4 max-w-7xl">
          <div className="grid grid-cols-1 md:grid-cols-12 gap-12 lg:gap-16 items-center">
            
            {/* Left Column (40%) */}
            <div className="md:col-span-5 space-y-8 mt-12 md:mt-0">
              <div className="space-y-6">
                <HoverBorderGradient
                  containerClassName="rounded-full"
                  as="div"
                  className="bg-white text-zinc-900 flex items-center space-x-2 font-semibold text-sm px-4 py-1.5"
                >
                  <span className="bg-primary text-white text-[10px] font-bold px-2 py-0.5 rounded-full uppercase tracking-wider">New</span>
                  <span>Creative Components</span>
                </HoverBorderGradient>

                <h1 className="text-5xl md:text-6xl lg:text-7xl font-black tracking-tighter text-zinc-900 leading-[1.05] text-balance drop-shadow-sm">
                  Your cravings, <br />
                  <span className="text-primary">delivered.</span>
                </h1>
                <p className="text-lg md:text-xl text-zinc-600 font-medium max-w-md text-pretty">
                  The best local flavors from your city, brought straight to your door in minutes.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-4 pt-2">
                <Button size="lg" className="rounded-full h-14 px-12 w-full sm:w-auto font-bold shadow-lg shadow-primary/20 text-base text-white hover:scale-105 transition-transform">
                  Order Now
                </Button>
                <Button variant="outline" size="lg" className="rounded-full h-14 px-6 w-full sm:w-auto font-bold border-zinc-300 text-zinc-700 hover:bg-zinc-100 hover:text-zinc-900 text-base">
                  View Offers
                </Button>
              </div>
            </div>

            {/* Right Column (60%) */}
            <div className="md:col-span-7 relative flex justify-center">
              <div className="relative z-10 w-full max-w-xl">
                {/* Search Component */}
                <LocationSearchCard />
              </div>
            </div>

          </div>
        </div>
      </section>

      {/* Item-First Feed */}
      <TrendingItems />

      {/* Cities Section */}
      <CityGrid />

      {/* B2B Partner CTA */}
      <PartnerBanner />

      <Footer />
    </div>
  );
}
