import type { Metadata } from "next";
import { AccountView, type ExportShard } from "@/components/account/AccountView";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "Account settings" };

export default async function AccountPage() {
  // The catalog is only needed to give the collection export readable names,
  // so send just those fields to the browser.
  const shards: ExportShard[] = (await getCatalog()).map((s) => ({
    shard_id: s.shard_id,
    item_code: s.item_code,
    name: s.display_name,
    rarity: s.rarity,
    set: s.set_name,
    creator: s.creator,
    drop_type: s.drop_type,
    misprints: s.misprints.map((m) => ({ id: m.id, kind: m.kind, label: m.label })),
  }));
  return (
    <main>
      <AccountView shards={shards} />
    </main>
  );
}
