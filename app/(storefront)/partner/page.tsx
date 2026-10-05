import type { Metadata } from "next";
import { IconArrowUpRight, IconBrandGithub, IconMail, IconPhone, IconSparkles } from "@tabler/icons-react";

export const metadata: Metadata = {
  title: "Partner With Eats | Bring Your Restaurant to More Local Diners",
  description: "Talk with the Eats team about featuring your restaurant, menu, and local offers.",
};

export default function PartnerLandingPage() {
  return (
    <main className="relative isolate flex min-h-[calc(100svh-5rem)] items-center overflow-hidden bg-primary text-primary-foreground">
      <div aria-hidden="true" className="pointer-events-none absolute -left-44 top-12 size-[34rem] rounded-full border-[5rem] border-primary-foreground/[0.08] sm:size-[46rem]" />
      <div aria-hidden="true" className="pointer-events-none absolute -bottom-40 -right-32 size-[34rem] rounded-full bg-primary-foreground/[0.12] blur-3xl" />
      <div aria-hidden="true" className="pointer-events-none absolute inset-0 opacity-[0.12]" style={{ backgroundImage: "radial-gradient(circle, var(--primary-foreground) 1px, transparent 1.6px)", backgroundSize: "23px 25px", maskImage: "linear-gradient(115deg, transparent 15%, black 100%)" }} />
      <svg aria-hidden="true" className="pointer-events-none absolute inset-0 size-full" viewBox="0 0 1440 800" preserveAspectRatio="xMidYMid slice" fill="none">
        <path d="M-80 650C180 560 230 770 480 650s280-15 410-120 260-68 650-140" stroke="currentColor" strokeWidth="2" strokeDasharray="3 16" opacity=".38" />
        <path d="M760-120c-60 190 70 250 205 330s165 205 480 240" stroke="currentColor" strokeWidth="1.5" opacity=".2" />
        <g fill="currentColor" opacity=".6"><circle cx="1180" cy="135" r="4"/><circle cx="1206" cy="160" r="2"/><circle cx="1240" cy="142" r="3"/><circle cx="1270" cy="176" r="2"/><circle cx="1080" cy="640" r="3"/><circle cx="1115" cy="662" r="2"/></g>
      </svg>

      <div className="relative mx-auto grid w-full max-w-[1500px] items-center gap-12 px-5 py-14 sm:px-8 sm:py-16 lg:min-h-[calc(100svh-5rem)] lg:grid-cols-[1.1fr_.9fr] lg:gap-16 lg:px-14 xl:px-20">
        <section aria-labelledby="partner-title" className="relative z-10 max-w-3xl">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-primary-foreground/30 bg-primary-foreground/10 px-3.5 py-2 text-[11px] font-bold uppercase tracking-[.2em] sm:mb-9 sm:text-xs">
            <IconSparkles className="size-4" aria-hidden="true" />
            For restaurant partners
          </div>
          <h1 id="partner-title" className="max-w-[12ch] text-[clamp(3.5rem,8vw,7.5rem)] font-black leading-[.88] tracking-[-.075em]">
            Your place.<br />More <span className="relative inline-block">locals.<span aria-hidden="true" className="absolute -bottom-1 left-0 h-[.09em] w-full -rotate-2 rounded-full bg-foreground/80 sm:-bottom-2" /></span>
          </h1>
          <p className="mt-8 max-w-xl text-lg font-medium leading-8 text-primary-foreground/85 sm:mt-10 sm:text-xl">
            Let’s bring your restaurant to the people looking for their next favorite meal.
          </p>
          <p className="mt-4 max-w-lg text-sm leading-6 text-primary-foreground/70 sm:text-base">
            Eats is growing city by city. Get in touch directly and we’ll talk through featuring your restaurant, menu, and local offers.
          </p>
          <div className="mt-8 flex flex-wrap items-center gap-x-6 gap-y-3 text-xs font-bold uppercase tracking-[.15em] text-primary-foreground/75 sm:mt-10">
            <span className="inline-flex items-center gap-2"><span className="size-1.5 rounded-full bg-primary-foreground" />Local discovery</span>
            <span className="inline-flex items-center gap-2"><span className="size-1.5 rounded-full bg-primary-foreground" />Your menu</span>
            <span className="inline-flex items-center gap-2"><span className="size-1.5 rounded-full bg-primary-foreground" />Your story</span>
          </div>
        </section>

        <aside aria-labelledby="partner-contact-title" className="relative z-10 mx-auto w-full max-w-xl lg:mx-0 lg:ml-auto">
          <div aria-hidden="true" className="absolute -right-3 -top-4 z-20 hidden rotate-6 border-2 border-foreground/80 bg-background px-4 py-2 text-[10px] font-black uppercase tracking-[.2em] text-foreground shadow-[4px_4px_0_rgba(0,0,0,.75)] sm:block">Let’s talk shop</div>
          <div className="relative overflow-hidden border-2 border-foreground/90 bg-background p-6 text-foreground shadow-[8px_8px_0_rgba(0,0,0,.78)] sm:p-9">
            <div aria-hidden="true" className="absolute -right-14 -top-16 size-44 rounded-full border-[1.4rem] border-primary/10" />
            <div className="relative">
              <p className="mb-3 text-[11px] font-bold uppercase tracking-[.18em] text-primary">Start a conversation</p>
              <h2 id="partner-contact-title" className="max-w-sm text-3xl font-black leading-[1.02] tracking-[-.05em] sm:text-4xl">We’d love to hear about your restaurant.</h2>
              <p className="mt-3 text-sm leading-6 text-muted-foreground">Reach out using whichever contact works best. We’ll take it from there.</p>

              <div className="mt-7 space-y-3 sm:mt-8">
                <a href="mailto:aliyannadeem10@gmail.com" className="group flex min-h-[76px] items-center gap-4 border border-border bg-card px-4 py-3 transition hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                  <span className="grid size-11 shrink-0 place-items-center bg-primary text-primary-foreground transition group-hover:scale-105"><IconMail className="size-5" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10px] font-bold uppercase tracking-[.16em] text-muted-foreground">Email us</span>
                    <span className="mt-1 block break-all text-sm font-bold sm:text-base">aliyannadeem10@gmail.com</span>
                  </span>
                  <IconArrowUpRight className="size-5 shrink-0 text-primary transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                </a>

                <a href="tel:03026767428" className="group flex min-h-[76px] items-center gap-4 border border-border bg-card px-4 py-3 transition hover:border-primary/50 hover:shadow-md focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2">
                  <span className="grid size-11 shrink-0 place-items-center bg-primary/10 text-primary transition group-hover:bg-primary group-hover:text-primary-foreground"><IconPhone className="size-5" aria-hidden="true" /></span>
                  <span className="min-w-0 flex-1">
                    <span className="block text-[10px] font-bold uppercase tracking-[.16em] text-muted-foreground">Call us</span>
                    <span className="mt-1 block text-base font-bold">0302 6767428</span>
                  </span>
                  <IconArrowUpRight className="size-5 shrink-0 text-primary transition group-hover:translate-x-0.5 group-hover:-translate-y-0.5" aria-hidden="true" />
                </a>
              </div>

              <div className="mt-6 flex flex-wrap items-center justify-between gap-4 border-t border-border pt-5">
                <p className="text-xs leading-5 text-muted-foreground">Prefer to connect online?</p>
                <a href="https://github.com/MuhammadAliyan10" target="_blank" rel="noopener noreferrer" className="inline-flex min-h-9 items-center gap-2 text-sm font-bold transition hover:text-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary">
                  <IconBrandGithub className="size-4" aria-hidden="true" /> GitHub <IconArrowUpRight className="size-4" aria-hidden="true" />
                </a>
              </div>
            </div>
          </div>
          <p className="mt-5 text-center text-xs font-semibold uppercase tracking-[.16em] text-primary-foreground/70 sm:text-right">Good things start with hello.</p>
        </aside>
      </div>
    </main>
  );
}
