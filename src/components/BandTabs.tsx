import Link from "next/link";

/** Tabs at the top of a page's band, for sections that share a header link
 *  (Shards and Oddities; Collectors and Set ideas). */
export function BandTabs({
  label,
  tabs,
  active,
}: {
  label: string;
  tabs: readonly { key: string; href: string; label: string }[];
  active: string;
}) {
  return (
    <nav aria-label={label} className="flex w-fit max-w-full overflow-x-auto rounded-full max-md:mx-auto border border-white/15 bg-white/5 p-1 [scrollbar-width:none] sm:gap-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`shrink-0 rounded-full px-2 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors min-[375px]:px-2.5 sm:px-4 sm:text-sm ${
            t.key === active ? "bg-white text-ink" : "text-white/70 hover:bg-white/10 hover:text-white"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

const SHARDS_TABS = [
  { key: "shards", href: "/shards/", label: "All shards" },
  { key: "oddities", href: "/oddities/", label: "Oddities" },
] as const;

/** Shards' two halves: every shard, and the known misprints and prototypes. Phones have
 *  them in the Browse switch. */
export function ShardsTabs({ active }: { active: "shards" | "oddities" }) {
  return (
    <>
      <BrowseTabs active={active} />
      <div className="max-md:hidden">
        <BandTabs label="Shards" tabs={SHARDS_TABS} active={active} />
      </div>
    </>
  );
}

const BROWSE_TABS = [
  { key: "shards", href: "/shards/", label: "Shards" },
  { key: "editions", href: "/editions/", label: "Limited Editions" },
  { key: "artists", href: "/artists/", label: "Artists" },
  { key: "oddities", href: "/oddities/", label: "Oddities" },
] as const;

/** Phones: what's behind the tab bar's Browse. Wider screens have these in the header. */
export function BrowseTabs({ active }: { active: (typeof BROWSE_TABS)[number]["key"] }) {
  return (
    <div className="md:hidden">
      <BandTabs label="Browse" tabs={BROWSE_TABS} active={active} />
    </div>
  );
}
