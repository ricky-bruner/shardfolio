"use client";

import type { CatalogSet } from "@/lib/catalog";
import { useMyEditions } from "@/lib/myEditions";
import { CollectionView } from "./CollectionView";
import { EditionCollection } from "./editions/EditionCollection";
import { SideSwitch, useSide } from "./SideSwitch";

/** My Collection's two sides. /collection/#editions opens the second. */
export function MyCollection({ sets }: { sets: CatalogSet[] }) {
  const { ready } = useMyEditions();
  const [side, choose] = useSide();
  const switcher = ready && <SideSwitch side={side} onChoose={choose} />;
  return ready && side === "editions" ? <EditionCollection switcher={switcher} /> : <CollectionView sets={sets} switcher={switcher} />;
}
