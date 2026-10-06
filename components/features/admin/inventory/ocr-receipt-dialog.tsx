"use client";

import { useState, useTransition, useRef } from "react";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogDescription, DialogFooter } from "@/components/ui/dialog";
import { Button } from "@/components/ui/button";
import { ImageRemovalConfirm } from "@/components/shared/image-removal-confirm";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { processOCRReceipt, commitInventoryInvoice, type OCRReceiptData } from "@/server/actions/ocr-inventory";
import { toast } from "sonner";
import { UploadCloud, FileImage, Loader2, Save } from "lucide-react";
import { AlertTriangle } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { useRouter } from "next/navigation";
import type { inventoryItems } from "@/database/schema";

type InventoryItem = typeof inventoryItems.$inferSelect;

interface OcrReceiptDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  inventoryItems?: InventoryItem[];
}

const MAX_INPUT_BYTES = 15 * 1024 * 1024;
const MAX_BASE64_LENGTH = 700_000;

async function compressImage(file: File): Promise<string> {
  if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) throw new Error("Choose a JPEG, PNG, or WebP receipt image.");
  if (file.size <= 0 || file.size > MAX_INPUT_BYTES) throw new Error("Receipt image must be smaller than 15 MB.");
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = (event) => {
      const img = new Image();
      img.onload = () => {
        const canvas = document.createElement("canvas");
        const scale = Math.min(1, 1200 / Math.max(img.width, img.height));
        const width = Math.max(1, Math.round(img.width * scale));
        const height = Math.max(1, Math.round(img.height * scale));

        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext("2d");
        if (!ctx) return reject(new Error("Could not prepare this image. Try another file."));
        ctx.drawImage(img, 0, 0, width, height);
        try {
          for (const quality of [0.72, 0.58, 0.45]) {
            const dataUrl = canvas.toDataURL("image/jpeg", quality);
            const base64 = dataUrl.slice(dataUrl.indexOf(",") + 1);
            if (base64.length <= MAX_BASE64_LENGTH) return resolve(base64);
          }
          reject(new Error("This receipt image is too detailed to upload safely. Crop it closer to the receipt and try again."));
        } catch {
          reject(new Error("Could not compress this image. Try another file."));
        } finally {
          canvas.width = 0;
          canvas.height = 0;
        }
      };
      img.onerror = () => reject(new Error("This image could not be opened. Try a different file."));
      if (typeof event.target?.result !== "string") return reject(new Error("Could not read this image."));
      img.src = event.target.result;
    };
    reader.onerror = () => reject(new Error("Could not read this image."));
    reader.readAsDataURL(file);
  });
}

