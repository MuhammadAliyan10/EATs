"use client";

import { useQuery, useMutation, useQueryClient } from "@tanstack/react-query";
import { getSystemSettings, saveSystemSettings, SystemSettingsConfig } from "@/server/actions/super-admin/settings";
import { PageHeader } from "@/components/shared/page-header";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { toast } from "sonner";
import { Save, MessageCircle, CreditCard, Percent } from "lucide-react";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { useForm as useReactHookForm } from "react-hook-form";
import { useEffect } from "react";

const settingsSchema = z.object({
  metaApiToken: z.string(),
  whatsappPhoneNumberId: z.string(),
  stripeSecretKey: z.string(),
  defaultCommissionRate: z.string().regex(/^\d+(\.\d{1,2})?$/, "Must be a valid percentage (e.g., 5.00)"),
});

type SettingsFormValues = z.infer<typeof settingsSchema>;

export function SettingsClient() {
  const queryClient = useQueryClient();

  const { data, isLoading } = useQuery({
    queryKey: ["super-admin", "system-settings"],
    queryFn: getSystemSettings,
    staleTime: 5 * 60 * 1000,
  });

  const form = useReactHookForm<SettingsFormValues>({
    resolver: zodResolver(settingsSchema),
    defaultValues: {
      metaApiToken: "",
      whatsappPhoneNumberId: "",
      stripeSecretKey: "",
      defaultCommissionRate: "5.00",
    },
  });

  useEffect(() => {
    if (data) {
      form.reset(data);
    }
  }, [data, form]);

  const saveMutation = useMutation({
    mutationFn: saveSystemSettings,
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["super-admin", "system-settings"] });
      toast.success("System configurations updated successfully");
    },
    onError: (error) => {
      toast.error(error instanceof Error ? error.message : "Failed to save settings");
    },
  });

  function onSubmit(values: any) {
    saveMutation.mutate(values as SystemSettingsConfig);
  }

  if (isLoading) {
    return <SettingsSkeleton />;
  }

  return (
    <div className="space-y-6">
      <PageHeader 
        heading="Platform Configuration" 
        description="Global system integrations, API keys, and financial defaults."
      />

      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-6">
          <div className="grid gap-6 md:grid-cols-2">
            
            {/* WhatsApp Integration */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <MessageCircle className="w-5 h-5 text-green-500" />
                  Meta WhatsApp API
                </CardTitle>
                <CardDescription>Global credentials for outbound messaging.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control as any}
                  name="metaApiToken"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Meta API Access Token</FormLabel>
                      <FormControl>
                        <Input type="password" placeholder="EAAG..." {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="whatsappPhoneNumberId"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Phone Number ID</FormLabel>
                      <FormControl>
                        <Input placeholder="1234567890" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>

            {/* Financial & Payments */}
            <Card>
              <CardHeader>
                <CardTitle className="flex items-center gap-2">
                  <CreditCard className="w-5 h-5 text-indigo-500" />
                  Payments & Finance
                </CardTitle>
                <CardDescription>Default rates and gateway keys.</CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <FormField
                  control={form.control as any}
                  name="defaultCommissionRate"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Default Commission Rate (%)</FormLabel>
                      <FormControl>
                        <div className="relative">
                          <Percent className="absolute left-3 top-2.5 h-4 w-4 text-zinc-500" />
                          <Input className="pl-9" placeholder="5.00" {...field} />
                        </div>
                      </FormControl>
                      <FormDescription>Applied to new restaurants automatically.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="stripeSecretKey"
                  render={({ field }: any) => (
                    <FormItem>
                      <FormLabel>Stripe Secret Key</FormLabel>
                      <FormControl>
                        <Input type="password" placeholder="sk_test_..." {...field} />
                      </FormControl>
                      <FormDescription>For processing tenant settlement charges.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </CardContent>
            </Card>
          </div>

          <div className="flex justify-end">
            <Button type="submit" disabled={saveMutation.isPending} className="w-full md:w-auto">
              <Save className="w-4 h-4 mr-2" />
              {saveMutation.isPending ? "Saving..." : "Save Configuration"}
            </Button>
          </div>
        </form>
      </Form>
    </div>
  );
}

function SettingsSkeleton() {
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
            <div className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-10 w-full" /></div>
          </CardContent>
        </Card>
        <Card>
          <CardHeader><Skeleton className="h-6 w-48" /></CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2"><Skeleton className="h-4 w-32" /><Skeleton className="h-10 w-full" /></div>
            <div className="space-y-2"><Skeleton className="h-4 w-24" /><Skeleton className="h-10 w-full" /></div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
