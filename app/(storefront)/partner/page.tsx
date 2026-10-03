import type { Metadata } from "next";
import { IconMail, IconPhone, IconBrandGithub } from "@tabler/icons-react";

export const metadata: Metadata = {
  title: "Partner With Us | Eats",
};

export default function PartnerLandingPage() {
  return (
    <main className="min-h-[85vh] flex flex-col items-center justify-center text-center px-4 bg-background relative overflow-hidden">
      {/* Subtle Background Glow */}
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-[40rem] h-[40rem] bg-primary/5 blur-[100px] rounded-full pointer-events-none" />

      <div className="max-w-2xl w-full space-y-10 relative z-10">
        <div className="space-y-4">
          <h1 className="text-4xl md:text-6xl font-black tracking-tighter text-foreground leading-tight">
            Let&apos;s build something <span className="text-primary">great.</span>
          </h1>
          <p className="text-lg md:text-xl text-muted-foreground font-medium">
            Reach out directly to get started or connect with me on GitHub.
          </p>
        </div>

        <div className="flex flex-col gap-4 max-w-sm mx-auto w-full">
          {/* Email */}
          <a href="mailto:aliyannadeem10@gmail.com" className="flex items-center gap-4 p-4 rounded-2xl border border-border/60 bg-card hover:-translate-y-1 hover:shadow-lg hover:border-primary/30 transition-all shadow-sm group">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
              <IconMail className="size-5" />
            </div>
            <div className="flex flex-col items-start overflow-hidden">
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest mb-0.5">Email</span>
              <span className="text-base font-bold text-foreground truncate w-full text-left">aliyannadeem10@gmail.com</span>
            </div>
          </a>

          {/* Phone */}
          <a href="tel:03026767428" className="flex items-center gap-4 p-4 rounded-2xl border border-border/60 bg-card hover:-translate-y-1 hover:shadow-lg hover:border-primary/30 transition-all shadow-sm group">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
              <IconPhone className="size-5" />
            </div>
            <div className="flex flex-col items-start overflow-hidden">
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest mb-0.5">Phone</span>
              <span className="text-base font-bold text-foreground truncate w-full text-left">03026767428</span>
            </div>
          </a>

          {/* GitHub */}
          <a href="https://github.com/MuhammadAliyan10" target="_blank" rel="noopener noreferrer" className="flex items-center gap-4 p-4 rounded-2xl border border-border/60 bg-card hover:-translate-y-1 hover:shadow-lg hover:border-primary/30 transition-all shadow-sm group">
            <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-full bg-primary/10 text-primary group-hover:bg-primary group-hover:text-primary-foreground transition-colors">
              <IconBrandGithub className="size-5" />
            </div>
            <div className="flex flex-col items-start overflow-hidden">
              <span className="text-[11px] font-bold text-muted-foreground uppercase tracking-widest mb-0.5">GitHub</span>
              <span className="text-base font-bold text-foreground truncate w-full text-left">MuhammadAliyan10</span>
            </div>
          </a>
        </div>
      </div>
    </main>
  );
}
