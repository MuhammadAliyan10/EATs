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
