# Development database reset

`db:reset-dev` clears data from the inspected `public` application tables while preserving `platform_admins` and all Drizzle migration metadata. It computes a child-before-parent delete order from live foreign keys, wraps changes in a transaction, and resets owned sequences for emptied tables. It never drops schema objects or touches object storage.

Run only against a disposable development database after confirming its Neon project and branch IDs:

```sh
NODE_ENV=development ALLOW_DEV_DB_RESET=true \
RESET_EXPECTED_NEON_PROJECT_ID=<project-id> \
RESET_EXPECTED_NEON_BRANCH_ID=<branch-id> \
npm run db:reset-dev
```

Add `-- --dry-run` to inspect the target, row counts, and computed FK deletion order without changing data.

The script refuses production markers, unexpected database/endpoint IDs, schema drift, missing active Super Admins, non-public foreign-key dependents, and missing migration history. Do not set the acknowledgment in production.

## Isolated manual-test Demo tenant

`seed:demo` and `remove:demo` use only `DEMO_DATABASE_URL`. They never fall back to
`DATABASE_URL`. First create or select a **separate non-production Neon branch**,
then copy its project ID, branch ID, database name, and connection string from Neon.
Do not point these commands at the application's configured database. The guard
checks production markers, endpoint/database separation, the live Neon project and
branch identity, and that the configured application database is a different branch.

Set the target explicitly in your shell (do not commit these values):

```sh
export NODE_ENV=development
export DEMO_DATA_ENVIRONMENT=development
export DEMO_DATABASE_URL='<connection-string-from-the-non-production-branch>'
export DEMO_EXPECTED_NEON_PROJECT_ID='<verified-project-id>'
export DEMO_EXPECTED_NEON_BRANCH_ID='<verified-branch-id>'
export DEMO_EXPECTED_DATABASE_NAME='<verified-database-name>'
```

Preflight without writes, then seed:

```sh
DEMO_DATA_CONFIRMATION=CREATE_DEMO_DATA npm run seed:demo -- --dry-run
DEMO_DATA_CONFIRMATION=CREATE_DEMO_DATA npm run seed:demo
```

Remove only the fixed Demo tenant and related test records:

```sh
DEMO_DATA_CONFIRMATION=REMOVE_DEMO_DATA npm run remove:demo -- --dry-run
DEMO_DATA_CONFIRMATION=REMOVE_DEMO_DATA npm run remove:demo
```

The tenant is identified by the fixed UUID `d3000000-0000-4000-8000-000000000001`
and `demo-restaurant` slug. Seeded staff and customer accounts also have fixed IDs.
Cleanup first verifies these ownership markers, runs all deletes in one transaction,
and preserves shared city, taxonomy, platform settings, and migration data. `--dry-run`
executes the cleanup inside a transaction and rolls it back while reporting row counts.

Manual-test credentials (use only on the isolated development branch):

- Restaurant admin: `admin@demo.com` / `12345678`
- Manager: `manager@demo.com` / `12345678` (20% max discount)
- Kitchen: `kitchen@demo.com` / `12345678`
- Customer: `03026767428` / `12345678`

Additional staff: `rider1@demo.com` through `rider3@demo.com`,
`waiter1@demo.com`, and `waiter2@demo.com`; their shared test password is
`12345678`. Do not use these accounts on production.
