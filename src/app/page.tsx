import Link from "next/link";
import { EditionFan, pickEditions } from "@/components/editions/EditionFan";
import { HomeSearch, type SearchEntry } from "@/components/home/HomeSearch";
import { NewEditions } from "@/components/home/NewEditions";
import { HomeNews } from "@/components/news/HomeNews";
import { PageBand } from "@/components/PageBand";
import { pickFeatured, ShardFan } from "@/components/ShardFan";
import { type CatalogSet, dropAnchor, getCatalog, groupIntoSets, unreleased, UNRELEASED_LABEL } from "@/lib/catalog";
import { type Edition, editionName, editionPath, EDITIONS_PATH, getEditions, TIER_LABEL } from "@/lib/editions";
import { getPublishedNews } from "@/lib/news";

/** The front door: Shards one way, Limited Editions the other. */
export default async function HomePage() {
  // Runs at build time: all of it is baked into the static page.
  const [shards, editions, news] = await Promise.all([getCatalog(), getEditions(), getPublishedNews()]);
  const sets = groupIntoSets(shards);
  const released = shards.filter((s) => !unreleased(s));
  const out = sets.filter((s) => !s.unreleased);
  const coming = sets.filter((s) => s.unreleased);
  const drops = new Map(out.map((s) => [s.dropTypeCode, s.dropType]));
  const tiers = (t: Edition["tier"]) => editions.filter((e) => e.tier === t).length;

  return (
    <main>
      <PageBand className="py-8 sm:py-12 md:py-14">
        <h1 className="font-display max-w-5xl text-4xl text-balance leading-[0.98] font-extrabold tracking-tight sm:text-6xl">
          Displate Shards and Limited Editions,{" "}
          <span className="block w-fit bg-gradient-to-r from-[#9fdcff] via-[#c7b4ff] to-[#ffd98a] bg-clip-text text-transparent">
            in one place.
          </span>
        </h1>
        <p className="mt-5 max-w-xl text-base text-white/70 sm:text-lg">
          A fan-made home for collectors: look up any drop, track the shards you own and find people to trade with.
        </p>
        <HomeSearch entries={searchEntries(sets, editions)} />

        <div className="mt-10 grid gap-5 lg:grid-cols-2">
          <Door
            title="Shards"
            text="Small collectible metal plates, released in sets with Commons, Rares and Ultra-Rares."
            count={`${released.length} shards in ${out.length} sets`}
            href="/shards/"
            action="Browse Shards"
            art={<ShardFan shards={pickFeatured(released, 3, true)} className="h-56 sm:h-72" cardClass="w-28 sm:w-36" />}
          >
            {[...drops].map(([code, name]) => (
              <Link key={code} href={`/shards/#${dropAnchor(name)}`} className="hover:text-white hover:underline">
                {name}s
              </Link>
            ))}
            {coming.map((s) => (
              <Link key={s.slug} href={`/sets/${s.slug}/`} className="hover:text-white hover:underline">
                {UNRELEASED_LABEL[s.unreleased!]}: {s.name}
              </Link>
            ))}
          </Door>
          <Door
            title="Limited Editions"
            text="Full-size Displates sold as numbered runs, with special finishes like 3D print, foil and glow in the dark."
            count={`${tiers("standard")} Limited, ${tiers("ultra")} Ultra Limited and ${tiers("lumino")} Lumino`}
            href={EDITIONS_PATH}
            action="Browse Limited Editions"
            art={<EditionFan editions={pickEditions(editions)} className="h-56 sm:h-72" />}
          />
        </div>
      </PageBand>

      <NewEditions editions={editions.slice(0, 5)} />
      <HomeNews posts={news} />
    </main>
  );
}

function Door({
  title,
  text,
  count,
  href,
  action,
  art,
  children,
}: {
  title: string;
  text: string;
  count: string;
  href: string;
  action: string;
  art: React.ReactNode;
  children?: React.ReactNode;
}) {
  return (
    <section className="flex flex-col overflow-hidden rounded-3xl border border-white/12 bg-white/5">
      <div className="px-4 pt-5">{art}</div>
      <div className="flex flex-1 flex-col p-5 pt-3 sm:p-7 sm:pt-4">
        <h2 className="font-display text-3xl font-extrabold tracking-tight">{title}</h2>
        <p className="mt-2 text-white/70">{text}</p>
        <p className="mt-2 text-sm font-semibold text-white/90">{count}</p>
        <div className="mt-auto flex flex-wrap items-center gap-x-5 gap-y-3 pt-5 text-sm font-medium text-white/60">
          <Link
            href={href}
            className="inline-flex h-11 items-center rounded-full bg-white px-6 text-base font-semibold text-ink hover:bg-white/90"
          >
            {action}
          </Link>
          {children}
        </div>
      </div>
    </section>
  );
}

/** Sets, then designs (any rarity finds them), then editions. */
function searchEntries(sets: CatalogSet[], editions: Edition[]): SearchEntry[] {
  return [
    ...sets.map(
      (s): SearchEntry => ({ kind: "shard", name: s.name, note: `${s.creator} · Set`, href: `/sets/${s.slug}/` }),
    ),
    ...sets.flatMap((s) =>
      [...Map.groupBy(s.shards, (x) => x.design_id).values()].map(
        (same): SearchEntry => ({
          kind: "shard",
          name: same[0].display_name,
          note: `${s.creator} · ${s.name}`,
          href: `/sets/${s.slug}/#${same[0].item_code}`,
          codes: same.map((x) => x.item_code).join(" "),
        }),
      ),
    ),
    ...editions.map(
      (e): SearchEntry => ({
        kind: "edition",
        name: editionName(e),
        note: `${e.maker_name} · ${TIER_LABEL[e.tier]}`,
        href: editionPath(e.displate_id),
      }),
    ),
  ];
}
