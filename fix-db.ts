import { db } from "./database/db";
import { users, restaurants } from "./database/schema";
import { eq, isNull, and, ne } from "drizzle-orm";

async function run() {
  const allNull = await db.query.users.findMany({
    where: isNull(users.restaurantId)
  });
  console.log("Users with null restaurantId:");
  console.log(allNull.map(u => ({ id: u.id, name: u.name, email: u.email, phone: u.phone, role: u.role })));

  const classyCrave = await db.query.restaurants.findFirst({
    where: eq(restaurants.slug, "classy-crave")
  });
  if (!classyCrave) {
    console.log("Classy Crave not found");
    return;
  }
  
  // Update everyone EXCEPT aliyannadeem10@gmail.com
  for (const u of allNull) {
    if (u.email === 'aliyannadeem10@gmail.com') continue;
    await db.update(users).set({ restaurantId: classyCrave.id }).where(eq(users.id, u.id));
    console.log(`Updated ${u.name} to Classy Crave`);
  }
  process.exit(0);
}
run();
