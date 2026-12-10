"use client";

import { AuthProvider } from "@/lib/auth";
import { CollectionProvider } from "@/lib/collection";
import { MarketHost } from "./market/ShardMarket";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <CollectionProvider>
        {children}
        <MarketHost />
      </CollectionProvider>
    </AuthProvider>
  );
}
