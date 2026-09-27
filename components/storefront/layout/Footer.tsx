import React from "react";
import Link from "next/link";

export function Footer() {
  return (
    <footer className="bg-secondary/30 border-t border-border/40 pt-8 pb-32 px-4 flex flex-col items-center justify-center text-center mt-auto">
      <div className="text-xl font-black tracking-tighter text-muted-foreground mb-4">
        Eats
      </div>
      
      <div className="flex flex-wrap items-center justify-center gap-x-3 gap-y-2 text-xs font-medium text-muted-foreground/80 mb-6">
        <Link href="/partner" className="hover:text-primary transition-colors">Add your restaurant</Link>
        <span>•</span>
        <Link href="/terms" className="hover:text-primary transition-colors">Terms</Link>
        <span>•</span>
        <Link href="/privacy" className="hover:text-primary transition-colors">Privacy</Link>
      </div>
      
      <div className="text-[10px] text-muted-foreground/50">
        © 2026 Eats. All rights reserved.
      </div>
    </footer>
  );
}
