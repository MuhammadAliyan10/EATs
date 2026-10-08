"use client";

import Image from "next/image";
import { useEffect, useMemo, useState, useSyncExternalStore } from "react";
import Link from "next/link";
import { ArrowRight, Check, Sparkles, Utensils } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Drawer, DrawerContent, DrawerDescription, DrawerHeader, DrawerTitle } from "@/components/ui/drawer";
import { StorefrontProductCard } from "@/components/storefront/StorefrontProductCard";
import { ItemCustomizationDrawer, type CustomizationProduct } from "@/components/storefront/menu/ItemCustomizationDrawer";
import { CustomerFavoriteButton } from "@/components/features/customer-auth/customer-favorite-button";
import { getSessionMenuCoordinates } from "@/components/storefront/menu/SmartSearchPanel";
import { ANONYMOUS_PROFILE_KEY, parseAnonymousDiscoveryProfile, readAnonymousDiscoveryProfile, setAnonymousInterest, writeAnonymousDiscoveryProfile, type AnonymousDiscoveryProfile } from "@/lib/customer/anonymous-profile";
import { DISCOVERY_TAGS, MAX_CUSTOMER_EXPLICIT_INTERESTS } from "@/lib/discovery/taxonomy";
import { foodFeaturesFromStoredTags, foodFeaturesFromText } from "@/lib/discovery/food-features";
import { DECISION_BUDGETS, selectDecisionPicks } from "@/lib/discovery/decision-picks";
import { formatCurrency } from "@/lib/utils";
import { getCustomerExplicitInterests, saveCustomerInterests } from "@/server/actions/customer-discovery";
import { getPersonalizedCityHomeFeed } from "@/server/actions/city-home-feed";
import type { CityHomeProduct } from "@/lib/storefront/city-home-data";
import type { PublicHomeFeed } from "@/lib/storefront/personalized-home-feed";

const TASTE_SETUP_KEY = "eats.discovery.taste-setup-dismissed.v1";

function markTasteSetupDismissed() {
  try { localStorage.setItem(TASTE_SETUP_KEY, "1"); } catch { /* Browsing still works when storage is unavailable. */ }
  if (typeof window !== "undefined") window.dispatchEvent(new Event("eats:taste-setup-dismissed"));
}

function subscribeTasteSetup(notify: () => void) {
  window.addEventListener("storage", notify);
  window.addEventListener("eats:taste-setup-dismissed", notify);
  return () => {
    window.removeEventListener("storage", notify);
    window.removeEventListener("eats:taste-setup-dismissed", notify);
  };
}

function getTasteSetupSnapshot() {
  try { return localStorage.getItem(TASTE_SETUP_KEY) !== "1"; } catch { return true; }
}

function hasMeaningfulAnonymousSignals(profile: AnonymousDiscoveryProfile | null): profile is AnonymousDiscoveryProfile {
  return Boolean(profile && (
    profile.explicitInterests.length || profile.recentSearches.length || profile.recentItemIds.length
    || profile.recentRestaurantIds.length || profile.favoriteItemIds.length || profile.favoriteRestaurantIds.length
    || profile.recentCartItemIds?.length || profile.recentImpressionItems?.length
  ));
}

function DiscoverySection({ title, subtitle, seeAllHref, children }: {
  title: string;
  subtitle?: string;
  seeAllHref?: string;
  children: React.ReactNode;
}) {
  return <section className="space-y-3 scroll-mt-20" aria-label={title}>
    <header className="flex min-h-9 items-end justify-between gap-3">
      <div className="min-w-0">
        <h2 className="text-lg font-bold leading-tight tracking-tight text-foreground sm:text-xl">{title}</h2>
        {subtitle ? <p className="mt-0.5 text-sm text-muted-foreground">{subtitle}</p> : null}
      </div>
      {seeAllHref ? <Link href={seeAllHref} className="inline-flex min-h-9 shrink-0 items-center gap-1 text-sm font-semibold text-primary hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring">See all <ArrowRight className="size-4" aria-hidden="true" /></Link> : null}
    </header>
    {children}
  </section>;
}

