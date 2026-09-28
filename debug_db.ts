import { db } from "./database/db";
import { restaurants } from "./database/schema";

async function main() {
  const result = await db.select().from(restaurants);
  console.log(result);
  process.exit(0);
}

main();
