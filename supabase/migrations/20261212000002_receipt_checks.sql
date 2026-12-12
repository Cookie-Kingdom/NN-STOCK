-- 2026-12-12: a branch's receipt of a transfer (T10) is checked on the server as mutate()
-- checks it, so a modified client can neither make stock nor close ค้างตรวจ itself.
--
-- * entry_now: an entry as its live edits leave it (values `to.*` laid over, `toDate`), in log
--   order: entries() in store/derived.ts.
-- * append_entries: a new `transferReceive` names a live, confirmed (no `draft` "1") transfer
--   sent with `receipt` "1" to this branch, that has no other live receipt; its `receivedQty` is
--   empty (mutate fills in the sent qty) or a number from 0 to the sent qty; its `checkNote`
--   (the Owner's) is empty; and it is dated on or after the transfer.
--
-- append_entries as 20261206000000_product_catalogue_only.sql defined it, with only the receipt
-- check changed. app_state_scope_rules() is not redefined here.
-- JS port: appendState in src/lib/local-db.server.ts.

-- isEditOverlay in store/model.ts: an edit counts when its author may change the entry (the
-- Owner any, a branch its own branch's) and it is not deleted.
create or replace function public.entry_now(p_log jsonb, p_entry jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog, public as $$
declare x jsonb; k text; v text;
begin
  if p_entry is null then return null; end if;
  for x in select e from jsonb_array_elements(p_log) with ordinality t(e, ord)
      where e ->> 'kind' = 'entryEdit' and e -> 'values' ->> 'targetId' = p_entry ->> 'id'
        and (e ->> 'role' = 'owner' or (e ->> 'role' = 'branch' and p_entry ->> 'role' = 'branch'
          and p_entry ->> 'branch' = e ->> 'branch'))
        and not public.entry_voided(p_log, e)
      order by ord loop
    for k, v in select key, value from jsonb_each_text(x -> 'values') where key like 'to.%' loop
      p_entry := jsonb_set(p_entry, array['values', substr(k, 4)], to_jsonb(v));
    end loop;
    if coalesce(x -> 'values' ->> 'toDate', '') <> '' then
      p_entry := jsonb_set(p_entry, '{date}', x -> 'values' -> 'toDate'); end if;
  end loop;
  return p_entry;
end $$;
revoke all on function public.entry_now(jsonb, jsonb) from public, anon, authenticated;

create or replace function public.append_entries(p_expected_revision bigint, p_entries jsonb, p_lots jsonb default '[]'::jsonb)
returns bigint language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  current_profile public.profiles%rowtype; state_row public.app_state%rowtype;
  current_revision bigint;
  old_entries jsonb; old_lots jsonb; added jsonb := '[]'::jsonb; e jsonb; target jsonb;
  today constant text := to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD');
  -- branchCategories in store/model.ts (V2-ACC-07); '' is a category not picked yet.
  categories constant text[] := array['', 'ingredient', 'packaging', 'transport', 'other'];
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if coalesce(pg_column_size(p_entries), 0) + coalesce(pg_column_size(p_lots), 0) > 2097152 then
    raise sqlstate 'PT413' using message = 'Payload too large'; end if;
  select * into current_profile from public.profiles where id = auth.uid() and is_active
    and role::text in ('L1_OWNER', 'L2_BRANCH_ADMIN');
  if not found then raise exception 'Account is not active' using errcode = '42501'; end if;
  if current_profile.role::text <> 'L2_BRANCH_ADMIN' then
    raise exception 'Only branch accounts append entries' using errcode = '42501'; end if;
  p_lots := coalesce(p_lots, '[]'::jsonb);
  if jsonb_typeof(p_entries) is distinct from 'array' or jsonb_typeof(p_lots) <> 'array'
    or exists (select 1 from jsonb_array_elements(p_entries) x
      where jsonb_typeof(x) <> 'object' or jsonb_typeof(x -> 'values') is distinct from 'object')
  then raise exception 'Invalid application state'; end if;
  select s.revision into current_revision from public.app_state s where s.singleton;
  if not found then
    raise exception 'Only an owner can initialize application state' using errcode = '42501'; end if;
  if p_expected_revision is null or p_expected_revision <> current_revision then
    raise sqlstate 'PT409' using message = 'State changed on another device. Reload and try again.'; end if;
  select * into state_row from public.app_state where singleton for update;
  if p_expected_revision <> state_row.revision then
    raise sqlstate 'PT409' using message = 'State changed on another device. Reload and try again.'; end if;
  old_entries := state_row.payload -> 'entries'; old_lots := state_row.payload -> 'lots';

  if exists (select 1 from jsonb_array_elements(p_entries) n where n ->> 'actor' is not null) then
    raise exception 'Entry actor does not match signed-in account' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_entries) n where n ->> 'role' is distinct from 'branch') then
    raise exception 'Entry role does not match signed-in account' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_entries) n
    where not coalesce(n ->> 'branch' = any (public.account_branches(auth.uid())), false)
  ) then raise exception 'Entry branch does not match signed-in account' using errcode = '42501'; end if;
  -- V2-ACC-07: a branch's notes, and the changes to its own entries.
  if exists (select 1 from jsonb_array_elements(p_entries) n
    where not coalesce(n ->> 'kind' = any (array['receive', 'sale', 'influencerBox', 'pay', 'transferReceive',
      'daily', 'opening', 'entryEdit', 'void']), false)
  ) then raise exception 'Entry kind is not allowed for this account' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_entries) n
    where coalesce(n ->> 'id', '') = ''
      or (select count(*) from jsonb_array_elements(p_entries) x where x ->> 'id' = n ->> 'id') > 1
      or exists (select 1 from jsonb_array_elements(old_entries) o where o ->> 'id' = n ->> 'id')
  ) then raise exception 'Entry id must be unique' using errcode = '42501'; end if;

  -- No branch kind opens a Lot or writes the lot cache.
  if jsonb_array_length(p_lots) > 0 then
    raise exception 'Only an owner can change lots' using errcode = '42501'; end if;
  -- mutate() writes '' for an entry with no lot.
  if exists (select 1 from jsonb_array_elements(p_entries) n
    where coalesce(n ->> 'lotId', '') <> ''
      and not exists (select 1 from jsonb_array_elements(old_lots) o where o ->> 'id' = n ->> 'lotId')
  ) then raise exception 'Entry lot does not exist' using errcode = '42501'; end if;

  -- In log order, so an entry sees the ones before it in this save (an edit, then its undo).
  for e in select x from jsonb_array_elements(p_entries) with ordinality t(x, ord) order by ord loop
    if not coalesce(e ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$' and e ->> 'date' <= today, false) then
      raise exception 'Entry date is invalid or after today' using errcode = '42501'; end if;
    -- A branch pays in its four categories, and an edit keeps a payment within them.
    if coalesce(case e ->> 'kind' when 'pay' then e -> 'values' ->> 'category'
        when 'entryEdit' then e -> 'values' ->> 'to.category' end, '') <> all (categories) then
      raise exception 'Payment category is not allowed for this account' using errcode = '42501'; end if;
    -- T10 (mutate): a receipt names (`transferId`) a live transfer which, as its edits leave it,
    -- is sent to this branch, confirmed and with a receipt; received once (receiptOf: a live
    -- receipt of the branch it is sent to now), no more than was sent, not before it left;
    -- ค้างตรวจ is the Owner's to close.
    if e ->> 'kind' = 'transferReceive' then
      target := null;
      select x into target from jsonb_array_elements(old_entries || added) x
        where x ->> 'id' = e -> 'values' ->> 'transferId' limit 1;
      target := public.entry_now(old_entries || added, target);
      if not coalesce(target ->> 'kind' = 'transfer' and target ->> 'role' is distinct from 'branch'
          and not public.entry_voided(old_entries || added, target)
          and target -> 'values' ->> 'to' = e ->> 'branch'
          and coalesce(target -> 'values' ->> 'draft', '') <> '1'
          and target -> 'values' ->> 'receipt' = '1', false) then
        raise exception 'Transfer is not one sent to this branch' using errcode = '42501'; end if;
      if exists (select 1 from jsonb_array_elements(old_entries || added) x
          where x ->> 'kind' = 'transferReceive' and x -> 'values' ->> 'transferId' = target ->> 'id'
            and x ->> 'branch' = target -> 'values' ->> 'to'
            and not public.entry_voided(old_entries || added, x)) then
        raise exception 'Transfer is already received' using errcode = '42501'; end if;
      if coalesce(e -> 'values' ->> 'receivedQty', '') <> '' and not coalesce(
          e -> 'values' ->> 'receivedQty' ~ '^\s*(\d+\.?\d*|\.\d+)\s*$'
          and trim(e -> 'values' ->> 'receivedQty')::numeric <= case
            when target -> 'values' ->> 'qty' ~ '^\s*(\d+\.?\d*|\.\d+)\s*$'
            then trim(target -> 'values' ->> 'qty')::numeric else 0 end, false) then
        raise exception 'Received quantity is invalid' using errcode = '42501'; end if;
      if coalesce(e -> 'values' ->> 'checkNote', '') <> '' then
        raise exception 'Only the Owner fills a receipt''s check note' using errcode = '42501'; end if;
      if e ->> 'date' < target ->> 'date' then
        raise exception 'Receipt is dated before the transfer' using errcode = '42501'; end if;
    end if;
    target := null;
    select x into target from jsonb_array_elements(old_entries || added) x
      where x ->> 'id' = e -> 'values' ->> 'targetId' limit 1;
    -- editBlock in store/visibility.ts: a branch edits a live note of its own branch.
    if e ->> 'kind' = 'entryEdit' then
      if not coalesce(target ->> 'role' = 'branch' and target ->> 'branch' = e ->> 'branch'
          and target ->> 'kind' in ('receive', 'sale', 'influencerBox', 'pay', 'daily', 'opening'), false) then
        raise exception 'Edit target is not an entry of this branch' using errcode = '42501'; end if;
      if public.entry_voided(old_entries || added, target) then
        raise exception 'Entry is already deleted' using errcode = '42501'; end if;
      -- Only a receive changes Lot, to one that exists; no edit dates an entry after today.
      if coalesce(e -> 'values' ->> 'toLotId', '') <> '' and not (target ->> 'kind' = 'receive'
          and exists (select 1 from jsonb_array_elements(old_lots) o where o ->> 'id' = e -> 'values' ->> 'toLotId')) then
        raise exception 'Edit cannot move an entry to another lot' using errcode = '42501'; end if;
      if coalesce(e -> 'values' ->> 'toDate', '') <> '' and not coalesce(
          e -> 'values' ->> 'toDate' ~ '^\d{4}-\d{2}-\d{2}$' and e -> 'values' ->> 'toDate' <= today, false) then
        raise exception 'Entry date is invalid or after today' using errcode = '42501'; end if;
    end if;
    -- voidBlock in store/visibility.ts: a branch deletes a live entry of its own branch. Of an
    -- edit that undoes it, of a delete it puts the entry back, and that is as far as it goes: a
    -- delete naming a delete or an edit is not deleted in turn.
    if e ->> 'kind' = 'void' then
      if not coalesce(target ->> 'role' = 'branch' and target ->> 'branch' = e ->> 'branch'
          and target ->> 'kind' <> 'config', false) then
        raise exception 'Void target is not an entry of this branch' using errcode = '42501'; end if;
      if public.entry_voided(old_entries || added, target) then
        raise exception 'Entry is already deleted' using errcode = '42501'; end if;
      if target ->> 'kind' = 'void' and not coalesce((
          select x ->> 'kind' not in ('void', 'entryEdit') from jsonb_array_elements(old_entries || added) x
          where x ->> 'id' = target -> 'values' ->> 'targetId' limit 1), false) then
        raise exception 'An undo cannot be undone' using errcode = '42501'; end if;
    end if;
    added := added || jsonb_build_array(e);
  end loop;

  update public.app_state
    set payload = jsonb_set(payload, '{entries}', old_entries || added),
      revision = app_state.revision + 1, updated_at = now(), updated_by = auth.uid()
    where singleton returning app_state.revision into current_revision;
  return current_revision;
end $$;
revoke all on function public.append_entries(bigint, jsonb, jsonb) from public, anon;
grant execute on function public.append_entries(bigint, jsonb, jsonb) to authenticated;
