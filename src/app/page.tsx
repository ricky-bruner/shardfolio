import Link from "next/link";
import { CatalogBrowser } from "@/components/CatalogBrowser";
import { Tip } from "@/components/guides/Tip";
import { CatalogTabs } from "@/components/BandTabs";
import { HomeNews } from "@/components/news/HomeNews";
import { BandStat, PageBand } from "@/components/PageBand";
import { pickFeatured, ShardFan } from "@/components/ShardFan";
import { getCatalog, groupIntoSets, unreleased } from "@/lib/catalog";
import { getPublishedNews } from "@/lib/news";

export default async function CatalogPage() {
  // Runs at build time: the catalog is baked into the static page.
  const [shards, news] = await Promise.all([getCatalog(), getPublishedNews()]);
  const sets = groupIntoSets(shards);
  // Headline numbers and the showcase count only what's actually out.
  const released = shards.filter((s) => !unreleased(s));
  const designCount = new Set(released.map((s) => s.design_id)).size;
  const brandCount = new Set(released.map((s) => s.creator)).size;
  const showcase = pickFeatured(released, 5, true);

  return (
    <main>
      {/* ---------- Showcase band ---------- */}
      <PageBand className="grid items-center gap-8 py-8 sm:gap-10 sm:py-14 md:grid-cols-[1.05fr_1fr] md:py-20">
        <div>
          <CatalogTabs active="shards" />
          <p className="mt-5 text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff] sm:mt-8">
            The fan-made Shard catalog
          </p>
          <h1 className="font-display mt-4 text-5xl leading-[0.95] font-extrabold tracking-tight sm:text-6xl">
            Every Displate Shard,
            <br />
            <span className="bg-gradient-to-r from-[#9fdcff] via-[#c7b4ff] to-[#ffd98a] bg-clip-text text-transparent">
              in one place.
            </span>
          </h1>
          <p className="mt-5 max-w-lg text-base text-white/70 sm:text-lg">
            Browse every drop by brand and rarity, mark what you own and see
            how close you are to finishing each set.
          </p>
          <dl className="mt-8 flex flex-wrap gap-x-8 gap-y-4">
            <BandStat value={released.length} label="Shards" />
            <BandStat value={sets.filter((s) => !s.unreleased).length} label="Sets" />
            <BandStat value={designCount} label="Designs" />
            <BandStat value={brandCount} label="Brands" />
          </dl>
          <div className="mt-8 flex flex-wrap gap-3">
            <a
              href="#catalog"
              className="inline-flex h-11 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90"
            >
              Browse the catalog
            </a>
            <Link
              href="/collection/"
              className="inline-flex h-11 items-center rounded-full border border-white/25 px-6 font-semibold text-white hover:border-white/60 hover:bg-white/5"
            >
              Track your collection
            </Link>
          </div>
        </div>

        <ShardFan
          shards={showcase}
          className="mx-auto hidden h-80 w-full max-w-md sm:block md:h-96"
        />
      </PageBand>

      <HomeNews posts={news} />

      <div id="catalog" className="mx-auto max-w-7xl scroll-mt-14 px-4 pb-12 sm:px-6">
        <Tip id="tip-tile-controls" title="Mark what you own right here" className="mt-4">
          Press <strong>+ Own</strong> on each shard you have, then <strong>+</strong> and <strong>−</strong> to count
          duplicates. The heart makes a favorite and the list button adds it to your wishlist. Click the art for
          values, eBay listings and who has one on offer.
        </Tip>
        <Tip id="tip-shard-panel" title="Click any shard for more" signedIn={false} className="mt-4">
          Each shard&rsquo;s art opens its values, eBay listings and the collectors offering it.{" "}
          <Link href="/signin/" className="font-medium text-accent hover:underline">
            Sign in
          </Link>{" "}
          to mark what you own and track every set.
        </Tip>
        <CatalogBrowser sets={sets} />
      </div>
    </main>
  );
}
