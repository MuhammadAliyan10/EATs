import "dotenv/config";
import { drizzle } from "drizzle-orm/neon-http";
import { neon } from "@neondatabase/serverless";
import { deals } from "../database/schema";

const sql = neon(process.env.DATABASE_URL!);
const db = drizzle(sql);

async function main() {
  const allDeals = await db.select().from(deals);
  console.log("Found deals:", allDeals.length);
  for (const deal of allDeals) {
    console.log(`- ${deal.id} | Name: ${deal.name} | Active: ${deal.isActive} | Archived: ${deal.isArchived} | Restaurant: ${deal.restaurantId}`);
  }
}

main().catch(console.error);
