-- CAPY FISH 0.3: the Moonlight Lagoon (second pond), daily challenges and weekly tournaments.
-- Daily and tournament progress is worked out from landed catches (capyfish.bites), so nothing in the
-- catch or sale functions changes. Claims are one row each, so a prize can only be collected once.

alter table capyfish.bites add column if not exists pond text not null default 'tropical';
create index if not exists capyfish_bites_landed on capyfish.bites (player_id, status, resolved_at);
create index if not exists capyfish_bites_species_week on capyfish.bites (species, status, resolved_at);

create table if not exists capyfish.daily_claims (
  player_id uuid not null references capyfish.players (id) on delete cascade,
  day int not null,
  idx int not null,
  coins int not null,
  created_at timestamptz not null default now(),
  primary key (player_id, day, idx)
);
create table if not exists capyfish.tournament_claims (
  player_id uuid not null references capyfish.players (id) on delete cascade,
  week int not null,
  rank int not null,
  coins int not null,
  created_at timestamptz not null default now(),
  primary key (player_id, week)
);
alter table capyfish.daily_claims enable row level security;
alter table capyfish.tournament_claims enable row level security;

-- Fish now come from a pond's spot.
drop function if exists public.capyfish_cast(text, text, uuid);
drop function if exists capyfish._roll_species(text, text);
create or replace function capyfish._roll_species(p_pond text, p_spot text, p_lure text) returns text language plpgsql volatile set search_path = '' as $$
declare
  lure jsonb := capyfish._item(p_lure);
  odds jsonb := capyfish._bal() -> 'PONDS' -> p_pond -> 'spots' -> p_spot -> 'odds';
  total float8 := 0; r float8; rec record; last text;
begin
  for rec in select key, value::text::float8 * coalesce((lure -> 'species' ->> key)::float8, 1)
      * coalesce((lure -> 'spots' ->> p_spot)::float8, 1) as w from jsonb_each(odds) loop
    total := total + rec.w;
  end loop;
  r := random() * total;
  for rec in select key, value::text::float8 * coalesce((lure -> 'species' ->> key)::float8, 1)
      * coalesce((lure -> 'spots' ->> p_spot)::float8, 1) as w from jsonb_each(odds) loop
    r := r - rec.w; last := rec.key;
    if r < 0 then return rec.key; end if;
  end loop;
  return last;
end $$;

create or replace function public.capyfish_cast(p_spot text, p_room text default null, p_op uuid default null, p_pond text default 'tropical') returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  prev jsonb := capyfish._op_get(p_op, u);
  p capyfish.players;
  bal jsonb := capyfish._bal();
  room capyfish.rooms;
  pk capyfish.pickles;
  sp text; w float8; bite_id uuid; is_pickle boolean := false; wake jsonb := null;
  lure_mult float8;
