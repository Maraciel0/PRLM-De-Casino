import { SCALE, formatAmount } from "@/lib/money";

/** Chip values in gold, largest first. Each has its own colour (see .chip3d.d* in globals.css). */
const DENOMS = [1000, 500, 100, 25, 5, 1];
const MAX_PER_STACK = 8;
const MAX_STACKS = 4;

/** Break an amount into chips, largest first; amounts under 1 gold show as a single 1-chip. */
function breakdown(units: number) {
  let left = Math.floor(units / SCALE);
  const stacks: { denom: number; count: number }[] = [];
  for (const d of DENOMS) {
    const n = Math.floor(left / d);
    if (n > 0) { stacks.push({ denom: d, count: Math.min(n, MAX_PER_STACK) }); left -= n * d; }
  }
  if (!stacks.length && units > 0) stacks.push({ denom: 1, count: 1 });
  return stacks.slice(0, MAX_STACKS);
}

/** Casino chips stacked by value, with the exact amount beside them. */
export default function ChipStack({ amount, size = "md", label = true }: { amount: number; size?: "sm" | "md" | "lg"; label?: boolean }) {
  if (amount <= 0) return null;
  return (
    <span className={`chipstacks cs-${size}`} title={`${formatAmount(amount)} chips`}>
      <span className="chipstacks-row" aria-hidden="true">
        {breakdown(amount).map(({ denom, count }) => (
          <span key={denom} className="chipstack">
            {Array.from({ length: count }, (_, i) => (
              <span key={i} className={`chip3d d${denom}`} style={{ ["--i" as string]: i }} />
            ))}
          </span>
        ))}
      </span>
      {label && <span className="chipstacks-amount">{formatAmount(amount)}</span>}
    </span>
  );
}
