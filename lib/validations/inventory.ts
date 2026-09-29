import * as z from "zod";

export const inventoryItemSchema = z.object({
  itemName: z.string().min(2, "Item name must be at least 2 characters").max(100, "Item name is too long"),
  unit: z.string().min(1, "Please provide a unit of measurement (e.g., kg, pcs)"),
  lowStockThreshold: z.coerce.number().int().min(0, "Threshold must be 0 or greater").max(2_147_483_647).default(10),
  sku: z.string().trim().max(100).optional(),
  costPerUnit: z.coerce.number().int().min(0, "Cost must be a whole number").max(2_147_483_647).default(0),
  supplierName: z.string().trim().max(150).optional(),
  stockQuantity: z.coerce.number().int().min(0).max(2_147_483_647).default(0),
});

export type InventoryItemFormValues = z.infer<typeof inventoryItemSchema>;

export const stockAdjustmentSchema = z.object({
  inventoryItemId: z.string().uuid("Invalid item ID"),
  adjustmentType: z.enum(["add", "subtract", "set"]),
  quantity: z.coerce.number().int().min(0, "Quantity must be 0 or greater").max(2_147_483_647),
  notes: z.string().trim().max(255).optional(),
}).superRefine((value, ctx) => {
  if (value.adjustmentType !== "set" && value.quantity === 0) {
    ctx.addIssue({ code: "custom", path: ["quantity"], message: "Enter a quantity greater than zero." });
  }
});

export type StockAdjustmentFormValues = z.infer<typeof stockAdjustmentSchema>;
