"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { updateRestaurantProfile } from "@/server/actions/settings";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Form, FormControl, FormField, FormItem, FormMessage, FormDescription, FormLabel } from "@/components/ui/form";
import imageCompression from "browser-image-compression";
import { getPresignedUploadUrl } from "@/server/actions/upload";
import { Loader2, Camera, MapPin, Phone, Mail, Star, MessageSquare, Wallet, Landmark } from "lucide-react";
import { IconBrandFacebook, IconBrandInstagram, IconBrandWhatsapp, IconBrandTiktok } from "@tabler/icons-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { restaurantProfileSchema, type RestaurantProfileInput } from "@/lib/validations/restaurant-profile";

type RestaurantFormValues = RestaurantProfileInput;
const FEATURE_KEYS: Array<keyof RestaurantFormValues["features"]> = ["qr", "dineIn", "delivery", "whatsapp", "onlineStore"];

// @ts-expect-error - React Hook Form / Zod Resolver type mismatch in library definitions
const typedResolver: import("react-hook-form").Resolver<RestaurantFormValues> = zodResolver(restaurantProfileSchema);

interface Props {
  initialData: {
    name: string;
    contactPhone?: string | null;
    logoUrl?: string | null;
    bannerUrl?: string | null;
    themeColor: string;
    paymentOptions: RestaurantProfileInput["paymentOptions"];
    headline?: string | null;
    description?: string | null;
    location?: string | null;
    phoneNumber?: string | null;
    contactEmail?: string | null;
    socialLinks?: Record<string, string> | null;
    contactName?: string | null;
    baseDeliveryFee?: number | null;
    baseDeliveryDistanceKm?: string | null;
    extraFeePerKm?: number | null;
    maxDeliveryRadiusKm?: string | null;
    commissionRate?: string | null;
    fixedFeePerOrder?: number | null;
    currentBalance?: number | null;
    subscriptionTier?: string | null;
    features: {
      qr: boolean;
      dineIn: boolean;
      delivery: boolean;
      whatsapp: boolean;
      onlineStore: boolean;
    };
    averageRating: number;
    reviewCount: number;
  };
}

