import { useId } from "react";
import type { Artist } from "@/lib/artists";

/** A scalloped edge, like a notary's seal. */
const EDGE = (() => {
  const n = 20;
  const at = (i: number, r: number) => {
    const a = (i * Math.PI) / n;
    return `${(50 + r * Math.sin(a)).toFixed(2)} ${(50 - r * Math.cos(a)).toFixed(2)}`;
  };
  let d = `M${at(0, 44)}`;
  for (let i = 1; i < n * 2; i += 2) d += `Q${at(i, 53)} ${at(i + 1, 44)}`;
  return `${d}Z`;
})();

/** The AI Free seal: gold, with a light passing over it now and then. */
export function AiFreeSeal({ className = "" }: { className?: string }) {
  const id = useId();
  return (
    <svg viewBox="0 0 100 100" role="img" aria-label="AI Free" className={className}>
      <defs>
        <linearGradient id={`${id}gold`} x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#fff3c4" />
          <stop offset="0.3" stopColor="#e9b949" />
          <stop offset="0.5" stopColor="#fff0b3" />
          <stop offset="0.7" stopColor="#d99a22" />
          <stop offset="1" stopColor="#f9dc84" />
        </linearGradient>
        <linearGradient id={`${id}light`}>
          <stop offset="0" stopColor="#fff" stopOpacity="0" />
          <stop offset="0.5" stopColor="#fff" stopOpacity="0.75" />
          <stop offset="1" stopColor="#fff" stopOpacity="0" />
        </linearGradient>
        <clipPath id={`${id}edge`}>
          <path d={EDGE} />
        </clipPath>
      </defs>
      <path d={EDGE} fill={`url(#${id}gold)`} />
      <circle cx="50" cy="50" r="36" fill="#17151c" />
      <circle cx="50" cy="50" r="33" fill="none" stroke={`url(#${id}gold)`} strokeWidth="1" />
      <g fill={`url(#${id}gold)`} textAnchor="middle" className="font-display" fontWeight="800">
        <text x="50" y="52" fontSize="27">
          AI
        </text>
        <text x="50.75" y="68" fontSize="14" letterSpacing="1.5">
          FREE
        </text>
      </g>
      <g clipPath={`url(#${id}edge)`}>
        <rect className="seal-light" x="-45" y="-20" width="34" height="140" fill={`url(#${id}light)`} />
      </g>
    </svg>
  );
}

/** The same on a card or in a line of text. */
export function AiFreeTag({ className = "" }: { className?: string }) {
  return (
    <span
      className={`inline-flex h-5 shrink-0 items-center rounded-full bg-[linear-gradient(115deg,#fbe7a1,#e3ae3c_45%,#fff0b3_60%,#dca02c)] px-2 text-[11px] leading-none font-bold whitespace-nowrap text-ink ${className}`}
    >
      AI Free
    </span>
  );
}

/** On the artist's page: the seal, and whose word it is. */
export function AiFreePanel({ artist }: { artist: Artist }) {
  if (!artist.ai_free) return null;
  const since =
    artist.ai_free_since &&
    new Date(artist.ai_free_since).toLocaleDateString("en-US", { month: "long", year: "numeric" });
  return (
    <div className="mt-7 flex max-w-xl items-center gap-4 rounded-2xl border border-[#e9b949]/35 bg-white/5 p-4 sm:gap-5">
      <AiFreeSeal className="size-20 shrink-0 sm:size-24" />
      <div className="min-w-0">
        <p className="font-semibold break-words sm:text-lg">
          {artist.ai_free === "artist"
            ? `${artist.display_name} says they don’t use AI in any of their work.`
            : `Shardfolio gave ${artist.display_name} the AI Free seal.`}
        </p>
        <p className="mt-1 text-sm text-white/60">
          {artist.ai_free === "artist"
            ? "In their own words, from an account we’ve checked is theirs"
            : "We know how they work, and they don’t use AI"}
          {since ? `. Since ${since}.` : "."}
        </p>
      </div>
    </div>
  );
}
