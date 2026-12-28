import type { Metadata } from "next";
import { EditionsBrowser } from "@/components/editions/EditionsBrowser";
import { getEditions } from "@/lib/editions";

export const metadata: Metadata = {
  title: "Limited Editions",
  description:
    "Every Limited and Ultra Limited Edition Displate, and every Lumino: run sizes, release dates, special finishes and what's on sale now.",
};

export default async function EditionsPage() {
  return (
    <main>
      <EditionsBrowser editions={await getEditions()} />
    </main>
  );
}
