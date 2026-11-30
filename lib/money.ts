export const SCALE = 10_000;

/** Accepts "1", "1.", ".5" and "1.25"; a bare "." is not an amount. */
export function parseAmount(v: string): number {
  const s = String(v).trim();
  if (!/^(?:\d{1,9}(?:\.\d{0,4})?|\.\d{1,4})$/.test(s)) throw new Error("Invalid amount");
  const [rawWhole = "0", fraction = ""] = s.split(".");
  const whole = rawWhole || "0";
  return Number(whole) * SCALE + Number(fraction.padEnd(4, "0"));
}

export function formatAmount(units: number): string {
  if (!Number.isFinite(units)) return "0";
  const w = Math.trunc(units / SCALE);
  const f = String(Math.abs(units % SCALE)).padStart(4, "0").replace(/0+$/, "");
  return `${w < 0 ? "-" : ""}${Math.abs(w)}${f ? "." + f : ""}`;
}
