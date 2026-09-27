"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { useRouter } from "next/navigation";
import { loginStaff, type LoginResponse } from "@/server/actions/auth";
import { loginSchema, type LoginInput } from "@/lib/validations/auth";
import { toast } from "sonner";
import { Eye, EyeOff, Loader2, ArrowRight, Lock, Mail } from "lucide-react";
import { useMutation, useQueryClient } from "@tanstack/react-query";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";

export default function AdminLoginPage() {
  const router = useRouter();
  const queryClient = useQueryClient();
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<LoginInput>({
    resolver: zodResolver(loginSchema),
    defaultValues: {
      email: "",
      password: "",
    },
  });

  const emailValue = form.watch("email");
  const passwordValue = form.watch("password");
  const isFormFilled = Boolean(emailValue && passwordValue);

  const loginMutation = useMutation<LoginResponse, Error, LoginInput>({
    mutationFn: async (data: LoginInput) => {
      return await loginStaff(data);
    },
    onSuccess: (result) => {
      if ("error" in result) {
        toast.error(result.error);
        form.setError("root", { type: "manual", message: result.error });
        return;
      }

      if (result.success) {
        queryClient.invalidateQueries({ queryKey: ["user"] });
        queryClient.invalidateQueries({ queryKey: ["session"] });
        toast.success("Welcome back!");
        
        if (result.restaurantId) {
          router.push("/admin/dashboard");
        } else {
          router.push(result.redirectTo);
        }
      }
    },
    onError: () => {
      toast.error("An unexpected error occurred.");
    },
  });

  function onSubmit(data: LoginInput) {
    loginMutation.mutate(data);
  }

  return (
    <div className="min-h-screen w-full flex flex-col lg:grid lg:grid-cols-10 bg-[#FAFAFA] dark:bg-zinc-950 selection:bg-primary/30">
      {/* Left side (60% on large screens) */}
      <div className="hidden lg:block lg:col-span-6 relative w-full h-full bg-zinc-100 dark:bg-zinc-900">
        <div className="absolute inset-0 bg-primary/10 z-10" />
        <img 
          src="https://images.unsplash.com/photo-1555396273-367ea4eb4db5?q=80&w=2874&auto=format&fit=crop" 
          alt="Restaurant Ambiance" 
          className="absolute inset-0 w-full h-full object-cover grayscale-[20%]"
        />
        <div className="absolute bottom-16 left-16 z-20">
          <h2 className="text-5xl font-light text-white mb-4 tracking-tight">Elevate Your Service</h2>
          <p className="text-white/80 max-w-md text-lg font-light leading-relaxed">
            Manage your restaurant, track orders, and boost your sales with our refined, all-in-one platform.
          </p>
        </div>
      </div>

      {/* Right side (40% on large screens) */}
      <div className="flex-1 lg:col-span-4 flex flex-col justify-center p-8 sm:p-16 xl:p-24 relative">
        <div className="w-full max-w-sm mx-auto flex flex-col justify-center">
          
          {/* Header */}
          <div className="flex flex-col mb-16">
            <h1 className="text-3xl md:text-4xl font-bold text-zinc-900 dark:text-zinc-50 tracking-tight mb-3">
              Welcome back
            </h1>
            <p className="text-base text-zinc-500 dark:text-zinc-400">
              Please enter your details to sign in.
            </p>
          </div>

          {/* Form */}
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel className="text-xs font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
                      Email Address
                    </FormLabel>
                    <FormControl>
                      <div className="relative group mt-2">
                        <Mail className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground group-focus-within:text-primary transition-colors" />
                        <Input 
                          placeholder="admin@eats.com" 
                          {...field} 
                          disabled={loginMutation.isPending}
                          className="h-12 pl-10 pr-0 bg-transparent border-0 border-b border-zinc-300 dark:border-zinc-700 focus-visible:ring-0 focus-visible:border-primary transition-all rounded-none text-base shadow-none"
                        />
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
                    <div className="flex items-center justify-between">
                      <FormLabel className="text-xs font-semibold uppercase tracking-widest text-zinc-500 dark:text-zinc-400">
                        Password
                      </FormLabel>
                    </div>
                    <FormControl>
                      <div className="relative group mt-2">
                        <Lock className="absolute left-0 top-1/2 -translate-y-1/2 w-5 h-5 text-muted-foreground group-focus-within:text-primary transition-colors" />
                        <Input
                          type={showPassword ? "text" : "password"}
                          placeholder="••••••••"
                          {...field}
                          disabled={loginMutation.isPending}
                          className="h-12 pl-10 pr-10 bg-transparent border-0 border-b border-zinc-300 dark:border-zinc-700 focus-visible:ring-0 focus-visible:border-primary transition-all rounded-none text-base shadow-none"
                        />
                        <button
                          type="button"
                          className="absolute right-0 top-1/2 -translate-y-1/2 text-zinc-400 hover:text-primary transition-colors p-1"
                          onClick={() => setShowPassword(!showPassword)}
                          disabled={loginMutation.isPending}
                          tabIndex={-1}
                        >
                          {showPassword ? <EyeOff size={18} strokeWidth={1.5} /> : <Eye size={18} strokeWidth={1.5} />}
                        </button>
                      </div>
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

              {form.formState.errors.root && (
                <div className="p-4 bg-red-50 dark:bg-red-900/10 border border-red-100 dark:border-red-900/20 rounded-md text-sm font-medium text-red-600 dark:text-red-400 text-center">
                  {form.formState.errors.root.message}
                </div>
              )}

              <Button 
                type="submit" 
                className="w-full h-14 mt-10 rounded-sm bg-primary text-primary-foreground hover:bg-primary/90 text-sm font-semibold tracking-wide uppercase transition-all duration-300 flex items-center justify-center gap-2 shadow-xl shadow-primary/20 group"
                disabled={loginMutation.isPending || !isFormFilled}
              >
                {loginMutation.isPending ? (
                  <>
                    <Loader2 className="h-5 w-5 animate-spin" />
                    Authenticating...
                  </>
                ) : (
                  <>
                    Sign In to Portal
                    <ArrowRight className="w-4 h-4 opacity-70 group-hover:translate-x-1 group-hover:opacity-100 transition-transform" />
                  </>
                )}
              </Button>
            </form>
          </Form>

          {/* Footer */}
          <div className="mt-24">
            <p className="text-xs text-zinc-400 font-medium tracking-wide">
              &copy; {new Date().getFullYear()} EATS. ALL RIGHTS RESERVED.
            </p>
          </div>
        </div>
      </div>
    </div>
  );
}
