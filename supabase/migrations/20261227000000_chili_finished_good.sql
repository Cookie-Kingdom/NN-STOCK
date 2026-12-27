-- 2026-12-27: the chili (น้ำพริก, ING-0002) is a finished good: its row of config.ingredientList gets an
-- `ing-pd-…` id and the next PD- code, and every note, edit and list that names the old id or code
-- names the new one, so its balances and history stay as they are.
--
-- One data update of the app_state row; no function changes. NEVER `supabase db push` this on prod:
-- run it by hand in the SQL editor, as postgres. Safe to run again: the second time it finds no
-- ING-0002 and changes nothing. revision + 1, so every open client reloads; the
-- app_state_keep_history trigger keeps the revision before and after.
do $$
declare
  body text; list jsonb; old_id text; new_id text; new_code text;
begin
  select payload::text, (payload -> 'config' ->> 'ingredientList')::jsonb into body, list
    from public.app_state where singleton for update;
  select r ->> 'id' into old_id from jsonb_array_elements(coalesce(list, '[]'::jsonb)) r
    where r ->> 'code' = 'ING-0002' and r ->> 'name' like '%น้ำพริก%' and r ->> 'id' like 'ing-%';
  if old_id is null then
    raise notice 'No chili under ING-0002: nothing changed';
    return;
  end if;
  new_id := 'ing-pd-' || substr(old_id, 5);
  -- One past the highest PD- code held or stamped anywhere.
  select 'PD-' || lpad((coalesce(max(m[1]::int), 0) + 1)::text, 4, '0') into new_code
    from regexp_matches(body, '\mPD-(\d{4,9})', 'g') m;
  body := regexp_replace(body, old_id || '(?![A-Za-z0-9-])', new_id, 'g');
  body := regexp_replace(body, '\mING-0002(?!\d)', new_code, 'g');
  update public.app_state set payload = body::jsonb, revision = revision + 1, updated_at = now()
    where singleton;
  raise notice 'Chili moved: % -> %, ING-0002 -> %', old_id, new_id, new_code;
end $$;
