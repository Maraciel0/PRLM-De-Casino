# The House

A Parlamentum-gold casino. Manual treasury, operator queues, dice with a live house edge,
provably fair rolls, a daily horse race, bankroll stop-loss.

## Deploy

1. `npm install`
2. Create Postgres (Vercel Postgres / Neon). Set `DATABASE_URL` to the POOLED string.
3. In Vercel env: `AUTH_SECRET`, `CSRF_SECRET`, `CRON_SECRET`, `OPERATOR_HANDLES`, `HOUSE_ACCOUNT`, `APP_URL`.
4. `npm run db:push` (or `npm run db:migrate`) then `npm run db:seed`
5. Deploy. The cron registers itself from `vercel.json`.

## Your first session

Set `OPERATOR_HANDLES` to your own handle, then link your account — you get the operator role.
Go to `/admin/settings` and set `bankroll` and `stopLossLiability` to your real numbers before
opening the tables. Default is 500 gold bankroll.

## Weekly profit

Admin → Treasury shows profit for the current UTC week (Sunday 00:00 to Sunday 00:00), game by game: dice pick a
number, dice over/under, memory, blackjack, roulette, horse racing and poker, plus deposit fees less export tax.
Last week's table sits underneath. Gold on hand and owed are running balances and never reset; all-time profit is
shown in one line. Admin → Users shows each player's house profit for this week and last week; balances don't reset.

## Numbers that govern everything

- `houseEdgeBps` 300 = 3%. Dice payouts are derived from it; never edit that payout table by hand. Roulette targets a 96% long-run return (4% edge), paid as 4.8 gold back per 5 gold staked.
- `maxWin` caps a single payout. Per-game max bets are computed from it automatically.
- `stopLossLiability` auto-closes the tables when total player credit reaches it.

## Invariants

- Amounts are integers at 4 decimals.
- `applyDelta` is the only writer of balances; it locks the row and writes the ledger.
- Deposits credit only when an operator confirms. Withdrawals debit immediately and refund on reject.
- Every operator action writes to `audit`.
- Operator gold is play money (`lib/play-money.ts`). Operators can credit themselves without paying, so their deposits,
  balances, bets and winnings are left out of the treasury, what is owed, house profit, per-game profit and the horse race
  pool. Withdrawing play gold removes it straight away, with nothing sent in-game and no queue. Their bets cannot sway a race either. An operator who backs the winner is paid in play
  gold at the odds of the whole field. Whether gold is real is decided by the account's role, which is fixed at signup from
  `OPERATOR_HANDLES`.

## Not built yet

- Games live: dice, memory (three difficulty tiers), blackjack, European roulette, plinko and daily horse racing. Coin flip is next.
- The link handshake is trust-based (no profile scrape). Add one in `link/verify` when volume justifies it.
- Rate limiting is per-instance. Move to Upstash before you promote publicly.

## Probability lab

The free wheel at `/probability` is a no-bets demonstration only. It uses the same 37-pocket wheel and
shows how random results vary; it does not pay gold or affect any balance.

## Blackjack

Table rules: 6 decks, dealer stands on all 17s, blackjack pays 3:2, double on any two cards, no split, insurance or surrender.
The shoe is shuffled from the player's server seed, client seed and nonce (see `lib/blackjack-server.ts`), and only the
first 52 cards are stored in `blackjack_rounds`. The browser never sees the shoe or the dealer's hole card until the hand ends.
After pulling this update run `npm run db:push` to create the `blackjack_rounds` table.

## Plinko

Twelve rows of pegs leave thirteen bins. The ball starts above the centre, so middle bins are likeliest and the
edges are rare. Each row sends it left or right with equal chance; low, medium and high risk use different pay
tables (`lib/plinko.ts`), all returning about 99% of stakes over the 12-row binomial. Per-risk max bets are derived
from `maxWin`.

A drop is the first twelve low bits of `HMAC-SHA256(serverSeed, "${clientSeed}:${nonce}")` — one bit per row, so
0 means left and 1 means right. That is the same digest stream the dice use, and the round stores the path, bin,
nonce, client seed and server seed hash so it can be replayed once the seed is revealed.

After pulling this update run `npm run db:push` (or `npm run db:migrate`) to create the `plinko_rounds` table.
Players can pause the whole game or any one risk level from `/games/plinko`, and plinko rounds count towards the
weekly leaderboard and the operator's per-game figures.

## Themes

Players pick a theme from the **Theme** button in the header: Gold (black and gold, the default), Icy (light blue and white),
Chroma (the full colour spectrum on deep blue), Tropical Lux (turquoise, gold, marble and crimson), Sunset (orange, pink and
golden hour), Coral (coral, blush and gold on midnight navy), or Onyx VIP (black, champagne and platinum). The choice is remembered per browser in `localStorage`.

Onyx VIP is unlocked for operators and for players sitting at rank #1 on any leaderboard. A saved VIP theme is ignored once the player no longer qualifies.

