import Link from "next/link";
import { Button } from "@/components/ui/button";
import { ArrowRight } from "lucide-react";

export function PartnerBanner() {
  return (
    <section className="py-20 md:py-32 w-full bg-zinc-50 border-t border-zinc-200">
      <div className="max-w-7xl mx-auto px-4">
        <div className="bg-primary rounded-[2.5rem] p-8 md:p-16 lg:p-20 relative overflow-hidden flex flex-col lg:flex-row items-center justify-between gap-12 shadow-2xl">
          {/* Decorative background elements */}
          <div className="absolute top-0 right-0 -translate-y-1/2 translate-x-1/3 w-96 h-96 bg-white/10 blur-[80px] rounded-full pointer-events-none" />
          <div className="absolute bottom-0 left-0 translate-y-1/2 -translate-x-1/3 w-96 h-96 bg-black/10 blur-[80px] rounded-full pointer-events-none" />
          
          <div className="relative z-10 max-w-2xl space-y-6 text-center lg:text-left">
            <h2 className="text-4xl md:text-5xl lg:text-6xl font-extrabold text-zinc-950 tracking-tighter leading-[1.1] text-balance">
              Partner with Eats and grow your business.
            </h2>
            <p className="text-lg md:text-xl text-zinc-900/80 font-medium max-w-xl mx-auto lg:mx-0">
              0% commissions for your first 30 days. Manage your own riders. Keep your profits.
            </p>
          </div>

          <div className="relative z-10 w-full sm:w-auto shrink-0">
            <Button asChild size="lg" className="h-16 px-10 rounded-full font-bold text-lg bg-zinc-950 text-white hover:bg-zinc-900 hover:scale-105 transition-all shadow-xl w-full sm:w-auto">
              <Link href="/partner">
                Register Your Restaurant
                <ArrowRight className="w-5 h-5 ml-2" />
              </Link>
            </Button>
          </div>
        </div>
      </div>
    </section>
  );
}
