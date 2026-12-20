-- The Manager account (L1_MANAGER, an enum value retired until now): sees everything but the
-- shop's money in, jots the money out, and moves and sets the stock that is not meat.
--
-- * load_app_state: a Manager gets scope_manager_state's copy, an allow-list (manager_scope_rules).
-- * append_manager_entries: a Manager's save, only its new entries, and the rows a `config` entry
--   adds to the materials or the ingredients (append_catalogue_rows). They are the shop's (role
--   "owner"), stamped actor "manager"; a Manager edits, deletes and undoes only those.
--   save_app_state and append_entries still refuse the role, and save_app_state an Owner's new
--   entry stamped actor "manager".
-- * attachments: a Manager uploads to purchase, pay and payroll, and reads the files of the entries
--   its copy holds. Never by folder: pay and purchase hold a sale's proof and an income's
--   document too.
--
-- app_state_revision already answers any active profile.
-- JS ports: scopeManager in src/lib/role-scope.ts, appendManagerState in src/lib/local-db.server.ts.
-- Errors are raise exception or PTxxx only, never 40001 / 40P01 (PostgREST retries those forever).

-- Must equal managerScope in src/lib/role-scope.ts (tests/unit/manager.test.ts reads the JSON
-- below), which says what each list is.
create or replace function public.manager_scope_rules() returns jsonb
language sql immutable set search_path = pg_catalog as $$ select $rules$
{
  "kinds": ["meatStock", "purchase", "meatPayment", "smokeOrder", "smokeOrderAccept", "smokingInvoice",
    "invoiceReview", "invoicePayment", "foodivaConfirm", "packingList", "foodivaReturnReceive", "dispatch",
    "cmReceive", "prepare", "smoke", "closeLot", "chefEdit", "return", "central", "allocate", "receive",
    "thaw", "supplyPurchase", "supplyIssue", "ricePurchase", "chiliPurchase", "chiliReceive", "riceIssue",
    "chiliIssue", "rice", "riceCarry", "sale", "influencerBox", "materials", "materialReceive",
    "ownerWasteReceive", "generalPurchase", "materialConfirm", "closeDay", "expense", "unlock", "link",
    "steakTransfer", "pay", "meatCount", "smoked", "meatInvoice", "reimburse", "transfer", "transferReceive",
    "daily", "opening", "stockItem", "archive", "lotEdit", "stockAdjust"],
  "saleKeys": ["boxes", "product.*", "chiliAddons", "expense", "payer", "missing", "group", "to.boxes",
    "to.product.*", "to.chiliAddons", "to.expense", "to.payer", "to.missing", "from.boxes", "from.product.*",
    "from.chiliAddons", "from.expense", "from.payer", "from.missing", "targetId", "targetKind", "targetDate",
    "targetRole", "targetBranch", "fromDate", "toDate", "fromLotId", "toLotId"],
  "configKeys": ["packKg", "packCost", "shippingFee", "smokeRate", "smokeRate1000", "smokeRate1500",
    "meatTypes", "suppliers", "ingredientList", "materialList", "materialListAfter", "skuHigh",
    "payCategories", "boxRecipe", "products", "rawRiceBranches", "companyName", "companyAddress", "attention",
    "companyPhone", "taxId", "foodivaContact", "foodivaAddress", "logoData", "logoStorageKey", "logoName"]
}
$rules$::jsonb $$;

-- scopeManager in src/lib/role-scope.ts.
create or replace function public.scope_manager_state(p_payload jsonb)
returns jsonb language plpgsql stable set search_path = pg_catalog, public as $$
declare
  rule jsonb := public.manager_scope_rules();
  kinds text[] := array(select jsonb_array_elements_text(rule -> 'kinds'));
  sale_keys text[] := array(select jsonb_array_elements_text(rule -> 'saleKeys'));
  config_keys text[] := array(select jsonb_array_elements_text(rule -> 'configKeys'));
  scoped_lots jsonb; scoped_entries jsonb;
