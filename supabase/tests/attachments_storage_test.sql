-- The `attachments` bucket policies (20261002000003, 20261212000001, 20261213000000), against the storage
-- stand-in in local_harness.sql: which folder each account may write, and what it reads back.
--   * The Owner writes the Owner folders, a stock count's evidence (`stockAdjust`) and a
--     transfer's receipt (`transferReceive`) and a point's count (`stockCount`) among them; it
--     reads every file.
--   * A branch (any point) writes only `pay`, `transferReceive` and `stockCount`, and reads only
--     what it uploaded.
-- Run:  psql "$DATABASE_URL" -f supabase/tests/attachments_storage_test.sql

do $$
declare
  v_owner  uuid := gen_random_uuid();
  v_branch uuid := gen_random_uuid();
  v_case   text;
  v_ok     boolean;
  v_n      bigint;
begin
  create or replace function auth.uid() returns uuid language sql stable
    as $f$ select nullif(current_setting('test.uid', true), '')::uuid $f$;
  insert into auth.users (id, email) values
    (v_owner, 'owner@example.invalid'), (v_branch, 'minburi@example.invalid');
  insert into profiles (id, display_name, role, is_active) values
    (v_owner, 'owner', 'L1_OWNER', true), (v_branch, 'minburi', 'L2_BRANCH_ADMIN', true)
    on conflict (id) do update set role = excluded.role, is_active = true;
  assert exists (select 1 from storage.buckets where id = 'attachments'), 'attachments bucket missing';

  -- The Owner: its folders go in, an unknown one does not.
  perform set_config('test.uid', v_owner::text, true);
  set local role authenticated;
  foreach v_case in array array['stockAdjust', 'transferReceive', 'stockCount', 'pay', 'purchase', 'payroll'] loop
    insert into storage.objects (bucket_id, name, owner_id)
      values ('attachments', v_case || '/o-' || v_case || '/a.pdf', v_owner::text);
  end loop;
  v_ok := false;
  begin
    insert into storage.objects (bucket_id, name, owner_id) values ('attachments', 'nope/x/a.pdf', v_owner::text);
  exception when insufficient_privilege then v_ok := true;
  end;
  assert v_ok, 'owner wrote to an unknown folder';
  reset role;

  -- A branch: `pay`, `transferReceive` and `stockCount` only.
  perform set_config('test.uid', v_branch::text, true);
  set local role authenticated;
  foreach v_case in array array['transferReceive', 'pay', 'stockCount'] loop
    insert into storage.objects (bucket_id, name, owner_id)
      values ('attachments', v_case || '/b-' || v_case || '/a.pdf', v_branch::text);
  end loop;
  foreach v_case in array array['stockAdjust', 'purchase', 'payroll'] loop
    v_ok := false;
    begin
      insert into storage.objects (bucket_id, name, owner_id)
        values ('attachments', v_case || '/b-' || v_case || '/a.pdf', v_branch::text);
    exception when insufficient_privilege then v_ok := true;
    end;
    assert v_ok, format('branch wrote to %s', v_case);
  end loop;
  -- It reads back only its own three files, not the Owner's of the same folders.
  select count(*) into v_n from storage.objects;
  assert v_n = 3, format('branch reads %s files, expected its own 3', v_n);
  reset role;

  -- The Owner reads every file.
  perform set_config('test.uid', v_owner::text, true);
  set local role authenticated;
  select count(*) into v_n from storage.objects;
  assert v_n = 9, format('owner reads %s files, expected 9', v_n);
  reset role;

  raise exception 'ATTACHMENTS_STORAGE_TEST_PASSED';
end $$;
