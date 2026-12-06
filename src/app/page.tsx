import { CatalogBrowser } from "@/components/CatalogBrowser";
import { getCatalog, groupIntoSets } from "@/lib/catalog";

export default async function CatalogPage() {
  // Runs at build time: the catalog is baked into the static page.
  const shards = await getCatalog();
  const sets = groupIntoSets(shards);
  const designCount = new Set(shards.map((s) => s.design_id)).size;

  return (
    <main className="mx-auto max-w-7xl px-4 pb-8 sm:px-6">
      <section className="pt-10 pb-6">
        <h1 className="text-3xl font-semibold tracking-tight sm:text-4xl">
          Every Displate Shard
        </h1>
        <p className="mt-2 max-w-2xl text-muted">
          {shards.length} shards across {sets.length} sets and {designCount} designs.
          Browse by drop, brand or rarity.
        </p>
      </section>
      <CatalogBrowser sets={sets} />
    </main>
  );
}
