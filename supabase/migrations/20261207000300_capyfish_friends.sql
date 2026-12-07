-- CAPY FISH 0.2: play as CAPY KART's friends (otter, red panda, axolotl, koala, frog, penguin, duck).
-- Adds the friend slot to profiles, room members and Big Pickle snapshots, renames Pickle Shades to
-- Pixel Shades, and loads the new balance (friends, more hats).

alter table capyfish.players add column if not exists friend text not null default 'friend_capybara';
update capyfish.players set owned = array_append(owned, 'friend_capybara') where not ('friend_capybara' = any (owned));
update capyfish.players set hat = 'hat_pixel' where hat = 'hat_pickle';
update capyfish.players set owned = array_replace(owned, 'hat_pickle', 'hat_pixel');

create or replace function capyfish._state(p_uid uuid) returns jsonb language sql stable as $$
  select jsonb_build_object(
    'id', p.id, 'name', p.name, 'coins', p.coins, 'rod', p.rod, 'lure', p.lure,
    'tube', p.tube, 'shirt', p.shirt, 'hat', p.hat, 'friend', p.friend, 'owned', to_jsonb(p.owned),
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

create or replace function capyfish._members(p_room uuid) returns jsonb language sql stable as $$
  select coalesce(jsonb_agg(jsonb_build_object('id', p.id, 'name', p.name, 'tube', p.tube, 'shirt', p.shirt, 'hat', p.hat, 'friend', p.friend)
    order by m.joined_at), '[]'::jsonb)
  from capyfish.room_members m join capyfish.players p on p.id = m.player_id
  where m.room_id = p_room and m.last_seen > now() - interval '2 minutes'
$$;

create or replace function public.capyfish_start(p_name text default null) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare
  u uuid := capyfish._uid();
  st jsonb := capyfish._bal() -> 'STARTER';
  n text := capyfish._clean_name(p_name);
begin
  if p_name is not null and n is null then perform capyfish._err('bad_name'); end if;
  insert into capyfish.players (id, name, coins, rod, lure, tube, shirt, hat, friend, owned)
  values (u, coalesce(n, 'Capy ' || lpad((floor(random() * 9000) + 1000)::int::text, 4, '0')),
    (capyfish._bal() -> 'SETTINGS' ->> 'startCoins')::int,
    st ->> 'rod', st ->> 'lure', st ->> 'tube', st ->> 'shirt', st ->> 'hat', st ->> 'friend',
    array[st ->> 'rod', st ->> 'lure', st ->> 'tube', st ->> 'shirt', st ->> 'hat', st ->> 'friend'])
  on conflict (id) do update set name = coalesce(n, capyfish.players.name), updated_at = now();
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
    friend = case when it ->> 'kind' = 'friend' then p_item else friend end,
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
    friend = case when it ->> 'kind' = 'friend' then p_item else friend end,
    updated_at = now()
  where id = u;
  return capyfish._state(u);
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
        then jsonb_build_array(jsonb_build_object('name', p.name, 'tube', p.tube, 'shirt', p.shirt, 'hat', p.hat, 'friend', p.friend))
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

-- balance (same as supabase/balance.sql)
insert into capyfish.config (id, balance) values (1, '{"SPECIES":[{"id":"sunfish","name":"Sunfish","home":"dock","fight":"steady","fightText":"Light, steady pulls","min":0.3,"max":1.6,"base":6,"perLb":6,"strength":1,"rarity":"common","colors":["#f5a623","#e8742b","#ffe08a"]},{"id":"pebble_perch","name":"Pebble Perch","home":"dock","fight":"dart","fightText":"Quick, short darts","min":0.4,"max":2.2,"base":7,"perLb":6,"strength":1.3,"rarity":"common","colors":["#9fb86a","#4f6b3a","#e9f0c8"]},{"id":"lily_carp","name":"Lily Carp","home":"lily","fight":"sustained","fightText":"Slow sustained pulls","min":2,"max":14,"base":12,"perLb":2.5,"strength":2,"rarity":"common","colors":["#d9a35b","#a8682e","#f6e1b5"]},{"id":"mud_catfish","name":"Mud Catfish","home":"lily","fight":"dive","fightText":"Heavy dives","min":3,"max":28,"base":16,"perLb":2.2,"strength":2.8,"rarity":"uncommon","colors":["#7d7fa8","#4c4d73","#d8d6ee"]},{"id":"rainbow_darter","name":"Rainbow Darter","home":"waterfall","fight":"zigzag","fightText":"Sudden direction changes","min":0.5,"max":3,"base":12,"perLb":7,"strength":1.8,"rarity":"uncommon","colors":["#42b4ff","#ff5fa8","#ffe45c"]},{"id":"splash_bass","name":"Splash Bass","home":"waterfall","fight":"jump","fightText":"Jumps and sharp runs","min":1.5,"max":12,"base":15,"perLb":3.5,"strength":2.5,"rarity":"uncommon","colors":["#8dbb5a","#3f6b2c","#eef3c9"]},{"id":"golden_koi","name":"Golden Koi","home":"lily","fight":"surge","fightText":"Rare, long surges","min":4,"max":30,"base":80,"perLb":6,"strength":3.2,"rarity":"rare","colors":["#ffc21a","#ff7a1a","#fff4d6"]},{"id":"big_pickle","name":"Big Pickle","home":"event","fight":"lap","fightText":"A full lap around the pond","min":60,"max":180,"base":400,"perLb":4,"strength":3.6,"rarity":"legendary","colors":["#8fae2a","#56701a","#f1f0c0"]}],"SPOTS":{"dock":{"name":"The Dock","blurb":"Easy bites by the boards","odds":{"sunfish":52,"pebble_perch":40,"lily_carp":5,"splash_bass":3}},"lily":{"name":"Lily Pads","blurb":"Carp, catfish and a golden glimmer","odds":{"lily_carp":46,"mud_catfish":30,"sunfish":12,"pebble_perch":9,"golden_koi":3}},"waterfall":{"name":"Waterfall","blurb":"Fast water, flashy fish","odds":{"rainbow_darter":44,"splash_bass":38,"pebble_perch":12,"mud_catfish":6}}},"RODS":[{"id":"twig","name":"Twig Rod","price":0,"control":1,"power":1,"capacity":8,"blurb":"A trusty starter. Great for dock fish.","color":"#c98a4b"},{"id":"bamboo","name":"Bamboo Pro","price":65,"control":1.25,"power":1.25,"capacity":18,"blurb":"Bendy and calm. Carp and bass feel friendlier.","color":"#9cc65a"},{"id":"fiberglass","name":"Fiberglass Flex","price":240,"control":1.55,"power":1.55,"capacity":40,"blurb":"Holds steady through catfish dives.","color":"#3fa9f5"},{"id":"golden","name":"Golden Reel Rod","price":750,"control":1.9,"power":1.95,"capacity":150,"blurb":"Built for trophies. Big Pickle respects it.","color":"#ffc21a"}],"LURES":[{"id":"worm","name":"Bobber Worm","price":0,"blurb":"Everything nibbles it.","species":{},"spots":{},"color":"#ff8fa3"},{"id":"spinner","name":"Lily Spinner","price":60,"blurb":"Lily Pad fish bite more often, and Golden Koi love it.","species":{"lily_carp":1.6,"mud_catfish":1.6,"golden_koi":4},"spots":{},"color":"#7ed06a"},{"id":"popper","name":"Splash Popper","price":110,"blurb":"Waterfall fish go wild for it, bass most of all.","species":{"rainbow_darter":1.8,"splash_bass":2.4},"spots":{},"color":"#42b4ff"},{"id":"jig","name":"Trophy Jig","price":320,"blurb":"Bigger fish everywhere, and Big Pickle notices.","species":{"golden_koi":1.5},"spots":{},"skew":1.25,"pickle":1.6,"color":"#b26bff"}],"COSMETICS":[{"id":"tube_hibiscus","slot":"tube","name":"Hibiscus Red","price":0,"colors":["#e8343f","#ffd23f","#ffffff"],"pattern":"hibiscus"},{"id":"tube_lagoon","slot":"tube","name":"Lagoon Blue","price":40,"colors":["#3b5bdb","#9fd8ff","#ffffff"],"pattern":"dots"},{"id":"tube_lime","slot":"tube","name":"Lime Lily","price":40,"colors":["#8ed14b","#e7ffb0","#ffffff"],"pattern":"hibiscus"},{"id":"tube_flamingo","slot":"tube","name":"Flamingo Pink","price":90,"colors":["#ff6fb5","#ffd1e8","#ffffff"],"pattern":"stripes"},{"id":"tube_pickle","slot":"tube","name":"Pickle Stripe","price":160,"colors":["#6f9a1e","#d6ea6b","#2f4a0c"],"pattern":"stripes"},{"id":"tube_gold","slot":"tube","name":"Golden Glam","price":400,"colors":["#ffc21a","#fff1a8","#c47d00"],"pattern":"gold"},{"id":"shirt_red","slot":"shirt","name":"Red Hibiscus Shirt","price":0,"colors":["#e8473c","#ffffff","#ffd6d6"],"pattern":"hibiscus","capy":{"outfit":"hawaiian","outfitColor":"#e8473c"}},{"id":"shirt_pink","slot":"shirt","name":"Pink Hibiscus Shirt","price":40,"colors":["#ff7eb6","#ffffff","#ffd1e8"],"pattern":"hibiscus","capy":{"outfit":"hawaiian","outfitColor":"#ff7eb6"}},{"id":"shirt_pineapple","slot":"shirt","name":"Pineapple Shirt","price":70,"colors":["#ffd23f","#3f8f3a","#fff3b0"],"pattern":"pineapple","capy":{"outfit":"hawaiian","outfitColor":"#ffd23f"}},{"id":"shirt_wave","slot":"shirt","name":"Big Wave Shirt","price":70,"colors":["#2a8ff0","#ffffff","#9fd8ff"],"pattern":"waves","capy":{"outfit":"hawaiian","outfitColor":"#2a8ff0"}},{"id":"shirt_lime","slot":"shirt","name":"Palm Leaf Shirt","price":90,"colors":["#4cbf4a","#ffffff","#c8f0a8"],"pattern":"hibiscus","capy":{"outfit":"hawaiian","outfitColor":"#4cbf4a"}},{"id":"hat_cap","slot":"hat","name":"Red Capy Cap","price":0,"colors":["#e23b3b","#ffffff","#f5b25a"],"pattern":"plain","capy":{"hat":"cap","hatColor":"#e8473c"}},{"id":"hat_straw","slot":"hat","name":"Straw Sun Hat","price":50,"colors":["#e9c46a","#b8862f","#ff6fb5"],"pattern":"plain","capy":{"hat":"straw"}},{"id":"hat_flowers","slot":"hat","name":"Flower Crown","price":50,"colors":["#ff6fb5","#ffd23f","#7ed06a"],"pattern":"plain","capy":{"hat":"flowers"}},{"id":"hat_bucket","slot":"hat","name":"Bucket Hat","price":60,"colors":["#2fc4b2","#ffffff","#2fc4b2"],"pattern":"plain","capy":{"hat":"bucket","hatColor":"#2fc4b2"}},{"id":"hat_goggles","slot":"hat","name":"Swim Goggles","price":60,"colors":["#2a5bd7","#9fd8ff","#ffffff"],"pattern":"plain","capy":{"hat":"none","glasses":"goggles"}},{"id":"hat_fish","slot":"hat","name":"Fish Hat","price":150,"colors":["#ff9a1f","#ffffff","#2a1640"],"pattern":"plain","capy":{"hat":"fish"}},{"id":"hat_pixel","slot":"hat","name":"Pixel Shades","price":220,"colors":["#111111","#6f9a1e","#ffffff"],"pattern":"plain","capy":{"hat":"none","glasses":"pixel"}},{"id":"hat_crown","slot":"hat","name":"Crown","price":500,"colors":["#ffd23f","#e8473c","#ffffff"],"pattern":"plain","capy":{"hat":"crown"}},{"id":"friend_capybara","slot":"friend","name":"Capybara","price":0,"colors":["#a8693d","#f3dcc0","#3a2418"],"capy":{"species":"capybara","fur":"#a8693d"}},{"id":"friend_otter","slot":"friend","name":"Ollie the Otter","price":400,"colors":["#7a5236","#f6f0e4","#2a1a12"],"capy":{"species":"otter","fur":"#7a5236"}},{"id":"friend_redpanda","slot":"friend","name":"Maple the Red Panda","price":400,"colors":["#c8552a","#f6f0e4","#3a2018"],"capy":{"species":"redpanda","fur":"#c8552a"}},{"id":"friend_axolotl","slot":"friend","name":"Lottie the Axolotl","price":400,"colors":["#ffb3c9","#ff8fb0","#7a4be0"],"capy":{"species":"axolotl","fur":"#ffb3c9"}},{"id":"friend_koala","slot":"friend","name":"Kobi the Koala","price":400,"colors":["#9aa0a8","#f6f0e4","#2a1a12"],"capy":{"species":"koala","fur":"#9aa0a8"}},{"id":"friend_frog","slot":"friend","name":"Ribbit the Frog","price":400,"colors":["#5fbf4a","#d8f0a0","#2a1a12"],"capy":{"species":"frog","fur":"#5fbf4a"}},{"id":"friend_penguin","slot":"friend","name":"Pip the Penguin","price":400,"colors":["#2b2d42","#f6f0e4","#ff9a1f"],"capy":{"species":"penguin","fur":"#2b2d42"}},{"id":"friend_duck","slot":"friend","name":"Puddles the Duck","price":400,"colors":["#ffd23f","#ffffff","#ff9a1f"],"capy":{"species":"duck","fur":"#ffd23f"}}],"SETTINGS":{"skew":2.2,"soloPickle":0.012,"roomPickle":0.05,"pickleCooldown":180,"wakeSeconds":45,"aquariumSize":12,"livewellSize":30,"startCoins":0,"biteTtl":600,"roomSize":8},"STARTER":{"rod":"twig","lure":"worm","tube":"tube_hibiscus","shirt":"shirt_red","hat":"hat_cap","friend":"friend_capybara"}}'::jsonb)
on conflict (id) do update set balance = excluded.balance;
