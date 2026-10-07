"use client";

import Image from "next/image";
import { useEffect, useMemo, useState } from "react";
import { format } from "date-fns";
import { toZonedTime, fromZonedTime } from "date-fns-tz";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useDebounce } from "use-debounce";
import imageCompression from "browser-image-compression";
import { Archive, ArchiveRestore, Copy, Eye, ImagePlus, LoaderCircle, Plus, Save, Search, X } from "lucide-react";
import { toast } from "sonner";
import { PageHeader } from "@/components/shared/page-header";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { PersistentTabs } from "@/components/shared/persistent-tabs";
import { Textarea } from "@/components/ui/textarea";
import { DateRangePicker } from "@/components/shared/date-range-picker";
import { TimePicker } from "@/components/shared/time-picker";
import { ImageRemovalConfirm } from "@/components/shared/image-removal-confirm";
import { uploadImageToStorage } from "@/lib/uploads/image-upload";
import { discardUnattachedMarketplaceImage, duplicateMarketplaceContent, getMarketplaceCMS, saveMarketplaceContent, searchMarketplaceEntities, setMarketplaceContentArchived } from "@/server/actions/super-admin/cms";

type Type = "hero" | "banner" | "collection" | "announcement";
type EntityType = "restaurants" | "items" | "deals";
type Entry = { type: "restaurant" | "item" | "deal"; id: string; name: string; restaurantName: string };
type EntityResult = { id: string; name: string; restaurantName: string; citySlug?: string | null };
type Draft = {
  id?: string; expectedUpdatedAt?: string; type: Type; collectionType: EntityType | ""; internalName: string; title: string; subtitle: string; message: string;
  imageUrl: string; mobileImageUrl: string; ctaLabel: string; ctaType: "none" | "restaurant" | "restaurants" | "menu" | "deals"; ctaRestaurantId: string;
  citySlug: string; targetRestaurantId: string; capability: "all" | "delivery" | "pickup" | "dine_in"; status: "draft" | "scheduled" | "published" | "archived";
  priority: number; sectionOrder: number; startsAt: string; endsAt: string; entries: Entry[];
};
const emptyDraft = (type: Type = "banner"): Draft => ({ type, collectionType: "", internalName: "", title: "", subtitle: "", message: "", imageUrl: "", mobileImageUrl: "", ctaLabel: "", ctaType: "none", ctaRestaurantId: "", citySlug: "", targetRestaurantId: "", capability: "all", status: "draft", priority: 0, sectionOrder: 0, startsAt: "", endsAt: "", entries: [] });
const typeLabel: Record<Type, string> = { hero: "Hero", banner: "Promotion", collection: "Collection", announcement: "Announcement" };
const entityTypeFor: Record<EntityType, Entry["type"]> = { restaurants: "restaurant", items: "item", deals: "deal" };
const tz = "Asia/Karachi";
function toInput(value: Date | string | null | undefined) { return value ? format(toZonedTime(new Date(value), tz), "yyyy-MM-dd'T'HH:mm") : ""; }
function toIso(value: string) {
  if (!value) return null;
  const date = fromZonedTime(new Date(value), tz);
  return Number.isNaN(date.getTime()) ? null : date.toISOString();
}
function dateLabel(value: Date | string | null) { return value ? format(toZonedTime(new Date(value), tz), "d MMM yyyy, h:mm a") : "No end date"; }
function Field({ label, children, hint }: { label: string; children: import("react").ReactNode; hint?: string }) { return <div className="space-y-1.5"><Label>{label}</Label>{children}{hint ? <p className="text-xs text-muted-foreground">{hint}</p> : null}</div>; }

