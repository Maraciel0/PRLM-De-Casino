"use client";
import { useSession } from "@/components/Client";

export default function Page() {
  const { text, user } = useSession();

  return (
    <div className="space-y-4">
      <div className="card">
        <p className="eyebrow">About</p>
        <h1 className="mt-2 text-2xl font-semibold">{text.aboutTitle ?? "About the house"}</h1>
        <p className="mt-4 whitespace-pre-wrap leading-relaxed text-neutral-300">
          {text.aboutBody ?? "The Atlantic Casino is a player-run casino built around in-game gold. Deposit with your verification code, play dice, memory, blackjack and roulette, then withdraw whenever you like. Every table pays slightly under true odds, and the operator publishes treasury figures so players can see what the house holds and what it owes."}
        </p>
        {user?.role === "operator" && (
          <p className="mt-6 text-sm">
            <a href="/admin/content" className="text-gold-bright underline">
              Edit this page in Page text
            </a>
          </p>
        )}
      </div>
    </div>
  );
}
