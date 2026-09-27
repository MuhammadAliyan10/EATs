import "dotenv/config";
import { db } from "../database/db";
import { platformAdmins } from "../database/schema";

async function main() {
  const admins = await db.select().from(platformAdmins);
  console.log("Platform Admins:");
  console.table(admins.map(a => ({ email: a.email, isActive: a.isActive })));
  process.exit(0);
}

main().catch(err => {
  console.error(err);
  process.exit(1);
});