All colours come from CSS variables in `app/globals.css`. Each theme is one `:root[data-theme="..."]` block, so adding a new
theme means adding a block there and an entry in `lib/themes.ts`.

### Art Deco styling

Every theme carries an Art Deco layer, defined in `app/globals.css` under "Art Deco":

- **Page artwork** (`public/themes/*-deco.svg`), in each theme's own colours:
  - Gold: sunbursts, fans, arches and fan scales (`gold-deco.svg`)
  - Icy: frosted roundels, a sunburst and arches (`icy-deco.svg`)
  - Tropical Lux: pleated, frilled fans in emerald and turquoise with gold rims and crimson centres (`deco-tropical.svg`)
  - Sunset: a striped deco sun setting behind a stepped skyline, with its reflection below (`deco-sunset.svg`)
  - Coral: fans, arches and scales in coral, gold and blue (`blush-deco.svg`)
  - Onyx VIP: marble with a lotus, fans and gold veins (`marble-deco.svg`) over the champagne diamond lattice (`deco-vip.svg`)
  - Chroma: glowing rainbow ribbons ringed with deco pinstripes and four-point stars (`chroma-deco.svg`), drifting slowly
- **Panel patterns**: cards, stats, menus, chat and game read-outs show a faint theme pattern behind their text
  (`panel-gold.svg`, `icy-panel.svg`, `panel-tropical.svg`, `panel-sunset.svg`, `blush-panel.svg`, `marble-panel.svg`, `panel-chroma.svg`).
  It fades towards the middle of each panel so text stays readable. Tropical Lux panels also get crimson corners and keystones.
- **Type**: Josefin Sans for buttons, nav and labels, plus one headline face per theme: Limelight (Gold), Poiret One (Icy),
  Federo (Tropical Lux), Bodoni Moda (Sunset), Marcellus SC (Coral), Italiana (Onyx VIP), and Syncopate (Chroma). Only the active theme's headline face is downloaded.
- **Ornaments**: cards get an inner frame and stepped fan corners, the header and footer get a fan medallion, eyebrows
  get a double rule, and buttons are squarer with a bevelled edge.

To tune a theme, change its `--deco-*` and `--panel-*` variables.

### Game covers

The seven tiles on `/games` carry a simple Art Deco emblem for each game (`components/GameArt.tsx`):
dice, cards, memory pairs, a roulette wheel, poker chips, a horseshoe and a plinko peg board. The emblems are drawn from the active
theme's CSS variables (`--accent-rgb`, `--color-gold`, `--color-gold-bright`), so they recolour with every theme and
sit over the card's own panel pattern. They are faded into the top-right corner so the title and blurb stay readable,
and the tile grid, size and positions are unchanged.

### Languages

The globe button in the header switches the whole interface between English, Spanish, Turkish, Indonesian,
Portuguese and Russian. The same picker also appears in the account settings (`/profile`). The choice is saved
in `localStorage` (`lang`) and applied to `<html lang>`.

- `lib/i18n.ts` lists the languages and holds a dictionary for each non-English language.
- `components/LanguageProvider.tsx` stores the active language and exposes `useLang()`.
- `components/Client.tsx` overlays the chosen dictionary on the server copy, so any key a language has not
  translated yet falls back to English.
- `components/LanguageMenu.tsx` is the header dropdown; `components/LanguageSelect.tsx` is the inline picker
  used in settings.

English remains the source copy: operators still edit it through the normal site-text settings, and the other
languages sit on top of whatever English text is live.


### Memory cards

Each theme has its own card set in `public/cards/<theme>/`: five faces (`face-0`…`face-4`), five pair backs
(`pair-back-0`…`pair-back-4`) and a plain `back`, all SVG. The faces follow the theme's idea (Gold: riches and the casino,
Icy: snow and ice, Chroma: stars and ribbons, Tropical Lux: leaves, feathers, fans and gems, Sunset: sun and desert,
Coral: the sea, Onyx VIP: a water garden), and the fifth face in every set is an Art Deco portrait. The game switches sets
when the theme changes. Blackjack's card back follows the theme too (`--card-back`).

### Horse race animation

Runners are drawn as Art Deco horses with jockeys in their own silks (`components/RaceHorse.tsx`) and gallop while the race
runs. Lanes take their colour from the day's track surface (grassy, sandy, snowy or concrete) and scroll under the horses.
The leader glows under a small star, the winner gets a turning sunburst and confetti, and finishing positions only appear
once the race is over. All of it stops for players who turn off motion in their system settings.

## Poker

`/games/poker` is a shared No-Limit Texas Hold'em table for up to nine players (`lib/poker.ts` for the rules,
`lib/poker-store.ts` for the table, `components/Poker.tsx` for the screen).

- Chips cost 1 gold each. Players buy in for 40–400 chips when they sit down, can add chips between hands, and get
  their chips back as gold when they leave. Blinds are 1 / 2.
