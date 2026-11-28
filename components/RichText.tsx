import type { ReactNode } from "react";

type Block =
  | { type: "heading"; level: number; text: string }
  | { type: "paragraph"; lines: string[] }
  | { type: "list"; ordered: boolean; items: string[] }
  | { type: "rule" }
  | { type: "quote"; lines: string[] };

const HR = /^\s*(?:-{3,}|\*{3,}|_{3,})\s*$/;
const HEADING = /^\s*(#{1,4})\s+(.+)$/;
const BULLET = /^\s*[-*+]\s+(.+)$/;
const ORDERED = /^\s*\d+[.)]\s+(.+)$/;
const QUOTE = /^\s*>\s?(.*)$/;

function startsBlock(line: string) {
  return HR.test(line) || HEADING.test(line) || BULLET.test(line) || ORDERED.test(line) || QUOTE.test(line);
}

function parse(text: string): Block[] {
  const lines = text.replace(/\r\n?/g, "\n").split("\n");
  const blocks: Block[] = [];
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    if (!line.trim()) { i++; continue; }

    if (HR.test(line)) {
      blocks.push({ type: "rule" });
      i++;
      continue;
    }

    const heading = HEADING.exec(line);
    if (heading) {
      blocks.push({ type: "heading", level: Math.min(heading[1].length, 4), text: heading[2] });
      i++;
      continue;
    }

    const bullet = BULLET.exec(line);
    const ordered = ORDERED.exec(line);
    if (bullet || ordered) {
      const isOrdered = Boolean(ordered);
      const items: string[] = [];
      while (i < lines.length) {
        const m = isOrdered ? ORDERED.exec(lines[i]) : BULLET.exec(lines[i]);
        if (!m) break;
        items.push(m[1]);
        i++;
      }
      blocks.push({ type: "list", ordered: isOrdered, items });
      continue;
    }

    const quote = QUOTE.exec(line);
    if (quote) {
      const quoted: string[] = [];
      while (i < lines.length) {
        const m = QUOTE.exec(lines[i]);
        if (!m) break;
        quoted.push(m[1]);
        i++;
      }
      blocks.push({ type: "quote", lines: quoted });
      continue;
    }

    const paragraph = [line];
    i++;
    while (i < lines.length && lines[i].trim() && !startsBlock(lines[i])) {
      paragraph.push(lines[i]);
      i++;
    }
    blocks.push({ type: "paragraph", lines: paragraph });
  }
  return blocks;
}

function safeLink(raw: string): string | null {
  const value = raw.trim();
  return /^(https?:\/\/|\/)/i.test(value) ? value : null;
}

function inline(text: string, key: string): ReactNode[] {
  const out: ReactNode[] = [];
  const re = /(\*\*[^*]+\*\*|__[^_]+__|`[^`]+`|\[[^\]]+\]\([^)]+\)|\*[^*\n]+\*|_[^_\n]+_)/g;
  let last = 0;
  let n = 0;
  let match: RegExpExecArray | null;
  while ((match = re.exec(text))) {
    if (match.index > last) out.push(text.slice(last, match.index));
    const token = match[0];
    const k = `${key}-${n++}`;
    if (token.startsWith("**") || token.startsWith("__")) {
      out.push(<strong key={k}>{token.slice(2, -2)}</strong>);
    } else if (token.startsWith("`")) {
      out.push(
        <code key={k} className="rounded bg-neutral-900 px-1 py-0.5 font-mono text-xs text-gold-bright">
          {token.slice(1, -1)}
        </code>,
      );
    } else if (token.startsWith("[")) {
      const link = /^\[([^\]]+)\]\(([^)]+)\)$/.exec(token);
      const href = link ? safeLink(link[2]) : null;
      const label = link?.[1] ?? token;
      out.push(href ? (
        <a key={k} href={href} className="text-gold-bright underline">
          {label}
        </a>
      ) : (
        <span key={k}>{token}</span>
      ));
    } else {
      out.push(<em key={k}>{token.slice(1, -1)}</em>);
    }
    last = re.lastIndex;
  }
  if (last < text.length) out.push(text.slice(last));
  return out;
}

export default function RichText({ text, className = "" }: { text: string; className?: string }) {
  const blocks = parse(text);
  return (
    <div className={`space-y-4 leading-relaxed text-neutral-300 ${className}`}>
      {blocks.map((b, i) => {
        if (b.type === "heading") {
          if (b.level === 1) {
            return <h2 key={i} className="text-xl font-semibold text-gold-bright">{inline(b.text, `h${i}`)}</h2>;
          }
          if (b.level === 2) {
            return <h3 key={i} className="text-lg font-semibold text-gold-bright">{inline(b.text, `h${i}`)}</h3>;
          }
          if (b.level === 3) {
            return <h4 key={i} className="text-base font-semibold text-gold-bright">{inline(b.text, `h${i}`)}</h4>;
          }
          return <h5 key={i} className="text-sm font-semibold uppercase tracking-wide text-gold">{inline(b.text, `h${i}`)}</h5>;
        }
        if (b.type === "paragraph") {
          return <p key={i} className="whitespace-pre-line">{inline(b.lines.join("\n"), `p${i}`)}</p>;
        }
        if (b.type === "rule") {
          return <hr key={i} className="border-neutral-800" />;
        }
        if (b.type === "quote") {
          return (
            <blockquote key={i} className="border-l-2 border-gold-dim pl-4 italic text-neutral-400">
              {b.lines.map((line, j) => <p key={j}>{inline(line, `q${i}-${j}`)}</p>)}
            </blockquote>
          );
        }
        const items = b.items.map((item, j) => <li key={j}>{inline(item, `l${i}-${j}`)}</li>);
        return b.ordered ? (
          <ol key={i} className="list-decimal space-y-1 pl-6 marker:text-gold">{items}</ol>
        ) : (
          <ul key={i} className="list-disc space-y-1 pl-6 marker:text-gold">{items}</ul>
        );
      })}
    </div>
  );
}
