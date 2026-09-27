"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getPlatformCMS, savePlatformCMS, PlatformConfig } from "@/server/actions/super-admin/cms";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Switch } from "@/components/ui/switch";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Save, LayoutTemplate, Megaphone, ShieldAlert } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm as useReactHookForm } from "react-hook-form";
import { useEffect } from "react";

const cmsSchema = z.object({
  heroTitle: z.string().min(3, "Title must be at least 3 characters"),
  heroSubtitle: z.string().min(5, "Subtitle must be at least 5 characters"),
  globalAnnouncement: z.string(),
  maintenanceMode: z.boolean(),
});

type CMSFormValues = z.infer<typeof cmsSchema>;

export function CMSClient() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "platform-cms"],
    queryFn: getPlatformCMS,
    staleTime: 5 * 60 * 1000,
  });

  const form = useReactHookForm<CMSFormValues>({
    resolver: zodResolver(cmsSchema),
    defaultValues: {
      heroTitle: "",
      heroSubtitle: "",
      globalAnnouncement: "",
      maintenanceMode: false,
    },
  });

  useEffect(() => {
    if (data) {
      form.reset(data);
    }
  }, [data, form]);

  const saveMutation = useMutation({
    mutationFn: savePlatformCMS,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["super-admin", "platform-cms"] });
      toast.success("Platform CMS updated successfully");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to save CMS config");
    },
  });

  function onSubmit(values: any) {
    saveMutation.mutate(values as PlatformConfig);
  }

  if (isLoading) {
    return <CMSSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Content Management" 
        description="Global platform text, announcements, and maintenance modes."
      />

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            
            {/* Landing Page Content */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <LayoutTemplate className="w-5 h-5 text-indigo-500" />
                  Landing Page Content
                </CardTitle>
                <CardDescription>Control the marketing site hero section.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control as any}
                  name="heroTitle"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Hero Title</FormLabel>
                      <FormControl>
                        <Input placeholder="EATs Operating System" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="heroSubtitle"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Hero Subtitle</FormLabel>
                      <FormControl>
                        <Textarea placeholder="Powering delivery and dine-in..." {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            {/* Platform Announcements */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <Megaphone className="w-5 h-5 text-emerald-500" />
                  Tenant Announcements
                </CardTitle>
                <CardDescription>Broadcast a banner to all tenant admin panels.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control as any}
                  name="globalAnnouncement"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Global Banner Text</FormLabel>
                      <FormControl>
                        <Textarea placeholder="e.g. Scheduled maintenance on Friday at 2 AM..." {...field} />
                      </FormControl>
                      <FormDescription>Leave blank to hide the banner.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            {/* Danger Zone */}
            <Card className="border-red-200">
              <CardHeader>
                <CardTitle className="flex items-center gap-2 text-red-600">
                  <ShieldAlert className="w-5 h-5" />
                  Danger Zone
                </CardTitle>
                <CardDescription>Critical platform overrides.</CardDescription>
              </CardHeader>
              <CardContent>
                <FormField
                  control={form.control as any}
                  name="maintenanceMode"
                  render={({ field }: any) => (
                    <FormItem className="flex flex-row items-center justify-between rounded-lg border border-red-100 bg-red-50/50 p-4">
                      <div className="space-y-0.5">
                        <FormLabel className="text-base text-red-900">Maintenance Mode</FormLabel>
                        <FormDescription className="text-red-700/80">
                          Lock out all users (tenants and customers). Only Super Admins can log in.
                        </FormDescription>
                      </div>
                      <FormControl>
                        <Switch
                          checked={field.value}
                          onCheckedChange={field.onChange}
                        />
                      </FormControl>
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saveMutation.isPending} className="w-full md:w-auto">
              <Save className="w-4 h-4 mr-2" />
              {saveMutation.isPending ? "Saving..." : "Save Changes"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}

function CMSSkeleton() {
  return (
    <div className="space-y-6">
      <div className="space-y-2 pb-4">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-4 w-96" />
      </div>
      <div className="grid gap-6 md:grid-cols-2">
        <Card>
          <CardHeader><Skeleton className="h-6 w-48" /></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-10 w-full" /></div>
            <div className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-20 w-full" /></div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><Skeleton className="h-6 w-48" /></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-24 w-full" /></div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
