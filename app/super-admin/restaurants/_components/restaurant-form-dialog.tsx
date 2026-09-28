"use client";

import { useState, useTransition } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormDescription,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { restaurantSchema, type RestaurantFormValues } from "../schema";
import { upsertRestaurant } from "@/server/actions/super-admin/restaurants";
import { Plus, Store, Loader2 } from "lucide-react";

interface RestaurantFormDialogProps {
  restaurant?: any; // You can type this properly based on your DB schema if needed
  trigger?: React.ReactNode;
}

export function RestaurantFormDialog({ restaurant, trigger }: RestaurantFormDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, startTransition] = useTransition();

  const isEdit = !!restaurant;

  const form = useForm<RestaurantFormValues>({
    resolver: zodResolver(restaurantSchema) as any,
    defaultValues: {
      id: restaurant?.id || undefined,
      name: restaurant?.name || "",
      slug: restaurant?.slug || "",
      contactName: restaurant?.contactName || "",
      contactPhone: restaurant?.contactPhone || "",
      latitude: restaurant?.latitude ? Number(restaurant.latitude) : 33.7294, // Default to a central lat/lng if needed
      longitude: restaurant?.longitude ? Number(restaurant.longitude) : 73.0931,
      baseDeliveryFee: restaurant?.baseDeliveryFee || 0,
      baseDeliveryDistanceKm: restaurant?.baseDeliveryDistanceKm ? Number(restaurant.baseDeliveryDistanceKm) : 2,
      extraFeePerKm: restaurant?.extraFeePerKm || 0,
      maxDeliveryRadiusKm: restaurant?.maxDeliveryRadiusKm ? Number(restaurant.maxDeliveryRadiusKm) : 10,
      commissionRate: restaurant?.commissionRate ? Number(restaurant.commissionRate) : 0,
      fixedFeePerOrder: restaurant?.fixedFeePerOrder || 0,
      isActive: restaurant ? restaurant.isActive : true,
    },
  });

  function onSubmit(data: RestaurantFormValues) {
    startTransition(async () => {
      try {
        await upsertRestaurant(data);
        toast.success(isEdit ? "Restaurant updated successfully!" : "Restaurant created successfully!");
        setOpen(false);
        form.reset();
      } catch (error: any) {
        toast.error(error.message || "Failed to save restaurant.");
      }
    });
  }

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger ? trigger : (
          <Button className="bg-indigo-600 hover:bg-indigo-700 text-white">
            <Plus className="mr-2 h-4 w-4" />
            Provision Tenant
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="sm:max-w-[700px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Store className="h-5 w-5 text-indigo-600" />
            {isEdit ? "Edit Restaurant Config" : "Provision New Tenant"}
          </DialogTitle>
          <DialogDescription>
            Configure the core settings, geolocation, and billing rules for this tenant.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit as any)} className="space-y-6">
            
            {/* Core Info */}
            <div className="space-y-4">
              <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-500">Core Info</h3>
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control as any}
                  name="name"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Restaurant Name</FormLabel>
                      <FormControl>
                        <Input placeholder="e.g. Classy Crave" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="slug"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>URL Slug</FormLabel>
                      <FormControl>
                        <Input placeholder="classy-crave" {...field} disabled={isEdit} />
                      </FormControl>
                      <FormDescription>Unique identifier (lowercase, dashes only).</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
              
              {/* Contact Info */}
              <div className="grid grid-cols-2 gap-4 mt-4">
                <FormField
                  control={form.control as any}
                  name="contactName"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Owner/Manager Name</FormLabel>
                      <FormControl>
                        <Input placeholder="John Doe" {...field} value={field.value || ""} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="contactPhone"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Contact Phone</FormLabel>
                      <FormControl>
                        <Input placeholder="+92..." {...field} value={field.value || ""} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            {/* Location */}
            <div className="space-y-4 pt-4 border-t">
              <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-500">Store Geolocation</h3>
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control as any}
                  name="latitude"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Latitude</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.0000001" placeholder="33.7294" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="longitude"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Longitude</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.0000001" placeholder="73.0931" {...field} />
                      </FormControl>
                      <FormDescription>Use Google Maps to copy the exact coordinates.</FormDescription>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            {/* Delivery Logic */}
            <div className="space-y-4 pt-4 border-t">
              <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-500">Delivery Rules</h3>
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control as any}
                  name="baseDeliveryFee"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Base Fee (Rs.)</FormLabel>
                      <FormControl>
                        <Input type="number" placeholder="50" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="baseDeliveryDistanceKm"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Base Distance (km)</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.1" placeholder="2.0" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="extraFeePerKm"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Extra Fee per km (Rs.)</FormLabel>
                      <FormControl>
                        <Input type="number" placeholder="10" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="maxDeliveryRadiusKm"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Max Radius (km)</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.1" placeholder="10.0" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            {/* Billing Structure */}
            <div className="space-y-4 pt-4 border-t">
              <h3 className="font-semibold text-sm uppercase tracking-wider text-zinc-500">Billing & Fees</h3>
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control as any}
                  name="commissionRate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Commission Rate (%)</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.01" placeholder="5.00" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
                <FormField
                  control={form.control as any}
                  name="fixedFeePerOrder"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Fixed Fee per Order (Rs.)</FormLabel>
                      <FormControl>
                        <Input type="number" placeholder="0" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>
            
            <div className="pt-4 border-t">
              <FormField
                control={form.control as any}
                name="isActive"
                render={({ field }) => (
                  <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4 shadow-sm">
                    <div className="space-y-0.5">
                      <FormLabel className="text-base">Store Active Status</FormLabel>
                      <FormDescription>
                        Toggle this to instantly pause or resume all ordering capabilities for this tenant.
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
            </div>

            <div className="flex justify-end gap-3 pt-4 border-t">
              <Button variant="ghost" type="button" onClick={() => setOpen(false)}>Cancel</Button>
              <Button type="submit" className="bg-indigo-600 hover:bg-indigo-700" disabled={isPending}>
                {isPending && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                {isEdit ? "Save Changes" : "Create Tenant"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
