import { z } from "zod";
import { restaurantFeaturesSchema } from "@/lib/restaurant-features";
import { isValidPakistaniMobile } from "@/lib/phone-validation";

const payoutAccountSchema = z.object({
  enabled: z.boolean(),
  accountTitle: z.string().trim().max(120),
  accountNumber: z.string().trim().max(34),
});

export const paymentOptionsSchema = z.object({
  cashOnDelivery: z.boolean(),
  jazzCash: payoutAccountSchema,
  easyPaisa: payoutAccountSchema,
  bankTransfer: payoutAccountSchema.extend({
    bankName: z.string().trim().max(120),
    iban: z.string().trim().max(34),
  }),
}).superRefine((options, ctx) => {
  const accounts = [
    ["jazzCash", "JazzCash", options.jazzCash],
    ["easyPaisa", "EasyPaisa", options.easyPaisa],
    ["bankTransfer", "Bank transfer", options.bankTransfer],
  ] as const;

  for (const [key, label, account] of accounts) {
    if (!account.enabled) continue;
    if (account.accountTitle.length < 2) {
      ctx.addIssue({ code: "custom", path: [key, "accountTitle"], message: `Enter the ${label} account title.` });
    }
    if (account.accountNumber.length < 5) {
      ctx.addIssue({ code: "custom", path: [key, "accountNumber"], message: `Enter a valid ${label} account number.` });
    }
  }

  if (options.bankTransfer.enabled && options.bankTransfer.bankName.length < 2) {
    ctx.addIssue({ code: "custom", path: ["bankTransfer", "bankName"], message: "Enter the bank name." });
  }
  if (!options.cashOnDelivery && !options.jazzCash.enabled && !options.easyPaisa.enabled && !options.bankTransfer.enabled) {
    ctx.addIssue({ code: "custom", path: ["cashOnDelivery"], message: "Enable at least one payment method." });
  }
});

export const DEFAULT_PAYMENT_OPTIONS = {
  cashOnDelivery: true,
  jazzCash: { enabled: false, accountTitle: "", accountNumber: "" },
  easyPaisa: { enabled: false, accountTitle: "", accountNumber: "" },
  bankTransfer: { enabled: false, accountTitle: "", accountNumber: "", bankName: "", iban: "" },
} satisfies z.input<typeof paymentOptionsSchema>;

export function normalizeRestaurantKeyword(keyword: string): string {
  return keyword.trim().toLowerCase().replace(/\s+/g, "-").replace(/-+/g, "-").replace(/^-|-$/g, "");
}

export function normalizeRestaurantKeywords(keywords: string[]): string[] {
  return [...new Set(keywords.map(normalizeRestaurantKeyword))];
}

const restaurantKeywordsSchema = z.array(z.string().trim().min(1, "Keyword cannot be empty.").max(40, "Keywords must be 40 characters or fewer."))
  .max(5, "A restaurant can have up to 5 keywords.")
  .transform(normalizeRestaurantKeywords)
  .pipe(z.array(z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/, "Use letters, numbers, and single hyphens only.").max(40)).max(5));

const httpUrlOrEmpty = z.string().trim().max(500).refine((value) => {
  if (!value) return true;
  try { return ["http:", "https:"].includes(new URL(value).protocol); } catch { return false; }
}, "Enter a valid http or https URL.");

const whatsappContactOrUrl = z.string().trim().max(500).refine((value) => {
  if (!value) return true;
  try {
    const url = new URL(value);
    return ["http:", "https:"].includes(url.protocol);
  } catch {
    return /^[+\d\s().-]+$/.test(value) && isValidPakistaniMobile(value);
  }
}, "Enter a Pakistani WhatsApp number, such as 03026767428, or a valid http or https link.");

export const socialLinksSchema = z.object({
  facebook: httpUrlOrEmpty.optional(),
  instagram: httpUrlOrEmpty.optional(),
  whatsapp: whatsappContactOrUrl.optional(),
  tiktok: httpUrlOrEmpty.optional(),
}).strict();

export const restaurantProfileSchema = z.object({
  logoUrl: z.string().url().nullable().optional(),
  bannerUrl: z.string().url().nullable().optional(),
  menuImages: z.array(z.string().url().max(2048)).max(3, "You can upload up to 3 menu images."),
  discoveryKeywords: restaurantKeywordsSchema,
  headline: z.string().trim().max(160).nullable().optional(),
  description: z.string().trim().max(2000).nullable().optional(),
  location: z.string().trim().max(300).nullable().optional(),
  phoneNumber: z.string().trim().max(20).nullable().optional(),
  contactEmail: z.union([z.string().trim().email().max(255), z.literal(""), z.null()]).optional(),
  socialLinks: socialLinksSchema.nullable().optional(),
  contactName: z.string().trim().max(120).nullable().optional(),
  contactPhone: z.string().trim().max(20).nullable().optional(),
  baseDeliveryFee: z.coerce.number().int().min(0).max(100000).nullable().optional(),
  baseDeliveryDistanceKm: z.string().trim().regex(/^\d{1,2}(\.\d)?$/).nullable().optional(),
  extraFeePerKm: z.coerce.number().int().min(0).max(100000).nullable().optional(),
  maxDeliveryRadiusKm: z.string().trim().regex(/^\d{1,2}(\.\d)?$/).nullable().optional(),
  themeColor: z.string().regex(/^#[0-9a-fA-F]{6}$/),
  paymentOptions: paymentOptionsSchema,
  features: restaurantFeaturesSchema,
});

export type RestaurantProfileInput = z.infer<typeof restaurantProfileSchema>;
