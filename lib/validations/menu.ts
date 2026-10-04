// lib/validations/menu.ts
import * as z from "zod";

export const MAX_MENU_ITEM_VARIANTS = 12;

const variantSchema = z.object({
  id:          z.string().optional(),
  name:        z.string().trim().min(1, "Variant name is required").max(50, "Variant name cannot exceed 50 characters"),
  price:       z.coerce.number().int("Enter a whole number price").min(0, "Price cannot be negative").max(1_000_000, "Price cannot exceed PKR 1,000,000"),
  isAvailable: z.boolean().default(true),
});

const addOnSchema = z.object({
  id:          z.string().optional(),
  name:        z.string().trim().min(1, "Add-on name is required").max(100),
  price:       z.coerce.number().int("Enter a whole number price").min(0, "Price cannot be negative"),
  isAvailable: z.boolean().default(true),
});

const tagsSchema = z.object({
  isSpicy:   z.boolean().default(false),
  isVeg:     z.boolean().default(false),
  isNew:     z.boolean().default(false),
  isPopular: z.boolean().default(false),
  isSweet:   z.boolean().default(false),
  isDrink:   z.boolean().default(false),
});

export const menuItemSchema = z.object({
  name:            z.string().trim().min(2, "Name must be at least 2 characters").max(150),
  description:     z.string().optional(),
  categoryId:      z.string().uuid("Please select a valid category"),
  basePrice:       z.coerce.number().int("Enter a whole number price").min(0, "Price cannot be negative"),
  imageUrl:        z.string().url("Must be a valid URL").optional().or(z.literal("")),
  isAvailable:     z.boolean().default(true),
  isFeatured:      z.boolean().default(false),
  preparationTime: z.coerce.number().int().min(0).optional().nullable(),
  tags:            tagsSchema.default({ isSpicy: false, isVeg: false, isNew: false, isPopular: false, isSweet: false, isDrink: false }),
  variants:        z.array(variantSchema).max(MAX_MENU_ITEM_VARIANTS, `A menu item can have at most ${MAX_MENU_ITEM_VARIANTS} variants`).optional(),
  addOns:          z.array(addOnSchema).optional(),
}).superRefine((item, ctx) => {
  const seen = new Set<string>();
  for (const [index, variant] of (item.variants ?? []).entries()) {
    const key = variant.name.trim().toLowerCase();
    if (seen.has(key)) ctx.addIssue({ code: "custom", path: ["variants", index, "name"], message: "Variant names must be unique for this menu item." });
    seen.add(key);
  }
});

export type MenuItemValues   = z.infer<typeof menuItemSchema>;
export type VariantValue     = z.infer<typeof variantSchema>;
export type AddOnValue       = z.infer<typeof addOnSchema>;
export type TagsValue        = z.infer<typeof tagsSchema>;
