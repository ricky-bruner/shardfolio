import Link from "next/link";

/** Tabs at the top of a page's band, for sections that share a header link
 *  (Catalog and Oddities; Collectors and Set ideas). */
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
    <nav aria-label={label} className="inline-flex gap-1 rounded-full border border-white/15 bg-white/5 p-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
            t.key === active ? "bg-white text-ink" : "text-white/70 hover:bg-white/10 hover:text-white"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}

const CATALOG_TABS = [
  { key: "shards", href: "/", label: "All shards" },
  { key: "oddities", href: "/oddities/", label: "Oddities" },
] as const;

/** Catalog's two halves: every shard, and the known misprints. */
export function CatalogTabs({ active }: { active: "shards" | "oddities" }) {
  return <BandTabs label="Catalog" tabs={CATALOG_TABS} active={active} />;
}
