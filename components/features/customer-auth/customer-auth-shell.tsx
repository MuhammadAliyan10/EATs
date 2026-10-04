import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";

export function CustomerAuthShell({ title, description, children, footer }: {
  title: string;
  description: string;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return <main className="auth-light relative isolate grid min-h-svh place-items-center overflow-hidden bg-muted/35 px-4 py-8 text-foreground sm:px-6">
    <Image
      src="/Auth/login-background.webp"
      alt=""
      fill
      priority
      quality={75}
      sizes="(max-width: 640px) 200vh, 100vw"
      className="pointer-events-none -z-20 object-cover object-center"
    />
    <div aria-hidden="true" className="pointer-events-none absolute inset-0 -z-10 bg-white/15" />
    <section className="w-full max-w-[420px]" aria-labelledby="customer-auth-title">
      <Card
        className="rounded-2xl gap-0 border border-white/75 bg-transparent text-card-foreground shadow-[0_24px_80px_-24px_rgba(15,23,42,0.28)] ring-1 ring-slate-900/5"
        style={{
          backgroundColor: "rgba(255, 255, 255, 0.38)",
          backdropFilter: "blur(28px) saturate(155%)",
          WebkitBackdropFilter: "blur(28px) saturate(155%)",
        }}
      >
        <CardHeader className="space-y-6 px-6 pb-0 sm:p-8 sm:pb-0">
          <div className="flex items-center gap-x-2">
            <Image src="/Eats/Logo.png" alt="" width={40} height={40} className="block size-10 shrink-0 object-contain" priority />
            <span className="text-[21px] font-bold leading-none tracking-tight">Eats</span>
          </div>
          <div className="pb-2">
            <CardTitle id="customer-auth-title" className="pb-0 text-xl font-bold tracking-tight">{title}</CardTitle>
            <CardDescription className="text-xs leading-6">{description}</CardDescription>
          </div>
        </CardHeader>
        <CardContent className="px-6 pb-6 sm:px-8">{children}</CardContent>
      </Card>
      {footer ?? <div className="mt-5 flex items-center justify-center gap-3 text-xs text-muted-foreground">
        <span>© Eats</span><span>|</span>
        <Link href="/terms" className="underline underline-offset-2 hover:text-foreground">Terms &amp; Conditions</Link>
      </div>}
    </section>
  </main>;
}
