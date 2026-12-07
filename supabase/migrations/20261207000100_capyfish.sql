-- CAPY FISH backend (Supabase, project tiny-mana-jams).
-- Tables live in the private `capyfish` schema with RLS on and no policies: nobody can read or write
-- them directly. Every change goes through the security-definer functions below (public.capyfish_*),
-- which check the caller (auth.uid(), an anonymous Supabase session), roll fish, price sales and
-- update coins, inventory, journal and records atomically. Mutating calls take an op id so a repeated
-- request returns the first answer instead of paying twice.
-- Balance numbers come from capyfish.config (see the generated *_balance.sql migration).

create schema if not exists capyfish;
revoke all on schema capyfish from public, anon, authenticated;

create table if not exists capyfish.config (
  id int primary key default 1 check (id = 1),
  balance jsonb not null
);

create table if not exists capyfish.players (
  id uuid primary key references auth.users (id) on delete cascade,
  name text not null,
  coins int not null default 0 check (coins >= 0),
  rod text not null,
  lure text not null,
  tube text not null,
  shirt text not null,
  hat text not null,
  owned text[] not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table if not exists capyfish.journal (
  player_id uuid not null references capyfish.players (id) on delete cascade,
  species text not null,
  caught int not null default 0,
  best double precision not null default 0,
  first_at timestamptz not null default now(),
  assists int not null default 0,
  primary key (player_id, species)
);

create table if not exists capyfish.rooms (
  id uuid primary key default gen_random_uuid(),
  code text not null unique,
  created_by uuid references capyfish.players (id) on delete set null,
  created_at timestamptz not null default now(),
  last_active timestamptz not null default now(),
  last_pickle_at timestamptz
);

create table if not exists capyfish.room_members (
  room_id uuid not null references capyfish.rooms (id) on delete cascade,
  player_id uuid not null references capyfish.players (id) on delete cascade,
  joined_at timestamptz not null default now(),
  last_seen timestamptz not null default now(),
  primary key (room_id, player_id)
);

create table if not exists capyfish.pickles (
  id uuid primary key default gen_random_uuid(),
  room_id uuid references capyfish.rooms (id) on delete cascade,
  solo_player uuid references capyfish.players (id) on delete cascade,
  state text not null check (state in ('wake', 'hooked', 'landed', 'escaped', 'expired')),
  hooked_by uuid references capyfish.players (id) on delete set null,
  created_at timestamptz not null default now(),
  expires_at timestamptz not null
);
-- One active Big Pickle per pond.
create unique index if not exists capyfish_one_pickle_per_room
  on capyfish.pickles (room_id) where state in ('wake', 'hooked') and room_id is not null;

create table if not exists capyfish.bites (
  id uuid primary key default gen_random_uuid(),
  player_id uuid not null references capyfish.players (id) on delete cascade,
  room_id uuid references capyfish.rooms (id) on delete set null,
  pickle_id uuid references capyfish.pickles (id) on delete set null,
  spot text not null,
  species text not null,
  weight double precision not null,
  lure text not null,
  rod text not null,
  seed int not null,
  status text not null default 'hooked' check (status in ('hooked', 'landed', 'snapped', 'expired')),
  created_at timestamptz not null default now(),
  resolved_at timestamptz
);
create index if not exists capyfish_bites_player on capyfish.bites (player_id, status);

-- One successful net assist per catch: the primary key makes a second claim a no-op.
create table if not exists capyfish.assists (
  bite_id uuid primary key references capyfish.bites (id) on delete cascade,
  helper_id uuid not null references capyfish.players (id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists capyfish.fish (
  id uuid primary key default gen_random_uuid(),
  owner uuid not null references capyfish.players (id) on delete cascade,
  species text not null,
  weight double precision not null,
  caught_at timestamptz not null default now(),
  place text not null default 'livewell' check (place in ('livewell', 'aquarium')),
  trophy boolean not null default false,
  value int not null,
  bite_id uuid unique references capyfish.bites (id) on delete set null,
  snapshot jsonb
);
create index if not exists capyfish_fish_owner on capyfish.fish (owner, place);

-- One record per player per species; a heavier catch replaces it. Selling never touches this table.
create table if not exists capyfish.records (
  species text not null,
  player_id uuid not null references capyfish.players (id) on delete cascade,
  weight double precision not null,
  caught_at timestamptz not null,
  bite_id uuid,
  primary key (species, player_id)
);
create index if not exists capyfish_records_rank on capyfish.records (species, weight desc, caught_at asc, player_id asc);

create table if not exists capyfish.ops (
  op_id uuid primary key,
  player_id uuid not null,
  kind text not null,
  result jsonb not null,
  created_at timestamptz not null default now()
);

alter table capyfish.config enable row level security;
alter table capyfish.players enable row level security;
alter table capyfish.journal enable row level security;
alter table capyfish.rooms enable row level security;
alter table capyfish.room_members enable row level security;
alter table capyfish.pickles enable row level security;
alter table capyfish.bites enable row level security;
alter table capyfish.assists enable row level security;
alter table capyfish.fish enable row level security;
alter table capyfish.records enable row level security;
alter table capyfish.ops enable row level security;

comment on schema capyfish is 'CAPY FISH (tinymana/capyfish). Private: access only through public.capyfish_* functions.';

-- ---------------------------------------------------------------- helpers

create or replace function capyfish._err(code text) returns void language plpgsql as $$
begin raise exception 'capyfish:%', code using errcode = 'P0001'; end $$;

create or replace function capyfish._uid() returns uuid language plpgsql stable as $$
declare u uuid := auth.uid();
begin
  if u is null then perform capyfish._err('not_signed_in'); end if;
  return u;
end $$;

create or replace function capyfish._bal() returns jsonb language sql stable as $$
  select balance from capyfish.config where id = 1
$$;

create or replace function capyfish._species(p text) returns jsonb language sql stable as $$
  select s from jsonb_array_elements(capyfish._bal() -> 'SPECIES') s where s ->> 'id' = p
$$;

create or replace function capyfish._item(p text) returns jsonb language sql stable as $$
  select x || jsonb_build_object('kind', k) from (
    select r as x, 'rod' as k from jsonb_array_elements(capyfish._bal() -> 'RODS') r
    union all select l, 'lure' from jsonb_array_elements(capyfish._bal() -> 'LURES') l
    union all select c, c ->> 'slot' from jsonb_array_elements(capyfish._bal() -> 'COSMETICS') c
  ) t where x ->> 'id' = p
$$;

create or replace function capyfish._price(p_species text, p_weight double precision) returns int language sql stable as $$
  select round((s ->> 'base')::numeric + (s ->> 'perLb')::numeric * p_weight::numeric)::int from capyfish._species(p_species) s
$$;

create or replace function capyfish._min_fight(p_species text, p_weight double precision) returns double precision language sql stable as $$
  select case when s ->> 'id' = 'big_pickle' then 12
    else 1.2 + (s ->> 'strength')::float8 * 0.5 * (0.6 + 0.4 *
      ((p_weight - (s ->> 'min')::float8) / greatest(0.001, (s ->> 'max')::float8 - (s ->> 'min')::float8))) end
  from capyfish._species(p_species) s
$$;

create or replace function capyfish._roll_species(p_spot text, p_lure text) returns text language plpgsql volatile as $$
declare
  lure jsonb := capyfish._item(p_lure);
  total float8 := 0; r float8; rec record; last text;
begin
  for rec in select key, value::text::float8 * coalesce((lure -> 'species' ->> key)::float8, 1)
      * coalesce((lure -> 'spots' ->> p_spot)::float8, 1) as w
      from jsonb_each(capyfish._bal() -> 'SPOTS' -> p_spot -> 'odds') loop
    total := total + rec.w;
  end loop;
  r := random() * total;
  for rec in select key, value::text::float8 * coalesce((lure -> 'species' ->> key)::float8, 1)
      * coalesce((lure -> 'spots' ->> p_spot)::float8, 1) as w
      from jsonb_each(capyfish._bal() -> 'SPOTS' -> p_spot -> 'odds') loop
    r := r - rec.w; last := rec.key;
    if r < 0 then return rec.key; end if;
  end loop;
  return last;
end $$;

create or replace function capyfish._roll_weight(p_species text, p_lure text) returns double precision language sql volatile as $$
  select (s ->> 'min')::float8 + ((s ->> 'max')::float8 - (s ->> 'min')::float8)
    * power(random(), coalesce((capyfish._item(p_lure) ->> 'skew')::float8, (capyfish._bal() -> 'SETTINGS' ->> 'skew')::float8))
  from capyfish._species(p_species) s
$$;

create or replace function capyfish._op_get(p_op uuid, p_uid uuid) returns jsonb language plpgsql as $$
declare r jsonb;
begin
  if p_op is null then perform capyfish._err('missing_op'); end if;
  -- Serialise concurrent requests that reuse the same op id.
  perform pg_advisory_xact_lock(hashtextextended(p_op::text, 0));
  select result into r from capyfish.ops where op_id = p_op and player_id = p_uid;
  return r;
end $$;

create or replace function capyfish._op_put(p_op uuid, p_uid uuid, p_kind text, p_result jsonb) returns jsonb language sql as $$
  insert into capyfish.ops (op_id, player_id, kind, result) values (p_op, p_uid, p_kind, p_result)
  on conflict (op_id) do nothing;
  select p_result;
$$;

create or replace function capyfish._clean_name(p text) returns text language sql immutable as $$
  select case when n ~ '^[A-Za-z0-9 _.''!-]{2,16}$' then n else null end
  from (select regexp_replace(btrim(coalesce(p, '')), '\s+', ' ', 'g') as n) t
$$;

create or replace function capyfish._state(p_uid uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'coins', p.coins, 'rod', p.rod, 'lure', p.lure,
    'tube', p.tube, 'shirt', p.shirt, 'hat', p.hat, 'owned', to_jsonb(p.owned),
    'fish', coalesce((select jsonb_agg(jsonb_build_object(
        'id', f.id, 'species', f.species, 'weight', f.weight,
        'caughtAt', (extract(epoch from f.caught_at) * 1000)::bigint, 'place', f.place,
        'trophy', f.trophy, 'value', f.value, 'snapshot', f.snapshot) order by f.caught_at)
      from capyfish.fish f where f.owner = p.id), '[]'::jsonb),
    'journal', coalesce((select jsonb_object_agg(j.species, jsonb_build_object(
        'caught', j.caught, 'best', j.best, 'firstAt', (extract(epoch from j.first_at) * 1000)::bigint, 'assists', j.assists))
      from capyfish.journal j where j.player_id = p.id), '{}'::jsonb))
  from capyfish.players p where p.id = p_uid
$$;

create or replace function capyfish._player(p_uid uuid) returns capyfish.players language plpgsql as $$
declare p capyfish.players;
begin
  select * into p from capyfish.players where id = p_uid for update;
  if not found then perform capyfish._err('no_profile'); end if;
  return p;
end $$;

create or replace function capyfish._active_member(p_room uuid, p_uid uuid) returns boolean language sql stable as $$
  select exists (select 1 from capyfish.room_members
    where room_id = p_room and player_id = p_uid and last_seen > now() - interval '2 minutes')
$$;

create or replace function capyfish._topic(p_room uuid) returns text language sql stable as $$
  select 'cf-room:' || code from capyfish.rooms where id = p_room
$$;

create or replace function capyfish._send(p_room uuid, p_event text, p_payload jsonb) returns void language plpgsql as $$
begin
  if p_room is null then return; end if;
  perform realtime.send(p_payload, p_event, capyfish._topic(p_room), true);
exception when others then
  -- A failed broadcast must never undo a catch or a sale.
  raise warning 'capyfish broadcast failed: %', sqlerrm;
end $$;

create or replace function capyfish._members(p_room uuid) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'tube', p.tube, 'shirt', p.shirt, 'hat', p.hat)
    order by m.joined_at), '[]'::jsonb)
  from capyfish.room_members m join capyfish.players p on p.id = m.player_id
  where m.room_id = p_room and m.last_seen > now() - interval '2 minutes'
