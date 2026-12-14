import type { Metadata } from "next";
import { SaleLogger } from "@/components/market/SaleLogger";
import { getCatalog, unreleased } from "@/lib/catalog";

export const metadata: Metadata = { title: "Log sales", robots: { index: false, follow: false } };

// For sales loggers and admins. The catalog is baked in; who may log is
// checked in the browser, and the database only takes sales from them.
export default async function LogSalesPage() {
  const shards = (await getCatalog()).filter((s) => !unreleased(s));
  return (
    <main>
      <SaleLogger shards={shards} />
    </main>
  );
}
