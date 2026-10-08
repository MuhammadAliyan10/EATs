import type { DiscoveryTag } from "@/lib/discovery/taxonomy";

/** Fixed, domain-specific axes for deterministic Eats taste vectors. */
export const FOOD_FEATURES = [
  // Proteins
  "chicken", "beef", "mutton", "fish", "egg",
  // Food types
  "burger", "pizza", "pasta", "noodles", "shawarma", "biryani", "rice", "karahi", "paratha", "sandwich", "fries", "roll", "bbq", "wings", "nuggets", "soup",
  // Taste
  "spicy", "sweet", "salty", "sour", "cheese", "creamy", "smoky", "tangy", "savory",
  // Texture / cooking
  "crispy", "crunchy", "soft", "juicy", "grilled", "fried",
  // Meal and category
  "breakfast", "lunch", "evening", "dinner", "late_night", "snack", "dessert", "tea-coffee", "drinks", "desi", "fast-food", "bakery",
  // Explicitly supported dietary / positioning signals
  "vegetarian", "healthy", "family", "budget", "premium",
] as const;

export type FoodFeature = typeof FOOD_FEATURES[number];
export const FOOD_VECTOR_DIMENSIONS = FOOD_FEATURES.length;

const patterns: Readonly<Record<FoodFeature, readonly string[]>> = {
  chicken: ["chicken", "zinger"], beef: ["beef"], mutton: ["mutton", "lamb"], fish: ["fish", "seafood"], egg: ["egg", "omelette", "omelet"],
  burger: ["burger", "burgers", "patty"], pizza: ["pizza", "pizzas"], pasta: ["pasta", "alfredo", "penne", "fettuccine", "macaroni"],
  noodles: ["noodles", "ramen", "chow mein"], shawarma: ["shawarma"], biryani: ["biryani"], rice: ["rice", "pulao"], karahi: ["karahi"],
  paratha: ["paratha", "paratha roll"], sandwich: ["sandwich", "sandwiches", "sub", "panini"], fries: ["fries", "chips"],
  roll: ["roll", "wrap", "taco"], bbq: ["bbq", "barbecue", "kebab", "kabab", "seekh", "tikka"], wings: ["wings", "wing"],
  nuggets: ["nuggets", "nugget"], soup: ["soup"],
  spicy: ["spicy", "hot", "chilli", "chili", "mirch", "peri peri", "peri-peri", "jalapeno"],
  sweet: ["sweet", "meetha", "chocolate", "caramel", "syrup", "sugar"], salty: ["salty"], sour: ["sour"],
  cheese: ["cheese", "cheesy", "mozzarella", "cheddar"], creamy: ["creamy", "cream", "alfredo", "white sauce"],
  smoky: ["smoky", "smoked"], tangy: ["tangy", "sauce", "lemon"], savory: ["savory", "savoury", "umami"],
  crispy: ["crispy", "crunchy", "zinger"], crunchy: ["crunchy", "crisp"], soft: ["soft"], juicy: ["juicy"], grilled: ["grilled", "grill"], fried: ["fried", "fry"],
  breakfast: ["breakfast", "nashta", "omelette", "omelet"], lunch: ["lunch"], evening: ["evening", "tea time"], dinner: ["dinner"], late_night: ["late night", "midnight"], snack: ["snack", "fries", "wings", "nuggets"],
  dessert: ["dessert", "meetha", "cake", "brownie", "lava", "ice cream", "icecream", "mithai"],
  "tea-coffee": ["tea", "chai", "coffee", "cappuccino", "latte"], drinks: ["drink", "juice", "shake", "beverage", "soda", "cola", "lassi"],
  desi: ["desi", "pakistani", "indian", "masala", "tikka", "karahi", "biryani", "paratha", "nashta"],
  "fast-food": ["fast food", "combo", "loaded", "zinger"], bakery: ["bakery", "bread", "bun", "pastry"],
  vegetarian: ["vegetarian", "veggie", "vegetable", "veg"], healthy: ["healthy", "low calorie", "high protein", "whole grain"],
  family: ["family", "family deal", "party"], budget: ["budget", "value", "economy"], premium: ["premium", "special", "signature"],
};

const STORED_TAG_FEATURES: Readonly<Record<DiscoveryTag, readonly FoodFeature[]>> = {
  spicy: ["spicy"], sweet: ["sweet"], vegetarian: ["vegetarian"], desi: ["desi"], breakfast: ["breakfast"],
  burgers: ["burger", "fast-food"], pizza: ["pizza"], bbq: ["bbq", "desi"], desserts: ["dessert", "sweet"],
  "tea-coffee": ["tea-coffee"], drinks: ["drinks"],
};

