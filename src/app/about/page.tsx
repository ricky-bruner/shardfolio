import type { Metadata } from "next";
import Link from "next/link";
import { BandStat, PageBand } from "@/components/PageBand";
import { getCatalog, groupIntoSets } from "@/lib/catalog";
import { TIPS } from "@/lib/safety";
import { ContactEmail } from "@/components/LegalPage";
import { contactHref, SUBJECTS } from "@/lib/site";

export const metadata: Metadata = {
  title: "About",
  description:
    "What Shardfolio is, how values are worked out, the kinds of Displate Shard drops, your privacy, and staying safe when you trade.",
};

const SECTIONS = [
  ["what", "What it is"],
  ["features", "What you can do"],
  ["drops", "Kinds of drops"],
  ["values", "How values work"],
  ["privacy", "Your account and privacy"],
  ["safety", "Trading safely"],
  ["affiliation", "Not affiliated with Displate"],
  ["contact", "Get in touch"],
] as const;

const FEATURES: [string, string, string, string][] = [
  ["Browse every shard", "Every shard ever released, set by set, with its item code, rarity and finish.", "/shards/", "Shards"],
  [
    "Look up Limited Editions",
    "Every Limited and Ultra Limited Edition, with its run size, release date, finishes and what’s on sale now.",
    "/editions/",
    "Limited Editions",
  ],
  [
    "Track your collection",
    "Mark what you own and how many, and see each set fill up. Keep favorites, a wishlist and your duplicates in one place. Limited Editions are tracked copy by copy, with number and condition.",
    "/collection/",
    "My Collection",
  ],
  [
    "Trade and sell",
    "Put shards, whole sets and Limited Editions up for trade or sale, and find collectors who have what you’re missing.",
    "/market/",
    "Marketplace",
  ],
  [
    "See what shards sell for",
    "Values from sales collectors report, plus live eBay listings matched to the exact shard or Limited Edition.",
    "/market/#ebay",
    "On eBay",
  ],
  [
    "Write eBay listings",
    "A title, item specifics and description for one shard, a lot or a whole set, ready to paste into eBay.",
    "/market/",
    "Sell or trade a shard",
  ],
  ["Spot the oddities", "Every known misprint and prototype: wrong names, wrong art, wrong boxes and early test pieces.", "/oddities/", "Oddities"],
  [
    "Meet other collectors",
    "Browse collectors’ pages, and dream up sets of your own from Displate artists’ designs.",
    "/community/",
    "Community",
  ],
];

const DROPS: [string, string][] = [
  [
    "Secret Drops",
    "Sticker-sealed blind boxes sold at retail stores. Each series has six designs: three Commons, two Rares and one Ultra Rare, pulled 90%, 8% and 2% of the time. Every box is a gamble, which is what makes the Rares and Ultra Rares chase pieces.",
  ],
  [
    "Limited Drops",
    "Sold as full sets straight from Displate, in very limited numbers. The same designs come in each rarity, with stock getting scarcer as the rarity goes up; they typically sell out within minutes of release. Displate first sold them in its Limited Edition section, but they’re shards, so that’s where they are here. Each rarity counts as its own set.",
  ],
  [
    "Event Exclusives",
    "Only available at a particular event, so once the event ends or sells out, the only way to get one is from another collector.",
  ],
  ["Artist Drops", "Sets made with an individual artist rather than a licensed brand. None are on sale right now."],
];

