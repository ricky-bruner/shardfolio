import type { Metadata } from "next";
import Link from "next/link";
import { ContactEmail, LegalPage } from "@/components/LegalPage";
import { SUBJECTS } from "@/lib/site";

export const metadata: Metadata = {
  title: "Terms of Service",
  description: "The ground rules for using Shardfolio: accounts, what you post, trades between collectors, and limits.",
};

const a = "font-medium text-accent hover:underline";

export default function TermsPage() {
  return (
    <LegalPage
      title="Terms of Service"
      intro={
        <p>
          The ground rules for using Shardfolio, in plain language. By using the site or making an account, you agree
          to them. Shardfolio is a free, fan-made project run by an individual collector.
        </p>
      }
      other={{ href: "/privacy/", label: "Privacy Policy" }}
      sections={[
        {
          id: "using",
          title: "Using Shardfolio",
          body: (
            <ul>
              <li>You must be at least 13 to make an account.</li>
              <li>
                Keep access to your email account secure: anyone who can open your sign-in emails can sign in as you.
              </li>
              <li>One account per person, and don&rsquo;t pretend to be someone else.</li>
              <li>
                Don&rsquo;t try to break, overload or get around the site&rsquo;s protections, or scrape other
                collectors&rsquo; data.
              </li>
            </ul>
          ),
        },
        {
          id: "content",
          title: "What you post",
          body: (
            <>
              <p>
                You own what you add: your bio, offers, sale reports, set ideas and the rest. You give Shardfolio
                permission to store it and show it on the site, as your settings allow, for as long as it&rsquo;s
                here.
              </p>
              <p>Don&rsquo;t post anything that:</p>
              <ul>
                <li>is illegal, hateful, harassing or sexually explicit;</li>
                <li>infringes someone else&rsquo;s copyright, trademark or privacy;</li>
                <li>is spam, a scam, or meant to mislead, including fake offers or false sale reports;</li>
                <li>shares someone else&rsquo;s personal information.</li>
              </ul>
              <p>
                Shardfolio can remove anything, and suspend or delete accounts, that break these rules or put other
                collectors at risk.
              </p>
            </>
          ),
        },
        {
          id: "deals",
          title: "Trades and sales are between collectors",
          body: (
            <>
              <p>
                Shardfolio is a meeting place, not a shop. It doesn&rsquo;t buy or sell anything, handle payments,
                shipping or messages, hold money, or check who collectors are or what they&rsquo;re offering. Every
                deal is between you and the other collector, and you take on its risk.
              </p>
              <p>
                Shardfolio isn&rsquo;t responsible for deals that go wrong, including items that are lost, damaged,
                not as described or never sent, or payments that don&rsquo;t arrive. Before you trade, read{" "}
                <Link href="/about/#safety" className={a}>
                  Trading safely
                </Link>
                , and use payment methods and marketplaces that protect you.
              </p>
            </>
          ),
        },
        {
          id: "estimates",
          title: "Values, odds and listings are estimates",
          body: (
            <ul>
              <li>
                Shard values come from sales collectors report and may be incomplete or wrong. They&rsquo;re a guide,
                not an appraisal or an offer to buy.
              </li>
              <li>Pull rates and box counts are estimates for comparison, not guarantees of what any box contains.</li>
              <li>
                eBay listings shown on the site come from eBay and may be out of date or matched to the wrong shard.
              </li>
              <li>
                The eBay listing helper writes a starting point. You&rsquo;re responsible for what you list: check it
                describes your item accurately and follows eBay&rsquo;s rules.
              </li>
              <li>The catalog is kept by hand and may have mistakes. Corrections are welcome.</li>
            </ul>
          ),
        },
        {
          id: "others",
          title: "Displate, eBay and other sites",
          body: (
            <p>
              Shardfolio isn&rsquo;t affiliated with, endorsed by or sponsored by Displate, eBay, Mercari or any other
              site it links to. Their names and trademarks belong to their owners, and their own terms apply when you
              use them. Shard artwork belongs to Displate and the respective rights holders; it&rsquo;s shown straight
              from Displate&rsquo;s site, not copied here.
            </p>
          ),
        },
        {
          id: "copyright",
          title: "Copyright and takedown requests",
          body: (
            <p>
              If you believe something on Shardfolio infringes your rights, contact{" "}
              <ContactEmail subject={SUBJECTS.takedown} /> with what it is,
              where it appears on the site, and how to reach you. Valid requests are handled promptly, and accounts
              that repeatedly post infringing material are removed.
            </p>
          ),
        },
        {
          id: "warranty",
          title: "No warranty, and limits on liability",
          body: (
            <>
              <p>
                Shardfolio is provided free and &ldquo;as is&rdquo;, without warranties of any kind. It may have
                mistakes, go down, change or stop at any time.
              </p>
              <p>
                As far as the law allows, Shardfolio and the person who runs it aren&rsquo;t liable for indirect or
                consequential losses, for losses from deals between collectors, or for lost data. Any liability is
                limited to US$50 in total. Some places don&rsquo;t allow these limits, so they may not all apply to
                you.
              </p>
            </>
          ),
        },
        {
          id: "ending",
          title: "Ending your account",
          body: (
            <p>
              You can delete your account at any time from your{" "}
              <Link href="/account/" className={a}>
                account page
              </Link>
              . Shardfolio can suspend or close accounts that break these terms, and can end the site altogether.
            </p>
          ),
        },
        {
          id: "changes",
          title: "Changes and contact",
          body: (
            <p>
              These terms may change; the date at the top shows when. Using Shardfolio after a change means you accept
              the new terms. Questions: <ContactEmail />.
            </p>
          ),
        },
      ]}
    />
  );
}
