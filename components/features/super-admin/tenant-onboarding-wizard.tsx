"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { onboardNewTenant, type TenantOnboardingInput } from "@/server/actions/super-admin/onboarding";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from "@/components/ui/form";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { toast } from "sonner";
import { MapPin, Store, User, ChevronRight, ChevronLeft, CheckCircle2, Loader2, Eye, EyeOff } from "lucide-react";
import { cn } from "@/lib/utils";

// ─── Schema ────────────────────────────────────────────────────────────────────

const wizardSchema = z.object({
  // Step 1: Restaurant
  name:             z.string().min(2, "Name must be at least 2 characters"),
  slug:             z.string().min(2, "Slug is required").regex(/^[a-z0-9-]+$/, "Slug: lowercase, numbers, hyphens only"),
  contactName:      z.string().min(2, "Contact name required"),
  contactPhone:     z.string().regex(/^03\d{9}$/, "Must start with 03 and be 11 digits"),
  subscriptionTier: z.enum(["starter", "pro", "enterprise"]),
  // Step 2: Location & Finance
  latitude:         z.string().min(1, "Latitude required"),
  longitude:        z.string().min(1, "Longitude required"),
  baseDeliveryFee:  z.coerce.number().min(0),
  maxDeliveryRadiusKm: z.string().default("7.0"),
  commissionRate:   z.string().regex(/^\d+(\.\d{1,2})?$/, "e.g. 5.00"),
  fixedFeePerOrder: z.coerce.number().min(0),
  // Step 3: Admin User
  adminName:        z.string().min(2, "Admin name required"),
  adminEmail:       z.string().email("Valid email required"),
  adminPhone:       z.string().regex(/^03\d{9}$/, "Must start with 03 and be 11 digits"),
  adminPassword:    z.string().min(8, "Min 8 characters"),
});

type WizardValues = z.infer<typeof wizardSchema>;

const STEPS = [
  { id: 1, label: "Restaurant",   icon: Store },
  { id: 2, label: "Location",     icon: MapPin },
  { id: 3, label: "Admin User",   icon: User },
];

const TIER_LABELS = {
  starter:    { label: "Starter",    color: "text-zinc-600",   bg: "bg-zinc-100" },
  pro:        { label: "Pro",        color: "text-indigo-700", bg: "bg-indigo-100" },
  enterprise: { label: "Enterprise", color: "text-amber-700",  bg: "bg-amber-100" },
};

// ─── Component ────────────────────────────────────────────────────────────────

