import "dotenv/config";
import { Pool } from "@neondatabase/serverless";

const ACK = "ALLOW_DEV_DB_RESET";
const expectedTables = [
  "activity_log", "auth_rate_limits", "categories", "cities", "coupons",
  "customer_phone_blocks", "deal_slots", "deals", "financial_events",
  "inventory_imports", "inventory_items", "inventory_transactions",
  "item_add_ons", "item_variants", "marketplace_content",
  "marketplace_content_entries", "menu_items", "order_items",
  "order_status_history", "orders", "outbound_messages", "platform_admins",
  "platform_settings", "register_shifts", "restaurant_table_categories",
  "restaurant_tables", "restaurants", "reviews", "rider_profiles",
  "staff_permissions", "store_settings", "tenant_billing_ledger",
  "tenant_settings", "users", "whatsapp_messages", "whatsapp_sessions",
];
const preservedTables = new Set(["platform_admins"]);

function fail(message) {
  console.error(`Development reset refused: ${message}`);
  process.exitCode = 1;
}

function assertSafeEnvironment() {
  if (process.env[ACK] !== "true") throw new Error(`${ACK}=true is required.`);
  if (process.env.NODE_ENV !== "development") throw new Error("NODE_ENV must be exactly development.");
  for (const marker of [process.env.VERCEL_ENV, process.env.APP_ENV, process.env.EATS_ENVIRONMENT, process.env.DEPLOYMENT_ENV]) {
    if (marker?.toLowerCase() === "production") throw new Error("A production environment marker is set.");
  }
  const databaseUrl = process.env.DATABASE_URL;
  if (!databaseUrl) throw new Error("DATABASE_URL is missing.");
  const applicationUrl = new URL(databaseUrl);
  const databaseName = decodeURIComponent(applicationUrl.pathname.slice(1));
  if (/(^|[-_])(prod|production|live)([-_]|$)/i.test(`${applicationUrl.hostname}/${databaseName}`)) {
    throw new Error("The configured database name or endpoint looks production-like.");
  }
  if (databaseName !== "neondb") throw new Error("Unexpected database name; expected the inspected development database neondb.");
  if (!process.env.RESET_EXPECTED_NEON_PROJECT_ID || !process.env.RESET_EXPECTED_NEON_BRANCH_ID) {
    throw new Error("Set RESET_EXPECTED_NEON_PROJECT_ID and RESET_EXPECTED_NEON_BRANCH_ID after inspecting the target.");
  }
  const unpooledUrl = process.env.DATABASE_URL_UNPOOLED;
  if (unpooledUrl) {
    const directUrl = new URL(unpooledUrl);
    const normalizedAppHost = applicationUrl.hostname.replace("-pooler.", ".");
    if (normalizedAppHost !== directUrl.hostname || applicationUrl.pathname !== directUrl.pathname) {
      throw new Error("DATABASE_URL and DATABASE_URL_UNPOOLED do not point to the same database endpoint.");
    }
  }
  return { applicationUrl, databaseName };
}

function quoteIdent(value) {
  return `"${value.replaceAll('"', '""')}"`;
}

async function getAdminFingerprint(client) {
  const result = await client.query(`
    SELECT count(*)::int AS count,
           count(*) FILTER (WHERE is_active)::int AS active_count,
           md5(coalesce(string_agg(
             concat_ws(E'\\x1f', id::text, name, email, password_hash, is_active::text,
                       session_version::text, created_at::text, updated_at::text),
             E'\\x1e' ORDER BY id::text), '')) AS fingerprint
      FROM public.platform_admins
  `);
  return result.rows[0];
}

async function getMigrationFingerprint(client) {
  const result = await client.query(`
    SELECT n.nspname AS schema_name, c.relname AS table_name
      FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
     WHERE c.relkind IN ('r', 'p') AND c.relname = '__drizzle_migrations'
     ORDER BY n.nspname
  `);
  const history = [];
  for (const row of result.rows) {
    const query = `SELECT count(*)::int AS count, md5(coalesce(string_agg(row_to_json(m)::text, '' ORDER BY row_to_json(m)::text), '')) AS fingerprint FROM ${quoteIdent(row.schema_name)}.${quoteIdent(row.table_name)} m`;
    const state = (await client.query(query)).rows[0];
    history.push({ schema: row.schema_name, table: row.table_name, ...state });
  }
  if (history.length === 0) throw new Error("Drizzle migration history table was not found; refusing to continue.");
  return history;
}

