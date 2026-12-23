// Shared drawings for generated images (Apple icon, link preview).
// Rendered by next/og at build time, so only inline styles and simple SVG.

/** The Shardfolio gem, the same shape as the header logo and tab icon. */
export function Gem({ size }: { size: number }) {
  return (
    <svg width={size} height={size} viewBox="1.75 1 20.5 20.5">
      <defs>
        <linearGradient id="gem" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#7c5cff" />
          <stop offset="0.55" stopColor="#5b3cf5" />
          <stop offset="1" stopColor="#2f8fd8" />
        </linearGradient>
      </defs>
      <path d="M12 1.5 21 8l-3.4 13H6.4L3 8z" fill="url(#gem)" />
      <path d="M12 1.5 9.2 9.5 12 21l2.8-11.5z" fill="#fff" fillOpacity={0.28} />
      <path d="M3 8h18" stroke="#fff" strokeOpacity={0.35} strokeWidth={1} />
    </svg>
  );
}

const FINISH = {
  C: "linear-gradient(135deg, #8d8794, #d9d2c5 50%, #8d8794)",
  R: "linear-gradient(135deg, #7fd3ff, #b69cff 25%, #ff9ad5 50%, #ffe08a 75%, #8affc6)",
  U: "linear-gradient(135deg, #f7e08f, #c9962d 30%, #fff3c4 55%, #a87518 80%, #f2cf6b)",
} as const;

/** A Limited Edition: larger, square corners, art to the edge. Abstract, like Plate. */
export function Edition({ width, rotate, left, top }: { width: number; rotate: number; left: number; top: number }) {
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        width,
        height: Math.round(width * 1.4),
        display: "flex",
        border: "1px solid rgba(255,255,255,0.22)",
        backgroundImage:
          "linear-gradient(115deg, transparent 30%, rgba(255,255,255,0.2) 42%, transparent 54%), linear-gradient(160deg, #6b4df0 0%, #2b1d63 45%, #164a78 100%)",
        transform: `rotate(${rotate}deg)`,
        boxShadow: "0 30px 60px -20px rgba(0,0,0,0.7)",
      }}
    >
      <div
        style={{
          position: "absolute",
          left: 16,
          top: 16,
          padding: "4px 11px",
          borderRadius: 6,
          fontSize: 18,
          letterSpacing: 1.2,
          color: "#fff",
          backgroundColor: "rgba(18,16,25,0.75)",
        }}
      >
        LE
      </div>
    </div>
  );
}

/**
 * A stylised plate: a finish-coloured edge around a dark face with a soft
 * sheen. Deliberately abstract: no Displate artwork is copied into images
 * we host.
 */
export function Plate({
  finish,
  width,
  rotate,
  left,
  top,
}: {
  finish: keyof typeof FINISH;
  width: number;
  rotate: number;
  left: number;
  top: number;
}) {
  const height = Math.round(width * 1.4);
  return (
    <div
      style={{
        position: "absolute",
        left,
        top,
        width,
        height,
        display: "flex",
        padding: 6,
        borderRadius: 18,
        backgroundImage: FINISH[finish],
        transform: `rotate(${rotate}deg)`,
        boxShadow: "0 30px 60px -20px rgba(0,0,0,0.7)",
      }}
    >
      <div
        style={{
          flex: 1,
          display: "flex",
          borderRadius: 13,
          backgroundImage:
            "linear-gradient(160deg, #2a2440 0%, #17151c 55%, #241a3d 100%)",
          position: "relative",
          overflow: "hidden",
        }}
      >
        <div
          style={{
            position: "absolute",
            left: -width,
            top: 0,
            width: width * 3,
            height,
            backgroundImage:
              finish === "U"
                ? "linear-gradient(115deg, transparent 40%, rgba(255,243,196,0.35) 50%, transparent 60%)"
                : finish === "R"
                  ? "linear-gradient(115deg, transparent 38%, rgba(127,211,255,0.3) 45%, rgba(255,154,213,0.3) 52%, transparent 60%)"
                  : "linear-gradient(115deg, transparent 42%, rgba(255,255,255,0.12) 50%, transparent 58%)",
          }}
        />
        <div
          style={{
            position: "absolute",
            left: 16,
            top: 16,
            padding: "4px 10px",
            borderRadius: 6,
            fontSize: 14,
            letterSpacing: 1.2,
            color: finish === "C" ? "#fff" : "#1b1530",
            ...(finish === "C"
              ? { backgroundColor: "rgba(255,255,255,0.18)" }
              : { backgroundImage: FINISH[finish] }),
          }}
        >
          {finish === "C" ? "COMMON" : finish === "R" ? "RARE" : "ULTRA-RARE"}
        </div>
      </div>
    </div>
  );
}
