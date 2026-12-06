import GamePause from "@/components/GamePause";
import Blackjack from "@/components/Blackjack";

export default function Page() {
  return (
    <div className="space-y-4">
      <a href="/games" className="inline-flex items-center gap-2 text-sm text-neutral-400 underline decoration-neutral-600 underline-offset-4 hover:text-gold-bright">
        <span aria-hidden="true">&larr;</span> Back to games
      </a>
      <GamePause game="blackjack" />
      <Blackjack />
    </div>
  );
}