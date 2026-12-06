# Codex project context

A navigation guide, not a second specification. Re-read the linked sources when working on the affected area.

## Start here

1. `AGENTS.md`: Storybook-first applies to atoms, molecules and organisms; check templates and pages in the app. No fixed branch; Phase 2 work is on `feature/phase-2`.
2. `CLAUDE.md`: the vault map, the Phase 2 workflow, commands, architecture and production cautions. It is gitignored; a new clone may not include it.
3. Vault `C:\Web Documents\NN-Stock` (outside the repo): `System/Pages/` describes each page, `System/Shared code.md` lists the components, hooks and functions to reuse, and `New Features/Implement/<round>/` holds the decisions of each round. Never read `env.md`, `Text Holder.md` or images there.

If a local source is unavailable, report the missing path rather than assuming its contents. Use `package.json`, current code and migrations to verify implementation details.

## Product and code map

NN-STOCK is a Thai note-taking application for meat supply-chain stock and accounting. The Owner and two branch accounts (ศาลาแดง and มีนบุรี) jot business events; the system derives stock, cost, cash and profit from the log. Foodiva and Chef House are partners whose steps the Owner records, not signed-in users. Notes can be backdated and incomplete; missing data must remain distinguishable from zero. Owner and branch permissions differ, including which notes each can change.

| Area                           | Entry points and invariants                                                                                                                                                                                      |
| ------------------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Accounts and navigation        | `src/lib/accounts.ts`, `src/lib/nav.ts`, `src/app/owner/`, `src/app/branch/`; both routes use `src/components/pages/Workspace.tsx`                                                                               |
| Domain and calculations        | Public API `src/lib/store.ts`; implementation in `store/model.ts`, `mutate.ts`, `derived.ts`, `visibility.ts`, `ledger.ts`; keep the domain independent of React and Supabase                                    |
| Saving notes                   | `mutate()` is the domain write boundary; field definitions/validation involve `src/lib/forms.ts`; edits and voids append entries instead of overwriting history                                                  |
| Persistence                    | `src/lib/persistence.ts`: a versioned `Database` JSON payload, optimistic cache and revision checks; Owner saves the whole state, branch appends scoped entries                                                  |
| Server authorization           | `supabase/migrations/` and `src/lib/role-scope.ts`; UI visibility and `AccountGate` alone do not secure data                                                                                                     |
| Local/server parity            | `src/lib/local-db.server.ts`, `src/app/api/local-db/`, `supabase/tests/`, `tests/unit/server.test.ts`; update SQL and local behavior together                                                                    |
| Authentication and attachments | `src/lib/session.ts`, `src/proxy.ts`, `src/lib/supabase/`, `src/lib/attachment-store.ts`; consult `CLAUDE.md` before changing account switching or attachment persistence                                        |
| UI                             | Atomic layers in `src/components/`; page content under `organisms/owner`, `branch`, `shared`; composer and workspace state under `organisms/workspace`                                                           |
| Stories and styles             | `.storybook/fixtures.ts`, `.storybook/mocks/`, colocated `*.stories.tsx`, `src/styles/tokens.css`; follow the Storybook-first workflow in `AGENTS.md`                                                            |
| Verification                   | Scripts in `package.json`, pipeline in `.github/workflows/ci.yml`, unit tests in `tests/unit/`, SQL tests in `supabase/tests/`; consult `CLAUDE.md` for local E2E isolation and ask before writing new E2E tests |

## Caveats to carry forward

- Inspect git status afresh each session; do not assume the branch from these notes.
- Do not run `supabase db push` against production: its migration history differs from the squashed files in the repo.
- Before writing Next.js code, read the relevant bundled guide under `node_modules/next/dist/docs/`.
