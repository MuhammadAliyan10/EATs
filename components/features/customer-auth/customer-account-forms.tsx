"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { zodResolver } from "@hookform/resolvers/zod";
import { useForm } from "react-hook-form";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Form, FormControl, FormDescription, FormField, FormItem, FormLabel, FormMessage } from "@/components/ui/form";
import { Card, CardContent } from "@/components/ui/card";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { deleteCustomerAddress, resetCustomerInferredPreferences, saveCustomerAddress, saveCustomerInterests, toggleCustomerFavorite, updateCustomerProfile } from "@/server/actions/customer-discovery";
import type { getCustomerDiscoveryData } from "@/server/actions/customer-discovery";

type DiscoveryData = Extract<Awaited<ReturnType<typeof getCustomerDiscoveryData>>, { success: true }>;
type Address = DiscoveryData["addresses"][number];
type Tag = DiscoveryData["tags"][number];

const customerAddressFormSchema = z.object({
  label: z.string().trim().min(1, "Add a label such as Home or Work.").max(40, "Label must be 40 characters or fewer."),
  address: z.string().trim().min(5, "Enter at least 5 characters.").max(500, "Address must be 500 characters or fewer."),
  citySlug: z.string().trim().min(1, "Choose a city.").max(100),
  instructions: z.string().trim().max(300, "Instructions must be 300 characters or fewer."),
  isDefault: z.boolean(),
});
type CustomerAddressFormValues = z.infer<typeof customerAddressFormSchema>;

const customerProfileSchema = z.object({
  name: z.string().trim().min(2, "Enter at least 2 characters.").max(120, "Name must be 120 characters or fewer.").regex(/\S/u, "Enter your name."),
});
type CustomerProfileValues = z.infer<typeof customerProfileSchema>;

export function RemoveCustomerFavorite({ kind, id, compact = false }: { kind: "restaurant" | "item"; id: string; compact?: boolean }) {
  const router = useRouter(); const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true); const result = await toggleCustomerFavorite(kind, id); setBusy(false);
    if (!result.success) toast.error(result.error); else { toast.success("Removed from favorites."); router.refresh(); }
  }
  return <Button type="button" variant="ghost" size={compact ? "icon" : "sm"} className={compact ? "size-9 shrink-0" : undefined} aria-label={compact ? "Remove from favorites" : undefined} disabled={busy} onClick={() => void remove()}>{busy ? <span className="text-xs">…</span> : <Heart className="size-4 fill-current text-primary" aria-hidden="true" />}{compact ? null : <span className="ml-2">Remove</span>}</Button>;
}

export function CustomerProfileForm({ initialName, phone }: { initialName: string; phone: string }) {
  const form = useForm<CustomerProfileValues>({
    resolver: zodResolver(customerProfileSchema),
    mode: "onChange",
    defaultValues: { name: initialName },
  });

  const submit = form.handleSubmit(async (values) => {
    try {
      const result = await updateCustomerProfile(values.name.trim());
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      form.reset({ name: values.name.trim() });
      toast.success("Profile updated.");
    } catch {
      toast.error("Could not update your profile. Please try again.");
    }
  });

  return <Form {...form}>
    <form onSubmit={submit} noValidate className="space-y-5">
      <FormField control={form.control} name="name" render={({ field }) => (
        <FormItem>
          <FormLabel>Full name</FormLabel>
          <FormControl><Input {...field} maxLength={120} autoComplete="name" /></FormControl>
          <FormDescription>Your name appears on your account and orders.</FormDescription>
          <FormMessage />
        </FormItem>
      )} />
      <div className="space-y-2">
        <Label htmlFor="customer-phone">Verified mobile number</Label>
        <Input id="customer-phone" value={phone} readOnly aria-readonly="true" />
        <p className="text-sm text-muted-foreground">To change your number, contact Eats support so we can verify the new number.</p>
      </div>
      <div className="flex justify-end border-t pt-4">
        <Button type="submit" disabled={!form.formState.isDirty || !form.formState.isValid || form.formState.isSubmitting} className="text-white hover:text-white">
          {form.formState.isSubmitting ? "Saving…" : "Save profile"}
        </Button>
      </div>
    </form>
  </Form>;
}

