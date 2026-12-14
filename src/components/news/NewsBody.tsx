import Link from "next/link";
import type { CatalogShard } from "@/lib/catalog";
import { shardPath } from "@/lib/share";
import { ShardArt } from "../ShardTile";

/*
 * A post's text, written in a small, safe subset of Markdown:
 *
 *   # Heading   ## Smaller heading   ### Smallest
 *   **bold**   *italic*   [link text](https://…)
 *   - list item     1. numbered item     > quote     --- (a line)
 *   [[CP-NF-C1-SD]] on its own line shows that shard (several in a row).
 *
 * Everything becomes React elements (never raw HTML), and links only go to
 * https:// addresses, the site itself (/…) or mailto:.
 */

type Block =
  | { kind: "h"; level: 1 | 2 | 3; text: string }
  | { kind: "p"; text: string }
  | { kind: "ul" | "ol"; items: string[] }
  | { kind: "quote"; text: string }
  | { kind: "hr" }
  | { kind: "shards"; codes: string[] };

const SHARD_LINE = /^(\s*\[\[[A-Za-z0-9-]+\]\]\s*)+$/;

function parse(body: string): Block[] {
  const blocks: Block[] = [];
  let para: string[] = [];
  const flush = () => {
    if (para.length) blocks.push({ kind: "p", text: para.join(" ") });
    para = [];
  };
  for (const raw of body.replace(/\r\n?/g, "\n").split("\n")) {
    const line = raw.trim();
    const last = blocks[blocks.length - 1];
    let m: RegExpMatchArray | null;
    if (!line) flush();
    else if ((m = line.match(/^(#{1,3})\s+(.*)$/))) {
      flush();
      blocks.push({ kind: "h", level: m[1].length as 1 | 2 | 3, text: m[2] });
    } else if (/^(-{3,}|\*{3,})$/.test(line)) {
      flush();
      blocks.push({ kind: "hr" });
    } else if (SHARD_LINE.test(line)) {
      flush();
      const codes = [...line.matchAll(/\[\[([A-Za-z0-9-]+)\]\]/g)].map((x) => x[1].toUpperCase());
      if (last?.kind === "shards" && !para.length) last.codes.push(...codes);
      else blocks.push({ kind: "shards", codes });
    } else if ((m = line.match(/^[-*]\s+(.*)$/))) {
      flush();
      if (last?.kind === "ul") last.items.push(m[1]);
      else blocks.push({ kind: "ul", items: [m[1]] });
    } else if ((m = line.match(/^\d+[.)]\s+(.*)$/))) {
      flush();
      if (last?.kind === "ol") last.items.push(m[1]);
      else blocks.push({ kind: "ol", items: [m[1]] });
    } else if ((m = line.match(/^>\s?(.*)$/))) {
      flush();
      if (last?.kind === "quote") last.text += " " + m[1];
      else blocks.push({ kind: "quote", text: m[1] });
    } else para.push(line);
  }
  flush();
  return blocks;
}

const safeHref = (url: string) => /^(https:\/\/|\/(?!\/)|mailto:)/i.test(url);

/** Bold, italic and links inside a line. */
function inline(text: string, key = "i"): React.ReactNode[] {
  const out: React.ReactNode[] = [];
  const re = /\*\*(.+?)\*\*|\*(.+?)\*|\[([^\]]+)\]\(([^)\s]+)\)/g;
  let at = 0;
  let n = 0;
  for (const m of text.matchAll(re)) {
    if (m.index > at) out.push(text.slice(at, m.index));
    const k = `${key}-${n++}`;
    if (m[1] !== undefined) out.push(<strong key={k}>{inline(m[1], k)}</strong>);
    else if (m[2] !== undefined) out.push(<em key={k}>{inline(m[2], k)}</em>);
    else if (safeHref(m[4])) {
      const href = m[4];
      out.push(
        href.startsWith("/") ? (
          <Link key={k} href={href} className="font-medium text-accent hover:underline">
            {inline(m[3], k)}
          </Link>
        ) : (
          <a key={k} href={href} target="_blank" rel="noopener noreferrer" className="font-medium text-accent hover:underline">
            {inline(m[3], k)}
          </a>
        ),
      );
    } else out.push(m[0]);
    at = m.index + m[0].length;
  }
  if (at < text.length) out.push(text.slice(at));
  return out;
}

function EmbeddedShard({ shard }: { shard: CatalogShard }) {
  return (
    <Link href={shardPath(shard)} className="group block w-40 shrink-0 no-underline sm:w-44">
      <ShardArt shard={shard} width={300} tag />
      <span className="mt-2 block truncate text-sm font-semibold text-ink group-hover:underline" title={shard.display_name}>
        {shard.display_name}
      </span>
      <span className="block truncate text-xs text-muted">
        {shard.creator} · {shard.set_name}
      </span>
    </Link>
  );
}

export function NewsBody({
  body,
  shards,
  showMissing = false,
}: {
  body: string;
  /** Catalog shards by uppercase item code, for [[CODE]] embeds. */
  shards: Map<string, CatalogShard>;
  /** Flag codes that aren't in the catalog (the admin preview); otherwise they're left out. */
  showMissing?: boolean;
}) {
  return (
    <div className="news-body space-y-4 text-[16px] leading-relaxed text-ink">
      {parse(body).map((b, i) => {
        const k = `b${i}`;
        switch (b.kind) {
          case "h":
            return b.level === 1 ? (
              <h2 key={k} className="font-display pt-4 text-2xl font-bold tracking-tight">
                {inline(b.text, k)}
              </h2>
            ) : b.level === 2 ? (
              <h3 key={k} className="font-display pt-3 text-xl font-bold tracking-tight">
                {inline(b.text, k)}
              </h3>
            ) : (
              <h4 key={k} className="pt-2 text-base font-bold">
                {inline(b.text, k)}
              </h4>
            );
          case "p":
            return <p key={k}>{inline(b.text, k)}</p>;
          case "ul":
          case "ol": {
            const List = b.kind;
            return (
              <List key={k} className={`space-y-1.5 pl-6 ${b.kind === "ul" ? "list-disc" : "list-decimal"}`}>
                {b.items.map((t, j) => (
                  <li key={j}>{inline(t, `${k}-${j}`)}</li>
                ))}
              </List>
            );
          }
          case "quote":
            return (
              <blockquote key={k} className="border-l-4 border-accent/40 pl-4 text-muted italic">
                {inline(b.text, k)}
              </blockquote>
            );
          case "hr":
            return <hr key={k} className="border-line" />;
          case "shards": {
            const found = b.codes.map((c) => ({ code: c, shard: shards.get(c) }));
            const missing = found.filter((f) => !f.shard).map((f) => f.code);
            const shown = found.flatMap((f) => (f.shard ? [f.shard] : []));
            if (!shown.length && !(showMissing && missing.length)) return null;
            return (
              <div key={k} className="py-2">
                {shown.length > 0 && (
                  <div className="flex flex-wrap gap-4">
                    {shown.map((s) => (
                      <EmbeddedShard key={s.shard_id} shard={s} />
                    ))}
                  </div>
                )}
                {showMissing && missing.length > 0 && (
                  <p className="mt-2 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">
                    Not in the catalog, so left out: {missing.join(", ")}
                  </p>
                )}
              </div>
            );
          }
        }
      })}
    </div>
  );
}