begin
  if prev is not null then return prev; end if;
  if p_spot not in ('dock', 'lily', 'waterfall') then perform capyfish._err('bad_spot'); end if;
  if not (bal -> 'PONDS' ? p_pond) then perform capyfish._err('bad_spot'); end if;
  p := capyfish._player(u);
  if p_pond = 'lagoon' and (select count(*) from capyfish.journal where player_id = u and caught > 0)
      < (bal -> 'SETTINGS' ->> 'lagoonUnlock')::int then
    perform capyfish._err('pond_locked');
  end if;
  if (select count(*) from capyfish.fish where owner = u and place = 'livewell')
      >= (bal -> 'SETTINGS' ->> 'livewellSize')::int then
    perform capyfish._err('livewell_full');
  end if;
  lure_mult := coalesce((capyfish._item(p.lure) ->> 'pickle')::float8, 1);

  -- A new cast ends any fight this player left hanging.
  update capyfish.pickles set state = 'escaped'
    where id in (select pickle_id from capyfish.bites where player_id = u and status = 'hooked' and pickle_id is not null)
      and state = 'hooked';
  update capyfish.bites set status = 'expired', resolved_at = now() where player_id = u and status = 'hooked';

  if p_room is not null then
    select * into room from capyfish.rooms where code = upper(p_room) for update;
    if not found then perform capyfish._err('room_not_found'); end if;
    if not capyfish._active_member(room.id, u) then perform capyfish._err('not_in_room'); end if;
    update capyfish.room_members set last_seen = now() where room_id = room.id and player_id = u;
    update capyfish.rooms set last_active = now() where id = room.id;
    perform capyfish._tidy_pickles(room.id);
    -- Hook the wake if Big Pickle is circling (first caster wins). He only lives in the Tropical Pond.
    if p_pond = 'tropical' then
      update capyfish.pickles set state = 'hooked', hooked_by = u, expires_at = now() + interval '5 minutes'
        where room_id = room.id and state = 'wake' returning * into pk;
    end if;
    if p_pond <> 'tropical' then
      null;
    elsif found then
      is_pickle := true;
      perform capyfish._send(room.id, 'pickle', jsonb_build_object('id', pk.id, 'state', 'hooked', 'by', u, 'name', p.name));
    elsif not exists (select 1 from capyfish.pickles where room_id = room.id and state in ('wake', 'hooked'))
        and (room.last_pickle_at is null
          or room.last_pickle_at < now() - make_interval(secs => (bal -> 'SETTINGS' ->> 'pickleCooldown')::float8))
        and random() < (bal -> 'SETTINGS' ->> 'roomPickle')::float8 * lure_mult then
      insert into capyfish.pickles (room_id, state, expires_at)
        values (room.id, 'wake', now() + make_interval(secs => (bal -> 'SETTINGS' ->> 'wakeSeconds')::float8))
        returning * into pk;
      update capyfish.rooms set last_pickle_at = now() where id = room.id;
      wake := jsonb_build_object('id', pk.id, 'state', 'wake', 'expiresAt', (extract(epoch from pk.expires_at) * 1000)::bigint);
      perform capyfish._send(room.id, 'pickle', wake);
      pk := null;
    end if;
  elsif p_pond = 'tropical' and random() < (bal -> 'SETTINGS' ->> 'soloPickle')::float8 * lure_mult then
    insert into capyfish.pickles (solo_player, state, hooked_by, expires_at)
      values (u, 'hooked', u, now() + interval '5 minutes') returning * into pk;
    is_pickle := true;
  end if;

  sp := case when is_pickle then 'big_pickle' else capyfish._roll_species(p_pond, p_spot, p.lure) end;
  w := capyfish._roll_weight(sp, p.lure);
  insert into capyfish.bites (player_id, room_id, pickle_id, pond, spot, species, weight, lure, rod, seed)
    values (u, room.id, case when is_pickle then pk.id end, p_pond, p_spot, sp, w, p.lure, p.rod, floor(random() * 2147483647)::int)
    returning id into bite_id;
  return capyfish._op_put(p_op, u, 'cast', (
    select jsonb_build_object('biteId', b.id, 'species', b.species, 'weight', b.weight, 'seed', b.seed,
      'rod', b.rod, 'pickle', is_pickle, 'wake', wake)
    from capyfish.bites b where b.id = bite_id));
end $$;

-- ---------------------------------------------------------------- daily challenges

create or replace function capyfish._day(p_at timestamptz) returns int language sql immutable as $$
  select floor(extract(epoch from p_at) / 86400)::int
$$;

-- Same three picks as src/game/events.ts dailyPicks().
create or replace function capyfish._daily_picks(p_day int) returns int[] language plpgsql stable set search_path = '' as $$
declare n int := jsonb_array_length(capyfish._bal() -> 'DAILY'); picks int[] := '{}'; s int; i int;
begin
  foreach s in array array[p_day * 7 + 1, p_day * 13 + 5, p_day * 17 + 11] loop
    i := ((s % n) + n) % n;
    while i = any (picks) loop i := (i + 1) % n; end loop;
    picks := picks || i;
  end loop;
  return picks;
end $$;

