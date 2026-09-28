"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { updateAdminProfile } from "@/server/actions/settings";
import { toast } from "sonner";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { FileUpload } from "@/components/ui/file-upload";
import imageCompression from "browser-image-compression";
import { getPresignedUploadUrl } from "@/server/actions/upload";
import { Loader2, Trash2 } from "lucide-react";
import Image from "next/image";

const adminProfileSchema = z.object({
  name: z.string().min(1, "Name is required"),
  phoneNumber: z.string().nullable().optional(),
  profilePictureUrl: z.string().nullable().optional(),
});

type AdminProfileFormValues = z.infer<typeof adminProfileSchema>;

interface Props {
  initialData: {
    name: string;
    phoneNumber?: string | null;
    profilePictureUrl?: string | null;
  };
}

export function AdminProfileForm({ initialData }: Props) {
  const [isSaving, setIsSaving] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  const form = useForm<AdminProfileFormValues>({
    resolver: zodResolver(adminProfileSchema),
    defaultValues: {
      name: initialData.name,
      phoneNumber: initialData.phoneNumber || "",
      profilePictureUrl: initialData.profilePictureUrl || null,
    },
  });

  const onSubmit = async (data: AdminProfileFormValues) => {
    setIsSaving(true);
    try {
      const res = await updateAdminProfile(data);
      if (res.success) {
        toast.success("Profile updated");
      } else {
        toast.error(res.error || "Failed to update profile");
      }
    } catch (error) {
      toast.error("An error occurred");
    } finally {
      setIsSaving(false);
    }
  };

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
      
      toast.loading("Preparing upload...", { id: "upload-dp" });
      const { presignedUrl, publicUrl } = await getPresignedUploadUrl(compressedFile.name, compressedFile.type, compressedFile.size);
      
      toast.loading("Uploading...", { id: "upload-dp" });
      const uploadRes = await fetch(presignedUrl, {
        method: "PUT",
        body: compressedFile,
        headers: { "Content-Type": compressedFile.type },
      });

      if (!uploadRes.ok) throw new Error("Upload failed");
      toast.success("Profile picture uploaded!", { id: "upload-dp" });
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

  return (
    <div className="space-y-8">
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-8 border rounded-xl p-6 bg-card shadow-sm max-w-2xl">
          <FormField control={form.control} name="profilePictureUrl" render={({ field }) => (
            <FormItem className="flex flex-col items-center sm:items-start gap-2">
              <FormLabel>Profile Picture</FormLabel>
              <FormControl>
                <div className="relative w-32 h-32">
                  {isUploading && (
                    <div className="absolute inset-0 z-50 bg-background/50 flex items-center justify-center rounded-full backdrop-blur-sm border">
                      <Loader2 className="w-6 h-6 animate-spin text-primary" />
                    </div>
                  )}
                  {!field.value ? (
                    <div className="w-full h-full [&>div]:h-full [&>div]:w-full [&>div]:rounded-full [&>div]:flex [&>div]:items-center [&>div]:justify-center overflow-hidden">
                      <FileUpload onChange={async (files) => {
                        const file = files[0];
                        if (!file) return;
                        const url = await uploadProfilePicture(file);
                        if (url) form.setValue("profilePictureUrl", url);
                      }} />
                    </div>
                  ) : (
                    <div className="w-full h-full relative rounded-full overflow-hidden border-2 border-primary group shadow-md">
                      <Image src={field.value} alt="Profile" fill className="object-cover" />
                      <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center cursor-pointer" onClick={() => form.setValue("profilePictureUrl", null)}>
                        <Trash2 className="w-5 h-5 text-white" />
                      </div>
                    </div>
                  )}
                </div>
              </FormControl>
              <FormMessage />
            </FormItem>
          )} />

          <div className="grid grid-cols-1 gap-6">
            <FormField control={form.control} name="name" render={({ field }) => (
              <FormItem>
                <FormLabel>Full Name</FormLabel>
                <FormControl><Input placeholder="John Doe" {...field} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />

            <FormField control={form.control} name="phoneNumber" render={({ field }) => (
              <FormItem>
                <FormLabel>Phone Number</FormLabel>
                <FormControl><Input placeholder="+1..." {...field} value={field.value || ""} /></FormControl>
                <FormMessage />
              </FormItem>
            )} />
          </div>

          <Button type="submit" disabled={isSaving} className="w-full sm:w-auto">
            {isSaving && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
            Save Profile
          </Button>
        </form>
      </Form>
    </div>
  );
}