export default async function AboutPage() {
  const shards = await getCatalog();
  const sets = groupIntoSets(shards);
  const brands = new Set(shards.map((s) => s.creator)).size;

  const h2 = "font-display scroll-mt-24 text-2xl font-bold tracking-tight";
  const body = "mt-3 space-y-3 text-[15px] leading-relaxed text-ink/80";

  return (
    <main>
      <PageBand className="py-6 sm:py-10 md:py-14">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">About</p>
        <h1 className="font-display mt-2 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
          About Shardfolio
        </h1>
        <p className="mt-3 max-w-xl text-white/60">
          A fan-made home for Displate collectors: every Shard and Limited Edition in one place, your
          shards at a glance, and people to trade with for the ones you&rsquo;re missing.
        </p>
        <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-4">
          <BandStat value={shards.length} label="Shards" />
          <BandStat value={sets.length} label="Sets" />
          <BandStat value={brands} label="Brands" />
        </dl>
      </PageBand>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 pt-8 pb-16 sm:px-6 sm:pt-12 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16">
        <nav aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-24">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">On this page</p>
            <ul className="mt-3 space-y-2 text-sm">
              {SECTIONS.map(([id, label]) => (
                <li key={id}>
                  <a href={`#${id}`} className="text-muted hover:text-ink">
                    {label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <div className="max-w-3xl space-y-14">
          <section id="what" className="scroll-mt-24">
            <h2 className={h2}>What it is</h2>
            <div className={body}>
              <p>
                Displate Shards are small collectible metal plates, released in sets: blind boxes in stores,
                limited runs online and exclusives at events. Shardfolio started as a collector&rsquo;s way to
                keep track of them all, and grew into a catalog, a collection tracker and a meeting place for
                trading.
              </p>
              <p>
                It covers Displate&rsquo;s Limited and Ultra Limited Editions too, and the light-up Luminos: full-size
                Displates sold as numbered runs. They have their own page, apart from the shards.
              </p>
              <p>
                It&rsquo;s free, and it never sells anything: deals happen between collectors, on their terms.
              </p>
            </div>
          </section>

          <section id="features" className="scroll-mt-24">
            <h2 className={h2}>What you can do</h2>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {FEATURES.map(([title, text, href, link]) => (
                <li key={title}>
                  <Link
                    href={href}
                    className="group block h-full rounded-xl border border-line bg-surface p-4 hover:border-ink"
                  >
                    <span className="font-semibold">{title}</span>
                    <span className="mt-1 block text-sm text-muted">{text}</span>
                    <span className="mt-2 block text-xs font-semibold text-accent group-hover:underline">{link} ›</span>
                  </Link>
                </li>
              ))}
            </ul>
          </section>

          <section id="drops" className="scroll-mt-24">
            <h2 className={h2}>Kinds of drops</h2>
            <dl className="mt-4 divide-y divide-line rounded-xl border border-line bg-surface">
              {DROPS.map(([name, text]) => (
                <div key={name} className="grid gap-1 p-4 sm:grid-cols-[10rem_minmax(0,1fr)] sm:gap-6">
                  <dt className="font-semibold">{name}</dt>
                  <dd className="text-sm leading-relaxed text-ink/80">{text}</dd>
                </div>
              ))}
            </dl>
            <p className="mt-3 text-sm text-muted">
              Rarity shows on every plate: plain textured metal for Commons, a holo edge for Rares, and gold
              (or chrome) for Ultra Rares.
            </p>
          </section>

          <section id="values" className="scroll-mt-24">
            <h2 className={h2}>How values work</h2>
            <div className={body}>
              <p>
                A shard&rsquo;s value is the median of its last five reported sales, so one odd sale never sets
                the price. Sales are reported by collectors: if you&rsquo;ve sold or bought a shard, or seen one
                sell, report it from the shard&rsquo;s panel and it joins the record.
              </p>
              <p>
                Alongside that, Shardfolio checks eBay for shards listed for sale and matches each listing to
                the exact shard it&rsquo;s selling, by item code where the seller gives one. Shards with only a
                few sales show a note to treat the value as a rough guide.
              </p>
              <p>
                Limited Editions work the same way: report a sale from an edition&rsquo;s page. Only sales between
                collectors count, not buying one new from Displate. Their eBay listings are matched by name and, where the
                seller gives it, the size of the run.
              </p>
            </div>
          </section>

          <section id="privacy" className="scroll-mt-24">
            <h2 className={h2}>Your account and privacy</h2>
            <div className={body}>
              <p>
                You sign in with your email: Shardfolio sends a sign-in link, so there&rsquo;s no password to
                remember or leak. You pick a username, which is how other collectors see you.
              </p>
              <p>
                Your collection can be public or private, from your{" "}
                <Link href="/account/" className="font-medium text-accent hover:underline">
                  account page
                </Link>
                . While it&rsquo;s private, nobody else sees it, or anything you&rsquo;ve offered. Contact handles
                you add are shown only to signed-in collectors.
              </p>
              <p>
                The full details are in the{" "}
                <Link href="/privacy/" className="font-medium text-accent hover:underline">
                  Privacy Policy
                </Link>{" "}
                and{" "}
                <Link href="/terms/" className="font-medium text-accent hover:underline">
                  Terms of Service
                </Link>
                .
              </p>
            </div>
          </section>

          <section id="safety" className="scroll-mt-24">
            <h2 className={h2}>Trading safely</h2>
            <p className="mt-3 text-[15px] text-ink/80">
              Shardfolio puts collectors in touch, but every deal is between you and them. A few things that
              keep collectors safe:
            </p>
            <ol className="mt-5 space-y-4">
              {TIPS.map(([title, text], i) => (
                <li key={title} className="flex gap-3">
                  <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink text-xs font-bold text-white tabular-nums">
                    {i + 1}
                  </span>
                  <div>
                    <p className="font-semibold">{title}</p>
                    <p className="mt-0.5 text-sm leading-relaxed text-muted">{text}</p>
                  </div>
                </li>
              ))}
            </ol>
          </section>

          <section id="affiliation" className="scroll-mt-24">
            <h2 className={h2}>Not affiliated with Displate</h2>
            <div className={body}>
              <p>
                Shardfolio is a fan project. It isn&rsquo;t affiliated with, endorsed by or sponsored by
                Displate. Displate is a trademark of its owner, and the artwork belongs to Displate and the
                respective rights holders. Art is shown straight from Displate&rsquo;s site, never copied here,
                and links back to Displate.
              </p>
            </div>
          </section>

          <section id="contact" className="scroll-mt-24">
            <h2 className={h2}>Get in touch</h2>
            <div className={body}>
              <p>
                Spotted a mistake, a missing shard or a misprint we don&rsquo;t know about? Have an
                idea, or a concern about something on the site? Reach Shardfolio at <ContactEmail />.
              </p>
              <p>
                Shardfolio is run by one collector, so replies can take a few days. Takedown and privacy requests
                are answered first.
              </p>
            </div>
            <ul className="mt-5 grid gap-3 sm:grid-cols-2">
              {(
                [
                  ["Fix a mistake", "A misspelled name, a missing shard, a misprint we don’t know about. Or use “Spot a mistake?” in any shard’s panel.", contactHref(SUBJECTS.catalog, "Shard or set:\n\nWhat's wrong or missing:\n\n")],
                  ["Report a collector", "Scams, fake offers or harassment. Or use “Report this collector” on their page.", contactHref(SUBJECTS.collector, "Collector's username:\n\nWhat happened:\n\n")],
                  ["Privacy request", "A copy of your data, a correction, or deletion.", contactHref(SUBJECTS.privacy, "Your Shardfolio username:\n\nWhat you'd like:\n\n")],
                  ["Copyright or takedown", "Something on the site that uses your work or brand.", contactHref(SUBJECTS.takedown, "What it is, and where it appears on Shardfolio:\n\nHow to reach you:\n\n")],
                ] as const
              ).map(([title, text, href]) => (
                <li key={title}>
                  <a href={href} className="group block h-full rounded-xl border border-line bg-surface p-4 hover:border-ink">
                    <span className="font-semibold">{title}</span>
                    <span className="mt-1 block text-sm text-muted">{text}</span>
                    <span className="mt-2 block text-xs font-semibold text-accent group-hover:underline">Email us ›</span>
                  </a>
                </li>
              ))}
            </ul>
          </section>
        </div>
      </div>
    </main>
  );
}
