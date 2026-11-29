-- 2026-11-29: the Owner manages every note (vault: Spec/Account Stocking v2/Spec v2.md).
--
-- * save_app_state: the Owner may now save an edit, a delete or an undo (role "owner") of a
--   branch's note. It still jots none (no new entry with role "branch"); append_entries is
--   unchanged, so a branch still changes only its own notes and never a change of the Owner's.
--   A branch already receives the Owner's changes of its notes (scope_app_state follows every
--   edit or delete naming an entry it receives, whoever made it), so its figures follow.
-- * app_state_scope_rules: `stockAdjust` (the Owner's adjustment of an item's balance at one
--   place, stamped with the branch when the place is one) reaches that branch as a stock line,
--   like an expense bought into its warehouse. Must equal `branchScope` in src/lib/role-scope.ts
--   (tests/unit/server.test.ts reads the JSON below).
--
-- save_app_state as 20261002000005_app_state_rpc.sql defined it, with only that rule changed.
-- JS ports: saveState in src/lib/local-db.server.ts, scopeDatabase in src/lib/role-scope.ts.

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
  -- The Owner stamps "owner" on an entry it jotted for someone else (an old partner step; a
  -- branch's note is refused below).
  if exists (
    select 1 from jsonb_array_elements(new_entries) with ordinality n(entry, ord)
    where n.ord > old_entry_count and not coalesce(n.entry ->> 'actor' is null
      or (n.entry ->> 'actor' = 'owner' and n.entry ->> 'role' in ('foodiva', 'cm', 'branch')), false)
  ) then raise exception 'Entry actor does not match signed-in account' using errcode = '42501'; end if;
  -- A branch's notes are the branch's to jot (append_entries): no new entry with role "branch".
  -- Its edits, deletes and undos (role "owner") the Owner may save about any note, a branch's
  -- included (editBlock / voidBlock in store/visibility.ts).
  if exists (
    select 1 from jsonb_array_elements(new_entries) with ordinality n(entry, ord)
    where n.ord > old_entry_count and n.entry ->> 'role' = 'branch'
  ) then raise exception 'Only a branch account writes a branch''s notes' using errcode = '42501'; end if;
  if not has_row then
    return query insert into public.app_state(singleton, payload, revision, updated_by) values (true, p_payload, 1, auth.uid())
      returning app_state.revision, app_state.updated_at; return;
  end if;
  return query update public.app_state set payload = p_payload, revision = app_state.revision + 1, updated_at = now(), updated_by = auth.uid()
    where singleton returning app_state.revision, app_state.updated_at;
end; $$;
revoke all on function public.save_app_state(jsonb, bigint) from public, anon;
grant execute on function public.save_app_state(jsonb, bigint) to authenticated;

create or replace function public.app_state_scope_rules() returns jsonb
language sql immutable set search_path = pg_catalog as $$ select $rules$
{
  "kinds": ["receive", "sale", "influencerBox", "materials", "meatCount", "pay", "transferReceive", "daily",
    "opening"],
  "hiddenKeys": ["price", "invoiceAmount", "netPayable", "lines", "estimatedCost", "serviceRate", "outboundCost",
    "returnCost", "meatCost", "wasteCost"],
  "configKeys": ["packKg", "materialList", "materialListAfter", "skuHigh", "salesChannels", "payCategories",
    "rawRiceBranches", "boxRecipe", "products", "meatTypes",
    "ingredientList"],
  "stockKinds": ["pay", "expense", "stockAdjust"],
  "stockKeys": ["category", "item", "qty", "branch", "sku", "warehouse", "purpose", "project", "status", "targetId",
    "targetKind", "to.category", "to.item", "to.qty", "to.sku", "to.warehouse", "to.purpose", "to.project",
    "to.status", "fromDate", "toDate"],
  "wholeKinds": ["transfer"],
  "sharedKinds": ["stockItem"]
}
$rules$::jsonb $$;

-- `create or replace` keeps the grants of file 4 (revoked from public, anon, authenticated); said
-- again so this file stands on its own.
revoke all on function public.app_state_scope_rules() from public, anon, authenticated;
