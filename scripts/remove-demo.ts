import "dotenv/config";
import { createHash } from "node:crypto";
import { Pool } from "@neondatabase/serverless";
import { assertDemoDatabaseIdentity, assertDemoTargetEnvironment } from "./demo-data-safety";

const RESTAURANT_ID = "d3000000-0000-4000-8000-000000000001";
const CUSTOMER_ID = "d3000000-0000-4000-8000-000000000003";
const USER_IDS = [
  "d3000000-0000-4000-8000-000000000010",
  "d3000000-0000-4000-8000-000000000011",
  "d3000000-0000-4000-8000-000000000012",
  "d3000000-0000-4000-8000-000000000013",
  "d3000000-0000-4000-8000-000000000014",
  "d3000000-0000-4000-8000-000000000015",
  "d3000000-0000-4000-8000-000000000016",
  "d3000000-0000-4000-8000-000000000017",
];
const TEST_EMAILS = [
  "admin@demo.com", "manager@demo.com", "kitchen@demo.com", "rider1@demo.com",
  "rider2@demo.com", "rider3@demo.com", "waiter1@demo.com", "waiter2@demo.com",
];

function digest(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

async function removeDemo() {
  const target = assertDemoTargetEnvironment(process.env, "remove");
  const pool = new Pool({ connectionString: target.databaseUrl, max: 1, connectionTimeoutMillis: 10_000 });
  try {
    await assertDemoDatabaseIdentity(pool, target, process.env);
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      const tenant = await client.query<{ id: string; name: string; slug: string }>(
        "select id, name, slug from restaurants where id = $1",
        [RESTAURANT_ID],
      );
      const staff = await client.query<{ id: string }>("select id from users where id = any($1::uuid[])", [USER_IDS]);
      const customer = await client.query<{ id: string }>("select id from customer_accounts where id = $1", [CUSTOMER_ID]);

      if (tenant.rows.length === 0 && staff.rows.length === 0 && customer.rows.length === 0) {
        await client.query("ROLLBACK");
        console.log("No seeded Demo data exists in the verified non-production database.");
        return;
      }
      const restaurant = tenant.rows[0];
      if (!restaurant || restaurant.name !== "Demo" || restaurant.slug !== "demo-restaurant") {
        throw new Error("The reserved Demo restaurant ID is missing or no longer matches the expected Demo tenant. Nothing was removed.");
      }
      const collidingUsers = await client.query<{ id: string; restaurant_id: string | null; email: string | null; phone: string }>(`
        select id, restaurant_id, email, phone from users
        where email in ('admin@demo.com', 'manager@demo.com', 'kitchen@demo.com', 'rider1@demo.com', 'rider2@demo.com', 'rider3@demo.com', 'waiter1@demo.com', 'waiter2@demo.com')
           or phone in ('03026767421','03026767422','03026767423','03026767424','03026767425','03026767426','03026767427','03026767429')
      `);
      if (collidingUsers.rows.some((user) => !USER_IDS.includes(user.id) || user.restaurant_id !== RESTAURANT_ID)) {
        throw new Error("A Demo email or phone now belongs to a different user/tenant. Nothing was removed.");
      }
      const customerCollision = await client.query<{ id: string }>("select id from customer_accounts where phone = $1", ["03026767428"]);
      if (customerCollision.rows.some((row) => row.id !== CUSTOMER_ID)) {
        throw new Error("The Demo customer phone now belongs to a different account. Nothing was removed.");
      }

      await client.query(`
        create temporary table demo_order_ids on commit drop as
          select id from orders where restaurant_id = '${RESTAURANT_ID}'::uuid;
      `);
      await client.query("create temporary table demo_order_item_ids on commit drop as select oi.id from order_items oi join demo_order_ids d on d.id = oi.order_id");
      await client.query(`create temporary table demo_menu_item_ids on commit drop as select id from menu_items where restaurant_id = '${RESTAURANT_ID}'::uuid`);
      await client.query(`create temporary table demo_deal_ids on commit drop as select id from deals where restaurant_id = '${RESTAURANT_ID}'::uuid`);
      await client.query(`create temporary table demo_marketplace_ids on commit drop as select id from marketplace_content where target_restaurant_id = '${RESTAURANT_ID}'::uuid`);
      await client.query(`create temporary table demo_invoice_ids on commit drop as select id from billing_invoices where restaurant_id = '${RESTAURANT_ID}'::uuid`);
      await client.query(`create temporary table demo_visitor_hashes on commit drop as select distinct visitor_hash from analytics_events where restaurant_id = '${RESTAURANT_ID}'::uuid and visitor_hash is not null`);

      const removed: { table: string; count: number }[] = [];
      const del = async (table: string, statement: string, values?: unknown[]) => {
        const parameters = values ?? (statement.includes("$1") ? [RESTAURANT_ID] : []);
        const result = await client.query(statement, parameters);
        removed.push({ table, count: result.rowCount ?? 0 });
      };

      // Reviews, billing and immutable operational references must be removed before their parents.
      await del("reviews", `delete from reviews where menu_item_id in (select id from demo_menu_item_ids) or order_item_id in (select id from demo_order_item_ids) or customer_account_id = $1`, [CUSTOMER_ID]);
      await del("restaurant_reviews", "delete from restaurant_reviews where restaurant_id = $1");
      await del("billing_payments", "delete from billing_payments where invoice_id in (select id from demo_invoice_ids)");
      await del("billing_audit_log", "delete from billing_audit_log where restaurant_id = $1");
      await del("billing_invoices", "delete from billing_invoices where restaurant_id = $1");
      await del("restaurant_subscriptions", "delete from restaurant_subscriptions where restaurant_id = $1");
      await del("financial_events", "delete from financial_events where restaurant_id = $1");
      await del("tenant_billing_ledger", "delete from tenant_billing_ledger where restaurant_id = $1");
      await del("order_status_history", "delete from order_status_history where order_id in (select id from demo_order_ids)");
      await del("orders", "delete from orders where restaurant_id = $1");
      await del("restaurant_table_sessions", "delete from restaurant_table_sessions where restaurant_id = $1");
      await del("register_shifts", "delete from register_shifts where restaurant_id = $1");

      await del("marketplace_content_entries", `delete from marketplace_content_entries
        where restaurant_id = $1 or menu_item_id in (select id from demo_menu_item_ids)
          or deal_id in (select id from demo_deal_ids)
          or content_id in (select id from demo_marketplace_ids)`);
      await del("marketplace_content", "delete from marketplace_content where target_restaurant_id = $1");
      await del("outbound_messages", "delete from outbound_messages where restaurant_id = $1");
      await del("whatsapp_sessions", "delete from whatsapp_sessions where tenant_restaurant_id = $1");
      await del("whatsapp_messages", "delete from whatsapp_messages where restaurant_id in ($1::text, 'demo-restaurant')");
      await del("analytics_events", "delete from analytics_events where restaurant_id = $1");
      await del("analytics_daily_aggregates", "delete from analytics_daily_aggregates where restaurant_id = $1::text");
      await del("analytics_daily_identities", "delete from analytics_daily_identities where restaurant_id = $1::text");
      await del("analytics_visitors", `delete from analytics_visitors v
        where v.visitor_hash in (select visitor_hash from demo_visitor_hashes)
          and not exists (select 1 from analytics_events e where e.visitor_hash = v.visitor_hash)`, []);
      await del("activity_log", "delete from activity_log where restaurant_id = $1");
      await del("inventory_transactions", "delete from inventory_transactions where restaurant_id = $1");
      await del("inventory_imports", "delete from inventory_imports where restaurant_id = $1");
      await del("inventory_items", "delete from inventory_items where restaurant_id = $1");
      await del("customer_phone_blocks", "delete from customer_phone_blocks where restaurant_id = $1");
      await del("coupons", "delete from coupons where restaurant_id = $1");
      await del("tenant_settings", "delete from tenant_settings where restaurant_id = $1");
      await del("store_settings", "delete from store_settings where restaurant_id = $1");
      await del("restaurant_discovery_tags", "delete from restaurant_discovery_tags where restaurant_id = $1");
      await del("customer_otp_challenges", "delete from customer_otp_challenges where phone = '03026767428'", []);
      const authKeys = [
        ...TEST_EMAILS.flatMap((email) => [
          digest(`staff:account:${email}`),
          digest(`staff:email-lookup:account:${email}`),
        ]),
        ...USER_IDS.flatMap((userId) => ["ocr", "broadcast", "upload", "billing"].map((scope) => digest(`admin:${scope}:${RESTAURANT_ID}:${userId}`))),
        ...["signup", "login", "otp", "recovery"].map((scope) => digest(`customer:${scope}:account:03026767428`)),
      ];
      await del("auth_rate_limits", "delete from auth_rate_limits where key = any($1::text[])", [authKeys]);
      await del("customer_account_merges", "delete from customer_account_merges where customer_account_id = $1", [CUSTOMER_ID]);
      await del("customer_accounts", "delete from customer_accounts where id = $1", [CUSTOMER_ID]);

      await del("deal_discovery_tags", "delete from deal_discovery_tags where deal_id in (select id from demo_deal_ids)");
      await del("deal_slots", "delete from deal_slots where deal_id in (select id from demo_deal_ids)");
      await del("deals", "delete from deals where restaurant_id = $1");
      await del("menu_item_discovery_tags", "delete from menu_item_discovery_tags where menu_item_id in (select id from demo_menu_item_ids)");
      await del("customer_favorite_items", "delete from customer_favorite_items where menu_item_id in (select id from demo_menu_item_ids)");
      await del("customer_favorite_restaurants", "delete from customer_favorite_restaurants where restaurant_id = $1");
      await del("item_variants", "delete from item_variants where menu_item_id in (select id from demo_menu_item_ids)");
      await del("item_add_ons", "delete from item_add_ons where menu_item_id in (select id from demo_menu_item_ids)");
      await del("menu_items", "delete from menu_items where restaurant_id = $1");
      await del("categories", "delete from categories where restaurant_id = $1");
      await del("restaurant_tables", "delete from restaurant_tables where restaurant_id = $1");
      await del("restaurant_table_categories", "delete from restaurant_table_categories where restaurant_id = $1");
      await del("staff_permissions", "delete from staff_permissions where user_id = any($1::uuid[])", [USER_IDS]);
      await del("rider_profiles", "delete from rider_profiles where user_id = any($1::uuid[])", [USER_IDS]);
      await del("users", "delete from users where id = any($2::uuid[]) and restaurant_id = $1", [RESTAURANT_ID, USER_IDS]);
      await del("restaurants", "delete from restaurants where id = $1 and name = 'Demo' and slug = 'demo-restaurant'");

      const remaining = await client.query<{ table_name: string; count: string }>(`
        select 'restaurants' as table_name, count(*)::text as count from restaurants where id = $1
        union all select 'users', count(*)::text from users where id = any($2::uuid[])
        union all select 'customer_accounts', count(*)::text from customer_accounts where id = $3
        union all select 'orders', count(*)::text from orders where restaurant_id = $1
        union all select 'menu_items', count(*)::text from menu_items where restaurant_id = $1
        union all select 'deals', count(*)::text from deals where restaurant_id = $1
      `, [RESTAURANT_ID, USER_IDS, CUSTOMER_ID]);
      if (remaining.rows.some((row) => Number(row.count) > 0)) throw new Error(`Cleanup verification failed: ${JSON.stringify(remaining.rows)}`);

      if (process.argv.includes("--dry-run")) {
        await client.query("ROLLBACK");
        console.log("Demo cleanup dry run; transaction rolled back. Planned removals:");
      } else {
        await client.query("COMMIT");
        console.log("Demo cleanup completed in the verified non-production database. Removed rows by table:");
      }
      console.table(removed);
    } catch (error) {
      await client.query("ROLLBACK").catch(() => undefined);
      throw error;
    } finally {
      client.release();
    }
  } finally {
    await pool.end();
  }
}

removeDemo().catch((error: unknown) => {
  const databaseError = typeof error === "object" && error !== null && ("query" in error || "severity" in error || "code" in error || "cause" in error);
  const safeDatabaseDetails = databaseError && typeof error === "object" && error !== null
    ? ["code" in error && typeof error.code === "string" ? `PostgreSQL ${error.code}` : null, error instanceof Error ? error.message : null].filter(Boolean).join(": ")
    : null;
  const message = safeDatabaseDetails || (error instanceof Error ? error.message : "Unknown error");
  console.error(`Demo cleanup refused or failed: ${message}`);
  process.exitCode = 1;
});
