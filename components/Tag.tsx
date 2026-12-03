import type { Badge } from "@/lib/tags";

const CLASS: Record<Badge, string> = {
  house: "tag tag-house",
  mod: "tag tag-mod",
  verified: "tag tag-verified",
  notfound: "tag tag-notfound",
};

/** The little pill next to a name. The wording comes from the editable site text. */
export function tagLabel(kind: Badge, text: Record<string, string>): string {
  switch (kind) {
    case "house": return text.chatOperator ?? "House";
    case "mod": return text.tagMod ?? "Mod";
    case "verified": return text.tagVerified ?? "Verified";
    case "notfound": return text.tagNotFound ?? "Not found";
  }
}

export function Tag({ kind, text }: { kind: Badge; text: Record<string, string> }) {
  return <span className={CLASS[kind]}>{tagLabel(kind, text)}</span>;
}

export function Tags({ badges, text }: { badges?: Badge[]; text: Record<string, string> }) {
  if (!badges?.length) return null;
  return <>{badges.map((b) => <Tag key={b} kind={b} text={text} />)}</>;
}