export function OcrReceiptDialog({ open, onOpenChange, inventoryItems = [] }: OcrReceiptDialogProps) {
  const [isPending, startTransition] = useTransition();
  const [isCommitting, startCommitTransition] = useTransition();
  const importIntentKey = useRef<string | null>(null);
  const [imageBase64, setImageBase64] = useState<string | null>(null);
  const [isCompressing, setIsCompressing] = useState(false);
  const [isDragging, setIsDragging] = useState(false);
  
  // Staging State
  const [stagedData, setStagedData] = useState<OCRReceiptData | null>(null);
  const [itemMappings, setItemMappings] = useState<Record<number, string>>({}); // idx -> dbItemId or "NEW"
  const [vendorName, setVendorName] = useState("");
  const [invoiceNumber, setInvoiceNumber] = useState("");
  
  const fileInputRef = useRef<HTMLInputElement>(null);
  const router = useRouter();

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = "";
    if (!file) return;

    setIsCompressing(true);
    try {
      const compressedBase64 = await compressImage(file);
      setImageBase64(compressedBase64);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to prepare the receipt image.");
    } finally {
      setIsCompressing(false);
    }
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(true);
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
  };

  const handleDrop = async (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    setIsDragging(false);
    
    const file = e.dataTransfer.files?.[0];
    if (!file) return;

    setIsCompressing(true);
    try {
      const compressedBase64 = await compressImage(file);
      setImageBase64(compressedBase64);
    } catch (err: unknown) {
      toast.error(err instanceof Error ? err.message : "Failed to prepare the receipt image.");
    } finally {
      setIsCompressing(false);
    }
  };

  const handleProcess = () => {
    if (!imageBase64) return;
    
    startTransition(async () => {
      const res = await processOCRReceipt(imageBase64, "image/jpeg");
      if (res.success && res.data) {
        toast.success("AI parsed the invoice successfully.");
        setStagedData(res.data);
        setVendorName(res.data.vendorName || "");
        setInvoiceNumber(res.data.invoiceNumber || "");
        
        // Auto-match strings if identical
        const newMappings: Record<number, string> = {};
        res.data.items.forEach((ocrItem, idx) => {
          const match = inventoryItems.find((dbItem) => dbItem.itemName.toLowerCase() === ocrItem.name.toLowerCase());
          newMappings[idx] = match ? match.id : "NEW";
        });
        setItemMappings(newMappings);
      } else {
        toast.error(res.error || "Failed to process receipt");
      }
    });
  };

  const handleCommit = () => {
    if (!stagedData) return;
    
    startCommitTransition(async () => {
      const commitItems = stagedData.items.map((item, idx) => ({
        dbItemId: itemMappings[idx] || "NEW",
        ocrName: item.name,
        quantity: item.quantity,
        totalCost: item.totalCost,
        unit: item.unit || "pcs",
      }));

      importIntentKey.current ??= crypto.randomUUID();
      const res = await commitInventoryInvoice(vendorName, invoiceNumber, commitItems, importIntentKey.current);
      if (res.success) {
        toast.success(res.duplicate ? "This invoice was already imported." : "Inventory invoice imported successfully.");
        importIntentKey.current = null;
        resetState();
        onOpenChange(false);
        router.refresh();
      } else {
        toast.error(res.error || "Ledger transaction failed");
      }
    });
  };

  const resetState = () => {
    importIntentKey.current = null;
    setImageBase64(null);
    setStagedData(null);
    setItemMappings({});
    setVendorName("");
    setInvoiceNumber("");
  };

  const handleClose = () => {
    resetState();
    onOpenChange(false);
  };

  return (
    <Dialog open={open} onOpenChange={(v) => !v && handleClose()}>
      <DialogContent className="sm:max-w-[700px] rounded-none">
        <DialogHeader>
          <DialogTitle className="text-xl font-bold uppercase tracking-tight">Invoice Processing Pipeline</DialogTitle>
          <DialogDescription className="text-xs">
            {stagedData ? "Verify AI extraction and map items to the database ledger." : "Upload an invoice to automatically extract items, quantities, and costs."}
          </DialogDescription>
        </DialogHeader>

        {!stagedData ? (
          <div className="grid gap-4 py-4">
            <input 
              type="file" 
              accept="image/jpeg,image/png,image/webp"
              className="hidden" 
              ref={fileInputRef}
              onChange={handleFileChange}
            />

            {!imageBase64 ? (
              <div 
                className={`border-2 border-dashed rounded-none p-10 text-center cursor-pointer transition-colors ${isDragging ? "border-primary bg-primary/10" : "hover:bg-muted/50"}`}
                onClick={() => fileInputRef.current?.click()}
                onDragOver={handleDragOver}
                onDragLeave={handleDragLeave}
                onDrop={handleDrop}
              >
                <UploadCloud className="w-10 h-10 text-muted-foreground mx-auto mb-4" />
                <div className="font-semibold text-sm">Select receipt image</div>
                <div className="text-xs text-muted-foreground mt-1">JPEG, PNG, or WebP · up to 15 MB</div>
                {isCompressing && <div className="mt-2 text-xs text-primary">Preparing image…</div>}
              </div>
            ) : (
              <div className="border bg-muted p-6 rounded-none flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <FileImage className="w-8 h-8 text-primary" />
                  <div>
                    <div className="font-bold text-sm">Image Ready for Processing</div>
                    <div className="text-xs text-muted-foreground">Compressed successfully</div>
                  </div>
                </div>
                <ImageRemovalConfirm label="selected invoice image" description="This clears the image from the receipt form. It has not been uploaded or saved." onConfirm={() => setImageBase64(null)} trigger={<Button variant="destructive" size="sm" className="rounded-none">Discard image</Button>} />
              </div>
            )}
          </div>
        ) : (
          <div className="grid gap-4 py-2">
            <div className="flex items-center justify-between gap-3 rounded-md border bg-muted/30 px-3 py-2">
              <span className="text-sm font-medium">AI reading confidence</span>
              <Badge variant={stagedData.confidence === "high" ? "default" : "secondary"} className="capitalize">{stagedData.confidence}</Badge>
            </div>
            {stagedData.warnings && stagedData.warnings.length > 0 && <div className="flex gap-2 rounded-md border border-amber-500/30 bg-amber-500/10 p-3 text-sm text-amber-900 dark:text-amber-200">
              <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" />
              <ul className="list-disc space-y-1 pl-4">{stagedData.warnings.map((warning, index) => <li key={`${index}-${warning}`}>{warning}</li>)}</ul>
            </div>}
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase">Vendor Name</Label>
                <Input value={vendorName} onChange={(e) => setVendorName(e.target.value)} className="rounded-none h-8 text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold uppercase">Invoice Number</Label>
                <Input value={invoiceNumber} onChange={(e) => setInvoiceNumber(e.target.value)} className="rounded-none h-8 text-xs" />
              </div>
            </div>

            <div className="border rounded-none max-h-[300px] overflow-y-auto">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead className="text-xs">OCR Extracted Name</TableHead>
                    <TableHead className="text-xs w-[80px]">Qty</TableHead>
                    <TableHead className="text-xs w-[100px]">Total Cost</TableHead>
                    <TableHead className="text-xs min-w-[180px]">Map to Database Item</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {stagedData.items.map((item, idx) => (
                    <TableRow key={idx}>
                      <TableCell className="font-bold text-xs">{item.name}</TableCell>
                      <TableCell className="text-xs">{item.quantity} {item.unit}</TableCell>
                      <TableCell className="text-xs font-mono">Rs. {item.totalCost.toLocaleString()}</TableCell>
                      <TableCell>
                        <Select 
                          value={itemMappings[idx]} 
                          onValueChange={(val) => setItemMappings(prev => ({ ...prev, [idx]: val }))}
                        >
                          <SelectTrigger className="h-7 text-xs rounded-none bg-background">
                            <SelectValue placeholder="Map item..." />
                          </SelectTrigger>
                          <SelectContent className="rounded-none">
                            <SelectItem value="NEW" className="font-bold text-primary">Create New Item</SelectItem>
                            {inventoryItems.map(dbItem => (
                              <SelectItem key={dbItem.id} value={dbItem.id}>
                                {dbItem.itemName}
                              </SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          </div>
        )}

        <DialogFooter className="gap-2 sm:gap-0 border-t pt-4">
          <Button variant="outline" onClick={handleClose} disabled={isPending || isCommitting} className="rounded-none">Cancel</Button>
          {!stagedData ? (
            <Button onClick={handleProcess} disabled={!imageBase64 || isPending || isCompressing} className="rounded-none">
              {isPending ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Processing AI...</>
              ) : (
                <><ScanText className="w-4 h-4 mr-2" /> Analyze Receipt</>
              )}
            </Button>
          ) : (
            <Button onClick={handleCommit} disabled={isCommitting} className="rounded-none bg-emerald-600 hover:bg-emerald-700 text-white">
              {isCommitting ? (
                <><Loader2 className="w-4 h-4 mr-2 animate-spin" /> Committing Ledger...</>
              ) : (
                <><Save className="w-4 h-4 mr-2" /> Commit Invoice</>
              )}
            </Button>
          )}
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}

function ScanText({ className }: { className?: string }) {
  return (
    <svg xmlns="http://www.w3.org/2000/svg" width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className={className}>
      <path d="M3 7V5a2 2 0 0 1 2-2h2" />
      <path d="M17 3h2a2 2 0 0 1 2 2v2" />
      <path d="M21 17v2a2 2 0 0 1-2 2h-2" />
      <path d="M7 21H5a2 2 0 0 1-2-2v-2" />
      <path d="M7 8h8" />
      <path d="M7 12h10" />
      <path d="M7 16h6" />
    </svg>
  )
}
