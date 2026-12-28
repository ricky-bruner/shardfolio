import { supabase } from "./supabase";

/** One row of the community_activity view. */
type ActivityRow = {
  kind: "added" | "completed" | "joined" | "idea" | "achievement" | "edition";
  username: string;
  display_name: string | null;
  shard_id: number | null;
  set_id: number | null;
  idea_id: number | null;
  title: string | null;
  at: string;
  /** Missing before its migration. */
  displate_id?: number | null;
};

type Who = { username: string; name: string };

/** What the feed shows. Shards, and Limited Editions, added close together are grouped. */
export type ActivityItem = Who & { at: string } & (
    | { kind: "added"; shardIds: number[] }
    | { kind: "edition"; editionIds: number[] }
    | { kind: "completed"; setId: number }
    | { kind: "joined" }
    | { kind: "idea"; ideaId: number; title: string }
    | { kind: "achievement"; codes: string[] }
  );

/** Shards (or Limited Editions) one collector adds within this long of each other become one item. */
const GROUP_WINDOW_MS = 12 * 60 * 60 * 1000;

/** Everyone's recent activity, or only these collectors' (the ones you follow). */
export async function loadActivity(usernames?: string[]): Promise<ActivityItem[]> {
  if (usernames && usernames.length === 0) return [];
  let query = supabase.from("community_activity").select("*");
  if (usernames) query = query.in("username", usernames);
  const { data, error } = await query.order("at", { ascending: false }).limit(400).returns<ActivityRow[]>();
  if (error) throw error;
  return groupActivity(data ?? []);
}

/** Rows newest first in, feed items newest first out. */
export function groupActivity(rows: ActivityRow[]): ActivityItem[] {
  const items: ActivityItem[] = [];
  // Each collector's most recent "added" group still open for more shards.
  const open = new Map<string, { item: Extract<ActivityItem, { kind: "added" }>; oldest: number }>();
  const openEd = new Map<string, { item: Extract<ActivityItem, { kind: "edition" }>; oldest: number }>();
  // Achievements earned close together (a big batch of shards added) group too.
  const openAch = new Map<string, { item: Extract<ActivityItem, { kind: "achievement" }>; oldest: number }>();
  for (const r of rows) {
    const who: Who = { username: r.username, name: r.display_name || `@${r.username}` };
    if (r.kind === "added" && r.shard_id != null) {
      const t = new Date(r.at).getTime();
      const group = open.get(r.username);
      if (group && group.oldest - t <= GROUP_WINDOW_MS) {
        if (!group.item.shardIds.includes(Number(r.shard_id))) group.item.shardIds.push(Number(r.shard_id));
        group.oldest = t;
        continue;
      }
      const item = { ...who, at: r.at, kind: "added" as const, shardIds: [Number(r.shard_id)] };
      open.set(r.username, { item, oldest: t });
      items.push(item);
    } else if (r.kind === "edition" && r.displate_id != null) {
      const t = new Date(r.at).getTime();
      const group = openEd.get(r.username);
      if (group && group.oldest - t <= GROUP_WINDOW_MS) {
        group.item.editionIds.push(Number(r.displate_id));
        group.oldest = t;
        continue;
      }
      const item = { ...who, at: r.at, kind: "edition" as const, editionIds: [Number(r.displate_id)] };
      openEd.set(r.username, { item, oldest: t });
      items.push(item);
    } else if (r.kind === "completed" && r.set_id != null) {
      items.push({ ...who, at: r.at, kind: "completed", setId: Number(r.set_id) });
    } else if (r.kind === "joined") {
      items.push({ ...who, at: r.at, kind: "joined" });
    } else if (r.kind === "achievement" && r.title) {
      const t = new Date(r.at).getTime();
      const group = openAch.get(r.username);
      if (group && group.oldest - t <= GROUP_WINDOW_MS) {
        if (!group.item.codes.includes(r.title)) group.item.codes.push(r.title);
        group.oldest = t;
        continue;
      }
      const item = { ...who, at: r.at, kind: "achievement" as const, codes: [r.title] };
      openAch.set(r.username, { item, oldest: t });
      items.push(item);
    } else if (r.kind === "idea" && r.idea_id != null) {
      items.push({ ...who, at: r.at, kind: "idea", ideaId: Number(r.idea_id), title: r.title ?? "Untitled" });
    }
  }
  return items;
}
