-- Keep the branch's cooked identity while stripping costs; legacy lots stay raw.
-- server.test.ts exercises the same payload through the local JS projection.
do $$
declare
  state constant jsonb := $raw_cooked_state$
  {"version":9,
   "config":{"meatTypes":"[{\"id\":\"meat\",\"code\":\"RM-0001\",\"name\":\"เนื้อ\",\"stage\":\"raw\"},{\"id\":\"meat-cooked\",\"code\":\"CM-0001\",\"name\":\"เนื้อรมควัน\",\"stage\":\"cooked\"}]"},
   "lots":[
     {"id":"S1","poId":"SO-1","kind":"shipment","config":{},"values":{"meatType":"meat","outputMeatType":"meat-cooked","price":"700","meatCost":"900"}},
     {"id":"S2","poId":"SO-2","kind":"shipment","config":{},"values":{"meatType":"meat","outputMeatType":"meat-cooked","invoiceAmount":"100"}},
     {"id":"legacy","poId":"SO-OLD","kind":"shipment","config":{},"values":{"meatType":"meat"}}],
   "entries":[
     {"id":"r1","kind":"receive","role":"branch","lotId":"S1","branch":"มีนบุรี","date":"2026-09-01","at":"","values":{"kg":"12"}},
     {"id":"r2","kind":"receive","role":"branch","lotId":"S2","branch":"มีนบุรี","date":"2026-09-01","at":"","values":{"kg":"8"}},
     {"id":"rd","kind":"receive","role":"branch","lotId":"","branch":"มีนบุรี","date":"2026-09-01","at":"","values":{"meatType":"meat-cooked","kg":"5"}},
     {"id":"rl","kind":"receive","role":"branch","lotId":"legacy","branch":"มีนบุรี","date":"2026-09-01","at":"","values":{"kg":"3"}}]}
  $raw_cooked_state$::jsonb;
  seen jsonb;
begin
  seen := public.scope_app_state(state, array['มีนบุรี']);
  if seen #>> '{lots,0,values,outputMeatType}' is distinct from 'meat-cooked'
    or seen #>> '{lots,1,values,outputMeatType}' is distinct from 'meat-cooked'
    or seen #>> '{lots,0,values,meatType}' is distinct from 'meat'
    or seen #> '{lots,2,values}' is distinct from '{"meatType":"meat"}'::jsonb
    or (seen #> '{lots,0,values}') ?| array['price', 'meatCost']
    or (seen #> '{lots,1,values}') ? 'invoiceAmount'
    or jsonb_array_length(seen -> 'entries') <> 4 then
    raise exception 'Raw/cooked branch projection changed identity or exposed costs';
  end if;
  raise exception 'RAW_COOKED_SCOPE_PASSED';
end $$;
