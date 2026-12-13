-- Migrations 20261002000004 and 20261002000005 (v2 note-taking): what a branch receives, and
-- what it and the Owner may write.
--   * scope_app_state: a branch gets its own entries, every Lot รมควัน and the stock lines of what
--     was bought for it (a payment, an expense into its warehouse), cut down, and the transfers
--     out of or into its stock; nothing of another branch, no PO เนื้อ, no cost. Its daily sheets
--     and opening stock are its own; every branch's `stockItem` (the one material list) reaches it.
--   * append_entries: the v2 branch kinds (the daily sheet, the opening stock and a list item
--     among them; no count any more), the four payment categories, changes to its own notes, the
--     receipt of a transfer sent to it.
--   * save_app_state: the Owner jots a branch's note only stamped "owner" for a real branch
--     (20261212000000; save_app_state_guard_test.sql covers it), but edits, deletes and undoes any
--     (20261129000001), and the branch receives those changes; an adjustment of a balance at the
--     branch (`stockAdjust`) reaches it as a stock line.
--   * Nobody but the Owner selects app_state directly.
-- tests/unit/server.test.ts runs the JS ports (src/lib/role-scope.ts, local-db.server.ts) on the
-- same state and cases, read from this file by their dollar-quote tags.
-- Run:  psql "$DATABASE_URL" -f supabase/tests/v2_app_state_test.sql

