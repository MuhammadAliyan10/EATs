import "dotenv/config";
import { Pool } from "@neondatabase/serverless";
import { and, eq, inArray } from "drizzle-orm";
import { drizzle } from "drizzle-orm/neon-serverless";
import * as schema from "../database/schema";
import { DEFAULT_PAYMENT_OPTIONS } from "../lib/validations/restaurant-profile";
import { businessHoursSchema } from "../lib/store-hours";
import { DEFAULT_RBAC_MATRIX, type RBACMatrix } from "../lib/auth/rbac";
import { hashPassword } from "../lib/auth/password";
import { createTableQrToken } from "../lib/storefront/table-qr-token-core";
import { assertDemoDatabaseIdentity, assertDemoTargetEnvironment } from "./demo-data-safety";

const RESTAURANT_ID = "d3000000-0000-4000-8000-000000000001";
const TABLE_CATEGORY_ID = "d3000000-0000-4000-8000-000000000002";
const CUSTOMER_ID = "d3000000-0000-4000-8000-000000000003";
const ACCOUNT_ADDRESS_ID = "d3000000-0000-4000-8000-000000000004";

const IDS = {
  users: {
    admin: "d3000000-0000-4000-8000-000000000010",
    manager: "d3000000-0000-4000-8000-000000000011",
    kitchen: "d3000000-0000-4000-8000-000000000012",
    rider1: "d3000000-0000-4000-8000-000000000013",
    rider2: "d3000000-0000-4000-8000-000000000014",
    rider3: "d3000000-0000-4000-8000-000000000015",
    waiter1: "d3000000-0000-4000-8000-000000000016",
    waiter2: "d3000000-0000-4000-8000-000000000017",
  },
  categories: {
    burgers: "d3000000-0000-4000-8000-000000000020",
    pizza: "d3000000-0000-4000-8000-000000000021",
    drinks: "d3000000-0000-4000-8000-000000000022",
    desserts: "d3000000-0000-4000-8000-000000000023",
  },
  items: {
    zinger: "d3000000-0000-4000-8000-000000000030",
    tower: "d3000000-0000-4000-8000-000000000031",
    pizza: "d3000000-0000-4000-8000-000000000032",
    pepsi: "d3000000-0000-4000-8000-000000000033",
    cola: "d3000000-0000-4000-8000-000000000034",
    lavaCake: "d3000000-0000-4000-8000-000000000035",
    inactiveWings: "d3000000-0000-4000-8000-000000000036",
    fries: "d3000000-0000-4000-8000-000000000037",
  },
  variants: {
    towerSingle: "d3000000-0000-4000-8000-000000000040",
    towerDouble: "d3000000-0000-4000-8000-000000000041",
    pizzaSmall: "d3000000-0000-4000-8000-000000000042",
    pizzaMedium: "d3000000-0000-4000-8000-000000000043",
    pizzaLarge: "d3000000-0000-4000-8000-000000000044",
    pepsiRegular: "d3000000-0000-4000-8000-000000000045",
    pepsi500: "d3000000-0000-4000-8000-000000000046",
    pepsi1L: "d3000000-0000-4000-8000-000000000047",
    pepsi15L: "d3000000-0000-4000-8000-000000000048",
    colaRegular: "d3000000-0000-4000-8000-000000000049",
    cola500: "d3000000-0000-4000-8000-000000000050",
    cola1L: "d3000000-0000-4000-8000-000000000051",
    cola15L: "d3000000-0000-4000-8000-000000000052",
  },
  addOns: {
    cheese: "d3000000-0000-4000-8000-000000000060",
    extraPatty: "d3000000-0000-4000-8000-000000000061",
    dip: "d3000000-0000-4000-8000-000000000062",
  },
  deals: {
    solo: "d3000000-0000-4000-8000-000000000070",
    couple: "d3000000-0000-4000-8000-000000000071",
    family: "d3000000-0000-4000-8000-000000000072",
  },
  slots: {
    soloBurger: "d3000000-0000-4000-8000-000000000080",
    soloFries: "d3000000-0000-4000-8000-000000000081",
    soloDrink: "d3000000-0000-4000-8000-000000000082",
    coupleBurger: "d3000000-0000-4000-8000-000000000083",
    couplePizza: "d3000000-0000-4000-8000-000000000084",
    coupleDrink: "d3000000-0000-4000-8000-000000000085",
    familyBurger: "d3000000-0000-4000-8000-000000000086",
    familyPizza: "d3000000-0000-4000-8000-000000000087",
    familyDrink: "d3000000-0000-4000-8000-000000000088",
  },
  tables: {
    table1: "d3000000-0000-4000-8000-000000000090",
    table2: "d3000000-0000-4000-8000-000000000091",
    table3: "d3000000-0000-4000-8000-000000000092",
    table4: "d3000000-0000-4000-8000-000000000093",
    table5: "d3000000-0000-4000-8000-000000000094",
  },
  shiftId: "d3000000-0000-4000-8000-000000000100",
} as const;

