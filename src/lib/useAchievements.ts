"use client";

import { useEffect, useMemo, useState } from "react";
import {
  ACHIEVEMENT_BY_CODE,
  ACHIEVEMENTS_LAUNCH,
  evaluateAchievements,
  type AchievementStatus,
  type EditionInput,
} from "./achievements";
import type { CatalogSet, CatalogShard } from "./catalog";
import type { Holding } from "./collection";
import { loadCollectorCards } from "./collector";
import { loadEditionsByIds, loadSeriesParts } from "./editions";
import { loadCollectorEditions } from "./myEditions";
import { supabase } from "./supabase";

/** An achievement's stored record: when it was earned, or who awarded it. */
export type Earned = { code: string; earned_at: string; at_launch: boolean; awarded: boolean; note: string | null };

type Extras = {
  key: string;
  earned: Map<string, Earned>;
  ideaLikes: number[];
  others: { spares: number[]; wishes: number[] }[] | null;
  cardStyle: string | null;
  setOffers: number;
  completedAt: Map<number, string> | null;
  editions: EditionInput | null;
};

/** Their Limited Editions as others see them, even on your own page: what's earned is public. */
async function loadEditionInput(userId: string): Promise<EditionInput> {
  const { copies } = await loadCollectorEditions(userId);
  const editions = await loadEditionsByIds([...new Set(copies.map((c) => c.displate_id))]);
  const series = await loadSeriesParts([...new Set(editions.flatMap((e) => e.series_id ?? []))]);
  return { copies, editions, series };
}

async function loadExtras(userId: string, username: string | null, own: boolean): Promise<Extras> {
  const [earnedRes, ideasRes, cards, setOffersRes, completions, editions] = await Promise.all([
    supabase.from("collector_achievements").select("code, earned_at, at_launch, awarded_by, note").eq("user_id", userId),
    username
      ? supabase.from("set_idea_cards").select("like_count, hidden").eq("author_username", username).eq("status", "published")
      : Promise.resolve({ data: [] as { like_count: number; hidden: boolean }[] }),
    loadCollectorCards().catch(() => null),
    supabase.from("set_offers").select("id", { count: "exact", head: true }).eq("user_id", userId),
    own ? supabase.rpc("my_set_completions") : Promise.resolve({ data: null }),
    loadEditionInput(userId).catch(() => null),
  ]);

  const earned = new Map<string, Earned>();
  for (const r of (earnedRes.data ?? []) as {
    code: string;
    earned_at: string;
    at_launch: boolean;
    awarded_by: string | null;
    note: string | null;
  }[]) {
    earned.set(r.code, { code: r.code, earned_at: r.earned_at, at_launch: r.at_launch, awarded: !!r.awarded_by, note: r.note });
  }
  const ideaLikes = ((ideasRes.data ?? []) as { like_count: number; hidden: boolean }[])
    .filter((i) => !i.hidden)
    .map((i) => Number(i.like_count));
  const self = cards?.find((c) => c.username === username);
  const others = cards
    ? cards.filter((c) => c.username !== username).map((c) => ({ spares: c.spare_ids ?? [], wishes: c.wish_ids ?? [] }))
    : null;
  const completedAt = completions.data
    ? new Map(
        (completions.data as { set_id: number; completed_at: string }[]).map((r) => [Number(r.set_id), r.completed_at]),
      )
    : null;
  return {
    key: userId,
    earned,
    ideaLikes,
    others,
    cardStyle: self?.card_style ?? null,
    setOffers: setOffersRes.count ?? 0,
    completedAt,
    editions,
  };
}

