import type { Metadata } from "next";
import { Bricolage_Grotesque, Geist, Geist_Mono } from "next/font/google";
import { AuthNotice } from "@/components/AuthNotice";
import { Providers } from "@/components/Providers";
import { SiteFooter } from "@/components/SiteFooter";
import { MobileTabBar } from "@/components/MobileTabBar";
import { SiteHeader } from "@/components/SiteHeader";
import "./globals.css";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

// Display face for headings: our own voice, deliberately unlike Displate's.
const display = Bricolage_Grotesque({
  variable: "--font-bricolage",
  subsets: ["latin"],
  axes: ["opsz", "wdth"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

const description =
  "Browse every Displate Shard and Limited Edition, and track your collection. Fan-made, not affiliated with Displate.";

export const metadata: Metadata = {
  // Absolute base for share images and links. Override with
  // NEXT_PUBLIC_SITE_URL when building for somewhere else.
  metadataBase: new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://shardfolio.com"),
  title: {
    default: "Shardfolio",
    template: "%s · Shardfolio",
  },
  description,
  applicationName: "Shardfolio",
  openGraph: {
    title: "Shardfolio: Displate Shards and Limited Editions in one place",
    siteName: "Shardfolio",
    type: "website",
    locale: "en_US",
    description,
  },
  twitter: {
    card: "summary_large_image",
  },
};

export default function RootLayout({ children }: LayoutProps<"/">) {
  return (
    <html
      lang="en"
      className={`${geistSans.variable} ${geistMono.variable} ${display.variable} h-full antialiased`}
    >
      <body className="flex min-h-full flex-col pb-[calc(3.5rem+env(safe-area-inset-bottom))] sm:pb-0">
        <Providers>
          <SiteHeader />
          <AuthNotice />
          <div className="flex-1">{children}</div>
          <SiteFooter />
          <MobileTabBar />
        </Providers>
      </body>
    </html>
  );
}
