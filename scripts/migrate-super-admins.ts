import "dotenv/config";
import { db } from "../database/db";
import { users, platformAdmins } from "../database/schema";
import { eq, isNull, and } from "drizzle-orm";

async function main() {
  console.log("Migrating super-admins...");

  const oldAdmins = await db.query.users.findMany({
    where: and(eq(users.role, "admin"), isNull(users.restaurantId)),
  });

  if (oldAdmins.length === 0) {
    console.log("No legacy super-admins found.");
    process.exit(0);
  }

  for (const admin of oldAdmins) {
    if (!admin.email || !admin.passwordHash) continue;

    console.log(`Migrating: ${admin.email}`);
    
    // Insert into platform_admins
    await db.insert(platformAdmins).values({
      name: admin.name,
      email: admin.email,
      passwordHash: admin.passwordHash,
      isActive: admin.isActive ?? true,
      sessionVersion: admin.sessionVersion,
      createdAt: admin.createdAt ?? new Date(),
      updatedAt: admin.updatedAt ?? new Date(),
    });

    // Delete from users
    await db.delete(users).where(eq(users.id, admin.id));
  }

  console.log("Migration complete!");
  process.exit(0);
}

main().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