function ChoiceButton({ selected, children, onClick }: { selected: boolean; children: React.ReactNode; onClick: () => void }) {
  return <button type="button" aria-pressed={selected} onClick={onClick} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full border px-4 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring ${selected ? "border-primary bg-primary/10 text-primary" : "border-border bg-background text-foreground hover:border-primary/50"}`}>
    {selected ? <Check className="size-4" aria-hidden="true" /> : null}{children}
  </button>;
}

function TasteDialog({ open, onOpenChange, selected, setSelected, loading, saving, onSave, title, maxSelections = 3 }: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  selected: string[];
  setSelected: (tags: string[]) => void;
  loading: boolean;
  saving: boolean;
  onSave: () => void;
  title: string;
  maxSelections?: number;
}) {
  const toggle = (slug: string) => {
    if (selected.includes(slug)) setSelected(selected.filter((value) => value !== slug));
    else if (selected.length < maxSelections) setSelected([...selected, slug]);
  };
  return <Drawer open={open} onOpenChange={onOpenChange} shouldScaleBackground={false}>
    <DrawerContent className="max-h-[85dvh] rounded-t-2xl px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
      <DrawerHeader className="px-0 text-left"><DrawerTitle className="text-lg font-bold">{title}</DrawerTitle><DrawerDescription>Pick up to {maxSelections}. You can change these any time.</DrawerDescription></DrawerHeader>
      <div className="flex flex-wrap gap-2 overflow-y-auto py-2" aria-busy={loading}>
        {DISCOVERY_TAGS.map(({ slug, label }) => <ChoiceButton key={slug} selected={selected.includes(slug)} onClick={() => toggle(slug)}>{label}</ChoiceButton>)}
      </div>
      <div className="flex items-center justify-between gap-3 pt-3"><span className="text-xs text-muted-foreground">{selected.length} of {maxSelections} selected</span><Button type="button" className="min-h-11" disabled={loading || saving} onClick={onSave}>{saving ? "Saving…" : "Save tastes"}</Button></div>
    </DrawerContent>
  </Drawer>;
}

type DecisionProduct = CityHomeProduct & { features: string[]; reason?: string };

function CantDecide({ feed }: { feed: PublicHomeFeed }) {
  const [open, setOpen] = useState(false);
  const [intent, setIntent] = useState<string | null>(null);
  const [budgetChoice, setBudgetChoice] = useState<string>("No preference");
  const [surprise, setSurprise] = useState(false);
  const [excludedIds, setExcludedIds] = useState<Set<string>>(new Set());
  const [picks, setPicks] = useState<DecisionProduct[]>([]);
  const [selectedProduct, setSelectedProduct] = useState<CustomizationProduct | null>(null);
  const [productOpen, setProductOpen] = useState(false);
  const budget = DECISION_BUDGETS.find(({ label }) => label === budgetChoice)?.max ?? null;
  const allCandidates = useMemo(() => {
    const seen = new Set<string>();
    return feed.sections.flatMap((section) => section.items.flatMap((product) => {
      const item = product.item;
      if (seen.has(item.id) || !product.canOrder || !item.isAvailable || item.displayPrice === null) return [];
      seen.add(item.id);
      const features = foodFeaturesFromText(item.name, item.description, product.categoryName);
      return [{ ...product, features, reason: section.reasonLabel ?? section.title }];
    }));
  }, [feed.sections]);
  const explorationIds = useMemo(() => new Set(feed.sections.find((section) => section.id === "exploration")?.items.map(({ item }) => item.id) ?? []), [feed.sections]);

  function findPicks(nextExcluded: Set<string>, nextSurprise = surprise) {
    const intentFeatures = intent ? foodFeaturesFromStoredTags([intent]) : [];
    const chosen = selectDecisionPicks(allCandidates.map((product) => ({
      id: product.item.id,
      restaurantId: product.restaurant.restaurantId,
      price: product.item.displayPrice ?? product.item.basePrice,
      features: product.features,
      available: product.canOrder && product.item.isAvailable && product.item.displayPrice !== null,
      product,
    })), { intent: intentFeatures[0] ?? null, budget, excludedIds: nextExcluded, exploratoryIds: explorationIds, surprise: nextSurprise });
    const results = chosen.map(({ product }) => product);
    setPicks(results);
    setExcludedIds(nextExcluded);
  }

  function start(surpriseChoice = false) {
    const nextSurprise = surpriseChoice;
    setSurprise(nextSurprise);
    const nextExcluded = new Set<string>();
    const intentFeatures = intent ? foodFeaturesFromStoredTags([intent]) : [];
    const chosen = selectDecisionPicks(allCandidates.map((product) => ({
      id: product.item.id,
      restaurantId: product.restaurant.restaurantId,
      price: product.item.displayPrice ?? product.item.basePrice,
      features: product.features,
      available: product.canOrder && product.item.isAvailable && product.item.displayPrice !== null,
      product,
    })), { intent: nextSurprise ? null : intentFeatures[0] ?? null, budget, excludedIds: nextExcluded, exploratoryIds: explorationIds, surprise: nextSurprise });
    setPicks(chosen.map(({ product }) => product));
    setExcludedIds(nextExcluded);
  }

  useEffect(() => {
    const openDecision = () => {
      setOpen(true);
      try { sessionStorage.removeItem("eats.discovery.open-decision-once"); } catch { /* Session storage is optional. */ }
    };
    window.addEventListener("eats:open-decision-drawer", openDecision);
    try {
      if (sessionStorage.getItem("eats.discovery.open-decision-once") === "1") openDecision();
    } catch { /* Session storage is optional. */ }
    return () => window.removeEventListener("eats:open-decision-drawer", openDecision);
  }, []);

  function showAnother() {
    const nextExcluded = new Set([...excludedIds, ...picks.map(({ item }) => item.id)]);
    findPicks(nextExcluded);
  }

  function openProduct(product: DecisionProduct) {
    setSelectedProduct({
      id: product.item.id,
      name: product.item.name,
      description: product.item.description ?? "",
      price: product.item.displayPrice ?? product.item.basePrice,
      imageUrl: product.item.imageUrl ?? "",
      ...product.restaurant,
      categoryName: product.categoryName,
      rating: product.item.rating,
      reviewCount: product.item.reviewCount,
      variants: product.item.variants,
      addOns: product.item.addOns,
    });
    setOpen(false);
    setProductOpen(true);
  }

  return <>
    <Button type="button" variant="outline" className="min-h-10 gap-2 rounded-full" disabled={!allCandidates.length} onClick={() => { setPicks([]); setExcludedIds(new Set()); setOpen(true); }}><Sparkles className="size-4" aria-hidden="true" />Can’t decide?</Button>
    <Drawer open={open} onOpenChange={setOpen} shouldScaleBackground={false}>
      <DrawerContent className="max-h-[88dvh] rounded-t-2xl">
        <DrawerHeader className="px-4 pb-2 text-left"><DrawerTitle className="text-lg font-bold">What should I eat?</DrawerTitle><DrawerDescription>Choose a craving and budget, or let Eats surprise you with relevant local picks.</DrawerDescription></DrawerHeader>
        {picks.length ? <div className="space-y-3 overflow-y-auto px-4 pb-4">
          <div className="flex items-center justify-between gap-3"><h3 className="text-sm font-semibold">Your picks</h3><Button type="button" variant="outline" size="sm" className="min-h-10" onClick={showAnother}>Show another</Button></div>
          {picks.map((product) => <article key={product.item.id} className="flex gap-3 rounded-xl border bg-card p-3">
            <div className="relative size-[76px] shrink-0 overflow-hidden rounded-lg bg-muted">
              {product.item.imageUrl ? <Image src={product.item.imageUrl} alt="" fill sizes="76px" className="object-cover" /> : <Utensils className="absolute inset-0 m-auto size-6 text-muted-foreground" aria-hidden="true" />}
            </div>
            <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{product.item.name}</p><p className="truncate text-xs text-muted-foreground">{product.restaurant.restaurantName}</p>{product.reason ? <p className="mt-1 truncate text-xs text-muted-foreground">{product.reason}</p> : null}<p className="mt-1 text-xs text-muted-foreground">{product.item.rating !== null && product.item.reviewCount > 0 ? `${product.item.rating.toFixed(1)} ★ · ${product.item.reviewCount} verified ratings` : "No verified ratings yet"}</p><div className="mt-2 flex items-center justify-between gap-2"><span className="text-sm font-bold">{formatCurrency(product.item.displayPrice ?? product.item.basePrice)}</span><div className="flex items-center gap-1"><span className="relative inline-flex size-9"><CustomerFavoriteButton kind="item" id={product.item.id} label={product.item.name} /></span><Button type="button" size="sm" className="min-h-9" onClick={() => openProduct(product)}>View</Button></div></div></div>
          </article>)}
          {!selectDecisionPicks(allCandidates.map((product) => ({ id: product.item.id, restaurantId: product.restaurant.restaurantId, price: product.item.displayPrice ?? product.item.basePrice, features: product.features, available: product.canOrder && product.item.isAvailable && product.item.displayPrice !== null })), { excludedIds: new Set([...excludedIds, ...picks.map(({ item }) => item.id)]), budget }).length ? <p role="status" className="text-xs text-muted-foreground">You’ve seen the available picks for these choices.</p> : null}
        </div> : <div className="space-y-4 overflow-y-auto px-4 pb-[calc(env(safe-area-inset-bottom)+1rem)]">
          <fieldset className="space-y-2"><legend className="text-sm font-semibold">What are you feeling?</legend><div className="flex flex-wrap gap-2">{DISCOVERY_TAGS.map(({ slug, label }) => <ChoiceButton key={slug} selected={intent === slug && !surprise} onClick={() => { setIntent(intent === slug ? null : slug); setSurprise(false); }}>{label}</ChoiceButton>)}<ChoiceButton selected={surprise} onClick={() => { setIntent(null); setSurprise(true); }}>Surprise me</ChoiceButton></div></fieldset>
          <fieldset className="space-y-2"><legend className="text-sm font-semibold">Budget?</legend><div className="flex flex-wrap gap-2">{DECISION_BUDGETS.map(({ label }) => <ChoiceButton key={label} selected={budgetChoice === label} onClick={() => setBudgetChoice(label)}>{label}</ChoiceButton>)}</div></fieldset>
          <Button type="button" className="min-h-11 w-full" disabled={!allCandidates.length} onClick={() => start(surprise)}>Show my 3 picks</Button>
          {!allCandidates.length ? <p role="status" className="text-sm text-muted-foreground">There aren’t enough available menu items to make a shortlist right now.</p> : null}
        </div>}
      </DrawerContent>
    </Drawer>
    {selectedProduct ? <ItemCustomizationDrawer product={selectedProduct} open={productOpen} onOpenChange={setProductOpen} /> : null}
  </>;
}

export function PersonalizedHomeFeed({ citySlug, initialFeed }: { citySlug: string; initialFeed: PublicHomeFeed }) {
  const [feed, setFeed] = useState(initialFeed);
  const tastePromptVisible = useSyncExternalStore(subscribeTasteSetup, getTasteSetupSnapshot, () => false);
  const [tasteDialogOpen, setTasteDialogOpen] = useState(false);
  const [tasteSelected, setTasteSelected] = useState<string[]>([]);
  const [tasteLoading, setTasteLoading] = useState(false);
  const [tasteSaving, setTasteSaving] = useState(false);

  async function openTasteEditor() {
    setTasteDialogOpen(true);
    setTasteLoading(true);
    try {
      const account = await getCustomerExplicitInterests();
      setTasteSelected((account.success ? account.interests : readAnonymousDiscoveryProfile().explicitInterests).slice(0, tastePromptVisible ? 3 : MAX_CUSTOMER_EXPLICIT_INTERESTS));
    } catch {
      setTasteSelected(readAnonymousDiscoveryProfile().explicitInterests.slice(0, tastePromptVisible ? 3 : MAX_CUSTOMER_EXPLICIT_INTERESTS));
    } finally {
      setTasteLoading(false);
    }
  }

  async function saveTasteChoices() {
    setTasteSaving(true);
    try {
      const account = await saveCustomerInterests(tasteSelected);
      if (!account.success && !("unauthenticated" in account && account.unauthenticated)) {
        toast.error(account.error);
        return;
      }
      if ("unauthenticated" in account && account.unauthenticated) {
        let profile = readAnonymousDiscoveryProfile();
        for (const tag of profile.explicitInterests) profile = setAnonymousInterest(profile, tag, false);
        for (const tag of tasteSelected) profile = setAnonymousInterest(profile, tag, true);
        writeAnonymousDiscoveryProfile(profile);
      }
      markTasteSetupDismissed();
      setTasteDialogOpen(false);
      const coordinates = getSessionMenuCoordinates(citySlug);
      const nextFeed = await getPersonalizedCityHomeFeed({
        citySlug,
        ...(coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {}),
        ...(account.success ? {} : { anonymousProfile: readAnonymousDiscoveryProfile() }),
      });
      if (nextFeed) setFeed(nextFeed);
      toast.success(account.success ? "Your food picks are updated." : "Taste saved on this device.");
    } catch {
      toast.error("Could not save your taste choices. Please try again.");
    } finally {
      setTasteSaving(false);
    }
  }

  useEffect(() => {
    let active = true;
    let profile: AnonymousDiscoveryProfile | null = null;
    try {
      const raw = localStorage.getItem(ANONYMOUS_PROFILE_KEY);
      profile = raw ? parseAnonymousDiscoveryProfile(JSON.parse(raw) as unknown) : null;
    } catch {
      profile = null;
    }
    let tasteSetupNotDismissed = true;
    try { tasteSetupNotDismissed = localStorage.getItem(TASTE_SETUP_KEY) !== "1"; } catch { /* Keep the prompt available for this visit. */ }
    if (tasteSetupNotDismissed) {
      void getCustomerExplicitInterests().then((account) => {
        if (!active || !account.success || !account.interests.length) return;
        markTasteSetupDismissed();
      }).catch(() => { /* Taste setup stays optional when account preferences cannot load. */ });
    }
    const coordinates = getSessionMenuCoordinates(citySlug);
    if (!hasMeaningfulAnonymousSignals(profile) && !coordinates) return;
    void getPersonalizedCityHomeFeed({
      citySlug,
      ...(coordinates ? { latitude: coordinates.latitude, longitude: coordinates.longitude } : {}),
      ...(hasMeaningfulAnonymousSignals(profile) ? { anonymousProfile: profile } : {}),
    }).then((nextFeed) => {
      if (active && nextFeed) setFeed(nextFeed);
    }).catch(() => {
      // Keep the server-rendered city feed when optional personalization fails.
    });
    return () => { active = false; };
  }, [citySlug]);

  return <div className="contents">
    <div className="flex flex-wrap items-center justify-between gap-3">
      {tastePromptVisible ? <div className="min-w-0 flex-1"><div className="rounded-xl border bg-card px-4 py-3"><div className="flex flex-wrap items-center justify-between gap-3"><div className="min-w-0"><p className="text-sm font-semibold">Make Eats better for you</p><p className="text-xs text-muted-foreground">Pick up to 3 tastes. Or skip and explore.</p></div><div className="flex shrink-0 gap-2"><Button type="button" variant="ghost" size="sm" className="min-h-10" onClick={markTasteSetupDismissed}>Skip</Button><Button type="button" size="sm" className="min-h-10" onClick={() => void openTasteEditor()}>Choose tastes</Button></div></div></div></div> : <Button type="button" variant="ghost" size="sm" className="min-h-10 text-muted-foreground" onClick={() => void openTasteEditor()}>Tune your feed</Button>}
      <CantDecide feed={feed} />
    </div>
    <TasteDialog open={tasteDialogOpen} onOpenChange={setTasteDialogOpen} selected={tasteSelected} setSelected={setTasteSelected} loading={tasteLoading} saving={tasteSaving} onSave={() => void saveTasteChoices()} title={tastePromptVisible ? "Pick up to 3 tastes" : "Tune your feed"} maxSelections={tastePromptVisible ? 3 : MAX_CUSTOMER_EXPLICIT_INTERESTS} />
    {feed.sections.map((section) => <DiscoverySection key={`${feed.epoch}:${section.id}`} title={section.title} subtitle={section.reasonLabel} seeAllHref={`/${citySlug}/menu`}>
      <div className="flex snap-x snap-proximity gap-3 overflow-x-auto px-4 pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden sm:px-6 lg:px-0" aria-label={`${section.title}; scroll horizontally`} tabIndex={0}>
        {section.items.map((product: CityHomeProduct, index) => <div className="w-[57%] shrink-0 snap-start min-[390px]:w-[53%] min-[440px]:w-[46%] sm:w-[34%] md:w-[27%] lg:w-[22%]" key={product.item.id}>
          <StorefrontProductCard item={product.item} restaurant={product.restaurant} categoryName={product.categoryName} canOrder={product.canOrder} dineInOnly={product.dineInOnly} variant="rail" priority={index < 2} />
        </div>)}
      </div>
    </DiscoverySection>)}
    {!feed.sections.length ? <section className="rounded-xl border border-dashed bg-card px-5 py-8 text-center" role="status">
      <Utensils className="mx-auto size-7 text-muted-foreground" aria-hidden="true" />
      <h2 className="mt-3 text-base font-semibold">Food picks are on the way</h2>
      <p className="mt-1 text-sm text-muted-foreground">Browse restaurants or check back soon for more local options.</p>
      <Link href={`/${citySlug}/restaurants`} className="mt-3 inline-flex min-h-10 items-center justify-center rounded-md px-3 text-sm font-semibold text-primary hover:bg-primary/5">Browse restaurants</Link>
    </section> : null}
  </div>;
}
