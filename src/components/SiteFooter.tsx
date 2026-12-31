import Link from "next/link";
import { AI_RECORDS_OPEN, CONTACT_EMAIL } from "@/lib/site";

const COLUMNS: [string, [string, string][]][] = [
  [
    "Explore",
    [
      ["Shards", "/shards/"],
      ["Limited Editions", "/editions/"],
      ["Oddities", "/oddities/"],
      ["Artists", "/artists/"],
      ["Community", "/community/"],
      ["Set ideas", "/ideas/"],
      ["News", "/community/news/"],
      ...(AI_RECORDS_OPEN ? [["AI art records", "/ai-art/"] as [string, string]] : []),
    ],
  ],
  [
    "Collect and trade",
    [
      ["My Collection", "/collection/"],
      ["Marketplace", "/market/"],
      ["On eBay", "/market/#ebay"],
      ["Your account", "/account/"],
    ],
  ],
  [
    "About",
    [
      ["About Shardfolio", "/about/"],
      ["Kinds of drops", "/about/#drops"],
      ["How values work", "/about/#values"],
      ["Trading safely", "/about/#safety"],
      ["Privacy Policy", "/privacy/"],
      ["Terms of Service", "/terms/"],
    ],
  ],
];

export function SiteFooter() {
  return (
    <footer className="mt-16 bg-night text-white/60">
      <div className="mx-auto max-w-7xl px-4 pt-12 pb-8 sm:px-6">
        <div className="grid grid-cols-2 gap-x-6 gap-y-8 sm:gap-10 lg:grid-cols-[1.4fr_1fr_1fr_1fr]">
          <div className="col-span-2 max-w-sm lg:col-span-1">
            <Link href="/" className="font-display text-2xl font-extrabold text-white">
              Shardfolio
            </Link>
            <p className="mt-2 text-sm leading-relaxed">
              A fan-made home for Displate Shards and Limited Editions. Track your sets, see what shards sell
              for, and trade with other collectors.
            </p>
            <Link
              href="/about/"
              className="mt-4 inline-flex h-8 items-center rounded-full border border-white/20 px-3.5 text-sm font-medium text-white/90 hover:border-white/60 hover:bg-white/5"
            >
              About Shardfolio
            </Link>
          </div>
          {COLUMNS.map(([title, links]) => (
            <nav key={title} aria-label={title}>
              <p className="text-xs font-semibold uppercase tracking-[0.14em] text-white/60">{title}</p>
              <ul className="mt-3 space-y-2 text-sm">
                {links.map(([label, href]) => (
                  <li key={href}>
                    <Link href={href} className="hover:text-white">
                      {label}
                    </Link>
                  </li>
                ))}
              </ul>
            </nav>
          ))}
        </div>

        <div className="mt-10 flex flex-col gap-3 border-t border-white/10 pt-6 sm:flex-row sm:items-start sm:justify-between sm:gap-10">
          <p className="flex shrink-0 flex-wrap gap-x-3 gap-y-1 text-xs text-white/45">
            <span>© {new Date().getFullYear()} Shardfolio · A fan project</span>
            <Link href="/privacy/" className="hover:text-white">
              Privacy
            </Link>
            <Link href="/terms/" className="hover:text-white">
              Terms
            </Link>
            {CONTACT_EMAIL && (
              <a href={`mailto:${CONTACT_EMAIL}`} className="hover:text-white">
                Contact
              </a>
            )}
          </p>
          <p className="max-w-2xl text-xs leading-relaxed text-white/45 sm:text-right">
            Shardfolio is a fan-made collector&apos;s tool. It is not affiliated with, endorsed by or sponsored by
            Displate. Displate is a trademark of its owner; artwork shown belongs to Displate and the respective
            rights holders and is linked from Displate&apos;s site.
          </p>
        </div>
      </div>
    </footer>
  );
}
