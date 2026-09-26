"use client";

import { useState } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Switch } from "@/components/ui/switch";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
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
import { toast } from "sonner";
import { Plus, MapPin } from "lucide-react";
import { restaurantSchema, type RestaurantFormValues } from "../schema";
import { upsertRestaurant } from "@/server/actions/super-admin/restaurants";
import { useQueryClient } from "@tanstack/react-query";

interface RestaurantDialogProps {
  initialData?: RestaurantFormValues;
  trigger?: React.ReactNode;
  onSuccess?: () => void;
}

export function RestaurantDialog({ initialData, trigger, onSuccess }: RestaurantDialogProps) {
  const [open, setOpen] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const queryClient = useQueryClient();

  const form = useForm<RestaurantFormValues>({
    resolver: zodResolver(restaurantSchema) as any,
    defaultValues: initialData || {
      name: "",
      slug: "",
      latitude: 0,
      longitude: 0,
      baseDeliveryFee: 0,
      baseDeliveryDistanceKm: 0,
      extraFeePerKm: 0,
      maxDeliveryRadiusKm: 0,
      commissionRate: 0,
      fixedFeePerOrder: 0,
      isActive: true,
    },
  });

  const onSubmit = async (data: RestaurantFormValues) => {
    setIsPending(true);
    try {
      await upsertRestaurant(data);
      toast.success(initialData ? "Restaurant updated" : "Restaurant created");
      queryClient.invalidateQueries({ queryKey: ["super-admin", "restaurants"] });
      setOpen(false);
      form.reset();
      if (onSuccess) onSuccess();
    } catch (error: any) {
      toast.error(error.message || "Failed to save restaurant");
    } finally {
      setIsPending(false);
    }
  };

  const handleGetLocation = () => {
    if (!navigator.geolocation) {
      toast.error("Geolocation is not supported by your browser");
      return;
    }
    
    toast.info("Fetching location...");
    navigator.geolocation.getCurrentPosition(
      (position) => {
        form.setValue("latitude", position.coords.latitude);
        form.setValue("longitude", position.coords.longitude);
        toast.success("Location updated");
      },
      (error) => {
        toast.error("Failed to get location. Please ensure location permissions are granted.");
      }
    );
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        {trigger || (
          <Button className="bg-primary text-primary-foreground hover:bg-primary/90">
            <Plus className="mr-2 h-4 w-4" />
            Add Restaurant
          </Button>
        )}
      </DialogTrigger>
      <DialogContent className="!max-w-[800px] !w-[90vw] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>{initialData ? "Edit Restaurant" : "Add New Restaurant"}</DialogTitle>
          <DialogDescription>
            Configure the tenant settings, delivery geofences, and billing structure.
          </DialogDescription>
        </DialogHeader>

        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit as any)} className="space-y-6">
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control as any}
                name="name"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Restaurant Name</FormLabel>
                    <FormControl>
                      <Input placeholder="E.g. Classy Crave" {...field} />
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
                    <FormLabel>Tenant Slug</FormLabel>
                    <FormControl>
                      <Input placeholder="classy-crave" {...field} />
                    </FormControl>
                    <FormDescription>Unique identifier (lowercase, dashes).</FormDescription>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between">
                <h4 className="text-sm font-medium">Geolocation</h4>
                <Button type="button" variant="outline" size="sm" onClick={handleGetLocation}>
                  <MapPin className="mr-2 h-4 w-4 text-primary" />
                  Get Current Location
                </Button>
              </div>
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control as any}
                  name="latitude"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Latitude</FormLabel>
                      <FormControl>
                        <Input type="number" step="any" {...field} />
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
                        <Input type="number" step="any" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-sm font-medium border-b pb-2">Delivery & Fees</h4>
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control as any}
                  name="baseDeliveryFee"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Base Delivery Fee (Rs)</FormLabel>
                      <FormControl>
                        <Input type="number" {...field} />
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
                      <FormLabel>Base Distance (Km)</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.1" {...field} />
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
                      <FormLabel>Extra Fee per Km (Rs)</FormLabel>
                      <FormControl>
                        <Input type="number" {...field} />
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
                      <FormLabel>Max Radius (Km)</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.1" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <div className="space-y-4">
              <h4 className="text-sm font-medium border-b pb-2">Platform Billing</h4>
              <div className="grid grid-cols-2 gap-4">
                <FormField
                  control={form.control as any}
                  name="commissionRate"
                  render={({ field }) => (
                    <FormItem>
                      <FormLabel>Commission Rate (%)</FormLabel>
                      <FormControl>
                        <Input type="number" step="0.1" max="100" {...field} />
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
                      <FormLabel>Fixed Fee per Order (Rs)</FormLabel>
                      <FormControl>
                        <Input type="number" {...field} />
                      </FormControl>
                      <FormMessage />
                    </FormItem>
                  )}
                />
              </div>
            </div>

            <FormField
              control={form.control as any}
              name="isActive"
              render={({ field }) => (
                <FormItem className="flex flex-row items-center justify-between rounded-lg border p-4">
                  <div className="space-y-0.5">
                    <FormLabel className="text-base">Active Status</FormLabel>
                    <FormDescription>
                      Toggle to immediately suspend or activate this tenant on the platform.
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

            <DialogFooter>
              <Button type="button" variant="outline" onClick={() => setOpen(false)}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending} className="bg-primary hover:bg-primary/90">
                {isPending ? "Saving..." : "Save Restaurant"}
              </Button>
            </DialogFooter>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