$$;

create or replace function capyfish._tidy_pickles(p_room uuid) returns void language sql as $$
  update capyfish.pickles set state = 'expired' where room_id = p_room and state = 'wake' and expires_at < now();
  update capyfish.pickles set state = 'escaped' where room_id = p_room and state = 'hooked' and expires_at < now();
$$;

create or replace function capyfish._pickle(p_room uuid) returns jsonb language sql stable as $$
  select jsonb_build_object('id', k.id, 'state', k.state, 'hookedBy', k.hooked_by,
    'hookedName', (select name from capyfish.players where id = k.hooked_by),
    'expiresAt', (extract(epoch from k.expires_at) * 1000)::bigint)
  from capyfish.pickles k where k.room_id = p_room and k.state in ('wake', 'hooked')
$$;

-- ---------------------------------------------------------------- profile

create or replace function public.capyfish_start(p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  st jsonb := capyfish._bal() -> 'STARTER';
  n text := capyfish._clean_name(p_name);
begin
  if p_name is not null and n is null then perform capyfish._err('bad_name'); end if;
  insert into capyfish.players (id, name, coins, rod, lure, tube, shirt, hat, owned)
  values (u, coalesce(n, 'Capy ' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0')),
    (capyfish._bal() -> 'SETTINGS' ->> 'startCoins')::int,
    st ->> 'rod', st ->> 'lure', st ->> 'tube', st ->> 'shirt', st ->> 'hat',
    array[st ->> 'rod', st ->> 'lure', st ->> 'tube', st ->> 'shirt', st ->> 'hat'])
  on conflict (id) do update set name = coalesce(n, capyfish.players.name), updated_at = now();
  return capyfish._state(u);
end $$;

create or replace function public.capyfish_state() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare r jsonb := capyfish._state(capyfish._uid());
begin
  if r is null then perform capyfish._err('no_profile'); end if;
  return r;
end $$;

-- ---------------------------------------------------------------- fishing

create or replace function public.capyfish_cast(p_spot text, p_room text default null, p_op uuid default null) returns jsonb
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
  p := capyfish._player(u);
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
    -- Hook the wake if Big Pickle is circling (first caster wins).
    update capyfish.pickles set state = 'hooked', hooked_by = u, expires_at = now() + interval '5 minutes'
      where room_id = room.id and state = 'wake' returning * into pk;
    if found then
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
  elsif random() < (bal -> 'SETTINGS' ->> 'soloPickle')::float8 * lure_mult then
    insert into capyfish.pickles (solo_player, state, hooked_by, expires_at)
      values (u, 'hooked', u, now() + interval '5 minutes') returning * into pk;
    is_pickle := true;
  end if;

  sp := case when is_pickle then 'big_pickle' else capyfish._roll_species(p_spot, p.lure) end;
  w := capyfish._roll_weight(sp, p.lure);
  insert into capyfish.bites (player_id, room_id, pickle_id, spot, species, weight, lure, rod, seed)
    values (u, room.id, case when is_pickle then pk.id end, p_spot, sp, w, p.lure, p.rod, floor(random() * 2147483647)::int)
    returning id into bite_id;
  return capyfish._op_put(p_op, u, 'cast', (
    select jsonb_build_object('biteId', b.id, 'species', b.species, 'weight', b.weight, 'seed', b.seed,
      'rod', b.rod, 'pickle', is_pickle, 'wake', wake)
    from capyfish.bites b where b.id = bite_id));
end $$;

create or replace function public.capyfish_net(p_bite uuid, p_op uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  prev jsonb := capyfish._op_get(p_op, u);
  b capyfish.bites; claimed boolean; helper_name text;
begin
  if prev is not null then return prev; end if;
  select * into b from capyfish.bites where id = p_bite for update;
  if not found or b.status <> 'hooked' then return capyfish._op_put(p_op, u, 'net', '{"ok":false,"reason":"gone"}'); end if;
  if b.room_id is null or b.player_id = u or not capyfish._active_member(b.room_id, u) then
    perform capyfish._err('not_in_room');
  end if;
  if now() - b.created_at < interval '1.5 seconds' then
    return capyfish._op_put(p_op, u, 'net', '{"ok":false,"reason":"too_early"}');
  end if;
  insert into capyfish.assists (bite_id, helper_id) values (b.id, u) on conflict (bite_id) do nothing;
  claimed := found;
  if claimed then
    select name into helper_name from capyfish.players where id = u;
    perform capyfish._send(b.room_id, 'net', jsonb_build_object('bite', b.id, 'helper', u, 'name', helper_name, 'angler', b.player_id));
  end if;
  return capyfish._op_put(p_op, u, 'net', jsonb_build_object('ok', claimed, 'reason', case when claimed then null else 'taken' end));
end $$;

create or replace function public.capyfish_land(p_bite uuid, p_outcome text, p_op uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  prev jsonb := capyfish._op_get(p_op, u);
  p capyfish.players; b capyfish.bites; j capyfish.journal;
  bal jsonb := capyfish._bal();
  helper uuid; helper_name text; fish_id uuid; snap jsonb := null;
  first_catch boolean; pb boolean; prev_best float8 := 0;
  old_rec float8; improved boolean := false; rnk int; legendary boolean;
begin
  if prev is not null then return prev; end if;
  if p_outcome not in ('landed', 'snapped') then perform capyfish._err('bad_outcome'); end if;
  p := capyfish._player(u);
  select * into b from capyfish.bites where id = p_bite for update;
  if not found or b.player_id <> u then perform capyfish._err('not_your_bite'); end if;
  if b.status <> 'hooked' then perform capyfish._err('bite_closed'); end if;
  if b.created_at < now() - make_interval(secs => (bal -> 'SETTINGS' ->> 'biteTtl')::float8) then
    update capyfish.bites set status = 'expired', resolved_at = now() where id = b.id;
    return capyfish._op_put(p_op, u, 'land', jsonb_build_object('outcome', 'expired', 'state', capyfish._state(u)));
  end if;
  if b.room_id is not null and not capyfish._active_member(b.room_id, u) then perform capyfish._err('not_in_room'); end if;

  if p_outcome = 'snapped' then
    update capyfish.bites set status = 'snapped', resolved_at = now() where id = b.id;
    delete from capyfish.assists where bite_id = b.id;
    if b.pickle_id is not null then
      update capyfish.pickles set state = 'escaped' where id = b.pickle_id;
      perform capyfish._send(b.room_id, 'pickle', jsonb_build_object('id', b.pickle_id, 'state', 'escaped', 'by', u, 'name', p.name));
    end if;
    return capyfish._op_put(p_op, u, 'land', jsonb_build_object('outcome', 'snapped', 'state', capyfish._state(u)));
  end if;

  -- A fight can't be won faster than the fish allows.
  if extract(epoch from now() - b.created_at) < capyfish._min_fight(b.species, b.weight) * 0.5 then
    perform capyfish._err('too_fast');
  end if;
  if (select count(*) from capyfish.fish where owner = u and place = 'livewell') >= (bal -> 'SETTINGS' ->> 'livewellSize')::int then
    perform capyfish._err('livewell_full');
  end if;

  update capyfish.bites set status = 'landed', resolved_at = now() where id = b.id;
  select helper_id into helper from capyfish.assists where bite_id = b.id;
  if helper is not null then select name into helper_name from capyfish.players where id = helper; end if;
  legendary := capyfish._species(b.species) ->> 'rarity' = 'legendary';

  if b.pickle_id is not null then
    update capyfish.pickles set state = 'landed' where id = b.pickle_id;
    snap := jsonb_build_object(
      'id', b.pickle_id, 'weight', b.weight, 'at', (extract(epoch from now()) * 1000)::bigint,
      'landedBy', p.name, 'helper', helper_name, 'solo', b.room_id is null,
      'members', case when b.room_id is null
        then jsonb_build_array(jsonb_build_object('name', p.name, 'tube', p.tube, 'shirt', p.shirt, 'hat', p.hat))
        else capyfish._members(b.room_id) end);
  end if;

  insert into capyfish.fish (owner, species, weight, trophy, value, bite_id, snapshot)
    values (u, b.species, b.weight, legendary, capyfish._price(b.species, b.weight), b.id, snap)
    returning id into fish_id;

  select * into j from capyfish.journal where player_id = u and species = b.species for update;
  first_catch := not found or j.caught = 0;
  if found then prev_best := j.best; end if;
  pb := b.weight > prev_best;
  insert into capyfish.journal (player_id, species, caught, best) values (u, b.species, 1, b.weight)
    on conflict (player_id, species) do update
      set caught = capyfish.journal.caught + 1, best = greatest(capyfish.journal.best, excluded.best);

  select weight into old_rec from capyfish.records where species = b.species and player_id = u for update;
  if old_rec is null or b.weight > old_rec then
    insert into capyfish.records (species, player_id, weight, caught_at, bite_id) values (b.species, u, b.weight, now(), b.id)
      on conflict (species, player_id) do update set weight = excluded.weight, caught_at = excluded.caught_at, bite_id = excluded.bite_id;
    improved := true;
  end if;
  select 1 + count(*) into rnk from capyfish.records r, capyfish.records me
    where me.species = b.species and me.player_id = u and r.species = b.species
      and (r.weight > me.weight or (r.weight = me.weight and (r.caught_at < me.caught_at
        or (r.caught_at = me.caught_at and r.player_id < me.player_id))));

  if helper is not null then
    insert into capyfish.journal (player_id, species, assists) values (helper, b.species, 1)
      on conflict (player_id, species) do update set assists = capyfish.journal.assists + 1;
  end if;

  if b.room_id is not null then
    perform capyfish._send(b.room_id, 'catch', jsonb_build_object(
      'by', u, 'name', p.name, 'species', b.species, 'weight', b.weight, 'helper', helper, 'helperName', helper_name,
      'rank', rnk, 'snapshot', snap));
    if b.pickle_id is not null then
      perform capyfish._send(b.room_id, 'pickle', jsonb_build_object('id', b.pickle_id, 'state', 'landed', 'by', u, 'name', p.name));
    end if;
  end if;

  return capyfish._op_put(p_op, u, 'land', jsonb_build_object(
    'outcome', 'landed',
    'fishId', fish_id,
    'personalBest', pb, 'firstCatch', first_catch, 'previousBest', prev_best,
    'recordImproved', improved, 'rank', rnk, 'helperName', helper_name,
    'state', capyfish._state(u)));
end $$;

-- ---------------------------------------------------------------- market, aquarium, shop

create or replace function public.capyfish_sell(p_ids uuid[] default null, p_op uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  prev jsonb := capyfish._op_get(p_op, u);
  p capyfish.players; ids uuid[]; total int; n int;
begin
  if prev is not null then return prev; end if;
  p := capyfish._player(u);
  if p_ids is null then
    select array_agg(id) into ids from capyfish.fish where owner = u and place = 'livewell' and not trophy;
    if ids is null then perform capyfish._err('nothing_to_sell'); end if;
  else
    ids := p_ids;
    if exists (select 1 from unnest(ids) i where not exists (select 1 from capyfish.fish f where f.id = i and f.owner = u)) then
      perform capyfish._err('not_found');
    end if;
    if exists (select 1 from capyfish.fish where id = any (ids) and place = 'aquarium') then
      perform capyfish._err('displayed');
    end if;
  end if;
  with gone as (delete from capyfish.fish where owner = u and id = any (ids) returning value)
    select coalesce(sum(value), 0), count(*) into total, n from gone;
  update capyfish.players set coins = coins + total, updated_at = now() where id = u;
  return capyfish._op_put(p_op, u, 'sell', jsonb_build_object('coins', total, 'count', n, 'state', capyfish._state(u)));
end $$;

create or replace function public.capyfish_display(p_fish uuid, p_on boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := capyfish._uid(); f capyfish.fish;
begin
  perform capyfish._player(u);
  select * into f from capyfish.fish where id = p_fish and owner = u for update;
  if not found then perform capyfish._err('not_found'); end if;
  if p_on and f.place <> 'aquarium' and (select count(*) from capyfish.fish where owner = u and place = 'aquarium')
      >= (capyfish._bal() -> 'SETTINGS' ->> 'aquariumSize')::int then
    perform capyfish._err('aquarium_full');
  end if;
  update capyfish.fish set place = case when p_on then 'aquarium' else 'livewell' end where id = f.id;
  return capyfish._state(u);
end $$;

create or replace function public.capyfish_buy(p_item text, p_op uuid default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  prev jsonb := capyfish._op_get(p_op, u);
  p capyfish.players; it jsonb := capyfish._item(p_item); price int;
begin
  if prev is not null then return prev; end if;
  if it is null then perform capyfish._err('unknown_item'); end if;
  p := capyfish._player(u);
  if p_item = any (p.owned) then perform capyfish._err('already_owned'); end if;
  price := (it ->> 'price')::int;
  if p.coins < price then perform capyfish._err('too_poor'); end if;
  update capyfish.players set coins = coins - price, owned = array_append(owned, p_item),
    rod = case when it ->> 'kind' = 'rod' then p_item else rod end,
    lure = case when it ->> 'kind' = 'lure' then p_item else lure end,
    tube = case when it ->> 'kind' = 'tube' then p_item else tube end,
    shirt = case when it ->> 'kind' = 'shirt' then p_item else shirt end,
    hat = case when it ->> 'kind' = 'hat' then p_item else hat end,
    updated_at = now()
  where id = u;
  return capyfish._op_put(p_op, u, 'buy', jsonb_build_object('item', p_item, 'price', price, 'state', capyfish._state(u)));
end $$;

create or replace function public.capyfish_equip(p_item text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := capyfish._uid(); p capyfish.players; it jsonb := capyfish._item(p_item);
begin
  if it is null then perform capyfish._err('unknown_item'); end if;
  p := capyfish._player(u);
  if not (p_item = any (p.owned)) then perform capyfish._err('not_owned'); end if;
  update capyfish.players set
    rod = case when it ->> 'kind' = 'rod' then p_item else rod end,
    lure = case when it ->> 'kind' = 'lure' then p_item else lure end,
    tube = case when it ->> 'kind' = 'tube' then p_item else tube end,
    shirt = case when it ->> 'kind' = 'shirt' then p_item else shirt end,
    hat = case when it ->> 'kind' = 'hat' then p_item else hat end,
    updated_at = now()
  where id = u;
  return capyfish._state(u);
end $$;

-- ---------------------------------------------------------------- records (public)

create or replace function public.capyfish_records(p_species text) returns jsonb
language plpgsql security definer stable set search_path = '' as $$
declare u uuid := auth.uid(); me jsonb := null;
begin
  if capyfish._species(p_species) is null then perform capyfish._err('bad_species'); end if;
  if u is not null then
    select jsonb_build_object('weight', me_r.weight, 'rank', 1 + (select count(*) from capyfish.records r
        where r.species = p_species and (r.weight > me_r.weight or (r.weight = me_r.weight and (r.caught_at < me_r.caught_at
          or (r.caught_at = me_r.caught_at and r.player_id < me_r.player_id))))))
      into me from capyfish.records me_r where me_r.species = p_species and me_r.player_id = u;
  end if;
  return jsonb_build_object('species', p_species, 'me', me, 'top', coalesce((
    select jsonb_agg(jsonb_build_object('rank', rk, 'name', name, 'weight', weight, 'at', at, 'me', is_me) order by rk)
    from (select row_number() over (order by r.weight desc, r.caught_at asc, r.player_id asc) as rk,
        p.name, r.weight, (extract(epoch from r.caught_at) * 1000)::bigint as at, r.player_id = u as is_me
      from capyfish.records r join capyfish.players p on p.id = r.player_id
      where r.species = p_species order by r.weight desc, r.caught_at asc, r.player_id asc limit 10) t), '[]'::jsonb));
end $$;

-- ---------------------------------------------------------------- rooms

create or replace function public.capyfish_room_create() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid(); c text; rid uuid; tries int := 0;
  alphabet text := 'ABCDEFGHJKMNPQRSTUVWXYZ23456789';
begin
  perform capyfish._player(u);
  -- Leave any other pond first.
  delete from capyfish.room_members where player_id = u;
  loop
    c := (select string_agg(substr(alphabet, 1 + floor(random() * length(alphabet))::int, 1), '') from generate_series(1, 5));
    begin
      insert into capyfish.rooms (code, created_by) values (c, u) returning id into rid;
      exit;
    exception when unique_violation then
      tries := tries + 1;
      if tries > 8 then perform capyfish._err('try_again'); end if;
    end;
  end loop;
  insert into capyfish.room_members (room_id, player_id) values (rid, u);
  return jsonb_build_object('code', c, 'members', capyfish._members(rid), 'pickle', null);
end $$;

create or replace function public.capyfish_room_join(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := capyfish._uid(); r capyfish.rooms;
begin
  perform capyfish._player(u);
  select * into r from capyfish.rooms where code = upper(btrim(p_code)) for update;
  if not found then perform capyfish._err('room_not_found'); end if;
  if r.last_active < now() - interval '6 hours' then perform capyfish._err('room_expired'); end if;
  if not capyfish._active_member(r.id, u) and (select count(*) from capyfish.room_members
      where room_id = r.id and player_id <> u and last_seen > now() - interval '2 minutes')
      >= (capyfish._bal() -> 'SETTINGS' ->> 'roomSize')::int then
    perform capyfish._err('room_full');
  end if;
  delete from capyfish.room_members where player_id = u and room_id <> r.id;
  insert into capyfish.room_members (room_id, player_id) values (r.id, u)
    on conflict (room_id, player_id) do update set last_seen = now();
  update capyfish.rooms set last_active = now() where id = r.id;
  perform capyfish._tidy_pickles(r.id);
  return jsonb_build_object('code', r.code, 'members', capyfish._members(r.id), 'pickle', capyfish._pickle(r.id));
end $$;

create or replace function public.capyfish_room_ping(p_code text) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare u uuid := capyfish._uid(); r capyfish.rooms;
begin
  select * into r from capyfish.rooms where code = upper(btrim(p_code));
  if not found then perform capyfish._err('room_not_found'); end if;
  -- A brief drop is fine: rejoining within a few minutes keeps your seat.
  update capyfish.room_members set last_seen = now() where room_id = r.id and player_id = u
    and last_seen > now() - interval '5 minutes';
  if not found then perform capyfish._err('not_in_room'); end if;
  update capyfish.rooms set last_active = now() where id = r.id;
  perform capyfish._tidy_pickles(r.id);
  return jsonb_build_object('code', r.code, 'members', capyfish._members(r.id), 'pickle', capyfish._pickle(r.id));
end $$;

create or replace function public.capyfish_room_leave(p_code text) returns void
language plpgsql security definer set search_path = '' as $$
begin
  delete from capyfish.room_members m using capyfish.rooms r
    where r.id = m.room_id and r.code = upper(btrim(p_code)) and m.player_id = auth.uid();
end $$;

-- Realtime: only active members may listen or send on a pond's private channel.
create or replace function public.capyfish_topic_member(p_topic text) returns boolean
language sql security definer stable set search_path = '' as $$
  select exists (select 1 from capyfish.rooms r join capyfish.room_members m on m.room_id = r.id
    where p_topic = 'cf-room:' || r.code and m.player_id = auth.uid() and m.last_seen > now() - interval '5 minutes')
$$;

drop policy if exists capyfish_room_listen on realtime.messages;
create policy capyfish_room_listen on realtime.messages for select to authenticated
  using (realtime.topic() like 'cf-room:%' and public.capyfish_topic_member(realtime.topic()));
drop policy if exists capyfish_room_send on realtime.messages;
create policy capyfish_room_send on realtime.messages for insert to authenticated
  with check (realtime.topic() like 'cf-room:%' and public.capyfish_topic_member(realtime.topic()));

-- ---------------------------------------------------------------- grants

do $$
declare f text;
begin
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname like 'capyfish\_%' loop
    execute format('revoke all on function %s from public, anon', f);
    execute format('grant execute on function %s to authenticated', f);
  end loop;
  for f in select p.oid::regprocedure::text from pg_proc p join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'capyfish' loop
    execute format('revoke all on function %s from public, anon, authenticated', f);
  end loop;
end $$;
grant execute on function public.capyfish_records(text) to anon;