export function TenantOnboardingWizard({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const queryClient = useQueryClient();
  const [step, setStep] = useState(1);
  const [success, setSuccess] = useState<{ restaurantName: string; adminEmail: string } | null>(null);
  const [locating, setLocating] = useState(false);
  const [showPassword, setShowPassword] = useState(false);

  const form = useForm<WizardValues>({
    resolver: zodResolver(wizardSchema) as import("react-hook-form").Resolver<WizardValues>,
    defaultValues: {
      name: "", slug: "", contactName: "", contactPhone: "", subscriptionTier: "starter",
      latitude: "", longitude: "", baseDeliveryFee: 50, maxDeliveryRadiusKm: "7.0", commissionRate: "5.00", fixedFeePerOrder: 0,
      adminName: "", adminEmail: "", adminPhone: "", adminPassword: "",
    },
  });

  const mutation = useMutation({
    mutationFn: onboardNewTenant,
    onSuccess: (data) => {
      setSuccess({ restaurantName: data.restaurant.name, adminEmail: data.adminUser.email ?? "" });
      queryClient.invalidateQueries({ queryKey: ["super-admin", "restaurants"] });
      queryClient.invalidateQueries({ queryKey: ["super-admin", "global-users"] });
    },
    onError: (e) => toast.error(e instanceof Error ? e.message : "Onboarding failed"),
  });

  const STEP_FIELDS: Record<number, (keyof WizardValues)[]> = {
    1: ["name", "slug", "contactName", "contactPhone", "subscriptionTier"],
    2: ["latitude", "longitude", "baseDeliveryFee", "maxDeliveryRadiusKm", "commissionRate", "fixedFeePerOrder"],
    3: ["adminName", "adminEmail", "adminPhone", "adminPassword"],
  };

  async function nextStep() {
    const valid = await form.trigger(STEP_FIELDS[step]);
    if (valid) setStep(s => s + 1);
  }

  function handleClose() {
    form.reset();
    setStep(1);
    setSuccess(null);
    onClose();
  }

  function autoFillSlug() {
    const name = form.getValues("name");
    const slug = name.toLowerCase().replace(/\s+/g, "-").replace(/[^a-z0-9-]/g, "");
    form.setValue("slug", slug, { shouldValidate: true });
  }

  function getCurrentLocation() {
    setLocating(true);
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        form.setValue("latitude", pos.coords.latitude.toString(), { shouldValidate: true });
        form.setValue("longitude", pos.coords.longitude.toString(), { shouldValidate: true });
        setLocating(false);
      },
      () => { toast.error("Could not get location."); setLocating(false); }
    );
  }

  function onSubmit(values: any) {
    mutation.mutate(values as TenantOnboardingInput);
  }

  return (
    <Dialog open={open} onOpenChange={handleClose}>
      <DialogContent className="sm:max-w-[900px] w-[95vw] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Store className="w-5 h-5 text-primary" />
            Onboard New Tenant
          </DialogTitle>
          <DialogDescription>
            Complete 3 steps to create the restaurant and its first admin user in one atomic operation.
          </DialogDescription>
        </DialogHeader>

        {success ? (
          <div className="py-8 text-center space-y-4">
            <CheckCircle2 className="w-16 h-16 text-emerald-500 mx-auto" />
            <div>
              <h3 className="text-lg font-semibold">{success.restaurantName} is live!</h3>
              <p className="text-sm text-zinc-500 mt-1">
                Admin account created for <span className="font-medium text-zinc-800">{success.adminEmail}</span>.
              </p>
              <p className="text-xs text-zinc-400 mt-1">They can log in immediately with the password you set.</p>
            </div>
            <Button onClick={handleClose}>Close</Button>
          </div>
        ) : (
          <Form {...form}>
            <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8">
              {/* Step Progress */}
              <div className="flex items-center justify-center max-w-2xl mx-auto gap-0">
                {STEPS.map((s, i) => {
                  const Icon = s.icon;
                  const isActive = step === s.id;
                  const isDone = step > s.id;
                  return (
                    <div key={s.id} className="flex items-center flex-1 last:flex-none">
                      <div className={cn(
                        "flex items-center gap-2 rounded-lg px-3 py-2 text-sm font-medium transition-all",
                        isActive ? "bg-primary text-primary-foreground" : isDone ? "text-emerald-700" : "text-zinc-400"
                      )}>
                        {isDone ? <CheckCircle2 className="w-4 h-4" /> : <Icon className="w-4 h-4" />}
                        <span className="hidden sm:inline">{s.label}</span>
                      </div>
                      {i < STEPS.length - 1 && (
                        <div className={cn("h-px flex-1 mx-1", isDone ? "bg-emerald-400" : "bg-zinc-200")} />
                      )}
                    </div>
                  );
                })}
              </div>

              {/* Step 1: Restaurant Info */}
              {step === 1 && (
                <div className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control as any} name="name" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Restaurant Name</FormLabel>
                        <FormControl>
                          <Input placeholder="Classy Crave" {...field} onBlur={() => { field.onBlur(); autoFillSlug(); }} />
                        </FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control as any} name="slug" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>URL Slug</FormLabel>
                        <FormControl><Input placeholder="classy-crave" {...field} /></FormControl>
                        <FormDescription className="text-xs">Auto-filled from name</FormDescription>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control as any} name="contactName" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Contact Name</FormLabel>
                        <FormControl><Input placeholder="Ahmed Ali" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control as any} name="contactPhone" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Contact Phone</FormLabel>
                        <FormControl><Input placeholder="+923001234567" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                  <FormField control={form.control as any} name="subscriptionTier" render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Subscription Tier</FormLabel>
                      <div className="grid grid-cols-3 gap-3">
                        {(["starter", "pro", "enterprise"] as const).map(tier => {
                          const t = TIER_LABELS[tier];
                          return (
                            <div key={tier}
                              onClick={() => form.setValue("subscriptionTier", tier, { shouldValidate: true })}
                              className={cn(
                                "border rounded-lg p-3 cursor-pointer transition-all text-center",
                                field.value === tier ? "border-primary ring-2 ring-primary/20" : "hover:border-zinc-400"
                              )}>
                              <span className={cn("text-xs font-semibold px-2 py-0.5 rounded-full", t.bg, t.color)}>
                                {t.label}
                              </span>
                            </div>
                          );
                        })}
                      </div>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
              )}

              {/* Step 2: Location & Finance */}
              {step === 2 && (
                <div className="space-y-4">
                  <div className="flex items-end gap-3">
                    <div className="grid grid-cols-2 gap-3 flex-1">
                      <FormField control={form.control as any} name="latitude" render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Latitude</FormLabel>
                          <FormControl><Input placeholder="31.5204" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                      <FormField control={form.control as any} name="longitude" render={({ field }: any) => (
                        <FormItem>
                          <FormLabel>Longitude</FormLabel>
                          <FormControl><Input placeholder="74.3587" {...field} /></FormControl>
                          <FormMessage />
                        </FormItem>
                      )} />
                    </div>
                    <Button type="button" variant="outline" size="sm" onClick={getCurrentLocation} disabled={locating} className="shrink-0">
                      {locating ? <Loader2 className="w-4 h-4 animate-spin" /> : <MapPin className="w-4 h-4 mr-1" />}
                      {locating ? "Locating..." : "My Location"}
                    </Button>
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control as any} name="baseDeliveryFee" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Base Delivery Fee (PKR)</FormLabel>
                        <FormControl><Input type="number" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control as any} name="maxDeliveryRadiusKm" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Max Delivery Radius (km)</FormLabel>
                        <FormControl><Input placeholder="7.0" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control as any} name="commissionRate" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Commission Rate (%)</FormLabel>
                        <FormControl><Input placeholder="5.00" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control as any} name="fixedFeePerOrder" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Fixed Fee Per Order (PKR)</FormLabel>
                        <FormControl><Input type="number" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                </div>
              )}

              {/* Step 3: Admin User */}
              {step === 3 && (
                <div className="space-y-4">
                  <div className="p-3 bg-indigo-50 border border-indigo-100 rounded-lg text-xs text-indigo-800">
                    This creates the primary admin account. They can log in immediately and create more staff.
                  </div>
                  <div className="grid grid-cols-2 gap-4">
                    <FormField control={form.control as any} name="adminName" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Admin Full Name</FormLabel>
                        <FormControl><Input placeholder="Ali Hassan" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                    <FormField control={form.control as any} name="adminPhone" render={({ field }: any) => (
                      <FormItem>
                        <FormLabel>Admin Phone</FormLabel>
                        <FormControl><Input placeholder="+923001234567" {...field} /></FormControl>
                        <FormMessage />
                      </FormItem>
                    )} />
                  </div>
                  <FormField control={form.control as any} name="adminEmail" render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Admin Email</FormLabel>
                      <FormControl><Input type="email" placeholder="admin@restaurant.com" {...field} /></FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                  <FormField control={form.control as any} name="adminPassword" render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Temporary Password</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Input type={showPassword ? "text" : "password"} placeholder="Min. 8 characters" {...field} />
                          <Button 
                            type="button" 
                            variant="ghost" 
                            size="sm" 
                            className="absolute right-0 top-0 h-full px-3 py-2 hover:bg-transparent text-muted-foreground" 
                            onClick={() => setShowPassword(!showPassword)}
                          >
                            {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                          </Button>
                        </div>
                      </FormControl>
                      <FormDescription className="text-xs">Tenant should change this after first login.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
              )}

              {/* Footer Nav */}
              <div className="flex items-center justify-between pt-4 border-t">
                <div className="flex-1">
                  {step > 1 && (
                    <Button type="button" variant="ghost" onClick={() => setStep(s => s - 1)}>
                      <ChevronLeft className="w-4 h-4 mr-1" /> Back
                    </Button>
                  )}
                </div>
                <div className="flex gap-2">
                  {step < 3 ? (
                    <Button type="button" onClick={nextStep}>
                      Next <ChevronRight className="w-4 h-4 ml-1" />
                    </Button>
                  ) : (
                    <Button type="submit" disabled={mutation.isPending}>
                      {mutation.isPending ? (
                        <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Onboarding...</>
                      ) : (
                        "Complete Onboarding"
                      )}
                    </Button>
                  )}
                </div>
              </div>
            </form>
          </Form>
        )}
      </DialogContent>
    </Dialog>
  );
}
