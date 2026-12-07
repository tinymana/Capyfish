# CAPY FISH

*A tropical pond adventure.* Tiny Mana Studios' free browser fishing game in the Capy Kart universe: catch fish → sell them for coins → buy better rods and lures → land bigger fish and climb the species boards. Up to eight friends can share an online pond.

The original brief is in [`BRIEF.md`](BRIEF.md). Player-facing dev notes live in `site/devnotes.json` (add an entry at the top for every update; the website reads it).

## What's in it

- **Capy Kart art style.** The pond is 3D (three.js) in Capy Kart's low-poly look, with the same capybara model and friends (`src/capy3d/`, copied from tinymana/capykart). It falls back to a 2D drawing if WebGL isn't available.
- **Two ponds.** The Tropical Pond and the Moonlight Lagoon (opens after catching 5 different species; night scene, 5 glowing species). Each has three spots.
- **Events.** Daily challenges (3 a day, same for everyone, picked by UTC date from `DAILY` in balance.ts) and a weekly tournament (Monday–Sunday UTC, one featured species, top 10 win coins; prizes are collected the following week). Progress is worked out from landed catches, so the server needs no extra bookkeeping in the catch code.
- **One pond, three spots.** Dock (Sunfish, Pebble Perch), Lily Pads (Lily Carp, Mud Catfish, rare Golden Koi), Waterfall (Rainbow Darter, Splash Bass). Big Pickle is a pond-wide event.
- **Fishing.** Tap a glowing ripple to cast, wait for the bobber to dip, then press and hold to reel. The line meter (colour, a red striped danger zone and an OK / CAREFUL / LET GO! label) and the capy's puffed cheeks warn you before the line snaps. Heavy fish make runs and tow your tube. A snap gives you a big splash, and you can cast again straight away.
- **Fish Market.** Sell one fish or every ordinary livewell fish at once. "Sell all" never sells aquarium fish or trophies. Selling never touches the journal or the records.
- **Tackle Shop.** Three rods (Bamboo Pro, Fiberglass Flex, Golden Reel Rod) with visible control, reel power and weight capacity; three lures (Lily Spinner, Splash Popper, Trophy Jig) with their effects listed; inner tubes, shirts and hats. The first useful purchase costs about five starter catches. Everything is earned with game coins.
- **Aquarium.** Up to 12 fish swimming in a tank, with a trophy wall of Big Pickle snapshots above it.
- **Journal.** Every species you've found, personal bests and net assists.
- **Records.** A public all-time Top 10 for each of the eight species, plus your own best and rank.
- **Fish with Friends.** Create Pond / Join by Code (5 letters) or an invite link, guest names, up to 8 players, drop in and out, six preset cheers. **Grab Net** paddles you over to help a friend in the last stretch of a fight. **Big Pickle**: a big wake appears, the first caster hooks him and gets towed a lap of the pond, friends can net, and everyone gets a group snapshot.
- **Offline Practice.** If the online pond is unreachable (or you choose it), the game runs fully on the device with a separate local save. It's clearly labelled, and public records are only shown online.

Balance numbers (species, spot odds, sizes, prices, fight patterns, rods, lures, cosmetics) all live in [`src/game/balance.ts`](src/game/balance.ts).

## Controls

| | Touch / mouse | Keyboard |
|---|---|---|
| Cast | Tap a glowing ripple | Space or Enter (← → picks the ripple) |
| Reel | Press and hold anywhere, or the big HOLD TO REEL button | Hold Space or Enter |
| Change spot | Spot buttons at the top, or tap the spot | 1 Dock · 2 Lily Pads · 3 Waterfall |
| Menus | Bottom bar | M market · T tackle · A aquarium · R records · J journal · Esc back |
| Grab Net | Grab Net button | N |

Held input is cleared when the pointer is cancelled, the window loses focus, the page is hidden or a menu opens.

## Sound

- Theme song: `public/audio/capy-fish.mp3`.
- Sound effects: ElevenLabs takes in `public/audio/sfx/`, listed in `manifest.json`. To add or replace sounds, run `python3 scripts/import_sfx.py <folder or files>`: it matches each file to a game sound by its ElevenLabs name, trims silence, evens out the volume and adds it as another take. Volumes per sound are in `src/audio.ts` (`VOLUME`).

## Run it locally

Node.js 20 or newer.

```bash
npm install
npm run dev          # open the URL it prints (listens on your network, so phones on the same Wi-Fi work too)
npm test             # economy, records, fight tuning and balance-sync tests
npm run build        # type-check, build the game into dist/play/ and the website into dist/
```

- **Offline Practice only:** open the game with `?offline=1`, or leave the Supabase values out of `.env.local`.
- **Online pond locally:** `.env.development` already points at the live Supabase project. To use a different project, copy `.env.example` to `.env.local` and fill in its URL and publishable key.

## Online pond (Supabase)

The backend lives in the studio's **tiny-mana-jams** Supabase project, in its own private `capyfish` schema. Details and the trust model are in [`ONLINE.md`](ONLINE.md).

To set up a fresh project:

1. In Supabase → Authentication → Sign In / Providers, turn on **Anonymous sign-ins**.
2. Run the migrations in `supabase/migrations/` in order (SQL editor, `supabase db push`, or the Supabase MCP).
3. Put the project URL and **publishable** key in `.env.production` (both are public by design; no secret key is ever used by the game).

When balance changes, run `npm run balance:sql` and run the regenerated `supabase/balance.sql` in Supabase so the server rolls and prices fish the same way. A test fails if you forget.

## Website and GitHub Pages

`site/` is the public website (plain HTML/CSS/JS, no build). `npm run build` puts it at `dist/` with the game at `dist/play/`. All paths are relative, so it works at any Pages URL or custom domain.

Pushing to `main` runs `.github/workflows/pages.yml` (tests, build, deploy). One-time setting: repo **Settings → Pages → Source: GitHub Actions**. For a custom domain, add a `site/CNAME` file.

## Project layout

```
src/game/balance.ts    shared balance data (single source of truth)
src/game/economy.ts    pure rules: rolls, prices, selling, display, buying, records ordering
src/game/fight.ts      the reel-in fight simulation (seeded, tested)
src/game/session.ts    the pond: casting, bites, fights, towing, net assists, Big Pickle, friends
src/render/pond3d.ts   the 3D pond (Capy Kart style)
src/capy3d/            Capy Kart's capybara + friends model, palms, low-poly fish, menu pictures
src/render/            2D fallback pond, overlays
src/net/backend.ts     Offline Practice + Online backends behind one interface
src/net/room.ts        online ponds: membership RPCs + private Realtime channel
src/ui/panels.ts       market, tackle shop, aquarium, journal, records
supabase/migrations/   schema, server functions, Realtime policies, balance
site/                  the website
art-src/               the supplied title reference and logo at full size
```
