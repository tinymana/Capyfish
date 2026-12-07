-- Capy Fish server checks. Paste into the Supabase SQL editor (project tiny-mana-jams) and run.
-- It plays through with three temporary test players and then ROLLS EVERYTHING BACK: the "error"
-- you see at the end is the report, and nothing is saved. Every line should start with "ok" or show
-- the expected values (no "FAIL").
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  out text := ''; r jsonb; r2 jsonb; op uuid; bite uuid; rcode text; sp text;
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at) values
    (a, 'authenticated', 'authenticated', true, now(), now()),
    (b, 'authenticated', 'authenticated', true, now(), now()),
    (c, 'authenticated', 'authenticated', true, now(), now());

  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  r := public.capyfish_start('Tester A');
  out := out || format(E'start A: coins=%s rod=%s lure=%s\n', r->>'coins', r->>'rod', r->>'lure');

  begin perform count(*) from capyfish.players; out := out || E'FAIL direct read allowed\n';
  exception when insufficient_privilege then out := out || E'ok direct table read blocked\n'; end;

  op := gen_random_uuid();
  r := public.capyfish_cast('dock', null, op);
  r2 := public.capyfish_cast('dock', null, op);
  bite := (r->>'biteId')::uuid; sp := r->>'species';
  out := out || format(E'cast replay returns same bite: %s (%s %s lb)\n', r->>'biteId' = r2->>'biteId', sp, round((r->>'weight')::numeric, 2));
  begin perform public.capyfish_land(bite, 'landed', gen_random_uuid()); out := out || E'FAIL instant landing accepted\n';
  exception when others then out := out || format(E'ok instant landing rejected (%s)\n', sqlerrm); end;

  perform set_config('role', 'postgres', true);
  update capyfish.bites set created_at = now() - interval '30 seconds' where id = bite;
  perform set_config('role', 'authenticated', true);
  op := gen_random_uuid();
  r := public.capyfish_land(bite, 'landed', op);
  r2 := public.capyfish_land(bite, 'landed', op);
  out := out || format(E'land: %s firstCatch=%s rank=%s, replay same fish=%s, fish count=%s\n',
    r->>'outcome', r->>'firstCatch', r->>'rank', r->>'fishId' = r2->>'fishId', jsonb_array_length(r2->'state'->'fish'));
  begin perform public.capyfish_land(bite, 'landed', gen_random_uuid()); out := out || E'FAIL second landing accepted\n';
  exception when others then out := out || format(E'ok second landing with new op rejected (%s)\n', sqlerrm); end;

  op := gen_random_uuid();
  r := public.capyfish_sell(null, op);
  r2 := public.capyfish_sell(null, op);
  out := out || format(E'sell: +%s coins, replay +%s, balance=%s, journal kept=%s, record kept=%s\n',
    r->>'coins', r2->>'coins', r2->'state'->>'coins', (r2->'state'->'journal') ? sp,
    exists (select 1 from jsonb_array_elements(public.capyfish_records(sp)->'top') x where (x->>'me')::boolean));

  begin perform public.capyfish_buy('golden', gen_random_uuid()); out := out || E'FAIL bought without coins\n';
  exception when others then out := out || format(E'ok buy too poor rejected (%s)\n', sqlerrm); end;
  perform set_config('role', 'postgres', true);
  update capyfish.players set coins = 100 where id = a;
  perform set_config('role', 'authenticated', true);
  op := gen_random_uuid();
  r := public.capyfish_buy('bamboo', op);
  r2 := public.capyfish_buy('bamboo', op);
  out := out || format(E'buy Bamboo Pro (65) from 100: coins=%s rod=%s, replay coins=%s\n', r->'state'->>'coins', r->'state'->>'rod', r2->'state'->>'coins');
  begin perform public.capyfish_buy('bamboo', gen_random_uuid()); out := out || E'FAIL bought twice\n';
  exception when others then out := out || format(E'ok buying twice rejected (%s)\n', sqlerrm); end;

  perform set_config('role', 'postgres', true);
  delete from capyfish.records where species = 'sunfish' and player_id = a;
  insert into capyfish.players (id, name, rod, lure, tube, shirt, hat, owned) values
    (b, 'Tester B', 'twig', 'worm', 'tube_hibiscus', 'shirt_red', 'hat_cap', array['twig','worm']),
    (c, 'Tester C', 'twig', 'worm', 'tube_hibiscus', 'shirt_red', 'hat_cap', array['twig','worm']);
  insert into capyfish.records values ('sunfish', b, 1.5999, '2026-01-01', null), ('sunfish', c, 1.5999, '2026-01-01', null);
  insert into capyfish.bites (player_id, spot, species, weight, lure, rod, seed, created_at)
    values (a, 'dock', 'sunfish', 1.5999, 'worm', 'twig', 1, now() - interval '1 minute') returning id into bite;
  perform set_config('role', 'authenticated', true);
  r := public.capyfish_land(bite, 'landed', gen_random_uuid());
  r2 := public.capyfish_records('sunfish');
  out := out || format(E'tie order (B and C same weight/time, A same weight later): %s; A rank=%s\n',
    (select string_agg(x->>'name', ' > ' order by (x->>'rank')::int) from jsonb_array_elements(r2->'top') x where x->>'name' like 'Tester%'), r2->'me'->>'rank');
  perform set_config('role', 'postgres', true);
  insert into capyfish.bites (player_id, spot, species, weight, lure, rod, seed, created_at)
    values (a, 'dock', 'sunfish', 0.5, 'worm', 'twig', 1, now() - interval '1 minute') returning id into bite;
  perform set_config('role', 'authenticated', true);
  r := public.capyfish_land(bite, 'landed', gen_random_uuid());
  out := out || format(E'smaller sunfish: recordImproved=%s, record still %s\n', r->>'recordImproved',
    (select x->>'weight' from jsonb_array_elements(public.capyfish_records('sunfish')->'top') x where (x->>'me')::boolean));
  perform set_config('role', 'postgres', true);
  insert into capyfish.bites (player_id, spot, species, weight, lure, rod, seed, created_at)
    values (a, 'dock', 'sunfish', 1.6, 'worm', 'twig', 1, now() - interval '1 minute') returning id into bite;
  perform set_config('role', 'authenticated', true);
  r := public.capyfish_land(bite, 'landed', gen_random_uuid());
  out := out || format(E'bigger sunfish: recordImproved=%s rank=%s, one record row for A=%s\n', r->>'recordImproved', r->>'rank',
    (select count(*) = 1 from jsonb_array_elements(public.capyfish_records('sunfish')->'top') x where (x->>'me')::boolean));

  r := public.capyfish_room_create(); rcode := r->>'code';
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.capyfish_room_join(lower(rcode));
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  r := public.capyfish_room_join(rcode);
  out := out || format(E'room %s: members=%s\n', rcode, jsonb_array_length(r->'members'));
  begin perform public.capyfish_room_join('ZZZZZ'); exception when others then out := out || format(E'ok bad code rejected (%s)\n', sqlerrm); end;
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  r := public.capyfish_cast('lily', rcode, gen_random_uuid()); bite := (r->>'biteId')::uuid;
  perform set_config('role', 'postgres', true);
  update capyfish.bites set created_at = now() - interval '40 seconds' where id = bite;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.capyfish_net(bite, gen_random_uuid());
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  r2 := public.capyfish_net(bite, gen_random_uuid());
  out := out || format(E'net on same catch: B ok=%s, C ok=%s (%s)\n', r->>'ok', r2->>'ok', r2->>'reason');
  perform set_config('request.jwt.claims', json_build_object('sub', a, 'role', 'authenticated')::text, true);
  r := public.capyfish_land(bite, 'landed', gen_random_uuid());
  out := out || format(E'A landed it, netted by %s\n', r->>'helperName');
  perform set_config('role', 'postgres', true);
  out := out || format(E'assists: B=%s C=%s; fish owned by A=%s\n',
    (select coalesce(sum(assists), 0) from capyfish.journal where player_id = b),
    (select coalesce(sum(assists), 0) from capyfish.journal where player_id = c),
    (select count(*) from capyfish.fish where bite_id = bite and owner = a));
  insert into capyfish.pickles (room_id, state, expires_at) select id, 'wake', now() + interval '40 seconds' from capyfish.rooms rr where rr.code = rcode;
  begin
    insert into capyfish.pickles (room_id, state, expires_at) select id, 'wake', now() + interval '40 seconds' from capyfish.rooms rr where rr.code = rcode;
    out := out || E'FAIL second active pickle allowed\n';
  exception when unique_violation then out := out || E'ok only one active Big Pickle per pond\n'; end;
  perform set_config('role', 'authenticated', true);
  perform set_config('request.jwt.claims', json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.capyfish_cast('dock', rcode, gen_random_uuid());
  perform set_config('request.jwt.claims', json_build_object('sub', c, 'role', 'authenticated')::text, true);
  r2 := public.capyfish_cast('dock', rcode, gen_random_uuid());
  out := out || format(E'Big Pickle wake: B hooked=%s (%s), C hooked=%s\n', r->>'pickle', r->>'species', r2->>'pickle');

  perform set_config('role', 'anon', true);
  perform set_config('request.jwt.claims', '{"role":"anon"}', true);
  begin perform public.capyfish_cast('dock', null, gen_random_uuid()); out := out || E'FAIL anon cast\n';
  exception when insufficient_privilege then out := out || E'ok signed-out visitor cannot fish\n'; end;
  r := public.capyfish_records('sunfish');
  out := out || format(E'signed-out visitor reads records: %s rows, fields=%s\n', jsonb_array_length(r->'top'),
    (select string_agg(k, ',') from jsonb_object_keys(r->'top'->0) k));
  raise exception E'RESULTS (all rolled back)\n%', out;
end $$;