- The house takes 10% of every pot that is won. An uncalled bet is returned first and is never raked. Side pots are
  split properly when players are all in for different amounts.
- The server deals, keeps the deck and everyone's hole cards to itself, and decides whose turn it is. Players' browsers
  check in every 1.5 seconds; each check-in also applies timeouts and starts the next hand. A player who doesn't act
  within 2 minutes checks (or folds) and is sat out. Anyone who stops checking in is sat out after 3 minutes, and
  after 2 hours without playing a player leaves the table: their chips go back to their wallet, with a note in their
  wallet history.
- Chips on the table are players' gold, so they count as owed on the Treasury page. The house's share appears as
  the Poker row in the per-game figures.
- Operators sit at the same table as players and choose, between hands, how their seat is backed:
  - **Play gold (can't win):** their own play gold, kept apart from players' gold. If a player holds the best hand in a
    pot, they win the players' gold in it as usual and the operator's play chips simply disappear, so the house loses
    nothing. If the operator holds the best hand, the hand doesn't count for real gold: every player gets back all the
    gold they put into that pot, with no 10% taken, and the operator is paid in play gold.
  - **Play for the house:** the chips are the house's real gold (not from the operator's wallet). Players can win them,
    and whatever the seat wins is house profit. These chips are not counted as owed, and the Poker row in the admin
    figures includes the seat's wins and losses.
- The poker room has its own chat (the "Poker table" tab), which only exists on the poker page and resets daily.
- The tables (`poker_tables`, `poker_hands`, `poker_chat`) are created automatically on first use. The constants at
  the top of `lib/poker.ts` set the blinds, buy-in range, house share and timers.

## Dice

`/games/dice` has two modes. **Pick a number** rolls a real six-sided die and pays when it lands on
the face you chose; **Over / Under** is the original percentile game. Both use the same provably fair
roll (`lib/fair.ts`) and the same server-held seed, so the animated die always reflects the settled
result. Payouts and max bets come from `houseEdgeBps` and `maxWin` in `lib/dice.ts`.

The number game lives in its own route, `app/api/dice-number/route.ts`, so it does not need changes to
the bracket-named catch-all route and needs no database migration. The Over / Under game keeps using
`GET /api/games/dice` and `POST /api/games/dice/roll` as before.

## Leaderboard

`/leaderboard` is public and shows player records across dice, memory, blackjack, roulette and horse betting for the current UTC week. It includes most gold wagered, most gold won, most winning rounds, biggest single win and most rounds played. Rankings reset at 00:00 UTC every Sunday. Operator accounts are left out. Holding any #1 spot also unlocks the Onyx VIP theme.

## Chat

The floating **Chat** button opens a public window on any page. Visitors can read along; signed-in players can post messages up to 280 characters, with a short per-player cooldown. The room clears at 00:00 UTC every day, and old messages are removed from the database on the next chat request.

After pulling this update run `npm run db:push` (or `npm run db:migrate`) to create the `chat_messages` table.
## Horse racing

`/games/horses` runs one race each day at 17:00 UTC; the race lasts three minutes and betting for the next
race opens at 19:00 UTC the evening before. The race uses the track assigned to that same UTC weekday.
There are seven tracks and six runners on each, for 42 runners in total.

A runner's score is `x + y + z + speed + Wonder1 + Wonder2`. `x`, `y` and `z` are the runner's
stats for the chosen slope, surface and distance; they accept -15, -10, -5, 0, 5, 10 or 15. `speed` is a separate
stat. Operators set every value at
`/admin/horses`, and the track decides which stats apply. `Wonder1` is half the gold staked on that runner,
and `Wonder2` is 75 for the one hidden number picked at race start. Hidden numbers come from 11-17, 21-27,
31-37, 41-47, 51-57 and 61-67. Those numbers and the stat table are operator-only and never appear on the
public page.

The house takes 10% of the total race pool. The remaining 90% is split between bettors on the winning
runner in proportion to their share of that runner's pool. The minimum bet is 5 gold. The race page
leaderboard shows the last result on each track, win rates on that track, and win rates across all runners.
Horse records use the same weekly window as the player leaderboard and reset at 00:00 UTC every Sunday.
Scores are private: public screens show the finishing order and the winner only.

The operator test-race button runs a public dry run with fake stakes. It takes no bets, pays nothing and
never changes the records. After pulling this update run `npm run db:push` (or `npm run db:migrate`) to create
the horse tables.

## Leaderboard: showing operators

By default operator accounts are not ranked. An operator can turn on **Show operators on the leaderboard** from the
Leaderboard page; it applies to everyone, operators are marked "House", and the VIP theme is still decided among
players only. The switch is stored as `flag:leaderboardShowOperators` in `site_text` (see `lib/flags.ts`), so it needs no
migration and never appears in the public page text.
