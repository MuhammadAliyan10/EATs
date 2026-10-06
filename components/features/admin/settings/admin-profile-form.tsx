"use client";

import { useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { updateAdminProfile } from "@/server/actions/settings";
import { changeAdminPassword } from "@/server/actions/settings";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import imageCompression from "browser-image-compression";
import { uploadImageToStorage } from "@/lib/uploads/image-upload";
import { Loader2, Camera, Mail, Phone, User, Shield, KeyRound, X } from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import { ImageRemovalConfirm } from "@/components/shared/image-removal-confirm";

const adminProfileSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters").max(120),
  phone: z.string().trim().regex(/^\+?[0-9]{10,15}$/, "Enter a valid phone number"),
  phoneNumber: z.string().nullable().optional(),
  profilePictureUrl: z.string().nullable().optional(),
});

type AdminProfileFormValues = z.infer<typeof adminProfileSchema>;

interface Props {
  initialData: {
    name: string;
    email?: string | null;
    phone?: string | null;
    phoneNumber?: string | null;
    profilePictureUrl?: string | null;
    createdAt?: Date | null;
  };
}

export function AdminProfileForm({ initialData }: Props) {
  const router = useRouter();
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);
  const [currentPassword, setCurrentPassword] = useState("");
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [isChangingPassword, setIsChangingPassword] = useState(false);

  const form = useForm<AdminProfileFormValues>({
    resolver: zodResolver(adminProfileSchema),
    defaultValues: {
      name: initialData.name,
      phone: initialData.phone || "",
      phoneNumber: initialData.phoneNumber || "",
      profilePictureUrl: initialData.profilePictureUrl || null,
    },
  });
  const profilePictureUrl = useWatch({ control: form.control, name: "profilePictureUrl" });

  const uploadProfilePicture = async (file: File) => {
    if (file.size > 2 * 1024 * 1024) {
      toast.error("Image size must be less than 2MB");
      return null;
    }

    try {
      setIsUploading(true);
      toast.loading("Compressing image...", { id: "upload-dp" });

      const options = {
        maxSizeMB: 0.5,
        maxWidthOrHeight: 512,
        useWebWorker: true,
      };
      const compressedFile = await imageCompression(file, options);
      
      toast.loading("Uploading...", { id: "upload-dp" });
      const publicUrl = await uploadImageToStorage(compressedFile, "profile");
      toast.success("Profile picture uploaded!", { id: "upload-dp" });
      
      // Auto-save on image upload
      const newValues = {
        ...form.getValues(),
        profilePictureUrl: publicUrl
      };
      await updateAdminProfile(newValues);
      form.reset(newValues);
      router.refresh();
      
      return publicUrl;
    } catch (error) {
      console.error(error);
      const msg = error instanceof Error ? error.message : "Upload failed";
      toast.error(msg, { id: "upload-dp" });
      return null;
    } finally {
      setIsUploading(false);
    }
  };

  const onSubmit = async (data: AdminProfileFormValues) => {
    setIsSaving(true);
    try {
      const res = await updateAdminProfile(data);
      if (res.success) {
        toast.success("Profile updated");
        form.reset(data);
        router.refresh();
      } else {
        toast.error(res.error || "Failed to update profile");
      }
    } catch {
      toast.error("An error occurred");
    } finally {
      setIsSaving(false);
    }
  };

  const onChangePassword = async () => {
    if (newPassword !== confirmPassword) {
      toast.error("The new passwords do not match.");
      return;
    }
    setIsChangingPassword(true);
    try {
      const result = await changeAdminPassword({ currentPassword, newPassword });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Password updated. Sign in with your new password.");
      router.replace("/admin/login?passwordChanged=1");
    } catch {
      toast.error("Could not update the password.");
    } finally {
      setIsChangingPassword(false);
    }
  };

  const isDirty = form.formState.isDirty;

  return (
    <div className="w-full pb-12">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="grid gap-8 lg:grid-cols-3 items-start">
          
          {/* Left Column: Profile Picture & Basic Info Card */}
          <div className="lg:col-span-1 space-y-6">
            <div className="border rounded-xl p-6 bg-card shadow-sm flex flex-col items-center text-center space-y-6">
              
              {/* Profile Avatar Upload */}
              <div className="relative w-40 h-40 rounded-full bg-muted border-4 border-background shadow-md overflow-hidden group">
                {isUploading && (
                  <div className="absolute inset-0 z-50 bg-background/50 flex flex-col items-center justify-center backdrop-blur-sm">
                    <Loader2 className="w-6 h-6 animate-spin text-primary" />
                  </div>
                )}
                
                {profilePictureUrl ? (
                  <Image src={profilePictureUrl} alt="Profile Picture" fill className="object-cover" />
                ) : (
                  <div className="w-full h-full flex items-center justify-center text-muted-foreground bg-gradient-to-br from-muted to-muted/80">
                    <User className="w-12 h-12 opacity-40" />
                  </div>
                )}

                <label className="absolute inset-0 bg-black/50 opacity-0 group-hover:opacity-100 transition-all flex flex-col items-center justify-center cursor-pointer">
                  <Camera className="w-6 h-6 text-white mb-1" />
                  <span className="text-white text-xs font-medium">Update Photo</span>
                  <input type="file" className="hidden" accept="image/*" onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    await uploadProfilePicture(file);
                    e.target.value = ''; 
                  }} />
                </label>
                {profilePictureUrl ? <div className="absolute bottom-2 right-2 z-10"><ImageRemovalConfirm label="profile picture" description="The profile picture will be removed when you save. Its R2 file is deleted as part of the profile update." onConfirm={() => form.setValue("profilePictureUrl", null, { shouldDirty: true })} trigger={<Button type="button" variant="destructive" size="icon" className="size-8 rounded-full" aria-label="Remove profile picture"><X className="size-4" /></Button>} /></div> : null}
              </div>

              <div>
                <h3 className="text-xl font-bold tracking-tight">{initialData.name}</h3>
                <div className="flex flex-col items-center gap-2 mt-2">
                  <div className="px-2.5 py-0.5 rounded-full bg-primary/10 text-primary text-xs font-semibold flex items-center gap-1.5 border border-primary/20">
                    <Shield className="w-3.5 h-3.5" />
                    Administrator
                  </div>
                  {initialData.createdAt && (
                    <div className="text-xs text-muted-foreground font-medium">
                      Joined {new Intl.DateTimeFormat("en-US", { month: "long", year: "numeric" }).format(new Date(initialData.createdAt))}
                    </div>
                  )}
                </div>
              </div>

            </div>
              </div>

              {/* Right Column: Settings Form */}
          <div className="lg:col-span-2">
            <div className="border rounded-xl p-6 sm:p-8 bg-card shadow-sm">
              <div className="space-y-6">
                <div>
                  <h3 className="text-lg font-semibold tracking-tight">Personal Information</h3>
                  <p className="text-sm text-muted-foreground mb-6">Update your personal details and contact information.</p>
                </div>

                <div className="grid gap-6 sm:grid-cols-2">
                  <FormField control={form.control} name="name" render={({ field }) => (
                    <FormItem className="sm:col-span-2">
                      <FormLabel>Full Name</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <User className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                          <Input placeholder="Enter your full name" className="pl-9" {...field} />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <FormItem>
                    <FormLabel>Login Email</FormLabel>
                    <FormControl>
                      <div className="relative">
                        <Mail className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                        <Input placeholder="Not set" className="pl-9 bg-muted text-muted-foreground cursor-not-allowed focus-visible:ring-0" readOnly value={initialData.email || ""} />
                      </div>
                    </FormControl>
                    <p className="text-[0.8rem] text-muted-foreground mt-1 text-xs">Used for logging in.</p>
                  </FormItem>

                  <FormField control={form.control} name="phone" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Primary phone</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Phone className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                          <Input placeholder="03XXXXXXXXX" className="pl-9" {...field} />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />

                  <FormField control={form.control} name="phoneNumber" render={({ field }) => (
                    <FormItem>
                      <FormLabel>Alternate Phone (Optional)</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Phone className="absolute left-3 top-2.5 h-4 w-4 text-muted-foreground" />
                          <Input placeholder="+1..." className="pl-9" {...field} value={field.value || ""} />
                        </div>
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )} />
                </div>
                
                {isDirty && (
                  <div className="pt-6 mt-6 border-t flex justify-end">
                    <Button type="submit" disabled={isSaving} className="shadow-sm font-medium w-full sm:w-auto">
                      {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                      Save Changes
                    </Button>
                  </div>
                )}
                
              </div>
            </div>
          </div>

        </form>
        <div className="mt-6 border rounded-xl p-6 bg-card shadow-sm">
          <div className="flex items-start gap-3 mb-5">
            <div className="rounded-md bg-primary/10 p-2 text-primary"><KeyRound className="h-4 w-4" /></div>
            <div><h3 className="font-semibold">Change password</h3><p className="text-sm text-muted-foreground">Use at least 12 characters. You will need to sign in again after changing it.</p></div>
          </div>
          <div className="grid gap-4 sm:grid-cols-3">
            <div className="space-y-2"><FormLabel htmlFor="current-admin-password">Current password</FormLabel><Input id="current-admin-password" type="password" autoComplete="current-password" value={currentPassword} onChange={(event) => setCurrentPassword(event.target.value)} /></div>
            <div className="space-y-2"><FormLabel htmlFor="new-admin-password">New password</FormLabel><Input id="new-admin-password" type="password" autoComplete="new-password" minLength={12} value={newPassword} onChange={(event) => setNewPassword(event.target.value)} /></div>
            <div className="space-y-2"><FormLabel htmlFor="confirm-admin-password">Confirm new password</FormLabel><Input id="confirm-admin-password" type="password" autoComplete="new-password" minLength={12} value={confirmPassword} onChange={(event) => setConfirmPassword(event.target.value)} /></div>
          </div>
          <div className="mt-4 flex justify-end"><Button type="button" variant="outline" onClick={onChangePassword} disabled={isChangingPassword || currentPassword.length === 0 || newPassword.length < 12 || confirmPassword.length < 12}>{isChangingPassword && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}Update password</Button></div>
        </div>
      </Form>
    </div>
  );
}
