# Production migration order

Run schema changes with `npm run db:migrate`. Do not run the generated migration folders independently.

The runner applies the primary Drizzle journal in `database/migrations` first, then the review/reputation journal in `database/reputation-migrations`. This order is required because review moderation foreign keys depend on the primary `users`, `restaurants`, `reviews`, and `platform_admins` tables. Each journal retains its own Drizzle history table so already-applied migration IDs remain unchanged.

The primary chain includes legal migrations 0084 and 0085. The reputation chain contains its original 0000/0001 history plus 0002, which removes the unused menu embedding table. Migrations are append-only; do not edit a migration that may already have run. The 0002 cleanup is safe whether 0000 created the table on a database or the table is already present.

Before production release, review both migration folders and journals, run `npx drizzle-kit check` and `npm run db:check:reputation`, then execute `npm run db:migrate` through the deployment's approved migration process. This repository pass does not apply migrations to production.
