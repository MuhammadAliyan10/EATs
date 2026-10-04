/** Controlled discovery vocabulary shared by admin forms, storage, and ranking. */
export const DISCOVERY_TAGS = [
  { slug: "spicy", label: "Spicy", group: "taste" },
  { slug: "sweet", label: "Sweet", group: "taste" },
  { slug: "vegetarian", label: "Vegetarian", group: "diet" },
  { slug: "desi", label: "Desi", group: "cuisine" },
  { slug: "breakfast", label: "Breakfast", group: "meal" },
  { slug: "burgers", label: "Burgers", group: "cuisine" },
  { slug: "pizza", label: "Pizza", group: "cuisine" },
  { slug: "bbq", label: "BBQ", group: "cuisine" },
  { slug: "desserts", label: "Desserts", group: "meal" },
  { slug: "tea-coffee", label: "Tea & Coffee", group: "drink" },
  { slug: "drinks", label: "Drinks", group: "drink" },
] as const;

export type DiscoveryTag = typeof DISCOVERY_TAGS[number]["slug"];
export const DISCOVERY_TAG_SLUGS: readonly DiscoveryTag[] = DISCOVERY_TAGS.map(({ slug }) => slug);
export const MAX_RESTAURANT_DISCOVERY_TAGS = 5;
export const MAX_ITEM_DISCOVERY_TAGS = 8;
export const MAX_DEAL_DISCOVERY_TAGS = 5;
export const MAX_CUSTOMER_EXPLICIT_INTERESTS = 10;

const searchAliases: Readonly<Record<DiscoveryTag, readonly string[]>> = {
  spicy: ["spicy", "hot", "chilli", "chili"],
  sweet: ["sweet", "dessert", "desserts", "cake", "brownie"],
  vegetarian: ["veg", "vegetarian", "veggie"],
  desi: ["desi", "pakistani", "indian", "biryani", "karahi"],
  breakfast: ["breakfast", "nashta", "paratha", "omelette"],
  burgers: ["burger", "burgers"],
  pizza: ["pizza", "pizzas"],
  bbq: ["bbq", "barbecue", "tikka", "kebab", "kabab"],
  desserts: ["dessert", "desserts", "cake", "brownie", "icecream", "ice-cream"],
  "tea-coffee": ["tea", "chai", "coffee", "cafe", "café"],
  drinks: ["drink", "drinks", "juice", "shake", "beverage", "soda"],
};

/** Convert transient search intent to controlled taxonomy keys; caller must not persist the raw query. */
export function discoveryTagsFromSearch(query: string): DiscoveryTag[] {
  const tokens = query.toLocaleLowerCase("en").normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
  const tokenSet = new Set(tokens);
  return DISCOVERY_TAGS.filter(({ slug }) => searchAliases[slug].some((alias) => {
    const aliasTokens = alias.normalize("NFKC").match(/[\p{L}\p{N}]+/gu) ?? [];
    return aliasTokens.length && aliasTokens.every((token) => tokenSet.has(token));
  })).map(({ slug }) => slug);
}

const legacyItemFlags: Readonly<Record<string, DiscoveryTag>> = {
  isSpicy: "spicy",
  isVeg: "vegetarian",
  isSweet: "sweet",
  isDrink: "drinks",
};

/** Map only deterministic legacy attributes; popularity/newness are not user taste. */
export function legacyItemTagsToDiscoveryTags(tags: unknown): DiscoveryTag[] {
  if (typeof tags !== "object" || tags === null || Array.isArray(tags)) return [];
  return Object.entries(legacyItemFlags)
    .filter(([legacyFlag]) => (tags as Record<string, unknown>)[legacyFlag] === true)
    .map(([, tag]) => tag);
}

export function isDiscoveryTag(value: string): value is DiscoveryTag {
  return DISCOVERY_TAG_SLUGS.includes(value as DiscoveryTag);
}
