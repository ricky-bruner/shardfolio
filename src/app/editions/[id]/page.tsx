import type { Metadata, ResolvingMetadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { RecordLine } from "@/components/ai/RecordLine";
import { EditionPageControls } from "@/components/editions/EditionControls";
import { EditionArt } from "@/components/editions/EditionArt";
import { EditionEbay } from "@/components/editions/EditionEbay";
import { EditionMarket } from "@/components/editions/EditionMarket";
import { EditionOffers } from "@/components/editions/EditionOffers";
import { EditionReleased, EditionSale } from "@/components/editions/EditionSale";
import { EditionTile } from "@/components/editions/EditionTile";
import { Tip } from "@/components/guides/Tip";
import { PageBand } from "@/components/PageBand";
import { displateArtistUrl } from "@/lib/artists";
import {
  displateEditionUrl,
  type Edition,
  editionDate,
  editionName,
  editionPreview,
  editionPrice,
  editionRun,
  EDITIONS_PATH,
  editionSize,
  getEditions,
  TIER_LABEL,
  TIER_SHORT,
  TIER_TAG,
} from "@/lib/editions";
import { shareMetadata } from "@/lib/share";

// Static export: one page per edition, made at build time. edition-sync
// rebuilds the site when it adds new ones.
export const dynamicParams = false;

// The export needs at least one page here, so with no editions yet this makes
// a stand-in that is only ever a "not found".
const NO_EDITIONS = "none-yet";

export async function generateStaticParams() {
  const editions = await getEditions();
  return editions.length ? editions.map((e) => ({ id: String(e.displate_id) })) : [{ id: NO_EDITIONS }];
}

export async function generateMetadata(props: PageProps<"/editions/[id]">, parent: ResolvingMetadata): Promise<Metadata> {
  const { id } = await props.params;
  const e = (await getEditions()).find((x) => String(x.displate_id) === id);
  if (!e) return {};
  return shareMetadata(
    `${editionName(e)} · ${e.maker_name}`,
    `Displate ${TIER_LABEL[e.tier]}, ${editionRun(e)}, ${e.status === "upcoming" || e.status === "early" ? "out" : "released"} ${editionDate(e.released_at, e.released_to)}.`,
    editionPreview(e),
    (await parent).openGraph?.images,
  );
}

export default async function EditionPage(props: PageProps<"/editions/[id]">) {
  const { id } = await props.params;
  const editions = await getEditions();
  const e = editions.find((x) => String(x.displate_id) === id);
  if (!e) notFound();

  const name = editionName(e);
  const series = e.series_id
    ? editions
        .filter((x) => x.series_id === e.series_id && x !== e)
        .sort((a, b) => (a.series_no ?? 99) - (b.series_no ?? 99))
    : [];
  const more = editions.filter((x) => x.maker_name === e.maker_name && x !== e && !series.includes(x)).slice(0, 5);
  const facts: [string, React.ReactNode][] = [
    ["Tier", TIER_LABEL[e.tier]],
    ["Run", e.run_size ? `${e.run_size.toLocaleString("en-US")} numbered copies` : "Numbered, but Displate didn't publish how many"],
    ["Release date", <EditionReleased key="released" editions={[e]} />],
    ["Sold at", e.event && `${e.event[0].toUpperCase()}${e.event.slice(1)}, not online`],
    ["Size", editionSize(e)],
    ["Store price", editionPrice(e)],
    ["Series", e.series && (e.series_no ? `${e.series.name}, no. ${e.series_no}` : e.series.name)],
  ];

  return (
    <main>
      <PageBand className="py-6 sm:py-10">
        <Link href={EDITIONS_PATH} className="text-sm font-medium text-white/60 hover:text-white">
          ← Limited Editions
        </Link>
        <div className="mt-5 grid gap-8 md:grid-cols-[minmax(0,24rem)_1fr] md:gap-12">
          <EditionArt edition={e} />
          <div className="min-w-0 self-center">
            <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">
              {!e.licensed && e.maker_nick ? (
                <a href={displateArtistUrl(e.maker_nick)} target="_blank" rel="noopener noreferrer" className="hover:underline">
                  {e.maker_name} ↗
                </a>
              ) : (
                e.maker_name
              )}
            </p>
            <h1 className="font-display mt-3 text-4xl leading-[1] font-extrabold tracking-tight sm:text-5xl">
              {name}{" "}
              {/* As on the cards; the Tier row below says it in full. Raised from the
                  baseline so it centers on the name's capitals. */}
              <span
                aria-hidden="true"
                title={TIER_LABEL[e.tier]}
                className="rarity-tag !static ml-1 inline-block align-[0.39em] font-sans !text-base !leading-[1.2] !tracking-normal outline outline-1 outline-white/30 sm:align-[0.53em] sm:!text-lg sm:!leading-[1.2]"
                data-rarity={TIER_TAG[e.tier]}
              >
                {TIER_SHORT[e.tier]}
              </span>
            </h1>
            <div className="mt-5">
              <EditionSale editions={[e]} />
            </div>
            <dl className="mt-6 grid max-w-lg grid-cols-[auto_1fr] gap-x-6 gap-y-2 text-sm">
              {facts
                .filter(([, v]) => v)
                .map(([k, v]) => (
                  <div key={k} className="contents">
                    <dt className="text-white/50">{k}</dt>
                    <dd>{v}</dd>
                  </div>
                ))}
            </dl>
            {e.features.length > 0 && (
              <>
                <h2 className="mt-6 text-sm text-white/50">Special finishes and details</h2>
                <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">
                  {e.features.map((f) => (
                    <li key={f}>{f}</li>
                  ))}
                </ul>
              </>
            )}
            <RecordLine displateId={e.displate_id} dark className="mt-6 max-w-lg" />
            <div className="mt-8 flex flex-wrap gap-3">
              {!e.page_gone && (
                <a
                  href={displateEditionUrl(e.displate_id)}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="inline-flex h-11 items-center rounded-full bg-white px-6 font-semibold text-ink hover:bg-white/90"
                >
                  See it on Displate ↗
                </a>
              )}
              <EditionPageControls edition={e} />
            </div>
            {e.page_gone && (
              <p className="mt-4 max-w-lg text-sm text-white/60">
                {e.tier === "lumino"
                  ? "Displate no longer makes Luminos, but collectors still own and trade them."
                  : "Displate no longer has a page for this one, but collectors still own and trade it."}
              </p>
            )}
          </div>
        </div>
      </PageBand>
      <div className="mx-auto max-w-7xl space-y-10 px-4 pt-6 pb-12 sm:px-6 sm:pt-10">
        <Tip id="tip-edition-page" title="Have this one, or want it?" signedIn={false}>
          <Link href="/signin/" className="font-medium text-accent hover:underline">
            Sign in
          </Link>{" "}
          to keep track of your copy&rsquo;s number and condition, add it to your wishlist, or offer it for trade or sale.
        </Tip>
        <div className="grid items-start gap-10 lg:grid-cols-2">
          <EditionMarket edition={e} />
          <div className="space-y-10">
            <EditionOffers edition={e} />
            <EditionEbay id={e.displate_id} />
          </div>
        </div>
        <Row title={`More from ${e.series?.name ?? "this series"}`} editions={series} />
        <Row title={`More from ${e.maker_name}`} editions={more} />
      </div>
    </main>
  );
}

function Row({ title, editions }: { title: string; editions: Edition[] }) {
  if (editions.length === 0) return null;
  return (
    <section>
      <h2 className="font-display text-2xl font-bold tracking-tight">{title}</h2>
      <div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-5 lg:grid-cols-5">
        {editions.map((x) => (
          <EditionTile key={x.displate_id} edition={x} />
        ))}
      </div>
    </section>
  );
}
