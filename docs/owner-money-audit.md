# Owner money audit

Audited on 2026-12-01 using the saved snapshot `artifacts/salt-before-revision-102.json`, revision 102. This was a local snapshot calculation, not a live production read. Values below are baht, rounded to two decimals.

## Scope reconciliation

Accounting and the company Overview include all projects. Project Overview and Finance include only the selected project. Their figures agree when compared over the same scope and dates.

| All recorded dates                                 | All projects |     LINE MAN |    Paragon |
| -------------------------------------------------- | -----------: | -----------: | ---------: |
| Opening balance                                    | 1,085,055.86 | 1,085,055.86 |       0.00 |
| Received                                           | 4,457,979.50 | 4,457,979.50 |       0.00 |
| Paid                                               | 4,563,623.90 | 4,519,747.40 |  43,876.50 |
| Remaining: opening + received − paid               |   979,411.46 | 1,023,287.96 | −43,876.50 |
| Capital expenditure, included in paid              |    39,793.00 |         0.00 |  39,793.00 |
| Operating expenditure                              | 4,523,830.90 | 4,519,747.40 |   4,083.50 |
| Operating profit: received − operating expenditure |   −65,851.40 |   −61,767.90 |  −4,083.50 |

Capital expenditure affects cash but is excluded from operating profit. The 43,876.50 cash difference and the 4,083.50 operating-profit difference therefore reconcile.

| Month   | Received, all projects and LINE MAN | Paid, all projects | Paid, LINE MAN | Paid, Paragon |
| ------- | ----------------------------------: | -----------------: | -------------: | ------------: |
| 2026-10 |                        1,911,011.54 |       1,456,854.23 |   1,456,854.23 |          0.00 |
| 2026-11 |                        2,546,967.96 |       3,106,769.67 |   3,062,893.17 |     43,876.50 |
| 2026-12 |                                0.00 |               0.00 |           0.00 |          0.00 |

The entire current cash difference is seven Paragon expenses:

| Date       | Item/type                      |              Paid |
| ---------- | ------------------------------ | ----------------: |
| 2026-11-03 | Asset; item blank              |         24,075.00 |
| 2026-11-13 | Equipment/investment           |         15,718.00 |
| 2026-11-19 | Other, two entries             | 1,341.00 + 902.50 |
| 2026-11-22 | Shop reserve                   |          1,000.00 |
| 2026-11-23 | Payroll and other, two entries |   600.00 + 240.00 |
| Total      | Seven entries                  |         43,876.50 |

`ledgerRows`/`ledgerSummary` and `cashBetween` agree for these scopes and months. No employee advance or reimbursement contributes to the snapshot totals. Keep the Paragon scope; moving these expenses to LINE MAN would change their accounting meaning.

## Imported status display

Before this fix, three rows had native status `paid` but imported display labels overrode the native label in `ledgerRows`:

| Imported label       | Rows |    Amount |
| -------------------- | ---: | --------: |
| รอยืนยันเหตุผลการโอน |    2 |  1,460.00 |
| รอเคลียร์เงินสำรอง   |    1 | 20,000.00 |

These labels do not change calculations. `ledgerRows` now renders the native direction-specific status: จ่ายแล้ว for outgoing paid rows and รับแล้ว for incoming paid rows. The table, status filter and Excel export consume that same label. Original imported metadata remains intact, and native pending/cancelled statuses retain their meaning.

## Latent inconsistencies

These are not the cause of the current 43,876.50 difference and were not triggered in this snapshot:

- `ledgerSummary` and the Accounting footer count an outgoing pending expense's amount, while `expensesPaid` excludes it. Any correction must distinguish a pending manual expense from an unpaid or partly paid PO whose recorded payments still count.
- `ledgerRows` allocates supplier payments to PO rows without retaining each payment's date. The table groups the allocation by PO date, while `cashBetween` groups it by payment date. Payments across months can therefore disagree by month even when their all-time total agrees.

## Verification checklist

- [x] Recompute saved revision 102 totals by month and project; confirm same-scope ledger/cash parity.
- [x] Reconcile seven Paragon expenses and the capital-expenditure/profit difference.
- [x] Identify three imported display overrides with native `paid` status.
- [x] Verify outgoing paid rows display จ่ายแล้ว and incoming paid rows display รับแล้ว, including after unrelated edits.
- [x] Verify native pending and cancelled labels remain unchanged, and imported metadata remains intact.
- [x] Relevant unit tests: 13 passed (imported-accounting, cash-opening, brought-forward). Regression first failed on the original override, then passed with the fix.
- [x] `pnpm build` and `pnpm lint` passed.
- [x] Imported Accounting Storybook story checked in light and dark themes, plus phone width; play assertions pass.
- [ ] Full unit suite: 233 passed, one existing unrelated failure in `direct-meat-stock.test.ts:423` expects `ซ้ำ`, while the unchanged duplicate-name validator returns `มีรายการนี้อยู่แล้ว`.
- [ ] Local app view: existing dev server on port 3000 is in Supabase mode and requires sign-in. A second local server was refused by Next.js; the existing server was left running. No live data was changed.
