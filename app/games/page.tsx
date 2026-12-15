"use client";
import { useEffect, useState } from "react";
import { api, useSession } from "@/components/Client";
import GameArt from "@/components/GameArt";

export default function Page() {
  const { text } = useSession();
  const [live, setLive] = useState(false);

  useEffect(() => {
    api("/api/games").then(() => setLive(true)).catch(() => {});
  }, []);

  return (
    <div className="space-y-4">
      <div><p className="eyebrow">Parlamentum</p><h1 className="text-2xl font-semibold">{text.gamesTitle ?? "Games"}</h1></div>
      <p className="text-sm text-neutral-400">{text.gamesIntro ?? ""}</p>

      {live && (
        <>
          <div className="grid gap-3 sm:grid-cols-2">
            <a href="/games/dice" className="card card-link block game-card">
              <span className="game-glow" aria-hidden="true" />
              <GameArt game="dice" />
              <span className="pill relative z-10">Live</span>
              <h2 className="relative z-10 mt-3 text-xl font-semibold">{text.diceTitle ?? "Dice"}</h2>
              <p className="relative z-10 mt-1 text-sm text-neutral-400">Pick your odds, roll under or over.</p>
            </a>
            <a href="/games/blackjack" className="card card-link block game-card">
              <span className="game-glow" aria-hidden="true" />
              <GameArt game="blackjack" />
              <span className="pill relative z-10">Live</span>
              <h2 className="relative z-10 mt-3 text-xl font-semibold">{text.blackjackTitle ?? "Blackjack"}</h2>
              <p className="relative z-10 mt-1 text-sm text-neutral-400">Beat the dealer to 21. Blackjack pays 3 to 2.</p>
            </a>
            <a href="/games/memory" className="card card-link block game-card">
              <span className="game-glow" aria-hidden="true" />
              <GameArt game="memory" />
              <span className="pill relative z-10">Live</span>
              <h2 className="relative z-10 mt-3 text-xl font-semibold">{text.memoryTitle ?? "Memory"}</h2>
              <p className="relative z-10 mt-1 text-sm text-neutral-400">Memorise the cards, survive the shuffle.</p>
            </a>
            <a href="/games/roulette" className="card card-link block game-card">
              <span className="game-glow" aria-hidden="true" />
              <GameArt game="roulette" />
              <span className="pill relative z-10">Live</span>
              <h2 className="relative z-10 mt-3 text-xl font-semibold">{text.rouletteTitle ?? "Roulette"}</h2>
              <p className="relative z-10 mt-1 text-sm text-neutral-400">Bet on a number or colour across 37 pockets. Zero is green.</p>
            </a>
            <a href="/games/poker" className="card card-link block game-card">
              <span className="game-glow" aria-hidden="true" />
              <GameArt game="poker" />
              <span className="pill relative z-10">Live · up to 9 players</span>
              <h2 className="relative z-10 mt-3 text-xl font-semibold">{text.pokerTitle ?? "Poker"}</h2>
              <p className="relative z-10 mt-1 text-sm text-neutral-400">No-limit Texas Hold&rsquo;em against other players. Chips cost 1 gold each.</p>
            </a>
            <a href="/games/horses" className="card card-link block game-card">
              <span className="game-glow" aria-hidden="true" />
              <GameArt game="horses" />
              <span className="pill relative z-10">Live</span>
              <h2 className="relative z-10 mt-3 text-xl font-semibold">{text.horseTitle ?? "Horse Racing"}</h2>
              <p className="relative z-10 mt-1 text-sm text-neutral-400">
                {text.horseIntro ?? "One three-minute race a day. Pick a runner before 17:00 UTC."}
              </p>
            </a>
            <a href="/games/plinko" className="card card-link block game-card">
              <span className="game-glow" aria-hidden="true" />
              <GameArt game="plinko" />
              <span className="pill relative z-10">Live</span>
              <h2 className="relative z-10 mt-3 text-xl font-semibold">{text.plinkoTitle ?? "Plinko"}</h2>
              <p className="relative z-10 mt-1 text-sm text-neutral-400">
                Drop the ball and ride the pegs to a multiplier.
              </p>
            </a>
          </div>
        </>
      )}
    </div>
  );
}
