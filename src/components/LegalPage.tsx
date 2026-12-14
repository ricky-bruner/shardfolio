import Link from "next/link";
import { PageBand } from "./PageBand";
import { CONTACT_EMAIL, contactHref, POLICIES_UPDATED, SUBJECTS } from "@/lib/site";

/** The contact address as a link, wherever a policy says "contact us",
 *  with a subject line filled in so the email can be sorted on arrival. */
export function ContactEmail({ subject = SUBJECTS.general }: { subject?: string }) {
  if (!CONTACT_EMAIL) return <span>the contact address on the About page</span>;
  return (
    <a href={contactHref(subject)} className="font-medium text-accent hover:underline">
      {CONTACT_EMAIL}
    </a>
  );
}

/** A plain-language policy page: a band, a table of contents and sections. */
export function LegalPage({
  title,
  intro,
  sections,
  other,
  changes,
}: {
  title: string;
  intro: React.ReactNode;
  sections: { id: string; title: string; body: React.ReactNode }[];
  /** The other policy, linked at the end. */
  other: { href: string; label: string };
  /** What changed in the latest update, shown under the date. */
  changes?: React.ReactNode;
}) {
  return (
    <main>
      <PageBand className="py-6 sm:py-10 md:py-14">
        <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">Shardfolio</p>
        <h1 className="font-display mt-2 text-4xl leading-[0.95] font-extrabold tracking-tight sm:text-5xl">
          {title}
        </h1>
        <p className="mt-3 text-sm text-white/50">Last updated {POLICIES_UPDATED}</p>
        {changes && (
          <p className="mt-2 max-w-2xl rounded-xl border border-white/15 bg-white/5 px-3.5 py-2.5 text-sm text-white/75">
            <strong className="font-semibold text-white">What changed:</strong> {changes}
          </p>
        )}
        <div className="mt-4 max-w-2xl text-white/70">{intro}</div>
      </PageBand>

      <div className="mx-auto grid max-w-7xl gap-10 px-4 pt-8 pb-16 sm:px-6 sm:pt-12 lg:grid-cols-[13rem_minmax(0,1fr)] lg:gap-16">
        <nav aria-label="On this page" className="hidden lg:block">
          <div className="sticky top-24">
            <p className="text-xs font-semibold uppercase tracking-[0.14em] text-muted">On this page</p>
            <ul className="mt-3 space-y-2 text-sm">
              {sections.map((s) => (
                <li key={s.id}>
                  <a href={`#${s.id}`} className="text-muted hover:text-ink">
                    {s.title}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        </nav>

        <div className="max-w-3xl space-y-10">
          {sections.map((s, i) => (
            <section key={s.id} id={s.id} className="scroll-mt-24">
              <h2 className="font-display text-xl font-bold tracking-tight">
                <span className="mr-2 text-muted tabular-nums">{i + 1}.</span>
                {s.title}
              </h2>
              <div className="legal-body mt-3 space-y-3 text-[15px] leading-relaxed text-ink/80">{s.body}</div>
            </section>
          ))}
          <p className="border-t border-line pt-6 text-sm text-muted">
            See also the{" "}
            <Link href={other.href} className="font-medium text-accent hover:underline">
              {other.label}
            </Link>{" "}
            and{" "}
            <Link href="/about/" className="font-medium text-accent hover:underline">
              About Shardfolio
            </Link>
            .
          </p>
        </div>
      </div>
    </main>
  );
}
