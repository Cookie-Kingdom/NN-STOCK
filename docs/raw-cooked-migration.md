# Raw RM / cooked CM and legacy migration

SO notes select raw input and cooked output separately. Raw PO matching uses the
input; cooked stock, branch receipts and allocations use the output. Existing
legacy SOs retain their input fallback until explicitly mapped.

Migration status, 2026-12-01: production audit and default-box dry-run verified at
revision 128. No production migration has been applied in this verification.
Final unit, build, lint and SQL checks pass. Deployment and production migration
remain outstanding. The narrow default-box migration is ready for operator execution
after deployment, with a fresh revision audit and matching dry-run before any apply.

## Read-only production findings

Owner `load_app_state`, revision **128**, **1,278 stored entries**. These are point-in-time
findings, not an instruction to apply against revision 128 later. Counts below use
`liveEntries` / `entries` with voids and edit overlays applied, not raw history scans.

| Live kind                                         |  Count |
| ------------------------------------------------- | -----: |
| config                                            |     55 |
| expense                                           |    185 |
| income                                            |    103 |
| meatStock                                         |      7 |
| stockAdjust                                       |     44 |
| smokeOrder / receive / daily / opening / transfer | 0 each |

There are no live shipments or purchase lots. Stored lots include deleted
`S261201-001-7b01` (SO-2026-0001), `S261201-002-eed5` (SO-2026-0002), and
`F261201-001` (PO-2026-0001). Do not resurrect or migrate their deleted notes.

| Internal ID                                 | Code    | Central kg | Saladaeng kg | Minburi kg |
| ------------------------------------------- | ------- | ---------: | -----------: | ---------: |
| `meat`                                      | RM-0001 |          0 |            0 |          0 |
| `meat-9ae3eefa-792e-432a-a465-9a3551960a73` | RM-0002 |          0 |            0 |          0 |
| `meat-mx4eaojp`                             | CM-0001 |     328.75 |       192.70 |       4.30 |

Branch figures are for 2026-12-01. No live legacy raw branch balances or daily/receive
notes were found. Thus this production snapshot needs **no SO or branch consolidation**.

The prior ignored rename script `artifacts/rename-smoked-meat-2026-12-01.mjs`
already changed RM-0003 to CM-0001 while keeping `meat-mx4eaojp`. Two effective
stock adjustments now have CM-0001 and the current name:

- `7ef37f94-98a9-4ea0-a0f0-d278dc0c885d`: Saladaeng 192.7 kg.
- `8d5ed278-27a4-4ca4-a554-19f83ca35e18`: Minburi 4.3 kg.

Their stored original entries still say RM-0003; that is correct append-only history.
Do not rerun the rename script: its preconditions expect the old name/code.
The migration follows the existing stock import script's owner-authenticated RPC,
backup and optimistic-revision pattern.

**Authorized narrow mapping, not yet applied:** `config.products` and `boxRecipe` are both `[]`.
`products()` therefore exposes the standard box with empty components, and the
current `productMeatKg` fallback assigns `packKg=0.12` kg to raw `meat`.
The user authorized materializing a 120 g CM-0001 box recipe via the explicit
`--map-default-box` flag. Inspect the dry-run before applying.
Do not silently change it in an SO migration. A broader recipe migration can change
historical product costing and weighed-meat prompts. There are currently no live
sale/influencerBox notes, but there are accounting records whose totals must stay intact.

## Domain behavior

- `MeatType.stage`: `raw | cooked`; missing stage inferred as cooked for a CM-prefixed
  code, otherwise raw. A name containing “smoked” is not an identity or stage mapping.
- `rawMeatTypeOf(lot)` reads the input `values.meatType` (legacy fallback `meat`).
- `meatTypeOf(lot)` reads `outputMeatType` for shipments, falling back to their
  legacy input; a purchase lot continues to use its raw input.