async function tableCounts(client, tables) {
  const result = {};
  for (const table of tables) {
    const rows = await client.query(`SELECT count(*)::int AS count FROM public.${quoteIdent(table)}`);
    result[table] = rows.rows[0].count;
  }
  return result;
}

function childBeforeParentOrder(tables, foreignKeys) {
  const included = new Set(tables);
  const dependents = new Map(tables.map((table) => [table, new Set()]));
  const incoming = new Map(tables.map((table) => [table, 0]));
  for (const fk of foreignKeys) {
    if (!included.has(fk.child) || !included.has(fk.parent) || fk.child === fk.parent) continue;
    if (dependents.get(fk.child).has(fk.parent)) continue;
    dependents.get(fk.child).add(fk.parent);
    incoming.set(fk.parent, incoming.get(fk.parent) + 1);
  }
  const ready = tables.filter((table) => incoming.get(table) === 0).sort();
  const order = [];
  while (ready.length) {
    const table = ready.shift();
    order.push(table);
    for (const parent of dependents.get(table)) {
      incoming.set(parent, incoming.get(parent) - 1);
      if (incoming.get(parent) === 0) {
        ready.push(parent);
        ready.sort();
      }
    }
  }
  if (order.length !== tables.length) throw new Error("Foreign-key dependency cycle detected; no rows were changed.");
  return order;
}

