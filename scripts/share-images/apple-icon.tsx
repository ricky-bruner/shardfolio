import { ImageResponse } from "next/og";
import { Gem } from "./brand-art";

// Home-screen icon for iPhones and iPads (they don't use SVG icons).
export const size = { width: 180, height: 180 };
export const contentType = "image/png";
// Static export: render once at build time.
export const dynamic = "force-static";

export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          backgroundImage:
            "radial-gradient(circle at 70% 30%, #2a1f5e 0%, #121019 70%)",
        }}
      >
        <Gem size={120} />
      </div>
    ),
    { ...size },
  );
}
