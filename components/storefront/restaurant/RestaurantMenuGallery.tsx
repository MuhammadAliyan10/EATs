"use client";

import { useRef, useState } from "react";
import type { PointerEvent as ReactPointerEvent, WheelEvent as ReactWheelEvent } from "react";
import Image from "next/image";
import { ChevronLeft, ChevronRight, ImageIcon, RotateCcw, X, ZoomIn, ZoomOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Dialog, DialogClose, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { RestaurantSectionHeading } from "@/components/storefront/restaurant/RestaurantSectionHeading";

export function RestaurantMenuGallery({ restaurantName, images }: { restaurantName: string; images: string[] }) {
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [zoom, setZoom] = useState(1);
  const [offset, setOffset] = useState({ x: 0, y: 0 });
  const canvasRef = useRef<HTMLDivElement>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const pointerStarts = useRef(new Map<number, { x: number; y: number; time: number }>());
  const dragStart = useRef<{ pointerId: number; x: number; y: number; offsetX: number; offsetY: number } | null>(null);
  const pinchStart = useRef<{ distance: number; zoom: number } | null>(null);
  const lastTap = useRef<{ x: number; y: number; time: number } | null>(null);
  const visibleImages = images.filter((image) => image.trim()).slice(0, 12);
  if (visibleImages.length === 0) return null;

  function applyZoom(value: number) {
    const next = Math.max(1, Math.min(4, value));
    setZoom(next);
    if (next === 1) setOffset({ x: 0, y: 0 });
  }

  function toggleZoom() {
    applyZoom(zoom > 1 ? 1 : 2);
  }

  function handlePointerDown(event: ReactPointerEvent<HTMLDivElement>) {
    if (event.pointerType === "mouse" && event.button !== 0) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    pointerStarts.current.set(event.pointerId, { x: event.clientX, y: event.clientY, time: Date.now() });
    if (pointers.current.size === 2) {
      const points = [...pointers.current.values()];
      pinchStart.current = { distance: Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y), zoom };
      dragStart.current = null;
    } else if (pointers.current.size === 1 && zoom > 1) {
      dragStart.current = { pointerId: event.pointerId, x: event.clientX, y: event.clientY, offsetX: offset.x, offsetY: offset.y };
    }
  }

  function handlePointerMove(event: ReactPointerEvent<HTMLDivElement>) {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pointers.current.size >= 2 && pinchStart.current) {
      const points = [...pointers.current.values()];
      const distance = Math.hypot(points[0]!.x - points[1]!.x, points[0]!.y - points[1]!.y);
      applyZoom(pinchStart.current.zoom * (distance / Math.max(pinchStart.current.distance, 1)));
      return;
    }
    const drag = dragStart.current;
    const canvas = canvasRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !canvas || zoom <= 1) return;
    const maxX = (canvas.clientWidth * (zoom - 1)) / 2;
    const maxY = (canvas.clientHeight * (zoom - 1)) / 2;
    setOffset({
      x: Math.max(-maxX, Math.min(maxX, drag.offsetX + event.clientX - drag.x)),
      y: Math.max(-maxY, Math.min(maxY, drag.offsetY + event.clientY - drag.y)),
    });
  }

  function handlePointerUp(event: ReactPointerEvent<HTMLDivElement>) {
    const start = pointerStarts.current.get(event.pointerId);
    const moved = start ? Math.hypot(event.clientX - start.x, event.clientY - start.y) : Infinity;
    pointers.current.delete(event.pointerId);
    pointerStarts.current.delete(event.pointerId);
    pinchStart.current = null;
    dragStart.current = null;

    if (start && moved < 10 && Date.now() - start.time < 450) {
      const previousTap = lastTap.current;
      if (previousTap && Date.now() - previousTap.time < 350 && Math.hypot(event.clientX - previousTap.x, event.clientY - previousTap.y) < 36) {
        toggleZoom();
        lastTap.current = null;
      } else {
        lastTap.current = { x: event.clientX, y: event.clientY, time: Date.now() };
      }
    }

    const remaining = [...pointers.current.entries()][0];
    if (remaining && zoom > 1) {
      dragStart.current = { pointerId: remaining[0], x: remaining[1].x, y: remaining[1].y, offsetX: offset.x, offsetY: offset.y };
    }
  }

  function handleWheel(event: ReactWheelEvent<HTMLDivElement>) {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    applyZoom(zoom + (event.deltaY < 0 ? 0.2 : -0.2));
  }

  function resetGallery() {
    setActiveIndex(null);
    applyZoom(1);
    pointers.current.clear();
    pointerStarts.current.clear();
    dragStart.current = null;
    pinchStart.current = null;
  }

  function move(direction: -1 | 1) {
    if (activeIndex === null) return;
    setActiveIndex((activeIndex + direction + visibleImages.length) % visibleImages.length);
    applyZoom(1);
  }

  return <section aria-labelledby="restaurant-menu-photos-heading" className="space-y-3">
    <RestaurantSectionHeading id="restaurant-menu-photos-heading" title="Menu photos" icon={<ImageIcon className="size-5 text-muted-foreground" aria-hidden="true" />} />
    <div className="flex snap-x snap-mandatory gap-3 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
      {visibleImages.slice(0, 3).map((image, index) => <button key={`${image}-${index}`} type="button" onClick={() => { setActiveIndex(index); setZoom(1); }} aria-label={`Open menu photo ${index + 1}`} className="relative aspect-[4/3] w-[min(68vw,250px)] shrink-0 snap-start overflow-hidden rounded-lg border bg-muted outline-none focus-visible:ring-2 focus-visible:ring-ring">
        <Image src={image} alt={`${restaurantName} menu photo ${index + 1}`} fill sizes="(max-width: 440px) 68vw, 250px" className="object-cover" />
      </button>)}
    </div>
    <Dialog open={activeIndex !== null} onOpenChange={(open) => { if (!open) resetGallery(); }}>
      <DialogContent showCloseButton={false} className="flex h-[min(92svh,900px)] w-[min(96vw,1100px)] max-w-none flex-col overflow-hidden rounded-xl border bg-background p-0 text-foreground">
        <DialogTitle className="sr-only">{restaurantName} menu photo</DialogTitle>
        {activeIndex !== null ? <>
          <header className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-b bg-background px-3 py-2.5 sm:px-4">
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{restaurantName}</p>
              <p className="text-xs text-muted-foreground">Menu photo {activeIndex + 1} of {visibleImages.length}</p>
            </div>
            <div className="flex items-center gap-0.5">
              {visibleImages.length > 1 ? <>
                <Button type="button" variant="ghost" size="icon" aria-label="Previous menu photo" onClick={() => move(-1)} className="size-9 rounded-full"><ChevronLeft className="size-4" /></Button>
                <Button type="button" variant="ghost" size="icon" aria-label="Next menu photo" onClick={() => move(1)} className="size-9 rounded-full"><ChevronRight className="size-4" /></Button>
              </> : null}
              <span className="mx-1 h-6 w-px bg-border" aria-hidden="true" />
              <Button type="button" variant="ghost" size="icon" aria-label="Zoom out" disabled={zoom <= 1} onClick={() => applyZoom(zoom - 0.5)} className="size-9 rounded-full"><ZoomOut className="size-4" /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label={`Zoom level ${Math.round(zoom * 100)} percent; reset zoom`} disabled={zoom === 1} onClick={() => applyZoom(1)} className="size-9 rounded-full"><RotateCcw className="size-4" /></Button>
              <Button type="button" variant="ghost" size="icon" aria-label="Zoom in" disabled={zoom >= 4} onClick={() => applyZoom(zoom + 0.5)} className="size-9 rounded-full"><ZoomIn className="size-4" /></Button>
              <DialogClose asChild><Button type="button" variant="ghost" size="icon" aria-label="Close menu photos" onClick={resetGallery} className="size-9 rounded-full"><X className="size-4" /></Button></DialogClose>
            </div>
          </header>
          <div
            ref={canvasRef}
            className="relative min-h-0 flex-1 touch-none select-none overflow-hidden bg-neutral-950"
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            onWheel={handleWheel}
            onDoubleClick={toggleZoom}
            role="img"
            aria-label={`${restaurantName} menu photo ${activeIndex + 1}. Pinch or double tap to zoom; drag to pan when zoomed.`}
          >
            <Image
              src={visibleImages[activeIndex]!}
              alt=""
              fill
              priority
              // The modal applies client-side zoom. Use the stored source file
              // so zooming does not magnify a dialog-sized Next.js thumbnail.
              unoptimized
              draggable={false}
              style={{ transform: `translate3d(${offset.x}px, ${offset.y}px, 0) scale(${zoom})` }}
              className="pointer-events-none object-contain transition-transform duration-100"
            />
          </div>
          <p className="shrink-0 border-t bg-background px-3 py-2 text-center text-xs text-muted-foreground sm:px-4">Pinch or double tap to zoom · Drag to move around · Use Ctrl/⌘ + scroll on desktop</p>
        </> : null}
      </DialogContent>
    </Dialog>
  </section>;
}