- SO `entryEdit` must retain `outputMeatType`, and recache it into the shipment lot.
  Never replace `values.meatType` to convert an SO: dispatch/raw PO matching needs it.
- New databases use seed cooked ID `meat-cooked`. Existing production keeps
  `meat-mx4eaojp`; do not create a second CM-0001 or globally replace IDs with the seed.
- Lot-linked receive/transfer reads the SO output automatically. Its input references,
  PO dispatch lines, weights, yield, service rate, invoices and payments stay intact.

The SO migration refuses nonempty shipment plans unless the output survives
`mutate()` and the cache and both helpers return the expected identities.

## Bounded migration tool

The script defaults to a **read-only audit**. It loads credentials via Vite's env
loader / process environment, never prints them, and uses the publishable client
with owner login, not a service-role bypass. Its host is pinned to the existing
production project. Run it from the repository root; backups stay in ignored
`artifacts/` and contain business data, not credentials. Never commit those backups.

```powershell
node scripts/migrate-cooked-meat.mjs
node scripts/migrate-cooked-meat.mjs --dry-run --plan=artifacts/cooked-meat-plan.json
node scripts/migrate-cooked-meat.mjs --dry-run --map-default-box --plan=artifacts/cooked-meat-plan.json
# Apply only after reviewing the matching dry-run and completing release checks:
node scripts/migrate-cooked-meat.mjs --apply --plan=artifacts/cooked-meat-plan.json
# For the default-box config migration, retain the explicit flag:
node scripts/migrate-cooked-meat.mjs --apply --map-default-box --plan=artifacts/cooked-meat-plan.json
```

Save the validation plan as `artifacts/cooked-meat-plan.json`. This example matches
the observed revision; refresh `expectedRevision` and the business `date` before use:

```json
{
  "expectedRevision": 128,
  "date": "2026-12-01",
  "cookedId": "meat-mx4eaojp",
  "shipments": []
}
```

For a future live legacy SO, a shipment mapping is
`{"lotId":"<exact live shipment ID>","entryId":"<exact live smokeOrder ID>","rawId":"<exact existing raw ID>"}`.
Every live SO missing output must be listed exactly once. Deleted lots and multiple
live SO notes per lot are rejected. SO migration appends owner `entryEdit` notes only;
it does not edit existing entries, change config, or rebuild lots by hand.
An empty plan without `--map-default-box` performs no save, including with `--apply`.

`--map-default-box` is a separate config-only candidate and requires the same explicit
plan (including selected `cookedId` and `expectedRevision`) with `shipments: []`.
It requires no live shipments or smokeOrder notes, no active branch-role notes or
receive/daily/opening/sale/influencerBox/transfer/transferReceive history, and no raw
reference candidates. Existing cooked balance adjustments are allowed and preserved.
It accepts only empty `products` and `boxRecipe` lists, a default box with no explicit
meat component, and a finite positive fallback `packKg`. It writes exactly
`boxRecipe: [{ id: cookedId, qty: packKg * 1000 }]` through one owner config mutation.
For the audited snapshot this means 120 g of `meat-mx4eaojp`. The dry-run prints this
small candidate, kg/grams and validation result, not the full payload.

This mode cannot be combined with SO edits or replace an explicit recipe. It asserts
unchanged box kg, all other config, all lots and original history, product costs,
monthly totals, supplier balances, and every meat/nonmeat branch sheet row across
the checked dates. Central kg is checked per identity as well as in aggregate.
It shares the exclusive backup, CAS and readback path below; the backup records
`mapDefaultBox: true`. Repeating it after a successful apply fails the empty-recipe
precondition; it never adds a second meat component. New seeds use an explicit cooked
recipe; the legacy fallback itself is unchanged.

Verified command:

```powershell
node scripts/migrate-cooked-meat.mjs --dry-run --map-default-box --plan=artifacts/cooked-meat-plan.json
```

