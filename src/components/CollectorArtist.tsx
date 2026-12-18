"use client";

import { useEffect, useState } from "react";
import { displateArtistUrl, loadApprovedArtist } from "@/lib/artists";

/** A collector's Displate shop, on the band of their page, once approved. */
export function CollectorArtist({ userId }: { userId: string }) {
  const [nick, setNick] = useState<string | null>(null);

  useEffect(() => {
    let live = true;
    loadApprovedArtist(userId).then((n) => live && setNick(n));
    return () => {
      live = false;
    };
  }, [userId]);

  if (!nick) return null;
  return (
    <p className="mt-4 text-sm text-white/70">
      Displate artist:{" "}
      <a
        href={displateArtistUrl(nick)}
        target="_blank"
        rel="noopener noreferrer"
        className="font-semibold text-[#c7b4ff] hover:underline"
      >
        {nick} ↗
      </a>
    </p>
  );
}
