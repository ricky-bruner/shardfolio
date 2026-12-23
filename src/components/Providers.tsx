"use client";

import { AuthProvider } from "@/lib/auth";
import { CollectionProvider } from "@/lib/collection";
import { MyEditionsProvider } from "@/lib/myEditions";
import { CopiesHost } from "./editions/CopiesDialog";
import { WelcomeTour } from "./guides/WelcomeTour";
import { ListingHost } from "./market/ListingHelper";
import { MarketHost } from "./market/ShardMarket";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <CollectionProvider>
        <MyEditionsProvider>
          {children}
          <MarketHost />
          <ListingHost />
          <CopiesHost />
          <WelcomeTour />
        </MyEditionsProvider>
      </CollectionProvider>
    </AuthProvider>
  );
}