/** The newly earned codes, recorded with today's date (or as earned at launch). */
async function recordEarned(userId: string, codes: string[], atLaunch: boolean): Promise<Map<string, Earned>> {
  const rows = codes.map((code) => ({ user_id: userId, code, at_launch: atLaunch }));
  const { data, error } = await supabase
    .from("collector_achievements")
    .upsert(rows, { onConflict: "user_id,code", ignoreDuplicates: true })
    .select("code, earned_at, at_launch");
  const out = new Map<string, Earned>();
  if (error) return out;
  for (const r of (data ?? []) as { code: string; earned_at: string; at_launch: boolean }[]) {
    out.set(r.code, { ...r, awarded: false, note: null });
  }
  return out;
}

export type AchievementView = {
  loading: boolean;
  /** Worked out from what they have now. */
  status: Map<string, AchievementStatus>;
  /** What's stored: dates, and awarded ones. */
  earned: Map<string, Earned>;
  /** Earned now or before (stored), or awarded. */
  has: (code: string) => boolean;
  count: number;
};

/**
 * A collector's achievements. On your own collection (`own`) it also records
 * the date of any newly earned ones.
 */
export function useAchievements({
  userId,
  username,
  own,
  shards,
  sets,
  holdings,
  misprints,
  profile,
}: {
  userId: string | null;
  username: string | null;
  own: boolean;
  shards: CatalogShard[];
  sets: CatalogSet[];
  holdings: Map<number, Holding> | null;
  misprints: number;
  profile: { createdAt: string; bio: string | null; cardStyle?: string | null; isPublic: boolean } | null;
}): AchievementView {
  const [extras, setExtras] = useState<Extras | null>(null);
  const [recorded, setRecorded] = useState<{ key: string; earned: Map<string, Earned> } | null>(null);

  useEffect(() => {
    if (!userId) return;
    let cancelled = false;
    loadExtras(userId, username, own)
      .then((x) => !cancelled && setExtras(x))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [userId, username, own]);

  const ready = !!userId && extras?.key === userId && !!holdings && !!profile;

  const status = useMemo(() => {
    if (!ready || !extras || !holdings || !profile) return new Map<string, AchievementStatus>();
    return evaluateAchievements({
      shards,
      sets,
      holdings,
      misprints,
      editions: extras.editions,
      profile: { ...profile, cardStyle: profile.cardStyle ?? extras.cardStyle },
      setOffers: extras.setOffers,
      ideaLikes: extras.ideaLikes,
      others: extras.others,
      completedAt: extras.completedAt,
    });
  }, [ready, extras, shards, sets, holdings, misprints, profile]);

  const earned = useMemo(() => {
    const m = new Map(extras?.key === userId ? extras.earned : []);
    if (recorded?.key === userId) for (const [k, v] of recorded.earned) m.set(k, v);
    return m;
  }, [extras, recorded, userId]);

  // Record newly earned ones (your own collection only).
  const missing = useMemo(
    () =>
      own && ready
        ? [...status].filter(([code, s]) => s.earned && !earned.has(code) && ACHIEVEMENT_BY_CODE.has(code)).map(([c]) => c)
        : [],
    [own, ready, status, earned],
  );
  const missingKey = missing.join(",");
  useEffect(() => {
    if (!userId || !missingKey || !profile) return;
    const firstSync = (extras?.earned.size ?? 0) === 0;
    const atLaunch = firstSync && new Date(profile.createdAt) < new Date(`${ACHIEVEMENTS_LAUNCH}T00:00:00Z`);
    let cancelled = false;
    recordEarned(userId, missingKey.split(","), atLaunch).then((m) => {
      if (!cancelled && m.size) {
        setRecorded((prev) => ({
          key: userId,
          earned: new Map([...(prev?.key === userId ? prev.earned : []), ...m]),
        }));
      }
    });
    return () => {
      cancelled = true;
    };
    // extras.earned.size and profile.createdAt are read once per batch
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [userId, missingKey]);

  const has = (code: string) => !!status.get(code)?.earned || earned.has(code);
  const count = [...ACHIEVEMENT_BY_CODE.keys()].filter(has).length;
  return { loading: !ready, status, earned, has, count };
}
