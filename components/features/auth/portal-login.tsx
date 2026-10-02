"use client";

import { useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowRight, CheckCircle2, Eye, EyeOff, LockKeyhole, Mail, ShieldCheck, UtensilsCrossed } from "lucide-react";
import { useForm } from "react-hook-form";
import { loginSchema, type LoginInput } from "@/lib/validations/auth";
import type { LoginResponse } from "@/server/actions/auth";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";

type PortalKind = "restaurant" | "platform";
type LoginAction = (input: LoginInput) => Promise<LoginResponse>;

const PORTAL_CONTENT: Record<PortalKind, {
  title: string;
  subtitle: string;
  panelTitle: string;
  panelDescription: string;
  logo: string;
  logoAlt: string;
  brand: string;
  buttonLabel: string;
  footer: string;
  highlights: string[];
}> = {
  restaurant: {
    title: "Welcome back",
    subtitle: "Sign in to run today’s service.",
    panelTitle: "Your restaurant, in sync.",
    panelDescription: "Orders, your team, and daily performance—together in one clear workspace.",
    logo: "/Eats/Logo.png",
    logoAlt: "Eats",
    brand: "EATS FOR RESTAURANTS",
    buttonLabel: "Sign in to your workspace",
    footer: "Restaurant operations, made clearer.",
    highlights: ["Live order operations", "Team and menu management", "Sales and performance insights"],
  },
  platform: {
    title: "Platform sign in",
    subtitle: "Authorized access for platform operations.",
    panelTitle: "One view of the platform.",
    panelDescription: "Manage restaurant partners and platform operations from a dedicated, protected workspace.",
    logo: "/Eats/Logo.png",
    logoAlt: "Eats Global",
    brand: "EATS PLATFORM",
    buttonLabel: "Sign in to platform",
    footer: "Protected access for authorized operators.",
    highlights: ["Restaurant partner oversight", "Platform account controls", "Operational readiness"],
  },
};

