import type { Metadata } from "next";
import { InterestInbox } from "@/components/interest/InterestInbox";
import { getCatalog } from "@/lib/catalog";

export const metadata: Metadata = { title: "Interest", robots: { index: false, follow: false } };

// Pings about your offers, and the ones you've sent. The catalog is baked in
// to name what each ping is about; the pings load in the browser.
export default async function InterestPage() {
  const shards = await getCatalog();
  return (
    <main>
      <InterestInbox shards={shards} />
    </main>
  );
}
