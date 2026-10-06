"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, type ReactNode } from "react";
import { useMutation } from "@tanstack/react-query";
import { ArrowLeft, ArrowRight, Check, Eye, EyeOff, Store, X } from "lucide-react";
import { createManagedRestaurant, isManagedRestaurantAdminEmailAvailable } from "@/server/actions/super-admin/restaurants";
import { restaurantFeaturesSchema, type RestaurantFeatures } from "@/lib/restaurant-features";
import type { BusinessHours } from "@/lib/store-hours";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Textarea } from "@/components/ui/textarea";
import { TimePicker } from "@/components/ui/time-picker";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Badge } from "@/components/ui/badge";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { toast } from "sonner";
import { z } from "zod";
import { businessHoursSchema } from "@/lib/store-hours";
import { socialLinksSchema } from "@/lib/validations/restaurant-profile";
import { SearchableOption } from "./searchable-option";

type Model = "listing" | "digital" | "commerce";
type FormState = {
  name: string; slug: string; citySlug: string; model: Model; isActive: boolean; headline: string; description: string; location: string; latitude: string; longitude: string; contactName: string; contactPhone: string; phoneNumber: string; contactEmail: string; logoUrl: string; bannerUrl: string; discoveryKeywords: string;
  subscriptionTier: "starter" | "pro" | "enterprise"; commissionRate: string; fixedFeePerOrder: string; baseDeliveryFee: string; extraFeePerKm: string; baseDeliveryDistanceKm: string; maxDeliveryRadiusKm: string;
  features: RestaurantFeatures; cashOnDelivery: boolean; jazzCash: boolean; jazzTitle: string; jazzNumber: string; easyPaisa: boolean; easyTitle: string; easyNumber: string; bank: boolean; bankTitle: string; bankNumber: string; bankName: string; iban: string;
  adminName: string; adminEmail: string; adminPhone: string; adminPassword: string;
  businessHours: BusinessHours;
  socialLinks: { facebook: string; instagram: string; whatsapp: string; tiktok: string };
};
const defaults: FormState = {
  name: "", slug: "", citySlug: "", model: "commerce", isActive: false, headline: "", description: "", location: "", latitude: "0", longitude: "0", contactName: "", contactPhone: "", phoneNumber: "", contactEmail: "", logoUrl: "", bannerUrl: "", discoveryKeywords: "",
  subscriptionTier: "starter", commissionRate: "0", fixedFeePerOrder: "0", baseDeliveryFee: "50", extraFeePerKm: "20", baseDeliveryDistanceKm: "2", maxDeliveryRadiusKm: "7",
  features: { whatsapp: false, qr: true, delivery: true, pickup: true, dineIn: true, onlineStore: true }, cashOnDelivery: true, jazzCash: false, jazzTitle: "", jazzNumber: "", easyPaisa: false, easyTitle: "", easyNumber: "", bank: false, bankTitle: "", bankNumber: "", bankName: "", iban: "",
  adminName: "", adminEmail: "", adminPhone: "", adminPassword: "",
  businessHours: { enabled: false, timeZone: "Asia/Karachi", days: { sun: { enabled: false, opensAt: "09:00", closesAt: "22:00" }, mon: { enabled: false, opensAt: "09:00", closesAt: "22:00" }, tue: { enabled: false, opensAt: "09:00", closesAt: "22:00" }, wed: { enabled: false, opensAt: "09:00", closesAt: "22:00" }, thu: { enabled: false, opensAt: "09:00", closesAt: "22:00" }, fri: { enabled: false, opensAt: "09:00", closesAt: "22:00" }, sat: { enabled: false, opensAt: "09:00", closesAt: "22:00" } }, closedDates: [] },
  socialLinks: { facebook: "", instagram: "", whatsapp: "", tiktok: "" },
};
const sections = ["Business", "Model & setup", "Owner & review"] as const;

