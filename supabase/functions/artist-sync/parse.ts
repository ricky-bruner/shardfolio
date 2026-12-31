// Reading Displate's public list of verified creators for artist-sync. No
// imports, so the tests can run it in Node (npm run test:artists).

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
