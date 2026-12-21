-- 2026-12-18: the Owner's whole-state cap goes from 2 MiB to 5 MiB.
--
-- The Owner sends the whole app_state to save_app_state, and that state crossed 2 MiB
-- (2,104,252 bytes of JSON on 2026-12-17), so every Owner save failed with "Payload too large".
-- New edits now store `from.<key>` only for the keys they change (src/lib/store/mutate.ts), but
-- the old ones stay. append_entries keeps its 2 MiB cap: a branch sends only its new entries.
--
-- The current definition is patched in place rather than copied, so a later save_app_state
-- keeps the rest of its body. JS port: saveState (MAX_STATE_BYTES) in src/lib/local-db.server.ts.
do $$
declare def text;
begin
  def := pg_get_functiondef('public.save_app_state(jsonb, bigint)'::regprocedure);
  if position('pg_column_size(p_payload) > 2097152' in def) = 0 then
    raise exception 'save_app_state limit not found'; end if;
  execute replace(def, 'pg_column_size(p_payload) > 2097152', 'pg_column_size(p_payload) > 5242880');
end $$;
revoke all on function public.save_app_state(jsonb, bigint) from public, anon;
grant execute on function public.save_app_state(jsonb, bigint) to authenticated;
