"use client";

import { useEffect, useState, type FormEvent } from "react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { zodResolver } from "@hookform/resolvers/zod";
import { ArrowLeft, Eye, EyeOff, LockKeyhole, Mail } from "lucide-react";
import { useForm } from "react-hook-form";
import { loginEmailSchema, loginSchema, type LoginInput } from "@/lib/validations/auth";
import type { LoginEmailCheckResponse, LoginResponse } from "@/server/actions/auth";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";

type PortalKind = "restaurant" | "platform";
type LoginAction = (input: LoginInput) => Promise<LoginResponse>;
type EmailCheckAction = (email: string) => Promise<LoginEmailCheckResponse>;

const PORTAL_CONTENT: Record<PortalKind, { title: string; help: string }> = {
  restaurant: {
    title: "Welcome back",
    help: "Need help signing in? Contact your restaurant administrator.",
  },
  platform: {
    title: "Platform Access",
    help: "Use the account issued to you.",
  },
};

export function PortalLogin({ kind, checkEmail, login }: { kind: PortalKind; checkEmail: EmailCheckAction; login: LoginAction }) {
  const content = PORTAL_CONTENT[kind];
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);
  const [step, setStep] = useState<"email" | "password">("email");

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    mode: "onTouched",
    shouldFocusError: true,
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
      form.setError("root", { type: "server", message: "Unable to sign in right now. Please try again." });
    },
  });

  const emailCheckMutation = useMutation<LoginEmailCheckResponse, Error, string>({
    mutationFn: checkEmail,
    onSuccess: (result) => {
      if ("error" in result) {
        form.setError("root", { type: "server", message: result.error });
      } else if (!result.exists) {
        form.setError("root", { type: "not-found", message: "No account found for this email. Check the address and try again." });
      } else {
        form.clearErrors("root");
        setStep("password");
      }
    },
    onError: () => {
      form.setError("root", { type: "server", message: "Unable to verify that email right now. Please try again." });
    },
  });

  const submit = (values: LoginInput) => {
    if (loginMutation.isPending) return;
    form.clearErrors("root");
    loginMutation.mutate(values);
  };

  useEffect(() => {
    if (step !== "password") return;
    const frame = requestAnimationFrame(() => form.setFocus("password"));
    return () => cancelAnimationFrame(frame);
  }, [form, step]);

  const handleSubmit = (event: FormEvent<HTMLFormElement>) => {
    if (step === "password") {
      void form.handleSubmit(submit)(event);
      return;
    }

    event.preventDefault();
    if (emailCheckMutation.isPending) return;
    form.clearErrors();
    const result = loginEmailSchema.safeParse(form.getValues("email"));
    if (!result.success) {
      const issue = result.error.issues[0];
      form.setError("email", { type: "validate", message: issue?.message ?? "Enter a valid email address." });
      form.setFocus("email");
      return;
    }

    form.setValue("email", result.data, { shouldDirty: true, shouldValidate: false });
    emailCheckMutation.mutate(result.data);
  };

  return (
    <main className="auth-light relative isolate grid min-h-svh place-items-center overflow-hidden bg-muted/35 px-4 py-8 text-foreground sm:px-6">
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
      <section className="w-full max-w-[420px]" aria-labelledby="login-title">
        <Card
          className="rounded-2xl border border-white/75 bg-transparent text-card-foreground shadow-[0_24px_80px_-24px_rgba(15,23,42,0.28)] ring-1 ring-slate-900/5"
          style={{
            backgroundColor: "rgba(255, 255, 255, 0.38)",
            backdropFilter: "blur(28px) saturate(155%)",
            WebkitBackdropFilter: "blur(28px) saturate(155%)",
          }}
        >
          <CardHeader className="space-y-5 p-6 pb-4 sm:p-8 sm:pb-5">
            <div className="flex items-center gap-4">
              <Image src="/Eats/Logo.png" alt="" width={40} height={40} className="block size-10 shrink-0 object-contain" priority />
              <span className="text-[21px] font-bold leading-none tracking-tight">Eats</span>
            </div>
            <div className="space-y-1.5">
              <CardTitle id="login-title" className="text-2xl font-semibold tracking-tight">{content.title}</CardTitle>
              <CardDescription className="text-sm leading-6">
                {step === "email" ? "Enter your email address to continue." : "Enter your password to sign in."}
              </CardDescription>
            </div>
          </CardHeader>

          <CardContent className="px-6 pb-6 sm:px-8 sm:pb-8">
            <Form {...form}>
              <form onSubmit={handleSubmit} className="space-y-5" noValidate>
                {step === "email" ? (
                  <FormField
                    control={form.control}
                    name="email"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Email</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <Mail aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              {...field}
                              type="email"
                              autoComplete="username"
                              inputMode="email"
                              autoCapitalize="none"
                              spellCheck={false}
                              maxLength={254}
                              placeholder="you@restaurant.com"
                              disabled={loginMutation.isPending || emailCheckMutation.isPending}
                              className="h-11 border-white/90 bg-white/75 pl-10 shadow-sm focus-visible:bg-white"
                            />
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                ) : (
                  <div className="flex min-h-12 items-center justify-between gap-3 rounded-lg border border-white/80 bg-white/45 px-3.5 py-2.5">
                    <div className="flex min-w-0 items-center gap-2.5">
                      <Mail aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                      <span className="truncate text-sm font-medium">{form.getValues("email")}</span>
                    </div>
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={loginMutation.isPending || emailCheckMutation.isPending}
                      onClick={() => {
                        form.clearErrors();
                        form.setValue("password", "");
                        setShowPassword(false);
                        setStep("email");
                      }}
                      className="h-9 shrink-0 px-2.5 text-primary"
                    >
                      <ArrowLeft aria-hidden="true" className="mr-1.5 size-4" />
                      Change
                    </Button>
                  </div>
                )}

                {step === "password" && (
                  <FormField
                    control={form.control}
                    name="password"
                    render={({ field }) => (
                      <FormItem>
                        <FormLabel>Password</FormLabel>
                        <FormControl>
                          <div className="relative">
                            <LockKeyhole aria-hidden="true" className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
                            <Input
                              {...field}
                              type={showPassword ? "text" : "password"}
                              autoComplete="current-password"
                              maxLength={256}
                              placeholder="Enter your password"
                              disabled={loginMutation.isPending || emailCheckMutation.isPending}
                              className="h-11 border-white/90 bg-white/75 pl-10 pr-12 shadow-sm focus-visible:bg-white"
                            />
                            <button
                              type="button"
                              aria-label={showPassword ? "Hide password" : "Show password"}
                              aria-pressed={showPassword}
                              onClick={() => setShowPassword((visible) => !visible)}
                              disabled={loginMutation.isPending}
                              className="absolute right-1.5 top-1/2 inline-flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground outline-none hover:bg-muted hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2 disabled:opacity-50"
                            >
                              {showPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}
                            </button>
                          </div>
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )}
                  />
                )}

                {form.formState.errors.root?.message && (
                  <Alert variant="destructive" role="alert">
                    <AlertDescription>{form.formState.errors.root.message}</AlertDescription>
                  </Alert>
                )}

                <Button type="submit" disabled={loginMutation.isPending || emailCheckMutation.isPending} className="h-11 w-full bg-primary font-semibold text-primary-foreground hover:bg-primary/90">
                  {loginMutation.isPending ? "Signing in…" : emailCheckMutation.isPending ? "Checking email…" : step === "email" ? "Continue" : "Sign In"}
                </Button>
              </form>
            </Form>

            <p className="mt-5 text-center text-xs leading-5 text-muted-foreground">{content.help}</p>
          </CardContent>
        </Card>
        <p className="mt-5 text-center text-xs text-muted-foreground">© Eats</p>
      </section>
    </main>
  );
}
