-- Capy Fish 0.3 checks: Moonlight Lagoon lock, daily challenges, weekly tournament.
-- Paste into the Supabase SQL editor and run. Like server_checks.sql it ROLLS EVERYTHING BACK:
-- the red error at the end is the report. Look for "ok" lines and no "FAIL".
do $$
declare
  a uuid := gen_random_uuid(); b uuid := gen_random_uuid(); c uuid := gen_random_uuid();
  out text := ''; r jsonb; r2 jsonb; op uuid; bite uuid; ch jsonb; coins0 int; sp text; w int; lw timestamptz;
  other_idx int := (select min(i) from generate_series(0, 18) i where not (i = any (capyfish._daily_picks(capyfish._day(now())))));
  as_user text := 'request.jwt.claims';
begin
  insert into auth.users (id, aud, role, is_anonymous, created_at, updated_at) values
    (a, 'authenticated', 'authenticated', true, now(), now()), (b, 'authenticated', 'authenticated', true, now(), now()),
    (c, 'authenticated', 'authenticated', true, now(), now());
  perform set_config('role', 'authenticated', true);
  perform set_config(as_user, json_build_object('sub', a, 'role', 'authenticated')::text, true);
  perform public.capyfish_start('Tester A');
  perform set_config(as_user, json_build_object('sub', b, 'role', 'authenticated')::text, true);
  perform public.capyfish_start('Tester B');
  perform set_config(as_user, json_build_object('sub', c, 'role', 'authenticated')::text, true);
  perform public.capyfish_start('Tester C');
  perform set_config(as_user, json_build_object('sub', a, 'role', 'authenticated')::text, true);

  -- Moonlight Lagoon opens at 5 species
  begin perform public.capyfish_cast('dock', null, gen_random_uuid(), 'lagoon'); out := out || E'FAIL lagoon open for a new player\n';
  exception when others then out := out || format(E'ok lagoon locked for a new player (%s)\n', sqlerrm); end;
  perform set_config('role', 'postgres', true);
  insert into capyfish.journal (player_id, species, caught, best)
    select a, s, 1, 1 from unnest(array['sunfish','pebble_perch','lily_carp','mud_catfish','splash_bass']) s;
  perform set_config('role', 'authenticated', true);
  r := public.capyfish_cast('lily', null, gen_random_uuid(), 'lagoon');
  out := out || format(E'lagoon cast after 5 species: %s (pickle=%s)\n', r->>'species', r->>'pickle');
  r := public.capyfish_cast('dock', null, gen_random_uuid());
  out := out || format(E'tropical cast still works: %s\n', r->>'species');

  -- Daily challenges: land a spread of fish today, plus a net assist
  perform set_config('role', 'postgres', true);
  insert into capyfish.bites (player_id, pond, spot, species, weight, lure, rod, seed, status, created_at, resolved_at)
    select a, x.pond, x.spot, x.species, x.weight, 'worm', 'twig', 1, 'landed', now() - interval '1 minute', now()
    from (values ('tropical','dock','sunfish',1.0), ('tropical','dock','sunfish',1.1), ('tropical','dock','pebble_perch',1.2), ('tropical','dock','pebble_perch',1.3),
      ('tropical','lily','lily_carp',4.0), ('tropical','lily','mud_catfish',8.0), ('tropical','lily','lily_carp',13.0),
      ('tropical','waterfall','rainbow_darter',1.0), ('tropical','waterfall','splash_bass',3.0), ('tropical','waterfall','splash_bass',4.0),
      ('lagoon','dock','glow_guppy',0.9), ('lagoon','waterfall','star_eel',5.0)) x(pond, spot, species, weight);
  insert into capyfish.bites (player_id, spot, species, weight, lure, rod, seed, status, created_at, resolved_at)
    values (b, 'dock', 'sunfish', 1, 'worm', 'twig', 1, 'landed', now() - interval '1 minute', now()) returning id into bite;
  insert into capyfish.assists (bite_id, helper_id) values (bite, a);
  perform set_config('role', 'authenticated', true);
  r := public.capyfish_daily();
  out := out || format(E'today''s challenges: %s\n', (select string_agg(format('%s %s/%s done=%s', x->>'id', x->>'progress', x->>'n', x->>'done'), '; ') from jsonb_array_elements(r->'challenges') x));
  select (state ->> 'coins')::int into coins0 from (select public.capyfish_state() as state) t;
  ch := r->'challenges'->0;
  op := gen_random_uuid();
  r := public.capyfish_daily_claim((ch->>'idx')::int, op);
  r2 := public.capyfish_daily_claim((ch->>'idx')::int, op);
  out := out || format(E'claim "%s": +%s coins (expected %s), replay +%s, balance %s -> %s\n', ch->>'id', r->>'coins', ch->>'reward', r2->>'coins', coins0, r2->'state'->>'coins');
  begin perform public.capyfish_daily_claim((ch->>'idx')::int, gen_random_uuid()); out := out || E'FAIL claimed twice\n';
  exception when others then out := out || format(E'ok second claim rejected (%s)\n', sqlerrm); end;
  begin perform public.capyfish_daily_claim(other_idx, gen_random_uuid());
    out := out || E'FAIL claimed a challenge that isn''t today''s\n';
  exception when others then out := out || format(E'ok not-today''s challenge rejected (%s)\n', sqlerrm); end;

  -- Weekly tournament: last week B and C tie on weight (B earlier), A third
  perform set_config('role', 'postgres', true);
  w := capyfish._week(capyfish._day(now()));
  sp := capyfish._tourney_species(w - 1);
  lw := to_timestamp(((w - 1) * 7 - 3) * 86400.0) + interval '1 day';
  insert into capyfish.bites (player_id, pond, spot, species, weight, lure, rod, seed, status, created_at, resolved_at) values
    (b, 'tropical', 'lily', sp, 7.0, 'worm', 'twig', 1, 'landed', lw, lw),
    (c, 'tropical', 'lily', sp, 7.0, 'worm', 'twig', 1, 'landed', lw + interval '1 hour', lw + interval '1 hour'),
    (a, 'tropical', 'lily', sp, 5.0, 'worm', 'twig', 1, 'landed', lw, lw),
    (a, 'tropical', 'lily', sp, 2.0, 'worm', 'twig', 1, 'landed', lw, lw),
    (a, 'tropical', 'lily', capyfish._tourney_species(w), 3.3, 'worm', 'twig', 1, 'landed', now(), now());
  perform set_config('role', 'authenticated', true);
  r := public.capyfish_tournament();
  out := out || format(E'this week: %s, my entry %s; last week %s: my rank %s, prize %s\n', r->>'species', r->'me', r->'last'->>'species', r->'last'->>'rank', r->'last'->>'prize');
  op := gen_random_uuid();
  r := public.capyfish_tournament_claim(op);
  r2 := public.capyfish_tournament_claim(op);
  out := out || format(E'tournament claim: rank %s +%s coins, replay +%s\n', r->>'rank', r->>'coins', r2->>'coins');
  begin perform public.capyfish_tournament_claim(gen_random_uuid()); out := out || E'FAIL tournament prize paid twice\n';
  exception when others then out := out || format(E'ok second tournament claim rejected (%s)\n', sqlerrm); end;
  perform set_config(as_user, json_build_object('sub', b, 'role', 'authenticated')::text, true);
  r := public.capyfish_tournament();
  out := out || format(E'B last week: rank %s prize %s (tie with C goes to the earlier catch)\n', r->'last'->>'rank', r->'last'->>'prize');
  raise exception E'RESULTS (all rolled back)\n%', out;
end $$;
