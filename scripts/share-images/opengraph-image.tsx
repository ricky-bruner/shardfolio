import { readFile } from "node:fs/promises";
import { ImageResponse } from "next/og";
import { Edition, Gem, Plate } from "./brand-art";

// The card shown when a Shardfolio link is shared (Discord, Reddit, iMessage…).
// Generated once at build time; pages without their own image use this one.
export const alt = "Shardfolio: Displate Shards and Limited Editions in one place. Fan-made catalog and collection tracker.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";
// Static export: render once at build time.
export const dynamic = "force-static";

export default async function OpenGraphImage() {
  // Bricolage Grotesque ExtraBold (OFL), passed in only while rendering.
  const font = await readFile(process.env.SHARE_FONT!);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          position: "relative",
          color: "#fff",
          backgroundColor: "#121019",
          backgroundImage:
            "radial-gradient(circle at 78% 42%, rgba(91,60,245,0.45) 0%, rgba(18,16,25,0) 55%), radial-gradient(circle at 8% 100%, rgba(47,143,216,0.25) 0%, rgba(18,16,25,0) 45%)",
          fontFamily: "Bricolage",
        }}
      >
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            justifyContent: "space-between",
            padding: "64px 0 56px 72px",
            width: 760,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
            <Gem size={52} />
            <span style={{ fontSize: 40, letterSpacing: -1 }}>Shardfolio</span>
          </div>

          <div style={{ display: "flex", flexDirection: "column" }}>
            <span style={{ fontSize: 68, lineHeight: 1, letterSpacing: -2 }}>
              Displate Shards and
            </span>
            <span style={{ fontSize: 68, lineHeight: 1.05, letterSpacing: -2 }}>
              Limited Editions,
            </span>
            <span
              style={{
                fontSize: 68,
                lineHeight: 1.1,
                letterSpacing: -2,
                color: "#c7b4ff",
              }}
            >
              in one place.
            </span>
            <span style={{ marginTop: 26, fontSize: 27, letterSpacing: -0.3, color: "rgba(255,255,255,0.7)" }}>
              Browse every drop. Track your shards. Trade with others.
            </span>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            <span style={{ fontSize: 20, letterSpacing: 2, color: "rgba(255,255,255,0.55)" }}>
              SHARDS · LIMITED EDITIONS · ULTRA LIMITED EDITIONS
            </span>
            <span style={{ fontSize: 17, letterSpacing: 0.2, color: "rgba(255,255,255,0.4)" }}>
              Fan-made · not affiliated with Displate
            </span>
          </div>
        </div>

        {/* Drawn back to front so every tag stays visible. The edition is the
            big one, as in life. */}
        <Edition width={270} rotate={-7} left={800} top={72} />
        <Plate finish="U" width={170} rotate={-1} left={838} top={318} />
        <Plate finish="R" width={170} rotate={10} left={992} top={262} />
      </div>
    ),
    {
      ...size,
      fonts: [{ name: "Bricolage", data: font, weight: 800, style: "normal" }],
    },
  );
}