-- Same counting as src/game/events.ts dailyProgress(), over fish landed that UTC day.
create or replace function capyfish._daily_progress(p_uid uuid, ch jsonb, p_day int) returns int language sql stable set search_path = '' as $$
  with c as (
    select species, weight, spot, pond from capyfish.bites
    where player_id = p_uid and status = 'landed'
      and resolved_at >= to_timestamp(p_day * 86400.0) and resolved_at < to_timestamp((p_day + 1) * 86400.0))
  select (case ch ->> 'kind'
    when 'count' then (select count(*) from c)
    when 'spot' then (select count(*) from c where spot = ch ->> 'spot' and pond = coalesce(ch ->> 'pond', 'tropical'))
    when 'species' then (select count(*) from c where species = ch ->> 'species')
    when 'weight' then (select count(*) from c where weight >= (ch ->> 'lb')::float8)
    when 'distinct' then (select count(distinct species) from c)
    when 'pond' then (select count(*) from c where pond = ch ->> 'pond')
    when 'assist' then (select count(*) from capyfish.assists a join capyfish.bites b on b.id = a.bite_id
      where a.helper_id = p_uid and b.status = 'landed'
        and b.resolved_at >= to_timestamp(p_day * 86400.0) and b.resolved_at < to_timestamp((p_day + 1) * 86400.0))
    else 0 end)::int
$$;

create or replace function public.capyfish_daily() returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare u uuid := capyfish._uid(); d int := capyfish._day(now()); out jsonb := '[]'; i int; ch jsonb; prog int;
begin
  foreach i in array capyfish._daily_picks(d) loop
    ch := capyfish._bal() -> 'DAILY' -> i;
    prog := least((ch ->> 'n')::int, capyfish._daily_progress(u, ch, d));
    out := out || jsonb_build_array(ch || jsonb_build_object('idx', i, 'progress', prog, 'done', prog >= (ch ->> 'n')::int,
      'claimed', exists (select 1 from capyfish.daily_claims where player_id = u and day = d and idx = i)));
  end loop;
  return jsonb_build_object('day', d, 'challenges', out);
end $$;

