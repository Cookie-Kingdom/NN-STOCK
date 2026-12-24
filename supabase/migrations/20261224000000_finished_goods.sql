-- Finished goods (PD- codes, ids `ing-pd-…`) are rows of config.ingredientList: a Manager may add one,
-- under its own code. Only the code check of append_catalogue_rows changes (20261220000000_manager_role);
-- its JS port is appendCatalogueRows in src/lib/local-db.server.ts. No stored data changes.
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
      or r ->> 'code' !~ (case when materials then '^MAT-' when r ->> 'id' like 'ing-pd-%' then '^PD-' else '^ING-' end || '(\d{4}|[1-9]\d{4,8})$')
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
revoke all on function public.append_catalogue_rows(jsonb, jsonb, text, text) from public, anon, authenticated;
