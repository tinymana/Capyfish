Capy Fish · Claude Code build prompt

Build Capy Fish, a free, family-friendly browser fishing game in the Capy Kart universe. Ship a playable game with real online rooms for up to eight friends, an aquarium, a fish market, a tackle shop, and leaderboards for the biggest fish of each species. The loop is catch fish → sell fish for coins → buy better rods and lures → land bigger fish and climb the species boards. A young player should be able to land their first fish in under a minute. Experienced players should have a reason to revisit the same pond.

Start with the project and art

Inspect the repo, project instructions, and available assets before editing. Reuse the project’s existing stack and conventions where practical. If the repo is empty, use Vite and TypeScript, a lightweight Canvas pond, and responsive HTML menus. Use a persistent backend for online play and rankings. Supabase is the default for a new project, with anonymous auth, Realtime, and transactional database operations or server functions. Keep the frontend deployable on GitHub Pages with correct base paths. For another existing backend, preserve the same product behavior and trust boundaries.

Use the provided Capy Fish: Tropical Pond Adventure.png as the visual reference and title art. Look for the attached image or its copy in the repo. Match its chunky faceted capybaras, vivid turquoise water, tropical foliage, hibiscus shirts, tube colors, and glossy gold, purple, and blue arcade controls. The main capy wears the red Hawaiian shirt, red-and-white cap, and angular sunglasses. Big Pickle is the giant olive-green fish with sunglasses. Make Go Fishing, Fish with Friends, and Aquarium the three primary title actions. Put Records in the title screen’s secondary navigation, and make Fish Market, Tackle Shop, and Records easy to reach from the pond. If the title image includes baked-in labels, either align accessible live buttons to the artwork at the original aspect ratio or use a separate live menu on narrow layouts. Avoid duplicate visible labels. Keep the game playable with temporary art if the image is unavailable.

Fishing

• Start with one tropical pond, a dock, three distinct fishing spots, and one capybara in an inner tube. Use readable ripples and a bright bobber to teach the first cast.
• Tap or click a ripple to cast. Give the bite a clear visual and optional audio cue. Hold to reel and release to let tension fall. Show line tension clearly and use puffed cheeks as a second cue. Provide keyboard controls and a large mobile reel control.
• Common fish are forgiving. Heavier fish have stronger runs, can tow the tube, and require timing. When the line snaps, show a funny capy splash and let the player cast again immediately. Clear held input on pointer cancellation, browser blur, or menu open.
• Roll species and weight when a bite is generated, using spot, lure, and the species’ weight range. Rods affect control and the maximum weight the setup can reliably handle. Award the weight only after landing the fish. Display weights consistently and keep full precision server-side for rankings.

Use these eight species as the initial roster. Store spot affinities, lure weights, size bounds, fight patterns, and prices in shared balance data.

|Species       |Spot           |Fight                     |
|--------------|---------------|--------------------------|
|Sunfish       |Dock           |Light, steady pulls       |
|Pebble Perch  |Dock           |Quick, short darts        |
|Lily Carp     |Lily Pads      |Slow sustained pulls      |
|Mud Catfish   |Lily Pads      |Heavy dives               |
|Rainbow Darter|Waterfall      |Sudden direction changes  |
|Splash Bass   |Waterfall      |Jumps and sharp runs      |
|Golden Koi    |Lily Pads      |Rare, long surges         |
|Big Pickle    |Pond-wide event|A full lap around the pond|

Fish market, tackle shop, and aquarium

• A landed regular fish enters the owner’s livewell and permanently registers in their journal. Show species, weight, personal-best status, and coin value on the catch result.
• At the fish market, sell one fish at a time or sell the ordinary fish currently in the livewell in one transaction. Price fish by species and weight. Allow the player to display fish in their aquarium and to remove them back to the livewell. Bulk selling excludes displayed fish and legendary trophies. Selling keeps the journal entry and leaderboard record.
• Give each new player a free starter rod and lure. Add three purchasable rod tiers with visibly improved control and weight capacity, plus four reusable lure types including the starter lure. Lures favor particular species, spots, or trophy-size rolls. Rod stats and lure effects should be visible before purchase.
• Tune the first useful purchase to about five ordinary starter catches. Stronger gear should make bigger fish attainable while preserving player timing. Keep all progression in earned game coins.
• Store coin balances, owned and equipped tackle, journal, and livewell together with the player profile. Display available coins, equipped gear, and why a purchase is unavailable.
• also can get skins for your inner tube and fishing appeared