const requiredPakistaniPhone = z.string().trim().regex(/^03\d{9}$/, "Enter exactly 11 digits starting with 03, e.g. 03026767428.");
const optionalPakistaniPhone = z.union([z.literal(""), z.string().trim().regex(/^03\d{9}$/, "Enter exactly 11 digits starting with 03, e.g. 03026767428.")]);
const optionalEmail = z.union([z.literal(""), z.string().trim().email("Enter a valid email address.").max(255, "Email must be 255 characters or fewer.")]);
const coordinate = (min: number, max: number, label: string) => z.string().trim().max(32, `${label} must be 32 characters or fewer.`).refine((value) => value === "" || (Number.isFinite(Number(value)) && Number(value) >= min && Number(value) <= max), `${label} must be between ${min} and ${max}.`);
const moneyInteger = (label: string, maximum = 100_000_000) => z.string().trim().regex(/^\d+$/, `${label} must be a whole number.`).refine((value) => Number(value) <= maximum, `${label} must be ${maximum.toLocaleString()} or less.`);
const decimal = (label: string, maximum: number) => z.string().trim().regex(/^\d{1,3}(?:\.\d{1,2})?$/, `${label} must be a number with up to 2 decimal places.`).refine((value) => Number(value) <= maximum, `${label} must be ${maximum} or less.`);

const identityStepSchema = z.object({
  name: z.string().trim().min(2, "Restaurant name must be at least 2 characters.").max(120, "Restaurant name must be 120 characters or fewer."),
  slug: z.string().trim().min(2, "Slug must be at least 2 characters.").max(80, "Slug must be 80 characters or fewer.").regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use lowercase letters, numbers, and single hyphens only."),
  citySlug: z.string().trim().min(2, "Choose a city.").max(80),
  contactPhone: requiredPakistaniPhone,
  contactName: z.string().trim().max(120, "Contact name must be 120 characters or fewer."),
  phoneNumber: optionalPakistaniPhone,
  contactEmail: optionalEmail,
  location: z.string().trim().max(300, "Address must be 300 characters or fewer."),
  latitude: coordinate(-90, 90, "Latitude"),
  longitude: coordinate(-180, 180, "Longitude"),
  headline: z.string().trim().max(160, "Headline must be 160 characters or fewer."),
  description: z.string().trim().max(2000, "Description must be 2,000 characters or fewer."),
  discoveryKeywords: z.array(z.string().trim().min(1, "Enter a keyword.").max(40, "Each keyword must be 40 characters or fewer.")).max(5, "Use no more than 5 keywords."),
  socialLinks: socialLinksSchema,
});

const paymentSetupSchema = z.object({
  cashOnDelivery: z.boolean(),
  jazzCash: z.object({ enabled: z.boolean(), accountTitle: z.string().trim().max(120), accountNumber: z.string().trim().max(80) }),
  easyPaisa: z.object({ enabled: z.boolean(), accountTitle: z.string().trim().max(120), accountNumber: z.string().trim().max(80) }),
  bankTransfer: z.object({ enabled: z.boolean(), accountTitle: z.string().trim().max(120), accountNumber: z.string().trim().max(80), bankName: z.string().trim().max(120), iban: z.string().trim().max(80) }),
}).superRefine((payments, context) => {
  const methods = [["jazzCash", "JazzCash", payments.jazzCash], ["easyPaisa", "EasyPaisa", payments.easyPaisa], ["bankTransfer", "Bank transfer", payments.bankTransfer]] as const;
  for (const [key, label, method] of methods) {
    if (!method.enabled) continue;
    if (method.accountTitle.length < 2) context.addIssue({ code: "custom", path: [key, "accountTitle"], message: `${label} account title must be at least 2 characters.` });
    if (method.accountNumber.length < 5) context.addIssue({ code: "custom", path: [key, "accountNumber"], message: `Enter a valid ${label} account number (at least 5 characters).` });
    if (key === "bankTransfer" && method.bankName.trim().length < 2) context.addIssue({ code: "custom", path: [key, "bankName"], message: "Bank name must be at least 2 characters." });
  }
});

const setupStepSchema = z.object({
  features: restaurantFeaturesSchema,
  subscriptionTier: z.enum(["starter", "pro", "enterprise"]),
  commissionRate: decimal("Commission", 100),
  fixedFeePerOrder: moneyInteger("Fixed fee"),
  baseDeliveryFee: moneyInteger("Base delivery fee"),
  extraFeePerKm: moneyInteger("Extra fee per km"),
  baseDeliveryDistanceKm: decimal("Base delivery distance", 500),
  maxDeliveryRadiusKm: decimal("Maximum delivery radius", 500),
  payments: paymentSetupSchema,
  businessHours: businessHoursSchema,
});

