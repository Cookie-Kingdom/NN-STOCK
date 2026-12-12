-- 2026-12-12: the Owner records a note for a branch (client handoff T12: the history shows who
-- made it and the branch it was recorded for).
--
-- * save_app_state: a new entry with role "branch" is accepted from the Owner when it carries
--   actor "owner" and its branch is a real branch (a BRANCH location, named the way
--   account_branches names it). One with no actor stays refused: a branch's own notes still
--   come only through append_entries, which is unchanged.
--
-- save_app_state as 20261129000001_owner_manages_all.sql defined it, with only that rule changed.
-- app_state_scope_rules() is not redefined here: 20261129000001 holds the latest definition.
-- JS port: saveState in src/lib/local-db.server.ts.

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
  -- branch's note it records for that branch).
  if exists (
    select 1 from jsonb_array_elements(new_entries) with ordinality n(entry, ord)
    where n.ord > old_entry_count and not coalesce(n.entry ->> 'actor' is null
      or (n.entry ->> 'actor' = 'owner' and n.entry ->> 'role' in ('foodiva', 'cm', 'branch')), false)
  ) then raise exception 'Entry actor does not match signed-in account' using errcode = '42501'; end if;
  -- A branch's own notes come through append_entries: a new entry with role "branch" here is one
  -- the Owner records for the branch, so it carries actor "owner". Its edits, deletes and undos
  -- (role "owner") the Owner may save about any note, a branch's included (editBlock / voidBlock
  -- in store/visibility.ts).
  if exists (
    select 1 from jsonb_array_elements(new_entries) with ordinality n(entry, ord)
    where n.ord > old_entry_count and n.entry ->> 'role' = 'branch' and n.entry ->> 'actor' is null
  ) then raise exception 'Only a branch account writes a branch''s notes' using errcode = '42501'; end if;
  -- ...and names a real branch: a BRANCH location, named as account_branches names it.
  if exists (
    select 1 from jsonb_array_elements(new_entries) with ordinality n(entry, ord)
    where n.ord > old_entry_count and n.entry ->> 'role' = 'branch' and not exists (
      select 1 from public.locations l where l.kind = 'BRANCH'
        and case when l.name_th like '%มีนบุรี%' then 'มีนบุรี' else 'ศาลาแดง' end = n.entry ->> 'branch')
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
