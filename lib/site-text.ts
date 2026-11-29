import { db } from "./db";
import { siteText } from "./db/schema";

export const DEFAULT_TEXT: Record<string, string> = {
  brand: "The Atlatic Casino",
  navGames: "Games",
  navWallet: "Wallet",
  navAbout: "About",
  navProfile: "Profile",
  navAdmin: "Admin",
  navSignIn: "Sign in",
  navLeaderboard: "Leaderboard",

  eyebrow: "Parlamentum · gold only",
  title: "The Atlantic Casino",
  intro: "A player-run casino. Deposit in-game gold, play dice, blackjack and roulette, withdraw whenever you like.",
  ctaLabel: "Get started",
  ctaHref: "/login",
  step1Title: "Create an account",
  step1Body: "Pick an in-game name and a password. You get a verification code to paste into your Parlamentum profile.",
  step2Title: "Deposit",
  step2Body: "Send gold in-game with your code in the memo, paste the transaction ID, and it is credited once confirmed.",
  step3Title: "Play",
  step3Body: "Pick a table — dice, blackjack or European roulette — and stake your gold.",
  noteTitle: "How the house makes money",
  noteBody: "Every game pays slightly under true odds. That margin is how the house stays solvent.",
  footer: "In-game gold only. No real money changes hands.",
  labelHeld: "Gold held by the house",
  labelMinBet: "Minimum bet",

  aboutTitle: "About the house",
  aboutBody: [
    "# About the house",
    "",
    "The Atlantic Casino is a player-run casino built around in-game gold. Deposit with your verification code, play dice, memory, blackjack and roulette, then withdraw whenever you like.",
    "",
    "---",
    "",
    "## How the house works",
    "",
    "- Every table pays slightly under true odds.",
    "- That margin keeps the house solvent and the games running.",
    "- The operator publishes treasury figures so players can see what the house holds and what it owes.",
    "",
    "In-game gold only. No real money changes hands.",
  ].join("\n"),

  homeGreeting: "Playing as",
  homeSignOut: "Sign out",
  homeGamesTitle: "Games",
  homeGamesBody: "Dice, blackjack and roulette, live.",
  homeWalletTitle: "Wallet",
  homeWalletBody: "Deposit and withdraw.",
  homeAdminLink: "Open operator console",

  walletTitle: "Wallet",
  walletAmountPlaceholder: "Amount",
  walletTxPlaceholder: "In-game transaction ID (deposits only)",
  walletDeposit: "Deposit",
  walletWithdraw: "Withdraw",
  walletHistory: "History",
  walletEmpty: "Nothing yet.",
  walletPreviewNote: "This is a preview. Sign in to see your balance and history, and to deposit or withdraw.",
  walletHistoryPreview: "Sign in to see your transfer history.",

  gamesTitle: "Games",
  gamesIntro: "Every table pays slightly under true odds. That margin keeps the house solvent.",

  leaderboardTitle: "Leaderboard",
  leaderboardIntro: "All-time records across every table, for players only.",
  leaderboardWagered: "Most gold wagered",
  leaderboardReturned: "Most gold won",
  leaderboardWins: "Most winning rounds",
  leaderboardBest: "Biggest single win",
  leaderboardRounds: "Most rounds played",
  leaderboardEmpty: "No results yet.",
  chatToggle: "Chat",
  chatTitle: "Players' chat",
  chatReset: "Resets 00:00 UTC",
  chatEmpty: "No messages yet today.",
  chatPlaceholder: "Say something…",
  chatSend: "Send",
  chatSignIn: "Sign in to chat",
  chatOperator: "House",

  diceTitle: "Dice",
  diceRoll: "Roll",
  diceLastRolls: "Last rolls",
  diceNoRolls: "No rolls yet.",

  memoryTitle: "Memory",
  memoryIntro: "Memorise the board, then match the pairs before your guesses run out.",
  memoryStart: "Start round",
  memoryAgain: "Play again",
  memoryPairs: "Pairs",
  memoryGuessesLeft: "Guesses left",
  memoryWon: "Won",
  memoryWin: "Board cleared.",
  memoryLose: "Out of guesses.",

  rouletteTitle: "Roulette",
  rouletteIntro: "Bet on a pocket. European rules: 37 pockets, zero is green and loses even-money bets.",
  rouletteReturnNote: "Long-run return: 4.8 gold back per 5 gold staked (4% house edge).",
  rouletteSpin: "Spin",
  rouletteLastSpins: "Recent spins",
  rouletteNoSpins: "No spins yet.",

  loginIntro: "Use your exact in-game name. Passwords need at least 10 characters.",
  loginSignIn: "Sign in",
  loginCreate: "Create account",

  profileTitle: "Your account",
  profileCodeTitle: "Verification code",
  profileCodeBody: "Put this in your Parlamentum profile so the house can match your deposits to you.",
  profileChangeTitle: "Change password",
};

export async function getSiteText(): Promise<Record<string, string>> {
  const rows = await db.select().from(siteText);
  const merged = { ...DEFAULT_TEXT };
  for (const r of rows) if (r.key in merged) merged[r.key] = r.value;
  return merged;
}