At revision 128 this completed with exit code 0 and
`{"validated":true,"changes":1,"saved":false}`. The candidate was
`boxRecipe: [{"id":"meat-mx4eaojp","qty":120}]`, preserving `packKg=0.12`.
All assertions on this execution path passed: original history, other config,
lots, product costs, supplier balances, monthly P&L, central stock per meat identity,
and branch meat/nonmeat sheet rows. There were no live SOs or purchase lots, so this
run does not exercise migration or cost comparisons for nonempty SOs.
`productMeatKg` is loaded directly from `store/model.ts` because it is not part of
the public `store.ts` exports. Script ESLint passed with `--max-warnings 0`.

Nonempty SO plans stop if live raw reference candidates exist in daily/opening/receive/
transfer/stockAdjust/pay, or a product uses raw meat (including implicit box fallback).
This is deliberately conservative: it cannot distinguish actual branch raw stock
from cooked stock historically recorded under a raw ID. It does not implement branch
or product consolidation. A new reviewed per-entry plan is needed for that case.

Before any write it asserts unchanged original history, unrelated config and lots,
raw input, purchase quantities/costs, SO quantities/yield/costs, product costs,
supplier balances, monthly P&L, aggregate central kg and branch meat numeric figures
on every stored business date plus the migration/audit dates. Nonmeat sheet rows
must be identical. The aggregate meat check allows intentional raw-to-cooked
reclassification; raw supplier holdings are independently protected by `poInfo`.
It also checks the 2 MiB RPC payload limit.

Apply additionally reloads the same revision/payload, writes an exclusive revision
backup and verifies it locally, then calls `save_app_state(p_expected_revision)`.
A stale revision is a stop, with no automatic retry. Readback must match the entire
candidate and revision +1. Concurrent writes after save may cause that check to stop
even if the save succeeded: inspect the backup and server history before continuing.
Do not replay a plan after an ambiguous network result. There is no automatic rollback.

## If another snapshot contains legacy branch references

Obtain explicit **per-entry / per-product** decisions; a global raw-ID map
is unsafe because the same ID identifies genuine raw inputs and cooked branch stock.

1. Inventory live overlay values, their original target IDs, branch, business date,
   lot link, SKU aliases, removed products, and earlier edits/voids. Keep true raw
   PO/input references. Treat retired opening/count notes as history, not new stock.
2. For lot-linked receive/transfer, migrate only SO output; do not duplicate receipts
   or change transferReceive IDs. For standalone records, append owner `entryEdit`
   to the original live receive/transfer/meatStock/stockAdjust target as permitted.
3. For each daily entry explicitly sum `received`, `used`, `waste` source rows into
   its CM row; clear the old row fields using empty strings in the edit overlay.
   Preserve missing versus zero and waste reasons. Resolve conflicting reasons and
   multiple sheets for the same branch/date before saving: `sheetDays` selects the
   latest row values, so adding notes is not necessarily additive.
4. `stockAdjust.qty` is an end-of-day **target**, not a delta. Reclassifying several
   source adjustments to one CM SKU makes “latest wins” discard other balances.
   Compute combined targets in date/at order, taking earlier stock moves into account,
   then append reviewed edits to the affected targets; never just sum all adjustments.
   If this cannot preserve daily numeric figures, stop and show the discrepancy.
5. Map product component IDs explicitly, sum gram quantities on collisions, keep
   material/ingredient components and product IDs/prices unchanged, and save via
   owner config mutation. Materialize implicit recipes explicitly if approved.
   Product recipes currently recalculate the past. Merging kinds with different
   newest lot costs can change historical product cost/P&L even when grams match;
   require a business decision rather than relaxing assertions automatically.
6. Leave raw and cooked identities in config; do not purge referenced rows or rewrite
   config entries in historical log. Deleted SOs may regain legacy fallback on undo;
   owner must select their output if restored later.

## Feature verification checklist

Integration verification recorded on 2026-12-01:

