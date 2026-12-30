import type { Metadata } from "next";
import { AiLookup } from "@/components/ai/AiLookup";
import { AI_RECORDS_OPEN } from "@/lib/site";

// While hidden: not linked, not indexed, and the title gives nothing away.
export const metadata: Metadata = AI_RECORDS_OPEN
  ? {
      title: "AI art records",
      description: "What’s on record about whether a Displate design was made with AI, with sources.",
    }
  : { title: "Not open yet", robots: { index: false, follow: false } };

export default function AiArtPage() {
  return (
    <main>
      <AiLookup />
    </main>
  );
}
