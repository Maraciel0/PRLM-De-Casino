/**
 * A stylised Art Deco racehorse and jockey, drawn in the theme's colours.
 * The legs, body and mane are animated from app/globals.css (.race-horse ...).
 */
const SILKS = ["#c5273e", "#26c9b0", "#e2b13c", "#8b5cf6", "#3b82f6", "#ff7a9c", "#5fbf6a", "#ff9f43", "#e8d3a0", "#34c6e5", "#ff4d8d", "#aeb8cc"];

export function silkColour(index: number) {
  return SILKS[index % SILKS.length];
}

export default function RaceHorse({ index }: { index: number }) {
  const silk = silkColour(index);
  const leg = (x: number, y: number, cls: string) => (
    <g transform={`translate(${x} ${y})`}>
      <g className={`rh-leg ${cls}`}>
        <path d="M0 0L0.6 8.5L2.4 13.5" />
        <path className="rh-hoof" d="M1.4 13.2h2.6" />
      </g>
    </g>
  );
  return (
    <svg className="race-horse" viewBox="-2 -8 76 52" aria-hidden="true" style={{ ["--silk" as string]: silk }}>
      <g className="rh-body">
        {/* far-side legs sit behind the body */}
        <g className="rh-far">{leg(47, 22, "rh-fl2")}{leg(21, 22, "rh-hl2")}</g>
        <path className="rh-tail" d="M14 15Q5 12 1 19M14 16.5Q6 18 3.5 25M14 18Q8 22 7.5 29" />
        <path
          className="rh-coat"
          d="M13.5 17Q14 10.5 24 10.5L43 10Q49 10 52 6.5L56.5 1.5Q59.5-1 62.5 1.5L68.8 8.2Q70 10 68.2 11.6L63 12.2Q60.4 12.4 58.6 15L54.5 22Q52.6 25.6 47 25.6L23 25.6Q14 25.6 13.5 17Z"
        />
        <path className="rh-mane" d="M45.5 10.5L48 5.5L49.5 8.5L52 3.5L53.5 6.5L56 1" />
        <path className="rh-line" d="M24 12.5Q34 14 44 12.5M18 21Q22 24 28 24" />
        <circle className="rh-eye" cx="61.6" cy="5.6" r="1" />
        {/* saddle cloth in the runner's silks */}
        <path className="rh-silk" d="M29 11.6H40.5L39.5 20H30Z" />
        <path className="rh-silk-trim" d="M30.6 18.3H39.6" />
        {/* jockey: crouched, leaning into the neck */}
        <path className="rh-silk" d="M33 10.5L38.5 2.5Q40.5 0.8 43 2L45 3.5L40.5 9.8Z" />
        <path className="rh-jockey-line" d="M43 3.8L50 6.8M36.5 9.6L39 14.4L37 17" />
        <circle className="rh-silk" cx="44.6" cy="-0.6" r="2.6" />
        <path className="rh-cap" d="M44.6-3.2A2.6 2.6 0 0 1 47.4 -0.8H49" />
        {/* near-side legs in front */}
        {leg(51, 21.5, "rh-fl")}
        {leg(24, 22.5, "rh-hl")}
      </g>
    </svg>
  );
}