begin
  select coalesce(jsonb_agg(l || jsonb_build_object('config', public.scope_config(l -> 'config', config_keys))
    order by ord), '[]'::jsonb)
  into scoped_lots
  from jsonb_array_elements(coalesce(p_payload -> 'lots', '[]'::jsonb)) with ordinality t(l, ord);

  -- The kinds sent, a sale cut to saleKeys, then every edit or delete naming one, cut like its
  -- target, then a delete naming one of those (as scope_app_state follows them).
  with log as (
    select e, ord from jsonb_array_elements(coalesce(p_payload -> 'entries', '[]'::jsonb)) with ordinality t(e, ord)
  ), direct as (
    select e, ord, e ->> 'kind' <> 'sale' as whole from log where coalesce(e ->> 'kind' = any (kinds), false)
  ), follow as (
    select l.e, l.ord, d.whole from log l
    join direct d on d.e ->> 'id' = l.e -> 'values' ->> 'targetId'
    where l.e ->> 'kind' in ('void', 'entryEdit')
  ), undo as (
    select l.e, l.ord, f.whole from log l
    join follow f on f.e ->> 'id' = l.e -> 'values' ->> 'targetId'
    where l.e ->> 'kind' = 'void'
  ), picked as (
    -- An entry is sent once; cut, should two of one id disagree.
    select distinct on (ord) e, ord, whole from (select * from direct
      union all select * from follow union all select * from undo) s
    order by ord, whole
  )
  select coalesce(jsonb_agg(case when p.whole then p.e
      else jsonb_set(p.e, '{values}', public.scope_config(p.e -> 'values', sale_keys)) end
      order by p.ord), '[]'::jsonb)
  into scoped_entries
  from picked p;

  return jsonb_build_object('version', p_payload -> 'version', 'lots', scoped_lots, 'entries', scoped_entries,
    'config', public.scope_config(p_payload -> 'config', config_keys));
end $$;