Fish with friends

• Support Create Pond and Join by Code, with up to eight players. Use a short room code, a copyable invite link, and guest display names. Players can fish independently in the same pond, see each other’s capybaras and fishing states, and drop in or out mid-session. The pond stays open while another member is connected if the host leaves.
• A friend can tap Grab Net and paddle close enough to help during the final part of a fight. Credit the landing player with the fish, sale value, and leaderboard result. Award each qualifying helper a separate assist discovery in the journal. Permit one successful net assist per catch. Two friends reaching the fish at the same time should never duplicate any reward.
• Big Pickle is a rare shared encounter, announced by a big wake. Allow one active Big Pickle encounter and one hooked player per pond. Tow that player in a visible lap, let a nearby friend help with the net, and provide a solo landing path. Award one personal trophy to the landing player and an assist discovery to the helper. Show a group snapshot after an online landing and make it displayable above the aquarium. A solo encounter can show a solo trophy snapshot.
• Use preset emotes for cheers. Guest profiles use a display name and require no email. Provide readable feedback for invalid, expired, or full rooms and a reconnect path for brief network drops.

Biggest-fish leaderboards

• Add a public Records screen with a species picker and an all-time board for each of the eight species, including Big Pickle. Show the top 10 with rank, display name, and landed weight. Show the current player’s personal best and rank below the list when appropriate.
• Keep one qualifying record per player per species. A larger catch replaces the old record. Sort by authoritative weight descending and use earliest qualifying catch time, followed by a stable player ID, to break ties. Show an empty state for species without records.
• Credit the person who landed the fish. A helper earns the journal assist. Both online solo and room catches can qualify when processed by the backend. Selling or displaying a fish never changes the recorded weight. Surface a small personal-best or leaderboard notification in the catch result.
• Derive outcomes, sale values, coins, purchases, inventory mutations, and leaderboard writes on the server. Confirm the catch ID, owner, fight state, and room membership before resolving it. Apply catch completion, rewards, best-weight updates, sales, and purchases atomically with replay-safe operation IDs. Scope realtime room events to room members and protect profile and inventory writes. Public ranking data needs only display name, species, weight, and placement.

Finish and verify

• Make the core flows work on desktop, iPhone, and iPad mini. Support touch, mouse, and keyboard. Keep UI controls generous, use color plus shape or text for cues, and allow audio mute. Support portrait menus and landscape play with a usable portrait pond layout.
• Implement local practice if the backend is unavailable. Label it Offline Practice and use a separate local save. Enable online rooms and public records only with a real configured backend. Show helpful setup or connection states when unavailable. Keep secrets server-side and provide an example environment file with public configuration placeholders.
• Build in playable increments. First get a complete cast-to-catch flow running, then wire selling, gear, aquarium, records, and rooms. Finish the requested flows before adding additional ponds or cosmetics.
• Verify a fresh guest can catch a fish, sell it for coins, buy and equip tackle, and catch a fish with the upgraded setup. Verify larger records replace smaller records per species, ties sort consistently, and selling a record catch preserves its ranking.
• With two independent browser sessions, verify room joining, both players fishing, net assist attribution, Big Pickle’s shared encounter, reconnect behavior, and a catch appearing on both records screens. Verify repeated requests for the same catch or sale cannot pay twice. Check the build and run targeted tests for the economy and ranking rules.
• Add brief setup instructions for local play, a configured online room, and the GitHub Pages build. At handoff, list what was implemented, what was actually tested, how to start it, and any online checks that still require credentials or a second session.

Implement the game in the repo and run the checks. Keep the first release focused on one pond with a complete fishing, progression, records, and multiplayer loop.