export function CMSClient() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("overview");
  const [editing, setEditing] = useState<Draft | null>(null);
  const [formErrors, setFormErrors] = useState<string[]>([]);
  const [scheduleExpired, setScheduleExpired] = useState(false);
  const [previewMode, setPreviewMode] = useState<"desktop" | "mobile" | null>(null);
  const [search, setSearch] = useState("");
  const [filterType, setFilterType] = useState("all");
  const [filterCity, setFilterCity] = useState("all");
  const [filterStatus, setFilterStatus] = useState("all");
  const [page, setPage] = useState(1);
  const [entityQuery, setEntityQuery] = useState("");
  const [entityResults, setEntityResults] = useState<EntityResult[]>([]);
  const [entityLoading, setEntityLoading] = useState(false);
  const [ctaQuery, setCtaQuery] = useState("");
  const [ctaResults, setCtaResults] = useState<EntityResult[]>([]);
  const [targetRestaurantQuery, setTargetRestaurantQuery] = useState("");
  const [targetRestaurantResults, setTargetRestaurantResults] = useState<EntityResult[]>([]);
  const [debouncedSearch] = useDebounce(search.trim(), 250);
  const [debouncedEntityQuery] = useDebounce(entityQuery.trim(), 250);
  const [debouncedCtaQuery] = useDebounce(ctaQuery.trim(), 250);
  const [debouncedTargetRestaurantQuery] = useDebounce(targetRestaurantQuery.trim(), 250);
  const cms = useQuery({ queryKey: ["super-admin", "marketplace-content", debouncedSearch, filterType, filterCity, filterStatus, page], queryFn: () => getMarketplaceCMS({ search: debouncedSearch, type: filterType, city: filterCity, status: filterStatus, page, pageSize: 30 }), staleTime: 15_000, retry: 1 });
  const mutation = useMutation({ mutationFn: saveMarketplaceContent, onSuccess: async (result) => { toast.success(result.status === "published" ? "Marketplace content published." : result.status === "scheduled" ? "Marketplace content scheduled." : result.status === "archived" ? "Content archived." : "Draft saved."); setEditing(null); await queryClient.invalidateQueries({ queryKey: ["super-admin", "marketplace-content"] }); }, onError: (error) => toast.error(error instanceof Error ? error.message : "Could not save marketplace content.") });
  const duplicate = useMutation({ mutationFn: duplicateMarketplaceContent, onSuccess: async () => { toast.success("Draft copy created."); await queryClient.invalidateQueries({ queryKey: ["super-admin", "marketplace-content"] }); }, onError: (error) => toast.error(error.message) });
  const archive = useMutation({ mutationFn: setMarketplaceContentArchived, onSuccess: async (result) => { toast.success(result.status === "archived" ? "Content archived." : "Content restored as a draft."); await queryClient.invalidateQueries({ queryKey: ["super-admin", "marketplace-content"] }); }, onError: (error) => toast.error(error instanceof Error ? error.message : "Could not update archive status.") });
  const content = useMemo(() => cms.data?.items ?? [], [cms.data?.items]);
  const cities = cms.data?.cities ?? [];
  const counts = cms.data?.counts;
  const orderedContent = useMemo(() => [...content].sort((a, b) => a.sectionOrder - b.sectionOrder), [content]);

  const entityCollectionType = editing?.type === "collection" ? editing.collectionType : "";
  const entityCitySlug = editing?.citySlug ?? "";
  const selectedEntryIds = editing?.type === "collection" ? editing.entries.map((entry) => entry.id).join(",") : "";
  const ctaCitySlug = editing?.citySlug ?? "";

  useEffect(() => {
    if (!entityCollectionType) return;
    const ids = selectedEntryIds ? selectedEntryIds.split(",") : [];
    if (debouncedEntityQuery.length < 2 && ids.length === 0) return;
    let cancelled = false;
    void searchMarketplaceEntities({ type: entityCollectionType, ...(debouncedEntityQuery.length >= 2 ? { query: debouncedEntityQuery } : { ids }), citySlug: entityCitySlug || undefined })
      .then((rows) => { if (!cancelled) setEntityResults(rows); })
      .catch((error: unknown) => { if (!cancelled) toast.error(error instanceof Error ? error.message : "Could not load eligible content."); })
      .finally(() => { if (!cancelled) setEntityLoading(false); });
    return () => { cancelled = true; };
  }, [entityCollectionType, entityCitySlug, selectedEntryIds, debouncedEntityQuery]);

  useEffect(() => {
    if (editing?.ctaType !== "restaurant" || debouncedCtaQuery.length < 2) return;
    let cancelled = false;
    void searchMarketplaceEntities({ type: "restaurants", query: debouncedCtaQuery, citySlug: ctaCitySlug || undefined }).then((rows) => { if (!cancelled) setCtaResults(rows); }).catch((error: unknown) => { if (!cancelled) toast.error(error instanceof Error ? error.message : "Restaurant search failed."); });
    return () => { cancelled = true; };
  }, [editing?.ctaType, ctaCitySlug, debouncedCtaQuery]);

  useEffect(() => {
    if (editing?.type !== "announcement" || debouncedTargetRestaurantQuery.length < 2) return;
    let cancelled = false;
    void searchMarketplaceEntities({ type: "restaurants", query: debouncedTargetRestaurantQuery, citySlug: editing.citySlug || undefined })
      .then((rows) => { if (!cancelled) setTargetRestaurantResults(rows); })
      .catch((error: unknown) => { if (!cancelled) toast.error(error instanceof Error ? error.message : "Restaurant search failed."); });
    return () => { cancelled = true; };
  }, [editing?.type, editing?.citySlug, debouncedTargetRestaurantQuery]);

  function openNew(type: Type) { setEntityQuery(""); setEntityResults([]); setCtaQuery(""); setCtaResults([]); setTargetRestaurantQuery(""); setTargetRestaurantResults([]); setScheduleExpired(false); setFormErrors([]); setEditing(emptyDraft(type)); }
  async function openExisting(item: (typeof content)[number]) {
    const collectionType = item.collectionType === "restaurants" || item.collectionType === "items" || item.collectionType === "deals" ? item.collectionType : "";
    const entries = item.entries.map((entry) => ({ type: entry.entityType as Entry["type"], id: entry.restaurantId ?? entry.menuItemId ?? entry.dealId ?? "", name: "", restaurantName: "" })).filter((entry) => entry.id);
    const [hydrated, ctaHydrated] = await Promise.all([
      collectionType && entries.length ? searchMarketplaceEntities({ type: collectionType, ids: entries.map((entry) => entry.id), citySlug: item.citySlug ?? undefined }) : Promise.resolve([]),
      item.ctaType === "restaurant" && item.ctaRestaurantId ? searchMarketplaceEntities({ type: "restaurants", ids: [item.ctaRestaurantId], citySlug: item.citySlug ?? undefined }) : Promise.resolve([]),
    ]);
    const targetHydrated = item.targetRestaurantId ? await searchMarketplaceEntities({ type: "restaurants", ids: [item.targetRestaurantId] }) : [];
    setEntityResults(hydrated);
    setEntityQuery("");
    setCtaQuery(ctaHydrated[0]?.name ?? "");
    setCtaResults(ctaHydrated);
    setTargetRestaurantQuery(targetHydrated[0]?.name ?? "");
    setTargetRestaurantResults(targetHydrated);
    setScheduleExpired(item.displayStatus === "expired");
    setFormErrors([]);
    setEditing({ id: item.id, expectedUpdatedAt: new Date(item.updatedAt).toISOString(), type: item.type as Type, collectionType, internalName: item.internalName, title: item.title, subtitle: item.subtitle ?? "", message: item.message ?? "", imageUrl: item.type === "hero" ? item.imageUrl ?? "" : "", mobileImageUrl: item.type === "hero" ? item.mobileImageUrl ?? "" : "", ctaLabel: item.ctaLabel ?? "", ctaType: (item.ctaType as Draft["ctaType"]) ?? "none", ctaRestaurantId: item.ctaRestaurantId ?? "", citySlug: targetHydrated[0]?.citySlug ?? item.citySlug ?? "", targetRestaurantId: item.targetRestaurantId ?? "", capability: item.capability as Draft["capability"], status: item.status as Draft["status"], priority: item.priority, sectionOrder: item.sectionOrder, startsAt: toInput(item.startsAt), endsAt: toInput(item.endsAt), entries: entries.map((entry) => { const row = hydrated.find((result) => result.id === entry.id); return { ...entry, name: row?.name ?? "Unavailable linked item", restaurantName: row?.restaurantName ?? "Unavailable" }; }) });
  }
  function patch<K extends keyof Draft>(key: K, value: Draft[K]) { setFormErrors([]); setEditing((current) => current ? { ...current, [key]: value } : null); }
  async function uploadImage(event: React.ChangeEvent<HTMLInputElement>, key: "imageUrl" | "mobileImageUrl") {
    const file = event.target.files?.[0];
    if (!file || !editing) return;
    try {
      if (!["image/jpeg", "image/png", "image/webp", "image/avif"].includes(file.type)) {
        throw new Error("Choose a JPEG, PNG, WebP, or AVIF image.");
      }
      const compressed = await imageCompression(file, { maxSizeMB: 3.5, maxWidthOrHeight: 2560, useWebWorker: true });
      if (compressed.size > 4 * 1024 * 1024) throw new Error("Campaign images must be 4 MB or smaller after compression.");
      const publicUrl = await uploadImageToStorage(compressed, "marketplace");
      patch(key, publicUrl);
      toast.success("Image uploaded. Save the campaign to use it.");
    } catch (error) { toast.error(error instanceof Error ? error.message : "Image upload failed."); }
    event.target.value = "";
  }
  function save(status: Draft["status"]) {
    if (!editing) return;
    const errors: string[] = [];
    if (editing.internalName.trim().length < 2) errors.push("Internal campaign name must be at least 2 characters.");
    if (editing.internalName.trim().length > 120) errors.push("Internal campaign name cannot exceed 120 characters.");
    if (editing.title.trim().length < 2) errors.push("Customer-facing title must be at least 2 characters.");
    if (editing.title.trim().length > 100) errors.push("Customer-facing title cannot exceed 100 characters.");
    if (editing.subtitle.trim().length > 180) errors.push("Supporting text cannot exceed 180 characters.");
    if (editing.message.trim().length > 500) errors.push("Message cannot exceed 500 characters.");
    if (editing.ctaLabel.trim().length > 40) errors.push("Button label cannot exceed 40 characters.");
    if (editing.ctaType !== "none" && !editing.ctaLabel.trim()) errors.push("Add a label for the selected customer action.");
    if (editing.citySlug && !cities.some((city) => city.slug === editing.citySlug && city.isActive)) errors.push("Choose an active marketplace city.");
    if (editing.type === "collection" && !editing.collectionType) errors.push("Choose a collection type.");
    if (editing.entries.length > 12) errors.push("A collection can include up to 12 entries.");
    if (editing.type === "collection" && status !== "draft" && status !== "archived" && editing.entries.length === 0) errors.push("Add at least one eligible item to the collection before publishing.");
    if (editing.type !== "collection" && editing.capability !== "all") errors.push("Capability targeting is only available for curated collections.");
    if (editing.type === "hero" && status !== "draft" && status !== "archived" && !editing.imageUrl) errors.push("A hero needs an image before it can be published.");
    if (editing.type === "hero" && status !== "draft" && status !== "archived" && editing.ctaType === "none") errors.push("A hero needs a customer action before it can be published.");
    if (editing.type === "banner" && status !== "draft" && status !== "archived" && editing.ctaType === "none") errors.push("A promotional banner needs a customer action before it can be published.");
    if (editing.ctaType === "restaurant" && (status === "published" || status === "scheduled") && !editing.ctaRestaurantId) errors.push("Choose an active restaurant destination.");
    if (editing.priority < -100 || editing.priority > 100 || !Number.isInteger(editing.priority)) errors.push("Priority must be a whole number from -100 to 100.");
    if (editing.sectionOrder < 0 || editing.sectionOrder > 1000 || !Number.isInteger(editing.sectionOrder)) errors.push("Homepage order must be a whole number from 0 to 1000.");
    const startsAt = toIso(editing.startsAt);
    const endsAt = toIso(editing.endsAt);
    if (editing.startsAt && !startsAt) errors.push("Choose a valid campaign start date and time.");
    if (editing.endsAt && !endsAt) errors.push("Choose a valid campaign end date and time.");
    if (startsAt && endsAt && Date.parse(endsAt) <= Date.parse(startsAt)) errors.push("End must be after start.");
    if ((status === "published" || status === "scheduled") && endsAt && Date.parse(endsAt) <= Date.now()) errors.push("This campaign has expired. Choose an end date in the future or save it as a draft.");
    if (errors.length) {
      setFormErrors(errors);
      toast.error(errors[0]!);
      return;
    }
    setFormErrors([]);
    mutation.mutate({ ...editing, status, citySlug: editing.citySlug || null, targetRestaurantId: editing.type === "announcement" ? editing.targetRestaurantId || null : null, ctaRestaurantId: editing.ctaType === "restaurant" ? editing.ctaRestaurantId || undefined : undefined, collectionType: editing.type === "collection" ? editing.collectionType || undefined : undefined, startsAt, endsAt, entries: editing.entries.map(({ type, id }) => ({ type, id })) });
  }
  function setScheduleRange(from: string, to: string) {
    if (!editing) return;
    const startTime = editing.startsAt.slice(11, 16) || "00:00";
    const endTime = editing.endsAt.slice(11, 16) || "23:59";
    const endsAt = to ? `${to}T${endTime}` : "";
    setScheduleExpired(Boolean(endsAt && editing.status !== "archived" && Date.parse(toIso(endsAt) ?? "") <= Date.now()));
    setEditing((current) => current ? { ...current, startsAt: from ? `${from}T${startTime}` : "", endsAt } : null);
  }
  function setScheduleTime(field: "startsAt" | "endsAt", time: string) {
    if (!editing) return;
    const value = editing[field];
    if (!value) return;
    if (!time) return;
    if (field === "endsAt") setScheduleExpired(editing.status !== "archived" && Date.parse(toIso(`${value.slice(0, 10)}T${time}`) ?? "") <= Date.now());
    patch(field, `${value.slice(0, 10)}T${time}`);
  }
  function addEntry(row: EntityResult) {
    if (!editing || !editing.collectionType) return;
    const type = entityTypeFor[editing.collectionType];
    if (editing.entries.some((entry) => entry.id === row.id)) return;
    if (editing.entries.length >= 12) { toast.error("A collection can include up to 12 entries."); return; }
    patch("entries", [...editing.entries, { type, id: row.id, name: row.name, restaurantName: row.restaurantName }]);
  }
  const visibleItems = activeTab === "homepage" ? orderedContent.filter((item) => item.type === "hero" || item.type === "banner") : activeTab === "collections" ? orderedContent.filter((item) => item.type === "collection") : activeTab === "promotions" ? orderedContent.filter((item) => item.type === "banner" || item.collectionType === "deals") : activeTab === "announcements" ? orderedContent.filter((item) => item.type === "announcement") : orderedContent;

  if (cms.isPending) return <div className="space-y-5"><PageHeader heading="Marketplace Content" description="Manage customer-facing content by city." /><Skeleton className="h-10 w-full" /><Skeleton className="h-56 w-full" /></div>;
  if (cms.isError) return <div className="space-y-5"><PageHeader heading="Marketplace Content" description="Manage customer-facing content by city." /><Card><CardContent className="flex items-center justify-between gap-4 p-6"><p role="alert" className="text-sm text-destructive">Marketplace content could not be loaded.</p><Button variant="outline" onClick={() => void cms.refetch()}>Try again</Button></CardContent></Card></div>;

  return <div className="space-y-6">
    <PageHeader heading="Marketplace Content" description="Curate city homepage placements while live availability stays in control." />
    <PersistentTabs defaultValue="overview" allowedValues={["overview", "homepage", "collections", "promotions", "announcements"]} onValueChange={setActiveTab}>
      <TabsList className="w-full justify-start gap-4 overflow-x-auto sm:w-auto">
        <TabsTrigger value="overview">Overview</TabsTrigger><TabsTrigger value="homepage">Homepage</TabsTrigger><TabsTrigger value="collections">Collections</TabsTrigger><TabsTrigger value="promotions">Promotions</TabsTrigger><TabsTrigger value="announcements">Announcements</TabsTrigger>
      </TabsList>
      <TabsContent value="overview" className="space-y-5 pt-4">
        <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-5">
          {[["Published", counts?.published ?? 0], ["Drafts", counts?.draft ?? 0], ["Scheduled", counts?.scheduled ?? 0], ["Expired", counts?.expired ?? 0], ["Needs attention", counts?.issues ?? 0]].map(([label, value]) => <Card key={label}><CardContent className="p-4"><p className="text-sm text-muted-foreground">{label}</p><p className="mt-1 text-2xl font-semibold">{value}</p></CardContent></Card>)}
        </div>
        <div className="grid gap-4 lg:grid-cols-2">
          <Card><CardHeader><CardTitle>Currently live</CardTitle><CardDescription>Live content is still filtered through city, schedule, and linked entity eligibility.</CardDescription></CardHeader><CardContent className="space-y-2">{counts?.live.length ? counts.live.slice(0, 8).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 border-b pb-2 text-sm"><span className="min-w-0 truncate font-medium">{item.title}</span><span className="shrink-0 text-muted-foreground">{item.citySlug ?? "All cities"}</span></div>) : <p className="text-sm text-muted-foreground">No live campaigns right now.</p>}</CardContent></Card>
          <Card><CardHeader><CardTitle>Upcoming</CardTitle><CardDescription>Scheduled placements activate by their timestamps; no job runner is required.</CardDescription></CardHeader><CardContent className="space-y-2">{counts?.upcoming.length ? counts.upcoming.slice(0, 8).map((item) => <div key={item.id} className="flex items-center justify-between gap-3 border-b pb-2 text-sm"><span className="min-w-0 truncate font-medium">{item.title}</span><span className="shrink-0 text-muted-foreground">{dateLabel(item.startsAt)}</span></div>) : <p className="text-sm text-muted-foreground">Nothing scheduled next.</p>}</CardContent></Card>
        </div>
      </TabsContent>
      {["homepage", "collections", "promotions", "announcements"].map((tab) => <TabsContent key={tab} value={tab} className="space-y-4 pt-4">
        <div className="flex flex-col gap-3 xl:flex-row xl:items-center xl:justify-between">
          <div className="relative w-full xl:max-w-sm"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" placeholder="Search campaign name or title" value={search} onChange={(event) => { setSearch(event.target.value); setPage(1); }} aria-label="Search marketplace content" /></div>
          <div className="grid grid-cols-2 gap-2 sm:flex">
            <Select value={filterType} onValueChange={(value) => { setPage(1); setFilterType(value); }}><SelectTrigger className="h-10 w-full sm:w-36"><SelectValue placeholder="Type" /></SelectTrigger><SelectContent><SelectItem value="all">All types</SelectItem><SelectItem value="hero">Hero</SelectItem><SelectItem value="banner">Promotion</SelectItem><SelectItem value="collection">Collection</SelectItem><SelectItem value="announcement">Announcement</SelectItem></SelectContent></Select>
            <Select value={filterCity} onValueChange={(value) => { setPage(1); setFilterCity(value); }}><SelectTrigger className="h-10 w-full sm:w-40"><SelectValue placeholder="City" /></SelectTrigger><SelectContent><SelectItem value="all">All cities</SelectItem><SelectItem value="global">Global</SelectItem>{cities.map((city) => <SelectItem key={city.slug} value={city.slug}>{city.name}{city.isActive ? "" : " · inactive"}</SelectItem>)}</SelectContent></Select>
            <Select value={filterStatus} onValueChange={(value) => { setPage(1); setFilterStatus(value); }}><SelectTrigger className="h-10 w-full sm:w-36"><SelectValue placeholder="Status" /></SelectTrigger><SelectContent><SelectItem value="all">All states</SelectItem><SelectItem value="draft">Draft</SelectItem><SelectItem value="scheduled">Scheduled</SelectItem><SelectItem value="published">Published</SelectItem><SelectItem value="expired">Expired</SelectItem><SelectItem value="archived">Archived</SelectItem></SelectContent></Select>
            <Select value="new" onValueChange={(value) => value !== "new" && openNew(value as Type)}><SelectTrigger className="h-10 w-full bg-primary text-primary-foreground hover:bg-primary/90 sm:w-44"><Plus className="size-4" /><SelectValue placeholder="Create content" /></SelectTrigger><SelectContent><SelectItem value="new" className="hidden">Create content</SelectItem><SelectItem value="hero">Hero</SelectItem><SelectItem value="banner">Promotion banner</SelectItem><SelectItem value="collection">Curated collection</SelectItem><SelectItem value="announcement">Announcement</SelectItem></SelectContent></Select>
          </div>
        </div>
        <div className="grid gap-3">{visibleItems.length ? visibleItems.map((item) => <Card key={item.id} className="overflow-hidden"><div className="flex flex-col sm:flex-row"><div className="relative aspect-[16/7] w-full shrink-0 bg-muted sm:aspect-auto sm:min-h-28 sm:w-44">{item.imageUrl ? <Image src={item.imageUrl} alt="" fill sizes="176px" className="object-cover" /> : <div className="flex size-full min-h-24 items-center justify-center text-muted-foreground">{item.type === "hero" ? <ImagePlus className="size-5" /> : <span className="text-xs">Text placement</span>}</div>}</div><CardContent className="flex min-w-0 flex-1 flex-col justify-between gap-4 p-4 sm:flex-row sm:items-center"><div className="min-w-0 space-y-1"><div className="flex flex-wrap items-center gap-2"><Badge variant="outline">{typeLabel[item.type as Type] ?? item.type}</Badge><Badge variant={item.displayStatus === "published" ? "default" : item.displayStatus === "expired" ? "destructive" : "secondary"}>{item.displayStatus === "expired" ? "Expired" : item.displayStatus}</Badge>{item.targetRestaurantId ? <Badge variant="outline">Restaurant page</Badge> : null}{item.issues.length ? <Badge variant="destructive">Issue</Badge> : null}</div><p className="truncate font-semibold">{item.title}<span className="ml-2 text-sm font-normal text-muted-foreground">· {item.internalName}</span></p><p className="text-xs text-muted-foreground">{item.citySlug ?? "All cities"} · Order {item.sectionOrder} · {item.displayStatus === "expired" && item.endsAt ? `Expired ${dateLabel(item.endsAt)}` : item.displayStatus === "scheduled" ? dateLabel(item.startsAt) : item.endsAt ? `Ends ${dateLabel(item.endsAt)}` : "No end date"}{item.issues.length ? ` · ${item.issues.join("; ")}` : ""}</p></div><div className="flex flex-wrap gap-2"><Button variant="outline" size="sm" onClick={() => { void openExisting(item); }}><Eye className="mr-1 size-4" />Edit / Preview</Button><Button variant="outline" size="icon-sm" aria-label="Duplicate as draft" title="Duplicate as draft" disabled={duplicate.isPending} onClick={() => duplicate.mutate(item.id)}><Copy className="size-4" /></Button><Button variant="outline" size="icon-sm" aria-label={item.status === "archived" ? "Restore content as draft" : "Archive content"} title={item.status === "archived" ? "Restore as draft" : "Archive"} disabled={archive.isPending} onClick={() => archive.mutate({ id: item.id, expectedUpdatedAt: new Date(item.updatedAt).toISOString(), archived: item.status !== "archived" })}>{item.status === "archived" ? <ArchiveRestore className="size-4" /> : <Archive className="size-4" />}</Button></div></CardContent></div></Card>) : <Card><CardContent className="p-10 text-center"><p className="font-medium">No marketplace content found.</p><p className="mt-1 text-sm text-muted-foreground">Create a homepage placement, curated collection, promotion, or announcement.</p></CardContent></Card>}</div>
        {cms.data && cms.data.pageCount > 1 ? <div className="flex items-center justify-between gap-3"><p className="text-sm text-muted-foreground">Showing {(cms.data.page - 1) * cms.data.pageSize + 1}–{Math.min(cms.data.page * cms.data.pageSize, cms.data.total)} of {cms.data.total}</p><div className="flex gap-2"><Button variant="outline" disabled={page <= 1} onClick={() => setPage((current) => current - 1)}>Previous</Button><Button variant="outline" disabled={page >= cms.data.pageCount} onClick={() => setPage((current) => current + 1)}>Next</Button></div></div> : null}
      </TabsContent>)}
    </PersistentTabs>

    {editing ? <div className="fixed inset-0 z-50 flex items-center justify-center overflow-hidden bg-black/40 p-2 backdrop-blur-[1px] sm:p-6" role="presentation" onMouseDown={(event) => { if (event.target === event.currentTarget && !mutation.isPending) setEditing(null); }}>
      <section role="dialog" aria-modal="true" aria-labelledby="content-editor-title" className="flex max-h-[calc(100dvh-1rem)] w-full max-w-5xl flex-col overflow-hidden rounded-xl border bg-background shadow-xl sm:max-h-[calc(100dvh-3rem)]">
        <header className="z-10 flex shrink-0 items-center justify-between gap-3 border-b bg-background px-4 py-3 sm:px-6"><div><h2 id="content-editor-title" className="font-semibold">{editing.id ? "Edit" : "Create"} {typeLabel[editing.type]}</h2><p className="text-xs text-muted-foreground">Marketplace time zone: Asia/Karachi (UTC+05:00)</p></div><Button size="icon" variant="ghost" onClick={() => setEditing(null)} aria-label="Close editor"><X className="size-4" /></Button></header>
        <div className="grid min-h-0 flex-1 grid-rows-[minmax(0,1fr)_auto] gap-0 overflow-hidden lg:grid-cols-[minmax(0,1fr)_320px] lg:grid-rows-1">
          <div className="min-h-0 space-y-5 overflow-y-auto p-4 sm:p-6">
            {formErrors.length ? <div role="alert" className="rounded-md border border-destructive/40 bg-destructive/5 p-3 text-sm text-destructive"><p className="font-semibold">Review these fields before saving:</p><ul className="mt-1 list-inside list-disc space-y-0.5">{formErrors.map((error) => <li key={error}>{error}</li>)}</ul></div> : null}
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Internal campaign name"><Input required minLength={2} maxLength={120} value={editing.internalName} onChange={(event) => patch("internalName", event.target.value)} placeholder="e.g. October Sillanwali launch" /></Field><Field label="Customer-facing title"><Input required minLength={2} maxLength={100} value={editing.title} onChange={(event) => patch("title", event.target.value)} placeholder="What customers will see" /></Field></div>
            <Field label="Target city"><Select value={editing.citySlug || "global"} onValueChange={(value) => { patch("citySlug", value === "global" ? "" : value); if (editing.targetRestaurantId) { patch("targetRestaurantId", ""); setTargetRestaurantQuery(""); setTargetRestaurantResults([]); } }}><SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="global">All active cities</SelectItem>{cities.map((city) => <SelectItem key={city.slug} disabled={!city.isActive} value={city.slug}>{city.name}{city.isActive ? "" : " · inactive"}</SelectItem>)}</SelectContent></Select></Field>
            {editing.type === "announcement" ? <Field label="Show only on restaurant page" hint="Select a restaurant to show this announcement below its storefront navbar. Leave blank for the city marketplace announcement."><Input value={targetRestaurantQuery} onChange={(event) => { setTargetRestaurantQuery(event.target.value); setTargetRestaurantResults([]); patch("targetRestaurantId", ""); }} placeholder="Search active restaurants" aria-label="Search active restaurants to target" />{targetRestaurantResults.length ? <div className="max-h-32 overflow-y-auto rounded-md border">{targetRestaurantResults.map((restaurant) => <button key={restaurant.id} type="button" onClick={() => { patch("targetRestaurantId", restaurant.id); if (restaurant.citySlug) patch("citySlug", restaurant.citySlug); setTargetRestaurantQuery(restaurant.name); setTargetRestaurantResults([restaurant]); }} className={`block min-h-10 w-full px-3 text-left text-sm hover:bg-muted ${editing.targetRestaurantId === restaurant.id ? "font-semibold text-primary" : ""}`}>{restaurant.name}<span className="ml-2 text-xs text-muted-foreground">· {restaurant.citySlug}</span></button>)}</div> : null}{editing.targetRestaurantId ? <p className="text-xs font-medium text-primary">This announcement is restricted to the selected restaurant page.</p> : null}</Field> : null}
            {editing.type === "collection" ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Collection content"><Select value={editing.collectionType || "unselected"} onValueChange={(value) => { if (value === "unselected") return; patch("collectionType", value as EntityType); patch("entries", []); setEntityResults([]); }}><SelectTrigger className="h-10 w-full"><SelectValue placeholder="Choose restaurants, food, or deals" /></SelectTrigger><SelectContent><SelectItem value="unselected">Choose content type</SelectItem><SelectItem value="restaurants">Restaurants</SelectItem><SelectItem value="items">Food items</SelectItem><SelectItem value="deals">Existing deals</SelectItem></SelectContent></Select></Field><Field label="Capability context"><Select value={editing.capability} onValueChange={(value) => patch("capability", value as Draft["capability"])}><SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All ordering contexts</SelectItem><SelectItem value="delivery">Delivery</SelectItem><SelectItem value="pickup">Pickup</SelectItem><SelectItem value="dine_in">Dine-in</SelectItem></SelectContent></Select></Field></div> : null}
            {(editing.type === "hero" || editing.type === "banner" || editing.type === "collection") ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Supporting text"><Input maxLength={180} value={editing.subtitle} onChange={(event) => patch("subtitle", event.target.value)} /></Field><Field label="Campaign message"><Input maxLength={500} value={editing.message} onChange={(event) => patch("message", event.target.value)} /></Field></div> : <Field label="Announcement message"><Textarea maxLength={500} value={editing.message} onChange={(event) => patch("message", event.target.value)} rows={3} /></Field>}
            {editing.type === "hero" ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Artwork (wide landscape)" hint="Hero artwork only · JPEG, PNG, WebP, or AVIF · up to 4 MB after compression"><Input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => void uploadImage(event, "imageUrl")} />{editing.imageUrl ? <div className="mt-2 flex gap-2"><Input className="min-w-0" readOnly value={editing.imageUrl} aria-label="Uploaded campaign image URL" /><ImageRemovalConfirm label="campaign artwork" description="The artwork will be removed from this campaign when you save. The R2 file is deleted if no other campaign uses it." onConfirm={() => { const url = editing.imageUrl; patch("imageUrl", ""); if (url) void discardUnattachedMarketplaceImage(url).then((result) => { if (!result.success) toast.error(result.error); }).catch((error) => toast.error(error instanceof Error ? error.message : "Could not remove the unused artwork.")); }} trigger={<Button type="button" variant="destructive" size="icon" aria-label="Remove campaign artwork"><X className="size-4" /></Button>} /></div> : null}</Field><Field label="Optional mobile artwork" hint="Falls back to the desktop artwork · up to 4 MB after compression"><Input type="file" accept="image/jpeg,image/png,image/webp,image/avif" onChange={(event) => void uploadImage(event, "mobileImageUrl")} />{editing.mobileImageUrl ? <div className="mt-2 flex gap-2"><Input className="min-w-0" readOnly value={editing.mobileImageUrl} aria-label="Uploaded mobile campaign image URL" /><ImageRemovalConfirm label="mobile campaign artwork" description="The mobile artwork will be removed from this campaign when you save. The R2 file is deleted if no other campaign uses it." onConfirm={() => { const url = editing.mobileImageUrl; patch("mobileImageUrl", ""); if (url) void discardUnattachedMarketplaceImage(url).then((result) => { if (!result.success) toast.error(result.error); }).catch((error) => toast.error(error instanceof Error ? error.message : "Could not remove the unused artwork.")); }} trigger={<Button type="button" variant="destructive" size="icon" aria-label="Remove mobile campaign artwork"><X className="size-4" /></Button>} /></div> : null}</Field></div> : null}
            {editing.type === "collection" && editing.collectionType ? <div className="space-y-3 rounded-lg border p-3"><Label>Collection entries · up to 12</Label><div className="relative"><Search className="absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input className="pl-9" value={entityQuery} onChange={(event) => { setEntityQuery(event.target.value); setEntityResults([]); setEntityLoading(true); }} placeholder={`Search ${editing.collectionType} in ${editing.citySlug || "all cities"}`} /></div>{entityLoading ? <p className="flex items-center gap-2 text-xs text-muted-foreground"><LoaderCircle className="size-3.5 animate-spin" />Searching eligible content…</p> : null}<div className="max-h-40 space-y-1 overflow-y-auto">{entityResults.map((row) => <button key={row.id} type="button" onClick={() => addEntry(row)} disabled={editing.entries.some((entry) => entry.id === row.id) || editing.entries.length >= 12} className="flex min-h-10 w-full items-center justify-between gap-2 rounded-md px-2 text-left text-sm hover:bg-muted disabled:opacity-50"><span className="min-w-0 truncate">{row.name}<span className="ml-1 text-xs text-muted-foreground">· {row.restaurantName}</span></span><Plus className="size-4 shrink-0" /></button>)}</div><ol className="space-y-1 border-t pt-2">{editing.entries.map((entry, index) => <li key={entry.id} className="flex items-center justify-between gap-2 text-sm"><span className="min-w-0 truncate">{index + 1}. {entry.name || entry.id}<span className="ml-1 text-xs text-muted-foreground">{entry.restaurantName ? `· ${entry.restaurantName}` : ""}</span></span><Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove ${entry.name}`} onClick={() => patch("entries", editing.entries.filter((candidate) => candidate.id !== entry.id))}><X className="size-4" /></Button></li>)}</ol></div> : null}
            {(editing.type === "hero" || editing.type === "banner" || editing.type === "announcement") ? <div className="grid gap-4 sm:grid-cols-2"><Field label="Button label"><Input maxLength={40} value={editing.ctaLabel} onChange={(event) => patch("ctaLabel", event.target.value)} placeholder="Browse deals" /></Field><Field label="Button destination"><Select value={editing.ctaType} onValueChange={(value) => patch("ctaType", value as Draft["ctaType"])}><SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="none">No button</SelectItem><SelectItem value="restaurants">City restaurants</SelectItem><SelectItem value="menu">City menu</SelectItem><SelectItem value="deals">City deals</SelectItem><SelectItem value="restaurant">One restaurant</SelectItem></SelectContent></Select></Field></div> : null}
            {editing.ctaType === "restaurant" ? <Field label="Destination restaurant"><Input value={ctaQuery} onChange={(event) => { setCtaQuery(event.target.value); setCtaResults([]); patch("ctaRestaurantId", ""); }} placeholder="Search active restaurants" /><div className="max-h-28 overflow-y-auto">{ctaResults.map((restaurant) => <button key={restaurant.id} type="button" onClick={() => { patch("ctaRestaurantId", restaurant.id); setCtaQuery(restaurant.name); }} className={`block min-h-9 w-full truncate rounded px-2 text-left text-sm hover:bg-muted ${editing.ctaRestaurantId === restaurant.id ? "font-semibold text-primary" : ""}`}>{restaurant.name}</button>)}</div><p className="text-xs text-muted-foreground">{editing.ctaRestaurantId ? `Selected: ${ctaResults.find((row) => row.id === editing.ctaRestaurantId)?.name ?? "restaurant saved"}.` : "Search and select an active restaurant."} Destination is revalidated before publishing.</p></Field> : null}
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Status"><Select value={editing.status} onValueChange={(value) => patch("status", value as Draft["status"])}><SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="draft">Draft</SelectItem><SelectItem value="scheduled">Scheduled</SelectItem><SelectItem value="published">Published</SelectItem><SelectItem value="archived">Archived</SelectItem></SelectContent></Select></Field><Field label="Capability"><Select value={editing.capability} onValueChange={(value) => patch("capability", value as Draft["capability"])}><SelectTrigger className="h-10 w-full"><SelectValue /></SelectTrigger><SelectContent><SelectItem value="all">All</SelectItem><SelectItem value="delivery">Delivery</SelectItem><SelectItem value="pickup">Pickup</SelectItem><SelectItem value="dine_in">Dine-in</SelectItem></SelectContent></Select></Field></div>
            <Field label="Campaign date range" hint="Choose both dates. Leave the range empty to start immediately with no expiry. Times use Asia/Karachi."><div className="flex flex-col gap-2 sm:flex-row sm:items-center"><DateRangePicker from={editing.startsAt.slice(0, 10)} to={editing.endsAt.slice(0, 10)} onChange={setScheduleRange} allowFuture label="Choose campaign dates" className="sm:w-full" /><Button type="button" variant="outline" disabled={!editing.startsAt && !editing.endsAt} onClick={() => { patch("startsAt", ""); patch("endsAt", ""); setScheduleExpired(false); }}>Clear dates</Button></div>{scheduleExpired ? <p role="alert" className="text-sm font-medium text-destructive">Expired — this date range has ended. Move the end date into the future before publishing.</p> : null}</Field>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Start time · Asia/Karachi"><TimePicker label="Campaign start time" value={editing.startsAt.slice(11, 16)} disabled={!editing.startsAt} onChange={(value) => setScheduleTime("startsAt", value)} /></Field><Field label="End time · Asia/Karachi"><TimePicker label="Campaign end time" value={editing.endsAt.slice(11, 16)} disabled={!editing.endsAt} onChange={(value) => setScheduleTime("endsAt", value)} /></Field></div>
            <div className="grid gap-4 sm:grid-cols-2"><Field label="Priority" hint="Higher priority sorts first within a city/global level."><Input type="number" min={-100} max={100} value={editing.priority} onChange={(event) => patch("priority", Number(event.target.value))} /></Field><Field label="Homepage order" hint="Lower number appears first among managed placements."><Input type="number" min={0} max={1000} value={editing.sectionOrder} onChange={(event) => patch("sectionOrder", Number(event.target.value))} /></Field></div>
          </div>
          <aside className="max-h-48 min-h-0 space-y-3 overflow-y-auto border-t bg-muted/20 p-4 lg:max-h-full lg:border-l lg:border-t-0 sm:p-5"><div className="flex items-center justify-between"><h3 className="text-sm font-semibold">Customer preview</h3><div className="flex gap-1"><Button size="sm" variant={previewMode === "mobile" ? "default" : "outline"} onClick={() => setPreviewMode(previewMode === "mobile" ? null : "mobile")}>Mobile</Button><Button size="sm" variant={previewMode === "desktop" ? "default" : "outline"} onClick={() => setPreviewMode(previewMode === "desktop" ? null : "desktop")}>Desktop</Button></div></div><div className={`mx-auto w-full overflow-hidden rounded-lg border bg-background shadow-sm transition-all ${previewMode === "mobile" ? "max-w-[230px]" : "max-w-full"}`}>{editing.type === "hero" ? <div className="relative aspect-[16/9] bg-muted">{editing.imageUrl ? <Image src={previewMode === "mobile" && editing.mobileImageUrl ? editing.mobileImageUrl : editing.imageUrl} alt="" fill sizes="320px" className="object-cover" /> : <div className="flex size-full items-center justify-center text-xs text-muted-foreground">Add hero artwork</div>}<div className="absolute inset-0 flex flex-col justify-end bg-gradient-to-t from-black/70 to-transparent p-3 text-white"><span className="line-clamp-2 text-sm font-bold">{editing.title || "Customer-facing title"}</span><span className="line-clamp-1 text-xs">{editing.subtitle}</span></div></div> : null}<div className={`space-y-2 p-3 ${editing.type === "announcement" ? "bg-primary/5" : ""}`}><p className="truncate text-sm font-semibold">{editing.title || "Customer-facing title"}</p>{editing.subtitle ? <p className="line-clamp-2 text-xs text-muted-foreground">{editing.subtitle}</p> : null}{editing.message ? <p className="line-clamp-3 text-xs text-muted-foreground">{editing.message}</p> : null}{editing.targetRestaurantId ? <Badge variant="outline">Restaurant page only</Badge> : null}{editing.entries.slice(0, 3).map((entry) => <p key={entry.id} className="truncate text-xs text-muted-foreground">{entry.name || entry.id}</p>)}{editing.ctaLabel ? <Badge className="bg-primary text-primary-foreground">{editing.ctaLabel}</Badge> : null}</div></div><p className="text-xs leading-relaxed text-muted-foreground">Only hero placements accept artwork. Announcements can be scoped to an individual restaurant page.</p></aside>
        </div>
        <footer className="z-20 flex shrink-0 flex-wrap justify-end gap-2 border-t bg-background px-4 py-3 shadow-[0_-6px_16px_-12px_rgba(0,0,0,0.25)] sm:px-6"><Button variant="outline" disabled={mutation.isPending} onClick={() => setEditing(null)}>Cancel</Button><Button variant="outline" disabled={mutation.isPending} onClick={() => save("draft")}><Save className="mr-1 size-4" />Save draft</Button><Button disabled={mutation.isPending} onClick={() => save(editing.status)}><Save className="mr-1 size-4" />{mutation.isPending ? "Saving…" : editing.status === "archived" ? "Archive" : editing.status === "scheduled" ? "Save schedule" : editing.status === "published" ? "Publish / Update" : "Save & publish"}</Button></footer>
      </section>
    </div> : null}
  </div>;
}