create or replace function public.capyfish_daily_claim(p_idx int, p_op uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  prev jsonb := capyfish._op_get(p_op, u);
  d int := capyfish._day(now()); ch jsonb; reward int;
begin
  if prev is not null then return prev; end if;
  perform capyfish._player(u);
  if not (p_idx = any (capyfish._daily_picks(d))) then perform capyfish._err('not_done'); end if;
  ch := capyfish._bal() -> 'DAILY' -> p_idx;
  if exists (select 1 from capyfish.daily_claims where player_id = u and day = d and idx = p_idx) then perform capyfish._err('claimed'); end if;
  if capyfish._daily_progress(u, ch, d) < (ch ->> 'n')::int then perform capyfish._err('not_done'); end if;
  reward := (ch ->> 'reward')::int;
  insert into capyfish.daily_claims (player_id, day, idx, coins) values (u, d, p_idx, reward);
  update capyfish.players set coins = coins + reward, updated_at = now() where id = u;
  return capyfish._op_put(p_op, u, 'daily', jsonb_build_object('coins', reward, 'state', capyfish._state(u)));
end $$;

-- ---------------------------------------------------------------- weekly tournaments (Monday to Monday, UTC)

create or replace function capyfish._week(p_day int) returns int language sql immutable as $$
  select floor((p_day + 3) / 7.0)::int
$$;

create or replace function capyfish._tourney_species(p_week int) returns text language sql stable set search_path = '' as $$
  select capyfish._bal() -> 'TOURNAMENT' -> 'species' ->> (((p_week % n) + n) % n)
  from (select jsonb_array_length(capyfish._bal() -> 'TOURNAMENT' -> 'species') as n) t
$$;

create or replace function capyfish._prize(p_rank bigint) returns int language sql stable set search_path = '' as $$
  select case when p_rank is null or p_rank < 1 then 0
    when p_rank <= 3 then (capyfish._bal() -> 'TOURNAMENT' -> 'prizes' ->> (p_rank - 1)::int)::int
    when p_rank <= 10 then (capyfish._bal() -> 'TOURNAMENT' -> 'prizes' ->> 3)::int else 0 end
$$;

-- Each player's heaviest catch of the week's species, ranked like the records boards.
create or replace function capyfish._tourney_board(p_week int)
returns table (player_id uuid, weight double precision, caught_at timestamptz, rk bigint) language sql stable set search_path = '' as $$
  with best as (
    select distinct on (b.player_id) b.player_id, b.weight, b.resolved_at
    from capyfish.bites b
    where b.status = 'landed' and b.species = capyfish._tourney_species(p_week)
      and b.resolved_at >= to_timestamp((p_week * 7 - 3) * 86400.0) and b.resolved_at < to_timestamp((p_week * 7 + 4) * 86400.0)
    order by b.player_id, b.weight desc, b.resolved_at asc)
  select best.player_id, best.weight, best.resolved_at, row_number() over (order by best.weight desc, best.resolved_at asc, best.player_id asc)
  from best
$$;

create or replace function public.capyfish_tournament() returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare
  u uuid := capyfish._uid(); w int := capyfish._week(capyfish._day(now()));
  me jsonb; last_rank bigint; top jsonb;
begin
  select jsonb_build_object('weight', t.weight, 'rank', t.rk) into me from capyfish._tourney_board(w) t where t.player_id = u;
  select coalesce(jsonb_agg(jsonb_build_object('rank', t.rk, 'name', p.name, 'weight', t.weight, 'me', t.player_id = u) order by t.rk), '[]')
    into top from capyfish._tourney_board(w) t join capyfish.players p on p.id = t.player_id where t.rk <= 10;
  select t.rk into last_rank from capyfish._tourney_board(w - 1) t where t.player_id = u;
  return jsonb_build_object(
    'week', w, 'species', capyfish._tourney_species(w),
    'endsAt', ((w + 1) * 7 - 3)::bigint * 86400000,
    'top', top, 'me', me,
    'last', jsonb_build_object('week', w - 1, 'species', capyfish._tourney_species(w - 1), 'rank', last_rank,
      'prize', capyfish._prize(last_rank),
      'claimed', exists (select 1 from capyfish.tournament_claims where player_id = u and week = w - 1)));
end $$;

create or replace function public.capyfish_tournament_claim(p_op uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  prev jsonb := capyfish._op_get(p_op, u);
  w int := capyfish._week(capyfish._day(now())) - 1; r bigint; prize int;
begin
  if prev is not null then return prev; end if;
  perform capyfish._player(u);
  select t.rk into r from capyfish._tourney_board(w) t where t.player_id = u;
  prize := capyfish._prize(r);
  if prize = 0 then perform capyfish._err('no_prize'); end if;
  if exists (select 1 from capyfish.tournament_claims where player_id = u and week = w) then perform capyfish._err('claimed'); end if;
  insert into capyfish.tournament_claims (player_id, week, rank, coins) values (u, w, r, prize);
  update capyfish.players set coins = coins + prize, updated_at = now() where id = u;
  return capyfish._op_put(p_op, u, 'tournament', jsonb_build_object('coins', prize, 'rank', r, 'state', capyfish._state(u)));
end $$;

-- ---------------------------------------------------------------- grants

do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname in ('capyfish_cast', 'capyfish_daily', 'capyfish_daily_claim', 'capyfish_tournament', 'capyfish_tournament_claim') loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'capyfish' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;

-- balance (same as supabase/balance.sql)
insert into capyfish.config (id, balance) values (1, '{"SPECIES":[{"id":"sunfish","name":"Sunfish","pond":"tropical","home":"dock","fight":"steady","fightText":"Light, steady pulls","min":0.3,"max":1.6,"base":6,"perLb":6,"strength":1,"rarity":"common","colors":["#f5a623","#e8742b","#ffe08a"]},{"id":"pebble_perch","name":"Pebble Perch","pond":"tropical","home":"dock","fight":"dart","fightText":"Quick, short darts","min":0.4,"max":2.2,"base":7,"perLb":6,"strength":1.3,"rarity":"common","colors":["#9fb86a","#4f6b3a","#e9f0c8"]},{"id":"lily_carp","name":"Lily Carp","pond":"tropical","home":"lily","fight":"sustained","fightText":"Slow sustained pulls","min":2,"max":14,"base":12,"perLb":2.5,"strength":2,"rarity":"common","colors":["#d9a35b","#a8682e","#f6e1b5"]},{"id":"mud_catfish","name":"Mud Catfish","pond":"tropical","home":"lily","fight":"dive","fightText":"Heavy dives","min":3,"max":28,"base":16,"perLb":2.2,"strength":2.8,"rarity":"uncommon","colors":["#7d7fa8","#4c4d73","#d8d6ee"]},{"id":"rainbow_darter","name":"Rainbow Darter","pond":"tropical","home":"waterfall","fight":"zigzag","fightText":"Sudden direction changes","min":0.5,"max":3,"base":12,"perLb":7,"strength":1.8,"rarity":"uncommon","colors":["#42b4ff","#ff5fa8","#ffe45c"]},{"id":"splash_bass","name":"Splash Bass","pond":"tropical","home":"waterfall","fight":"jump","fightText":"Jumps and sharp runs","min":1.5,"max":12,"base":15,"perLb":3.5,"strength":2.5,"rarity":"uncommon","colors":["#8dbb5a","#3f6b2c","#eef3c9"]},{"id":"golden_koi","name":"Golden Koi","pond":"tropical","home":"lily","fight":"surge","fightText":"Rare, long surges","min":4,"max":30,"base":80,"perLb":6,"strength":3.2,"rarity":"rare","colors":["#ffc21a","#ff7a1a","#fff4d6"]},{"id":"big_pickle","name":"Big Pickle","pond":"tropical","home":"event","fight":"lap","fightText":"A full lap around the pond","min":60,"max":180,"base":400,"perLb":4,"strength":3.6,"rarity":"legendary","colors":["#8fae2a","#56701a","#f1f0c0"]},{"id":"glow_guppy","name":"Glowfin Guppy","pond":"lagoon","home":"dock","fight":"dart","fightText":"Zippy little darts","min":0.3,"max":1.4,"base":9,"perLb":8,"strength":1.1,"rarity":"common","colors":["#38d8ff","#ff5fd2","#c8f8ff"],"glow":"#38f2ff"},{"id":"lantern_puffer","name":"Lantern Puffer","pond":"lagoon","home":"dock","fight":"steady","fightText":"Puffs up and tugs","min":0.8,"max":4,"base":12,"perLb":5,"strength":1.5,"rarity":"common","colors":["#ffd23f","#ff9a1f","#fff6c8"],"glow":"#ffe45c"},{"id":"moonray","name":"Moonray","pond":"lagoon","home":"lily","fight":"sustained","fightText":"Long gliding pulls","min":4,"max":22,"base":20,"perLb":3,"strength":2.6,"rarity":"uncommon","colors":["#7a6bff","#3d2fb0","#d8d0ff"],"glow":"#9b7bff"},{"id":"star_eel","name":"Starlight Eel","pond":"lagoon","home":"waterfall","fight":"zigzag","fightText":"Wriggles every which way","min":2,"max":12,"base":18,"perLb":4,"strength":2.2,"rarity":"uncommon","colors":["#4fe3a0","#1f8f6a","#e0fff0"],"glow":"#7dffb0"},{"id":"aurora_koi","name":"Aurora Koi","pond":"lagoon","home":"lily","fight":"surge","fightText":"Rare, shimmering surges","min":6,"max":34,"base":120,"perLb":7,"strength":3.4,"rarity":"rare","colors":["#ff7ad9","#7a4be0","#e8fff8"],"glow":"#ff9ae6"}],"PONDS":{"tropical":{"name":"Tropical Pond","blurb":"Sunny water, palm trees and a waterfall","night":false,"spots":{"dock":{"name":"Dock","blurb":"Easy bites by the boards","odds":{"sunfish":52,"pebble_perch":40,"lily_carp":5,"splash_bass":3}},"lily":{"name":"Lily Pads","blurb":"Carp, catfish and a golden glimmer","odds":{"lily_carp":46,"mud_catfish":30,"sunfish":12,"pebble_perch":9,"golden_koi":3}},"waterfall":{"name":"Waterfall","blurb":"Fast water, flashy fish","odds":{"rainbow_darter":44,"splash_bass":38,"pebble_perch":12,"mud_catfish":6}}}},"lagoon":{"name":"Moonlight Lagoon","blurb":"A glowing pond under the stars","night":true,"spots":{"dock":{"name":"Moon Dock","blurb":"Glowing little nibblers","odds":{"glow_guppy":55,"lantern_puffer":40,"moonray":5}},"lily":{"name":"Glow Reef","blurb":"Rays, eels and a rainbow shimmer","odds":{"moonray":45,"lantern_puffer":25,"glow_guppy":20,"star_eel":6,"aurora_koi":4}},"waterfall":{"name":"Starfall","blurb":"Eels dance in the falling light","odds":{"star_eel":50,"lantern_puffer":25,"glow_guppy":20,"moonray":5}}}}},"RODS":[{"id":"twig","name":"Twig Rod","price":0,"control":1,"power":1,"capacity":8,"blurb":"A trusty starter. Great for dock fish.","color":"#c98a4b"},{"id":"bamboo","name":"Bamboo Pro","price":65,"control":1.25,"power":1.25,"capacity":18,"blurb":"Bendy and calm. Carp and bass feel friendlier.","color":"#9cc65a"},{"id":"fiberglass","name":"Fiberglass Flex","price":240,"control":1.55,"power":1.55,"capacity":40,"blurb":"Holds steady through catfish dives.","color":"#3fa9f5"},{"id":"golden","name":"Golden Reel Rod","price":750,"control":1.9,"power":1.95,"capacity":150,"blurb":"Built for trophies. Big Pickle respects it.","color":"#ffc21a"}],"LURES":[{"id":"worm","name":"Bobber Worm","price":0,"blurb":"Everything nibbles it.","species":{},"spots":{},"color":"#ff8fa3"},{"id":"spinner","name":"Lily Spinner","price":60,"blurb":"Lily Pad and Glow Reef fish bite more often, and koi love it.","species":{"lily_carp":1.6,"mud_catfish":1.6,"golden_koi":4,"moonray":1.6,"aurora_koi":3},"spots":{},"color":"#7ed06a"},{"id":"popper","name":"Splash Popper","price":110,"blurb":"Waterfall and Starfall fish go wild for it, bass most of all.","species":{"rainbow_darter":1.8,"splash_bass":2.4,"star_eel":1.8},"spots":{},"color":"#42b4ff"},{"id":"jig","name":"Trophy Jig","price":320,"blurb":"Bigger fish everywhere, and Big Pickle notices.","species":{"golden_koi":1.5,"aurora_koi":1.5},"spots":{},"skew":1.25,"pickle":1.6,"color":"#b26bff"}],"COSMETICS":[{"id":"tube_hibiscus","slot":"tube","name":"Hibiscus Red","price":0,"colors":["#e8343f","#ffd23f","#ffffff"],"pattern":"hibiscus"},{"id":"tube_lagoon","slot":"tube","name":"Lagoon Blue","price":40,"colors":["#3b5bdb","#9fd8ff","#ffffff"],"pattern":"dots"},{"id":"tube_lime","slot":"tube","name":"Lime Lily","price":40,"colors":["#8ed14b","#e7ffb0","#ffffff"],"pattern":"hibiscus"},{"id":"tube_flamingo","slot":"tube","name":"Flamingo Pink","price":90,"colors":["#ff6fb5","#ffd1e8","#ffffff"],"pattern":"stripes"},{"id":"tube_pickle","slot":"tube","name":"Pickle Stripe","price":160,"colors":["#6f9a1e","#d6ea6b","#2f4a0c"],"pattern":"stripes"},{"id":"tube_gold","slot":"tube","name":"Golden Glam","price":400,"colors":["#ffc21a","#fff1a8","#c47d00"],"pattern":"gold"},{"id":"shirt_red","slot":"shirt","name":"Red Hibiscus Shirt","price":0,"colors":["#e8473c","#ffffff","#ffd6d6"],"pattern":"hibiscus","capy":{"outfit":"hawaiian","outfitColor":"#e8473c"}},{"id":"shirt_pink","slot":"shirt","name":"Pink Hibiscus Shirt","price":40,"colors":["#ff7eb6","#ffffff","#ffd1e8"],"pattern":"hibiscus","capy":{"outfit":"hawaiian","outfitColor":"#ff7eb6"}},{"id":"shirt_pineapple","slot":"shirt","name":"Pineapple Shirt","price":70,"colors":["#ffd23f","#3f8f3a","#fff3b0"],"pattern":"pineapple","capy":{"outfit":"hawaiian","outfitColor":"#ffd23f"}},{"id":"shirt_wave","slot":"shirt","name":"Big Wave Shirt","price":70,"colors":["#2a8ff0","#ffffff","#9fd8ff"],"pattern":"waves","capy":{"outfit":"hawaiian","outfitColor":"#2a8ff0"}},{"id":"shirt_lime","slot":"shirt","name":"Palm Leaf Shirt","price":90,"colors":["#4cbf4a","#ffffff","#c8f0a8"],"pattern":"hibiscus","capy":{"outfit":"hawaiian","outfitColor":"#4cbf4a"}},{"id":"hat_cap","slot":"hat","name":"Red Capy Cap","price":0,"colors":["#e23b3b","#ffffff","#f5b25a"],"pattern":"plain","capy":{"hat":"cap","hatColor":"#e8473c"}},{"id":"hat_straw","slot":"hat","name":"Straw Sun Hat","price":50,"colors":["#e9c46a","#b8862f","#ff6fb5"],"pattern":"plain","capy":{"hat":"straw"}},{"id":"hat_flowers","slot":"hat","name":"Flower Crown","price":50,"colors":["#ff6fb5","#ffd23f","#7ed06a"],"pattern":"plain","capy":{"hat":"flowers"}},{"id":"hat_bucket","slot":"hat","name":"Bucket Hat","price":60,"colors":["#2fc4b2","#ffffff","#2fc4b2"],"pattern":"plain","capy":{"hat":"bucket","hatColor":"#2fc4b2"}},{"id":"hat_goggles","slot":"hat","name":"Swim Goggles","price":60,"colors":["#2a5bd7","#9fd8ff","#ffffff"],"pattern":"plain","capy":{"hat":"none","glasses":"goggles"}},{"id":"hat_fish","slot":"hat","name":"Fish Hat","price":150,"colors":["#ff9a1f","#ffffff","#2a1640"],"pattern":"plain","capy":{"hat":"fish"}},{"id":"hat_pixel","slot":"hat","name":"Pixel Shades","price":220,"colors":["#111111","#6f9a1e","#ffffff"],"pattern":"plain","capy":{"hat":"none","glasses":"pixel"}},{"id":"hat_crown","slot":"hat","name":"Crown","price":500,"colors":["#ffd23f","#e8473c","#ffffff"],"pattern":"plain","capy":{"hat":"crown"}},{"id":"friend_capybara","slot":"friend","name":"Capybara","price":0,"colors":["#a8693d","#f3dcc0","#3a2418"],"capy":{"species":"capybara","fur":"#a8693d"}},{"id":"friend_otter","slot":"friend","name":"Ollie the Otter","price":400,"colors":["#7a5236","#f6f0e4","#2a1a12"],"capy":{"species":"otter","fur":"#7a5236"}},{"id":"friend_redpanda","slot":"friend","name":"Maple the Red Panda","price":400,"colors":["#c8552a","#f6f0e4","#3a2018"],"capy":{"species":"redpanda","fur":"#c8552a"}},{"id":"friend_axolotl","slot":"friend","name":"Lottie the Axolotl","price":400,"colors":["#ffb3c9","#ff8fb0","#7a4be0"],"capy":{"species":"axolotl","fur":"#ffb3c9"}},{"id":"friend_koala","slot":"friend","name":"Kobi the Koala","price":400,"colors":["#9aa0a8","#f6f0e4","#2a1a12"],"capy":{"species":"koala","fur":"#9aa0a8"}},{"id":"friend_frog","slot":"friend","name":"Ribbit the Frog","price":400,"colors":["#5fbf4a","#d8f0a0","#2a1a12"],"capy":{"species":"frog","fur":"#5fbf4a"}},{"id":"friend_penguin","slot":"friend","name":"Pip the Penguin","price":400,"colors":["#2b2d42","#f6f0e4","#ff9a1f"],"capy":{"species":"penguin","fur":"#2b2d42"}},{"id":"friend_duck","slot":"friend","name":"Puddles the Duck","price":400,"colors":["#ffd23f","#ffffff","#ff9a1f"],"capy":{"species":"duck","fur":"#ffd23f"}}],"SETTINGS":{"skew":2.2,"soloPickle":0.012,"roomPickle":0.05,"pickleCooldown":180,"wakeSeconds":45,"aquariumSize":12,"livewellSize":30,"startCoins":0,"biteTtl":600,"roomSize":8,"lagoonUnlock":5},"STARTER":{"rod":"twig","lure":"worm","tube":"tube_hibiscus","shirt":"shirt_red","hat":"hat_cap","friend":"friend_capybara"},"DAILY":[{"id":"catch5","text":"Catch 5 fish","kind":"count","n":5,"reward":40},{"id":"catch10","text":"Catch 10 fish","kind":"count","n":10,"reward":70},{"id":"dock3","text":"Catch 3 fish at the Dock","kind":"spot","n":3,"pond":"tropical","spot":"dock","reward":30},{"id":"lily3","text":"Catch 3 fish at the Lily Pads","kind":"spot","n":3,"pond":"tropical","spot":"lily","reward":35},{"id":"falls3","text":"Catch 3 fish at the Waterfall","kind":"spot","n":3,"pond":"tropical","spot":"waterfall","reward":35},{"id":"carp","text":"Catch a Lily Carp","kind":"species","n":1,"species":"lily_carp","reward":30},{"id":"bass","text":"Catch a Splash Bass","kind":"species","n":1,"species":"splash_bass","reward":40},{"id":"cat","text":"Catch a Mud Catfish","kind":"species","n":1,"species":"mud_catfish","reward":45},{"id":"darter","text":"Catch a Rainbow Darter","kind":"species","n":1,"species":"rainbow_darter","reward":40},{"id":"sun2","text":"Catch 2 Sunfish","kind":"species","n":2,"species":"sunfish","reward":25},{"id":"perch2","text":"Catch 2 Pebble Perch","kind":"species","n":2,"species":"pebble_perch","reward":25},{"id":"big5","text":"Land a fish over 5 lb","kind":"weight","n":1,"lb":5,"reward":50},{"id":"big12","text":"Land a fish over 12 lb","kind":"weight","n":1,"lb":12,"reward":90},{"id":"variety3","text":"Catch 3 different kinds of fish","kind":"distinct","n":3,"reward":45},{"id":"variety5","text":"Catch 5 different kinds of fish","kind":"distinct","n":5,"reward":80},{"id":"lagoon","text":"Catch a fish in the Moonlight Lagoon","kind":"pond","n":1,"pond":"lagoon","reward":50},{"id":"guppy","text":"Catch a Glowfin Guppy","kind":"species","n":1,"species":"glow_guppy","reward":40},{"id":"eel","text":"Catch a Starlight Eel","kind":"species","n":1,"species":"star_eel","reward":55},{"id":"assist","text":"Help a friend with the net","kind":"assist","n":1,"reward":60}],"TOURNAMENT":{"species":["lily_carp","splash_bass","pebble_perch","moonray","mud_catfish","rainbow_darter","lantern_puffer","sunfish","star_eel","glow_guppy"],"prizes":[600,400,250,100]}}'::jsonb)
on conflict (id) do update set balance = excluded.balance;