export function RestaurantProfileForm({ initialData }: Props) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);

  const form = useForm<RestaurantFormValues>({
    resolver: typedResolver,
    defaultValues: {
      logoUrl: initialData.logoUrl || null,
      bannerUrl: initialData.bannerUrl || null,
      themeColor: initialData.themeColor || "#FF5733",
      paymentOptions: initialData.paymentOptions,
      headline: initialData.headline || "",
      description: initialData.description || "",
      location: initialData.location || "",
      phoneNumber: initialData.phoneNumber || initialData.contactPhone || "",
      contactEmail: initialData.contactEmail || "",
      socialLinks: {
        facebook: (initialData.socialLinks as Record<string, string>)?.facebook || "",
        instagram: (initialData.socialLinks as Record<string, string>)?.instagram || "",
        whatsapp: (initialData.socialLinks as Record<string, string>)?.whatsapp || "",
        tiktok: (initialData.socialLinks as Record<string, string>)?.tiktok || "",
      },
      contactName: initialData.contactName || "",
      contactPhone: initialData.contactPhone || "",
      baseDeliveryFee: initialData.baseDeliveryFee ?? 0,
      baseDeliveryDistanceKm: initialData.baseDeliveryDistanceKm || "",
      extraFeePerKm: initialData.extraFeePerKm ?? 0,
      maxDeliveryRadiusKm: initialData.maxDeliveryRadiusKm || "",
      features: {
        qr: initialData.features?.qr ?? true,
        dineIn: initialData.features?.dineIn ?? true,
        delivery: initialData.features?.delivery ?? true,
        whatsapp: initialData.features?.whatsapp ?? true,
        onlineStore: initialData.features?.onlineStore ?? true,
      },
    },
  });
  const themeColor = useWatch({ control: form.control, name: "themeColor" });
  const bannerUrl = useWatch({ control: form.control, name: "bannerUrl" });
  const logoUrl = useWatch({ control: form.control, name: "logoUrl" });


  const onSubmit = async (data: RestaurantFormValues) => {
    setIsSaving(true);
    try {
      const res = await updateRestaurantProfile(data);
      if (res.success) {
        toast.success("Profile saved successfully");
        form.reset(data); // reset to new clean state
        router.refresh();
      } else {
        toast.error(res.error || "Failed to save profile");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setIsSaving(false);
    }
  };

  const uploadImage = async (file: File, type: "logo" | "banner") => {
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image size must be less than 2MB");
      return null;
    }

    try {
      const setUploading = type === "logo" ? setIsUploadingLogo : setIsUploadingBanner;
      setUploading(true);
      toast.loading(`Compressing ${type}...`, { id: `upload-${type}` });

      const options = {
        maxSizeMB: 0.5,
        maxWidthOrHeight: type === "banner" ? 1920 : 512,
        useWebWorker: true,
      };
      const compressedFile = await imageCompression(file, options);
      
      toast.loading("Preparing upload...", { id: `upload-${type}` });
      const { presignedUrl, publicUrl } = await getPresignedUploadUrl(compressedFile.name, compressedFile.type, compressedFile.size, "restaurant");
      
      toast.loading("Uploading...", { id: `upload-${type}` });
      const uploadRes = await fetch(presignedUrl, {
        method: "PUT",
        body: compressedFile,
        headers: { "Content-Type": compressedFile.type },
      });

      if (!uploadRes.ok) throw new Error("Upload failed");
      toast.success(`${type} uploaded successfully!`, { id: `upload-${type}` });
      
      // Auto-save on image upload to match Facebook's instant feel
      const newValues = {
        ...form.getValues(),
        [type === "logo" ? "logoUrl" : "bannerUrl"]: publicUrl
      };
      // Save directly to database so we don't trigger the dirty state for images
      await updateRestaurantProfile({
        ...newValues,
        socialLinks: newValues.socialLinks as Record<string, string>,
      });
      form.reset(newValues);
      router.refresh();
      
      return publicUrl;
    } catch (error) {
      console.error(error);
      const msg = error instanceof Error ? error.message : "Upload failed";
      toast.error(msg, { id: `upload-${type}` });
      return null;
    } finally {
      const setUploading = type === "logo" ? setIsUploadingLogo : setIsUploadingBanner;
      setUploading(false);
    }
  };

  const isDirty = form.formState.isDirty;

  return (
    <div className="w-full pb-12">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col">
          
          {/* Banner Area */}
          <div className="relative w-full h-[250px] sm:h-[300px] bg-muted group overflow-hidden rounded-t-xl rounded-b-sm border">
            {isUploadingBanner && (
              <div className="absolute inset-0 z-50 bg-background/50 flex flex-col items-center justify-center backdrop-blur-sm">
                <Loader2 className="w-8 h-8 animate-spin text-primary mb-2" />
              </div>
            )}
            
            {bannerUrl ? (
              <Image src={bannerUrl} alt="Cover Photo" fill className="object-cover" />
            ) : (
              <div className="absolute inset-0 flex flex-col items-center justify-center text-muted-foreground bg-gradient-to-b from-muted/50 to-muted">
                <Camera className="w-10 h-10 mb-2 opacity-20" />
                <span className="text-sm font-medium">No cover photo</span>
              </div>
            )}
            
            {/* Banner Edit Overlay */}
            <div className="absolute bottom-4 right-4 z-30">
              <input type="file" id="banner-upload" className="hidden" accept="image/*" onChange={async (e) => {
                const file = e.target.files?.[0];
                if (!file) return;
                await uploadImage(file, "banner");
                e.target.value = ''; // Reset input
              }} />
              <Button type="button" variant="secondary" size="sm" className="bg-white/90 hover:bg-white text-black shadow-sm font-medium" onClick={() => document.getElementById("banner-upload")?.click()}>
                <Camera className="w-4 h-4 mr-2" />
                {bannerUrl ? "Edit Cover Photo" : "Add Cover Photo"}
              </Button>
            </div>
          </div>

          {/* Profile Content Container */}
          <div className="relative px-4 sm:px-8 lg:px-12 bg-transparent pb-8 w-full">
            
            {/* Header Section: Entire row overlaps the banner */}
            <div className="flex flex-row items-center gap-4 sm:gap-6 relative -mt-12 sm:-mt-16 mb-6 z-20">
              
              {/* Logo Avatar */}
              <div className="relative w-28 h-28 sm:w-32 sm:h-32 rounded-full border-4 border-background bg-muted shadow-md group overflow-hidden shrink-0">
                {isUploadingLogo && (
                  <div className="absolute inset-0 z-50 bg-background/50 flex flex-col items-center justify-center backdrop-blur-sm">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                )}
                
                {logoUrl ? (
                  <Image src={logoUrl} alt="Profile Picture" fill className="object-cover" />
                ) : (
                  <div className="w-full h-full flex flex-col items-center justify-center text-muted-foreground bg-gradient-to-br from-muted to-muted/80">
                    <Camera className="w-8 h-8 opacity-20" />
                  </div>
                )}

                {/* Logo Edit Overlay */}
                <label className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex flex-col items-center justify-center cursor-pointer">
                  <Camera className="w-6 h-6 text-white mb-1" />
                  <span className="text-white text-xs font-medium">Update</span>
                  <input type="file" className="hidden" accept="image/*" onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    await uploadImage(file, "logo");
                    e.target.value = ''; // Reset input
                  }} />
                </label>
              </div>

              {/* Title & Headline (Overlapping banner, horizontally aligned with logo) */}
              <div className="flex-1 flex flex-col justify-center text-foreground">
                <h1 className="text-3xl sm:text-4xl font-black tracking-tight mb-1">
                  {initialData.name}
                </h1>
                
                <FormField control={form.control} name="headline" render={({ field }) => (
                  <FormItem>
                    <FormControl>
                      <Input 
                        placeholder="Add a catchy headline or tagline..." 
                        className="text-lg sm:text-xl font-medium border-0 bg-transparent px-2 -ml-2 h-auto py-1 shadow-none focus-visible:ring-1 focus-visible:bg-black/10 hover:bg-black/10 transition-colors placeholder:text-foreground/50 text-foreground" 
                        {...field} 
                        value={field.value || ""} 
                      />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )} />
              </div>
            </div>

            {/* This adds the necessary top padding so the logo doesn't overlap the text */}
            <div className="mt-8 sm:mt-12 grid grid-cols-1 lg:grid-cols-3 gap-12">
              
              {/* Left Column: Main Profile Info */}
              <div className="lg:col-span-2 space-y-6">

                {/* Inline Contact & Location details */}
                <div className="flex flex-col gap-2">
                  <FormField control={form.control} name="location" render={({ field }) => (
                    <FormItem className="flex items-center space-y-0 text-muted-foreground group">
                      <MapPin className="w-4 h-4 mr-2 shrink-0 group-focus-within:text-primary transition-colors" />
                      <FormControl>
                        <Input 
                          placeholder="Add location address" 
                          className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" 
                          {...field} 
                          value={field.value || ""} 
                        />
                      </FormControl>
                    </FormItem>
                  )} />

                  <FormField control={form.control} name="phoneNumber" render={({ field }) => (
                    <FormItem className="flex items-center space-y-0 text-muted-foreground group">
                      <Phone className="w-4 h-4 mr-2 shrink-0 group-focus-within:text-primary transition-colors" />
                      <FormControl>
                        <Input 
                          placeholder="Add public phone number" 
                          className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" 
                          {...field} 
                          value={field.value || ""} 
                        />
                      </FormControl>
                    </FormItem>
                  )} />

                  <FormField control={form.control} name="contactEmail" render={({ field }) => (
                    <FormItem className="flex items-center space-y-0 text-muted-foreground group">
                      <Mail className="w-4 h-4 mr-2 shrink-0 group-focus-within:text-primary transition-colors" />
                      <FormControl>
                        <Input 
                          placeholder="Add public email address" 
                          className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" 
                          {...field} 
                          value={field.value || ""} 
                        />
                      </FormControl>
                    </FormItem>
                  )} />
                </div>

                <div className="pt-4">
                  <div className="text-sm font-semibold mb-2 px-2 text-foreground/80">Intro</div>
                  <FormField control={form.control} name="description" render={({ field }) => (
                    <FormItem>
                      <FormControl>
                        <Textarea 
                          placeholder="Add a bio or description to tell customers about your restaurant..." 
                          className="min-h-[100px] resize-none border-0 bg-transparent px-2 py-2 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors" 
                          {...field} 
                          value={field.value || ""} 
                        />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>

                <div className="pt-6 border-t mt-4">
                  <div className="text-sm font-semibold mb-4 px-2 text-foreground/80">Social Links</div>
                  <div className="space-y-4 px-2">
                    <FormField control={form.control} name="socialLinks.facebook" render={({ field }) => (
                      <FormItem className="flex items-center gap-3 space-y-0">
                        <div className="w-8 h-8 rounded-full bg-blue-500/10 flex items-center justify-center shrink-0">
                          <IconBrandFacebook className="w-4 h-4 text-blue-500" stroke={2} />
                        </div>
                        <FormControl>
                          <Input placeholder="Facebook URL" className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" {...field} value={field.value as string || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="socialLinks.instagram" render={({ field }) => (
                      <FormItem className="flex items-center gap-3 space-y-0">
                        <div className="w-8 h-8 rounded-full bg-pink-500/10 flex items-center justify-center shrink-0">
                          <IconBrandInstagram className="w-4 h-4 text-pink-500" stroke={2} />
                        </div>
                        <FormControl>
                          <Input placeholder="Instagram URL" className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" {...field} value={field.value as string || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="socialLinks.whatsapp" render={({ field }) => (
                      <FormItem className="flex items-center gap-3 space-y-0">
                        <div className="w-8 h-8 rounded-full bg-green-500/10 flex items-center justify-center shrink-0">
                          <IconBrandWhatsapp className="w-4 h-4 text-green-500" stroke={2} />
                        </div>
                        <FormControl>
                          <Input placeholder="WhatsApp Number / Link" className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" {...field} value={field.value as string || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="socialLinks.tiktok" render={({ field }) => (
                      <FormItem className="flex items-center gap-3 space-y-0">
                        <div className="w-8 h-8 rounded-full bg-foreground/10 flex items-center justify-center shrink-0">
                          <IconBrandTiktok className="w-4 h-4 text-foreground" stroke={2} />
                        </div>
                        <FormControl>
                          <Input placeholder="TikTok URL" className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" {...field} value={field.value as string || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                  </div>
                </div>

                <div className="pt-6 border-t mt-4">
                  <div className="text-sm font-semibold mb-4 px-2 text-foreground/80">Internal Contacts (Private)</div>
                  <div className="space-y-4 px-2">
                    <FormField control={form.control} name="contactName" render={({ field }) => (
                      <FormItem className="flex items-center gap-3 space-y-0">
                        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                          <MessageSquare className="w-4 h-4 text-muted-foreground" />
                        </div>
                        <FormControl>
                          <Input placeholder="Manager/Owner Name" className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="contactPhone" render={({ field }) => (
                      <FormItem className="flex items-center gap-3 space-y-0">
                        <div className="w-8 h-8 rounded-full bg-muted flex items-center justify-center shrink-0">
                          <Phone className="w-4 h-4 text-muted-foreground" />
                        </div>
                        <FormControl>
                          <Input placeholder="Internal Phone Number" className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                  </div>
                </div>

                <div className="pt-6 border-t mt-6">
                  <div className="text-sm font-semibold mb-4 px-2 text-foreground/80">Delivery Configuration</div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 px-2">
                    <FormField control={form.control} name="baseDeliveryFee" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs text-muted-foreground">Base Delivery Fee (Rs)</FormLabel>
                        <FormControl>
                          <Input type="number" placeholder="e.g. 50" className="bg-transparent h-9 focus-visible:ring-1 focus-visible:bg-muted/30" {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="baseDeliveryDistanceKm" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs text-muted-foreground">Base Distance (Km)</FormLabel>
                        <FormControl>
                          <Input type="number" step="0.1" placeholder="e.g. 2.0" className="bg-transparent h-9 focus-visible:ring-1 focus-visible:bg-muted/30" {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="extraFeePerKm" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs text-muted-foreground">Extra Fee Per Km (Rs)</FormLabel>
                        <FormControl>
                          <Input type="number" placeholder="e.g. 20" className="bg-transparent h-9 focus-visible:ring-1 focus-visible:bg-muted/30" {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                    <FormField control={form.control} name="maxDeliveryRadiusKm" render={({ field }) => (
                      <FormItem>
                        <FormLabel className="text-xs text-muted-foreground">Max Radius (Km)</FormLabel>
                        <FormControl>
                          <Input type="number" step="0.1" placeholder="e.g. 7.0" className="bg-transparent h-9 focus-visible:ring-1 focus-visible:bg-muted/30" {...field} value={field.value || ""} />
                        </FormControl>
                      </FormItem>
                    )} />
                  </div>
                </div>

                <div className="pt-6 border-t mt-6 space-y-4">
                  <div className="px-2">
                    <h3 className="text-sm font-semibold text-foreground/80">Checkout payment methods</h3>
                    <p className="text-xs text-muted-foreground mt-1">Customers see the enabled methods and account details at checkout.</p>
                  </div>
                  <div className="space-y-3 px-2">
                    <FormField control={form.control} name="paymentOptions.cashOnDelivery" render={({ field }) => (
                      <FormItem className="flex items-center justify-between rounded-md border p-3">
                        <div><FormLabel>Cash on delivery / at counter</FormLabel><FormDescription>Collect payment when the order is handed over.</FormDescription></div>
                        <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                      </FormItem>
                    )} />
                    {([
                      { key: "jazzCash", label: "JazzCash" },
                      { key: "easyPaisa", label: "EasyPaisa" },
                    ] as const).map(({ key, label }) => (
                      <div key={key} className="rounded-md border p-3 space-y-3">
                        <FormField control={form.control} name={`paymentOptions.${key}.enabled`} render={({ field }) => (
                          <FormItem className="flex items-center justify-between">
                            <FormLabel className="flex items-center gap-2"><Wallet className="h-4 w-4 text-primary" />{label}</FormLabel>
                            <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                          </FormItem>
                        )} />
                        <div className="grid gap-3 sm:grid-cols-2">
                          <FormField control={form.control} name={`paymentOptions.${key}.accountTitle`} render={({ field }) => (
                            <FormItem><FormLabel className="text-xs">Account title</FormLabel><FormControl><Input placeholder="Name on account" {...field} /></FormControl><FormMessage /></FormItem>
                          )} />
                          <FormField control={form.control} name={`paymentOptions.${key}.accountNumber`} render={({ field }) => (
                            <FormItem><FormLabel className="text-xs">Account number</FormLabel><FormControl><Input inputMode="numeric" placeholder="Wallet number" {...field} /></FormControl><FormMessage /></FormItem>
                          )} />
                        </div>
                      </div>
                    ))}
                    <div className="rounded-md border p-3 space-y-3">
                      <FormField control={form.control} name="paymentOptions.bankTransfer.enabled" render={({ field }) => (
                        <FormItem className="flex items-center justify-between">
                          <FormLabel className="flex items-center gap-2"><Landmark className="h-4 w-4 text-primary" />Bank transfer</FormLabel>
                          <FormControl><Switch checked={field.value} onCheckedChange={field.onChange} /></FormControl>
                        </FormItem>
                      )} />
                      <div className="grid gap-3 sm:grid-cols-2">
                        <FormField control={form.control} name="paymentOptions.bankTransfer.bankName" render={({ field }) => (
                          <FormItem><FormLabel className="text-xs">Bank name</FormLabel><FormControl><Input placeholder="Bank name" {...field} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="paymentOptions.bankTransfer.accountTitle" render={({ field }) => (
                          <FormItem><FormLabel className="text-xs">Account title</FormLabel><FormControl><Input placeholder="Name on account" {...field} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="paymentOptions.bankTransfer.accountNumber" render={({ field }) => (
                          <FormItem><FormLabel className="text-xs">Account number</FormLabel><FormControl><Input placeholder="Account number" {...field} /></FormControl><FormMessage /></FormItem>
                        )} />
                        <FormField control={form.control} name="paymentOptions.bankTransfer.iban" render={({ field }) => (
                          <FormItem><FormLabel className="text-xs">IBAN (optional)</FormLabel><FormControl><Input placeholder="PK00..." {...field} /></FormControl><FormMessage /></FormItem>
                        )} />
                      </div>
                    </div>
                  </div>
                </div>

              </div>

              {/* Right Column: Stats (Facebook "About" style card) */}
              <div className="lg:col-span-1 space-y-4 pt-2">

                <div className="space-y-3 pb-6 border-b">
                  <h3 className="font-semibold text-lg tracking-tight text-foreground/80">Store theme</h3>
                  <p className="text-xs text-muted-foreground">Used for menu buttons, highlights, and item cards on your storefront.</p>
                  <FormField control={form.control} name="themeColor" render={({ field }) => (
                    <FormItem>
                      <FormLabel className="text-xs">Accent color</FormLabel>
                      <FormControl>
                        <div className="flex items-center gap-3">
                          <Input type="color" aria-label="Store accent color" className="h-10 w-16 p-1" {...field} />
                          <Input aria-label="Accent color hex value" className="font-mono uppercase" maxLength={7} {...field} />
                        </div>
                      </FormControl>
                      <FormMessage />
                      <div className="rounded-md border p-3 flex items-center gap-3">
                        <span className="h-10 w-10 rounded-md border" style={{ backgroundColor: themeColor }} />
                        <div className="min-w-0"><p className="font-semibold text-sm">Menu item highlight</p><p className="text-xs text-muted-foreground">Preview of the selected accent.</p></div>
                      </div>
                    </FormItem>
                  )} />
                </div>
                
                {/* Features Toggles (Moved to Top) */}
                <div className="space-y-6 pb-6 border-b mb-6">
                  <h3 className="font-semibold text-lg tracking-tight text-foreground/80">Features & Availability</h3>
                  
                  <div className="space-y-4">
                    {FEATURE_KEYS.map((featureKey) => {
                      const featureMap: Record<string, string> = {
                        qr: "QR Menu Ordering",
                        dineIn: "Dine-In Support",
                        delivery: "Delivery Available",
                        whatsapp: "WhatsApp Integration",
                        onlineStore: "Online Storefront"
                      };
                      
                      return (
                        <FormField
                          key={featureKey}
                          control={form.control}
                          name={`features.${featureKey}` as "features.qr" | "features.dineIn" | "features.delivery" | "features.whatsapp" | "features.onlineStore"}
                          render={({ field }) => (
                            <FormItem className="flex flex-row items-center justify-between">
                              <FormLabel className="text-sm font-medium">{featureMap[featureKey as string] || featureKey}</FormLabel>
                              <FormControl>
                                <Switch
                                  checked={field.value as boolean}
                                  onCheckedChange={field.onChange}
                                />
                              </FormControl>
                            </FormItem>
                          )}
                        />
                      );
                    })}
                  </div>
                </div>

                {/* Public Reputation (Moved to Bottom) */}
                <div className="space-y-6">
                  <h3 className="font-semibold text-lg tracking-tight border-b pb-3 text-foreground/80">Public Reputation</h3>
                  
                  <div className="flex items-center gap-4">
                    <div className="flex items-center justify-center w-12 h-12 rounded-full bg-yellow-500/10">
                      <Star className="w-6 h-6 text-yellow-500 fill-yellow-500" />
                    </div>
                    <div>
                      <div className="text-3xl font-bold leading-none">{Number(initialData.averageRating).toFixed(1)}</div>
                      <div className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mt-1.5">Average Rating</div>
                    </div>
                  </div>

                  <div className="flex items-center gap-4">
                    <div className="flex items-center justify-center w-12 h-12 rounded-full bg-primary/10">
                      <MessageSquare className="w-6 h-6 text-primary" />
                    </div>
                    <div>
                      <div className="text-3xl font-bold leading-none">{initialData.reviewCount}</div>
                      <div className="text-xs text-muted-foreground font-semibold uppercase tracking-wider mt-1.5">Total Reviews</div>
                    </div>
                  </div>
                </div>

                <div className="pt-6 border-t mt-6">
                  <h3 className="font-semibold text-lg tracking-tight text-foreground/80 mb-4">Subscription & Billing</h3>
                  <div className="space-y-3 bg-muted/30 rounded-xl p-4 border text-sm">
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground">Current Balance</span>
                      <span className="font-medium text-foreground font-mono">Rs {initialData.currentBalance?.toFixed(2) || '0.00'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground">Commission Rate</span>
                      <span className="font-medium text-foreground">{initialData.commissionRate || '0.00'}%</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground">Fixed Fee/Order</span>
                      <span className="font-medium text-foreground">Rs {initialData.fixedFeePerOrder || '0'}</span>
                    </div>
                    <div className="flex justify-between items-center">
                      <span className="text-muted-foreground">Subscription Tier</span>
                      <span className="font-medium text-foreground capitalize px-2 py-0.5 bg-primary/10 text-primary rounded-md text-xs">{initialData.subscriptionTier || 'starter'}</span>
                    </div>
                  </div>
                </div>

              </div>
            </div>

            {/* Sticky Save Button at Bottom */}
            {isDirty && (
              <div className="mt-8 pt-6 border-t flex justify-end">
                <Button type="submit" disabled={isSaving} className="shadow-sm font-medium">
                  {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save Changes
                </Button>
              </div>
            )}
          </div>
        </form>
      </Form>
    </div>
  );
}
