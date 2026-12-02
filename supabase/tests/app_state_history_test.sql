-- Every save of app_state leaves its revision in app_state_history, which no session reads.
-- Run:  psql "$DATABASE_URL" -f supabase/tests/app_state_history_test.sql

do $$
declare
  v_owner uuid := gen_random_uuid();
  v_rev   bigint;
  v_n     bigint;
  v_ok    boolean;
begin
  create or replace function auth.uid() returns uuid language sql stable
    as $f$ select nullif(current_setting('test.uid', true), '')::uuid $f$;
  insert into auth.users (id, email) values (v_owner, 'owner@example.invalid');
  insert into profiles (id, display_name, role, is_active) values (v_owner, 'owner', 'L1_OWNER', true)
    on conflict (id) do update set role = excluded.role, is_active = true;

  perform set_config('test.uid', v_owner::text, true);
  select s.revision into v_rev from public.save_app_state(
    '{"version":9,"entries":[],"lots":[],"config":{}}'::jsonb, null) s;
  select s.revision into v_rev from public.save_app_state(
    '{"version":9,"entries":[{"id":"e1","kind":"pay","role":"owner"}],"lots":[],"config":{}}'::jsonb, v_rev) s;

  select count(*) into v_n from public.app_state_history;
  assert v_n = 2, format('two saves, %s history rows', v_n);
  assert (select jsonb_array_length(payload->'entries') from public.app_state_history where revision = v_rev) = 1,
    'the latest history row holds the latest payload';

  set local role authenticated;
  begin
    perform 1 from public.app_state_history;
    v_ok := false;
  exception when insufficient_privilege then v_ok := true;
  end;
  reset role;
  assert v_ok, 'authenticated must not read app_state_history';

  raise exception 'APP_STATE_HISTORY_PASSED';
end $$;
