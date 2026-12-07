import Link from "next/link";
import { UserMenu } from "./UserMenu";

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-20 border-b border-line bg-paper/85 backdrop-blur">
      <div className="mx-auto flex h-14 max-w-7xl items-center gap-6 px-4 sm:px-6">
        <Link href="/" className="flex items-center gap-2 font-semibold tracking-tight">
          <Logo />
          <span className="text-lg">Shardfolio</span>
        </Link>
        <nav className="flex items-center gap-1 text-sm">
          <Link
            href="/"
            className="rounded-full px-3 py-1.5 font-medium text-ink hover:bg-surface"
          >
            Catalog
          </Link>
          <Link
            href="/collection/"
            className="rounded-full px-3 py-1.5 font-medium text-ink hover:bg-surface"
          >
            My Collection
          </Link>
        </nav>
        <div className="ml-auto">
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
