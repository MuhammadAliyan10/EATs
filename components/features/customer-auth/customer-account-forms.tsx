"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Heart } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger } from "@/components/ui/alert-dialog";
import { deleteCustomerAddress, resetCustomerInferredPreferences, saveCustomerAddress, saveCustomerInterests, toggleCustomerFavorite, updateCustomerProfile } from "@/server/actions/customer-discovery";
import type { getCustomerDiscoveryData } from "@/server/actions/customer-discovery";

type DiscoveryData = Extract<Awaited<ReturnType<typeof getCustomerDiscoveryData>>, { success: true }>;
type Address = DiscoveryData["addresses"][number];
type Tag = DiscoveryData["tags"][number];

export function RemoveCustomerFavorite({ kind, id }: { kind: "restaurant" | "item"; id: string }) {
  const router = useRouter(); const [busy, setBusy] = useState(false);
  async function remove() {
    setBusy(true); const result = await toggleCustomerFavorite(kind, id); setBusy(false);
    if (!result.success) toast.error(result.error); else { toast.success("Removed from favorites."); router.refresh(); }
  }
  return <Button type="button" variant="outline" size="sm" disabled={busy} onClick={() => void remove()}><Heart className="mr-2 size-4 fill-current text-primary" />{busy ? "Updating…" : "Remove"}</Button>;
}

export function CustomerProfileForm({ initialName, phone }: { initialName: string; phone: string }) {
  const [name, setName] = useState(initialName);
  const [busy, setBusy] = useState(false);
  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    const result = await updateCustomerProfile(name);
    setBusy(false);
    if (result.success) toast.success("Profile updated."); else toast.error(result.error);
  }
  return <form onSubmit={submit} className="max-w-xl space-y-5">
    <div className="space-y-2"><Label htmlFor="customer-name">Full name</Label><Input id="customer-name" value={name} maxLength={120} onChange={(event) => setName(event.target.value)} required minLength={2} /></div>
    <div className="space-y-2"><Label htmlFor="customer-phone">Verified mobile number</Label><Input id="customer-phone" value={phone} readOnly aria-readonly="true" /><p className="text-sm text-muted-foreground">To change your number, contact Eats support so we can verify the new number.</p></div>
    <Button type="submit" disabled={busy} className="bg-primary text-white hover:bg-primary/90">{busy ? "Saving…" : "Save profile"}</Button>
  </form>;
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
  const [label, setLabel] = useState(""); const [address, setAddress] = useState(""); const [citySlug, setCitySlug] = useState(cityOptions[0]?.slug ?? "");
  const [instructions, setInstructions] = useState(""); const [isDefault, setIsDefault] = useState(false); const [busy, setBusy] = useState(false);
  function begin(item?: Address) { setEditing(item ?? null); setLabel(item?.label ?? ""); setAddress(item?.address ?? ""); setCitySlug(item?.citySlug ?? cityOptions[0]?.slug ?? ""); setInstructions(item?.instructions ?? ""); setIsDefault(item?.isDefault ?? addresses.length === 0); }
  async function save(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault(); setBusy(true);
    const result = await saveCustomerAddress({ id: editing?.id, label, address, citySlug, instructions: instructions || null, isDefault });
    setBusy(false); if (result.success) { toast.success("Address saved."); window.location.reload(); } else toast.error(result.error);
  }
  async function remove(id: string) { const result = await deleteCustomerAddress(id); if (result.success) window.location.reload(); else toast.error(result.error); }
  return <div className="space-y-6">
    <div className="grid gap-3 md:grid-cols-2">{addresses.map((item) => <article key={item.id} className="rounded-lg border p-4"><div className="flex items-start justify-between gap-3"><div><p className="font-semibold">{item.label}{item.isDefault ? <span className="ml-2 text-xs font-normal text-primary">Default</span> : null}</p><p className="mt-1 text-sm text-muted-foreground">{item.address}</p><p className="text-sm text-muted-foreground">{cityOptions.find((city) => city.slug === item.citySlug)?.name ?? item.citySlug}</p></div><div className="flex gap-2"><Button type="button" variant="outline" size="sm" onClick={() => begin(item)}>Edit</Button><Button type="button" variant="ghost" size="sm" onClick={() => void remove(item.id)}>Remove</Button></div></div></article>)}</div>
    {!editing ? <Button variant="outline" onClick={() => begin()}>Add address</Button> : null}
    {(editing || !addresses.length) ? <form onSubmit={save} className="grid max-w-2xl gap-4 rounded-xl border p-5 sm:grid-cols-2">
      <div className="space-y-2"><Label htmlFor="address-label">Label</Label><Input id="address-label" value={label} maxLength={40} onChange={(event) => setLabel(event.target.value)} placeholder="Home, work…" required /></div>
      <div className="space-y-2"><Label>City</Label><Select value={citySlug} onValueChange={(value) => { if (value) setCitySlug(value); }}><SelectTrigger className="h-10 w-full"><SelectValue placeholder="Select a city" /></SelectTrigger><SelectContent>{cityOptions.map((city) => <SelectItem key={city.slug} value={city.slug}>{city.name}</SelectItem>)}</SelectContent></Select></div>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="address-text">Delivery address</Label><Textarea id="address-text" value={address} maxLength={500} onChange={(event) => setAddress(event.target.value)} required minLength={5} /></div>
      <div className="space-y-2 sm:col-span-2"><Label htmlFor="address-instructions">Delivery instructions (optional)</Label><Input id="address-instructions" value={instructions} maxLength={300} onChange={(event) => setInstructions(event.target.value)} /></div>
      <label className="flex items-center gap-2 text-sm sm:col-span-2"><Checkbox checked={isDefault} onCheckedChange={(checked) => setIsDefault(checked === true)} />Use as my default address</label>
      <div className="flex gap-2 sm:col-span-2"><Button disabled={busy || !cityOptions.length} type="submit" className="bg-primary text-white hover:bg-primary/90">{busy ? "Saving…" : "Save address"}</Button>{editing ? <Button type="button" variant="outline" onClick={() => begin()}>Cancel</Button> : null}</div>
    </form> : null}
  </div>;
}