const adminStepSchema = z.object({
  adminName: z.string().trim().min(2, "Admin name must be at least 2 characters.").max(120, "Admin name must be 120 characters or fewer."),
  adminEmail: z.string().trim().email("Enter a valid admin email.").max(255, "Email must be 255 characters or fewer."),
  adminPhone: requiredPakistaniPhone,
  adminPassword: z.string().min(12, "Temporary password must be at least 12 characters.").max(200, "Temporary password must be 200 characters or fewer."),
});

function zodFieldErrors(error: z.ZodError): Record<string, string> {
  return Object.fromEntries(error.issues.map((issue) => {
    const path = issue.path.map(String);
    const key = path[0] === "socialLinks" ? path[1] ?? "socialLinks" : path[0] === "payments" ? path.slice(1).join(".") : path[0] ?? "form";
    return [key, issue.message];
  }));
}

export function RestaurantOnboarding({ cities }: { cities: { citySlug: string; cityName: string; mapRegionCode: string | null; mapRegionName: string | null }[] }) {
  const router = useRouter();
  const [step, setStep] = useState(0);
  const [form, setForm] = useState<FormState>({ ...defaults, citySlug: cities[0]?.citySlug ?? "" });
  const [keywords, setKeywords] = useState<string[]>([]);
  const [keywordDraft, setKeywordDraft] = useState("");
  const [showAdminPassword, setShowAdminPassword] = useState(false);
  const [adminEmailStatus, setAdminEmailStatus] = useState<"idle" | "checking" | "available">("idle");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const mutation = useMutation({
    mutationFn: () => createManagedRestaurant({
      name: form.name, slug: form.slug, citySlug: form.citySlug, model: form.model, isActive: false, headline: form.headline, description: form.description, location: form.location, latitude: form.latitude, longitude: form.longitude, contactName: form.contactName, contactPhone: form.contactPhone, phoneNumber: form.phoneNumber, contactEmail: form.contactEmail, logoUrl: form.logoUrl, bannerUrl: form.bannerUrl, socialLinks: form.socialLinks,
      discoveryKeywords: [...keywords, ...keywordDraft.split(",").map((word) => word.trim()).filter(Boolean)], subscriptionTier: form.subscriptionTier, commissionRate: form.commissionRate, fixedFeePerOrder: Number(form.fixedFeePerOrder), baseDeliveryFee: Number(form.baseDeliveryFee), extraFeePerKm: Number(form.extraFeePerKm), baseDeliveryDistanceKm: form.baseDeliveryDistanceKm, maxDeliveryRadiusKm: form.maxDeliveryRadiusKm,
      features: restaurantFeaturesSchema.parse(form.features), businessHours: form.businessHours, paymentOptions: { cashOnDelivery: form.cashOnDelivery, jazzCash: { enabled: form.jazzCash, accountTitle: form.jazzTitle, accountNumber: form.jazzNumber }, easyPaisa: { enabled: form.easyPaisa, accountTitle: form.easyTitle, accountNumber: form.easyNumber }, bankTransfer: { enabled: form.bank, accountTitle: form.bankTitle, accountNumber: form.bankNumber, bankName: form.bankName, iban: form.iban } },
      adminName: form.adminName, adminEmail: form.adminEmail, adminPhone: form.adminPhone, adminPassword: form.adminPassword,
    }),
    onSuccess: ({ restaurant }) => { toast.success("Restaurant created"); router.push(`/super-admin/restaurants/${restaurant.id}`); router.refresh(); },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : "Could not create restaurant"),
  });
  function set<K extends keyof FormState>(key: K, value: FormState[K]) { setForm((current) => ({ ...current, [key]: value })); setErrors({}); if (key === "adminEmail") setAdminEmailStatus("idle"); }
  async function checkAdminEmail(email = form.adminEmail) {
    const parsed = z.string().trim().email("Enter a valid admin email.").max(255, "Email must be 255 characters or fewer.").safeParse(email);
    if (!parsed.success) return false;
    setAdminEmailStatus("checking");
    try {
      const available = await isManagedRestaurantAdminEmailAvailable(parsed.data.toLowerCase());
      if (!available) {
        setErrors((current) => ({ ...current, adminEmail: "This email is already linked to an Eats account. Use a different email." }));
        setAdminEmailStatus("idle");
        return false;
      }
      setErrors((current) => { const next = { ...current }; delete next.adminEmail; return next; });
      setAdminEmailStatus("available");
      return true;
    } catch {
      setAdminEmailStatus("idle");
      toast.error("Could not check this email right now. Please try again.");
      return false;
    }
  }
  function setFeature(key: keyof RestaurantFeatures, value: boolean) { setForm((current) => ({ ...current, features: { ...current.features, [key]: value } })); setErrors({}); }
  function addKeywords(values: string[]) {
    const candidates = values.map((value) => value.trim()).filter(Boolean);
    if (!candidates.length) return;
    const next = [...keywords];
    for (const candidate of candidates) {
      if (candidate.length > 40) { setErrors({ discoveryKeywords: "Each keyword must be 40 characters or fewer." }); return; }
      if (next.some((keyword) => keyword.toLocaleLowerCase() === candidate.toLocaleLowerCase())) continue;
      if (next.length >= 5) { setErrors({ discoveryKeywords: "Use no more than 5 keywords." }); return; }
      next.push(candidate);
    }
    setKeywords(next);
    setKeywordDraft("");
    setErrors({});
  }
  function selectModel(model: Model) {
    const presets: Record<Model, RestaurantFeatures> = {
      listing: { onlineStore: false, dineIn: false, pickup: false, delivery: false, qr: false, whatsapp: false },
      digital: { onlineStore: true, dineIn: true, pickup: true, delivery: false, qr: true, whatsapp: false },
      commerce: { onlineStore: true, dineIn: true, pickup: true, delivery: true, qr: true, whatsapp: true },
    };
    setForm((current) => ({ ...current, model, features: presets[model] }));
    setErrors({});
  }
  function validateCurrentStep() {
    const payments = {
      cashOnDelivery: form.cashOnDelivery,
      jazzCash: { enabled: form.jazzCash, accountTitle: form.jazzTitle, accountNumber: form.jazzNumber },
      easyPaisa: { enabled: form.easyPaisa, accountTitle: form.easyTitle, accountNumber: form.easyNumber },
      bankTransfer: { enabled: form.bank, accountTitle: form.bankTitle, accountNumber: form.bankNumber, bankName: form.bankName, iban: form.iban },
    };
    const result = step === 0
      ? identityStepSchema.safeParse({ ...form, discoveryKeywords: [...keywords, ...keywordDraft.split(",").map((word) => word.trim()).filter(Boolean)] })
      : step === 1
        ? setupStepSchema.safeParse({ ...form, payments })
        : adminStepSchema.safeParse(form);
    if (!result.success) {
      setErrors(zodFieldErrors(result.error));
      return false;
    }
    setErrors({});
    return true;
  }
  function next() {
    if (!validateCurrentStep()) return;
    if (step < 2) setStep(step + 1);
  }
  async function createRestaurant() {
    if (!validateCurrentStep() || !(await checkAdminEmail())) return;
    mutation.mutate();
  }
  return <div className="space-y-6 pb-8">
    <div><Button asChild variant="ghost" size="sm" className="mb-2"><Link href="/super-admin/restaurants"><ArrowLeft className="mr-2 size-4" />All Restaurants</Link></Button><div className="flex flex-wrap items-end justify-between gap-4"><div><h1 className="text-2xl font-semibold tracking-tight">Add Restaurant</h1><p className="mt-1 text-sm text-muted-foreground">Create the tenant, initial admin and platform configuration together.</p></div><Badge variant="outline">Step {step + 1} of 3</Badge></div></div>
    <div className="grid grid-cols-3 gap-2">{sections.map((label, index) => <div key={label} className={`border-b-2 py-2 text-sm ${index === step ? "border-primary font-medium text-foreground" : index < step ? "border-emerald-500 text-muted-foreground" : "border-muted text-muted-foreground"}`}><span className="mr-2 inline-flex size-5 items-center justify-center rounded-full bg-muted text-xs">{index < step ? <Check className="size-3" /> : index + 1}</span>{label}</div>)}</div>
    {Object.keys(errors).length > 0 && <div role="alert" className="rounded-md border border-destructive/30 bg-destructive/5 p-3 text-sm text-destructive"><p className="font-medium">Please correct these fields before continuing:</p><ul className="mt-1 list-inside list-disc">{Object.entries(errors).map(([field, message]) => <li key={field}><span className="font-medium">{field.replaceAll(/([A-Z])/g, " $1").replaceAll(".", " · ")}</span>: {message}</li>)}</ul></div>}
    {step === 0 && <Card><CardHeader><CardTitle>Business identity</CardTitle><CardDescription>Set the public identity and where the restaurant operates.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2">
      <Field label="Restaurant name *" error={errors.name}><Input maxLength={120} aria-invalid={Boolean(errors.name)} value={form.name} onChange={(e) => { const value = e.target.value; set("name", value); if (!form.slug) set("slug", slugify(value)); }} /></Field><Field label="Unique URL slug *" error={errors.slug}><Input maxLength={80} aria-invalid={Boolean(errors.slug)} value={form.slug} onChange={(e) => set("slug", slugify(e.target.value))} /><p className="text-xs text-muted-foreground">/{form.citySlug}/{form.slug || "restaurant"}</p></Field>
      <Field label="City / mapped tehsil *" error={errors.citySlug}><SearchableOption value={form.citySlug} onValueChange={(value) => set("citySlug", value)} items={cities.map((city) => ({ value: city.citySlug, label: city.mapRegionName ? `${city.cityName} · ${city.mapRegionName} tehsil` : city.cityName }))} placeholder="Choose a city" searchPlaceholder="Search cities and tehsils…" emptyMessage="No active city or tehsil matches." invalid={Boolean(errors.citySlug)} /><p className="text-xs text-muted-foreground">Choose the city marketplace this restaurant belongs to. Tehsil appears when the city has a map assignment.</p></Field><Field label="Primary contact *" error={errors.contactPhone}><Input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={11} aria-invalid={Boolean(errors.contactPhone)} value={form.contactPhone} onChange={(e) => set("contactPhone", e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="03026767428" /></Field>
      <Field label="Contact person" error={errors.contactName}><Input maxLength={120} aria-invalid={Boolean(errors.contactName)} value={form.contactName} onChange={(e) => set("contactName", e.target.value)} /></Field><Field label="Public phone" error={errors.phoneNumber}><Input type="tel" inputMode="numeric" maxLength={11} aria-invalid={Boolean(errors.phoneNumber)} value={form.phoneNumber} onChange={(e) => set("phoneNumber", e.target.value.replace(/\D/g, "").slice(0, 11))} placeholder="03026767428" /></Field><Field label="Contact email" error={errors.contactEmail}><Input type="email" maxLength={255} aria-invalid={Boolean(errors.contactEmail)} value={form.contactEmail} onChange={(e) => set("contactEmail", e.target.value)} /></Field><Field label="Address" error={errors.location}><Input maxLength={300} aria-invalid={Boolean(errors.location)} value={form.location} onChange={(e) => set("location", e.target.value)} /></Field>
      <Field label="Map latitude" error={errors.latitude}><Input inputMode="decimal" maxLength={32} aria-invalid={Boolean(errors.latitude)} value={form.latitude} onChange={(e) => set("latitude", e.target.value)} /></Field><Field label="Map longitude" error={errors.longitude}><Input inputMode="decimal" maxLength={32} aria-invalid={Boolean(errors.longitude)} value={form.longitude} onChange={(e) => set("longitude", e.target.value)} /></Field>
      <Field label="Short headline" error={errors.headline}><Input maxLength={160} aria-invalid={Boolean(errors.headline)} value={form.headline} onChange={(e) => set("headline", e.target.value)} /></Field><Field label="Discovery keywords" error={errors.discoveryKeywords}><div className="space-y-2"><div className="flex flex-wrap gap-1.5">{keywords.map((keyword) => <Badge key={keyword} variant="secondary" className="gap-1">{keyword}<button type="button" aria-label={`Remove ${keyword}`} className="rounded-full hover:text-destructive" onClick={() => { setKeywords((current) => current.filter((item) => item !== keyword)); setErrors({}); }}><X className="size-3" /></button></Badge>)}</div><Input maxLength={40} aria-invalid={Boolean(errors.discoveryKeywords)} value={keywordDraft} onChange={(event) => setKeywordDraft(event.target.value)} onKeyDown={(event) => { if (event.key === "Enter" || event.key === ",") { event.preventDefault(); addKeywords([keywordDraft]); } }} onBlur={() => { if (keywordDraft.trim()) addKeywords(keywordDraft.split(",")); }} placeholder="Type a keyword and press Enter" /><p className="text-xs text-muted-foreground">Press Enter or comma to add · up to 5 keywords · 40 characters each.</p></div></Field>{(["facebook", "instagram", "whatsapp", "tiktok"] as const).map((network) => <Field key={network} label={`${network[0]!.toUpperCase()}${network.slice(1)} URL`} error={errors[network]}><Input type="url" maxLength={500} aria-invalid={Boolean(errors[network])} value={form.socialLinks[network]} onChange={(e) => set("socialLinks", { ...form.socialLinks, [network]: e.target.value })} placeholder="https://…" /></Field>)}<div className="sm:col-span-2"><Field label="Description" error={errors.description}><Textarea rows={3} maxLength={2000} aria-invalid={Boolean(errors.description)} value={form.description} onChange={(e) => set("description", e.target.value)} /></Field></div>
    </CardContent></Card>}
    {step === 1 && <div className="space-y-4"><Card><CardHeader><CardTitle>Restaurant model</CardTitle><CardDescription>The model applies a starting capability preset. You can change individual capabilities below.</CardDescription></CardHeader><CardContent className="grid gap-3 md:grid-cols-3">{(["listing", "digital", "commerce"] as const).map((model) => <button type="button" key={model} onClick={() => selectModel(model)} className={`rounded-lg border p-4 text-left ${form.model === model ? "border-primary bg-primary/5 ring-1 ring-primary" : "hover:bg-muted/50"}`}><span className="font-medium">{model === "listing" ? "Listing only" : model === "digital" ? "Digital + dine-in / pickup" : "Full commerce"}</span><p className="mt-1 text-xs text-muted-foreground">{model === "listing" ? "Public discovery profile; no ordering." : model === "digital" ? "Storefront with dine-in and pickup." : "Storefront, delivery and full ordering."}</p></button>)}</CardContent></Card>
      <Card><CardHeader><CardTitle>Capabilities</CardTitle><CardDescription>Existing restaurant feature flags are the source of truth.</CardDescription></CardHeader><CardContent className="grid gap-3 sm:grid-cols-2">{(["onlineStore", "dineIn", "pickup", "delivery", "qr", "whatsapp"] as const).map((feature) => <div key={feature} className="flex items-center justify-between rounded-md border p-3"><Label className="capitalize">{feature === "onlineStore" ? "Online storefront" : feature === "qr" ? "QR ordering" : feature}</Label><Switch checked={form.features[feature]} onCheckedChange={(value) => { if (feature === "onlineStore" && !value) setForm((current) => ({ ...current, features: { ...current.features, onlineStore: false, dineIn: false, pickup: false, delivery: false, qr: false } })); else setFeature(feature, value); }} /></div>)}</CardContent></Card>
      {form.features.onlineStore && (form.features.delivery || form.features.pickup || form.features.dineIn) && <><Card><CardHeader><CardTitle>Commercial settings</CardTitle><CardDescription>All amounts use the existing per-tenant commission and fee fields. No subscription price is assumed.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 md:grid-cols-4"><Field label="Plan"><Select value={form.subscriptionTier} onValueChange={(v) => set("subscriptionTier", v as FormState["subscriptionTier"])}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="starter">Starter</SelectItem><SelectItem value="pro">Pro</SelectItem><SelectItem value="enterprise">Enterprise</SelectItem></SelectContent></Select></Field><Field label="Commission %"><Input type="number" min="0" max="100" step="0.01" value={form.commissionRate} onChange={(e) => set("commissionRate", e.target.value)} /></Field><Field label="Fixed fee / order (Rs.)"><Input type="number" min="0" value={form.fixedFeePerOrder} onChange={(e) => set("fixedFeePerOrder", e.target.value)} /></Field></CardContent></Card>
      {form.features.delivery && <Card><CardHeader><CardTitle>Delivery setup</CardTitle><CardDescription>Delivery must have a positive service radius to launch.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2 md:grid-cols-4"><Field label="Base fee (Rs.)"><Input type="number" min="0" value={form.baseDeliveryFee} onChange={(e) => set("baseDeliveryFee", e.target.value)} /></Field><Field label="Extra fee / km (Rs.)"><Input type="number" min="0" value={form.extraFeePerKm} onChange={(e) => set("extraFeePerKm", e.target.value)} /></Field><Field label="Base distance (km)"><Input type="number" min="0" step="0.1" value={form.baseDeliveryDistanceKm} onChange={(e) => set("baseDeliveryDistanceKm", e.target.value)} /></Field><Field label="Maximum radius (km)"><Input type="number" min="0" step="0.1" value={form.maxDeliveryRadiusKm} onChange={(e) => set("maxDeliveryRadiusKm", e.target.value)} /></Field></CardContent></Card>}
      <Card><CardHeader><CardTitle>Payment methods</CardTitle><CardDescription>Enabled manual payment options require an account title and number.</CardDescription></CardHeader><CardContent className="space-y-4"><Toggle label="Cash on delivery" value={form.cashOnDelivery} onChange={(v) => set("cashOnDelivery", v)} />{(["jazzCash", "easyPaisa", "bank"] as const).map((method) => { const enabled = method === "jazzCash" ? form.jazzCash : method === "easyPaisa" ? form.easyPaisa : form.bank; const prefix = method === "jazzCash" ? "JazzCash" : method === "easyPaisa" ? "EasyPaisa" : "Bank transfer"; return <div key={method} className="space-y-3 rounded-md border p-3"><Toggle label={prefix} value={enabled} onChange={(v) => set(method === "jazzCash" ? "jazzCash" : method === "easyPaisa" ? "easyPaisa" : "bank", v)} />{enabled && <div className="grid gap-3 sm:grid-cols-2"><Field label="Account title"><Input value={method === "jazzCash" ? form.jazzTitle : method === "easyPaisa" ? form.easyTitle : form.bankTitle} onChange={(e) => set(method === "jazzCash" ? "jazzTitle" : method === "easyPaisa" ? "easyTitle" : "bankTitle", e.target.value)} /></Field><Field label="Account number"><Input value={method === "jazzCash" ? form.jazzNumber : method === "easyPaisa" ? form.easyNumber : form.bankNumber} onChange={(e) => set(method === "jazzCash" ? "jazzNumber" : method === "easyPaisa" ? "easyNumber" : "bankNumber", e.target.value)} /></Field>{method === "bank" && <><Field label="Bank name"><Input value={form.bankName} onChange={(e) => set("bankName", e.target.value)} /></Field><Field label="IBAN"><Input value={form.iban} onChange={(e) => set("iban", e.target.value)} /></Field></>}</div>}</div>; })}</CardContent></Card>
      <HoursEditor value={form.businessHours} onChange={(value) => set("businessHours", value)} />
      </>}
    </div>}
    {step === 2 && <div className="space-y-4"><Card><CardHeader><CardTitle>Initial restaurant admin</CardTitle><CardDescription>Creates a tenant-scoped admin login using the existing Eats account system.</CardDescription></CardHeader><CardContent className="grid gap-4 sm:grid-cols-2"><Field label="Admin name *" error={errors.adminName}><Input maxLength={120} aria-invalid={Boolean(errors.adminName)} value={form.adminName} onChange={(e) => set("adminName", e.target.value)} /></Field><Field label="Admin email *" error={errors.adminEmail}><Input type="email" maxLength={255} value={form.adminEmail} onBlur={() => void checkAdminEmail()} aria-invalid={Boolean(errors.adminEmail)} onChange={(e) => set("adminEmail", e.target.value)} />{adminEmailStatus === "checking" && <p className="text-xs text-muted-foreground" role="status">Checking email availability…</p>}{adminEmailStatus === "available" && <p className="text-xs text-emerald-700" role="status">Email is available.</p>}</Field><Field label="Admin phone *" error={errors.adminPhone}><Input type="tel" inputMode="numeric" autoComplete="tel-national" maxLength={11} aria-invalid={Boolean(errors.adminPhone)} placeholder="03026767428" value={form.adminPhone} onChange={(e) => set("adminPhone", e.target.value.replace(/\D/g, "").slice(0, 11))} /></Field><Field label="Temporary password * (12–200 characters)" error={errors.adminPassword}><div className="relative"><Input className="pr-10" type={showAdminPassword ? "text" : "password"} autoComplete="new-password" minLength={12} maxLength={200} aria-invalid={Boolean(errors.adminPassword)} value={form.adminPassword} onChange={(e) => set("adminPassword", e.target.value)} /><Button type="button" variant="ghost" size="icon" className="absolute right-0 top-0" aria-label={showAdminPassword ? "Hide password" : "Show password"} onClick={() => setShowAdminPassword((value) => !value)}>{showAdminPassword ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</Button></div></Field></CardContent></Card>
      <Card><CardHeader><CardTitle>Review & create</CardTitle><CardDescription>The restaurant and its first admin are created as a draft. Complete menu, tables and operations through that restaurant’s admin panel before activation.</CardDescription></CardHeader><CardContent className="space-y-3 text-sm"><Summary label="Restaurant" value={`${form.name || "Name not set"} · ${form.citySlug || "No city"} · ${form.slug || "No slug"}`} /><Summary label="Model" value={`${form.model} · ${Object.entries(form.features).filter(([, enabled]) => enabled).map(([key]) => key).join(", ") || "no capabilities"}`} /><Summary label="Commercial" value={`${form.subscriptionTier} · ${form.commissionRate}% + Rs. ${form.fixedFeePerOrder}/order`} /><Summary label="Owner" value={`${form.adminName || "Not set"} · ${form.adminEmail || "No email"}`} /><div className="rounded-md bg-muted p-3 text-muted-foreground">Menu items, variants and tables are added after the restaurant admin signs in. They are not required to create this draft.</div></CardContent></Card></div>}
    <div className="flex flex-wrap justify-between gap-2 border-t pt-4"><Button variant="outline" onClick={() => { setErrors({}); setStep((value) => Math.max(0, value - 1)); }} disabled={step === 0 || mutation.isPending || adminEmailStatus === "checking"}>Back</Button><div className="flex gap-2">{step < 2 ? <Button onClick={next}>Continue<ArrowRight className="ml-2 size-4" /></Button> : <Button disabled={mutation.isPending || adminEmailStatus === "checking"} onClick={createRestaurant}>{mutation.isPending ? "Creating…" : adminEmailStatus === "checking" ? "Checking email…" : "Create Restaurant"}<Store className="ml-2 size-4" /></Button>}</div></div>
  </div>;
}
function Field({ label, children, error }: { label: string; children: ReactNode; error?: string }) { return <div className="space-y-2"><Label>{label}</Label>{children}{error && <p className="text-xs text-destructive" role="alert">{error}</p>}</div>; }
function Toggle({ label, value, onChange }: { label: string; value: boolean; onChange: (value: boolean) => void }) { return <div className="flex items-center justify-between"><Label>{label}</Label><Switch checked={value} onCheckedChange={onChange} /></div>; }
function Summary({ label, value }: { label: string; value: string }) { return <div className="grid gap-1 sm:grid-cols-[150px_1fr]"><span className="text-muted-foreground">{label}</span><span className="font-medium capitalize">{value}</span></div>; }
function slugify(value: string) { return value.toLowerCase().trim().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, ""); }
const dayLabels = [["sun", "Sunday"], ["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"]] as const;
export function HoursEditor({ value, onChange }: { value: BusinessHours; onChange: (value: BusinessHours) => void }) { return <Card><CardHeader><CardTitle>Business hours</CardTitle><CardDescription>Use the existing per-day tenant schedule. Leave scheduling disabled to use the restaurant’s manual availability controls.</CardDescription></CardHeader><CardContent className="space-y-3"><Toggle label="Enable scheduled hours" value={value.enabled} onChange={(enabled) => onChange({ ...value, enabled })} />{value.enabled && <><Field label="IANA time zone"><Input value={value.timeZone} onChange={(e) => onChange({ ...value, timeZone: e.target.value })} placeholder="Asia/Karachi" /></Field>{dayLabels.map(([key, label]) => <div key={key} className="grid items-center gap-3 rounded-md border p-3 sm:grid-cols-[1fr_auto_auto_auto]"><Toggle label={label} value={value.days[key].enabled} onChange={(enabled) => onChange({ ...value, days: { ...value.days, [key]: { ...value.days[key], enabled } } })} /><TimePicker aria-label={`${label} opens at`} disabled={!value.days[key].enabled} value={value.days[key].opensAt} onValueChange={(opensAt) => onChange({ ...value, days: { ...value.days, [key]: { ...value.days[key], opensAt } } })} /><span className="text-sm text-muted-foreground">to</span><TimePicker aria-label={`${label} closes at`} disabled={!value.days[key].enabled} value={value.days[key].closesAt} onValueChange={(closesAt) => onChange({ ...value, days: { ...value.days, [key]: { ...value.days[key], closesAt } } })} /></div>)}</>}</CardContent></Card>; }
