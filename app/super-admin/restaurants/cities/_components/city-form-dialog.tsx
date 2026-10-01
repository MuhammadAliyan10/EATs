"use client";

import { useState } from "react";
import { useMutation, useQueryClient } from "@tanstack/react-query";
import { toast } from "sonner";
import { createCity, updateCity } from "@/server/actions/super-admin/cities";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { AlertDialog, AlertDialogAction, AlertDialogCancel, AlertDialogContent, AlertDialogDescription, AlertDialogFooter, AlertDialogHeader, AlertDialogTitle } from "@/components/ui/alert-dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";

export type CityFormValue = { id: string; name: string; slug: string; country: string; region: string | null; priority: number; isActive: boolean; restaurantCount: number };

export function CityFormDialog({ open, onOpenChange, city, onSaved }: { open: boolean; onOpenChange: (open: boolean) => void; city?: CityFormValue | null; onSaved?: (slug: string) => void }) {
  const queryClient = useQueryClient();
  const [name, setName] = useState(city?.name ?? ""); const [slug, setSlug] = useState(city?.slug ?? ""); const [slugEdited, setSlugEdited] = useState(false);
  const [country, setCountry] = useState(city?.country ?? "Pakistan"); const [region, setRegion] = useState(city?.region ?? ""); const [priority, setPriority] = useState(String(city?.priority ?? 0)); const [active, setActive] = useState(city?.isActive ? "active" : "inactive");
  const [confirmSlugChange, setConfirmSlugChange] = useState(false);
  const mutation = useMutation({
    mutationFn: async () => {
      const payload = { name, slug, country, region, priority: Number(priority), isActive: active === "active" };
      return city ? updateCity({ ...payload, id: city.id, oldSlug: city.slug }) : createCity(payload);
    },
    onSuccess: (result) => { toast.success(city ? "City settings saved" : "City added"); void queryClient.invalidateQueries({ queryKey: ["super-admin", "cities"] }); setConfirmSlugChange(false); onOpenChange(false); onSaved?.(result.slug); },
    onError: (error: unknown) => toast.error(error instanceof Error ? error.message : "Could not save city"),
  });
  function submit() {
    if (!name.trim() || name.trim().length < 2) { toast.error("Enter a city name."); return; }
    if (city && slug.trim() !== city.slug && city.restaurantCount > 0) { setConfirmSlugChange(true); return; }
    mutation.mutate();
  }
  return <>
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-h-[calc(100dvh-2rem)] overflow-y-auto sm:max-w-lg">
        <DialogHeader><DialogTitle>{city ? "Edit city" : "Add city"}</DialogTitle><DialogDescription>{city ? "Update marketplace details. A live URL slug change will update every assigned restaurant route." : "New cities start inactive so you can prepare them before customers see them."}</DialogDescription></DialogHeader>
        <div className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-2 sm:col-span-2"><Label htmlFor="city-name">City name</Label><Input id="city-name" value={name} maxLength={120} onChange={(event) => { const value = event.target.value; setName(value); if (!city && !slugEdited) setSlug(value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")); }} /></div>
          <div className="space-y-2"><Label htmlFor="city-slug">URL slug</Label><Input id="city-slug" value={slug} maxLength={120} onChange={(event) => { setSlugEdited(true); setSlug(event.target.value.toLowerCase().normalize("NFKD").replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "")); }} /><p className="text-xs text-muted-foreground">/{slug || "city-slug"}</p></div>
          <div className="space-y-2"><Label htmlFor="city-country">Country</Label><Input id="city-country" value={country} maxLength={80} onChange={(event) => setCountry(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="city-region">Province / region (optional)</Label><Input id="city-region" value={region} maxLength={120} onChange={(event) => setRegion(event.target.value)} /></div>
          <div className="space-y-2"><Label htmlFor="city-priority">Display order</Label><Input id="city-priority" type="number" step="1" value={priority} onChange={(event) => setPriority(event.target.value)} /></div>
          {!city ? <div className="space-y-2"><Label>Availability</Label><Select value={active} onValueChange={setActive}><SelectTrigger><SelectValue /></SelectTrigger><SelectContent><SelectItem value="inactive">Inactive · prepare first</SelectItem><SelectItem value="active">Active · show publicly</SelectItem></SelectContent></Select></div> : null}
        </div>
        <DialogFooter><Button variant="outline" onClick={() => onOpenChange(false)} disabled={mutation.isPending}>Cancel</Button><Button onClick={submit} disabled={mutation.isPending || !name.trim()}>{mutation.isPending ? "Saving…" : city ? "Save changes" : "Add city"}</Button></DialogFooter>
      </DialogContent>
    </Dialog>
    <AlertDialog open={confirmSlugChange} onOpenChange={setConfirmSlugChange}><AlertDialogContent><AlertDialogHeader><AlertDialogTitle>Change this city’s public URL?</AlertDialogTitle><AlertDialogDescription>This will change the city URL for {city?.restaurantCount ?? 0} restaurants. Existing public links may stop working. The database updates assigned restaurants together; review integrations and shared links before continuing.</AlertDialogDescription></AlertDialogHeader><AlertDialogFooter><AlertDialogCancel disabled={mutation.isPending}>Keep current URL</AlertDialogCancel><AlertDialogAction disabled={mutation.isPending} onClick={(event) => { event.preventDefault(); mutation.mutate(); }}>{mutation.isPending ? "Updating…" : "Change city URL"}</AlertDialogAction></AlertDialogFooter></AlertDialogContent></AlertDialog>
  </>;
}
