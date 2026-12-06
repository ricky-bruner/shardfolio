import type { NextConfig } from "next";

// Shardfolio is a static site: `next build` writes plain HTML/CSS/JS to `out/`,
// which GitHub Pages serves. Sign-in and collections talk to Supabase from the
// browser, so no Next.js server is needed.
//
// On GitHub Pages without a custom domain the site lives under /<repo-name>,
// so the deploy workflow sets NEXT_PUBLIC_BASE_PATH=/shardfolio. Locally and
// on a custom domain it stays empty.
const basePath = process.env.NEXT_PUBLIC_BASE_PATH ?? "";

const nextConfig: NextConfig = {
  output: "export",
  basePath,
  // /sets/cp-nf -> /sets/cp-nf/index.html, which GitHub Pages serves cleanly.
  trailingSlash: true,
  // The default image optimizer needs a server. Displate's CDN resizes images
  // itself (the size is in the URL), so a custom loader can replace this later.
  images: { unoptimized: true },
  // cacheComponents and partialPrefetching (create-next-app defaults) are not
  // supported with output: "export", so they are left off.
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