-- isMeatEntry in src/lib/store/model.ts: an entry on a PO, or (an edit's to. keys too) of a kind of
-- meat, by its id or under its code.
create or replace function public.is_meat_entry(p_entry jsonb) returns boolean
language sql immutable set search_path = pg_catalog as $$
  select coalesce(p_entry ->> 'lotId', '') <> '' or exists (
    select 1 from jsonb_each_text(p_entry -> 'values') v
    where (v.key ~ '^(toLotId|(to\.)?meatType)$' and v.value <> '')
      or (v.key ~ '^(to\.)?item$' and (v.value = 'meat' or starts_with(v.value, 'meat-')))
      or (v.key ~ '^(to\.)?sku$' and v.value ~ '^(RM|CM)-'))
$$;

-- The settings with the rows of p_rows (JSON text) after those stored under p_key, which stay as
-- they are: a Manager adds a material or an ingredient and changes none. p_entries: the log so
-- far (the codes stamped on it, the branches' `stockItem` rows). A material list that is not
-- stored, or any that cannot be read, is refused: the app then shows defaults SQL does not hold.
create or replace function public.append_catalogue_rows(p_config jsonb, p_entries jsonb, p_key text, p_rows text)
returns jsonb language plpgsql stable set search_path = pg_catalog, public as $$
declare
  materials constant boolean := p_key = 'materialList';
  stored text := p_config ->> p_key; list jsonb; r jsonb; list_after bigint := 0;
begin
  if p_key not in ('materialList', 'ingredientList') then
    raise exception 'Manager accounts only add materials and ingredients' using errcode = '42501'; end if;
  if not pg_input_is_valid(p_rows, 'jsonb') then raise exception 'Invalid application state'; end if;
  if jsonb_typeof(p_rows::jsonb) <> 'array' or p_rows::jsonb = '[]' then
    raise exception 'Invalid application state'; end if;
  if stored is null and not materials then stored := '[]'; end if;
  if stored is null or not pg_input_is_valid(stored, 'jsonb') then
    raise exception 'The Owner must save this list in Settings first'; end if;
  list := stored::jsonb;
  if jsonb_typeof(list) <> 'array' then
    raise exception 'The Owner must save this list in Settings first'; end if;
  -- As materialList in store/derived.ts: the notes the stored list already holds.
  select coalesce(max(ord), 0) into list_after
    from jsonb_array_elements(p_entries) with ordinality t(e, ord)
    where e ->> 'kind' = 'stockItem' and e ->> 'id' = p_config ->> 'materialListAfter';

  for r in select x from jsonb_array_elements(p_rows::jsonb) with ordinality t(x, ord) order by ord loop
    if jsonb_typeof(r) <> 'object' then raise exception 'Invalid application state'; end if;
    if (select array_agg(k order by k) from jsonb_object_keys(r) k) is distinct from array['code', 'id', 'name', 'unit']
      or exists (select 1 from jsonb_each(r) x where jsonb_typeof(x.value) <> 'string') then
      raise exception 'Invalid application state'; end if;
    -- rowIds in src/lib/local-db.server.ts.
    if r ->> 'id' !~ (case when materials then '^(?!(meat|rice|chili)$|meat-|ing-)[A-Za-z0-9-]+$'
        else '^ing-[A-Za-z0-9-]+$' end)
      or r ->> 'code' !~ (case when materials then '^MAT-' else '^ING-' end || '(\d{4}|[1-9]\d{4,8})$')
      or r ->> 'name' = '' or r ->> 'name' ~ '^\s|\s$' then
      raise exception 'Settings row is not valid' using errcode = '42501'; end if;
    if exists (select 1 from jsonb_array_elements(list) x
        where x ->> 'id' = r ->> 'id' or coalesce(x ->> 'code', x ->> 'sku') = r ->> 'code')
      or exists (select 1 from jsonb_array_elements(p_entries) e
        where (materials and e ->> 'kind' = 'stockItem' and e -> 'values' ->> 'id' = r ->> 'id')
          or (e ->> 'kind' <> 'config' and r ->> 'code' in
            (e -> 'values' ->> 'sku', e -> 'values' ->> 'to.sku', e -> 'values' ->> 'from.sku')))
      -- The names as the app shows them: a later stockItem note renames its row or adds one.
      or exists (select 1 from (
          select distinct on (id) name from (
            select x ->> 'id' as id, x ->> 'name' as name, 0::bigint as ord from jsonb_array_elements(list) x
            union all
            select e -> 'values' ->> 'id', e -> 'values' ->> 'name', ord
              from jsonb_array_elements(p_entries) with ordinality t(e, ord)
              where materials and e ->> 'kind' = 'stockItem' and ord > list_after
                and not public.entry_voided(p_entries, e)
          ) named order by id, ord desc
        ) shown where lower(regexp_replace(name, '^\s+|\s+$', 'g')) = lower(r ->> 'name')) then
      raise exception 'Settings row is already in use' using errcode = '42501'; end if;
    list := list || jsonb_build_array(r);
  end loop;
  return coalesce(p_config, '{}'::jsonb) || jsonb_build_object(p_key, list::text);
end $$;

revoke all on function public.manager_scope_rules(), public.scope_manager_state(jsonb),
  public.append_catalogue_rows(jsonb, jsonb, text, text), public.is_meat_entry(jsonb) from public, anon, authenticated;

create or replace function public.load_app_state()
returns table(payload jsonb, revision bigint) language plpgsql stable security definer
set search_path = pg_catalog, public as $$
declare profile_role text;
begin
  select p.role::text into profile_role from public.profiles p where p.id = auth.uid() and p.is_active
    and p.role::text in ('L1_OWNER', 'L1_MANAGER', 'L2_BRANCH_ADMIN');
  if not found then raise exception 'Account is not active' using errcode = '42501'; end if;
  return query select case profile_role
      when 'L1_OWNER' then s.payload
      when 'L1_MANAGER' then public.scope_manager_state(s.payload)
      else public.scope_app_state(s.payload, public.account_branches(auth.uid()))
    end, s.revision
    from public.app_state s where s.singleton;
end $$;
revoke all on function public.load_app_state() from public, anon;
grant execute on function public.load_app_state() to authenticated;

create or replace function public.append_manager_entries(p_expected_revision bigint, p_entries jsonb)
returns bigint language plpgsql security definer set search_path = pg_catalog, public as $$
declare
  state_row public.app_state%rowtype; current_revision bigint;
  old_entries jsonb; added jsonb := '[]'::jsonb; settings jsonb; e jsonb; v jsonb; target jsonb;
  stamp text; list_key text;
  today constant text := to_char(now() at time zone 'Asia/Bangkok', 'YYYY-MM-DD');
  -- managerKinds and branches in store/model.ts.
  kinds constant text[] := array['expense', 'pay', 'reimburse', 'stockAdjust', 'transfer'];
  branch_names constant text[] := array['ศาลาแดง', 'มีนบุรี'];
begin
  if auth.uid() is null then raise exception 'Authentication required' using errcode = '42501'; end if;
  if coalesce(pg_column_size(p_entries), 0) > 2097152 then
    raise sqlstate 'PT413' using message = 'Payload too large'; end if;
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active
    and p.role::text = 'L1_MANAGER') then
    raise exception 'Only a manager account appends these entries' using errcode = '42501'; end if;
  if jsonb_typeof(p_entries) is distinct from 'array' then
    raise exception 'Invalid application state'; end if;
  -- Only the keys an entry has, and text in every value, so nothing unread gets in.
  for e in select x from jsonb_array_elements(p_entries) x loop
    if jsonb_typeof(e) <> 'object' or jsonb_typeof(e -> 'values') is distinct from 'object'
      or jsonb_typeof(e -> 'at') is distinct from 'string' then
      raise exception 'Invalid application state'; end if;
    if exists (select 1 from jsonb_object_keys(e) k
        where k <> all (array['id', 'kind', 'role', 'lotId', 'branch', 'date', 'at', 'values', 'actor']))
      or exists (select 1 from jsonb_each(e -> 'values') x where jsonb_typeof(x.value) <> 'string') then
      raise exception 'Invalid application state'; end if;
  end loop;
  select s.revision into current_revision from public.app_state s where s.singleton;
  if not found then
    raise exception 'Only an owner can initialize application state' using errcode = '42501'; end if;
  if p_expected_revision is null or p_expected_revision <> current_revision then
    raise sqlstate 'PT409' using message = 'State changed on another device. Reload and try again.'; end if;
  select * into state_row from public.app_state where singleton for update;
  if p_expected_revision <> state_row.revision then
    raise sqlstate 'PT409' using message = 'State changed on another device. Reload and try again.'; end if;
  old_entries := state_row.payload -> 'entries';
  settings := state_row.payload -> 'config';

  if exists (select 1 from jsonb_array_elements(p_entries) n where n ->> 'actor' is distinct from 'manager') then
    raise exception 'Entry actor does not match signed-in account' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_entries) n where n ->> 'role' is distinct from 'owner') then
    raise exception 'Entry role does not match signed-in account' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_entries) n
    where not coalesce(n ->> 'kind' = any (kinds || array['entryEdit', 'void', 'config']), false)
  ) then raise exception 'Entry kind is not allowed for this account' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_entries) n
    where coalesce(n ->> 'id', '') = ''
      or (select count(*) from jsonb_array_elements(p_entries) x where x ->> 'id' = n ->> 'id') > 1
      or exists (select 1 from jsonb_array_elements(old_entries) o where o ->> 'id' = n ->> 'id')
  ) then raise exception 'Entry id must be unique' using errcode = '42501'; end if;
  if exists (select 1 from jsonb_array_elements(p_entries) n where public.is_meat_entry(n)) then
    raise exception 'Only an owner allocates meat' using errcode = '42501'; end if;

  -- In log order, so an entry sees the ones before it in this save (an edit, then its undo).
  for e in select x from jsonb_array_elements(p_entries) with ordinality t(x, ord) order by ord loop
    v := e -> 'values';
    if not coalesce(e ->> 'date' ~ '^\d{4}-\d{2}-\d{2}$' and e ->> 'date' <= today, false)
      or not (coalesce(v ->> 'toDate', '') = ''
        or (v ->> 'toDate' ~ '^\d{4}-\d{2}-\d{2}$' and v ->> 'toDate' <= today)) then
      raise exception 'Entry date is invalid or after today' using errcode = '42501'; end if;
    -- The branch mutate() stamps: the one a payment's stock goes to, or the warehouse's.
    stamp := case
      when e ->> 'kind' = 'pay' then coalesce(v ->> 'branch', '')
      when e ->> 'kind' in ('expense', 'stockAdjust') and v ->> 'warehouse' = any (branch_names)
        then v ->> 'warehouse'
      else '' end;
    if e ->> 'branch' is distinct from stamp or not (stamp = '' or stamp = any (branch_names)) then
      raise exception 'Entry branch does not match its values' using errcode = '42501'; end if;
    if e ->> 'kind' = 'config' then
      if v = '{}' then raise exception 'Invalid application state'; end if;
      for list_key in select jsonb_object_keys(v) loop
        settings := public.append_catalogue_rows(settings, old_entries || added, list_key, v ->> list_key);
      end loop;
    end if;
    -- editBlock and voidBlock in store/visibility.ts: a Manager changes a live entry of its own.
    if e ->> 'kind' in ('entryEdit', 'void') then
      target := null;
      select x into target from jsonb_array_elements(old_entries || added) x
        where x ->> 'id' = v ->> 'targetId' limit 1;
      if not coalesce(target ->> 'actor' = 'manager' and (target ->> 'kind' = any (kinds)
          or (e ->> 'kind' = 'void' and target ->> 'kind' in ('entryEdit', 'void'))), false) then
        raise exception 'Change target is not an entry of this account' using errcode = '42501'; end if;
      if public.entry_voided(old_entries || added, target) then
        raise exception 'Entry is already deleted' using errcode = '42501'; end if;
      -- Which branch an entry is of is fixed when it is saved (editLockedKeys in store/model.ts).
      if e ->> 'kind' = 'entryEdit' and (
          (coalesce(v ->> 'to.branch', '') <> '' and v ->> 'to.branch' is distinct from target ->> 'branch')
          or (coalesce(v ->> 'to.warehouse' = any (branch_names), false)
            and v ->> 'to.warehouse' is distinct from target ->> 'branch')) then
        raise exception 'Edit cannot move an entry to another branch' using errcode = '42501'; end if;
      -- As in append_entries: a delete naming a delete or an edit is not deleted in turn.
      if e ->> 'kind' = 'void' and target ->> 'kind' = 'void' and not coalesce((
          select x ->> 'kind' not in ('void', 'entryEdit') from jsonb_array_elements(old_entries || added) x
          where x ->> 'id' = target -> 'values' ->> 'targetId' limit 1), false) then
        raise exception 'An undo cannot be undone' using errcode = '42501'; end if;
    end if;
    added := added || jsonb_build_array(e);
  end loop;

  update public.app_state
    set payload = jsonb_set(jsonb_set(payload, '{entries}', old_entries || added), '{config}', coalesce(settings, '{}'::jsonb)),
      revision = app_state.revision + 1, updated_at = now(), updated_by = auth.uid()
    where singleton returning app_state.revision into current_revision;
  return current_revision;