- [x] SO input/output selection checked in light and dark themes.
- [x] Settings checked in light and dark themes.
- [x] Stock shows 175 kg in one CM row; SO detail checked with a 70 kg transfer.
- [x] Storybook `PendingTransfer`: CM central 165 kg, in transit 10 kg, total 175 kg.
- [x] Storybook `NegativeRawStock`: raw balance −20 kg; the cell has `data-tone="danger"`.
- [x] Phone story play expands the details successfully.
- [ ] Visual verification at an actual mobile viewport: the browser remained 1280 px wide during the Phone story check.
- [x] All migrations and SQL tests pass on disposable Docker PostgreSQL, including `raw_cooked_scope_test.sql`.
- [x] Default-box production dry-run passes all applicable assertions at revision 128; no save.
- [x] Migration script ESLint passes with zero warnings.
- [x] Production build passes on Next.js 16.4.6, all 22 pages.
- [x] Latest full unit suite passes: 247/247 tests across 21 files.
- [x] Full ESLint run exits 0 with no warnings.

Final validation commands (Node equivalents of the package scripts, run from the
repository root):

```powershell
node node_modules/vitest/vitest.mjs run
node node_modules/next/dist/bin/next build
node node_modules/eslint/bin/eslint.js . --max-warnings 0
```

SQL validation applies all migrations and runs the SQL tests against a disposable
`postgres:17` Docker container, removed on exit. Run with `TEST_DATABASE_URL` unset
to select this isolated Docker path:

```bash
bash supabase/tests/migrations_apply_test.sh
```

The final full-suite, build and lint commands exited 0 on the latest source; SQL
validation passed throughout. No E2E tests were added or run.

### Local app verification

Verified against the local database `artifacts/raw-cooked-ui.db`, using a fresh
local seed. These checks did not change production data.

- [x] Signed in as Owner on the fresh local seed.
- [x] Created a raw RM purchase PO for 100 kg at 300 baht/kg.
- [x] SO defaults select raw RM input and cooked CM output; the printed document shows both codes.
- [x] Dispatched 100 kg against the matching raw PO.
- [x] Recorded 60 kg after smoking.
- [x] Stock shows raw vendor balance 0 kg and cooked CM balance 60 kg in one row.
- [x] The paper preview renders correctly in dark mode; no CSS defect was observed.

## Operator checklist

1. Deploy the validated feature; deployment has not been performed as part of this verification.
   Audit the latest production revision after deployment and verify
   the selected cooked ID; do not reuse revision 128 blindly.
2. Create an explicit plan for that revision. Use `shipments: []` with
   `--map-default-box` only when its narrow preconditions still hold. Stop for
   per-entry mapping if live legacy branch references appear.
3. Run the matching dry-run and review the candidate, unchanged numeric figures,
   and final `validated: true, saved: false` result.
4. If approved for execution, run the same command with `--apply` instead of
   `--dry-run`. Retain the exclusive revision backup and successful readback evidence.
   A conflict or ambiguous network result requires investigation, not blind retry.
5. Verify branch-scoped CM identities, balances and cost hiding after the save.
   For rollback, prefer compensating appended edits/config changes; never restore
   an old whole payload over newer append-only history.

Additional migration scenarios remain unverified by the config-only dry-run:
nonempty SO mappings, invalid/duplicate IDs, explicit-recipe refusal, active branch
history refusal, invalid packKg, stale revisions, backup collisions, payload limits,
undo/edit behavior and simultaneous branch writes. Exercise these on a copied
snapshot before using the corresponding migration paths.

Sources: `CLAUDE.md`, `docs/codex-context.md`, vault `Tasks.md` and relevant Spec v2
rules (V2-ACC-03/06/14, V2-BR-10, V2-CAL-05/06/10, V2-LED-18), current domain readers,
owner `save_app_state` SQL, ignored rename/import scripts, and owner read-only RPC
revision 128. Feature verification above includes the recorded integration UI,
SQL, full unit-suite, lint and production-build results.
