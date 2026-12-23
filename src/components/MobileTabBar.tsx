"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

/** Which tab a page belongs to: sets and Oddities sit under Shards, Set ideas and
 *  collector pages under Community. */
const TABS: {
  href: string;
  label: string;
  /** Said in full to screen readers. */
  name?: string;
  icon: () => React.ReactNode;
  match: (p: string) => boolean;
}[] = [
  { href: "/shards/", label: "Shards", icon: ShardsIcon, match: (p: string) => /^\/(shards|sets|oddities)\//.test(p) },
  // As tagged on the art: "Limited Editions" doesn't fit.
  { href: "/editions/", label: "LE & ULE", name: "Limited Editions", icon: EditionsIcon, match: (p: string) => p.startsWith("/editions/") },
  { href: "/collection/", label: "Collection", icon: CollectionIcon, match: (p: string) => p.startsWith("/collection/") },
  {
    href: "/community/",
    label: "Community",
    icon: CommunityIcon,
    match: (p: string) => /^\/(community|ideas|plates|collector)\//.test(p),
  },
  { href: "/market/", label: "Market", icon: MarketIcon, match: (p: string) => p.startsWith("/market/") },
];

/** Phones only: the site's sections along the bottom of the screen, where
 *  thumbs reach. Desktop keeps the links in the header. */
export function MobileTabBar() {
  const raw = usePathname() ?? "/";
  const path = raw.endsWith("/") ? raw : `${raw}/`;
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/92 pb-[env(safe-area-inset-bottom)] backdrop-blur sm:hidden"
    >
      <ul className="grid grid-cols-5">
        {TABS.map((t) => {
          const on = t.match(path);
          return (
            <li key={t.href}>
              <Link
                href={t.href}
                aria-current={on ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium ${
                  on ? "text-accent" : "text-muted hover:text-ink"
                }`}
              >
                <t.icon />
                {t.name ? (
                  <>
                    <span aria-hidden="true">{t.label}</span>
                    <span className="sr-only">{t.name}</span>
                  </>
                ) : (
                  t.label
                )}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function Svg({ children }: { children: React.ReactNode }) {
  return (
    <svg
      width="22"
      height="22"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden="true"
    >
      {children}
    </svg>
  );
}

/** A grid of plates. */
function ShardsIcon() {
  return (
    <Svg>
      <rect x="4" y="4" width="6.5" height="7" rx="1.2" />
      <rect x="13.5" y="4" width="6.5" height="7" rx="1.2" />
      <rect x="4" y="13" width="6.5" height="7" rx="1.2" />
      <rect x="13.5" y="13" width="6.5" height="7" rx="1.2" />
    </Svg>
  );
}

/** One framed plate with a numbered tag. */
function EditionsIcon() {
  return (
    <Svg>
      <rect x="5.5" y="3.5" width="13" height="17" rx="1.5" />
      <path d="M9 16.5h6M12 7.2l1.1 2.2 2.4.35-1.75 1.7.4 2.4L12 12.7l-2.15 1.15.4-2.4-1.75-1.7 2.4-.35z" />
    </Svg>
  );
}

/** A stack of cards. */
function CollectionIcon() {
  return (
    <Svg>
      <rect x="7" y="3.5" width="11" height="15" rx="1.5" />
      <path d="M4.5 7v12a1.5 1.5 0 0 0 1.5 1.5h9" />
    </Svg>
  );
}

/** Two people. */
function CommunityIcon() {
  return (
    <Svg>
      <circle cx="9" cy="8" r="3.2" />
      <path d="M3.5 19.5c.6-3 2.8-4.8 5.5-4.8s4.9 1.8 5.5 4.8" />
      <circle cx="16.5" cy="9" r="2.5" />
      <path d="M16.5 14.4c2.1.2 3.6 1.7 4 4.1" />
    </Svg>
  );
}

/** A price tag. */
function MarketIcon() {
  return (
    <Svg>
      <path d="M3.5 12.2V4.8a1.3 1.3 0 0 1 1.3-1.3h7.4l8.3 8.3a1.3 1.3 0 0 1 0 1.8l-7.4 7.4a1.3 1.3 0 0 1-1.8 0z" />
      <circle cx="8" cy="8" r="1.3" />
    </Svg>
  );
}
