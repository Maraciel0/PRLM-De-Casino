"use client";
import { useSession } from "@/components/Client";
import RichText from "@/components/RichText";

const fallback = [
  "The Atlantic Casino is a player-run casino built around in-game gold.",
  "",
  "---",
  "",
  "- Deposit with your verification code.",
  "- Play dice, memory, blackjack and roulette.",
  "- Withdraw whenever you like.",
].join("\n");

export default function Page() {
  const { text, user } = useSession();

  return (
    <div className="space-y-4">
      <div className="card">
        <p className="eyebrow">About</p>
        <h1 className="mt-2 text-2xl font-semibold">{text.aboutTitle ?? "About the house"}</h1>
        <RichText text={text.aboutBody ?? fallback} className="mt-4 text-sm" />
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
