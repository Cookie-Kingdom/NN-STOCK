-- 2026-12-21: projects by slug. "Nerdnuea x LINE MAN" is now Nerdnuea x Delivery, and the Owner can add a
-- project (config.projects, a JSON string list of { slug, name }). A note names its project by
-- slug: 'nn-x-delivery' for Nerdnuea x Delivery, 'nn-x-prg' for Nerdnuea x Paragon.
--
-- NEVER `supabase db push` this on prod (its schema_migrations holds the old history): run it by
-- hand in the SQL editor, as postgres. It is safe to run again: the data update changes nothing
-- the second time.
--
-- 1. manager_scope_rules: the Manager receives config.projects (the sidebar's names).
--    JS port: managerScope in src/lib/role-scope.ts (tests/unit/manager.test.ts reads the JSON below).
--    A branch's scope is unchanged: it gets Nerdnuea x Delivery's name from the seed (normalize).
-- 2. One data update of the app_state row. save_app_state refuses any change to an entry already
--    saved, so the clients never rewrite them; this does, once:
--    * in every entry's values, `project`, `from.project` and `to.project`: 'Nerdnuea x LINE MAN'
--      → 'nn-x-delivery', 'Nerdnuea x Paragon' (any case, trimmed) → 'nn-x-prg';
--    * the same inside the `cashOpeningBalances` JSON string (config, and each `config` entry);
--    * config.projects set to the seed's list when absent;
--    * revision + 1, so every open client reloads (its next save would be stale). The
--      app_state_keep_history trigger keeps the revision before and after, as for any save.
--    Nothing else is touched (a free-text `reason` that names a project stays as typed).
-- Errors are raise exception or PTxxx only, never 40001 / 40P01 (PostgREST retries those forever).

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
    "companyPhone", "taxId", "foodivaContact", "foodivaAddress", "logoData", "logoStorageKey", "logoName",
    "projects"]
}
$rules$::jsonb $$;
revoke all on function public.manager_scope_rules() from public, anon, authenticated;

-- A stored project name as its slug; any other value as it is.
create function pg_temp.project_slug(v text) returns text
language sql immutable as $$
  select case lower(btrim(v))
    when 'nerdnuea x line man' then 'nn-x-delivery'
    when 'nerdnuea x paragon' then 'nn-x-prg'
    else v end
$$;

-- An entry's values (or the config) with its project keys and its cashOpeningBalances mapped.
create function pg_temp.project_values(v jsonb) returns jsonb
language plpgsql immutable as $$
declare
  k text;
  mapped jsonb;
begin
  if jsonb_typeof(v) is distinct from 'object' then return v; end if;
  foreach k in array array['project', 'from.project', 'to.project'] loop
    if jsonb_typeof(v -> k) = 'string' then
      v := jsonb_set(v, array[k], to_jsonb(pg_temp.project_slug(v ->> k)));
    end if;
  end loop;
  if (v ->> 'cashOpeningBalances') is json array then
    select coalesce(jsonb_agg(case when jsonb_typeof(r -> 'project') = 'string'
        then jsonb_set(r, '{project}', to_jsonb(pg_temp.project_slug(r ->> 'project')))
        else r end order by ord), '[]'::jsonb)
    into mapped
    from jsonb_array_elements((v ->> 'cashOpeningBalances')::jsonb) with ordinality t(r, ord);
    -- Rewritten only when a row changed, so an untouched string keeps its exact text.
    if mapped is distinct from (v ->> 'cashOpeningBalances')::jsonb then
      v := jsonb_set(v, '{cashOpeningBalances}', to_jsonb(mapped::text));
    end if;
  end if;
  return v;
end $$;

with next as (
  select s.singleton,
    jsonb_set(
      jsonb_set(s.payload, '{entries}', coalesce((
        select jsonb_agg(case when jsonb_typeof(e -> 'values') = 'object'
            then jsonb_set(e, '{values}', pg_temp.project_values(e -> 'values'))
            else e end order by ord)
        from jsonb_array_elements(s.payload -> 'entries') with ordinality t(e, ord)
      ), '[]'::jsonb)),
      '{config}',
      pg_temp.project_values(coalesce(s.payload -> 'config', '{}'::jsonb))
        || case when s.payload -> 'config' ? 'projects' then '{}'::jsonb
          else jsonb_build_object('projects',
            '[{"slug":"nn-x-delivery","name":"Nerdnuea x Delivery"},{"slug":"nn-x-prg","name":"Nerdnuea x Paragon"}]')
          end
    ) as payload
  from public.app_state s
  where s.singleton and jsonb_typeof(s.payload -> 'entries') = 'array'
)
update public.app_state s
set payload = n.payload, revision = s.revision + 1, updated_at = now()
from next n
where s.singleton = n.singleton and n.payload is distinct from s.payload;
