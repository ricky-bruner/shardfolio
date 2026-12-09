import Link from "next/link";

/** The two halves of Community, as tabs at the top of each page's band. */
export function CommunityTabs({ active }: { active: "collectors" | "ideas" }) {
  const tabs = [
    { key: "collectors", href: "/community/", label: "Collectors" },
    { key: "ideas", href: "/ideas/", label: "Set ideas" },
  ] as const;
  return (
    <nav aria-label="Community" className="inline-flex gap-1 rounded-full border border-white/15 bg-white/5 p-1">
      {tabs.map((t) => (
        <Link
          key={t.key}
          href={t.href}
          aria-current={t.key === active ? "page" : undefined}
          className={`rounded-full px-4 py-1.5 text-sm font-semibold transition-colors ${
            t.key === active ? "bg-white text-ink" : "text-white/70 hover:bg-white/10 hover:text-white"
          }`}
        >
          {t.label}
        </Link>
      ))}
    </nav>
  );
}
