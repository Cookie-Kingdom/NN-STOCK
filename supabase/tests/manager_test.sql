-- Migration 20261220000000_manager_role: what a Manager receives, and what it may write.
--   * scope_manager_state: every kind but the shop's money in; a sale cut to its pieces and its
--     expense, with its changes; no setting that holds a price, a channel or a balance.
--   * append_manager_entries: its own kinds, never meat, changes to its own entries only; new rows
--     of the materials and the ingredients, the stored ones left as they are.
--   * manager_attachment_keys: the files of what it receives, not a sale's nor an income's.
--   * save_app_state and append_entries refuse it; nobody but it may use its RPC; it selects no
--     app_state directly.
-- tests/unit/manager.test.ts runs the JS ports (src/lib/role-scope.ts, local-db.server.ts) on the
-- same state and cases, read from this file by their dollar-quote tags.
-- Run:  psql "$DATABASE_URL" -f supabase/tests/manager_test.sql

do $$
declare
  v_owner   uuid := gen_random_uuid();
  v_manager uuid := gen_random_uuid();
  v_branch  uuid := gen_random_uuid();
  v_loc     uuid;
  v_rev     bigint;
  v_err     text;
  v_case    jsonb;
  v_seen    jsonb;
  v_want    jsonb;
  v_entry   jsonb;
  -- 9999nnn marks the money in: none of it may reach the Manager. se edits the sale s1 and sv
  -- undoes that, sd deletes s2; ie edits the income in and iv undoes that. mp, mx, mr, mt are the
  -- Manager's: oe is the Owner's edit of mp, mrv the Manager's delete of mr, ov the Owner's of mt.
  v_state constant jsonb := $state$
  {"version":9,
   "config":{"packKg":"0.12","boxPrice":"9999001","productMoney":"[{\"id\":\"box\",\"price\":\"9999002\"}]",
     "salesChannels":"[{\"key\":\"lineMan\",\"name\":\"LINE MAN\",\"gp\":\"9999003\"}]",
     "cashOpeningBalances":"[{\"amount\":\"9999004\"}]","unknownSetting":"9999005","materialListAfter":"st0",
     "materialList":"[{\"id\":\"m1\",\"code\":\"MAT-0001\",\"name\":\"Bag\",\"unit\":\"ถุง\"},{\"id\":\"m2\",\"code\":\"MAT-0002\",\"name\":\"ชื่อเดิม\",\"unit\":\"ชิ้น\"},{\"id\":\"m3\",\"code\":\"MAT-0003\",\"name\":\"ลบแล้ว\",\"unit\":\"ชิ้น\",\"removed\":\"1\"}]"},
   "lots":[
     {"id":"P1","poId":"PO-1","values":{"price":"700"},"config":{"boxPrice":"9999006","packKg":"0.12"}},
     {"id":"S1","poId":"SO-1","kind":"shipment","values":{"meatType":"meat"},"config":{}}],
   "entries":[
     {"id":"p1","kind":"purchase","role":"owner","lotId":"P1","branch":"","date":"2026-09-01","at":"","values":{"price":"700"}},
     {"id":"s1","kind":"sale","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","at":"","values":{"boxes":"10","product.p1":"2","lineMan":"9999010","sales.grab":"9999011","salesTotal":"9999012","expense":"150","payer":"น้องฝน","note":"ขายได้ 9999013","attachment":"a.jpg","attachmentStorageKey":"pay/sale"}},
     {"id":"se","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-01","at":"","values":{"targetId":"s1","targetKind":"sale","reason":"ยอดผิด 9999014","from.boxes":"10","to.boxes":"11","from.lineMan":"9999010","to.lineMan":"9999015","to.attachmentStorageKey":"pay/sale2"}},
     {"id":"sv","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-01","at":"","values":{"targetId":"se","targetKind":"entryEdit","reason":"9999016"}},
     {"id":"s2","kind":"sale","role":"branch","lotId":"","branch":"ศาลาแดง","date":"2026-09-02","at":"","values":{"boxes":"1","missing":"lineMan"}},
     {"id":"sd","kind":"void","role":"branch","lotId":"","branch":"ศาลาแดง","date":"2026-09-02","at":"","values":{"targetId":"s2","targetKind":"sale","reason":"9999017"}},
     {"id":"in","kind":"income","role":"owner","lotId":"","branch":"","date":"2026-09-02","at":"","values":{"amount":"9999020","attachmentStorageKey":"purchase/income"}},
     {"id":"ie","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-02","at":"","values":{"targetId":"in","to.amount":"9999021"}},
     {"id":"iv","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-02","at":"","values":{"targetId":"ie","reason":"9999022"}},
     {"id":"qt","kind":"quotation","role":"owner","lotId":"","branch":"","date":"2026-09-02","at":"","values":{"items":"9999023"}},
     {"id":"gr","kind":"goodsReceipt","role":"owner","lotId":"","branch":"","date":"2026-09-02","at":"","values":{"items":"9999024"}},
     {"id":"cf","kind":"config","role":"owner","lotId":"","branch":"","date":"2026-09-02","at":"","values":{"boxPrice":"9999025"}},
     {"id":"er","kind":"editRequest","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-02","at":"","values":{"to.lineMan":"9999026"}},
     {"id":"nk","kind":"aKindOfTomorrow","role":"owner","lotId":"","branch":"","date":"2026-09-02","at":"","values":{"amount":"9999027"}},
     {"id":"x1","kind":"expense","role":"owner","lotId":"","branch":"","date":"2026-09-03","at":"","values":{"item":"ตู้เย็น","amount":"500","attachment":"a.pdf\nb.pdf","attachmentStorageKey":"purchase/a\npurchase/b"}},
     {"id":"xe","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-03","at":"","values":{"targetId":"x1","to.attachmentStorageKey":"purchase/c"}},
     {"id":"tm","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-09-03","at":"","values":{"meatType":"meat-cooked","from":"central","to":"มีนบุรี","qty":"5"}},
     {"id":"mp","kind":"pay","role":"owner","actor":"manager","lotId":"","branch":"มีนบุรี","date":"2026-09-04","at":"","values":{"category":"packaging","amount":"100","item":"m1","qty":"5","branch":"มีนบุรี","attachmentStorageKey":"payroll/mp"}},
     {"id":"oe","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-09-04","at":"","values":{"targetId":"mp","to.amount":"90"}},
     {"id":"mx","kind":"expense","role":"owner","actor":"manager","lotId":"","branch":"มีนบุรี","date":"2026-09-04","at":"","values":{"item":"ถุง","sku":"MAT-0001","warehouse":"มีนบุรี","qty":"5","amount":"50"}},
     {"id":"mr","kind":"reimburse","role":"owner","actor":"manager","lotId":"","branch":"","date":"2026-09-04","at":"","values":{"payer":"น้องฝน","amount":"10"}},
     {"id":"mrv","kind":"void","role":"owner","actor":"manager","lotId":"","branch":"","date":"2026-09-04","at":"","values":{"targetId":"mr","targetKind":"reimburse"}},
     {"id":"mt","kind":"transfer","role":"owner","actor":"manager","lotId":"","branch":"","date":"2026-09-04","at":"","values":{"item":"ถุง","sku":"MAT-0001","from":"central","to":"มีนบุรี","qty":"5"}},
     {"id":"ov","kind":"void","role":"owner","lotId":"","branch":"","date":"2026-09-04","at":"","values":{"targetId":"mt","targetKind":"transfer"}},
     {"id":"st0","kind":"stockItem","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-05","at":"","values":{"id":"m1","sku":"MAT-0001","name":"ชื่อก่อนแก้"}},
     {"id":"st1","kind":"stockItem","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-05","at":"","values":{"id":"mb","sku":"MAT-0040","name":"ของสาขา"}},
     {"id":"st2","kind":"stockItem","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-05","at":"","values":{"id":"m2","sku":"MAT-0002","name":"ชื่อใหม่"}},
     {"id":"st3","kind":"stockItem","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-05","at":"","values":{"id":"mv","sku":"MAT-0050","name":"ที่ลบ"}},
     {"id":"st4","kind":"void","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-05","at":"","values":{"targetId":"st3","targetKind":"stockItem"}}]}
  $state$::jsonb;
  -- What the Manager receives, in order: [id, values], null for an entry sent whole.
  v_sees constant jsonb := $sees$
  [["p1",null],
   ["s1",{"boxes":"10","product.p1":"2","expense":"150","payer":"น้องฝน"}],
   ["se",{"targetId":"s1","targetKind":"sale","from.boxes":"10","to.boxes":"11"}],
   ["sv",{"targetId":"se","targetKind":"entryEdit"}],
   ["s2",{"boxes":"1","missing":"lineMan"}],
   ["sd",{"targetId":"s2","targetKind":"sale"}],
   ["x1",null],["xe",null],["tm",null],["mp",null],["oe",null],["mx",null],["mr",null],["mrv",null],["mt",null],
   ["ov",null],["st0",null],["st1",null],["st2",null],["st3",null],["st4",null]]
  $sees$::jsonb;
  -- append_manager_entries, in order: [what it changes of a plain expense, error or ""].
  v_appends constant jsonb := $appends$
  [[{"id":"a1"},""],
   [{"id":"a2","kind":"pay","values":{"category":"meat","amount":"1","supplier":"Foodiva"}},""],
   [{"id":"a3","kind":"pay","branch":"ศาลาแดง","values":{"category":"packaging","item":"m1","qty":"1","branch":"ศาลาแดง"}},""],
   [{"id":"a4","kind":"reimburse","values":{"payer":"น้องฝน","amount":"1"}},""],
   [{"id":"a5","kind":"stockAdjust","branch":"มีนบุรี","values":{"item":"ถุง","sku":"MAT-0001","warehouse":"มีนบุรี","qty":"0"}},""],
   [{"id":"a6","kind":"transfer","values":{"item":"ถุง","sku":"MAT-0001","from":"central","to":"มีนบุรี","qty":"1"}},""],
   [{"id":"b1","actor":"owner"},"Entry actor does not match signed-in account"],
   [{"id":"b2","actor":null},"Entry actor does not match signed-in account"],
   [{"id":"b3","role":"branch"},"Entry role does not match signed-in account"],
   [{"id":"b4","kind":"income"},"Entry kind is not allowed for this account"],
   [{"id":"b5","kind":"config"},"Manager accounts only add materials and ingredients"],
   [{"id":"b6","kind":"meatStock"},"Entry kind is not allowed for this account"],
   [{"id":"b7","kind":"purchase"},"Entry kind is not allowed for this account"],
   [{"id":"b8","kind":"sale"},"Entry kind is not allowed for this account"],
   [{"id":"x1"},"Entry id must be unique"],
   [{"id":""},"Entry id must be unique"],
   [{"id":"b9","date":"2999-01-01"},"Entry date is invalid or after today"],
   [{"id":"b10","date":"x"},"Entry date is invalid or after today"],
   [{"id":"b11","extra":"1"},"Invalid application state"],
   [{"id":"b12","values":{"amount":1}},"Invalid application state"],
   [{"id":"b13","values":{"meatType":["meat"]}},"Invalid application state"],
   [{"id":"b14","at":null},"Invalid application state"],
   [{"id":"b15","branch":"มีนบุรี"},"Entry branch does not match its values"],
   [{"id":"b16","values":{"warehouse":"มีนบุรี"}},"Entry branch does not match its values"],
   [{"id":"b17","kind":"pay","branch":"x","values":{"branch":"x"}},"Entry branch does not match its values"],
   [{"id":"b18","lotId":"P1"},"Only an owner allocates meat"],
   [{"id":"b19","kind":"transfer","values":{"meatType":"meat-cooked","from":"central","to":"มีนบุรี","qty":"1"}},"Only an owner allocates meat"],
   [{"id":"b20","kind":"stockAdjust","values":{"item":"meat-cooked","warehouse":"central","qty":"1"}},"Only an owner allocates meat"],
   [{"id":"b21","kind":"stockAdjust","values":{"item":"x","sku":"CM-0001","warehouse":"central","qty":"1"}},"Only an owner allocates meat"],
   [{"id":"b22","kind":"pay","branch":"มีนบุรี","values":{"item":"meat","qty":"1","branch":"มีนบุรี"}},"Only an owner allocates meat"],
   [{"id":"e1","kind":"entryEdit","values":{"targetId":"mx","to.amount":"60"}},""],
   [{"id":"e2","kind":"entryEdit","values":{"targetId":"mp","to.amount":"80","toDate":"2026-09-03"}},""],
   [{"id":"c1","kind":"entryEdit","values":{"targetId":"mx","to.sku":"RM-0001"}},"Only an owner allocates meat"],
   [{"id":"c2","kind":"entryEdit","values":{"targetId":"mx","to.meatType":"meat"}},"Only an owner allocates meat"],
   [{"id":"c3","kind":"entryEdit","values":{"targetId":"mx","toLotId":"S1"}},"Only an owner allocates meat"],
   [{"id":"c4","kind":"entryEdit","values":{"targetId":"mx","toDate":"2999-01-01"}},"Entry date is invalid or after today"],
   [{"id":"c5","kind":"entryEdit","values":{"targetId":"mx","to.warehouse":"ศาลาแดง"}},"Edit cannot move an entry to another branch"],
   [{"id":"c6","kind":"entryEdit","values":{"targetId":"mp","to.branch":"ศาลาแดง"}},"Edit cannot move an entry to another branch"],
   [{"id":"c7","kind":"entryEdit","values":{"targetId":"x1","to.amount":"1"}},"Change target is not an entry of this account"],
   [{"id":"c8","kind":"entryEdit","values":{"targetId":"s1","to.boxes":"1"}},"Change target is not an entry of this account"],
   [{"id":"c9","kind":"entryEdit","values":{"targetId":"cf"}},"Change target is not an entry of this account"],
   [{"id":"c10","kind":"entryEdit","values":{"targetId":"e1"}},"Change target is not an entry of this account"],
   [{"id":"c11","kind":"entryEdit","values":{}},"Change target is not an entry of this account"],
   [{"id":"c12","kind":"entryEdit","values":{"targetId":"mr"}},"Entry is already deleted"],
   [{"id":"d1","kind":"void","values":{"targetId":"oe"}},"Change target is not an entry of this account"],
   [{"id":"d2","kind":"void","values":{"targetId":"ov"}},"Change target is not an entry of this account"],
   [{"id":"d3","kind":"void","values":{"targetId":"mt"}},"Entry is already deleted"],
   [{"id":"d4","kind":"void","values":{"targetId":"x1"}},"Change target is not an entry of this account"],
   [{"id":"v1","kind":"void","values":{"targetId":"e1"}},""],
   [{"id":"v2","kind":"void","values":{"targetId":"mrv"}},""],
   [{"id":"d5","kind":"void","values":{"targetId":"v1"}},"An undo cannot be undone"],
   [{"id":"v3","kind":"void","values":{"targetId":"a1"}},""],
   [{"id":"k1","kind":"config","values":{"materialList":"[{\"id\":\"mn\",\"code\":\"MAT-0060\",\"name\":\"ซองใส\",\"unit\":\"ซอง\"},{\"id\":\"mo\",\"code\":\"MAT-0061\",\"name\":\"ชื่อเดิม\",\"unit\":\"ชิ้น\"}]"}},""],
   [{"id":"k2","kind":"config","values":{"ingredientList":"[{\"id\":\"ing-a\",\"code\":\"ING-0001\",\"name\":\"เกลือ\",\"unit\":\"กก.\"}]"}},""],
   [{"id":"k4","kind":"config","values":{"ingredientList":"[{\"id\":\"ing-pd-a\",\"code\":\"PD-0001\",\"name\":\"น้ำพริกกล่อง\",\"unit\":\"กล่อง\"}]"}},""],
   [{"id":"k10","kind":"config","values":{"materialList":"[{\"id\":\"mn\",\"code\":\"MAT-0060\",\"name\":\"ซองใส\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k11","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0060\",\"name\":\"ซองใส\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k12","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0062\",\"name\":\"ซองใส\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k13","kind":"config","values":{"materialList":"[{\"id\":\"m1\",\"code\":\"MAT-0062\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k14","kind":"config","values":{"materialList":"[{\"id\":\"mb\",\"code\":\"MAT-0062\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k15","kind":"config","values":{"materialList":"[{\"id\":\"mv\",\"code\":\"MAT-0062\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k16","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0001\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k17","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0040\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k18","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0050\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k19","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0062\",\"name\":\"BAG\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k20","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0062\",\"name\":\"ของสาขา\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k21","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0062\",\"name\":\"ลบแล้ว\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k22","kind":"config","values":{"materialList":"[{\"id\":\"my\",\"code\":\"MAT-0062\",\"name\":\"x\",\"unit\":\"ซอง\"},{\"id\":\"mz\",\"code\":\"MAT-0063\",\"name\":\"X\",\"unit\":\"ซอง\"}]"}},"Settings row is already in use"],
   [{"id":"k3","kind":"config","values":{"materialList":"[{\"id\":\"mf\",\"code\":\"MAT-0063\",\"name\":\"ที่ลบ\",\"unit\":\"\"}]"}},""],
   [{"id":"k23","kind":"config","values":{"materialList":"[{\"id\":\"meat\",\"code\":\"MAT-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k24","kind":"config","values":{"materialList":"[{\"id\":\"meat-x\",\"code\":\"MAT-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k25","kind":"config","values":{"materialList":"[{\"id\":\"ing-x\",\"code\":\"MAT-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k26","kind":"config","values":{"materialList":"[{\"id\":\"rice\",\"code\":\"MAT-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k27","kind":"config","values":{"materialList":"[{\"id\":\"a.b\",\"code\":\"MAT-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k28","kind":"config","values":{"materialList":"[{\"id\":\"\",\"code\":\"MAT-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k29","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-64\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k30","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-00064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k31","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"mat-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k32","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"ING-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k33","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"RM-0064\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k34","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-1234567890\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k35","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"\",\"name\":\"x\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k36","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0064\",\"name\":\"\",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k37","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0064\",\"name\":\" \",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k38","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0064\",\"name\":\"x \",\"unit\":\"ซอง\"}]"}},"Settings row is not valid"],
   [{"id":"k39","kind":"config","values":{"ingredientList":"[{\"id\":\"mz\",\"code\":\"ING-0002\",\"name\":\"พริก\",\"unit\":\"กก.\"}]"}},"Settings row is not valid"],
   [{"id":"k40","kind":"config","values":{"ingredientList":"[{\"id\":\"ing-n\",\"code\":\"MAT-0064\",\"name\":\"พริก\",\"unit\":\"กก.\"}]"}},"Settings row is not valid"],
   [{"id":"k41","kind":"config","values":{"ingredientList":"[{\"id\":\"ing-n\",\"code\":\"ING-0002\",\"name\":\"เกลือ\",\"unit\":\"กก.\"}]"}},"Settings row is already in use"],
   [{"id":"k42","kind":"config","values":{"ingredientList":"[{\"id\":\"ing-n\",\"code\":\"ING-0001\",\"name\":\"พริก\",\"unit\":\"กก.\"}]"}},"Settings row is already in use"],
   [{"id":"k57","kind":"config","values":{"ingredientList":"[{\"id\":\"ing-pd-b\",\"code\":\"ING-0002\",\"name\":\"ซอส\",\"unit\":\"ขวด\"}]"}},"Settings row is not valid"],
   [{"id":"k58","kind":"config","values":{"ingredientList":"[{\"id\":\"ing-n\",\"code\":\"PD-0002\",\"name\":\"ซอส\",\"unit\":\"ขวด\"}]"}},"Settings row is not valid"],
   [{"id":"k59","kind":"config","values":{"ingredientList":"[{\"id\":\"ing-pd-b\",\"code\":\"PD-0001\",\"name\":\"ซอส\",\"unit\":\"ขวด\"}]"}},"Settings row is already in use"],
   [{"id":"k43","kind":"config","values":{"materialList":"[]"}},"Invalid application state"],
   [{"id":"k44","kind":"config","values":{"materialList":"{}"}},"Invalid application state"],
   [{"id":"k45","kind":"config","values":{"materialList":"[\"x\"]"}},"Invalid application state"],
   [{"id":"k46","kind":"config","values":{"materialList":"[{\"id\":\"mn\",\"code\":\"MAT-0060\",\"name\":\"ซองใส\",\"unit\":\"ซอง\",\"removed\":\"1\"}]"}},"Invalid application state"],
   [{"id":"k47","kind":"config","values":{"materialList":"[{\"id\":\"mn\",\"code\":\"MAT-0060\",\"name\":\"ซองใส\",\"unit\":\"ซอง\",\"price\":\"5\"}]"}},"Invalid application state"],
   [{"id":"k48","kind":"config","values":{"materialList":"[{\"id\":\"mn\",\"code\":\"MAT-0060\",\"name\":\"ซองใส\",\"unit\":5}]"}},"Invalid application state"],
   [{"id":"k49","kind":"config","values":{"materialList":"[{\"id\":\"mz\",\"code\":\"MAT-0064\",\"name\":\"x\"}]"}},"Invalid application state"],
   [{"id":"k50","kind":"config","values":{"materialList":"x"}},"Invalid application state"],
   [{"id":"k51","kind":"config","values":{}},"Invalid application state"],
   [{"id":"k52","kind":"config","values":{"materialListAfter":""}},"Manager accounts only add materials and ingredients"],
   [{"id":"k53","kind":"config","values":{"boxPrice":"1"}},"Manager accounts only add materials and ingredients"],
   [{"id":"k54","kind":"config","values":{"meatTypes":"[]"}},"Manager accounts only add materials and ingredients"],
   [{"id":"k55","kind":"config","values":{"materialList":"[]"},"branch":"มีนบุรี"},"Entry branch does not match its values"],
   [{"id":"k56","kind":"config","values":{"materialList":"[]"},"lotId":"P1"},"Only an owner allocates meat"],
   [{"id":"k90","kind":"entryEdit","values":{"targetId":"k1"}},"Change target is not an entry of this account"],
   [{"id":"k91","kind":"void","values":{"targetId":"k1"}},"Change target is not an entry of this account"]]
  $appends$::jsonb;
  -- The two lists once those ran: the stored rows as they were, the new ones after them.
  v_lists constant jsonb := $lists$
  {"materialList":[{"id":"m1","code":"MAT-0001","name":"Bag","unit":"ถุง"},{"id":"m2","code":"MAT-0002","name":"ชื่อเดิม","unit":"ชิ้น"},{"id":"m3","code":"MAT-0003","name":"ลบแล้ว","unit":"ชิ้น","removed":"1"},
    {"id":"mn","code":"MAT-0060","name":"ซองใส","unit":"ซอง"},{"id":"mo","code":"MAT-0061","name":"ชื่อเดิม","unit":"ชิ้น"},{"id":"mf","code":"MAT-0063","name":"ที่ลบ","unit":""}],
   "ingredientList":[{"id":"ing-a","code":"ING-0001","name":"เกลือ","unit":"กก."},{"id":"ing-pd-a","code":"PD-0001","name":"น้ำพริกกล่อง","unit":"กล่อง"}]}
  $lists$::jsonb;
begin
  create or replace function auth.uid() returns uuid language sql stable
    as $f$ select nullif(current_setting('test.uid', true), '')::uuid $f$;
  insert into auth.users (id, email) values (v_owner, 'owner@example.invalid'),
    (v_manager, 'manager@example.invalid'), (v_branch, 'branch@example.invalid');
  update public.profiles set role = 'L1_OWNER', is_active = true where id = v_owner;
  update public.profiles set role = 'L1_MANAGER', is_active = true where id = v_manager;
  update public.profiles set role = 'L2_BRANCH_ADMIN', is_active = true where id = v_branch;
  insert into public.locations (code, name_th, kind) values ('MB', 'สาขามีนบุรี', 'BRANCH') returning id into v_loc;
  insert into public.user_locations (profile_id, location_id) values (v_branch, v_loc);
  insert into public.app_state (singleton, payload, revision, updated_by) values (true, v_state, 1, v_owner);

  -- 1. What it receives.
  perform set_config('test.uid', v_manager::text, true);
  set local role authenticated;
  select payload into v_seen from public.load_app_state();
  if exists (select 1 from public.app_state) then
    raise exception 'a Manager selected app_state directly'; end if;
  if public.app_state_revision() <> 1 then raise exception 'a Manager cannot poll the revision'; end if;
  if (select array_agg(k order by k) from unnest(public.manager_attachment_keys()) k)
    is distinct from array['payroll/mp', 'purchase/a', 'purchase/b', 'purchase/c'] then
    raise exception 'attachment keys: %', public.manager_attachment_keys(); end if;
  reset role;
  select jsonb_agg(case when s -> 1 = 'null'::jsonb then e else jsonb_set(e, '{values}', s -> 1) end order by ord)
    into v_want
    from jsonb_array_elements(v_sees) with ordinality t(s, ord)
    join jsonb_array_elements(v_state -> 'entries') e on e ->> 'id' = s ->> 0;
  if v_seen -> 'entries' is distinct from v_want then raise exception 'Manager entries: %', v_seen -> 'entries'; end if;
  if v_seen -> 'config' is distinct from public.scope_config(v_state -> 'config', array['packKg', 'materialList', 'materialListAfter']) then
    raise exception 'Manager config: %', v_seen -> 'config'; end if;
  if v_seen -> 'lots' is distinct from jsonb_set(v_state -> 'lots', '{0,config}', '{"packKg":"0.12"}') then
    raise exception 'Manager lots: %', v_seen -> 'lots'; end if;
  if v_seen::text like '%9999%' then raise exception 'the shop''s money in reached the Manager'; end if;

  -- 2. What it may write.
  for v_case in select c from jsonb_array_elements(v_appends) with ordinality t(c, ord) order by ord loop
    v_entry := '{"kind":"expense","role":"owner","actor":"manager","lotId":"","branch":"","date":"2026-09-10","at":"",
      "values":{"item":"กระดาษ","amount":"5"}}'::jsonb || (v_case -> 0);
    select revision into v_rev from public.app_state;
    v_err := '';
    set local role authenticated;
    begin
      perform public.append_manager_entries(v_rev, jsonb_build_array(v_entry));
    exception when others then v_err := sqlerrm; end;
    reset role;
    if v_err <> v_case ->> 1 then raise exception '%: got "%"', v_case, v_err; end if;
  end loop;
  select string_agg(e ->> 'id', ',' order by ord) into v_err from public.app_state,
    jsonb_array_elements(payload -> 'entries') with ordinality t(e, ord) where ord > jsonb_array_length(v_state -> 'entries');
  if v_err <> 'a1,a2,a3,a4,a5,a6,e1,e2,v1,v2,v3,k1,k2,k4,k3' then raise exception 'appended: %', v_err; end if;
  select payload - 'entries' into v_seen from public.app_state;
  if v_seen #- '{config,materialList}' #- '{config,ingredientList}'
    is distinct from v_state - 'entries' #- '{config,materialList}' then
    raise exception 'a Manager save changed more than the log and its lists'; end if;
  if (v_seen -> 'config' ->> 'materialList')::jsonb is distinct from v_lists -> 'materialList'
    or (v_seen -> 'config' ->> 'ingredientList')::jsonb is distinct from v_lists -> 'ingredientList' then
    raise exception 'lists: %', v_seen -> 'config'; end if;
  -- A list the app shows defaults for is never written over.
  foreach v_err in array array['{}', '{"materialList":"x"}', '{"materialList":"{}"}'] loop
    begin perform public.append_catalogue_rows(v_err::jsonb, '[]', 'materialList', v_lists ->> 'materialList'); v_err := '';
    exception when others then v_err := sqlerrm; end;
    if v_err <> 'The Owner must save this list in Settings first' then raise exception 'list not stored: %', v_err; end if;
  end loop;

  -- A stale revision is PT409, and the other saves are not its.
  set local role authenticated;
  begin perform public.append_manager_entries(1, '[]'); v_err := ''; exception when others then v_err := sqlstate; end;
  if v_err <> 'PT409' then raise exception 'stale revision: %', v_err; end if;
  begin perform public.append_manager_entries(null, '[]'); v_err := ''; exception when others then v_err := sqlstate; end;
  if v_err <> 'PT409' then raise exception 'no revision: %', v_err; end if;
  begin perform public.save_app_state(v_state, v_rev); v_err := ''; exception when others then v_err := sqlerrm; end;
  if v_err <> 'Account is not active' then raise exception 'save_app_state as Manager: %', v_err; end if;
  begin perform public.append_entries(v_rev, '[]'); v_err := ''; exception when others then v_err := sqlerrm; end;
  if v_err <> 'Account is not active' then raise exception 'append_entries as Manager: %', v_err; end if;
  begin perform public.scope_manager_state(v_state); v_err := ''; exception when insufficient_privilege then v_err := 'no'; end;
  if v_err <> 'no' then raise exception 'a client ran scope_manager_state'; end if;
  reset role;

  -- 3. The other accounts.
  foreach v_err in array array[v_owner::text, v_branch::text] loop
    perform set_config('test.uid', v_err, true);
    set local role authenticated;
    if public.manager_attachment_keys() <> '{}' then raise exception 'attachment keys for another account'; end if;
    begin perform public.append_manager_entries(v_rev, '[]'); v_err := ''; exception when others then v_err := sqlerrm; end;
    reset role;
    if v_err <> 'Only a manager account appends these entries' then raise exception 'another account: %', v_err; end if;
  end loop;
  -- The Owner stamps no entry as the Manager's, and saves over the Manager's without touching them.
  perform set_config('test.uid', v_owner::text, true);
  select payload, revision into v_seen, v_rev from public.app_state;
  v_entry := '{"id":"o1","kind":"expense","role":"owner","lotId":"","branch":"","date":"2026-09-10","at":"","values":{}}';
  begin
    perform public.save_app_state(jsonb_set(v_seen, '{entries}', (v_seen -> 'entries') || (v_entry || '{"actor":"manager"}')), v_rev);
    v_err := '';
  exception when others then v_err := sqlerrm; end;
  if v_err <> 'Entry actor does not match signed-in account' then raise exception 'Owner as Manager: %', v_err; end if;
  perform public.save_app_state(jsonb_set(v_seen, '{entries}', (v_seen -> 'entries') || v_entry), v_rev);

  -- An inactive Manager gets nothing.
  update public.profiles set is_active = false where id = v_manager;
  perform set_config('test.uid', v_manager::text, true);
  begin perform public.load_app_state(); v_err := ''; exception when others then v_err := sqlerrm; end;
  if v_err <> 'Account is not active' then raise exception 'inactive Manager: %', v_err; end if;
  if public.manager_attachment_keys() <> '{}' then raise exception 'attachment keys for an inactive Manager'; end if;

  raise exception 'MANAGER_PASSED';
end $$;
