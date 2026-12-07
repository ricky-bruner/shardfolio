"use client";

import { AuthProvider } from "@/lib/auth";
import { CollectionProvider } from "@/lib/collection";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <AuthProvider>
      <CollectionProvider>{children}</CollectionProvider>
    </AuthProvider>
  );
}