/** Small curated adjacency list; values are deliberately weaker than direct matches. */
export const FOOD_FEATURE_RELATIONS: Readonly<Partial<Record<FoodFeature, Readonly<Partial<Record<FoodFeature, number>>>>>> = {
  cheese: { creamy: 0.35, pasta: 0.15, pizza: 0.15 },
  chicken: { grilled: 0.15, crispy: 0.15, burger: 0.1 },
  spicy: { tangy: 0.12 },
  pasta: { creamy: 0.25, cheese: 0.2 },
  burger: { fries: 0.12, beef: 0.1 },
  pizza: { cheese: 0.2, spicy: 0.1 },
  crispy: { crunchy: 0.25, fried: 0.2 },
  mutton: { desi: 0.15 },
  fish: { grilled: 0.12 },
};

export const FOOD_VECTOR_SOURCE_WEIGHTS = {
  explicitTag: 1,
  category: 0.8,
  title: 0.75,
  description: 0.4,
  variant: 0.3,
  addOn: 0.3,
  restaurant: 0.15,
} as const;

function normalizedText(value: string): string {
  return ` ${value.toLocaleLowerCase("en").normalize("NFKC").replace(/[’']/g, "").replace(/[^\p{L}\p{N}]+/gu, " ").trim()} `;
}

export function foodFeaturesFromText(...values: Array<string | null | undefined>): FoodFeature[] {
  const text = normalizedText(values.filter(Boolean).join(" "));
  return FOOD_FEATURES.filter((feature) => patterns[feature].some((pattern) => text.includes(normalizedText(pattern))));
}

export function foodFeaturesFromStoredTags(tags: readonly string[]): FoodFeature[] {
  const features = new Set<FoodFeature>();
  for (const tag of tags) for (const feature of STORED_TAG_FEATURES[tag as DiscoveryTag] ?? []) features.add(feature);
  return [...features];
}

export function foodFeatureLabel(feature: FoodFeature): string {
  const labels: Partial<Record<FoodFeature, string>> = {
    "fast-food": "fast food", "tea-coffee": "tea and coffee", bbq: "BBQ", cheese: "cheesy food", desi: "desi food",
  };
  return labels[feature] ?? feature;
}

export type FoodTasteSources = {
  explicitTags?: readonly string[];
  category?: string | null;
  title?: string | null;
  description?: string | null;
  variants?: readonly string[];
  addOns?: readonly string[];
  restaurant?: readonly string[];
};

/** Builds a deterministic normalized vector; price and item identity are intentionally absent. */
export function foodTasteVector(sources: FoodTasteSources): number[] {
  const weights = Array.from({ length: FOOD_VECTOR_DIMENSIONS }, () => 0);
  const add = (features: readonly FoodFeature[], weight: number) => {
    for (const feature of features) {
      const index = FOOD_FEATURES.indexOf(feature);
      if (index >= 0) weights[index] = Math.min(2, (weights[index] ?? 0) + weight);
    }
  };
  add(foodFeaturesFromStoredTags(sources.explicitTags ?? []), FOOD_VECTOR_SOURCE_WEIGHTS.explicitTag);
  add(foodFeaturesFromText(sources.category), FOOD_VECTOR_SOURCE_WEIGHTS.category);
  add(foodFeaturesFromText(sources.title), FOOD_VECTOR_SOURCE_WEIGHTS.title);
  add(foodFeaturesFromText(sources.description), FOOD_VECTOR_SOURCE_WEIGHTS.description);
  add(foodFeaturesFromText(...(sources.variants ?? [])), FOOD_VECTOR_SOURCE_WEIGHTS.variant);
  add(foodFeaturesFromText(...(sources.addOns ?? [])), FOOD_VECTOR_SOURCE_WEIGHTS.addOn);
  add(foodFeaturesFromText(...(sources.restaurant ?? [])), FOOD_VECTOR_SOURCE_WEIGHTS.restaurant);

  const direct = [...weights];
  for (const [source, related] of Object.entries(FOOD_FEATURE_RELATIONS) as Array<[FoodFeature, Partial<Record<FoodFeature, number>>]>) {
    const sourceWeight = direct[FOOD_FEATURES.indexOf(source)] ?? 0;
    for (const [target, ratio] of Object.entries(related) as Array<[FoodFeature, number]>) {
      const index = FOOD_FEATURES.indexOf(target);
      if (index >= 0) weights[index] = Math.min(2, (weights[index] ?? 0) + sourceWeight * ratio);
    }
  }
  const norm = Math.sqrt(weights.reduce((sum, value) => sum + value * value, 0));
  return norm > 0 ? weights.map((value) => value / norm) : weights;
}

export function foodTasteVectorFromText(value: string): number[] {
  return foodTasteVector({ title: value });
}
