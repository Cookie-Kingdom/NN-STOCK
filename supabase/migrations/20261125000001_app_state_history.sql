-- Every saved revision of app_state, so a bad save can be rolled back from SQL. It guards
-- against wrong writes only: the copy that survives losing the project is the daily
-- off-site backup (ops/backup). No client reads or writes it; RLS on, no policy, no grant.
--
-- Roll back (SQL editor, as postgres):
--   update public.app_state s set payload = h.payload, revision = s.revision + 1,
--     updated_at = now(), updated_by = h.updated_by
--   from public.app_state_history h where s.singleton and h.revision = <revision>;

create table public.app_state_history (
  id bigint generated always as identity primary key,
  revision bigint not null, payload jsonb not null,
  updated_at timestamptz not null, updated_by uuid not null
);
alter table public.app_state_history enable row level security;
revoke all on public.app_state_history from anon, authenticated;

create or replace function private.keep_app_state_history() returns trigger
language plpgsql security definer set search_path = pg_catalog, public as $$
begin
  insert into public.app_state_history (revision, payload, updated_at, updated_by)
  values (new.revision, new.payload, new.updated_at, new.updated_by);
  -- shortcut: keeps the latest 500 saves (days of work, not weeks); raise it if storage allows.
  delete from public.app_state_history
  where id <= (select max(id) - 500 from public.app_state_history);
  return null;
end $$;
revoke all on function private.keep_app_state_history() from public, anon, authenticated;

create trigger app_state_keep_history after insert or update on public.app_state
for each row execute function private.keep_app_state_history();