export function PortalLogin({ kind, login }: { kind: PortalKind; login: LoginAction }) {
  const content = PORTAL_CONTENT[kind];
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
    defaultValues: { email: "", password: "" },
  });

  const loginMutation = useMutation<LoginResponse, Error, LoginInput>({
    mutationFn: login,
    onSuccess: (result) => {
      if ("error" in result) {
        form.setError("root", { type: "server", message: result.error });
        return;
      }

      queryClient.clear();
      router.replace(result.redirectTo);
    },
    onError: () => {
      form.setError("root", { type: "server", message: "We couldn’t complete sign in. Please try again." });
    },
  });

  const submit = (values: LoginInput) => {
    form.clearErrors("root");
    loginMutation.mutate(values);
  };

  return (
    <main className="min-h-screen bg-[#f5f6f8] text-slate-950 lg:grid lg:grid-cols-[1.04fr_0.96fr]">
      <section className="relative hidden min-h-screen overflow-hidden bg-[#101a2d] px-12 py-10 text-white lg:flex lg:flex-col xl:px-20">
        <div aria-hidden="true" className="absolute inset-0 bg-[radial-gradient(ellipse_at_18%_22%,rgba(255,255,255,0.12),transparent_37%),radial-gradient(ellipse_at_84%_88%,rgba(245,158,11,0.16),transparent_34%)]" />
        <div aria-hidden="true" className="absolute -right-28 top-1/4 h-[28rem] w-[28rem] rounded-full border border-white/[0.08]" />
        <div aria-hidden="true" className="absolute -right-12 top-[31%] h-[22rem] w-[22rem] rounded-full border border-white/[0.08]" />

        <div className="relative z-10 flex items-center gap-3">
          <div className="flex h-11 w-11 items-center justify-center rounded-2xl bg-white shadow-lg shadow-black/15">
            <Image src={content.logo} alt={content.logoAlt} width={34} height={34} className="h-9 w-9 object-contain" priority />
          </div>
          <div>
            <p className="text-sm font-bold tracking-[0.2em] text-white">EATS</p>
            <p className="mt-0.5 text-[10px] font-semibold tracking-[0.19em] text-white/55">{content.brand.replace("EATS ", "")}</p>
          </div>
        </div>

        <div className="relative z-10 my-auto max-w-xl pb-12 pt-16">
          <div className="mb-7 inline-flex items-center gap-2 rounded-full border border-white/15 bg-white/[0.06] px-3.5 py-2 text-xs font-medium text-white/80 backdrop-blur">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-400 shadow-[0_0_12px_rgba(52,211,153,0.8)]" />
            A calmer way to run the busy hours
          </div>
          <h2 className="max-w-lg text-4xl font-semibold leading-[1.12] tracking-tight xl:text-[3.45rem]">{content.panelTitle}</h2>
          <p className="mt-5 max-w-md text-base leading-7 text-slate-300">{content.panelDescription}</p>

          <div className="mt-10 space-y-4">
            {content.highlights.map((highlight) => (
              <div key={highlight} className="flex items-center gap-3 text-sm text-slate-200">
                <CheckCircle2 className="h-4 w-4 text-amber-300" strokeWidth={1.8} />
                {highlight}
              </div>
            ))}
          </div>

          <div className="mt-12 flex max-w-md items-center gap-3 rounded-2xl border border-white/10 bg-white/[0.06] p-4 backdrop-blur-sm">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/10 text-amber-200">
              <ShieldCheck className="h-5 w-5" />
            </div>
            <div>
              <p className="text-sm font-medium text-white">Private by design</p>
              <p className="mt-0.5 text-xs leading-5 text-slate-300">Your account only sees the workspace it is authorized to access.</p>
            </div>
          </div>
        </div>

        <p className="relative z-10 text-xs text-white/45">© {new Date().getFullYear()} Eats. {content.footer}</p>
      </section>

      <section className="flex min-h-screen flex-col bg-white px-5 py-6 sm:px-10 lg:px-12 xl:px-20">
        <header className="flex items-center justify-between lg:justify-end">
          <div className="flex items-center gap-2 lg:hidden">
            <Image src={content.logo} alt={content.logoAlt} width={38} height={38} className="h-9 w-9 object-contain" priority />
            <span className="text-xs font-bold tracking-[0.16em] text-slate-700">{content.brand}</span>
          </div>
          <div className="hidden items-center gap-1.5 text-xs text-slate-500 sm:flex">
            <LockKeyhole className="h-3.5 w-3.5" />
            Secure sign in
          </div>
        </header>

        <div className="flex flex-1 items-center justify-center py-12">
          <div className="w-full max-w-[410px]">
            <div className="mb-8 flex h-12 w-12 items-center justify-center rounded-2xl bg-slate-100 text-slate-800 lg:hidden">
              <UtensilsCrossed className="h-5 w-5" />
            </div>
            <p className="mb-3 text-xs font-bold uppercase tracking-[0.2em] text-slate-500">{content.brand}</p>
            <h1 className="text-3xl font-semibold tracking-tight text-slate-950 sm:text-[2.15rem]">{content.title}</h1>
            <p className="mt-2 text-sm leading-6 text-slate-500">{content.subtitle}</p>
            {kind === "restaurant" ? (
              <p className="mt-2 text-sm leading-6 text-slate-600">New restaurant? Sign in now to set up your menu and tables before launch.</p>
            ) : null}

            <Form {...form}>
              <form onSubmit={form.handleSubmit(submit)} className="mt-9 space-y-5" noValidate>
                <FormField
                  control={form.control}
                  name="email"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm font-medium text-slate-700">Work email</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Mail aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <Input {...field} type="email" autoComplete="username" inputMode="email" autoCapitalize="none" spellCheck={false} placeholder="you@restaurant.com" disabled={loginMutation.isPending} className="h-12 rounded-xl border-slate-200 bg-white pl-10 text-sm shadow-sm shadow-slate-900/[0.02] placeholder:text-slate-400 focus-visible:border-slate-400 focus-visible:ring-slate-200" />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                <FormField
                  control={form.control}
                  name="password"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-sm font-medium text-slate-700">Password</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
                          <Input {...field} type={showPassword ? "text" : "password"} autoComplete="current-password" placeholder="Enter your password" disabled={loginMutation.isPending} className="h-12 rounded-xl border-slate-200 bg-white pl-10 pr-12 text-sm shadow-sm shadow-slate-900/[0.02] placeholder:text-slate-400 focus-visible:border-slate-400 focus-visible:ring-slate-200" />
                          <button type="button" aria-label={showPassword ? "Hide password" : "Show password"} aria-pressed={showPassword} onClick={() => setShowPassword((visible) => !visible)} disabled={loginMutation.isPending} className="absolute right-2 top-1/2 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-lg text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-400 disabled:opacity-50">
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </button>
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />

                {form.formState.errors.root?.message && (
                  <div role="alert" className="rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm leading-5 text-red-700">
                    {form.formState.errors.root.message}
                  </div>
                )}

                <Button type="submit" disabled={loginMutation.isPending} className="mt-2 h-12 w-full rounded-xl bg-slate-950 text-sm font-semibold text-white shadow-lg shadow-slate-950/10 transition hover:bg-slate-800 disabled:opacity-70">
                  {loginMutation.isPending ? (
                    <><span className="mr-2 h-4 w-4 animate-spin rounded-full border-2 border-white/35 border-t-white" />Signing you in…</>
                  ) : (
                    <>{content.buttonLabel}<ArrowRight className="ml-2 h-4 w-4" /></>
                  )}
                </Button>
              </form>
            </Form>

            <div className="mt-7 flex items-start gap-2.5 rounded-xl bg-slate-50 px-3.5 py-3 text-xs leading-5 text-slate-500">
              <ShieldCheck className="mt-0.5 h-4 w-4 shrink-0 text-slate-500" />
              Sign in with the account issued to you. Account status and sign-in attempt limits are checked securely.
            </div>
            <p className="mt-5 text-center text-sm text-slate-500">
              {kind === "platform" ? (
                <>Restaurant owner or staff? <Link href="/admin/login" className="font-semibold text-slate-900 underline underline-offset-4">Sign in to your restaurant</Link></>
              ) : (
                <>Platform administrator? <Link href="/platform/login" className="font-semibold text-slate-900 underline underline-offset-4">Sign in to platform</Link></>
              )}
            </p>
          </div>
        </div>

        <footer className="flex items-center justify-between gap-4 border-t border-slate-100 pt-5 text-[11px] text-slate-400">
          <span>© {new Date().getFullYear()} Eats</span>
          <span>{kind === "platform" ? "Platform operations" : "Restaurant workspace"}</span>
        </footer>
      </section>
    </main>
  );
}
