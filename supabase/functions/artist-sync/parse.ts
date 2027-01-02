// Reading Displate's public list of verified creators, and their own pages, for
// artist-sync. No imports, so the tests can run it in Node (npm run test:artists).

export type ListedArtist = {
  author_id: number;
  nick: string;
  display_name: string;
  avatar_url: string | null;
  artworks_count: number;
  samples: { id: number; title: string; image_url: string; wide: boolean }[];
  position: number;
};

/** Artists on one page of the list. */
export const PAGE_SIZE = 30;

type Json = Record<string, unknown>;
const obj = (v: unknown): Json => (v && typeof v === "object" ? (v as Json) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const text = (v: unknown, max: number) => (typeof v === "string" ? v.replace(/\s+/g, " ").trim().slice(0, max).trim() : "");
const whole = (v: unknown) => (typeof v === "number" && Number.isInteger(v) && v >= 0 ? v : null);
const PATH = /^[A-Za-z0-9_/.-]+$/;

/**
 * The artists on page `page` and how many there are in all. Past the last page
 * the list is empty. Throws when the page isn't laid out as expected.
 */
export function parseArtistList(html: string, page: number): { total: number; artists: ListedArtist[] } {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error("no page data");
  const data = obj(obj(obj(obj(JSON.parse(m[1])).props).pageProps).data);
  const total = whole(data.totalCount);
  if (!Array.isArray(data.artists) || total === null) throw new Error("no list of artists on the page");

  const artists: ListedArtist[] = [];
  data.artists.forEach((v, i) => {
    const a = obj(v);
    const id = whole(a.authorId);
    const nick = text(a.nick, 81);
    if (!id || !/^[A-Za-z0-9_.-]{1,80}$/.test(nick)) return;
    const avatar = a.avatarCoreUrl;
    artists.push({
      author_id: id,
      nick,
      display_name: text(a.displayName, 160) || nick,
      avatar_url:
        typeof avatar === "string" && PATH.test(avatar)
          ? `https://cdn.displate.com/static.displate.com/avatars/${avatar}`
          : null,
      artworks_count: whole(a.artworksCount) ?? 0,
      samples: list(a.artworks)
        .map(obj)
        .flatMap((w) => {
          // Their externalId is the number in displate.com/displate/<id>.
          const work = whole(w.externalId);
          const image = w.imageCoreUrl;
          if (!work || typeof image !== "string" || !PATH.test(image)) return [];
          const wide = w.orientation === "horizontal";
          return [
            {
              id: work,
              title: text(w.title, 200) || "Untitled",
              image_url: `https://cdn.displate.com/artwork/${wide ? "380x270" : "270x380"}/${image}.jpg`,
              wide,
            },
          ];
        })
        .slice(0, 3),
      position: (page - 1) * PAGE_SIZE + i + 1,
    });
  });
  if (data.artists.length > 0 && artists.length === 0) throw new Error("no readable artists on the page");
  return { total, artists };
}

export type ListedArtwork = {
  displate_id: number;
  title: string;
  image: string;
  wide: boolean;
  textra: boolean;
  position: number;
};

/**
 * The artworks on page `page` of an artist's own page, how many they have in
 * all, whether that's the last page, and the slugs their collections should have. Throws when it isn't laid out as expected.
 */
export function parseArtistPage(html: string, nick: string, page: number): { total: number; last: boolean; artworks: ListedArtwork[]; collections: string[] } {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error("no page data");
  const props = obj(obj(obj(JSON.parse(m[1])).props).pageProps);
  if (text(obj(props.details).nick, 81).toLowerCase() !== nick.toLowerCase()) throw new Error("not that artist's page");
  const meta = obj(props.metadata);
  const total = whole(meta.totalItemsCount);
  const pages = whole(meta.totalPagesCount);
  const limit = whole(meta.limit);
  if (!Array.isArray(props.artworksOwned) || total === null || pages === null || !limit) throw new Error("no artworks on the page");

  const artworks: ListedArtwork[] = [];
  props.artworksOwned.forEach((v, i) => {
    const w = obj(v);
    const id = whole(w.externalId);
    const image = w.imageCoreUrl;
    if (!id || typeof image !== "string" || image.length > 200 || !PATH.test(image)) return;
    artworks.push({
      displate_id: id,
      title: text(w.title, 200) || "Untitled",
      image,
      wide: w.orientation === "horizontal",
      textra: list(w.labels).includes("TEXTRA"),
      position: (page - 1) * limit + i + 1,
    });
  });
  const collections = list(obj(obj(props.details).seoData).collections)
    .map((n) => slugOf(text(n, 200)))
    .filter(Boolean);
  return { total, last: page >= pages, artworks, collections };
}

/** "Sci-Fi Spaceships" to "sci-fi-spaceships", as Displate's addresses have it. */
const slugOf = (name: string) =>
  name
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .slice(0, 160)
    .replace(/^-|-$/g, "");

/** One page of a collection: the numbers of its artworks, in order. Throws as above. */
export function parseCollectionPage(
  html: string,
  nick: string,
  slug: string,
  page: number,
): { name: string; total: number; last: boolean; first_position: number; works: number[] } {
  const m = /<script id="__NEXT_DATA__"[^>]*>([\s\S]*?)<\/script>/.exec(html);
  if (!m) throw new Error("no page data");
  const data = obj(obj(obj(obj(JSON.parse(m[1])).props).pageProps).data);
  if (text(obj(data.author).nick, 81).toLowerCase() !== nick.toLowerCase() || data.slug !== slug) throw new Error("not that collection's page");
  const meta = obj(data.metadata);
  const total = whole(meta.totalItemsCount);
  const pages = whole(meta.totalPagesCount);
  const limit = whole(meta.limit);
  if (!Array.isArray(data.artworks) || total === null || pages === null || !limit) throw new Error("no artworks on the page");
  return {
    name: text(data.name, 200) || slug,
    total,
    last: page >= pages,
    first_position: (page - 1) * limit + 1,
    works: data.artworks.map((w) => whole(obj(w).externalId)).filter((n): n is number => !!n),
  };
}

/** The files in Displate's index of collections that list artists' own (not brands'). */
export function parseCollectionIndex(xml: string): string[] {
  return [...xml.matchAll(/<loc>(https:\/\/sitemaps\.displate\.com\/sitemap-collections-non-licensed\d+\.xml)<\/loc>/g)].map((m) => m[1]);
}

/** [page name, slug] of the collections in one file that belong to these artists. */
export function parseCollectionList(xml: string, nicks: Set<string>): [string, string][] {
  const found: [string, string][] = [];
  for (const m of xml.matchAll(/<loc>https:\/\/displate\.com\/artist\/([^/<]+)\/([a-z0-9-]{1,160})<\/loc>/g)) {
    const nick = m[1].toLowerCase();
    if (nicks.has(nick)) found.push([nick, m[2]]);
  }
  return found;
}
