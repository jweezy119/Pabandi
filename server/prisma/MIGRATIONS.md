# Migration history

## Current model

`migrations/0_init/migration.sql` is the **baseline**: the complete schema at
the time the old history was squashed, generated with

```bash
npx prisma migrate diff --from-empty --to-schema-datamodel prisma/schema.prisma --script
```

The previous 76 migrations are kept in `migrations-archive/` for reference
only. Do not move them back: the old chain could not be replayed from empty
(`init` sorted after the timestamped migrations, so a fresh database failed at
`20260829_renter_equity_wallet` with `relation "User" does not exist`).

## How each environment is set up

| Environment | State |
| --- | --- |
| Fresh database / CI | `prisma migrate deploy` applies `0_init`, then the app's bootstrap SQL creates the raw-SQL tables |
| Production (Neon) | `_prisma_migrations` created by `prisma migrate resolve --applied 0_init`; `migrate status` reports up to date |
| Local dev / integration | Same resolve applied to the existing databases |

## Making a change

```bash
cd server
# after editing schema.prisma, against a local database:
npx prisma migrate dev --name describe_the_change
# production / CI:
npx prisma migrate deploy
```

`migrate dev` needs a shadow database; a local Postgres is enough.

## Known drift

Production predates this baseline and still contains extra tables and columns
(raw-SQL bootstrap tables, legacy objects). It has been verified to be a
**superset** of the baseline for tables and columns, so marking the baseline
applied is safe. `prisma migrate diff --from-url "$DATABASE_URL"
--to-schema-datamodel prisma/schema.prisma --script` shows the remaining
differences. Do not run `db push` against production to "clean" them up: it
would drop tables the application creates and uses through its bootstrap SQL.
