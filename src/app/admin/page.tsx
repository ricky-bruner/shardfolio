import type { Metadata } from "next";
import { AdminView } from "@/components/admin/AdminView";

export const metadata: Metadata = { title: "Admin", robots: { index: false, follow: false } };

// Everything on this page is loaded live in the browser: the database only
// lets admins write, so the page itself holds nothing private.
export default function AdminPage() {
  return (
    <main>
      <AdminView />
    </main>
  );
}
