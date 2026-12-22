# Verify the Supabase schema

Use the [read-only schema verification query](verify_schema.sql) with a test project before applying migrations or configuring the Preview environment. It returns a single ordered inventory of expected objects from migrations 001–005.

1. Sign in to the intended Supabase project and open **SQL Editor**.
2. Create a new query, paste the entire contents of `verify_schema.sql`, and run it.
3. Review each row's `migration`, `object_type`, `object_name`, `status` and `detail`.
4. Back up existing data and reconcile the catalog results with your migration history before applying any missing migration files.
5. Repeat the query after applying pending migrations in order.

| Status | Meaning |
| --- | --- |
| `MISSING` | The expected table, function signature, trigger or index is absent from the public schema. |
| `CHECK` | An existing object differs from an expected catalog condition, such as grants, RLS or index columns. Investigate the detail. |
| `OK` | The object passed the checks listed in the query. |

The query includes migration 005 even on a checkout where that migration has yet to land. It will report those objects as missing until the migration has been applied. Partial or unexpected results should be reconciled with the deployed revision and migration records before running any SQL that changes the database. See the [deployment guide](../DEPLOYMENT.md) for service configuration.

To check whether the project has a Supabase CLI migration history, run this separate metadata query:

```sql
select to_regclass('supabase_migrations.schema_migrations') is not null
  as migration_history_exists;
```

If it returns `true`, inspect the recorded versions:

```sql
select version, name
from supabase_migrations.schema_migrations
order by version;
```

Applying SQL manually through the dashboard may leave this CLI history incomplete. A successful catalog check verifies object presence and selected permission and index properties. It does not validate full function bodies, policy expressions, live authentication, account isolation or worker behavior. Complete the normal integration tests before enabling those features.

## Local verification

Run the schema-verification test from the repository root after installing dependencies:

```sh
node --conditions=react-server --import tsx --test tests/api/schema-verification.test.ts
```

The test uses a disposable PGlite database, checks the empty and partially migrated states, and introduces permission, policy, trigger and index changes to confirm that the inventory reports mismatches.
