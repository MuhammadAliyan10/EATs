"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import * as z from "zod";
import { toast } from "sonner";
import { Loader2 } from "lucide-react";

import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Form,
  FormControl,
  FormField,
  FormItem,
  FormLabel,
  FormMessage,
} from "@/components/ui/form";
import { Input } from "@/components/ui/input";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { createRider, updateRider, type RiderRecord } from "@/server/actions/riders";

const formSchema = z.object({
  name: z.string().min(2, "Name must be at least 2 characters"),
  phone: z.string().min(10, "Valid phone required"),
  email: z.string().email("Valid email required").or(z.literal("")),
  vehicleType: z.string().min(1, "Select a vehicle type"),
  vehiclePlate: z.string().or(z.literal("")),
  password: z.string(),
});

type FormValues = z.infer<typeof formSchema>;

interface RiderDialogFormProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  rider?: RiderRecord;
}

export function RiderDialogForm({ open, onOpenChange, rider }: RiderDialogFormProps) {
  const router = useRouter();
  const [isPending, setIsPending] = useState(false);

  const form = useForm<FormValues>({
    resolver: zodResolver(formSchema) as import("react-hook-form").Resolver<FormValues>,
    defaultValues: {
      name: rider?.name ?? "",
      phone: rider?.phone ?? "",
      email: rider?.email ?? "",
      vehicleType: rider?.vehicleType ?? "bike",
      vehiclePlate: rider?.vehiclePlate ?? "",
      password: "",
    },
  });

  const onSubmit = async (data: FormValues) => {
    if (!rider && data.password.trim().length < 8) {
      form.setError("password", { message: "Password must be at least 8 characters" });
      return;
    }
    setIsPending(true);
    const res = rider
      ? await updateRider({ id: rider.id, ...data })
      : await createRider(data);
    setIsPending(false);

    if (res.success) {
      toast.success(rider ? "Rider details updated" : "Rider created successfully");
      form.reset();
      onOpenChange(false);
      router.refresh();
    } else {
      toast.error(res.error || "Failed to create rider");
    }
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-[425px]">
        <DialogHeader>
        <DialogTitle>{rider ? "Edit Rider" : "Add Rider"}</DialogTitle>
        <DialogDescription>
          {rider ? "Update this rider’s account and delivery vehicle details." : "Create a new rider account and profile for delivery assignment."}
          </DialogDescription>
        </DialogHeader>
        <Form {...form}>
          <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField
              control={form.control}
              name="name"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Full Name</FormLabel>
                  <FormControl>
                    <Input placeholder="John Doe" disabled={isPending} {...field} />
                  </FormControl>
                  <FormMessage />
                </FormItem>
              )}
            />
            
            <div className="grid grid-cols-2 gap-4">
              <FormField
                control={form.control}
                name="phone"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Phone Number</FormLabel>
                    <FormControl>
                      <Input placeholder="03XXXXXXXXX" disabled={isPending} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
              <FormField
                control={form.control}
                name="email"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>Email (Optional)</FormLabel>
                    <FormControl>
                      <Input placeholder="john@example.com" disabled={isPending} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />
            </div>

            <FormField
              control={form.control}
              name="vehicleType"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>Vehicle Type</FormLabel>
                  <Select onValueChange={field.onChange} value={field.value} disabled={isPending}>
                    <FormControl><SelectTrigger><SelectValue placeholder="Select vehicle" /></SelectTrigger></FormControl>
                    <SelectContent>
                      <SelectItem value="bike">Bike</SelectItem>
                      <SelectItem value="motorcycle">Motorcycle</SelectItem>
                      <SelectItem value="car">Car</SelectItem>
                      <SelectItem value="bicycle">Bicycle</SelectItem>
                    </SelectContent>
                  </Select>
                  <FormMessage />
                </FormItem>
              )}
            />

              <FormField
                control={form.control}
                name="vehiclePlate"
                render={({ field }) => (
                  <FormItem>
                    <FormLabel>License Plate (Optional)</FormLabel>
                    <FormControl>
                      <Input placeholder="XYZ-1234" disabled={isPending} {...field} />
                    </FormControl>
                    <FormMessage />
                  </FormItem>
                )}
              />

            <FormField
              control={form.control}
              name="password"
              render={({ field }) => (
                <FormItem>
                  <FormLabel>{rider ? "New Password (Optional)" : "Temporary Password"}</FormLabel>
                  <FormControl>
                    <Input type="password" autoComplete="new-password" placeholder={rider ? "Leave blank to keep current password" : "At least 8 characters"} disabled={isPending} {...field} />
                  </FormControl>
                  <p className="text-xs text-muted-foreground">{rider ? "Changing the password signs out the rider’s existing sessions." : "The rider can use this password to sign in."}</p>
                  <FormMessage />
                </FormItem>
              )}
            />

            <div className="flex justify-end gap-3 pt-4">
              <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isPending}>
                Cancel
              </Button>
              <Button type="submit" disabled={isPending}>
                {isPending && <Loader2 className="w-4 h-4 mr-2 animate-spin" />}
                {rider ? "Save Changes" : "Create Rider"}
              </Button>
            </div>
          </form>
        </Form>
      </DialogContent>
    </Dialog>
  );
}