export function CustomerInterestsForm({ tags, initial }: { tags: Tag[]; initial: string[] }) {
  const [selected, setSelected] = useState(() => new Set(initial));
  const [busy, setBusy] = useState(false);
  function toggle(slug: string, checked: boolean) {
    setSelected((current) => { const next = new Set(current); if (checked && next.size < 10) next.add(slug); else if (!checked) next.delete(slug); return next; });
  }
  async function save() {
    setBusy(true); const result = await saveCustomerInterests([...selected]); setBusy(false);
    if (result.success) toast.success("Your interests are saved."); else toast.error(result.error);
  }
  return <div className="max-w-2xl space-y-5"><p className="text-sm text-muted-foreground">Choose up to 10. These choices guide recommendations and can be changed anytime.</p>
    <div className="grid gap-3 sm:grid-cols-2">{tags.map((tag) => <label key={tag.slug} className="flex min-h-12 items-center gap-3 rounded-lg border px-4 py-3"><Checkbox checked={selected.has(tag.slug)} onCheckedChange={(checked) => toggle(tag.slug, checked === true)} disabled={!selected.has(tag.slug) && selected.size >= 10} /><span className="text-sm font-medium">{tag.label}</span><span className="ml-auto text-xs capitalize text-muted-foreground">{tag.group.replaceAll("_", " ")}</span></label>)}</div>
    <Button onClick={() => void save()} disabled={busy} className="bg-primary text-white hover:bg-primary/90">{busy ? "Saving…" : "Save interests"}</Button>
  </div>;
}

export function ResetCustomerInferredPreferencesButton() {
  const [busy, setBusy] = useState(false);
  async function reset() {
    setBusy(true);
    const result = await resetCustomerInferredPreferences();
    setBusy(false);
    if (result.success) toast.success("Your inferred recommendation history was reset.");
    else toast.error(result.error);
  }
  return <div className="mt-8 border-t pt-6">
    <h2 className="font-semibold">Recommendation history</h2>
    <p className="mt-1 max-w-xl text-sm text-muted-foreground">Clear behavior-based recommendations. Your saved interests, favorites, addresses, and orders stay unchanged.</p>
    <AlertDialog>
      <AlertDialogTrigger asChild><Button type="button" variant="outline" className="mt-3" disabled={busy}>Reset inferred preferences</Button></AlertDialogTrigger>
      <AlertDialogContent>
        <AlertDialogHeader>
          <AlertDialogTitle>Reset inferred preferences?</AlertDialogTitle>
          <AlertDialogDescription>This clears the preference signals inferred from your browsing and favorite activity. Your explicit interests and saved items remain.</AlertDialogDescription>
        </AlertDialogHeader>
        <AlertDialogFooter>
          <AlertDialogCancel disabled={busy}>Cancel</AlertDialogCancel>
          <AlertDialogAction disabled={busy} variant="destructive" onClick={() => void reset()}>{busy ? "Resetting…" : "Reset preferences"}</AlertDialogAction>
        </AlertDialogFooter>
      </AlertDialogContent>
    </AlertDialog>
  </div>;
}

