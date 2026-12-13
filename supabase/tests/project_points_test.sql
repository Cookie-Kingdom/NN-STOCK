-- 20261213000000_project_points: points of sale (config.projects) and booth staff accounts.
--   * account_branches: a location's point_id (a booth's pt-1) is the account's point; one with
--     none keeps its branch by name (สาขามีนบุรี -> มีนบุรี).
--   * scope_app_state: a point receives the projects (no rent), the staff list (no pay), the prices and the unit costs, its own counts
--     and work days (the Owner's for it too), the supply POs delivered to it and their receipts and
--     a confirmed count's adjustment as stock lines, and the transfers sent to it.
--   * append_entries: a point's counts (its own place, no recount note, kept place and item, not
--     once confirmed), work days (its own place, a daily member of the list, a full or half day, OT
--     not negative, once a day per member over every place), sales (whole pieces, nothing
--     negative, a closed day holds none, the point's channels, no sale into a closed day), a short
--     receipt with its note.
--   * save_app_state: the Owner records a note for any point of the payload's config.projects.
-- tests/unit/server.test.ts runs the JS ports on the same state and cases, read from this file by
-- their dollar-quote tags.
-- Run:  psql "$DATABASE_URL" -f supabase/tests/project_points_test.sql

do $$
declare
  v_owner   uuid := gen_random_uuid();
  v_booth   uuid := gen_random_uuid();
  v_branch  uuid := gen_random_uuid();
  v_other   uuid := gen_random_uuid();
  v_loc     uuid;
  v_rev     bigint := 1;
  v_err     text;
  v_case    jsonb;
  v_seen    jsonb;
  v_want    jsonb;
  -- w1 is มีนบุรี's work day for ST-0001, w2 the Owner's at the central warehouse for ST-0004, wp
  -- the Owner's for pt-1 (actor "owner"). c1 and c2 are pt-1's counts: cr is the Owner's ask to
  -- recount c1, ca its confirmation of c2; c3 is มีนบุรี's. so1 is a supply PO delivered to pt-1
  -- and sr1 its receipt, so2 one to the central warehouse. s1 is pt-1's sale, sc a day it closed.
  -- t1 is a transfer sent to pt-1 with a receipt.
  v_state constant jsonb := $pp_state$
  {"version": 9,
   "config": {"projects":"[{\"id\":\"Nerdnuea x LINE MAN\",\"name\":\"เนิร์ดเนื้อ Delivery\",\"slug\":\"delivery\",\"type\":\"delivery\",\"points\":[{\"id\":\"ศาลาแดง\",\"name\":\"สาขาศาลาแดง\",\"channels\":[\"lineMan\",\"sales.grab\"]},{\"id\":\"มีนบุรี\",\"name\":\"สาขามีนบุรี\",\"channels\":[\"lineMan\",\"sales.grab\"]}]},{\"id\":\"Nerdnuea x Paragon\",\"name\":\"Paragon\",\"slug\":\"paragon\",\"type\":\"booth\",\"points\":[{\"id\":\"pt-1\",\"name\":\"บูธ Paragon\",\"from\":\"2026-12-01\",\"to\":\"2026-12-31\",\"channels\":[\"sales.cash\",\"sales.qr\"],\"rent\":\"20000\"}]}]","salesChannels":"[{\"key\":\"lineMan\",\"name\":\"LINE MAN\"},{\"key\":\"sales.cash\",\"name\":\"เงินสด\"},{\"key\":\"sales.qr\",\"name\":\"QR\"}]","staffList":"[{\"id\":\"ST-0001\",\"name\":\"ก\",\"role\":\"ขาย\",\"type\":\"daily\",\"rate\":\"500\",\"ot\":\"60\",\"rateFrom\":[{\"from\":\"2026-12-01\",\"rate\":\"550\"}],\"otFrom\":[],\"place\":\"pt-1\",\"since\":\"2026-12-01\"},{\"id\":\"ST-0002\",\"name\":\"ข\",\"type\":\"monthly\",\"rate\":\"15000\"},{\"id\":\"ST-0003\",\"name\":\"ค\",\"type\":\"daily\",\"removed\":\"1\"},{\"id\":\"ST-0004\",\"name\":\"ง\",\"type\":\"daily\"}]","productMoney":"[{\"id\":\"box\",\"price\":\"350\",\"cost\":\"120\"}]","products":"[{\"id\":\"box\",\"name\":\"กล่อง\",\"items\":[]}]","unitCosts":"{\"ing-1\":40}","companyName":"x"},
   "lots": [],
   "entries": [
    {"id":"w1","kind":"workDay","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-12-01","at":"","values":{"staff":"ST-0001","place":"มีนบุรี","days":"1"}},
    {"id":"w2","kind":"workDay","role":"owner","lotId":"","branch":"","date":"2026-12-02","at":"","values":{"staff":"ST-0004","place":"central","days":"1"}},
    {"id":"wp","kind":"workDay","role":"branch","lotId":"","branch":"pt-1","date":"2026-12-03","at":"","values":{"staff":"ST-0004","place":"pt-1","days":"1"},"actor":"owner"},
    {"id":"c1","kind":"stockCount","role":"branch","lotId":"","branch":"pt-1","date":"2026-12-01","at":"","values":{"place":"pt-1","item":"ing-1","sku":"ING-0001","itemName":"ข้าว","before":"6","qty":"5","reason":"ลืมจดยอดขาย"}},
    {"id":"c2","kind":"stockCount","role":"branch","lotId":"","branch":"pt-1","date":"2026-12-01","at":"","values":{"place":"pt-1","item":"ing-1","sku":"ING-0001","itemName":"ข้าว","before":"5","qty":"4","reason":"ลืมจดยอดขาย"}},
    {"id":"ca","kind":"stockAdjust","role":"owner","lotId":"","branch":"pt-1","date":"2026-12-02","at":"","values":{"countId":"c2","delta":"1","warehouse":"pt-1","item":"ข้าว","itemName":"ข้าว","sku":"ING-0001","qty":"-1","note":"ลืมจดยอดขาย"}},
    {"id":"cr","kind":"entryEdit","role":"owner","lotId":"","branch":"","date":"2026-12-02","at":"","values":{"targetId":"c1","targetKind":"stockCount","to.recountNote":"นับใหม่"}},
    {"id":"c3","kind":"stockCount","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-12-01","at":"","values":{"place":"มีนบุรี","item":"ing-1","qty":"1","before":"1"}},
    {"id":"so1","kind":"supplyOrder","role":"owner","lotId":"","branch":"pt-1","date":"2026-12-01","at":"","values":{"orderNumber":"PS-2026-0001","supplier":"Foodiva","to":"pt-1","lines":"[{\"item\":\"ing-1\",\"sku\":\"ING-0001\",\"name\":\"ข้าว\",\"unit\":\"กก.\",\"qty\":10,\"price\":40}]","note":"n"}},
    {"id":"sr1","kind":"supplyReceive","role":"owner","lotId":"","branch":"pt-1","date":"2026-12-02","at":"","values":{"orderId":"so1","lines":"[{\"item\":\"ing-1\",\"qty\":10,\"expiry\":\"\"}]","invoiceNumber":"INV-1"}},
    {"id":"so2","kind":"supplyOrder","role":"owner","lotId":"","branch":"","date":"2026-12-01","at":"","values":{"orderNumber":"PS-2026-0002","supplier":"Foodiva","to":"central","lines":"[{\"item\":\"ing-1\",\"sku\":\"ING-0001\",\"name\":\"ข้าว\",\"unit\":\"กก.\",\"qty\":10,\"price\":40}]"}},
    {"id":"s1","kind":"sale","role":"branch","lotId":"","branch":"pt-1","date":"2026-12-02","at":"","values":{"qty.box.sales.cash":"3","sales.cash":"1050","price.box.sales.cash":"350"}},
    {"id":"sc","kind":"sale","role":"branch","lotId":"","branch":"pt-1","date":"2026-12-03","at":"","values":{"closed":"1"}},
    {"id":"t1","kind":"transfer","role":"owner","lotId":"","branch":"","date":"2026-12-01","at":"","values":{"sku":"ING-0001","item":"ข้าว","itemName":"ข้าว","from":"central","to":"pt-1","qty":"4","receipt":"1","transferNumber":"MV-2026-0001"}}
  ]}
  $pp_state$;
  -- The staff list and the projects pt-1 receives (parsed): no one's pay, no point's rent.
  v_point_config constant jsonb := $pp_config$
  {"staffList": [{"id":"ST-0001","name":"ก","role":"ขาย","type":"daily","place":"pt-1","since":"2026-12-01"},{"id":"ST-0002","name":"ข","type":"monthly"},{"id":"ST-0003","name":"ค","type":"daily","removed":"1"},{"id":"ST-0004","name":"ง","type":"daily"}],
   "projects": [{"id":"Nerdnuea x LINE MAN","name":"เนิร์ดเนื้อ Delivery","slug":"delivery","type":"delivery","points":[{"id":"ศาลาแดง","name":"สาขาศาลาแดง","channels":["lineMan","sales.grab"]},{"id":"มีนบุรี","name":"สาขามีนบุรี","channels":["lineMan","sales.grab"]}]},{"id":"Nerdnuea x Paragon","name":"Paragon","slug":"paragon","type":"booth","points":[{"id":"pt-1","name":"บูธ Paragon","from":"2026-12-01","to":"2026-12-31","channels":["sales.cash","sales.qr"]}]}]}
  $pp_config$;
  -- [id, values]: the entries pt-1 receives, in log order, each with the values it keeps.
  v_point_sees constant jsonb := $pp_sees$
  [
    ["wp",{"staff":"ST-0004","place":"pt-1","days":"1"}],
    ["c1",{"place":"pt-1","item":"ing-1","sku":"ING-0001","itemName":"ข้าว","before":"6","qty":"5","reason":"ลืมจดยอดขาย"}],
    ["c2",{"place":"pt-1","item":"ing-1","sku":"ING-0001","itemName":"ข้าว","before":"5","qty":"4","reason":"ลืมจดยอดขาย"}],
    ["ca",{"countId":"c2","delta":"1","warehouse":"pt-1","item":"ข้าว","sku":"ING-0001","qty":"-1"}],
    ["cr",{"targetId":"c1","targetKind":"stockCount","to.recountNote":"นับใหม่"}],
    ["so1",{"orderNumber":"PS-2026-0001","to":"pt-1","lines":"[{\"item\":\"ing-1\",\"sku\":\"ING-0001\",\"name\":\"ข้าว\",\"unit\":\"กก.\",\"qty\":10,\"price\":40}]"}],
    ["sr1",{"orderId":"so1","lines":"[{\"item\":\"ing-1\",\"qty\":10,\"expiry\":\"\"}]"}],
    ["s1",{"qty.box.sales.cash":"3","sales.cash":"1050","price.box.sales.cash":"350"}],
    ["sc",{"closed":"1"}],
    ["t1",{"sku":"ING-0001","item":"ข้าว","itemName":"ข้าว","from":"central","to":"pt-1","qty":"4","receipt":"1","transferNumber":"MV-2026-0001"}]
  ]
  $pp_sees$;
  -- [id, kind, lotId, values, error, date?]: appended one by one as pt-1, dated 2026-12-05 unless
  -- given; '' is accepted.
  v_appends constant jsonb := $pp_appends$
  [
    ["x","stockCount","",{"place":"มีนบุรี","item":"ing-1","qty":"1"},"Count place is not this branch"],
    ["x","stockCount","",{"place":"pt-1","item":"ing-1","qty":"1","recountNote":"x"},"Only the Owner asks for a recount"],
    ["k1","stockCount","",{"place":"pt-1","item":"ing-1","qty":"1","before":"1"},""],
    ["x","entryEdit","",{"targetId":"c1","to.recountNote":""},"Only the Owner asks for a recount"],
    ["x","entryEdit","",{"targetId":"c1","to.place":"มีนบุรี"},"Count place or item cannot change"],
    ["k2","entryEdit","",{"targetId":"c1","to.qty":"6"},""],
    ["x","entryEdit","",{"targetId":"c2","to.qty":"6"},"Count is already confirmed"],
    ["x","entryEdit","",{"targetId":"c3","to.qty":"6"},"Edit target is not an entry of this branch"],
    ["x","workDay","",{"staff":"ST-0001","place":"มีนบุรี","days":"1"},"Work day place is not this branch"],
    ["x","workDay","",{"staff":"ST-0002","place":"pt-1","days":"1"},"Staff member cannot work a day"],
    ["x","workDay","",{"staff":"ST-0003","place":"pt-1","days":"1"},"Staff member cannot work a day"],
    ["x","workDay","",{"staff":"ST-0009","place":"pt-1","days":"1"},"Staff member cannot work a day"],
    ["x","workDay","",{"staff":"ST-0001","place":"pt-1","days":"2"},"Work day is invalid"],
    ["x","workDay","",{"staff":"ST-0001","place":"pt-1","days":"1","ot":"-1"},"Work day is invalid"],
    ["k3","workDay","",{"staff":"ST-0001","place":"pt-1","days":"0.5","ot":"2"},""],
    ["x","workDay","",{"staff":"ST-0001","place":"pt-1","days":"1"},"Staff member already worked that day"],
    ["x","workDay","",{"staff":"ST-0001","place":"pt-1","days":"1"},"Staff member already worked that day","2026-12-01"],
    ["x","workDay","",{"staff":"ST-0004","place":"pt-1","days":"1"},"Staff member already worked that day","2026-12-02"],
    ["x","entryEdit","",{"targetId":"wp","to.days":"3"},"Work day is invalid"],
    ["x","entryEdit","",{"targetId":"wp","fromDate":"2026-12-03","toDate":"2026-12-02"},"Staff member already worked that day"],
    ["k4","entryEdit","",{"targetId":"wp","to.ot":"1"},""],
    ["x","sale","",{"qty.box.sales.cash":"-1"},"Sale count is invalid","2026-12-04"],
    ["x","sale","",{"qty.box.sales.cash":"1.5"},"Sale count is invalid","2026-12-04"],
    ["x","sale","",{"qty.box.sales.cash":"1","sales.cash":"-5"},"Sale money is invalid","2026-12-04"],
    ["x","sale","",{"closed":"1","gift.box":"1"},"A closed day holds no sale","2026-12-04"],
    ["x","sale","",{"qty.box.sales.cash":"1","lineMan":"-5"},"Sale money is invalid","2026-12-04"],
    ["x","sale","",{"qty.box.sales.cash":"1","price.box.sales.cash":"-1"},"Sale money is invalid","2026-12-04"],
    ["x","sale","",{"closed":"yes"},"Sale closed day is invalid","2026-12-04"],
    ["x","sale","",{"closed":"1","lineMan":"5"},"A closed day holds no sale","2026-12-04"],
    ["x","sale","",{"qty.box.lineMan":"1"},"Channel is not sold at this point","2026-12-04"],
    ["x","sale","",{"qty.box.sales.cash":"1"},"Sale day is already recorded","2026-12-03"],
    ["x","sale","",{"closed":"1"},"Sale day is already recorded","2026-12-02"],
    ["k5","sale","",{"qty.box.sales.cash":"2","sales.cash":"700","gift.box":"1","giftTo":"x","price.box.sales.cash":"350"},"","2026-12-04"],
    ["x","entryEdit","",{"targetId":"k5","to.qty.box.sales.cash":"-2"},"Sale count is invalid"],
    ["x","entryEdit","",{"targetId":"sc","to.qty.box.sales.cash":"2"},"A closed day holds no sale"],
    ["k6","entryEdit","",{"targetId":"k5","to.qty.box.sales.cash":"3","to.sales.cash":"1050"},""],
    ["x","transferReceive","",{"transferId":"t1","receivedQty":"3"},"A short receipt needs a note"],
    ["x","transferReceive","",{"transferId":"t1","receivedQty":"3","note":" \t "},"A short receipt needs a note"],
    ["k7","transferReceive","",{"transferId":"t1","receivedQty":"3","note":"ขาด 1"},""]
  ]
  $pp_appends$;
begin
  create or replace function auth.uid() returns uuid language sql stable
    as $f$ select nullif(current_setting('test.uid', true), '')::uuid $f$;
  insert into auth.users (id, email) values (v_owner, 'owner@example.invalid'),
    (v_booth, 'paragon@example.invalid'), (v_branch, 'minburi@example.invalid'),
    (v_other, 'store@example.invalid');
  insert into profiles (id, display_name, role, is_active) values
    (v_owner, 'owner', 'L1_OWNER', true), (v_booth, 'paragon', 'L2_BRANCH_ADMIN', true),
    (v_branch, 'minburi', 'L2_BRANCH_ADMIN', true), (v_other, 'store', 'L2_BRANCH_ADMIN', true)
    on conflict (id) do update set role = excluded.role, is_active = true;
  insert into locations (code, name_th, kind, point_id) values ('PT-1', 'บูธ Paragon', 'BRANCH', 'pt-1')
    returning id into v_loc;
  insert into user_locations (profile_id, location_id) values (v_booth, v_loc);
  insert into locations (code, name_th, kind) values ('MB-TEST', 'สาขามีนบุรี', 'BRANCH') returning id into v_loc;
  insert into user_locations (profile_id, location_id) values (v_branch, v_loc);
  insert into locations (code, name_th, kind) values ('ST-TEST', 'คลังกลาง', 'BRANCH') returning id into v_loc;
  insert into user_locations (profile_id, location_id) values (v_other, v_loc);
  insert into public.app_state (singleton, payload, revision, updated_by) values (true, v_state, v_rev, v_owner);

  -- account_branches: point_id first, else the branch by name.
  assert public.account_branches(v_booth) = array['pt-1'], 'booth account point';
  assert public.account_branches(v_branch) = array['มีนบุรี'], 'legacy branch by name';
  assert public.account_branches(v_other) = '{}'::text[], 'a location named for neither branch has none';
  -- point_id is one location's only.
  v_err := '';
  begin
    insert into locations (code, name_th, kind, point_id) values ('PT-1B', 'x', 'BRANCH', 'pt-1');
  exception when unique_violation then v_err := 'unique';
  end;
  assert v_err = 'unique', 'point_id is not unique';
  assert public.config_points('{"projects":"x"}'::jsonb) = '[]'::jsonb, 'an unreadable project list';

  -- scope_app_state for pt-1.
  select jsonb_agg(jsonb_set(o, '{values}', b.pair -> 1) order by b.ord) into v_want
    from jsonb_array_elements(v_point_sees) with ordinality b(pair, ord)
    join jsonb_array_elements(v_state -> 'entries') o on o ->> 'id' = b.pair ->> 0;
  v_seen := public.scope_app_state(v_state, array['pt-1']);
  assert v_seen -> 'entries' = v_want, format('point entries: %s', v_seen -> 'entries');
  assert ((v_seen -> 'config') - 'staffList' - 'projects') = ((v_state -> 'config') - 'companyName' - 'staffList' - 'projects'),
    format('point config: %s', v_seen -> 'config');
  -- 2026-12-13: the unit costs the Owner's save stamped, the one cost a point gets.
  assert v_seen -> 'config' ->> 'unitCosts' = '{"ing-1":40}', 'a point gets the unit costs';
  assert (v_seen -> 'config' ->> 'staffList')::jsonb = v_point_config -> 'staffList', format('point staff: %s', v_seen -> 'config' ->> 'staffList');
  assert (v_seen -> 'config' ->> 'projects')::jsonb = v_point_config -> 'projects', format('point projects: %s', v_seen -> 'config' ->> 'projects');
  assert public.scope_config('{"staffList":"x","projects":"y"}'::jsonb, array['staffList', 'projects'])
    = '{"staffList":"[]","projects":"[]"}'::jsonb, 'unreadable lists are none';
  perform set_config('test.uid', v_booth::text, true);
  assert (select l.payload from public.load_app_state() l) = v_seen, 'booth load is not its scoped copy';

  -- append_entries, as pt-1.
  for v_case in select x from jsonb_array_elements(v_appends) with ordinality t(x, ord) order by ord loop
    v_err := '';
    begin
      v_rev := public.append_entries(v_rev, jsonb_build_array(jsonb_build_object('id', v_case ->> 0, 'kind', v_case ->> 1,
        'role', 'branch', 'lotId', v_case ->> 2, 'branch', 'pt-1', 'date', coalesce(v_case ->> 5, '2026-12-05'),
        'values', v_case -> 3)));
    exception when others then v_err := sqlerrm;
    end;
    assert v_err = v_case ->> 4, format('append %s: got %s', v_case, v_err);
  end loop;
  -- Its own point only.
  v_err := '';
  begin
    perform public.append_entries(v_rev, '[{"id":"z1","kind":"pay","role":"branch","lotId":"","branch":"มีนบุรี",
      "date":"2026-12-05","values":{"category":"other"}}]'::jsonb);
  exception when others then v_err := sqlerrm;
  end;
  assert v_err = 'Entry branch does not match signed-in account', format('booth as a branch: got %s', v_err);
  assert (select string_agg(e ->> 'id', ',' order by ord) from jsonb_array_elements(
      (select payload -> 'entries' from public.app_state)) with ordinality t(e, ord) where ord > 14)
    = 'k1,k2,k3,k4,k5,k6,k7', 'the appended log';

  -- save_app_state: the Owner records a note for a point of its config.projects, not another.
  perform set_config('test.uid', v_owner::text, true);
  select l.payload into v_seen from public.load_app_state() l;
  v_err := '';
  begin
    perform public.save_app_state(jsonb_set(v_seen, '{entries}', (v_seen -> 'entries') || '[
      {"id":"o1","kind":"stockCount","role":"branch","actor":"owner","lotId":"","branch":"pt-9","date":"2026-12-05","values":{}}]'::jsonb), v_rev);
  exception when others then v_err := sqlerrm;
  end;
  assert v_err = 'Entry branch is not a branch', format('owner for an unknown point: got %s', v_err);
  select s.revision into v_rev from public.save_app_state(jsonb_set(v_seen, '{entries}', (v_seen -> 'entries') || '[
    {"id":"o1","kind":"stockCount","role":"branch","actor":"owner","lotId":"","branch":"pt-1","date":"2026-12-05","values":{"place":"pt-1"}}]'::jsonb), v_rev) s;
  assert (select payload -> 'entries' -> -1 ->> 'branch' from public.app_state) = 'pt-1', 'owner for pt-1 not saved';

  raise exception 'PROJECT_POINTS_TEST_PASSED';
end $$;
