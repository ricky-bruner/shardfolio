import Link from "next/link";

export function SiteFooter() {
  return (
    <footer className="mt-16 bg-night text-white/60">
      <div className="mx-auto flex max-w-7xl flex-col gap-6 px-4 py-10 sm:flex-row sm:items-start sm:justify-between sm:px-6">
        <div className="max-w-xs">
          <Link href="/" className="font-display text-xl font-extrabold text-white">
            Shardfolio
          </Link>
          <p className="mt-2 text-sm">The fan-made catalog and collection tracker for Displate Shards.</p>
        </div>
        <p className="max-w-xl text-xs leading-relaxed text-white/45">
          Shardfolio is a fan-made collector&apos;s tool. It is not affiliated
          with, endorsed by or sponsored by Displate. Displate is a trademark of
          its owner; artwork shown belongs to Displate and the
          respective rights holders and is linked from Displate&apos;s site.
        </p>
      </div>
    </footer>
  );
}