do $$
declare
  v_owner  uuid := gen_random_uuid();
  v_branch uuid := gen_random_uuid();
  v_loc    uuid;
  v_rev    bigint := 1;
  v_n      bigint;
  v_err    text;
  v_case   jsonb;
  v_seen   jsonb;
  v_want   jsonb;
  -- ov deletes r0; pw is a payroll payment, pe an edit of it, pv its delete; ps is what the Owner
  -- bought for มีนบุรี, pse an edit of that and psv the undo; pd is bought for ศาลาแดง; oe
  -- is the Owner's edit of มีนบุรี's sale; mc the Owner jotted for มีนบุรี; tw is a retired kind.
  -- xe is an expense bought into มีนบุรี's warehouse and xee an edit of it, xc one into the central
  -- warehouse; t1 is a transfer to มีนบุรี with a receipt, t2 one to ศาลาแดง, t3 one whose edit t3e names
  -- มีนบุรี and asks a receipt, t5 a draft, t6 one sent after the receipt date, t7 one with no receipt;
  -- t8 one the Owner re-addressed (t8e) from มีนบุรี to ศาลาแดง, t9 one ศาลาแดง received (r9) before the
  -- Owner re-addressed it (t9e) to มีนบุรี; t4
  -- one out of มีนบุรี that tv deleted. d1 and op1 are มีนบุรี's daily sheet and opening stock, d2 and
  -- op2 ศาลาแดง's; si is a row ศาลาแดง added to the material list and siv its delete of it.
  v_state constant jsonb := $state$
  {"version": 9,
   "config": {"boxPrice":"350","packKg":"0.12","packCost":"25","materialList":"[]","rawRiceBranches":"[\"ศาลาแดง\",\"มีนบุรี\"]","boxRecipe":"[]","products":"[{\"id\":\"box\",\"name\":\"กล่องมาตรฐาน\",\"items\":[]}]","productMoney":"[{\"id\":\"box\",\"price\":\"350\",\"cost\":\"25\"}]","meatTypes":"[{\"id\":\"meat\",\"name\":\"เนื้อ\"}]","ingredientList":"[{\"id\":\"ing-1\",\"code\":\"ING-0001\",\"name\":\"ข้าวเหนียว\",\"unit\":\"กก.\"}]","companyName":"x"},
   "lots": [
    {"id":"F1","poId":"PO-1","config":{},"values":{"price":"700","supplier":"Foodiva"}},
    {"id":"S1","poId":"SH-1","kind":"shipment","config":{"boxPrice":"350","packKg":"0.12"},"values":{"netPayable":"9","note":"x"}},
    {"id":"S2","poId":"SH-2","kind":"shipment","config":{},"values":{}}],
   "entries": [
    {"id":"s1","kind":"sale","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"boxes":"2","lineMan":"700","sales.grab":"50","meatCost":"9"}},
    {"id":"s2","kind":"sale","role":"branch","lotId":"","branch":"ศาลาแดง","date":"2026-09-01","values":{"boxes":"1","lineMan":"350"}},
    {"id":"r1","kind":"receive","role":"branch","lotId":"S1","branch":"มีนบุรี","date":"2026-09-01","values":{"kg":"3"}},
    {"id":"r0","kind":"receive","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"kg":"1"}},
    {"id":"ov","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"r0","targetKind":"receive"}},
    {"id":"m0","kind":"materials","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"count.m1":"5"}},
    {"id":"pw","kind":"pay","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"category":"payroll","amount":"25000","employee":"A","payer":"บริษัท"}},
    {"id":"pe","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"pw","targetKind":"pay","targetRole":"owner","targetBranch":"","from.category":"payroll","from.amount":"25000","to.amount":"26000"}},
    {"id":"pv","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"pw","targetKind":"pay"}},
    {"id":"ps","kind":"pay","role":"owner","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"category":"packaging","amount":"100","item":"m1","qty":"60","branch":"มีนบุรี","supplier":"x","fullAmount":"200","payer":"บริษัท"}},
    {"id":"pse","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"ps","targetKind":"pay","from.qty":"60","to.qty":"50","from.amount":"100","to.amount":"90"}},
    {"id":"psv","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"pse","targetKind":"entryEdit","reason":"x"}},
    {"id":"pd","kind":"pay","role":"owner","lotId":"","branch":"ศาลาแดง","date":"2026-09-01","values":{"category":"ingredient","amount":"9","item":"chili","qty":"7","branch":"ศาลาแดง"}},
    {"id":"pb","kind":"pay","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"category":"ingredient","amount":"120","item":"rice","qty":"20","payer":"A","fullAmount":"150"}},
    {"id":"oe","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"s1","targetKind":"sale","from.lineMan":"700","to.lineMan":"650","to.sales.grab":"40","to.meatCost":"8","to.boxes":"3"}},
    {"id":"mc","kind":"meatCount","role":"branch","actor":"owner","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"kg":"5"}},
    {"id":"po","kind":"purchase","role":"owner","lotId":"F1","branch":"","date":"2026-09-01","values":{"price":"700","orderedKg":"10"}},
    {"id":"tw","kind":"thaw","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"kg":"1"}},
    {"id":"xe","kind":"expense","role":"owner","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"item":"ตู้เย็น","sku":"SKU-0011","qty":"2","warehouse":"มีนบุรี","purpose":"project","project":"Nerdnuea x LINE MAN","amount":"9000","vendor":"x","reference":"R1"}},
    {"id":"xee","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"xe","targetKind":"expense","from.qty":"2","to.qty":"3","from.amount":"9000","to.amount":"9500"}},
    {"id":"xc","kind":"expense","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"item":"โต๊ะ","sku":"SKU-0012","qty":"4","warehouse":"central","purpose":"project","project":"Nerdnuea x LINE MAN","amount":"800"}},
    {"id":"t1","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1","receive":"confirm","receipt":"1"}},
    {"id":"t2","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"ศาลาแดง","qty":"1","receive":"confirm"}},
    {"id":"t3","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"","qty":"2","missing":"to"}},
    {"id":"t3e","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"t3","targetKind":"transfer","from.to":"","to.to":"มีนบุรี","to.receive":"confirm","to.receipt":"1","to.missing":""}},
    {"id":"t5","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1","draft":"1","receipt":"1"}},
    {"id":"t6","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-11","values":{"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1","receipt":"1"}},
    {"id":"t7","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1"}},
    {"id":"t8","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1","receipt":"1"}},
    {"id":"t8e","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"t8","targetKind":"transfer","from.to":"มีนบุรี","to.to":"ศาลาแดง"}},
    {"id":"t9","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"ศาลาแดง","qty":"1","receipt":"1"}},
    {"id":"r9","kind":"transferReceive","role":"branch","lotId":"","branch":"ศาลาแดง","date":"2026-09-01","values":{"transferId":"t9","receivedQty":"1"}},
    {"id":"t9e","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"t9","targetKind":"transfer","from.to":"ศาลาแดง","to.to":"มีนบุรี"}},
    {"id":"t4","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"sku":"SKU-0011","itemName":"ตู้เย็น","from":"มีนบุรี","to":"central","qty":"1"}},
    {"id":"tv","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"targetId":"t4","targetKind":"transfer"}},
    {"id":"d1","kind":"daily","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"sheet":"meat","used.meat":"3","waste.meat":"1","reason.meat":"x","reporter":"A"}},
    {"id":"d2","kind":"daily","role":"branch","lotId":"","branch":"ศาลาแดง","date":"2026-09-01","values":{"sheet":"meat","used.meat":"2","reporter":"B"}},
    {"id":"op1","kind":"opening","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","values":{"sheet":"meat","qty.meat":"10"}},
    {"id":"op2","kind":"opening","role":"branch","lotId":"","branch":"ศาลาแดง","date":"2026-09-01","values":{"sheet":"meat","qty.meat":"8"}},
    {"id":"si","kind":"stockItem","role":"branch","lotId":"","branch":"ศาลาแดง","date":"2026-09-01","values":{"id":"n1","name":"ถุงดำ","unit":"ถุง","sku":"SKU-0013"}},
    {"id":"siv","kind":"void","role":"branch","lotId":"","branch":"ศาลาแดง","date":"2026-09-01","values":{"targetId":"si","targetKind":"stockItem"}},
    {"id":"cf","kind":"config","role":"owner","lotId":"","branch":"","date":"2026-09-01","values":{"boxPrice":"350"}}
  ]}
  $state$;
  -- [id, values]: the entries มีนบุรี receives, in log order, each with the values it keeps.
  v_branch_sees constant jsonb := $branch$
  [
    ["s1", {"boxes":"2","lineMan":"700","sales.grab":"50"}],
    ["r1", {"kg":"3"}],
    ["r0", {"kg":"1"}],
    ["ov", {"targetId":"r0","targetKind":"receive"}],
    ["m0", {"count.m1":"5"}],
    ["ps", {"category":"packaging","item":"m1","qty":"60","branch":"มีนบุรี"}],
    ["pse", {"targetId":"ps","targetKind":"pay","to.qty":"50"}],
    ["psv", {"targetId":"pse","targetKind":"entryEdit"}],
    ["pb", {"category":"ingredient","amount":"120","item":"rice","qty":"20","payer":"A","fullAmount":"150"}],
    ["oe", {"targetId":"s1","targetKind":"sale","from.lineMan":"700","to.lineMan":"650","to.sales.grab":"40","to.boxes":"3"}],
    ["mc", {"kg":"5"}],
    ["xe", {"item":"ตู้เย็น","sku":"SKU-0011","qty":"2","warehouse":"มีนบุรี","purpose":"project","project":"Nerdnuea x LINE MAN"}],
    ["xee", {"targetId":"xe","targetKind":"expense","to.qty":"3"}],
    ["t1", {"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1","receive":"confirm","receipt":"1"}],
    ["t3", {"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"","qty":"2","missing":"to"}],
    ["t3e", {"targetId":"t3","targetKind":"transfer","from.to":"","to.to":"มีนบุรี","to.receive":"confirm","to.receipt":"1","to.missing":""}],
    ["t5", {"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1","draft":"1","receipt":"1"}],
    ["t6", {"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1","receipt":"1"}],
    ["t7", {"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1"}],
    ["t8", {"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"มีนบุรี","qty":"1","receipt":"1"}],
    ["t8e", {"targetId":"t8","targetKind":"transfer","from.to":"มีนบุรี","to.to":"ศาลาแดง"}],
    ["t9", {"sku":"SKU-0012","itemName":"โต๊ะ","from":"central","to":"ศาลาแดง","qty":"1","receipt":"1"}],
    ["t9e", {"targetId":"t9","targetKind":"transfer","from.to":"ศาลาแดง","to.to":"มีนบุรี"}],
    ["t4", {"sku":"SKU-0011","itemName":"ตู้เย็น","from":"มีนบุรี","to":"central","qty":"1"}],
    ["tv", {"targetId":"t4","targetKind":"transfer"}],
    ["d1", {"sheet":"meat","used.meat":"3","waste.meat":"1","reason.meat":"x","reporter":"A"}],
    ["op1", {"sheet":"meat","qty.meat":"10"}],
    ["si", {"id":"n1","name":"ถุงดำ","unit":"ถุง","sku":"SKU-0013"}],
    ["siv", {"targetId":"si","targetKind":"stockItem"}]
  ]
  $branch$;
  -- [id, kind, lotId, values, error]: appended one by one as มีนบุรี dated 2026-09-10; '' is accepted.
  v_appends constant jsonb := $appends$
  [
    ["a1", "pay", "", {"category": "ingredient", "amount": "5"}, ""],
    ["a2", "pay", "", {"category": "", "amount": "5", "missing": "category"}, ""],
    ["x", "pay", "", {"category": "meat", "amount": "5"}, "Payment category is not allowed for this account"],
    ["x", "pay", "", {"category": "payroll", "amount": "5"}, "Payment category is not allowed for this account"],
    ["a3", "daily", "", {"sheet": "meat", "used.meat": "4", "reporter": "A"}, ""],
    ["x", "meatCount", "", {"kg": "4"}, "Entry kind is not allowed for this account"],
    ["x", "materials", "", {"count.m1": "4"}, "Entry kind is not allowed for this account"],
    ["a4", "receive", "S1", {"kg": "2"}, ""],
    ["x", "receive", "S9", {"kg": "2"}, "Entry lot does not exist"],
    ["x", "thaw", "", {"kg": "1"}, "Entry kind is not allowed for this account"],
    ["x", "purchase", "", {"price": "1"}, "Entry kind is not allowed for this account"],
    ["x", "config", "", {"boxPrice": "1"}, "Entry kind is not allowed for this account"],
    ["e1", "entryEdit", "", {"targetId": "a1", "to.category": "other"}, ""],
    ["x", "entryEdit", "", {"targetId": "a1", "to.category": "meat"}, "Payment category is not allowed for this account"],
    ["x", "entryEdit", "", {"targetId": "ps", "to.qty": "1"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "s2", "to.boxes": "9"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "m0"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "tw"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "e1"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "nope"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "r0"}, "Entry is already deleted"],
    ["e2", "entryEdit", "S2", {"targetId": "r1", "fromLotId": "S1", "toLotId": "S2"}, ""],
    ["x", "entryEdit", "", {"targetId": "r1", "toLotId": "S9"}, "Edit cannot move an entry to another lot"],
    ["x", "entryEdit", "", {"targetId": "s1", "toLotId": "S2"}, "Edit cannot move an entry to another lot"],
    ["x", "entryEdit", "", {"targetId": "r1", "toDate": "2999-01-01"}, "Entry date is invalid or after today"],
    ["x", "void", "", {"targetId": "s2"}, "Void target is not an entry of this branch"],
    ["x", "void", "", {"targetId": "ov"}, "Void target is not an entry of this branch"],
    ["x", "void", "", {"targetId": "ps"}, "Void target is not an entry of this branch"],
    ["x", "void", "", {"targetId": "nope"}, "Void target is not an entry of this branch"],
    ["x", "void", "", {"targetId": "r0"}, "Entry is already deleted"],
    ["v1", "void", "", {"targetId": "mc"}, ""],
    ["x", "void", "", {"targetId": "mc"}, "Entry is already deleted"],
    ["v2", "void", "", {"targetId": "v1"}, ""],
    ["x", "void", "", {"targetId": "v2"}, "An undo cannot be undone"],
    ["v3", "void", "", {"targetId": "e1"}, ""],
    ["x", "void", "", {"targetId": "v3"}, "An undo cannot be undone"],
    ["v4", "void", "", {"targetId": "tw"}, ""],
    ["x", "sale", "", {"price.box.lineMan": "-1"}, "Sale money is invalid"],
    ["x", "sale", "", {"closed": "0"}, "Sale closed day is invalid"],
    ["a5", "transferReceive", "", {"transferId": "t1"}, ""],
    ["x", "transferReceive", "", {"transferId": "t3", "receivedQty": "3"}, "Received quantity is invalid"],
    ["x", "transferReceive", "", {"transferId": "t3", "receivedQty": "-1"}, "Received quantity is invalid"],
    ["x", "transferReceive", "", {"transferId": "t3", "receivedQty": "abc"}, "Received quantity is invalid"],
    ["x", "transferReceive", "", {"transferId": "t3", "checkNote": "x"}, "Only the Owner fills a receipt's check note"],
    ["x", "transferReceive", "", {"transferId": "t3", "receivedQty": "1.5"}, "A short receipt needs a note"],
    ["x", "transferReceive", "", {"transferId": "t3", "receivedQty": "1.5", "note": "  "}, "A short receipt needs a note"],
    ["a6", "transferReceive", "", {"transferId": "t3", "receivedQty": "1.5", "note": "ขาดมา"}, ""],
    ["x", "transferReceive", "", {"transferId": "t3"}, "Transfer is already received"],
    ["x", "transferReceive", "", {"transferId": "t1"}, "Transfer is already received"],
    ["x", "transferReceive", "", {"transferId": "t5"}, "Transfer is not one sent to this branch"],
    ["x", "transferReceive", "", {"transferId": "t7"}, "Transfer is not one sent to this branch"],
    ["x", "transferReceive", "", {"transferId": "t6"}, "Receipt is dated before the transfer"],
    ["x", "transferReceive", "", {"transferId": "t8"}, "Transfer is not one sent to this branch"],
    ["a10", "transferReceive", "", {"transferId": "t9"}, ""],
    ["x", "transferReceive", "", {"transferId": "t9"}, "Transfer is already received"],
    ["x", "transferReceive", "", {"transferId": "t2"}, "Transfer is not one sent to this branch"],
    ["x", "transferReceive", "", {"transferId": "t4"}, "Transfer is not one sent to this branch"],
    ["x", "transferReceive", "", {"transferId": "xe"}, "Transfer is not one sent to this branch"],
    ["x", "transferReceive", "", {"transferId": "nope"}, "Transfer is not one sent to this branch"],
    ["x", "entryEdit", "", {"targetId": "a5"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "t1", "to.qty": "9"}, "Edit target is not an entry of this branch"],
    ["x", "void", "", {"targetId": "t1"}, "Void target is not an entry of this branch"],
    ["a7", "daily", "", {"sheet": "meat", "used.meat": "1", "reporter": "A"}, ""],
    ["a8", "opening", "", {"sheet": "materials", "qty.m1": "5"}, ""],
    ["a9", "stockItem", "", {"id": "n2", "name": "ถุงซีล", "unit": "ถุง", "sku": "SKU-0014"}, "Entry kind is not allowed for this account"],
    ["e3", "entryEdit", "", {"targetId": "a3", "targetKind": "daily", "to.used.meat": "5"}, ""],
    ["e4", "entryEdit", "", {"targetId": "op1", "targetKind": "opening", "to.qty.meat": "12"}, ""],
    ["x", "entryEdit", "", {"targetId": "d2", "to.used.meat": "9"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "op2", "to.qty.meat": "9"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "a9", "to.name": "x"}, "Edit target is not an entry of this branch"],
    ["x", "entryEdit", "", {"targetId": "mc", "to.kg": "9"}, "Edit target is not an entry of this branch"],
    ["x", "void", "", {"targetId": "d2"}, "Void target is not an entry of this branch"],
    ["x", "void", "", {"targetId": "si"}, "Void target is not an entry of this branch"]
  ]
  $appends$;
begin
  create or replace function auth.uid() returns uuid language sql stable
    as $f$ select nullif(current_setting('test.uid', true), '')::uuid $f$;
  insert into auth.users (id, email) values (v_owner, 'owner@example.invalid'),
    (v_branch, 'minburi@example.invalid');
  insert into profiles (id, display_name, role, is_active) values
    (v_owner, 'owner', 'L1_OWNER', true), (v_branch, 'minburi', 'L2_BRANCH_ADMIN', true)
    on conflict (id) do update set role = excluded.role, is_active = true;
  insert into locations (code, name_th, kind) values ('MB-TEST', 'สาขามีนบุรี', 'BRANCH') returning id into v_loc;
  insert into user_locations (profile_id, location_id) values (v_branch, v_loc);
  -- The log as the accounts left it: written straight to the table, since no Owner save adds a
  -- branch's notes.
  insert into public.app_state (singleton, payload, revision, updated_by) values (true, v_state, v_rev, v_owner);

  -- scope_app_state: only what the branch may see, cut down.
  select jsonb_agg(jsonb_set(o, '{values}', b.pair -> 1) order by b.ord) into v_want
    from jsonb_array_elements(v_branch_sees) with ordinality b(pair, ord)
    join jsonb_array_elements(v_state -> 'entries') o on o ->> 'id' = b.pair ->> 0;
  v_seen := public.scope_app_state(v_state, array['มีนบุรี']);
  assert v_seen -> 'entries' = v_want, format('branch entries: %s', v_seen -> 'entries');
  assert v_seen -> 'lots' = '[
    {"id":"S1","poId":"SH-1","kind":"shipment","config":{"packKg":"0.12"},"values":{"note":"x"}},
    {"id":"S2","poId":"SH-2","kind":"shipment","config":{},"values":{}}]'::jsonb, format('branch lots: %s', v_seen -> 'lots');
  assert v_seen -> 'config' = '{"packKg":"0.12","materialList":"[]","rawRiceBranches":"[\"มีนบุรี\"]","boxRecipe":"[]","products":"[{\"id\":\"box\",\"name\":\"กล่องมาตรฐาน\",\"items\":[]}]","productMoney":"[{\"id\":\"box\",\"price\":\"350\",\"cost\":\"25\"}]","meatTypes":"[{\"id\":\"meat\",\"name\":\"เนื้อ\"}]","ingredientList":"[{\"id\":\"ing-1\",\"code\":\"ING-0001\",\"name\":\"ข้าวเหนียว\",\"unit\":\"กก.\"}]"}'::jsonb, format('branch config: %s', v_seen -> 'config');
  assert v_seen ->> 'version' = '9', 'branch version';
  -- Of the branches that count raw rice it is told its own alone (above), so nothing names the other
  -- but its rows of the shared material list (si, and siv, its delete of one), and a transfer the
  -- Owner re-addressed between the two (t8, t8e, t9, t9e), whole as every transfer it receives.
  assert (select string_agg(e::text, '') from jsonb_array_elements(v_seen -> 'entries') e
      where e ->> 'id' not in ('si', 'siv', 't8', 't8e', 't9', 't9e')) || (v_seen -> 'lots')::text || (v_seen -> 'config')::text
    not like '%ศาลาแดง%', 'the branch copy names the other branch';
  assert not exists (select 1 from jsonb_array_elements(v_seen -> 'entries') e where e ->> 'id' in ('d2', 'op2')),
    'the branch copy holds the other branch''s sheet';
  assert public.scope_app_state(v_state, array['ศาลาแดง']) -> 'config' ->> 'rawRiceBranches' = '["ศาลาแดง"]', 'the other branch''s own flag';
  assert public.scope_app_state(v_state, '{}'::text[]) -> 'config' ->> 'rawRiceBranches' = '[]', 'no branch, no flag';
  assert not public.scope_app_state(jsonb_set(v_state, '{config,rawRiceBranches}', '"x"'), array['มีนบุรี']) -> 'config' ? 'rawRiceBranches',
    'an unreadable list is dropped';
  assert public.scope_app_state(v_state, '{}'::text[]) -> 'entries' = '[]'::jsonb, 'an account with no branch sees entries';
  perform set_config('test.uid', v_branch::text, true);
  assert (select l.payload from public.load_app_state() l) = v_seen, 'branch load is not its scoped copy';

  perform set_config('test.uid', v_owner::text, true);
  assert (select l.payload from public.load_app_state() l) = v_state, 'owner load changed';

  -- append_entries, as มีนบุรี.
  perform set_config('test.uid', v_branch::text, true);
  for v_case in select x from jsonb_array_elements(v_appends) with ordinality t(x, ord) order by ord loop
    v_err := '';
    begin
      v_rev := public.append_entries(v_rev, jsonb_build_array(jsonb_build_object('id', v_case ->> 0, 'kind', v_case ->> 1,
        'role', 'branch', 'lotId', v_case ->> 2, 'branch', 'มีนบุรี', 'date', '2026-09-10', 'values', v_case -> 3)));
    exception when others then v_err := sqlerrm;
    end;
    assert v_err = v_case ->> 4, format('append %s: got %s', v_case, v_err);
  end loop;
  -- Who it says it is from is the account's: no actor, its role, its own branch, no lot.
  foreach v_case in array array[
    '[{"actor":"owner"}, "Entry actor does not match signed-in account"]',
    '[{"role":"owner"}, "Entry role does not match signed-in account"]',
    '[{"branch":"ศาลาแดง"}, "Entry branch does not match signed-in account"]',
    '[{"date":"2999-01-01"}, "Entry date is invalid or after today"]']::jsonb[] loop
    v_err := '';
    begin
      perform public.append_entries(v_rev, jsonb_build_array('{"id":"z1","kind":"daily","role":"branch","lotId":"",
        "branch":"มีนบุรี","date":"2026-09-10","values":{"sheet":"meat"}}'::jsonb || (v_case -> 0)));
    exception when others then v_err := sqlerrm;
    end;
    assert v_err = v_case ->> 1, format('append %s: got %s', v_case, v_err);
  end loop;
  v_err := '';
  begin
    perform public.append_entries(v_rev, '[]'::jsonb, '[{"id":"S1","values":{"note":"mine"}}]'::jsonb);
  exception when others then v_err := sqlerrm;
  end;
  assert v_err = 'Only an owner can change lots', format('branch lot change: got %s', v_err);
  select l.payload into v_seen from public.load_app_state() l;
  assert (select string_agg(e ->> 'id', ',' order by ord) from jsonb_array_elements(v_seen -> 'entries') with ordinality t(e, ord))
    = 's1,r1,r0,ov,m0,ps,pse,psv,pb,oe,mc,xe,xee,t1,t3,t3e,t5,t6,t7,t8,t8e,t9,t9e,t4,tv,d1,op1,si,siv,a1,a2,a3,a4,e1,e2,v1,v2,v3,a5,a6,a10,a7,a8,e3,e4', format('branch load after its appends: %s', v_seen -> 'entries');

  -- save_app_state, as the Owner. Stored history is not to change.
  perform set_config('test.uid', v_owner::text, true);
  select l.payload into v_seen from public.load_app_state() l;
  assert (select string_agg(e ->> 'id', ',' order by ord) from jsonb_array_elements(v_seen -> 'entries') with ordinality t(e, ord))
    like '%,cf,a1,a2,a3,a4,e1,e2,v1,v2,v3,v4,a5,a6,a10,a7,a8,e3,e4', 'the log is not what was appended';
  v_err := '';
  begin
    perform public.save_app_state(jsonb_set(v_seen, '{entries,0,values,boxes}', '"9"'), v_rev);
  exception when others then v_err := sqlerrm;
  end;
  assert v_err = 'Existing history cannot be changed', format('owner history: got %s', v_err);
  v_err := '';
  begin
    perform public.save_app_state(jsonb_set(v_seen, '{entries}', (v_seen -> 'entries') || '[
      {"id":"o4","kind":"pay","role":"owner","actor":"owner","lotId":"","branch":"","date":"2026-09-10","values":{}}]'::jsonb), v_rev);
  exception when others then v_err := sqlerrm;
  end;
  assert v_err = 'Entry actor does not match signed-in account', format('owner actor on its own entry: got %s', v_err);
  -- A branch's notes are the branch's to jot: the Owner jots none unless stamped "owner".
  foreach v_case in array array[
    '{"kind":"sale","role":"branch","branch":"ศาลาแดง","values":{"boxes":"1","lineMan":"350"}}',
    '{"kind":"receive","role":"branch","branch":"ศาลาแดง","values":{"kg":"1"}}',
    '{"kind":"transferReceive","role":"branch","branch":"มีนบุรี","values":{"transferId":"t1"}}',
    '{"kind":"daily","role":"branch","branch":"มีนบุรี","values":{"sheet":"meat","used.meat":"1"}}',
    '{"kind":"opening","role":"branch","branch":"มีนบุรี","values":{"sheet":"meat","qty.meat":"1"}}',
    '{"kind":"stockItem","role":"branch","branch":"มีนบุรี","values":{"id":"n3","name":"x"}}']::jsonb[] loop
    v_err := '';
    begin
      perform public.save_app_state(jsonb_set(v_seen, '{entries}', (v_seen -> 'entries')
        || jsonb_build_array('{"id":"o1","lotId":"","branch":"","date":"2026-09-10"}'::jsonb || v_case)), v_rev);
    exception when others then v_err := sqlerrm;
    end;
    assert v_err = 'Only a branch account writes a branch''s notes', format('owner save %s: got %s', v_case, v_err);
  end loop;
  -- Its edit, delete and undo of a branch's note it saves (oe is its old edit of s1, ov its old
  -- delete of r0), and an adjustment of a balance at มีนบุรี; มีนบุรี receives all of them, the
  -- adjustment cut down to a stock line.
  select s.revision into v_rev from public.save_app_state(jsonb_set(v_seen, '{entries}', (v_seen -> 'entries') || '[
    {"id":"o5","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-10","values":{"targetId":"d1","targetKind":"daily","to.used.meat":"9"}},
    {"id":"o6","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-10","values":{"targetId":"si","targetKind":"stockItem"}},
    {"id":"o7","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-10","values":{"targetId":"oe","targetKind":"entryEdit"}},
    {"id":"o8","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-10","values":{"targetId":"ov","targetKind":"void"}},
    {"id":"o9","kind":"stockAdjust","role":"owner","lotId":"","branch":"มีนบุรี","date":"2026-09-10","values":{"item":"โต๊ะ","itemName":"โต๊ะ","sku":"SKU-0012","warehouse":"มีนบุรี","qty":"-1","note":"นับจริง"}}]'::jsonb), v_rev) s;
  perform set_config('test.uid', v_branch::text, true);
  select l.payload into v_want from public.load_app_state() l;
  assert (select string_agg(e ->> 'id', ',' order by ord) from jsonb_array_elements(v_want -> 'entries') with ordinality t(e, ord))
    like '%,e3,e4,o5,o6,o7,o8,o9', format('branch load after the owner''s changes: %s', v_want -> 'entries');
  assert v_want -> 'entries' -> -1 -> 'values' = '{"item":"โต๊ะ","sku":"SKU-0012","warehouse":"มีนบุรี","qty":"-1"}'::jsonb,
    format('branch adjustment: %s', v_want -> 'entries' -> -1);
  perform set_config('test.uid', v_owner::text, true);
  select l.payload into v_seen from public.load_app_state() l;
  -- Its own notes and settings it saves.
  select s.revision into v_rev from public.save_app_state(jsonb_set(jsonb_set(v_seen, '{config,boxPrice}', '"360"'), '{entries}', (v_seen -> 'entries') || '[
    {"id":"o2","kind":"pay","role":"owner","lotId":"","branch":"","date":"2026-09-10","values":{"category":"payroll","amount":"9"}},
    {"id":"o3","kind":"config","role":"owner","lotId":"","branch":"","date":"2026-09-10","values":{"boxPrice":"360"}}]'::jsonb), v_rev) s;

  -- Nobody but the Owner selects app_state directly.
  set local role authenticated;
  select count(*) into v_n from public.app_state;
  assert v_n = 1, 'owner lost its direct read on app_state';
  perform set_config('test.uid', v_branch::text, true);
  select count(*) into v_n from public.app_state;
  assert v_n = 0, 'branch can select app_state directly';
  reset role;

  assert not has_function_privilege('authenticated', 'public.scope_app_state(jsonb, text[])', 'execute'), 'a helper is callable';
  assert not has_function_privilege('anon', 'public.append_entries(bigint, jsonb, jsonb)', 'execute')
    and not has_function_privilege('anon', 'public.save_app_state(jsonb, bigint)', 'execute')
    and not has_function_privilege('anon', 'public.load_app_state()', 'execute'), 'anon can call an RPC';
  assert has_function_privilege('authenticated', 'public.append_entries(bigint, jsonb, jsonb)', 'execute')
    and has_function_privilege('authenticated', 'public.save_app_state(jsonb, bigint)', 'execute')
    and has_function_privilege('authenticated', 'public.load_app_state()', 'execute'), 'authenticated cannot call an RPC';
  assert to_regprocedure('public.strip_sale_money(jsonb)') is null and to_regprocedure('public.strip_sale_money_entries(jsonb)') is null
    and to_regprocedure('public.restore_sale_money(jsonb, jsonb, jsonb)') is null
    and to_regprocedure('public.current_sale_money(jsonb, text)') is null and to_regprocedure('public.sale_money_number(text)') is null
    and to_regprocedure('public.branch_day_closed(jsonb, text, text)') is null
    and to_regprocedure('public.manager_hidden(jsonb, jsonb)') is null and to_regprocedure('public.manager_strip_values(jsonb)') is null
    and to_regprocedure('public.manager_strip_entries(jsonb)') is null
    and to_regprocedure('public.manager_restore_entries(jsonb, jsonb)') is null, 'a dropped helper is still there';

  raise exception 'V2_APP_STATE_TEST_PASSED';
end $$;
