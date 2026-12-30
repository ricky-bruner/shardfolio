import type { Metadata } from "next";
import { AiLookup } from "@/components/ai/AiLookup";

// Not linked from the site or indexed until sourced records can be shown.
export const metadata: Metadata = {
  title: "AI art records",
  description: "What’s on record about whether a Displate design was made with AI, with sources.",
  robots: { index: false },
};

export default function AiArtPage() {
  return (
    <main>
      <AiLookup />
    </main>
  );
}
