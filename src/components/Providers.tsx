"use client";

import { AuthProvider } from "@/lib/auth";
import { CollectionProvider } from "@/lib/collection";
import { ListingHost } from "./market/ListingHelper";
import { MarketHost } from "./market/ShardMarket";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <CollectionProvider>
        {children}
        <MarketHost />
        <ListingHost />
      </CollectionProvider>
    </AuthProvider>
  );
}
