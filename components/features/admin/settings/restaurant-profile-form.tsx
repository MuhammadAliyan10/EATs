"use client";

import { useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { updateRestaurantProfile, updateRestaurantProfileImage } from "@/server/actions/settings";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { BusinessHoursEditor } from "@/components/features/admin/settings/business-hours-editor";
import type { BusinessHours } from "@/lib/store-hours";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Textarea } from "@/components/ui/textarea";
import { Switch } from "@/components/ui/switch";
import { Form, FormControl, FormField, FormItem, FormMessage, FormDescription, FormLabel } from "@/components/ui/form";
import imageCompression from "browser-image-compression";
import { discardUnattachedRestaurantProfileImage } from "@/server/actions/upload";
import { uploadImageToStorage } from "@/lib/uploads/image-upload";
import { Loader2, Camera, MapPin, Phone, Mail, Star, MessageSquare, Wallet, Landmark, ImagePlus, X } from "lucide-react";
import { IconBrandFacebook, IconBrandInstagram, IconBrandWhatsapp, IconBrandTiktok } from "@tabler/icons-react";
import Image from "next/image";
import { ImageRemovalConfirm } from "@/components/shared/image-removal-confirm";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { normalizeRestaurantKeyword, restaurantProfileSchema, type RestaurantProfileInput } from "@/lib/validations/restaurant-profile";
import { RestaurantBillingPanel } from "@/components/features/admin/settings/restaurant-billing-panel";
import type { RestaurantBillingDTO } from "@/server/billing/restaurant-read-model";

type RestaurantFormValues = RestaurantProfileInput;
const RESTAURANT_PROFILE_TABS = ["profile", "menu", "contact", "ordering", "hours", "brand", "reputation", "subscription"] as const;
type RestaurantProfileTab = (typeof RESTAURANT_PROFILE_TABS)[number];
const FEATURE_KEYS: Array<keyof RestaurantFormValues["features"]> = ["qr", "dineIn", "delivery", "pickup", "whatsapp", "onlineStore"];

// @ts-expect-error - React Hook Form / Zod Resolver type mismatch in library definitions
const typedResolver: import("react-hook-form").Resolver<RestaurantFormValues> = zodResolver(restaurantProfileSchema);

interface Props {
  initialData: {
    name: string;
    contactPhone?: string | null;
    logoUrl?: string | null;
    bannerUrl?: string | null;
    menuImages: string[];
    discoveryKeywords: string[];
    themeColor: string;
    paymentOptions: RestaurantProfileInput["paymentOptions"];
    headline?: string | null;
    description?: string | null;
    location?: string | null;
    phoneNumber?: string | null;
    contactEmail?: string | null;
    socialLinks?: RestaurantProfileInput["socialLinks"];
    contactName?: string | null;
    baseDeliveryFee?: number | null;
    baseDeliveryDistanceKm?: string | null;
    extraFeePerKm?: number | null;
    maxDeliveryRadiusKm?: string | null;
    features: {
      qr: boolean;
      dineIn: boolean;
      delivery: boolean;
      pickup: boolean;
      whatsapp: boolean;
      onlineStore: boolean;
    };
    averageRating: number;
    reviewCount: number;
  };
  initialHours: BusinessHours;
  initialBilling: RestaurantBillingDTO;
}

