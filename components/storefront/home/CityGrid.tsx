import Link from "next/link";
import { MapPin } from "lucide-react";

export function CityGrid() {
  // Hardcoded for now per instructions
  const activeCities = [
    { name: "Sillanwali", slug: "sillanwalieats", gradient: "from-orange-500/20 to-red-600/20" },
    { name: "Sargodha", slug: "sargodha", gradient: "from-blue-500/20 to-cyan-600/20" },
  ];

  return (
    <section className="py-20 md:py-32 px-4 max-w-7xl mx-auto w-full bg-zinc-50">
      <div className="text-center mb-16 max-w-3xl mx-auto">
        <h2 className="text-4xl md:text-5xl font-extrabold tracking-tight text-zinc-900">
          Delivering to your neighborhood.
        </h2>
        <p className="text-zinc-500 mt-6 font-medium text-lg md:text-xl text-balance">
          Find the best restaurants in these active zones. More cities launching soon.
        </p>
      </div>

      <div className="grid grid-cols-1 sm:grid-cols-2 gap-6 md:gap-8">
        {activeCities.map((city) => (
          <Link key={city.slug} href={`/${city.slug}`} className="group relative block overflow-hidden rounded-[2rem] outline-none border border-zinc-200 shadow-sm hover:shadow-xl hover:-translate-y-1 transition-all duration-300">
            <div className={`absolute inset-0 bg-gradient-to-br ${city.gradient} z-0 group-hover:opacity-100 transition-opacity duration-500 opacity-60`} />
            <div className="absolute inset-0 bg-white/40 z-0" />
            
            <div className="relative z-10 flex flex-col items-center justify-center p-16 md:p-24 h-full min-h-[300px] gap-6">
              <div className="w-16 h-16 rounded-full bg-white flex items-center justify-center text-zinc-900 group-hover:scale-110 group-hover:text-primary transition-all duration-500 shadow-md">
                <MapPin className="w-7 h-7" />
              </div>
              <h3 className="font-extrabold text-4xl md:text-5xl text-zinc-900 tracking-tight group-hover:text-primary transition-colors">
                {city.name}
              </h3>
            </div>
          </Link>
        ))}
      </div>
    </section>
  );
}
