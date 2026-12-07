# Online pond

Capy Fish uses Supabase (project **tiny-mana-jams**, schema `capyfish`) for guest profiles, the economy, records and friends' ponds.

## Trust boundaries

- **Guests** sign in with Supabase **anonymous auth**: no email. A display name is all that's shown publicly.
- **Tables are private.** Every `capyfish.*` table has row-level security on and no policies, and the schema isn't granted to API roles. The browser can't read or write them directly.
- **The server decides everything.** The browser calls `public.capyfish_*` functions (security definer). They:
  - roll the species and weight at cast time from the shared balance data (`capyfish.config`), using the equipped lure;
  - confirm the catch id, the owner, that the fight is still open, that it lasted a plausible minimum time for that fish, and (in a pond) that the player is still a member;
  - write the fish, journal, personal best, record and helper's assist in one transaction;
  - price sales, pay coins and check purchases (price, already owned, enough coins) under a row lock.
- **Replay-safe.** Cast, land, net, sell and buy each take an operation id (`p_op`). The client keeps the same id when it retries after a network error, and the server returns the stored result for a repeated id. A lost reply can never pay twice.
- **One net assist per catch.** `capyfish.assists` uses the catch id as its primary key, so a second friend's claim is a no-op ("someone else got the net first"). The assist only counts if the fish is landed.
- **One Big Pickle per pond.** A partial unique index allows only one active (`wake` or `hooked`) Big Pickle per room. Hooking it is a conditional update, so only the first caster gets it.
- **Records** keep one row per player per species, with full-precision weights. A heavier catch replaces the row. Ranking: weight descending, then earliest catch, then player id. Selling or displaying a fish never touches this table. `capyfish_records` returns only name, weight, rank and time; it's callable by anyone, including the website.
- **Realtime.** Each pond uses a *private* channel `cf-room:<CODE>`. RLS policies on `realtime.messages` only let active members of that pond listen or send. Players send their own position, line state and cheers. The server itself broadcasts catches, net assists and Big Pickle news with `realtime.send`.

## Rooms

- Codes are 5 characters, without easily confused letters (no I, L, O, 0 or 1). Invite links look like `…/play/?pond=CODE`.
- Up to 8 active members. There's no host: the pond stays open while anyone is in it, and it closes after 6 hours with no activity.
- Clients ping every 12 seconds. After a brief drop, the game reconnects with back-off and keeps your seat for a few minutes.
- Errors are shown in plain words: no pond with that code, pond closed, pond full.

## Functions

| Function | What it does |
|---|---|
| `capyfish_start(p_name)` | Creates the guest profile (starter rod, lure and look), or renames it |
| `capyfish_state()` | Profile, coins, gear, livewell, aquarium, journal |
| `capyfish_cast(p_spot, p_room, p_op)` | Rolls the bite; may start or hook Big Pickle |
| `capyfish_land(p_bite, p_outcome, p_op)` | Lands or snaps; awards the fish, journal, record and assist |
| `capyfish_net(p_bite, p_op)` | Claims the single net assist on a friend's catch |
| `capyfish_sell(p_ids, p_op)` | Sells those fish, or every ordinary livewell fish if `p_ids` is null |
| `capyfish_display(p_fish, p_on)` | Moves a fish between the livewell and the aquarium |
| `capyfish_buy(p_item, p_op)` / `capyfish_equip(p_item)` | Tackle and cosmetics |
| `capyfish_records(p_species)` | Top 10 plus your own best and rank |
| `capyfish_room_create()` / `_join(code)` / `_ping(code)` / `_leave(code)` | Friends' ponds |
