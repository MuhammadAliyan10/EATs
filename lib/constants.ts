export const STORE_CONSTANTS = {
  /** Classy Crave tenant UUID — set in RESTAURANT_ID env var after seeding */
  RESTAURANT_ID: process.env.RESTAURANT_ID ?? "",
  DELIVERY_FEE: 50, // Base fee (website orders with zone pricing)
  WHATSAPP_DELIVERY_FEE: 150, // Fixed delivery fee for all WhatsApp orders — single source of truth
  STOREFRONT_URL: process.env.NEXT_PUBLIC_APP_URL || "https://agency-fast.vercel.app", // Website — promoted once per session
  DELIVERY_ZONES: [
    { id: "z1", name: "City Sillanwali", fee: 50 },
    { id: "z2", name: "Zafraabad", fee: 50 },
    { id: "z3", name: "ChanalPura", fee: 50 },
    { id: "z4", name: "Nishatabad", fee: 50 },
    { id: "z5", name: "127 NB", fee: 100 },
    { id: "z6", name: "126 Nb", fee: 100 },
  ],
  CURRENCY: "Rs.",
  STORE_NAME: "Classy Crave",
  WHATSAPP_NUMBER: "923186454647",
  PHONE_NUMBER: "0344 1588883",
  RAW_PHONE_NUMBER: "03441588883",
  ADDRESS: "RGFV+2CV, Model Town Iqbal Colony, Sillanwali, Pakistan",
  INSTAGRAM_URL: "https://www.instagram.com/classycravepk/?hl=en",
  FACEBOOK_URL: "https://www.facebook.com/profile.php?id=61564278127567&utm_source=ig&utm_medium=social&utm_content=link_in_bio",
};