async function reset() {
  const { applicationUrl } = assertSafeEnvironment();
  const connectionString = process.env.DATABASE_URL_UNPOOLED || process.env.DATABASE_URL;
  const pool = new Pool({ connectionString, max: 1, connectionTimeoutMillis: 10_000 });
  const client = await pool.connect();
  let transactionStarted = false;
  try {
    const identity = (await client.query(`
      SELECT current_database() AS database_name,
             current_setting('neon.project_id', true) AS project_id,
             current_setting('neon.branch_id', true) AS branch_id,
             current_setting('neon.endpoint_id', true) AS endpoint_id
    `)).rows[0];
    if (identity.database_name !== "neondb") throw new Error("Connected database does not match the inspected neondb target.");
    if (identity.project_id !== process.env.RESET_EXPECTED_NEON_PROJECT_ID) throw new Error("Live Neon project ID does not match RESET_EXPECTED_NEON_PROJECT_ID.");
    if (identity.branch_id !== process.env.RESET_EXPECTED_NEON_BRANCH_ID) throw new Error("Live Neon branch ID does not match RESET_EXPECTED_NEON_BRANCH_ID.");
    if (applicationUrl.hostname.replace("-pooler.", ".").split(".")[0] !== identity.endpoint_id) {
      throw new Error("The application database endpoint does not match the live Neon endpoint ID.");
    }

    const publicTables = (await client.query(`
      SELECT table_name FROM information_schema.tables
       WHERE table_schema = 'public' AND table_type = 'BASE TABLE'
       ORDER BY table_name
    `)).rows.map((row) => row.table_name);
    const missing = expectedTables.filter((table) => !publicTables.includes(table));
    const unexpected = publicTables.filter((table) => !expectedTables.includes(table));
    if (missing.length || unexpected.length) {
      throw new Error(`Public schema differs from inspected inventory. Missing: ${missing.join(", ") || "none"}; unexpected: ${unexpected.join(", ") || "none"}.`);
    }

    const inbound = (await client.query(`
      SELECT child_ns.nspname AS child_schema, child.relname AS child_table,
             parent.relname AS parent_table
        FROM pg_constraint fk
        JOIN pg_class child ON child.oid = fk.conrelid
        JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
        JOIN pg_class parent ON parent.oid = fk.confrelid
        JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
       WHERE fk.contype = 'f' AND parent_ns.nspname = 'public'
         AND child_ns.nspname <> 'public'
       ORDER BY child_ns.nspname, child.relname
    `)).rows;
    if (inbound.length) throw new Error(`Non-public tables reference application data: ${inbound.map((row) => `${row.child_schema}.${row.child_table} → ${row.parent_table}`).join(", ")}.`);

    await client.query("BEGIN");
    transactionStarted = true;
    await client.query("SET LOCAL lock_timeout = '10s'");
    await client.query("SELECT pg_advisory_xact_lock(hashtext('eats-development-data-reset'))");
    const lockedTables = publicTables.map((table) => `public.${quoteIdent(table)}`).join(", ");
    await client.query(`LOCK TABLE ${lockedTables} IN ACCESS EXCLUSIVE MODE`);

    const adminBefore = await getAdminFingerprint(client);
    if (Number(adminBefore.count) < 1 || Number(adminBefore.active_count) < 1) throw new Error("No active Super Admin exists; refusing to reset.");
    const migrationsBefore = await getMigrationFingerprint(client);
    const before = await tableCounts(client, publicTables);
    const foreignKeys = (await client.query(`
      SELECT child.relname AS child, parent.relname AS parent
        FROM pg_constraint fk
        JOIN pg_class child ON child.oid = fk.conrelid
        JOIN pg_namespace child_ns ON child_ns.oid = child.relnamespace
        JOIN pg_class parent ON parent.oid = fk.confrelid
        JOIN pg_namespace parent_ns ON parent_ns.oid = parent.relnamespace
       WHERE fk.contype = 'f' AND child_ns.nspname = 'public' AND parent_ns.nspname = 'public'
    `)).rows;
    const deletionOrder = childBeforeParentOrder(publicTables.filter((table) => !preservedTables.has(table)), foreignKeys);

    console.log(`Reset target: ${identity.project_id}/${identity.branch_id} (${identity.endpoint_id}, ${identity.database_name})`);
    console.log(`Preserving Super Admin identities: ${adminBefore.count} (${adminBefore.active_count} active). Passwords and IDs are not printed.`);
    console.log(`Preserving Drizzle migration history: ${migrationsBefore.map((row) => `${row.schema}.${row.table} (${row.count} rows)`).join(", ")}.`);
    console.log("Rows before reset:", JSON.stringify(before));
    if (process.argv.includes("--dry-run")) {
      console.log(`Dry run only. FK-safe delete order: ${deletionOrder.join(" → ")}. No rows changed.`);
      await client.query("ROLLBACK");
      transactionStarted = false;
      return;
    }

    for (const table of deletionOrder) {
      await client.query(`DELETE FROM public.${quoteIdent(table)}`);
    }

    const sequences = (await client.query(`
      SELECT seq_ns.nspname AS schema_name, seq.relname AS sequence_name,
             tbl.relname AS table_name
        FROM pg_class seq
        JOIN pg_namespace seq_ns ON seq_ns.oid = seq.relnamespace
        JOIN pg_depend d ON d.objid = seq.oid AND d.deptype IN ('a', 'i')
        JOIN pg_class tbl ON tbl.oid = d.refobjid
        JOIN pg_namespace tbl_ns ON tbl_ns.oid = tbl.relnamespace
       WHERE seq.relkind = 'S' AND seq_ns.nspname = 'public'
         AND tbl_ns.nspname = 'public' AND tbl.relname = ANY($1::text[])
    `, [deletionOrder])).rows;
    for (const sequence of sequences) {
      await client.query(`ALTER SEQUENCE ${quoteIdent(sequence.schema_name)}.${quoteIdent(sequence.sequence_name)} RESTART WITH 1`);
    }

    const afterCounts = await tableCounts(client, publicTables);
    const remaining = Object.entries(afterCounts).filter(([table, count]) => !preservedTables.has(table) && count !== 0);
    if (remaining.length) throw new Error(`Non-empty application tables remain: ${remaining.map(([table, count]) => `${table}=${count}`).join(", ")}.`);
    const adminAfter = await getAdminFingerprint(client);
    if (JSON.stringify(adminAfter) !== JSON.stringify(adminBefore)) throw new Error("Super Admin identity/access row changed; rolling back.");
    const migrationsAfter = await getMigrationFingerprint(client);
    if (JSON.stringify(migrationsAfter) !== JSON.stringify(migrationsBefore)) throw new Error("Migration records changed; rolling back.");

    await client.query("COMMIT");
    transactionStarted = false;
    console.log(`Reset committed. Cleared ${deletionOrder.length} public tables; reset ${sequences.length} owned sequences.`);
    console.log("Rows after reset:", JSON.stringify(afterCounts));
    console.log("Database file storage was not touched.");
  } catch (error) {
    if (transactionStarted) await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
    await pool.end();
  }
}

reset().catch((error) => fail(error instanceof Error ? error.message : "Unknown failure."));
