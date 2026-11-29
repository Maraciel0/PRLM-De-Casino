"use client";
import { useEffect, useState } from "react";

const pad = (n: number) => String(n).padStart(2, "0");

function timeOnly(d: Date) {
  return `${pad(d.getUTCHours())}:${pad(d.getUTCMinutes())}:${pad(d.getUTCSeconds())}`;
}

function dateTime(d: Date) {
  return `${d.getUTCFullYear()}-${pad(d.getUTCMonth() + 1)}-${pad(d.getUTCDate())} ${timeOnly(d)} UTC`;
}

export default function UtcClock({ className = "" }: { className?: string }) {
  const [time, setTime] = useState<string | null>(null);
  const [full, setFull] = useState<string | null>(null);

  useEffect(() => {
    const tick = () => {
      const now = new Date();
      setTime(timeOnly(now));
      setFull(dateTime(now));
    };
    tick();
    const i = setInterval(tick, 1000);
    return () => clearInterval(i);
  }, []);

  const label = full ?? "UTC clock";
  return (
    <span
      className={`flex shrink-0 items-center gap-1.5 rounded-full border border-gold-dim bg-panel px-2.5 py-1 text-[0.65rem] tabular-nums text-neutral-300 sm:text-xs ${className}`}
      title={label}
      aria-label={label}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-gold shadow-[0_0_8px_1px_rgb(var(--bright-rgb)/0.7)]" />
      <span>{time ?? "--:--:--"}</span>
      <span className="text-gold">UTC</span>
    </span>
  );
}
