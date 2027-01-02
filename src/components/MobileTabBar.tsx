"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, useSyncExternalStore } from "react";

/** What Browse holds, and where each starts. Oddities and sets sit under Shards. */
const BROWSE: [RegExp, string][] = [
  [/^\/(shards|sets|oddities)\//, "/shards/"],
  [/^\/editions\//, "/editions/"],
  [/^\/artists\//, "/artists/"],
];
const browsing = (path: string) => BROWSE.find(([r]) => r.test(path))?.[1];

const LAST = "browse-last";
const readLast = () => {
  try {
    const last = sessionStorage.getItem(LAST);
    return BROWSE.some(([, home]) => home === last) ? last! : "/shards/";
  } catch {
    return "/shards/";
  }
};
const never = () => () => {};

/** Where Browse goes: back to whichever of them was open last, this visit. */
function useBrowseHome(path: string): string {
  const here = browsing(path);
  const last = useSyncExternalStore(never, readLast, () => "/shards/");
  useEffect(() => {
    if (!here) return;
    try {
      sessionStorage.setItem(LAST, here);
    } catch {
      // Storage is off: Browse opens Shards.
    }
  }, [here]);
  return here ?? last;
}

/** Which tab a page belongs to: Set ideas and collector pages are under Community. */
const TABS: {
  href: string;
  label: string;
  icon: () => React.ReactNode;
  match: (p: string) => boolean;
}[] = [
  { href: "/shards/", label: "Browse", icon: BrowseIcon, match: (p: string) => !!browsing(p) },
  { href: "/collection/", label: "My Collection", icon: CollectionIcon, match: (p: string) => p.startsWith("/collection/") },
  {
    href: "/community/",
    label: "Community",
    icon: CommunityIcon,
    match: (p: string) => /^\/(community|ideas|plates|collector)\//.test(p),
  },
  { href: "/market/", label: "Marketplace", icon: MarketIcon, match: (p: string) => p.startsWith("/market/") },
];

/** Phones and small tablets: the site's sections along the bottom of the screen, where
 *  thumbs reach. Desktop keeps the links in the header. */
export function MobileTabBar() {
  const raw = usePathname() ?? "/";
  const path = raw.endsWith("/") ? raw : `${raw}/`;
  const browseHome = useBrowseHome(path);
  return (
    <nav
      aria-label="Sections"
      className="fixed inset-x-0 bottom-0 z-30 border-t border-line bg-paper/92 pb-[env(safe-area-inset-bottom)] backdrop-blur md:hidden"
    >
      <ul className="grid grid-cols-4">
        {TABS.map((t) => {
          const on = t.match(path);
          return (
            <li key={t.href}>
              <Link
                href={t.label === "Browse" ? browseHome : t.href}
                aria-current={on ? "page" : undefined}
                className={`flex h-14 flex-col items-center justify-center gap-0.5 text-[11px] font-medium min-[375px]:text-xs ${
                  on ? "text-accent" : "text-muted hover:text-ink"
                }`}
              >
                <t.icon />
                {t.label}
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
function BrowseIcon() {
  return (
    <Svg>
      <rect x="4" y="4" width="6.5" height="7" rx="1.2" />
      <rect x="13.5" y="4" width="6.5" height="7" rx="1.2" />
      <rect x="4" y="13" width="6.5" height="7" rx="1.2" />
      <rect x="13.5" y="13" width="6.5" height="7" rx="1.2" />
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