const demoPassword = "12345678";
const demoPhoneByRole = {
  admin: "03026767421",
  manager: "03026767422",
  kitchen: "03026767423",
  rider1: "03026767424",
  rider2: "03026767425",
  rider3: "03026767426",
  waiter1: "03026767427",
  waiter2: "03026767429",
} as const;

const daysOpen = { enabled: true, opensAt: "09:00", closesAt: "23:00" };
const businessHours = businessHoursSchema.parse({
  enabled: true,
  timeZone: "Asia/Karachi",
  days: { sun: daysOpen, mon: daysOpen, tue: daysOpen, wed: daysOpen, thu: daysOpen, fri: daysOpen, sat: daysOpen },
  closedDates: [],
});

const managerPermissions: RBACMatrix = {
  ...DEFAULT_RBAC_MATRIX,
  menu: { read: true, create: true, update: true, delete: false },
  orders: { read: true, create: true, update: true, delete: false },
  inventory: { read: true, create: true, update: true, delete: false },
  staff: { read: true, create: false, update: false, delete: false },
};

const seededRestaurantName = "Demo";
const demoMenuItemIds = new Set<string>(Object.values(IDS.items));
const demoDealIds = new Set<string>(Object.values(IDS.deals));

function assertSafeOwnership(existingId: string | undefined, expectedId: string, description: string): void {
  if (existingId && existingId !== expectedId) throw new Error(`${description} already exists but is not owned by this demo dataset; refusing to reuse it.`);
}

