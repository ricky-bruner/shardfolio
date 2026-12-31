import Link from "next/link";
import { UserMenu } from "./UserMenu";

const NAV = [
  { href: "/shards/", label: "Shards" },
  { href: "/editions/", label: "Limited Editions" },
  { href: "/artists/", label: "Artists" },
  { href: "/collection/", label: "My Collection" },
  { href: "/community/", label: "Community" },
  { href: "/market/", label: "Marketplace" },
];

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/95 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-3 px-4 sm:px-6 lg:gap-6">
        <Link href="/" className="flex shrink-0 items-center gap-2 font-semibold tracking-tight">
          <Logo />
          {/* Tablets: the six links need the room, so just the mark. */}
          <span className="font-display text-xl font-extrabold md:max-lg:sr-only">Shardfolio</span>
        </Link>
        <nav className="hidden items-center text-sm md:flex lg:gap-1">
          {NAV.map((n) => (
            <Link
              key={n.href}
              href={n.href}
              className="rounded-full px-2 py-1.5 font-medium lg:px-3 whitespace-nowrap text-ink hover:bg-surface"
            >
              {n.label}
            </Link>
          ))}
        </nav>
        <div className="ml-auto shrink-0">
          <UserMenu />
        </div>
      </div>
    </header>
  );
}

/** A faceted shard shape: our own mark. */
function Logo() {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" aria-hidden="true">
      <defs>
        <linearGradient id="sf-logo" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c5cff" />
          <stop offset="0.55" stopColor="#5b3cf5" />
          <stop offset="1" stopColor="#2f8fd8" />
        </linearGradient>
      </defs>
      <path d="M12 1.5 21 8l-3.4 13H6.4L3 8z" fill="url(#sf-logo)" />
      <path d="M12 1.5 9.2 9.5 12 21l2.8-11.5z" fill="#fff" opacity=".28" />
      <path d="M3 8h18" stroke="#fff" strokeOpacity=".35" strokeWidth="1" />
    </svg>
  );
}
