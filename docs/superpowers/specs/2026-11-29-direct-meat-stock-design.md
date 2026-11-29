# Direct meat stock

The Owner can manage meat types and receive or adjust smoked meat in the central warehouse from Stock without creating a PO. Existing seller/raw meat and smoking rounds retain their PO workflow.

- Keep Add meat above Stock. Put a pencil in the last column of each direct meat row and aggregate meat row. It opens the selected name and balance together; no separate adjust/type-management actions. New types are created inside Add meat. Reuse existing dialogs, tokens and config validation.
- Meat types retain stable ids and automatic RM codes. Editing names never replaces historical ids. Preserve removed types; this feature does not add deletion.
- Receive records a dated signed stock movement with a required reason. Adjust records the difference between a target nonnegative balance and the latest central total; adjustment is today only to avoid ambiguous historical counts.
- A new owner-only meatStock note stores meatType, signed qty and note, with no Lot. Reads apply normal edit/void history. No purchase, payable or cost is invented.
- Central balance equals existing smoked PO balances plus direct stock minus direct transfers. Direct stock transfers use existing transfer/receipt workflow, keyed by meatType without lotId. Branch scope exposes transfers, never the Owner stock adjustments.
- Saves rebuild against latestDatabase on conflicts. A concurrent type-list change asks the user to reopen rather than overwriting it.

## Approaches

Reuse purchase/smokeOrder notes would invent a PO and financial obligations, violating the request. Keeping raw numeric balances in config would discard traceability. A small new stock movement note preserves the append-only architecture and existing transfer/receipt behavior.

## Acceptance

Owner adds and renames meat types on Stock; receives meat with no PO; adjusts today's central balance with reason; transfers that meat to either branch immediately or awaiting confirmation. Existing PO quantities and finances remain unchanged. Edit/delete history recalculates direct stock. Stories cover dialogs, empty stock, mobile and theme switching. Unit tests, lint and production build pass.

## Row editor follow-up

The direct-row pencil edits its direct quantity; the aggregate-row pencil edits total central stock. Rename-only needs no stock reason and does not overwrite movements saved while the dialog was open. A changed quantity requires a reason and is rebuilt against the latest balance. A concurrent rename of the selected type asks the user to reopen; unrelated types are preserved. Name and quantity are saved as one database result.
