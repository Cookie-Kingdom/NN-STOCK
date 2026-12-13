-- 2026-12-13 (Phase 2): points of sale (config.projects) on the server, and booth staff accounts.
--
-- * locations.point_id: the point of sale (a `config.projects` point id, `pt-<n>`) a location
--   is. A branch location with none maps by name: ศาลาแดง / มีนบุรี when its name_th holds
--   that name (both are point ids too), else no branch. account_branches() reads it, so a booth staff account (an
--   L2_BRANCH_ADMIN profile linked to a location with point_id 'pt-1') loads and appends as its
--   point, as a branch does. src/lib/session.ts reads the same column.
-- * app_state_scope_rules(): a point also receives the settings its pages read (`projects`
--   without a point's `rent`, `staffList` without anyone's pay (scope_config), `productMoney`:
--   the prices a sale stamps; branches see cost, 2026-12-13; `unitCosts`: each item's unit
--   cost as the Owner's last save worked it out, the one cost a point gets, never a purchase
--   price, 2026-12-13), its
--   own counts and work days (`stockCount`, `workDay`, the Owner's for it included: role
--   "branch"), the supply POs delivered to it and their receipts (`supplyOrder`,
--   `supplyReceive`, stamped with the point by mutate) as stock lines with their number, place,
--   lines and prices (not the seller: a payment's `supplier` is the same key), and a confirmed
--   count's `countId` / `delta` on the Owner's adjustment.
-- * append_entries: a point may append `stockCount` and `workDay` and edit its own. Checked as
--   mutate() checks them:
--     sale        counts (`qty.<product>.<channel>`, `gift.<product>`) whole and not negative,
--                 every channel's money (config.salesChannels and the point's) and `price.*`
--                 not negative, `closed` '' or "1", a closed day holds none of
--                 them, a new sale sells only on the point's channels and not on a day closed
--                 (or, closed, not on a day with a sale) of the point;
--     stockCount  its own point only, never `recountNote` (the Owner's); an edit keeps the
--                 place and item and is refused once the Owner confirmed the count;
--     workDay     its own point only, a daily staff member of `staffList` (not deleted, unless
--                 an edit keeps them), `days` "1" or "0.5", `ot` not negative, one per staff
--                 member a day over every place (the whole log, the branch's copy is scoped);
--     transferReceive  one short of what was sent needs a note.
-- * save_app_state: an entry the Owner records for a point (role "branch", actor "owner") names
--   ศาลาแดง, มีนบุรี or any point of the payload's config.projects (no longer a BRANCH location).
-- * attachments: a count's evidence (`stockCount` folder) from the Owner and a point. A sale's
--   proof is filed under `pay` (attachmentFolder), which both already write.
--
-- append_entries as 20261212000002_receipt_checks.sql, save_app_state as
-- 20261212000000_owner_jots_for_branch.sql, attachments_insert_by_role as
-- 20261212000001_attachments_count_receipt.sql defined them, with only the rules above changed.
-- Errors are raise exception only (never 40001 / 40P01).
-- JS ports: src/lib/role-scope.ts (branchScope must equal the rules JSON below), appendState /
-- saveState in src/lib/local-db.server.ts.

alter table public.locations add column if not exists point_id text unique;
comment on column public.locations.point_id is
  'The config.projects point id this location is (pt-<n>); null: the legacy mapping by name_th.';

-- A branch or booth account's point, named the way the app names it: the location's point_id,
-- else ศาลาแดง / มีนบุรี when its name holds that name, else none. One location per account (the
-- lowest location_id), as the app opens it (session.ts).
create or replace function public.account_branches(p_profile uuid) returns text[]
language sql stable set search_path = pg_catalog, public as $$
  select coalesce((
    select array_remove(array[coalesce(nullif(l.point_id, ''),
      case when l.name_th like '%มีนบุรี%' then 'มีนบุรี' when l.name_th like '%ศาลาแดง%' then 'ศาลาแดง' end)], null)
    from public.user_locations ul join public.locations l on l.id = ul.location_id
    where ul.profile_id = p_profile
    order by ul.location_id limit 1), '{}'::text[])
$$;

-- Every point of `config.projects` (a JSON string in the payload's config), each its row with
-- its project's id as `project`. An unreadable list is none.
create or replace function public.config_points(p_config jsonb) returns jsonb
language plpgsql immutable set search_path = pg_catalog as $$
declare raw text := p_config ->> 'projects';
begin
  if raw is null or raw is not json array then return '[]'::jsonb; end if;
  return coalesce((
    select jsonb_agg(pt || jsonb_build_object('project', p ->> 'id', 'channels', case
      when jsonb_typeof(pt -> 'channels') = 'array' then coalesce((select jsonb_agg(c)
        from jsonb_array_elements(pt -> 'channels') c where jsonb_typeof(c) = 'string'), '[]'::jsonb)
      else '[]'::jsonb end))
    from jsonb_array_elements(raw::jsonb) p,
      jsonb_array_elements(case when jsonb_typeof(p -> 'points') = 'array' then p -> 'points' else '[]'::jsonb end) pt
    where jsonb_typeof(pt) = 'object' and coalesce(pt ->> 'id', '') <> ''), '[]'::jsonb);
end $$;

-- Why a sale's values (as saved, or as an edit leaves them) cannot be saved ('' when they can):
-- saleValues in store/mutate.ts. `p_point`: its point's row (null when config names none). The
-- money keys are every channel of `config.salesChannels` and the point's, and each `price.*`.
create or replace function public.sale_values_error(p_values jsonb, p_point jsonb, p_config jsonb) returns text
language plpgsql immutable set search_path = pg_catalog as $$
declare
  number constant text := '^\s*(\d+\.?\d*|\.\d+)\s*$';
  raw text := p_config ->> 'salesChannels';
  money text[] := array(select jsonb_array_elements_text(coalesce(p_point -> 'channels', '[]'::jsonb)));
begin
  if raw is json array then
    money := money || array(select c ->> 'key' from jsonb_array_elements(raw::jsonb) c
      where jsonb_typeof(c -> 'key') = 'string');
  end if;
  return case
    when exists (select 1 from jsonb_each_text(p_values) where key ~ '^(qty|gift)\.'
        and coalesce(value, '') <> '' and value !~ '^\s*\d+\s*$') then 'Sale count is invalid'
    when exists (select 1 from jsonb_each_text(p_values) v where (v.key = any (money) or v.key ~ '^price\.')
        and coalesce(v.value, '') <> '' and v.value !~ number) then 'Sale money is invalid'
    when coalesce(p_values ->> 'closed', '') not in ('', '1') then 'Sale closed day is invalid'
    when p_values ->> 'closed' = '1' and exists (select 1 from jsonb_each_text(p_values) v
        where (v.key ~ '^(qty|gift)\.' or v.key = any (money))
          and case when v.value ~ number then v.value::numeric <> 0 else false end)
      then 'A closed day holds no sale'
    else '' end;
end $$;

-- scope_config() as 20261002000004 defined it, and a point's copy holds no one's pay and no
-- point's rent: a `staffList` row keeps only the keys below (no `rate` / `ot` / `rateFrom` /
-- `otFrom`), a `projects` point loses `rent`. An unreadable list is sent as none ('[]').
-- pick() in src/lib/role-scope.ts.
create or replace function public.scope_config(p_config jsonb, p_keys text[]) returns jsonb
language plpgsql immutable set search_path = pg_catalog as $$
declare
  picked jsonb := case when jsonb_typeof(p_config) = 'object' then coalesce((
    select jsonb_object_agg(c.key, c.value) from jsonb_each(p_config) c
    where c.key = any (p_keys)
      or exists (select 1 from unnest(p_keys) k where right(k, 1) = '*' and starts_with(c.key, left(k, -1)))
  ), '{}'::jsonb) else '{}'::jsonb end;
  staff_keys constant text[] := array['id', 'name', 'role', 'type', 'place', 'since', 'removedOn', 'removed'];
  raw text; rows text;
begin
  -- IF, not CASE: a custom plan folds raw::jsonb for an unreadable list before CASE is tested.
  if picked ? 'staffList' then
    raw := picked ->> 'staffList';
    rows := '[]';
    if raw is json array then
      select coalesce(jsonb_agg(case when jsonb_typeof(r) = 'object' then (
          select coalesce(jsonb_object_agg(k.key, k.value), '{}'::jsonb) from jsonb_each(r) k
          where k.key = any (staff_keys)) else r end order by ord), '[]'::jsonb)::text
      into rows from jsonb_array_elements(raw::jsonb) with ordinality t(r, ord);
    end if;
    picked := picked || jsonb_build_object('staffList', rows);
  end if;
  if picked ? 'projects' then
    raw := picked ->> 'projects';
    rows := '[]';
    if raw is json array then
      select coalesce(jsonb_agg(case when jsonb_typeof(p -> 'points') = 'array' then p || jsonb_build_object('points', (
          select coalesce(jsonb_agg(case when jsonb_typeof(pt) = 'object' then pt - 'rent' else pt end order by o), '[]'::jsonb)
          from jsonb_array_elements(p -> 'points') with ordinality u(pt, o))) else p end order by ord), '[]'::jsonb)::text
      into rows from jsonb_array_elements(raw::jsonb) with ordinality t(p, ord);
    end if;
    picked := picked || jsonb_build_object('projects', rows);
  end if;
  return picked;
end $$;

create or replace function public.app_state_scope_rules() returns jsonb
language sql immutable set search_path = pg_catalog as $$ select $rules$
{
  "kinds": ["receive", "sale", "influencerBox", "materials", "meatCount", "pay", "transferReceive", "daily",
    "opening", "stockCount", "workDay"],
  "hiddenKeys": ["price", "invoiceAmount", "netPayable", "lines", "estimatedCost", "serviceRate", "outboundCost",
    "returnCost", "meatCost", "wasteCost"],
  "configKeys": ["packKg", "materialList", "materialListAfter", "skuHigh", "salesChannels", "payCategories",
    "rawRiceBranches", "boxRecipe", "products", "meatTypes",
    "ingredientList", "projects", "staffList", "productMoney", "unitCosts"],
  "stockKinds": ["pay", "expense", "stockAdjust", "supplyOrder", "supplyReceive"],
  "stockKeys": ["category", "item", "qty", "branch", "sku", "warehouse", "purpose", "project", "status", "targetId",
    "targetKind", "to.category", "to.item", "to.qty", "to.sku", "to.warehouse", "to.purpose", "to.project",
    "to.status", "fromDate", "toDate", "countId", "delta", "orderNumber", "to", "lines", "cancelled", "orderId",
    "to.lines", "to.cancelled"],
  "wholeKinds": ["transfer"],
  "sharedKinds": ["stockItem"]
}
$rules$::jsonb $$;

revoke all on function public.app_state_scope_rules(), public.account_branches(uuid),
  public.config_points(jsonb), public.sale_values_error(jsonb, jsonb, jsonb)
  from public, anon, authenticated;

create or replace function public.append_entries(p_expected_revision bigint, p_entries jsonb, p_lots jsonb default '[]'::jsonb)
returns bigint language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  current_profile public.profiles%rowtype; state_row public.app_state%rowtype;
  current_revision bigint;
  old_entries jsonb; old_lots jsonb; added jsonb := '[]'::jsonb; e jsonb; target jsonb;
  log jsonb; point jsonb; after jsonb; before jsonb; member jsonb; problem text;
  today constant text := to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD');
  -- branchCategories in store/model.ts (V2-ACC-07); '' is a category not picked yet.
  categories constant text[] := array['', 'ingredient', 'packaging', 'transport', 'other'];
  number constant text := '^\s*(\d+\.?\d*|\.\d+)\s*$';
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
  -- V2-ACC-07: a point's notes, and the changes to its own entries.
  if exists (select 1 from jsonb_array_elements(p_entries) n
    where not coalesce(n ->> 'kind' = any (array['receive', 'sale', 'influencerBox', 'pay', 'transferReceive',
      'daily', 'opening', 'stockCount', 'workDay', 'entryEdit', 'void']), false)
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
    log := old_entries || added; before := null; after := null;
    select pt into point from jsonb_array_elements(public.config_points(state_row.payload -> 'config')) pt
      where pt ->> 'id' = e ->> 'branch' limit 1;
    if not coalesce(e ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$' and e ->> 'date' <= today, false) then
      raise exception 'Entry date is invalid or after today' using errcode = '42501'; end if;
    -- A branch pays in its four categories, and an edit keeps a payment within them.
    if coalesce(case e ->> 'kind' when 'pay' then e -> 'values' ->> 'category'
        when 'entryEdit' then e -> 'values' ->> 'to.category' end, '') <> all (categories) then
      raise exception 'Payment category is not allowed for this account' using errcode = '42501'; end if;
    -- T10 (mutate): a receipt names (`transferId`) a live transfer which, as its edits leave it,
    -- is sent to this point, confirmed and with a receipt; received once (receiptOf: a live
    -- receipt of the point it is sent to now), no more than was sent, not before it left;
    -- ค้างตรวจ is the Owner's to close; one short of what was sent says why (its note).
    if e ->> 'kind' = 'transferReceive' then
      target := null;
      select x into target from jsonb_array_elements(log) x
        where x ->> 'id' = e -> 'values' ->> 'transferId' limit 1;
      target := public.entry_now(log, target);
      if not coalesce(target ->> 'kind' = 'transfer' and target ->> 'role' is distinct from 'branch'
          and not public.entry_voided(log, target)
          and target -> 'values' ->> 'to' = e ->> 'branch'
          and coalesce(target -> 'values' ->> 'draft', '') <> '1'
          and target -> 'values' ->> 'receipt' = '1', false) then
        raise exception 'Transfer is not one sent to this branch' using errcode = '42501'; end if;
      if exists (select 1 from jsonb_array_elements(log) x
          where x ->> 'kind' = 'transferReceive' and x -> 'values' ->> 'transferId' = target ->> 'id'
            and x ->> 'branch' = target -> 'values' ->> 'to'
            and not public.entry_voided(log, x)) then
        raise exception 'Transfer is already received' using errcode = '42501'; end if;
      if coalesce(e -> 'values' ->> 'receivedQty', '') <> '' and not coalesce(
          e -> 'values' ->> 'receivedQty' ~ number
          and trim(e -> 'values' ->> 'receivedQty')::numeric <= case
            when target -> 'values' ->> 'qty' ~ number
            then trim(target -> 'values' ->> 'qty')::numeric else 0 end, false) then
        raise exception 'Received quantity is invalid' using errcode = '42501'; end if;
      if coalesce(e -> 'values' ->> 'checkNote', '') <> '' then
        raise exception 'Only the Owner fills a receipt''s check note' using errcode = '42501'; end if;
      if e ->> 'date' < target ->> 'date' then
        raise exception 'Receipt is dated before the transfer' using errcode = '42501'; end if;
      if (case when coalesce(e -> 'values' ->> 'receivedQty', '') = '' then false
          else trim(e -> 'values' ->> 'receivedQty')::numeric < case
            when target -> 'values' ->> 'qty' ~ number then trim(target -> 'values' ->> 'qty')::numeric else 0 end end)
          and coalesce(e -> 'values' ->> 'note', '') !~ '\S' then
        raise exception 'A short receipt needs a note' using errcode = '42501'; end if;
    end if;
    target := null;
    select x into target from jsonb_array_elements(log) x
      where x ->> 'id' = e -> 'values' ->> 'targetId' limit 1;
    -- editBlock in store/visibility.ts: a point edits a live note of its own.
    if e ->> 'kind' = 'entryEdit' then
      if not coalesce(target ->> 'role' = 'branch' and target ->> 'branch' = e ->> 'branch'
          and target ->> 'kind' in ('receive', 'sale', 'influencerBox', 'pay', 'daily', 'opening', 'stockCount',
            'workDay'), false) then
        raise exception 'Edit target is not an entry of this branch' using errcode = '42501'; end if;
      if public.entry_voided(log, target) then
        raise exception 'Entry is already deleted' using errcode = '42501'; end if;
      -- Only a receive changes Lot, to one that exists; no edit dates an entry after today.
      if coalesce(e -> 'values' ->> 'toLotId', '') <> '' and not (target ->> 'kind' = 'receive'
          and exists (select 1 from jsonb_array_elements(old_lots) o where o ->> 'id' = e -> 'values' ->> 'toLotId')) then
        raise exception 'Edit cannot move an entry to another lot' using errcode = '42501'; end if;
      if coalesce(e -> 'values' ->> 'toDate', '') <> '' and not coalesce(
          e -> 'values' ->> 'toDate' ~ '^\d{4}-\d{2}-\d{2}$' and e -> 'values' ->> 'toDate' <= today, false) then
        raise exception 'Entry date is invalid or after today' using errcode = '42501'; end if;
      -- The note as it stands, and as this edit leaves it: checked as a new one is below.
      before := public.entry_now(log, target);
      after := public.entry_now(log || jsonb_build_array(e), target);
      if target ->> 'kind' = 'stockCount' then
        -- A confirmed count stays as it was adjusted; place and item stay; a recount is the Owner's.
        if exists (select 1 from jsonb_array_elements(log) x where x ->> 'kind' = 'stockAdjust'
            and x -> 'values' ->> 'countId' = target ->> 'id' and not public.entry_voided(log, x)) then
          raise exception 'Count is already confirmed' using errcode = '42501'; end if;
        if after -> 'values' ->> 'place' is distinct from before -> 'values' ->> 'place'
            or after -> 'values' ->> 'item' is distinct from before -> 'values' ->> 'item' then
          raise exception 'Count place or item cannot change' using errcode = '42501'; end if;
        if coalesce(after -> 'values' ->> 'recountNote', '') <> coalesce(before -> 'values' ->> 'recountNote', '') then
          raise exception 'Only the Owner asks for a recount' using errcode = '42501'; end if;
      end if;
    end if;
    -- voidBlock in store/visibility.ts: a point deletes a live entry of its own. Of an edit that
    -- undoes it, of a delete it puts the entry back, and that is as far as it goes: a delete
    -- naming a delete or an edit is not deleted in turn.
    if e ->> 'kind' = 'void' then
      if not coalesce(target ->> 'role' = 'branch' and target ->> 'branch' = e ->> 'branch'
          and target ->> 'kind' <> 'config', false) then
        raise exception 'Void target is not an entry of this branch' using errcode = '42501'; end if;
      if public.entry_voided(log, target) then
        raise exception 'Entry is already deleted' using errcode = '42501'; end if;
      if target ->> 'kind' = 'void' and not coalesce((
          select x ->> 'kind' not in ('void', 'entryEdit') from jsonb_array_elements(log) x
          where x ->> 'id' = target -> 'values' ->> 'targetId' limit 1), false) then
        raise exception 'An undo cannot be undone' using errcode = '42501'; end if;
    end if;

    -- The note as saved (a new one) or as this edit leaves it, for the checks of its kind.
    after := case when e ->> 'kind' = 'entryEdit' then after
      when e ->> 'kind' in ('sale', 'stockCount', 'workDay') then e end;
    -- saleValues (2026-12-13): pieces whole, nothing negative, a closed day sells nothing; a new
    -- sale only on the point's channels, and not into a closed day (nor closed over a sale).
    if after ->> 'kind' = 'sale' then
      problem := public.sale_values_error(after -> 'values', point, state_row.payload -> 'config');
      if problem <> '' then raise exception '%', problem using errcode = '42501'; end if;
      if e ->> 'kind' = 'sale' then
        if point is not null and exists (select 1 from jsonb_each_text(e -> 'values') v
            where v.key ~ '^qty\.' and case when v.value ~ number then v.value::numeric <> 0 else false end
              and not exists (select 1 from jsonb_array_elements_text(point -> 'channels') c
                where right(v.key, length(c) + 1) = '.' || c)) then
          raise exception 'Channel is not sold at this point' using errcode = '42501'; end if;
        -- shortcut: an edit that moves a sale to another day is not checked against that day; mutate checks it.
        if exists (select 1 from jsonb_array_elements(log) x
            where x ->> 'kind' = 'sale' and x ->> 'branch' = e ->> 'branch' and not public.entry_voided(log, x)
              and public.entry_now(log, x) ->> 'date' = e ->> 'date'
              and (e -> 'values' ->> 'closed' = '1' or public.entry_now(log, x) -> 'values' ->> 'closed' = '1')) then
          raise exception 'Sale day is already recorded' using errcode = '42501'; end if;
      end if;
    end if;
    -- A count of the point's own stock; the recount is the Owner's ask.
    if e ->> 'kind' = 'stockCount' then
      if e -> 'values' ->> 'place' is distinct from e ->> 'branch' then
        raise exception 'Count place is not this branch' using errcode = '42501'; end if;
      if coalesce(e -> 'values' ->> 'recountNote', '') <> '' then
        raise exception 'Only the Owner asks for a recount' using errcode = '42501'; end if;
    end if;
    -- A work day (Staff 2026-12-13): at its own point, a daily member of the list (one deleted
    -- only on an edit that keeps them), a full or half day, OT not negative, once a day per member.
    if after ->> 'kind' = 'workDay' then
      if after -> 'values' ->> 'place' is distinct from e ->> 'branch' then
        raise exception 'Work day place is not this branch' using errcode = '42501'; end if;
      member := null;
      if (state_row.payload -> 'config' ->> 'staffList') is json array then
        select s into member from jsonb_array_elements((state_row.payload -> 'config' ->> 'staffList')::jsonb) s
          where s ->> 'id' = after -> 'values' ->> 'staff' limit 1;
      end if;
      if member is null or coalesce(member ->> 'type', '') = 'monthly'
          or (coalesce(member ->> 'removed', '') not in ('', 'false')
            and (e ->> 'kind' = 'workDay' or before -> 'values' ->> 'staff' is distinct from after -> 'values' ->> 'staff')) then
        raise exception 'Staff member cannot work a day' using errcode = '42501'; end if;
      if coalesce(after -> 'values' ->> 'days', '') not in ('1', '0.5')
          or (coalesce(after -> 'values' ->> 'ot', '') <> '' and after -> 'values' ->> 'ot' !~ number) then
        raise exception 'Work day is invalid' using errcode = '42501'; end if;
      if exists (select 1 from jsonb_array_elements(log) x
          where x ->> 'kind' = 'workDay' and x ->> 'id' is distinct from after ->> 'id'
            and not public.entry_voided(log, x)
            and public.entry_now(log, x) -> 'values' ->> 'staff' = after -> 'values' ->> 'staff'
            and public.entry_now(log, x) ->> 'date' = after ->> 'date') then
        raise exception 'Staff member already worked that day' using errcode = '42501'; end if;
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

-- The first save (no row yet) goes through the same checks against an empty history.
create or replace function public.save_app_state(p_payload jsonb, p_expected_revision bigint default null)
returns table(revision bigint, updated_at timestamptz) language plpgsql security definer
set search_path = pg_catalog, public as $$
declare current_profile public.profiles%rowtype; state_row public.app_state%rowtype;
  old_entries jsonb; new_entries jsonb;
  old_entry_count integer; new_entry_count integer;
  current_revision bigint; has_row boolean;
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if pg_column_size(p_payload) > 2097152 then
    raise sqlstate 'PT413' using message = 'Payload too large'; end if;
  select * into current_profile from public.profiles where id = auth.uid() and is_active
    and role::text in ('L1_OWNER', 'L2_BRANCH_ADMIN');
  if not found then raise exception 'Account is not active' using errcode = '42501'; end if;
  if current_profile.role::text = 'L2_BRANCH_ADMIN' then
    raise exception 'Branch accounts save through append_entries' using errcode = '42501'; end if;
  if jsonb_typeof(p_payload) <> 'object' or jsonb_typeof(p_payload -> 'entries') <> 'array'
    or jsonb_typeof(p_payload -> 'lots') <> 'array' or jsonb_typeof(p_payload -> 'config') <> 'object'
  then raise exception 'Invalid application state'; end if;
  select s.revision into current_revision from public.app_state s where s.singleton;
  if found and (p_expected_revision is null or p_expected_revision <> current_revision) then
    raise sqlstate 'PT409' using message = 'State changed on another device. Reload and try again.'; end if;
  select * into state_row from public.app_state where singleton for update;
  has_row := found;
  if has_row and (p_expected_revision is null or p_expected_revision <> state_row.revision) then
    raise sqlstate 'PT409' using message = 'State changed on another device. Reload and try again.'; end if;
  old_entries := case when has_row then state_row.payload -> 'entries' else '[]'::jsonb end;
  new_entries := p_payload -> 'entries';
  old_entry_count := jsonb_array_length(old_entries); new_entry_count := jsonb_array_length(new_entries);
  if new_entry_count < old_entry_count then raise exception 'Existing history cannot be removed' using errcode = '42501'; end if;
  if old_entry_count > 0 and exists (
    select 1 from jsonb_array_elements(old_entries) with ordinality o(entry, ord)
    join jsonb_array_elements(new_entries) with ordinality n(entry, ord) using (ord)
    where n.entry is distinct from o.entry
  ) then raise exception 'Existing history cannot be changed' using errcode = '42501'; end if;
  -- The Owner stamps "owner" on an entry it jotted for someone else (an old partner step, or a
  -- point's note it records for that point).
  if exists (
    select 1 from jsonb_array_elements(new_entries) with ordinality n(entry, ord)
    where n.ord > old_entry_count and not coalesce(n.entry ->> 'actor' is null
      or (n.entry ->> 'actor' = 'owner' and n.entry ->> 'role' in ('foodiva', 'cm', 'branch')), false)
  ) then raise exception 'Entry actor does not match signed-in account' using errcode = '42501'; end if;
  -- A point's own notes come through append_entries: a new entry with role "branch" here is one
  -- the Owner records for the point, so it carries actor "owner". Its edits, deletes and undos
  -- (role "owner") the Owner may save about any note, a point's included (editBlock / voidBlock
  -- in store/visibility.ts).
  if exists (
    select 1 from jsonb_array_elements(new_entries) with ordinality n(entry, ord)
    where n.ord > old_entry_count and n.entry ->> 'role' = 'branch' and n.entry ->> 'actor' is null
  ) then raise exception 'Only a branch account writes a branch''s notes' using errcode = '42501'; end if;
  -- ...and names a point: ศาลาแดง, มีนบุรี (always points), or one of the payload's config.projects.
  if exists (
    select 1 from jsonb_array_elements(new_entries) with ordinality n(entry, ord)
    where n.ord > old_entry_count and n.entry ->> 'role' = 'branch'
      and not coalesce(n.entry ->> 'branch' in ('ศาลาแดง', 'มีนบุรี') or exists (
        select 1 from jsonb_array_elements(public.config_points(p_payload -> 'config')) pt
        where pt ->> 'id' = n.entry ->> 'branch'), false)
  ) then raise exception 'Entry branch is not a branch' using errcode = '42501'; end if;
  if not has_row then
    return query insert into public.app_state(singleton, payload, revision, updated_by) values (true, p_payload, 1, auth.uid())
      returning app_state.revision, app_state.updated_at; return;
  end if;
  return query update public.app_state set payload = p_payload, revision = app_state.revision + 1, updated_at = now(), updated_by = auth.uid()
    where singleton returning app_state.revision, app_state.updated_at;
end; $$;
revoke all on function public.save_app_state(jsonb, bigint) from public, anon;
grant execute on function public.save_app_state(jsonb, bigint) to authenticated;

-- attachments_insert_by_role as 20261212000001 defined it, with `stockCount` added for the Owner
-- and a point. Guarded so the plain-postgres migration test still passes without a storage schema.
do $$
begin
  if to_regclass('storage.objects') is null then
    raise notice 'storage schema not present, skipping the attachments policies';
    return;
  end if;

  drop policy if exists attachments_insert_by_role on storage.objects;
  execute $p$
    create policy attachments_insert_by_role on storage.objects for insert to authenticated with check (
      bucket_id = 'attachments'
      and exists (
        select 1 from public.profiles p
         where p.id = (select auth.uid()) and p.is_active
           and ((p.role::text = 'L1_OWNER' and (storage.foldername(objects.name))[1] in
               ('purchase', 'pay', 'foodivaConfirm', 'packingList', 'smokingInvoice', 'invoicePayment', 'meatPayment', 'legacy',
                'stockAdjust', 'transferReceive', 'stockCount'))
             or (p.role::text = 'L1_OWNER' and (storage.foldername(objects.name))[1] = 'payroll')
             or (p.role::text = 'L2_BRANCH_ADMIN' and (storage.foldername(objects.name))[1] in
               ('pay', 'transferReceive', 'stockCount')))
      )
    )
  $p$;
end $$;