export function CustomerAddressManager({ addresses, cities: cityOptions }: { addresses: Address[]; cities: { slug: string; name: string }[] }) {
  const [editing, setEditing] = useState<Address | null>(null);
  const router = useRouter();
  const form = useForm<CustomerAddressFormValues>({
    resolver: zodResolver(customerAddressFormSchema),
    mode: "onChange",
    defaultValues: { label: "", address: "", citySlug: cityOptions[0]?.slug ?? "", instructions: "", isDefault: addresses.length === 0 },
  });
  function begin(item?: Address) {
    setEditing(item ?? null);
    form.reset({
      label: item?.label ?? "",
      address: item?.address ?? "",
      citySlug: item?.citySlug ?? cityOptions[0]?.slug ?? "",
      instructions: item?.instructions ?? "",
      isDefault: item?.isDefault ?? addresses.length === 0,
    });
  }
  const save = form.handleSubmit(async (values) => {
    try {
      const result = await saveCustomerAddress({ id: editing?.id, ...values, instructions: values.instructions || null });
      if (!result.success) {
        toast.error(result.error);
        return;
      }
      toast.success("Address saved.");
      setEditing(null);
      form.reset({ label: "", address: "", citySlug: cityOptions[0]?.slug ?? "", instructions: "", isDefault: false });
      router.refresh();
    } catch {
      toast.error("Could not save the address. Please try again.");
    }
  });
  async function remove(id: string) {
    try {
      const result = await deleteCustomerAddress(id);
      if (result.success) { toast.success("Address removed."); router.refresh(); }
      else toast.error(result.error);
    } catch {
      toast.error("Could not remove the address. Please try again.");
    }
  }
  return <div className="space-y-6">
    {addresses.length ? <div className="grid gap-3 md:grid-cols-2">{addresses.map((item) => <Card key={item.id} className="rounded-xl py-0 shadow-none"><CardContent className="p-4"><div className="flex items-start justify-between gap-3"><div className="min-w-0"><div className="flex flex-wrap items-center gap-2"><p className="font-semibold">{item.label}</p>{item.isDefault ? <span className="rounded-full bg-primary/10 px-2 py-0.5 text-xs font-medium text-primary">Default</span> : null}</div><p className="mt-2 line-clamp-3 text-sm text-muted-foreground">{item.address}</p><p className="mt-1 text-sm text-muted-foreground">{cityOptions.find((city) => city.slug === item.citySlug)?.name ?? item.citySlug}</p>{item.instructions ? <p className="mt-2 text-xs text-muted-foreground">Instructions: {item.instructions}</p> : null}</div><div className="flex shrink-0 gap-1"><Button type="button" variant="outline" size="sm" onClick={() => begin(item)}>Edit</Button><Button type="button" variant="ghost" size="sm" onClick={() => void remove(item.id)}>Remove</Button></div></div></CardContent></Card>)}</div> : <Card className="max-w-2xl rounded-xl border-dashed py-0 shadow-none"><CardContent className="px-5 py-8 text-center"><h2 className="font-semibold">No saved addresses yet</h2><p className="mt-1 text-sm text-muted-foreground">Save a delivery address to make checkout quicker.</p></CardContent></Card>}
    {!editing && addresses.length > 0 ? <Button type="button" variant="outline" onClick={() => begin()}>Add address</Button> : null}
    {(editing || !addresses.length) ? <Form {...form}><Card className="max-w-2xl rounded-xl py-0 shadow-none"><CardContent className="p-4 sm:p-6"><form onSubmit={save} noValidate className="grid gap-4 sm:grid-cols-2">
      <FormField control={form.control} name="label" render={({ field }) => <FormItem><FormLabel>Label</FormLabel><FormControl><Input {...field} maxLength={40} placeholder="Home, work…" autoComplete="address-line1" /></FormControl><FormMessage /></FormItem>} />
      <FormField control={form.control} name="citySlug" render={({ field }) => <FormItem><FormLabel>City</FormLabel><Select value={field.value} onValueChange={field.onChange} disabled={!cityOptions.length}><FormControl><SelectTrigger className="w-full"><SelectValue placeholder="Select a city" /></SelectTrigger></FormControl><SelectContent>{cityOptions.map((city) => <SelectItem key={city.slug} value={city.slug}>{city.name}</SelectItem>)}</SelectContent></Select>{cityOptions.length ? null : <FormDescription>No active cities are available right now.</FormDescription>}<FormMessage /></FormItem>} />
      <FormField control={form.control} name="address" render={({ field }) => <FormItem className="sm:col-span-2"><FormLabel>Delivery address</FormLabel><FormControl><Textarea {...field} maxLength={500} minLength={5} autoComplete="street-address" placeholder="House number, street, area or mohalla" className="min-h-24 resize-y" /></FormControl><FormDescription>{field.value.length}/500 characters</FormDescription><FormMessage /></FormItem>} />
      <FormField control={form.control} name="instructions" render={({ field }) => <FormItem className="sm:col-span-2"><FormLabel>Delivery instructions <span className="font-normal text-muted-foreground">(optional)</span></FormLabel><FormControl><Textarea {...field} maxLength={300} placeholder="Nearby landmark, gate or floor details" className="min-h-20 resize-y" /></FormControl><FormDescription>{field.value.length}/300 characters</FormDescription><FormMessage /></FormItem>} />
      <FormField control={form.control} name="isDefault" render={({ field }) => <FormItem className="flex flex-row items-center gap-2 space-y-0 sm:col-span-2"><FormControl><Checkbox checked={field.value} onCheckedChange={(checked) => field.onChange(checked === true)} /></FormControl><FormLabel className="cursor-pointer font-normal">Use as my default address</FormLabel></FormItem>} />
      <div className="flex justify-end gap-2 border-t pt-4 sm:col-span-2">{editing ? <Button type="button" variant="outline" onClick={() => { setEditing(null); form.reset(); }}>Cancel</Button> : null}<Button disabled={!cityOptions.length || !form.formState.isDirty || !form.formState.isValid || form.formState.isSubmitting} type="submit" className="text-white hover:text-white">{form.formState.isSubmitting ? "Saving…" : "Save address"}</Button></div>
    </form></CardContent></Card></Form> : null}
  </div>;
}