export function RestaurantProfileForm({ initialData, initialHours, initialBilling }: Props) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const [activeTab, setActiveTab] = useState<RestaurantProfileTab>(() => {
    const requestedTab = searchParams.get("tab");
    return RESTAURANT_PROFILE_TABS.includes(requestedTab as RestaurantProfileTab)
      ? requestedTab as RestaurantProfileTab
      : "profile";
  });
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);
  const [isUploadingBanner, setIsUploadingBanner] = useState(false);
  const [isUploadingMenuImage, setIsUploadingMenuImage] = useState(false);
  const [keywordDraft, setKeywordDraft] = useState("");
  const menuUploadLock = useRef(false);

  const form = useForm<RestaurantFormValues>({
    resolver: typedResolver,
    defaultValues: {
      logoUrl: initialData.logoUrl || null,
      bannerUrl: initialData.bannerUrl || null,
      menuImages: initialData.menuImages,
      discoveryKeywords: initialData.discoveryKeywords,
      themeColor: initialData.themeColor || "#FF5733",
      paymentOptions: initialData.paymentOptions,
      headline: initialData.headline || "",
      description: initialData.description || "",
      location: initialData.location || "",
      phoneNumber: initialData.phoneNumber || initialData.contactPhone || "",
      contactEmail: initialData.contactEmail || "",
      socialLinks: {
        facebook: initialData.socialLinks?.facebook || "",
        instagram: initialData.socialLinks?.instagram || "",
        whatsapp: initialData.socialLinks?.whatsapp || "",
        tiktok: initialData.socialLinks?.tiktok || "",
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
        pickup: initialData.features?.pickup ?? true,
        whatsapp: initialData.features?.whatsapp ?? true,
        onlineStore: initialData.features?.onlineStore ?? true,
      },
    },
  });
  const themeColor = useWatch({ control: form.control, name: "themeColor" });
  const bannerUrl = useWatch({ control: form.control, name: "bannerUrl" });
  const logoUrl = useWatch({ control: form.control, name: "logoUrl" });

  const handleTabChange = (value: string) => {
    if (!RESTAURANT_PROFILE_TABS.includes(value as RestaurantProfileTab)) return;
    const nextTab = value as RestaurantProfileTab;
    setActiveTab(nextTab);

    const params = new URLSearchParams(searchParams.toString());
    if (nextTab === "profile") params.delete("tab");
    else params.set("tab", nextTab);
    const query = params.toString();
    router.replace(query ? `${pathname}?${query}` : pathname, { scroll: false });
  };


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

  const removeProfileImage = async (type: "logo" | "banner" | "menu", url: string) => {
    const toastId = `remove-profile-image-${type}`;
    toast.loading("Removing image…", { id: toastId });
    try {
      const result = await updateRestaurantProfileImage({ type, action: "remove", url });
      if (!result.success) throw new Error(result.error || "Could not remove image.");
      if (type === "logo") form.resetField("logoUrl", { defaultValue: result.logoUrl });
      else if (type === "banner") form.resetField("bannerUrl", { defaultValue: result.bannerUrl });
      else form.resetField("menuImages", { defaultValue: result.menuImages });
      router.refresh();
      if (result.cleanupWarning) toast.warning("Image removed from the profile, but storage cleanup could not be confirmed.", { id: toastId });
      else toast.success("Image removed.", { id: toastId });
    } catch (error) {
      toast.error(error instanceof Error ? error.message : "Could not remove image.", { id: toastId });
    }
  };

  const uploadImage = async (file: File, type: "logo" | "banner" | "menu") => {
    const currentMenuImages = form.getValues("menuImages");
    if (type === "menu" && (menuUploadLock.current || currentMenuImages.length >= 3)) {
      toast.error("You can upload up to 3 menu images.");
      return null;
    }
    if (type === "menu") menuUploadLock.current = true;

    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image size must be less than 2MB");
      if (type === "menu") menuUploadLock.current = false;
      return null;
    }
    if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)) {
      toast.error("Use a JPEG, PNG, WebP, or AVIF image.");
      if (type === "menu") menuUploadLock.current = false;
      return null;
    }

    let uploadedPublicUrl: string | null = null;
    let profileImageSaved = false;
    try {
      const setUploading = type === "logo" ? setIsUploadingLogo : type === "banner" ? setIsUploadingBanner : setIsUploadingMenuImage;
      setUploading(true);
      const label = type === "menu" ? "menu image" : type;
      toast.loading(`Compressing ${label}...`, { id: `upload-${type}` });

      const options = {
        // Menu photos contain small text, so preserve more source detail for
        // the restaurant profile's zoomable gallery while staying under the
        // upload endpoint's 1 MiB limit.
        maxSizeMB: type === "menu" ? 0.9 : 0.5,
        maxWidthOrHeight: type === "banner" ? 1920 : type === "menu" ? 2560 : 512,
        useWebWorker: true,
      };
      const compressedFile = await imageCompression(file, options);

      const publicUrl = await uploadImageToStorage(compressedFile, "restaurant");
      uploadedPublicUrl = publicUrl;

      toast.loading("Uploading...", { id: `upload-${type}` });
      toast.loading("Saving image to restaurant profile...", { id: `upload-${type}` });
      const saved = await updateRestaurantProfileImage({ type, action: type === "menu" ? "add" : "set", url: publicUrl });
      if (!saved.success) throw new Error(saved.error || "Could not save image to restaurant profile.");
      profileImageSaved = true;

      if (type === "menu") form.resetField("menuImages", { defaultValue: saved.menuImages });
      else if (type === "logo") form.resetField("logoUrl", { defaultValue: saved.logoUrl });
      else form.resetField("bannerUrl", { defaultValue: saved.bannerUrl });
      router.refresh();
      toast.success(`${label[0]?.toUpperCase()}${label.slice(1)} uploaded successfully.`, { id: `upload-${type}` });

      return publicUrl;
    } catch (error) {
      console.error(error);
      if (uploadedPublicUrl && !profileImageSaved) {
        try {
          await discardUnattachedRestaurantProfileImage(uploadedPublicUrl);
        } catch (cleanupError) {
          console.error("Failed to remove unattached restaurant image:", cleanupError);
        }
      }
      const msg = error instanceof Error ? error.message : "Upload failed";
      toast.error(msg, { id: `upload-${type}` });
      return null;
    } finally {
      const setUploading = type === "logo" ? setIsUploadingLogo : type === "banner" ? setIsUploadingBanner : setIsUploadingMenuImage;
      setUploading(false);
      if (type === "menu") menuUploadLock.current = false;
    }
  };

  const isDirty = form.formState.isDirty;

  const addRestaurantKeyword = (current: string[], onChange: (keywords: string[]) => void) => {
    const keyword = normalizeRestaurantKeyword(keywordDraft);
    if (!keyword) return;
    if (keyword.length > 40) {
      toast.error("Keywords must be 40 characters or fewer.");
      return;
    }
    if (!/^[a-z0-9]+(?:-[a-z0-9]+)*$/.test(keyword)) {
      toast.error("Use letters, numbers, and spaces in a keyword.");
      return;
    }
    if (current.includes(keyword)) {
      setKeywordDraft("");
      return;
    }
    if (current.length >= 5) {
      toast.error("You can add up to 5 restaurant keywords.");
      return;
    }
    onChange([...current, keyword]);
    setKeywordDraft("");
  };

  const displayKeyword = (keyword: string) => keyword
    .split("-")
    .map((part) => `${part.charAt(0).toUpperCase()}${part.slice(1)}`)
    .join(" ");

  return (
    <div className="w-full pb-12">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="flex flex-col">

          {/* Banner Area */}
          <div className="relative h-[250px] w-full overflow-hidden border-0 bg-muted group sm:h-[300px] rounded-xl">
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
            <div className="absolute bottom-4 right-4 z-30 flex items-center gap-2">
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
              {bannerUrl ? <ImageRemovalConfirm label="cover photo" description="This removes the cover photo immediately. Its R2 file is deleted if no other record uses it." onConfirm={() => removeProfileImage("banner", bannerUrl)} trigger={<Button type="button" variant="destructive" size="sm"><X className="mr-1 size-4" />Remove</Button>} /> : null}
            </div>
          </div>

          {/* Profile Content Container */}
          <div className="relative w-full bg-transparent px-4 pb-8 sm:px-8 lg:px-12">

            <div className="flex justify-end pt-4">
              {isDirty && (
                <Button type="submit" disabled={isSaving} className="shadow-sm font-medium">
                  {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                  Save Changes
                </Button>
              )}
            </div>

            {/* Restaurant identity sits below the banner, never over its image. */}
            <div className="relative z-20 mb-8 mt-2 flex flex-row items-center gap-4 sm:gap-6">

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
                {logoUrl ? <div className="absolute bottom-1 right-1 z-10"><ImageRemovalConfirm label="restaurant logo" description="This removes the logo immediately. Its R2 file is deleted if no other record uses it." onConfirm={() => removeProfileImage("logo", logoUrl)} trigger={<Button type="button" variant="destructive" size="icon" className="size-7 rounded-full" aria-label="Remove restaurant logo"><X className="size-4" /></Button>} /></div> : null}
              </div>

              {/* Title & Headline */}
              <div className="flex-1 flex flex-col justify-center text-foreground">
                <h1 className="mb-1 text-3xl font-black tracking-tight sm:text-5xl">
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

            <Tabs value={activeTab} onValueChange={handleTabChange} className="w-full">
              <div className="mb-8 w-full overflow-x-auto">
                <TabsList className="flex h-12 w-full items-stretch justify-start gap-6 rounded-none border-b border-border bg-transparent p-0">
                  <TabsTrigger value="profile" className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1 py-1 font-medium text-muted-foreground shadow-none transition-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent hover:text-foreground gap-2 after:hidden">Profile</TabsTrigger>
                  <TabsTrigger value="menu" className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1 py-1 font-medium text-muted-foreground shadow-none transition-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent hover:text-foreground gap-2 after:hidden">Menu & discovery</TabsTrigger>
                  <TabsTrigger value="contact" className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1 py-1 font-medium text-muted-foreground shadow-none transition-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent hover:text-foreground gap-2 after:hidden">Contact</TabsTrigger>
                  <TabsTrigger value="ordering" className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1 py-1 font-medium text-muted-foreground shadow-none transition-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent hover:text-foreground gap-2 after:hidden">Ordering & payments</TabsTrigger>
                  <TabsTrigger value="hours" className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1 py-1 font-medium text-muted-foreground shadow-none transition-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent hover:text-foreground gap-2 after:hidden">Business hours</TabsTrigger>
                  <TabsTrigger value="brand" className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1 py-1 font-medium text-muted-foreground shadow-none transition-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent hover:text-foreground gap-2 after:hidden">Brand</TabsTrigger>
                  <TabsTrigger value="reputation" className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1 py-1 font-medium text-muted-foreground shadow-none transition-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent hover:text-foreground gap-2 after:hidden">Reputation</TabsTrigger>
                  <TabsTrigger value="subscription" className="inline-flex h-12 items-center justify-center whitespace-nowrap rounded-none border-x-0 border-t-0 border-b-2 border-transparent bg-transparent px-1 py-1 font-medium text-muted-foreground shadow-none transition-none focus-visible:ring-0 focus-visible:outline-none data-[state=active]:border-primary data-[state=active]:text-primary data-[state=active]:shadow-none data-[state=active]:bg-transparent hover:text-foreground gap-2 after:hidden">Plan &amp; Billing</TabsTrigger>
                </TabsList>
              </div>
              <TabsContent value="profile" className="mt-0 space-y-6 focus-visible:outline-none">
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
                  <h2 className="mb-3 px-2 text-lg font-bold tracking-tight text-foreground sm:text-xl">Intro</h2>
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

              </TabsContent>
              <TabsContent value="menu" className="mt-0 space-y-6 focus-visible:outline-none">
                <div className="space-y-5 border-t pt-6">
                  <FormField control={form.control} name="menuImages" render={({ field }) => (
                    <FormItem>
                      <div className="flex flex-wrap items-start justify-between gap-3 px-2">
                        <div>
                          <FormLabel className="text-lg font-bold tracking-tight text-foreground sm:text-xl">Menu Images</FormLabel>
                          <FormDescription className="mt-1">Upload up to 3 images of the restaurant&apos;s physical menu.</FormDescription>
                        </div>
                        <span className="text-xs font-medium text-muted-foreground">{field.value.length} / 3</span>
                      </div>
                      <FormControl>
                        <div className="space-y-3 px-2">
                          <input
                            type="file"
                            id="restaurant-menu-image-upload"
                            className="hidden"
                            accept="image/jpeg,image/png,image/webp,image/avif"
                            disabled={isUploadingMenuImage || field.value.length >= 3}
                            onChange={async (event) => {
                              const file = event.target.files?.[0];
                              if (file) await uploadImage(file, "menu");
                              event.target.value = "";
                            }}
                          />
                          <div className="flex flex-wrap items-center gap-3">
                            {field.value.map((url, index) => (
                              <div key={`${url}-${index}`} className="group relative size-24 overflow-hidden rounded-md border bg-muted">
                                <Image src={url} alt={`Restaurant menu page ${index + 1}`} fill sizes="96px" className="object-cover" />
                                <div className="absolute right-1 top-1 opacity-100 shadow-sm sm:opacity-0 sm:group-hover:opacity-100">
                                  <ImageRemovalConfirm
                                    label={`menu image ${index + 1}`}
                                    description="This menu image is removed immediately. Its R2 file is deleted if no other record uses it."
                                    onConfirm={() => removeProfileImage("menu", url)}
                                    trigger={<Button type="button" variant="destructive" size="icon" aria-label={`Remove menu image ${index + 1}`} className="size-7 rounded-full"><X className="size-4" /></Button>}
                                  />
                                </div>
                              </div>
                            ))}
                            {field.value.length < 3 && (
                              <Button
                                type="button"
                                variant="outline"
                                className="h-24 w-24 flex-col gap-1"
                                disabled={isUploadingMenuImage}
                                onClick={() => document.getElementById("restaurant-menu-image-upload")?.click()}
                              >
                                {isUploadingMenuImage ? <Loader2 className="size-5 animate-spin" /> : <ImagePlus className="size-5" />}
                                <span className="text-xs">{isUploadingMenuImage ? "Uploading" : "Add image"}</span>
                              </Button>
                            )}
                          </div>
                        </div>
                      </FormControl>
                      <FormMessage className="px-2" />
                    </FormItem>
                  )} />

                  <FormField control={form.control} name="discoveryKeywords" render={({ field }) => (
                    <FormItem>
                      <div className="flex flex-wrap items-start justify-between gap-3 px-2">
                        <div>
                          <FormLabel className="text-lg font-bold tracking-tight text-foreground sm:text-xl">Restaurant Keywords</FormLabel>
                          <FormDescription className="mt-1">Help customers discover your restaurant by the food you serve.</FormDescription>
                        </div>
                        <span className="text-xs font-medium text-muted-foreground">{field.value.length} / 5</span>
                      </div>
                      <FormControl>
                        <div className="space-y-3 px-2">
                          <Input
                            value={keywordDraft}
                            placeholder="e.g. Fast Food, Desi, Breakfast"
                            maxLength={40}
                            onChange={(event) => setKeywordDraft(event.target.value)}
                            onKeyDown={(event) => {
                              if (event.key === "Enter" || event.key === ",") {
                                event.preventDefault();
                                addRestaurantKeyword(field.value, field.onChange);
                              }
                            }}
                            aria-label="Add restaurant keyword"
                          />
                          {field.value.length > 0 && (
                            <div className="flex flex-wrap gap-2" aria-label="Restaurant keywords">
                              {field.value.map((keyword) => (
                                <Badge key={keyword} variant="secondary" className="gap-1.5 rounded-full px-3 py-1">
                                  {displayKeyword(keyword)}
                                  <button
                                    type="button"
                                    className="rounded-full outline-none hover:text-destructive focus-visible:ring-2 focus-visible:ring-ring"
                                    aria-label={`Remove ${displayKeyword(keyword)} keyword`}
                                    onClick={() => field.onChange(field.value.filter((value) => value !== keyword))}
                                  >
                                    <X className="size-3" />
                                  </button>
                                </Badge>
                              ))}
                            </div>
                          )}
                        </div>
                      </FormControl>
                      <FormMessage className="px-2" />
                    </FormItem>
                  )} />
                </div>

              </TabsContent>
              <TabsContent value="contact" className="mt-0 space-y-6 focus-visible:outline-none">
                <div className="pt-6 border-t mt-4">
                  <h2 className="mb-4 px-2 text-lg font-bold tracking-tight text-foreground sm:text-xl">Social Links</h2>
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
                          <Input type="tel" inputMode="tel" autoComplete="tel" placeholder="03026767428 or WhatsApp link" className="border-0 bg-transparent px-2 py-0 h-8 shadow-none focus-visible:ring-1 focus-visible:bg-muted/30 hover:bg-muted/30 transition-colors flex-1" {...field} value={field.value as string || ""} />
                        </FormControl>
                        <FormDescription className="sr-only">Enter a Pakistani WhatsApp number such as 03026767428, or paste a WhatsApp link.</FormDescription>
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
                  <h2 className="mb-4 px-2 text-lg font-bold tracking-tight text-foreground sm:text-xl">Internal Contacts (Private)</h2>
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

              </TabsContent>
              <TabsContent value="ordering" className="mt-0 space-y-6 focus-visible:outline-none">
                <div className="pt-6 border-t mt-6">
                  <h2 className="mb-4 px-2 text-lg font-bold tracking-tight text-foreground sm:text-xl">Delivery Configuration</h2>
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
                    <h2 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">Checkout payment methods</h2>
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
                {/* Features Toggles (Moved to Top) */}
                <div className="space-y-6 pb-6 border-b mb-6">
                  <h2 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">Features & Availability</h2>

                  <div className="space-y-4">
                    {FEATURE_KEYS.map((featureKey) => {
                      const featureMap: Record<string, string> = {
                        qr: "QR Menu Ordering",
                        dineIn: "Dine-In Support",
                        delivery: "Delivery Available",
                        pickup: "Pickup Available",
                        whatsapp: "WhatsApp Integration",
                        onlineStore: "Online Storefront"
                      };

                      return (
                        <FormField
                          key={featureKey}
                          control={form.control}
                          name={`features.${featureKey}`}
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

              </TabsContent>
              <TabsContent value="brand" className="mt-0 space-y-6 focus-visible:outline-none">
                <div className="space-y-3 pb-6 border-b">
                  <h2 className="text-lg font-bold tracking-tight text-foreground sm:text-xl">Store theme</h2>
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

              </TabsContent>
              <TabsContent value="reputation" className="mt-0 space-y-6 focus-visible:outline-none">
                {/* Public Reputation */}
                <div className="space-y-6">
                  <h2 className="border-b pb-3 text-lg font-bold tracking-tight text-foreground sm:text-xl">Public Reputation</h2>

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

              </TabsContent>
              <TabsContent value="subscription" className="mt-0 space-y-6 focus-visible:outline-none">
                <RestaurantBillingPanel data={initialBilling} />
              </TabsContent>
              <TabsContent value="hours" className="mt-0 max-w-4xl focus-visible:outline-none">
                <BusinessHoursEditor initialHours={initialHours} />
              </TabsContent>
            </Tabs>

          </div>
        </form>
      </Form>
    </div>
  );
}
