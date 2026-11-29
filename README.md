# The House

A Parlamentum-gold casino. Manual treasury, operator queues, dice with a live house edge,
provably fair rolls, bankroll stop-loss.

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

## Numbers that govern everything

- `houseEdgeBps` 300 = 3%. Dice payouts are derived from it; never edit that payout table by hand. Roulette targets a 96% long-run return (4% edge), paid as 4.8 gold back per 5 gold staked.
- `maxWin` caps a single payout. Per-game max bets are computed from it automatically.
- `stopLossLiability` auto-closes the tables when total player credit reaches it.

## Invariants

- Amounts are integers at 4 decimals.
- `applyDelta` is the only writer of balances; it locks the row and writes the ledger.
- Deposits credit only when an operator confirms. Withdrawals debit immediately and refund on reject.
- Every operator action writes to `audit`.

## Not built yet

- Games live: dice, memory (three difficulty tiers), blackjack and European roulette. Coin flip is next.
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

## Themes

Players pick a theme from the **Theme** button in the header: Gold (black and gold, the default), Icy (light blue and white),
Chroma (the full colour spectrum on deep blue), Tropical Lux (turquoise, gold, marble and crimson), Sunset (orange, pink and
golden hour), or Onyx VIP (black, champagne and platinum). The choice is remembered per browser in `localStorage`.

Onyx VIP is unlocked for operators and for players sitting at rank #1 on any leaderboard. A saved VIP theme is ignored once the player no longer qualifies.

All colours come from CSS variables in `app/globals.css`. Each theme is one `:root[data-theme="..."]` block, so adding a new
theme means adding a block there and an entry in `lib/themes.ts`.


## Leaderboard

`/leaderboard` is public and shows all-time player records across dice, memory, blackjack and roulette. It includes most gold wagered, most gold won, most winning rounds, biggest single win and most rounds played. Operator accounts are left out. Holding any #1 spot also unlocks the Onyx VIP theme.

## Chat

The floating **Chat** button opens a public window on any page. Visitors can read along; signed-in players can post messages up to 280 characters, with a short per-player cooldown. The room clears at 00:00 UTC every day, and old messages are removed from the database on the next chat request.

After pulling this update run `npm run db:push` (or `npm run db:migrate`) to create the `chat_messages` table.
