import type { Metadata } from "next";
import { CatalogTabs } from "@/components/BandTabs";
import { MisprintTile } from "@/components/Misprints";
import { BandStat, PageBand } from "@/components/PageBand";
import { getCatalog, groupIntoSets, type CatalogShard, type Misprint } from "@/lib/catalog";

export const metadata: Metadata = {
  title: "Oddities",
  description: "Every known Displate Shard misprint: wrong names, wrong art and wrong boxes.",
};

export default async function OdditiesPage() {
  const shards = await getCatalog();
  // Catalog order (by set, then design), so related misprints sit together.
  const order = new Map(
    groupIntoSets(shards).flatMap((set) => set.shards).map((s, i) => [s.shard_id, i]),
  );
  const all = shards
    .flatMap((s) => s.misprints.map((m) => ({ m, s })))
    .sort((a, b) => (order.get(a.s.shard_id) ?? 0) - (order.get(b.s.shard_id) ?? 0));
  const plate = all.filter((x) => x.m.kind === "shard");
  const box = all.filter((x) => x.m.kind === "box");

  return (
    <main>
      <PageBand className="py-6 sm:py-10 md:py-14">
        <CatalogTabs active="oddities" />
        <p className="mt-6 text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">Known misprints</p>
        <h1 className="font-display mt-2 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
          Oddities
        </h1>
        <p className="mt-3 max-w-xl text-white/60">
          Shards that came out wrong: a misspelled name on the plate, or the wrong art on the box.
          Mark the ones you own; they&apos;re kept apart from your set progress.
        </p>
        <dl className="mt-7 flex flex-wrap gap-x-8 gap-y-4">
          <BandStat value={plate.length} label="Shard misprints" />
          <BandStat value={box.length} label="Box misprints" />
        </dl>
      </PageBand>

      <div className="mx-auto max-w-7xl space-y-14 px-4 pt-5 pb-12 sm:pt-10 sm:px-6">
        {all.length === 0 && (
          <p className="py-16 text-center text-muted">No misprints recorded yet.</p>
        )}
        <Group title="Shard misprints" note="The plate itself is wrong." items={plate} />
        <Group title="Box misprints" note="The plate is right; the box shows something else." items={box} />
      </div>
    </main>
  );
}

function Group({
  title,
  note,
  items,
}: {
  title: string;
  note: string;
  items: { m: Misprint; s: CatalogShard }[];
}) {
  if (!items.length) return null;
  return (
    <section>
      <h2 className="font-display text-2xl font-bold tracking-tight">{title}</h2>
      <p className="mt-1 text-sm text-muted">{note}</p>
      <div className="mt-6 tile-grid grid grid-cols-3 gap-x-3 gap-y-6 sm:gap-x-5 sm:gap-y-10 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6">
        {items.map(({ m, s }) => (
          <MisprintTile key={m.id} misprint={m} shard={s} showSet />
        ))}
      </div>
    </section>
  );
}