async function seed() {
  const target = assertDemoTargetEnvironment(process.env, "seed");
  const pool = new Pool({ connectionString: target.databaseUrl, max: 1, connectionTimeoutMillis: 10_000 });
  try {
    await assertDemoDatabaseIdentity(pool, target, process.env);
    const db = drizzle({ client: pool, schema });
    const dryRun = process.argv.includes("--dry-run");

    const city = await db.query.cities.findFirst({ where: and(eq(schema.cities.name, "Sillanwali"), eq(schema.cities.isActive, true)) });
    if (!city) throw new Error("The shared active Sillanwali city is required. Create/activate it through Platform → Cities first; demo seeding never mutates shared city data.");

    const [restaurantById, restaurantBySlug] = await Promise.all([
      db.query.restaurants.findFirst({ columns: { id: true, name: true, slug: true }, where: eq(schema.restaurants.id, RESTAURANT_ID) }),
      db.query.restaurants.findFirst({ columns: { id: true }, where: eq(schema.restaurants.slug, "demo-restaurant") }),
    ]);
    assertSafeOwnership(restaurantById?.id, RESTAURANT_ID, "Demo restaurant ID");
    assertSafeOwnership(restaurantBySlug?.id, RESTAURANT_ID, "Demo restaurant slug");
    if (restaurantById && (restaurantById.name !== seededRestaurantName || restaurantById.slug !== "demo-restaurant")) {
      throw new Error("The reserved Demo restaurant ID belongs to a differently named tenant; refusing to update it.");
    }

    const staffAccounts = [
      { key: "admin", id: IDS.users.admin, name: "Demo Admin", email: "admin@demo.com", phone: demoPhoneByRole.admin, role: "admin" as const },
      { key: "manager", id: IDS.users.manager, name: "Demo Manager", email: "manager@demo.com", phone: demoPhoneByRole.manager, role: "manager" as const },
      { key: "kitchen", id: IDS.users.kitchen, name: "Demo Kitchen", email: "kitchen@demo.com", phone: demoPhoneByRole.kitchen, role: "kitchen" as const },
      { key: "rider1", id: IDS.users.rider1, name: "Demo Rider 1", email: "rider1@demo.com", phone: demoPhoneByRole.rider1, role: "rider" as const },
      { key: "rider2", id: IDS.users.rider2, name: "Demo Rider 2", email: "rider2@demo.com", phone: demoPhoneByRole.rider2, role: "rider" as const },
      { key: "rider3", id: IDS.users.rider3, name: "Demo Rider 3", email: "rider3@demo.com", phone: demoPhoneByRole.rider3, role: "rider" as const },
      { key: "waiter1", id: IDS.users.waiter1, name: "Demo Waiter 1", email: "waiter1@demo.com", phone: demoPhoneByRole.waiter1, role: "waiter" as const },
      { key: "waiter2", id: IDS.users.waiter2, name: "Demo Waiter 2", email: "waiter2@demo.com", phone: demoPhoneByRole.waiter2, role: "waiter" as const },
    ];
    const identities = staffAccounts.flatMap((account) => [
      db.query.users.findFirst({ columns: { id: true, restaurantId: true, email: true, phone: true }, where: eq(schema.users.id, account.id) }),
      db.query.users.findFirst({ columns: { id: true, restaurantId: true, email: true, phone: true }, where: eq(schema.users.email, account.email) }),
      db.query.users.findFirst({ columns: { id: true, restaurantId: true, email: true, phone: true }, where: eq(schema.users.phone, account.phone) }),
    ]);
    const existingIdentities = await Promise.all(identities);
    for (let index = 0; index < staffAccounts.length; index++) {
      const account = staffAccounts[index];
      const byId = existingIdentities[index * 3];
      const byEmail = existingIdentities[index * 3 + 1];
      const byPhone = existingIdentities[index * 3 + 2];
      assertSafeOwnership(byId?.id, account.id, `${account.role} account`);
      assertSafeOwnership(byEmail?.id, account.id, `${account.email}`);
      assertSafeOwnership(byPhone?.id, account.id, `${account.phone}`);
      if (byId && byId.restaurantId !== RESTAURANT_ID) throw new Error(`${account.email} exists outside the Demo tenant; refusing to update it.`);
      if (byId && (byId.email !== account.email || byId.phone !== account.phone)) {
        throw new Error(`Reserved Demo account ${account.id} no longer matches its expected email and phone; refusing to overwrite it.`);
      }
    }

    const customerById = await db.query.customerAccounts.findFirst({ columns: { id: true, phone: true }, where: eq(schema.customerAccounts.id, CUSTOMER_ID) });
    const customerByPhone = await db.query.customerAccounts.findFirst({ columns: { id: true }, where: eq(schema.customerAccounts.phone, "03026767428") });
    assertSafeOwnership(customerById?.id, CUSTOMER_ID, "Demo customer account ID");
    assertSafeOwnership(customerByPhone?.id, CUSTOMER_ID, "Demo customer phone");
    if (customerById && customerById.phone !== "03026767428") throw new Error("Reserved Demo customer ID no longer matches the expected test phone; refusing to overwrite it.");

    const [addressOwner, tableCategoryOwner, existingTables, existingCategories, existingItems, existingVariants, existingAddOns, existingDeals, existingSlots, existingShift] = await Promise.all([
      db.query.customerAddresses.findFirst({ columns: { customerAccountId: true }, where: eq(schema.customerAddresses.id, ACCOUNT_ADDRESS_ID) }),
      db.query.restaurantTableCategories.findFirst({ columns: { restaurantId: true }, where: eq(schema.restaurantTableCategories.id, TABLE_CATEGORY_ID) }),
      db.select({ id: schema.restaurantTables.id, restaurantId: schema.restaurantTables.restaurantId }).from(schema.restaurantTables).where(inArray(schema.restaurantTables.id, Object.values(IDS.tables))),
      db.select({ id: schema.categories.id, restaurantId: schema.categories.restaurantId }).from(schema.categories).where(inArray(schema.categories.id, Object.values(IDS.categories))),
      db.select({ id: schema.menuItems.id, restaurantId: schema.menuItems.restaurantId }).from(schema.menuItems).where(inArray(schema.menuItems.id, Object.values(IDS.items))),
      db.select({ id: schema.itemVariants.id, menuItemId: schema.itemVariants.menuItemId }).from(schema.itemVariants).where(inArray(schema.itemVariants.id, Object.values(IDS.variants))),
      db.select({ id: schema.itemAddOns.id, menuItemId: schema.itemAddOns.menuItemId }).from(schema.itemAddOns).where(inArray(schema.itemAddOns.id, Object.values(IDS.addOns))),
      db.select({ id: schema.deals.id, restaurantId: schema.deals.restaurantId }).from(schema.deals).where(inArray(schema.deals.id, Object.values(IDS.deals))),
      db.select({ id: schema.dealSlots.id, dealId: schema.dealSlots.dealId }).from(schema.dealSlots).where(inArray(schema.dealSlots.id, Object.values(IDS.slots))),
      db.query.registerShifts.findFirst({ columns: { restaurantId: true }, where: eq(schema.registerShifts.id, IDS.shiftId) }),
    ]);
    if (addressOwner && addressOwner.customerAccountId !== CUSTOMER_ID) throw new Error("Reserved Demo address ID belongs to another customer; refusing to overwrite it.");
    if (tableCategoryOwner && tableCategoryOwner.restaurantId !== RESTAURANT_ID) throw new Error("Reserved Demo table-category ID belongs to another restaurant; refusing to overwrite it.");
    if (existingTables.some((row) => row.restaurantId !== RESTAURANT_ID)) throw new Error("A reserved Demo table ID belongs to another restaurant; refusing to overwrite it.");
    if (existingCategories.some((row) => row.restaurantId !== RESTAURANT_ID)) throw new Error("A reserved Demo category ID belongs to another restaurant; refusing to overwrite it.");
    if (existingItems.some((row) => row.restaurantId !== RESTAURANT_ID)) throw new Error("A reserved Demo menu-item ID belongs to another restaurant; refusing to overwrite it.");
    if (existingVariants.some((row) => !demoMenuItemIds.has(row.menuItemId))) throw new Error("A reserved Demo variant ID belongs to a non-demo menu item; refusing to overwrite it.");
    if (existingAddOns.some((row) => !demoMenuItemIds.has(row.menuItemId))) throw new Error("A reserved Demo add-on ID belongs to a non-demo menu item; refusing to overwrite it.");
    if (existingDeals.some((row) => row.restaurantId !== RESTAURANT_ID)) throw new Error("A reserved Demo deal ID belongs to another restaurant; refusing to overwrite it.");
    if (existingSlots.some((row) => !demoDealIds.has(row.dealId))) throw new Error("A reserved Demo deal-slot ID belongs to a non-demo deal; refusing to overwrite it.");
    if (existingShift && existingShift.restaurantId !== RESTAURANT_ID) throw new Error("Reserved Demo register-shift ID belongs to another restaurant; refusing to overwrite it.");

    const [zingerBySlug, towerBySlug, pizzaBySlug, pepsiBySlug, colaBySlug, cakeBySlug, wingsBySlug, friesBySlug] = await Promise.all([
      "demo-zinger-burger", "demo-tower-burger", "demo-chicken-pizza", "demo-pepsi",
      "demo-coca-cola", "demo-chocolate-lava-cake", "demo-spicy-wings-unavailable", "demo-seasoned-fries",
    ].map((slug) => db.query.menuItems.findFirst({ columns: { id: true }, where: eq(schema.menuItems.slug, slug) })));
    const itemSlugChecks = [
      [zingerBySlug, IDS.items.zinger], [towerBySlug, IDS.items.tower], [pizzaBySlug, IDS.items.pizza],
      [pepsiBySlug, IDS.items.pepsi], [colaBySlug, IDS.items.cola], [cakeBySlug, IDS.items.lavaCake],
      [wingsBySlug, IDS.items.inactiveWings], [friesBySlug, IDS.items.fries],
    ] as const;
    for (const [row, expectedId] of itemSlugChecks) assertSafeOwnership(row?.id, expectedId, "A reserved demo menu item slug");

    const taxonomy = await db.select({ slug: schema.discoveryTags.slug }).from(schema.discoveryTags)
      .where(inArray(schema.discoveryTags.slug, ["spicy", "burgers", "pizza"]));
    if (taxonomy.length !== 3) throw new Error("Shared discovery tags spicy, burgers, and pizza must exist. Demo seeding will not create or remove global taxonomy.");

    const staffHashes = await Promise.all(staffAccounts.map(() => hashPassword(demoPassword)));
    const customerHash = await hashPassword(demoPassword);
    const operation = async (tx: Parameters<Parameters<typeof db.transaction>[0]>[0]) => {
      await tx.insert(schema.restaurants).values({
        id: RESTAURANT_ID,
        name: seededRestaurantName,
        slug: "demo-restaurant",
        latitude: "31.8175000",
        longitude: "73.2500000",
        citySlug: city.slug,
        isActive: true,
        contactName: "Demo Owner",
        contactPhone: "03026767421",
        phoneNumber: "03026767421",
        contactEmail: "admin@demo.com",
        commissionRate: "0.00",
        fixedFeePerOrder: 0,
        currentBalance: 0,
        subscriptionTier: "starter",
        themeColor: "#E94F37",
        headline: "Demo data for Eats manual testing",
        description: "Isolated development restaurant. All records are disposable test data.",
        location: "Model Town, Sillanwali, Pakistan",
        discoveryKeywords: ["demo", "test-restaurant"],
        features: { whatsapp: true, qr: true, delivery: true, pickup: true, dineIn: true, onlineStore: true },
        paymentOptions: DEFAULT_PAYMENT_OPTIONS,
      }).onConflictDoUpdate({ target: schema.restaurants.id, set: {
        name: seededRestaurantName, slug: "demo-restaurant", citySlug: city.slug, isActive: true,
        contactName: "Demo Owner", contactPhone: "03026767421", phoneNumber: "03026767421",
        contactEmail: "admin@demo.com", themeColor: "#E94F37", headline: "Demo data for Eats manual testing",
        description: "Isolated development restaurant. All records are disposable test data.",
        location: "Model Town, Sillanwali, Pakistan", discoveryKeywords: ["demo", "test-restaurant"],
        features: { whatsapp: true, qr: true, delivery: true, pickup: true, dineIn: true, onlineStore: true },
        paymentOptions: DEFAULT_PAYMENT_OPTIONS,
      } });

      for (const [index, account] of staffAccounts.entries()) {
        await tx.insert(schema.users).values({
          id: account.id, restaurantId: RESTAURANT_ID, name: account.name, email: account.email,
          phone: account.phone, role: account.role, passwordHash: staffHashes[index],
          isActive: true, sessionVersion: 1,
        }).onConflictDoUpdate({ target: schema.users.id, set: {
          restaurantId: RESTAURANT_ID, name: account.name, email: account.email, phone: account.phone,
          role: account.role, passwordHash: staffHashes[index], isActive: true,
        } });
      }

      await tx.insert(schema.staffPermissions).values({
        id: "d3000000-0000-4000-8000-000000000018", userId: IDS.users.manager,
        permissions: managerPermissions, maxDiscountPercentage: 20,
      }).onConflictDoUpdate({ target: schema.staffPermissions.userId, set: { permissions: managerPermissions, maxDiscountPercentage: 20, updatedAt: new Date() } });

      for (const userId of [IDS.users.rider1, IDS.users.rider2, IDS.users.rider3]) {
        const profileId = userId === IDS.users.rider1 ? "d3000000-0000-4000-8000-000000000019" : userId === IDS.users.rider2 ? "d3000000-0000-4000-8000-00000000001a" : "d3000000-0000-4000-8000-00000000001b";
        await tx.insert(schema.riderProfiles).values({ id: profileId, userId, vehicleType: "bike", status: "available" })
          .onConflictDoUpdate({ target: schema.riderProfiles.userId, set: { vehicleType: "bike", status: "available" } });
      }

      await tx.insert(schema.customerAccounts).values({
        id: CUSTOMER_ID, fullName: "Demo", phone: "03026767428", passwordHash: customerHash,
        phoneVerifiedAt: new Date(), status: "active", homeCityId: city.id, sessionVersion: 1,
      }).onConflictDoUpdate({ target: schema.customerAccounts.id, set: {
          fullName: "Demo", phone: "03026767428", passwordHash: customerHash, phoneVerifiedAt: new Date(),
        status: "active", homeCityId: city.id, updatedAt: new Date(),
      } });

      await tx.insert(schema.customerAddresses).values({
        id: ACCOUNT_ADDRESS_ID, customerAccountId: CUSTOMER_ID, label: "Home",
        address: "House 12, Model Town, Sillanwali", citySlug: city.slug,
        instructions: "Demo testing address", isDefault: true,
      }).onConflictDoUpdate({ target: schema.customerAddresses.id, set: {
        customerAccountId: CUSTOMER_ID, label: "Home", address: "House 12, Model Town, Sillanwali",
        citySlug: city.slug, instructions: "Demo testing address", isDefault: true,
      } });
      for (const tagSlug of ["spicy", "burgers", "pizza"] as const) {
        await tx.insert(schema.customerExplicitInterests).values({ customerAccountId: CUSTOMER_ID, tagSlug }).onConflictDoNothing();
      }

      const categoryRows = [
        { id: IDS.categories.burgers, name: "Burgers", slug: "burgers", sortOrder: 1 },
        { id: IDS.categories.pizza, name: "Pizza", slug: "pizza", sortOrder: 2 },
        { id: IDS.categories.drinks, name: "Drinks", slug: "drinks", sortOrder: 3 },
        { id: IDS.categories.desserts, name: "Desserts", slug: "desserts", sortOrder: 4 },
      ];
      for (const category of categoryRows) {
        await tx.insert(schema.categories).values({ ...category, restaurantId: RESTAURANT_ID, isActive: true, isArchived: false })
          .onConflictDoUpdate({ target: schema.categories.id, set: { ...category, restaurantId: RESTAURANT_ID, isActive: true, isArchived: false } });
      }

      const menuRows = [
        { id: IDS.items.zinger, categoryId: IDS.categories.burgers, name: "Zinger Burger", slug: "demo-zinger-burger", description: "Crispy chicken fillet, lettuce and house sauce.", basePrice: 390, isAvailable: true, isFeatured: true, tags: { isSpicy: false, isPopular: true } },
        { id: IDS.items.tower, categoryId: IDS.categories.burgers, name: "Tower Burger", slug: "demo-tower-burger", description: "A stacked burger with a choice of patty size.", basePrice: 550, isAvailable: true, isFeatured: false, tags: { isPopular: true } },
        { id: IDS.items.pizza, categoryId: IDS.categories.pizza, name: "Chicken Pizza", slug: "demo-chicken-pizza", description: "Chicken, mozzarella and house tomato sauce.", basePrice: 700, isAvailable: true, isFeatured: true, tags: { isPopular: true } },
        { id: IDS.items.pepsi, categoryId: IDS.categories.drinks, name: "Pepsi", slug: "demo-pepsi", description: "Chilled Pepsi in your preferred size.", basePrice: 100, isAvailable: true, isFeatured: false, tags: { isDrink: true } },
        { id: IDS.items.cola, categoryId: IDS.categories.drinks, name: "Coca-Cola", slug: "demo-coca-cola", description: "Chilled Coca-Cola in your preferred size.", basePrice: 100, isAvailable: true, isFeatured: false, tags: { isDrink: true } },
        { id: IDS.items.lavaCake, categoryId: IDS.categories.desserts, name: "Chocolate Lava Cake", slug: "demo-chocolate-lava-cake", description: "Warm chocolate cake with a molten center.", basePrice: 350, isAvailable: true, isFeatured: false, tags: { isSweet: true } },
        { id: IDS.items.inactiveWings, categoryId: IDS.categories.burgers, name: "Spicy Wings (Unavailable)", slug: "demo-spicy-wings-unavailable", description: "An inactive item for availability testing.", basePrice: 450, isAvailable: false, isFeatured: false, tags: { isSpicy: true } },
        { id: IDS.items.fries, categoryId: IDS.categories.burgers, name: "Seasoned Fries", slug: "demo-seasoned-fries", description: "Golden fries with house seasoning.", basePrice: 180, isAvailable: true, isFeatured: false, tags: {} },
      ];
      for (const item of menuRows) {
        await tx.insert(schema.menuItems).values({ ...item, restaurantId: RESTAURANT_ID, isArchived: false })
          .onConflictDoUpdate({ target: schema.menuItems.id, set: { ...item, restaurantId: RESTAURANT_ID, isArchived: false } });
      }
      await tx.insert(schema.restaurantDiscoveryTags).values([
        { restaurantId: RESTAURANT_ID, tagSlug: "burgers" },
        { restaurantId: RESTAURANT_ID, tagSlug: "pizza" },
        { restaurantId: RESTAURANT_ID, tagSlug: "spicy" },
      ]).onConflictDoNothing();
      await tx.insert(schema.menuItemDiscoveryTags).values([
        { menuItemId: IDS.items.zinger, tagSlug: "burgers" },
        { menuItemId: IDS.items.tower, tagSlug: "burgers" },
        { menuItemId: IDS.items.pizza, tagSlug: "pizza" },
        { menuItemId: IDS.items.inactiveWings, tagSlug: "spicy" },
      ]).onConflictDoNothing();
      await tx.insert(schema.customerFavoriteRestaurants).values({ customerAccountId: CUSTOMER_ID, restaurantId: RESTAURANT_ID }).onConflictDoNothing();
      await tx.insert(schema.customerFavoriteItems).values({ customerAccountId: CUSTOMER_ID, menuItemId: IDS.items.zinger }).onConflictDoNothing();

      const variants = [
        [IDS.variants.towerSingle, IDS.items.tower, "Single", 550], [IDS.variants.towerDouble, IDS.items.tower, "Double", 800],
        [IDS.variants.pizzaSmall, IDS.items.pizza, "Small", 700], [IDS.variants.pizzaMedium, IDS.items.pizza, "Medium", 1200], [IDS.variants.pizzaLarge, IDS.items.pizza, "Large", 1750],
        [IDS.variants.pepsiRegular, IDS.items.pepsi, "NR", 100], [IDS.variants.pepsi500, IDS.items.pepsi, "500ml", 140], [IDS.variants.pepsi1L, IDS.items.pepsi, "1L", 200], [IDS.variants.pepsi15L, IDS.items.pepsi, "1.5L", 260],
        [IDS.variants.colaRegular, IDS.items.cola, "NR", 100], [IDS.variants.cola500, IDS.items.cola, "500ml", 140], [IDS.variants.cola1L, IDS.items.cola, "1L", 200], [IDS.variants.cola15L, IDS.items.cola, "1.5L", 260],
      ] as const;
      for (const [id, menuItemId, name, price] of variants) {
        await tx.insert(schema.itemVariants).values({ id, menuItemId, name, price, isAvailable: true, isArchived: false })
          .onConflictDoUpdate({ target: schema.itemVariants.id, set: { menuItemId, name, price, isAvailable: true, isArchived: false } });
      }
      const addOns = [
        [IDS.addOns.cheese, IDS.items.tower, "Extra Cheese", 60],
        [IDS.addOns.extraPatty, IDS.items.tower, "Extra Patty", 180],
        [IDS.addOns.dip, IDS.items.fries, "Garlic Mayo Dip", 50],
      ] as const;
      for (const [id, menuItemId, name, price] of addOns) {
        await tx.insert(schema.itemAddOns).values({ id, menuItemId, name, price, isAvailable: true, isArchived: false })
          .onConflictDoUpdate({ target: schema.itemAddOns.id, set: { menuItemId, name, price, isAvailable: true, isArchived: false } });
      }

      const dealRows = [
        { id: IDS.deals.solo, name: "Solo Deal", description: "One burger, fries and a regular drink.", originalPrice: 670, dealPrice: 599 },
        { id: IDS.deals.couple, name: "Couple Deal", description: "Two burgers, a small pizza and two drinks.", originalPrice: 1960, dealPrice: 1699 },
        { id: IDS.deals.family, name: "Family Deal", description: "A family bundle with four burgers, a large pizza and a 1.5L drink.", originalPrice: 3970, dealPrice: 3399 },
      ];
      for (const deal of dealRows) {
        await tx.insert(schema.deals).values({ ...deal, restaurantId: RESTAURANT_ID, dealType: "combo", isActive: true, isArchived: false })
          .onConflictDoUpdate({ target: schema.deals.id, set: { ...deal, restaurantId: RESTAURANT_ID, dealType: "combo", isActive: true, isArchived: false } });
      }
      const slots = [
        [IDS.slots.soloBurger, IDS.deals.solo, "Zinger Burger", 1, IDS.items.zinger, null, null],
        [IDS.slots.soloFries, IDS.deals.solo, "Seasoned Fries", 1, IDS.items.fries, null, null],
        [IDS.slots.soloDrink, IDS.deals.solo, "Pepsi", 1, IDS.items.pepsi, null, "NR"],
        [IDS.slots.coupleBurger, IDS.deals.couple, "Zinger Burger", 2, IDS.items.zinger, null, null],
        [IDS.slots.couplePizza, IDS.deals.couple, "Small Chicken Pizza", 1, IDS.items.pizza, null, "Small"],
        [IDS.slots.coupleDrink, IDS.deals.couple, "Pepsi", 2, IDS.items.pepsi, null, "NR"],
        [IDS.slots.familyBurger, IDS.deals.family, "Zinger Burger", 4, IDS.items.zinger, null, null],
        [IDS.slots.familyPizza, IDS.deals.family, "Large Chicken Pizza", 1, IDS.items.pizza, null, "Large"],
        [IDS.slots.familyDrink, IDS.deals.family, "Pepsi 1.5L", 1, IDS.items.pepsi, null, "1.5L"],
      ] as const;
      for (const [id, dealId, slotName, quantity, menuItemId, categoryId, requiredVariantName] of slots) {
        await tx.insert(schema.dealSlots).values({ id, dealId, slotName, quantity, menuItemId, categoryId, requiredVariantName })
          .onConflictDoUpdate({ target: schema.dealSlots.id, set: { dealId, slotName, quantity, menuItemId, categoryId, requiredVariantName } });
      }

      await tx.insert(schema.restaurantTableCategories).values({ id: TABLE_CATEGORY_ID, restaurantId: RESTAURANT_ID, name: "Main Hall" })
        .onConflictDoUpdate({ target: schema.restaurantTableCategories.id, set: { restaurantId: RESTAURANT_ID, name: "Main Hall" } });
      const tableRows = Object.values(IDS.tables).map((id, index) => ({ id, name: `Table ${index + 1}`, capacity: 4, tableZone: "general" as const, hallType: "general" as const }));
      for (const table of tableRows) {
        const prior = await tx.query.restaurantTables.findFirst({ columns: { qrToken: true }, where: eq(schema.restaurantTables.id, table.id) });
        await tx.insert(schema.restaurantTables).values({
          ...table, restaurantId: RESTAURANT_ID, categoryId: TABLE_CATEGORY_ID, isActive: true,
          qrToken: prior?.qrToken ?? createTableQrToken(),
        }).onConflictDoUpdate({ target: schema.restaurantTables.id, set: {
          name: table.name, capacity: table.capacity, tableZone: table.tableZone, hallType: table.hallType,
          restaurantId: RESTAURANT_ID, categoryId: TABLE_CATEGORY_ID, isActive: true,
        } });
      }

      await tx.insert(schema.tenantSettings).values({ restaurantId: RESTAURANT_ID, key: "business_hours", value: JSON.stringify(businessHours) })
        .onConflictDoUpdate({ target: [schema.tenantSettings.restaurantId, schema.tenantSettings.key], set: { value: JSON.stringify(businessHours), updatedAt: new Date() } });
      await tx.insert(schema.tenantSettings).values({ restaurantId: RESTAURANT_ID, key: "is_store_open", value: "true" })
        .onConflictDoUpdate({ target: [schema.tenantSettings.restaurantId, schema.tenantSettings.key], set: { value: "true", updatedAt: new Date() } });

      const [openShift] = await tx.select({ id: schema.registerShifts.id }).from(schema.registerShifts)
        .where(and(eq(schema.registerShifts.restaurantId, RESTAURANT_ID), eq(schema.registerShifts.status, "open")))
        .limit(1);
      if (!openShift || openShift.id === IDS.shiftId) {
        await tx.insert(schema.registerShifts).values({
          id: IDS.shiftId, restaurantId: RESTAURANT_ID, openedById: IDS.users.admin, startingFloat: 5000,
          status: "open", notes: "TEST DATA — seeded demo register shift.",
        }).onConflictDoUpdate({ target: schema.registerShifts.id, set: {
          restaurantId: RESTAURANT_ID, openedById: IDS.users.admin, startingFloat: 5000,
          status: "open", notes: "TEST DATA — seeded demo register shift.",
        } });
      }
    };

    if (dryRun) {
      console.log(`Demo seed dry run passed for verified non-production Neon target ${target.expectedProjectId}/${target.expectedBranchId}; no records changed.`);
      return;
    }
    await db.transaction(operation);
    console.log("Demo dataset seeded successfully in the verified non-production database. Credentials are documented in scripts/README.md; secrets were not printed.");
  } finally {
    await pool.end();
  }
}

seed().catch((error: unknown) => {
  const databaseError = typeof error === "object" && error !== null && ("query" in error || "severity" in error || "code" in error || "cause" in error);
  const message = databaseError ? "A database operation failed; query parameters and credential hashes were suppressed." : error instanceof Error ? error.message : "Unknown error";
  console.error(`Demo seed refused or failed: ${message}`);
  process.exitCode = 1;
});
