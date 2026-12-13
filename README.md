# Mythic Operations

Internal operations layer for Mythic Press.

The first milestone is a Next.js app backed by Supabase Auth, Postgres, RLS,
and local migrations. The current product surface includes login, role-aware
dashboard access, and foundational database tables for profiles, audit logs,
sync runs, and raw integration payloads.

## Project Structure

```txt
.
├── apps/
│   └── web/          # Next.js app
├── supabase/         # Local Supabase config, migrations, and seed data
├── package.json      # Repo-level tooling scripts
└── README.md
```

## Development

Start the web app:

```bash
cd apps/web
npm run dev
```

Keep this machine's local settings in `apps/web/.env.local`. It is the single
local environment file for both the development server and local builds.
`apps/web/.env.local.example` is a tracked reference template; Next.js does not
load it. Avoid a separate `.env.development.local`, which would override these
settings only during development. Restart the development server after changes.

Configure the Supabase target in `apps/web/.env.local`:

```bash
NEXT_PUBLIC_SUPABASE_TARGET=development
```

Use `development` for the hosted Supabase dev project and `local` for the
Docker-based local stack. See `apps/web/.env.local.example` for the full shape.

The initial rollout uses local, server-side feature flags. Production workflow
and nonessential reporting remain compiled but hidden by default. Set
`MYTHIC_ENABLE_RETAINED_FEATURES=true` in a local or staging environment to
regression-test those retained tools; do not use this setting as a substitute
for role and department authorization.

Use `npm --prefix apps/web run build:retained` to compile the application with
the retained feature set explicitly enabled.

The apparel-ordering rollout is fail closed. Set
`MYTHIC_APPAREL_ORDERING_MODE=review` to expose read-only Printavo and S&amp;S
matching to active owners and admins. Missing or invalid values hide the tool.
`live` mode permits internal mapping confirmations, but external S&amp;S order
submission and Printavo status changes still require their own explicit
server-only switches. Keep both of these `false` during the protected pilot:

```bash
MYTHIC_ENABLE_SS_ORDER_SUBMISSION=false
MYTHIC_ENABLE_PRINTAVO_STATUS_UPDATES=false
```

Start the local Supabase stack:

```bash
npm run supabase:start
```

Local Supabase requires Docker Desktop or another Docker-compatible runtime.

## Database

Delivery Desk setup, local migration, and later hosted rollout are documented in
[Delivery Desk foundation setup](docs/prd/delivery-desk-setup.md).

Schema changes should be made as SQL migrations under `supabase/migrations`.
The local seed file is `supabase/seed.sql`.

Useful commands:

```bash
npm run supabase:status
npm run supabase:reset
npm run supabase:types
```

Manual database backups use [scripts/backup-supabase.mjs](scripts/backup-supabase.mjs):

```bash
# Hosted database: requires Docker Desktop, an active project, and CLI login/link.
npm run supabase:backup

# Optional guard: abort unless the already-linked project matches this reference.
npm run supabase:backup -- --project-ref YOUR_PROJECT_REF

# Local Docker database only.
npm run supabase:backup -- --local
```

The default destination is `~/workspace/mythic/backups`, created automatically
with private permissions. Each run creates a unique UTC-dated folder labeled
`hosted-<project-ref>` or `local`. The script uses the CLI's linked project,
independently of the app's `NEXT_PUBLIC_SUPABASE_TARGET`; it never relinks or
changes the database. If needed, run `npm run supabase -- login` and
`npm run supabase -- link --project-ref YOUR_PROJECT_REF` beforehand. CLI login/link
must already provide credentials, or configure `SUPABASE_DB_PASSWORD` securely
in the invoking environment; the backup does not prompt for a password.

The bundle includes roles, schema, records, migration history, repository migration
sources, a coverage/readme file, and a manifest with file sizes/SHA-256 checksums.
Failed runs retain a hidden `.incomplete-*` folder and exit unsuccessfully.
Previous backups are never overwritten or pruned. Raw CLI errors are suppressed
to avoid exposing credentials. Run `npm run supabase:test:backup` for script tests.
The export syntax is verified for the installed Supabase CLI v2; another major
version is rejected until its flags are reviewed.

Backups contain sensitive data: keep them outside Git and copy them to encrypted
off-device storage. They are **not** complete Supabase project clones: uploaded
Storage files, API keys, project/Auth settings, and encryption root keys require
separate protection. Logical dumps can omit custom objects in managed Auth/Storage
schemas; the included migration sources help recreate those objects during a
reviewed restore, but must not be blindly replayed. Exports run sequentially
without a shared cross-file snapshot, so use a quiet period and retain managed
backups/PITR for a busy live database. Test restoration into a separate project
before relying on an export. See [Supabase's backup/restore guide](https://supabase.com/docs/guides/platform/migrating-within-supabase/backup-restore).

## Security

Do not commit `.env` files or service-role keys. Supabase API keys used by the
browser must be publishable keys only. Server-only integration secrets, such as
supplier API keys, should stay in local or deployment environment variables.
