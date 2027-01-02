import type { Metadata } from "next";
import Link from "next/link";
import { ContactEmail, LegalPage } from "@/components/LegalPage";
import { AI_RECORDS_OPEN, SUBJECTS } from "@/lib/site";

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
      changes={
        <>
          {AI_RECORDS_OPEN && "Added AI art records: what a label means, and how artists can answer one. Before that: "}
          Covered Limited Editions: offering and trading copies, their values, and where their details come from.
        </>
      }
      sections={[
        {
          id: "using",
          title: "Using Shardfolio",
          body: (
            <ul>
              <li>
                You must be at least 13 to make an account. If you&rsquo;re under 18, you need a parent or
                guardian&rsquo;s permission before you trade or sell with other collectors.
              </li>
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
                You own what you add: your bio, page settings, offers, sale reports, set ideas, backing plate ideas,
                pings, reports and the rest. You give Shardfolio
                permission to store it and show it on the site, as your settings allow, for as long as it&rsquo;s
                here.
              </p>
              <p>Don&rsquo;t post anything that:</p>
              <ul>
                <li>is illegal, hateful, harassing or sexually explicit;</li>
                <li>infringes someone else&rsquo;s copyright, trademark or privacy;</li>
                <li>is spam, a scam, or meant to mislead, including fake offers or false sale reports;</li>
                <li>claims or offers a shard or Limited Edition copy you don&rsquo;t have;</li>
                <li>shares someone else&rsquo;s personal information;</li>
                <li>links a Displate artist page that isn&rsquo;t yours;</li>
                <li>claims the AI Free seal when AI was used in any of your work;</li>
                <li>
                  is a false or malicious report about another collector, or a sale you didn&rsquo;t see happen
                  (sales loggers included){AI_RECORDS_OPEN ? ";" : "."}
                </li>
                {AI_RECORDS_OPEN && (
                  <li>says an artist did or didn&rsquo;t use AI without a real source you&rsquo;ve seen yourself.</li>
                )}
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
                shipping or messages, hold money, or check who collectors are or what they&rsquo;re offering. That
                includes a Limited Edition copy&rsquo;s number, condition, box and certificate: they&rsquo;re what the
                collector entered. Every deal is between you and the other collector, and you take on its risk.
              </p>
              <p>
                Shardfolio isn&rsquo;t responsible for deals that go wrong, including items that are lost, damaged,
                not as described or never sent, or payments that don&rsquo;t arrive. Before you trade, read{" "}
                <Link href="/about/#safety" className={a}>
                  Trading safely
                </Link>
                , and use payment methods and marketplaces that protect you.
              </p>
              <p>
                Offers can be out of date: a collector may have traded or sold something before they see your ping. An
                offer, and anything you list as what you&rsquo;d put in, is a starting point for a conversation,
                not a binding deal until you both agree to one.
              </p>
            </>
          ),
        },
        {
          id: "pings",
          title: "Pings and reports",
          body: (
            <>
              <ul>
                <li>
                  &ldquo;I&rsquo;m interested&rdquo; sends a ping that shares your username and Discord username with
                  the collector, and anything you list for a trade. Ping only about offers you&rsquo;re really
                  interested in.
                </li>
                <li>
                  Don&rsquo;t use pings to spam or harass anyone, or to collect Discord usernames. Collectors can turn
                  pings off or block you, and pinging is limited each day.
                </li>
                <li>
                  If a deal goes wrong or someone behaves badly, report them from the ping or their page. Reports go to
                  Shardfolio&rsquo;s admins only and are never published.
                </li>
                <li>
                  Shardfolio can&rsquo;t check what happened in a deal made off the site. It doesn&rsquo;t settle
                  disputes or get money back, and doesn&rsquo;t have to act on any report. It may suspend an account,
                  and tell the collectors who exchanged pings with it that it was suspended. A suspension or warning
                  isn&rsquo;t a public finding that anyone did wrong.
                </li>
              </ul>
            </>
          ),
        },
        {
          id: "estimates",
          title: "Values, odds and listings are estimates",
          body: (
            <ul>
              <li>
                Shard and Limited Edition values come from sales collectors report and may be incomplete or wrong. They&rsquo;re a guide,
                not an appraisal or an offer to buy. A Limited Edition&rsquo;s store price is what Displate charges, and an
                asking price is only what a collector hopes to get.
              </li>
              <li>Pull rates and box counts are estimates for comparison, not guarantees of what any box contains.</li>
              <li>
                eBay listings shown on the site come from eBay and may be out of date or matched to the wrong shard or
                Limited Edition.
              </li>
              <li>
                The eBay listing helper writes a starting point. You&rsquo;re responsible for what you list: check it
                describes your item accurately and follows eBay&rsquo;s rules.
              </li>
              <li>
                The shard catalog is kept by hand. Limited Edition details, including how many copies are left, are
                read from Displate&rsquo;s public pages and can be out of date. Either may have mistakes, so check with
                Displate before you buy. Corrections are welcome.
              </li>
              <li>
                The shine, glow and other effects on Limited Edition art are simulated from the listed finishes. The
                real one will look different.
              </li>
              <li>
                Achievements and page titles are for fun. They have no value, and can be corrected or taken back.
              </li>
            </ul>
          ),
        },
        {
          id: "others",
          title: "Displate, eBay and other sites",
          body: (
            <>
            <p>
              Shardfolio isn&rsquo;t affiliated with, endorsed by or sponsored by Displate, eBay, Mercari or any other
              site it links to. Their names and trademarks belong to their owners, and their own terms apply when you
              use them. Shard and Limited Edition artwork belongs to Displate and the respective rights holders; it&rsquo;s shown straight
              from Displate&rsquo;s site, not copied here.
            </p>
            <p>
              Backing plate ideas link to designs for sale on Displate, and their art is shown from Displate&rsquo;s
              site too. Shardfolio earns nothing from these links. If a design leaves Displate, its plates are hidden
              here automatically and whoever suggested them gets a notice. A linked Displate artist page is shown only
              after Shardfolio has checked it, and can be withdrawn if it turns out not to be yours.
            </p>
            <p>
              The artist search lists artists Displate marks as verified, and leads to their pages there. Being listed
              doesn&rsquo;t mean an artist works with or endorses Shardfolio. Artists can ask to be left out.
            </p>
            <p>
              An AI Free seal is either the artist&rsquo;s own word or given by Shardfolio, and their page says which. It
              isn&rsquo;t a guarantee: we can&rsquo;t check how every artwork was made, and we remove a seal that turns out
              to be wrong. Most artists haven&rsquo;t been asked, so not having one means nothing.
            </p>
            </>
          ),
        },
        ...(AI_RECORDS_OPEN
          ? [
              {
                id: "ai-records",
                title: "AI art records",
                body: (
                  <>
                    <p>
                      A label on a design repeats what a linked source says: the artist&rsquo;s own statement, or what a
                      named tool found. It isn&rsquo;t Shardfolio&rsquo;s opinion of the work or the artist, and having no
                      label means nothing either way. Sources can be wrong or out of date.
                    </p>
                    <p>
                      AI detection tools can be flawed. They can report AI in art made entirely by a person, especially
                      from a small or low-quality image. We show the details of each check so you can judge for yourself.
                      Don&rsquo;t treat a result as proof, or use one to harass anyone.
                    </p>
                    <p>
                      Artists whose Displate page we&rsquo;ve checked can say how their own work is made. Those are their
                      words, and we don&rsquo;t check them. Only say what&rsquo;s true of your own work.
                    </p>
                    <p>
                      Artists can dispute a label or reply to it from the design&rsquo;s record, without an account. We
                      check each one, and withdraw labels whose source doesn&rsquo;t hold up.
                    </p>
                  </>
                ),
              },
            ]
          : []),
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
            <>
              <p>
              You can delete your account at any time from your{" "}
              <Link href="/account/" className={a}>
                account page
              </Link>
              . Shardfolio can suspend or close accounts that break these terms or put other collectors at risk, and
              can end the site altogether.
            </p>
            <p>
              A suspended account is signed out and can&rsquo;t sign in, its collection (Limited Editions included) and offers go private, its
              set ideas, backing plate ideas, artist page link, sale reports and pings stop showing, and the collectors it exchanged pings with may be told
              it was suspended. If you think a suspension or removal was a mistake, contact{" "}
              <ContactEmail /> and it will be looked at again.
            </p>
            </>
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
