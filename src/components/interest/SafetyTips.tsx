import Link from "next/link";

/**
 * What to watch for when a deal moves to Discord: the short list when
 * pinging, all of it beside the Interest page.
 */
const TIPS: { title: string; body: string; short?: boolean }[] = [
  {
    title: "Check the username exactly",
    body: "Scammers copy display names and avatars. Compare the Discord username letter by letter with the one shown here before you trust a message.",
    short: true,
  },
  {
    title: "Shardfolio never messages you",
    body: "We don't send Discord messages, and nobody from Shardfolio will ask for a code, a password or a payment.",
    short: true,
  },
  {
    title: "Pay with buyer protection",
    body: "Use a payment that protects the buyer, like PayPal Goods & Services. Don't send Friends & Family, gift cards or crypto to someone you don't know.",
    short: true,
  },
  {
    title: "Ask for a photo with today's date",
    body: "A photo of the actual shard or Displate next to their username and today's date shows they have it in hand.",
  },
  {
    title: "Ship with tracking",
    body: "For trades, agree who ships first (often the newer trader, or both at once) and swap tracking numbers.",
  },
  {
    title: "Don't open links or files",
    body: "Never click links or download files from someone you've just met, and never share a sign-in code.",
  },
  {
    title: "Report anything off",
    body: "If something feels wrong, stop, and use Report on the ping or “Report this collector” on their page.",
  },
];

export function SafetyTips({ short = false, className = "" }: { short?: boolean; className?: string }) {
  const list = short ? TIPS.filter((t) => t.short) : TIPS;
  return (
    <div className={`rounded-xl border border-amber-200 bg-amber-50 px-4 py-3 text-sm text-amber-950 ${className}`}>
      <p className="font-semibold">Staying safe on Discord</p>
      <ul className="mt-1.5 space-y-1.5">
        {list.map((t) => (
          <li key={t.title}>
            <span className="font-medium">{t.title}.</span> <span className="text-amber-950/80">{t.body}</span>
          </li>
        ))}
      </ul>
      <p className="mt-2 text-xs">
        More in{" "}
        <Link href="/about/#safety" className="font-medium underline">
          Trading safely
        </Link>
        .
      </p>
    </div>
  );
}
