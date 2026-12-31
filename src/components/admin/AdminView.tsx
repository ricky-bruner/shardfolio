"use client";

import Link from "next/link";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { PageBand } from "../PageBand";
import { AddSet } from "./AddSet";
import { AiReportsAdmin } from "./AiReportsAdmin";
import { ArtistLinksAdmin } from "./ArtistLinksAdmin";
import { BrandsSeries } from "./BrandsSeries";
import { CatalogEditor } from "./CatalogEditor";
import { CollectorsAdmin } from "./CollectorsAdmin";
import { EbayAdmin } from "./EditionEbayReview";
import { EditionsAdmin } from "./EditionsAdmin";
import { NewsAdmin } from "./NewsAdmin";
import { PrivacyRequests } from "./PrivacyRequests";
import { RebuildButton } from "./RebuildButton";
import { ReportsAdmin } from "./ReportsAdmin";
import { VerifiedArtists } from "./VerifiedArtists";

type Tab = "catalog" | "add" | "brands" | "editions" | "news" | "ebay" | "collectors" | "reports" | "ai" | "artists" | "privacy";

export function AdminView() {
  const { ready, profile } = useAuth();
  const [tab, setTab] = useState<Tab>("catalog");
  const [collector, setCollector] = useState<string | null>(null);

  if (!ready) {
    return (
      <PageBand className="py-10 sm:py-16">
        <p className="text-white/60">Loading…</p>
      </PageBand>
    );
  }
  if (profile?.role !== "admin") {
    return (
      <PageBand className="py-10 sm:py-16">
        <h1 className="font-display text-3xl font-bold">Admin</h1>
        <p className="mt-2 text-white/60">
          This page is for site admins.{" "}
          <Link href="/" className="font-medium text-[#c7b4ff] hover:underline">
            Back to the home page
          </Link>
        </p>
      </PageBand>
    );
  }

  return (
    <>
      <PageBand className="py-6 sm:py-10">
        <div role="tablist" aria-label="Admin sections" className="inline-flex max-w-full overflow-x-auto rounded-full border border-white/15 bg-white/5 p-1 [scrollbar-width:none] sm:gap-1">
          {(
            [
              ["catalog", "Shards"],
              ["add", "Add a set"],
              ["brands", "Brands & series"],
              ["editions", "Limited Editions"],
              ["news", "News"],
              ["ebay", "eBay"],
              ["collectors", "Collectors"],
              ["reports", "Reports"],
              ["ai", "AI art"],
              ["artists", "Artists"],
              ["privacy", "Privacy"],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              onClick={() => setTab(key)}
              className={`shrink-0 rounded-full px-2 py-1.5 text-[13px] font-semibold whitespace-nowrap transition-colors min-[375px]:px-2.5 sm:px-4 sm:text-sm ${
                tab === key ? "bg-white text-ink" : "text-white/70 hover:bg-white/10 hover:text-white"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <h1 className="font-display mt-5 text-3xl font-bold sm:text-4xl">Admin</h1>
        {tab === "collectors" || tab === "reports" || tab === "ai" || tab === "artists" || tab === "privacy" ? (
          <p className="mt-2 max-w-2xl text-sm text-white/60">
            Moderation takes effect straight away, and every action is logged with your reason.
          </p>
        ) : (
          <p className="mt-2 max-w-2xl text-sm text-white/60">
            Changes save to the database straight away, and show on the site after its next rebuild.
          </p>
        )}
        <div className="mt-4">
          <RebuildButton />
        </div>
      </PageBand>
      <section className="mx-auto max-w-7xl px-4 py-6 sm:px-6 sm:py-10">
        {tab === "catalog" && <CatalogEditor />}
        {tab === "add" && <AddSet onAdded={() => setTab("catalog")} />}
        {tab === "brands" && <BrandsSeries />}
        {tab === "editions" && <EditionsAdmin />}
        {tab === "news" && <NewsAdmin />}
        {tab === "ebay" && <EbayAdmin />}
        {tab === "collectors" && <CollectorsAdmin key={collector ?? ""} initial={collector} />}
        {tab === "privacy" && (
          <PrivacyRequests
            onOpenCollector={(id) => {
              setCollector(id);
              setTab("collectors");
            }}
          />
        )}
        {tab === "ai" && (
          <AiReportsAdmin
            onOpenCollector={(id) => {
              setCollector(id);
              setTab("collectors");
            }}
          />
        )}
        {tab === "artists" && (
          <div className="space-y-10">
            <VerifiedArtists />
            <ArtistLinksAdmin
              onOpenCollector={(id) => {
                setCollector(id);
                setTab("collectors");
              }}
            />
          </div>
        )}
        {tab === "reports" && (
          <ReportsAdmin
            onOpenCollector={(id) => {
              setCollector(id);
              setTab("collectors");
            }}
          />
        )}
      </section>
    </>
  );
}
