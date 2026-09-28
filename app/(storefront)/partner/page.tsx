import type { Metadata } from "next";
import Link from "next/link";
import { Button } from "@/components/ui/button";

export const metadata: Metadata = {
  title: "Partner With Us",
};

export default function PartnerLandingPage() {
  return (
    <div className="min-h-[80vh] flex flex-col items-center justify-center text-center px-4 bg-zinc-50">
      <div className="max-w-3xl space-y-8">
        <h1 className="text-5xl md:text-7xl font-black tracking-tighter text-zinc-900 leading-tight text-balance">
          Grow your restaurant with <span className="text-primary">Eats.</span>
        </h1>
        <p className="text-xl md:text-2xl text-zinc-500 font-medium">
          Join thousands of restaurants reaching more customers every day through our platform. No hidden fees.
        </p>
        <div className="pt-8">
          <Button size="lg" className="h-16 px-10 text-lg font-bold rounded-xl shadow-lg hover:shadow-xl transition-all">
            Register Your Restaurant
          </Button>
        </div>
      </div>
    </div>
  );
}
