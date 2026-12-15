import type { GameId } from "@/lib/games";

/**
 * Simple Art Deco emblems for the game tiles on /games. Everything is drawn with
 * current theme colours (CSS variables), so a cover always matches the active theme:
 * accent for the body, gold for highlights, and the panel pattern stays visible behind it.
 */
export default function GameArt({ game }: { game: GameId }) {
  return (
    <svg className="game-art" viewBox="0 0 200 160" aria-hidden="true" focusable="false">
      {game === "dice" && (
        <>
          <path className="ga-b" d="M34 22l4.5 11 11 4.5-11 4.5-4.5 11-4.5-11-11-4.5 11-4.5z" />
          <g className="ga-s" strokeWidth="2.4">
            <rect x="88" y="28" width="66" height="66" rx="12" transform="rotate(-12 121 61)" />
            <rect x="58" y="52" width="66" height="66" rx="12" transform="rotate(9 91 85)" className="ga-a" stroke="none" />
          </g>
          <g className="ga-b">
            <circle cx="80" cy="72" r="4" />
            <circle cx="104" cy="100" r="4" />
            <circle cx="80" cy="100" r="4" />
            <circle cx="128" cy="76" r="4" />
            <circle cx="104" cy="62" r="4" />
            <circle cx="128" cy="52" r="4" />
          </g>
        </>
      )}

      {game === "blackjack" && (
        <>
          <g className="ga-s" strokeWidth="2.4">
            <rect x="74" y="34" width="58" height="82" rx="7" transform="rotate(-16 103 75)" />
            <rect x="91" y="30" width="58" height="82" rx="7" transform="rotate(-4 120 71)" />
            <rect x="88" y="46" width="58" height="82" rx="7" transform="rotate(9 117 87)" className="ga-a" stroke="none" />
          </g>
          <path className="ga-b" d="M121 66l14 18-14 18-14-18z" />
          <path className="ga-m" d="M121 78l6 8-6 8-6-8z" />
          <g className="ga-b">
            <circle cx="160" cy="42" r="5" />
            <circle cx="48" cy="112" r="4" />
          </g>
          <path className="ga-t" d="M54 34h20M48 46h14M152 120h20M158 132h14" strokeWidth="2" />
        </>
      )}

      {game === "memory" && (
        <>
          <g className="ga-s" strokeWidth="2.2">
            <rect x="56" y="34" width="42" height="56" rx="6" transform="rotate(-10 77 62)" />
            <rect x="104" y="34" width="42" height="56" rx="6" transform="rotate(10 125 62)" className="ga-a" stroke="none" />
            <rect x="56" y="92" width="42" height="46" rx="6" transform="rotate(8 77 115)" className="ga-a" stroke="none" />
            <rect x="104" y="92" width="42" height="46" rx="6" transform="rotate(-8 125 115)" />
          </g>
          <path className="ga-b" d="M77 52l6 14 14 6-14 6-6 14-6-14-14-6 14-6z" />
          <path className="ga-m" d="M125 104l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" />
          <g className="ga-b"><circle cx="125" cy="58" r="4" /><circle cx="77" cy="120" r="4" /></g>
        </>
      )}

      {game === "roulette" && (
        <>
          <g className="ga-s" strokeWidth="2.2">
            <circle cx="118" cy="84" r="46" />
            <circle cx="118" cy="84" r="34" />
            <circle cx="118" cy="84" r="12" className="ga-a" stroke="none" />
          </g>
          <g className="ga-t" strokeWidth="1.8">
            <path d="M118 38v16M118 114v16M72 84h16M148 84h16M86 52l11 11M139 105l11 11M150 52l-11 11M97 105l-11 11" />
          </g>
          <g className="ga-b">
            <circle cx="152" cy="56" r="6" />
            <circle cx="118" cy="84" r="4" />
          </g>
          <path className="ga-b" d="M44 30l4 10 10 4-10 4-4 10-4-10-10-4 10-4z" />
        </>
      )}

      {game === "poker" && (
        <>
          <g className="ga-a">
            <ellipse cx="102" cy="112" rx="44" ry="13" />
            <ellipse cx="102" cy="100" rx="44" ry="13" opacity="0.75" />
            <ellipse cx="102" cy="88" rx="44" ry="13" opacity="0.5" />
          </g>
          <g className="ga-s" strokeWidth="2" fill="none">
            <ellipse cx="102" cy="112" rx="44" ry="13" />
            <ellipse cx="102" cy="100" rx="44" ry="13" />
            <ellipse cx="102" cy="88" rx="44" ry="13" />
            <path d="M58 100v12M146 100v12" />
          </g>
          <path className="ga-b" d="M102 30c-12 14-26 23-26 35 0 9 7 15 15 15 5 0 9-2 11-6 2 4 6 6 11 6 8 0 15-6 15-15 0-12-14-21-26-35z" />
          <path className="ga-m" d="M102 44l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" />
          <g className="ga-b"><circle cx="159" cy="44" r="4" /><circle cx="46" cy="50" r="4" /></g>
        </>
      )}

      {game === "plinko" && (
        <>
          <g className="ga-b">
            {Array.from({ length: 7 }, (_, row) => {
              const count = row + 3;
              const gap = 11 + row * 1.2;
              return Array.from({ length: count }, (_, peg) => (
                <circle
                  key={`${row}-${peg}`}
                  cx={100 + (peg - (count - 1) / 2) * gap}
                  cy={18 + row * 11.5}
                  r={2.4}
                />
              ));
            })}
          </g>
          <path className="ga-t" d="M100 8L110 26L98 37L111 49L99 60L112 72L101 83L112 94L104 103" strokeWidth="2.2" />
          <circle className="ga-m" cx="104" cy="101" r="5.5" />
          <g className="ga-a">
            {Array.from({ length: 11 }, (_, i) => (
              <rect key={i} x={35.8 + i * 12.6} y={108} width={11} height={24} rx={2.5} />
            ))}
          </g>
          <path className="ga-s" d="M31 108h138" strokeWidth="1.4" />
        </>
      )}

      {game === "horses" && (
        <>
          <path
            className="ga-a"
            d="M64 50C64 116 78 132 100 132S136 116 136 50h-18c0 50-6 62-18 62S82 100 82 50z"
          />
          <g className="ga-s" strokeWidth="2">
            <path d="M64 50C64 116 78 132 100 132S136 116 136 50" fill="none" />
            <path d="M82 50c0 50 6 62 18 62s18-12 18-62" fill="none" />
          </g>
          <g className="ga-b">
            <circle cx="73" cy="70" r="3" />
            <circle cx="73" cy="92" r="3" />
            <circle cx="80" cy="112" r="3" />
            <circle cx="127" cy="70" r="3" />
            <circle cx="127" cy="92" r="3" />
            <circle cx="120" cy="112" r="3" />
          </g>
          <path className="ga-b" d="M100 20l5 12 12 5-12 5-5 12-5-12-12-5 12-5z" />
          <path className="ga-t" d="M46 44h18M40 58h12M154 44h-18M160 58h-12" strokeWidth="2" />
        </>
      )}
    </svg>
  );
}
