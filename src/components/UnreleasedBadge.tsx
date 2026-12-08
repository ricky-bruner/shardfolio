import { UNRELEASED_LABEL, type Unreleased } from "@/lib/catalog";

const NOTE: Record<Unreleased, string> = {
  teased: "Shown in Displate's promotional material. Not announced or released yet, and details may change.",
  announced: "Announced by Displate but not released yet.",
};

/** "Teased" / "Announced" pill for sets and shards that aren't out yet. */
export function UnreleasedBadge({
  status,
  tone = "light",
}: {
  status: Unreleased;
  tone?: "light" | "dark";
}) {
  return (
    <span
      title={NOTE[status]}
      className={`inline-flex h-6 items-center gap-1.5 rounded-full px-2.5 text-xs font-semibold ${
        tone === "dark"
          ? "border border-dashed border-[#c7b4ff]/60 text-[#d9ceff]"
          : "border border-dashed border-accent/50 bg-accent-soft text-accent"
      }`}
    >
      <span className="h-1.5 w-1.5 rounded-full bg-current" aria-hidden="true" />
      {UNRELEASED_LABEL[status]} · not released
    </span>
  );
}

export function unreleasedNote(status: Unreleased) {
  return NOTE[status];
}
