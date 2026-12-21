# Product

<!-- impeccable:product-schema 1 -->

## Platform

web

## Users

- **Owner** (`/owner`): runs the shop, sees everything including sales, payroll and profit. Opens the app to check how the shop is doing and to jot the steps of the partners (the meat supplier and the smoker).
- **Branch accounts** (`/branch`: ศาลาแดง, มีนบุรี): jot the day's sales, receipts and counts, mostly on a phone.

Foodiva (meat supplier) and Chef House (smoker) are partners, not users.

## Product Purpose

A note-taking app for the accounts and stock of a meat supply chain. Accounts jot notes; the web works out every figure (stock, cost, money, P&L) from the append-only entry log. Nothing computed is stored. Success: the Owner trusts the figures without keeping a spreadsheet beside it.

## Operating Context

- The UI is in Thai; page names are English.
- Any note can be jotted at any time, backdated or not; there is no forced order. A missing core field is saved and shown as "ยังไม่ได้จด".
- Sales are jotted per branch per day, per sales channel; each channel has a GP percentage.
- Pages of a project sit in a sidebar section named after it. The shop's project is "Nerdnuea x Delivery" (slug `nn-x-delivery`); the Owner may create more.

## Capabilities and Constraints

- Confirmed 2026-11-29: every Overview is a Financial Overview of its company or project: money in and out, remaining money, outstanding receipts and payments, revenue and operating profit, switchable between a month and a year. The company's Overview combines all projects; a project's Overview shows its own finances.
- Undecided: how a second project is stored (today every PO and sale belongs to the one project).
- The domain core (`src/lib/store`) is pure; every change goes through `mutate`.

## Brand Commitments

- Token system in `src/styles/tokens.css`: slate neutrals, blue accent, a hue-neutral charcoal dark theme; Noto Sans Thai Looped.
- Button colours express meaning: red cancels or removes, green confirms or saves, and blue is a general action. Solid fill marks the primary action; subtle fill and outlines mark secondary actions, independently of colour.
- Confirmation popups always use 「ยกเลิก」 on the left and 「ยืนยัน」 on the right. Keep action details in the title and message. All cancel/save pairs, including inline row editing, follow the same order.
- State colours are business rules: green is money in, red is money out, amber is a warning.

## Evidence on Hand

- Spec: vault `Spec/Account Stocking v2/Spec v2.md`.
- Sample data set: `src/lib/store/demo.ts`. It holds one project; figures for other projects in a mock are synthetic and must be labelled so.

## Product Principles

1. Numbers are the product: tabular, aligned, always traceable to the notes behind them.
2. Never invent a figure: what is not jotted is shown as not jotted.
3. Each account sees only what it may see.
4. The same vocabulary on every page; familiarity over surprise.
