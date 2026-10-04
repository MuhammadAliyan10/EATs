"use client";

import { useState } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, ImageIcon, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RestaurantSectionHeading } from "@/components/storefront/restaurant/RestaurantSectionHeading";

export function RestaurantMenuGallery({ restaurantName, images }: { restaurantName: string; images: string[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const visibleImages = images.filter((image) => image.trim()).slice(0, 12);
  if (visibleImages.length === 0) return null;

  function move(direction: -1 | 1) {
    if (activeIndex === null) return;
    setActiveIndex((activeIndex + direction + visibleImages.length) % visibleImages.length);
    setZoom(1);
  }

  return <section aria-labelledby="restaurant-menu-photos-heading" className="space-y-3">
    <RestaurantSectionHeading id="restaurant-menu-photos-heading" title="Menu photos" icon={<ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />} />
    <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {visibleImages.slice(0, 3).map((image, index) => <button key={`${image}-${index}`} type="button" onClick={() => { setActiveIndex(index); setZoom(1); }} aria-label={`Open menu photo ${index + 1}`} className="relative aspect-[4/3] w-[min(68vw,250px)] shrink-0 snap-start overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Image src={image} alt={`${restaurantName} menu photo ${index + 1}`} fill sizes="(max-width: 440px) 68vw, 250px" className="object-cover" />
      </button>)}
    </div>
    <Dialog open={activeIndex !== null} onOpenChange={(open) => { if (!open) { setActiveIndex(null); setZoom(1); } }}>
      <DialogContent showCloseButton={false} className="h-[min(92svh,900px)] w-[min(96vw,1100px)] max-w-none overflow-hidden rounded-xl border bg-background p-0 text-foreground">
        <DialogTitle className="sr-only">{restaurantName} menu photo</DialogTitle>
        {activeIndex !== null ? <>
          <header className="absolute inset-x-0 top-0 z-10 flex items-center justify-between border-b bg-background px-3 py-2.5">
            <p className="text-sm font-medium">Menu photo {activeIndex + 1} of {visibleImages.length}</p>
            <div className="flex items-center gap-1">
              <Button type="button" variant="ghost" size="icon" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => setZoom((value) => Math.max(1, value - 0.5))}><ZoomOut className="size-4" /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Reset zoom" disabled={zoom === 1} onClick={() => setZoom(1)}><RotateCcw className="size-4" /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Zoom in" disabled={zoom >= 3} onClick={() => setZoom((value) => Math.min(3, value + 0.5))}><ZoomIn className="size-4" /></Button>
              <DialogClose asChild><Button type="button" variant="ghost" size="icon" aria-label="Close menu photos"><X className="size-4" /></Button></DialogClose>
            </div>
          </header>
          <div className="absolute inset-x-0 bottom-0 top-14 overflow-auto bg-muted/30 [overscroll-behavior:contain]">
            <div className="flex min-h-full min-w-full items-center justify-center">
              <Image src={visibleImages[activeIndex]!} alt={`${restaurantName} menu photo ${activeIndex + 1}`} width={1800} height={1400} priority style={{ width: `${Math.min(zoom * 100, 300)}%`, maxWidth: "none", height: "auto" }} className="mx-auto shrink-0 select-none object-contain" draggable={false} />
            </div>
          </div>
          {visibleImages.length > 1 ? <>
            <Button type="button" variant="outline" size="icon" aria-label="Previous menu photo" onClick={() => move(-1)} className="absolute left-2 top-1/2 z-20 size-10 -translate-y-1/2 rounded-full bg-background/95 shadow-sm"><ChevronLeft className="size-5" /></Button>
            <Button type="button" variant="outline" size="icon" aria-label="Next menu photo" onClick={() => move(1)} className="absolute right-2 top-1/2 z-20 size-10 -translate-y-1/2 rounded-full bg-background/95 shadow-sm"><ChevronRight className="size-5" /></Button>
          </> : null}
        </> : null}
      </DialogContent>
    </Dialog>
  </section>;
}
