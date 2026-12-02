-- Applied to the new prod project (myyogfdspwwoupklaesi) on 2026-11-25 when it was set up.
-- Supabase's default privileges gave anon/authenticated every right on app_state; the design
-- is select for authenticated only (RLS narrows it).
revoke all on public.app_state from anon, authenticated;
grant select on public.app_state to authenticated;

-- Supabase's RLS auto-enable event trigger; EXECUTE is never checked when it fires, so this
-- only closes the RPC path. Absent outside Supabase.
do $$ begin
  if to_regprocedure('public.rls_auto_enable()') is not null then
    revoke execute on function public.rls_auto_enable() from public, anon, authenticated;
  end if;
end $$;
