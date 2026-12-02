# Backups

Two layers, because the 2026-11-25 loss showed that a backup inside the Supabase project
goes when the project goes.

| Layer                                            | Where                 | Guards against                                                                      |
| ------------------------------------------------ | --------------------- | ----------------------------------------------------------------------------------- |
| `app_state_history` (migration `20261125000001`) | the prod database     | a bad save: the latest 500 revisions, roll back in SQL (see the migration's header) |
| `backup.yml`, daily 03:00 Bangkok                | a private GitHub repo | losing the project: accounts, `app_state`, attachment files; one commit a day       |

## Set up the backup repo

1. Create a private repo (e.g. `NN-STOCK-BACKUP`) and copy `backup.yml` to `.github/workflows/backup.yml`.
2. Add the three secrets listed at the top of `backup.yml`.
3. Copy `summary.mjs` to the repo root too: each run writes `db/summary.md`, a Thai one-page summary to check on GitHub.
4. Actions → Daily backup → Run workflow, and check the commit has `db/summary.md`.

A failed scheduled run emails whoever last changed the cron line.

## Restore into a new project

1. Create the project and apply `supabase/migrations/*.sql` in order (SQL editor or `psql`).
2. Load the data: `psql "$NEW_DB_URL" -v ON_ERROR_STOP=1 -c "set session_replication_role = replica" -f db/data.sql`
   (replica skips the triggers, so `handle_new_user()` does not make duplicate profiles).
3. Upload each file in `attachments/` back to the `attachments` bucket under the same path.
4. Point `NEXT_PUBLIC_SUPABASE_URL` / `NEXT_PUBLIC_SUPABASE_PUBLISHABLE_KEY` (`.env.local`, Vercel, Railway) at the new project.

Passwords survive the restore (`auth.users` keeps their hashes); signed-in devices must sign in again.