end $$;
revoke all on function public.append_manager_entries(bigint, jsonb) from public, anon;
grant execute on function public.append_manager_entries(bigint, jsonb) to authenticated;

-- The storage keys (<folder>/<uuid>) of the files a signed-in Manager may open: those its copy
-- still names once a sale is cut. Several files of one note are joined by a newline. Empty for
-- any other account. Called by the read policy below, so authenticated may run it.
create or replace function public.manager_attachment_keys() returns text[]
language plpgsql stable security definer set search_path = pg_catalog, public as $$
begin
  if not exists (select 1 from public.profiles p where p.id = auth.uid() and p.is_active
    and p.role::text = 'L1_MANAGER') then return '{}'::text[]; end if;
  return array(
    select distinct f.key
    from public.app_state s,
      jsonb_array_elements(public.scope_manager_state(s.payload) -> 'entries') e,
      jsonb_each_text(case when jsonb_typeof(e -> 'values') = 'object' then e -> 'values' else '{}'::jsonb end) v,
      regexp_split_to_table(v.value, '\n') f(key)
    where s.singleton and v.key in ('attachmentStorageKey', 'to.attachmentStorageKey') and f.key <> '');
end $$;
revoke all on function public.manager_attachment_keys() from public, anon;
grant execute on function public.manager_attachment_keys() to authenticated;

-- Beside the policies of 20261002000003 (permissive ones are OR'd): an uploader's own files and the
-- branding it already lets a Manager read.
do $$
begin
  if to_regclass('storage.buckets') is null then
    raise notice 'storage schema not present, skipping the attachments policies';
    return;
  end if;

  drop policy if exists attachments_manager_read on storage.objects;
  drop policy if exists attachments_manager_insert on storage.objects;

  -- The keys are read once per query (an uncorrelated subselect), not once per object.
  execute $p$
    create policy attachments_manager_read on storage.objects for select to authenticated using (
      bucket_id = 'attachments'
      and regexp_replace(objects.name, '/[^/]*$', '') = any ((select public.manager_attachment_keys())::text[])
    )
  $p$;
  execute $p$
    create policy attachments_manager_insert on storage.objects for insert to authenticated with check (
      bucket_id = 'attachments'
      and (storage.foldername(objects.name))[1] in ('purchase', 'pay', 'payroll')
      and exists (
        select 1 from public.profiles p
         where p.id = (select auth.uid()) and p.is_active and p.role::text = 'L1_MANAGER'
      )
    )
  $p$;
end $$;
