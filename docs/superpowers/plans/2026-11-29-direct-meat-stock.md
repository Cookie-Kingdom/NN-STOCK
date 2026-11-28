# Direct Meat Stock Implementation Plan

**Goal:** Manage meat types and central quantities from Stock without PO.
**Architecture:** Owner-only append-only movement notes; reuse config and transfer/receipt.
**Tech Stack:** Existing React, Next.js, TypeScript, Storybook and Vitest.
**Spec:** ../specs/2026-11-29-direct-meat-stock-design.md

## Scope

- Domain: model, forms, mutation validation, derived balances, branch transfer calculation and scope parity tests.
- UI: meat type dialog, add/adjust stock dialog, Stock actions and direct rows, stories before wiring.
- Integration: Daily Log summaries, specs/task acceptance, unit tests, production build, lint and visual checks.

## Checks

- [x] Add/edit/void movement, finite/nonzero quantity, required reason, owner authorization.
- [x] Dated movement and direct transfer, immediate and confirmed receipts, scoped branch parity.
- [x] Existing PO stock, accounting and data unchanged.
- [x] Meat names/codes remain stable; concurrent saves preserve updates.
- [x] Stock and dialogs work at desktop/phone widths, light/dark; empty and errors are understandable.
- [x] Unit suite, build, lint; merge into develop only after passing.

## Verification results

2026-11-29: 189 Vitest tests passed, lint passed, production build passed with NEXT_PUBLIC_LOCAL_DB=1 (no production credentials), Storybook build passed. Browser checked local receive 100 kg, count adjustment to 80 kg, rename and add type, pending transfer 20 kg (60 central + 20 transit), plus light/dark and 390px views. Code review found no blocking issue. Storybook 10.6 required an isolated mock compatibility patch for Next 16.4 layout cache; production code is unaffected. No automated E2E files added.

## Row editor verification

206 unit tests passed. Production build and lint passed after replacing separate actions with per-row pencils and a combined name/balance dialog. Browser verified combined edits in Storybook and the local SQLite app, rename-only without reason (including a negative original balance), new type creation inside Add meat, and 390px dark-theme editing. No production database writes or E2E files.
