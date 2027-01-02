import type { Metadata } from "next";
import Link from "next/link";
import { ContactEmail, LegalPage } from "@/components/LegalPage";
import { AI_RECORDS_OPEN, contactHref, SUBJECTS } from "@/lib/site";

export const metadata: Metadata = {
  title: "Privacy Policy",
  description: "What Shardfolio collects, who can see it, who helps run the site, and how to delete your data.",
};

const a = "font-medium text-accent hover:underline";

export default function PrivacyPage() {
  return (
    <LegalPage
      title="Privacy Policy"
      intro={
        <p>
          Shardfolio is a free, fan-made site run by an individual collector. It collects only what it needs to
          track your collection and connect you with other collectors. It has no ads and no tracking, and your
          data is never sold.
        </p>
      }
      other={{ href: "/terms/", label: "Terms of Service" }}
      changes={
        <>
          {AI_RECORDS_OPEN && "Added AI art reports, artists’ statements and answers to AI labels: what we store, and who sees it. Before that: "}
          Covered Limited Editions: what we store about each copy you own, offer or want and the sales you report, and who can see it. Also
          spelled out the country you ship from, what admins can see, and what hiding a tab does.
        </>
      }
      sections={[
        {
          id: "collect",
          title: "What we collect",
          body: (
            <>
              <p>When you make an account and use the site, Shardfolio stores:</p>
              <ul>
                <li>
                  <strong>Your account:</strong> your email address, your username, and the display name and bio
                  you choose to add.
                </li>
                <li>
                  <strong>Your collection:</strong> which shards you own and how many, your favorites, wishlist,
                  duplicates and misprints, and any private notes you write.
                </li>
                <li>
                  <strong>Your Limited Editions:</strong> which you want, and each copy you own, with its number,
                  condition, box, certificate and what you paid, if you add them.
                </li>
                <li>
                  <strong>Offers:</strong> shards, sets and Limited Editions you put up for trade or sale, with your asking prices
                  and any listing links you add, and the country you ship from, if you set it.
                </li>
                <li>
                  <strong>Contact handles</strong> you choose to add (eBay, Mercari, Reddit, Discord, Instagram)
                  and a short contact note.
                </li>
                <li>
                  <strong>Sales you report:</strong> the shard or Limited Edition, price, date, where it sold, how it sold
                  (auction, Buy It Now or offer), a Limited Edition&rsquo;s condition if you add it, and an optional link. If an admin makes you a sales logger, that too, and since when.
                </li>
                <li>
                  <strong>Set ideas</strong> you make, the ideas you like, and ideas you report.
                </li>
                <li>
                  <strong>Backing plate ideas</strong> you suggest: the Displate design, its size, finish and
                  orientation, the sets it&rsquo;s for, style tags, your note and how you laid shards on it; plus the
                  plates you like and plates you report.
                </li>
                <li>
                  <strong>Your Displate artist page,</strong> if you link one, and whether it&rsquo;s been approved (with
                  our note if it wasn&rsquo;t).
                </li>
                <li>
                  <strong>Your AI Free seal,</strong> if you say you don&rsquo;t use AI in your work: that you said it, and
                  when. It&rsquo;s public on your artist page here until you take it back, unlink the page or delete your
                  account.
                </li>
                <li>
                  <strong>Notices</strong> we show you in the bell, such as a plate of yours being removed by
                  Displate, and when you saw them.
                </li>
                <li>
                  <strong>Who you follow:</strong> the collectors you choose to follow.
                </li>
                <li>
                  <strong>Pings:</strong> when you press &ldquo;I&rsquo;m interested&rdquo; on an offer, who it went
                  to, what it was about, whether you want to buy or trade, any of your shards or Limited Editions you list as
                  what you&rsquo;d put in, and your Discord username as it was then; how the collector answered; and
                  anyone you block from pinging you.
                </li>
                <li>
                  <strong>Reports:</strong> if you report a collector, what you chose and wrote, and the ping it was
                  about. If a collector you exchanged pings with is suspended, the warning we showed you.
                </li>
                {AI_RECORDS_OPEN && (
                  <>
                    <li>
                      <strong>AI art reports:</strong> if you send one about a Displate design, what you found, your link
                      and what you wrote, and what we decided. Only admins see who sent it. If you delete your account,
                      the report stays without your name.
                    </li>
                    <li>
                      <strong>Artists&rsquo; statements about AI:</strong> if your Displate artist page is approved, what you
                      say about how your own work is made. It&rsquo;s public, with your artist name, until you take it back,
                      unlink the page or delete your account.
                    </li>
                    <li>
                      <strong>Answers to an AI label,</strong> which you can send without an account: who you say you are,
                      your email, what you wrote and any link. Only admins see them, except a reply you ask us to show.
                      Your email is only for answering you, and is removed from the site&rsquo;s database once it&rsquo;s dealt with.
                    </li>
                  </>
                )}
                <li>
                  <strong>Achievements:</strong> which you&rsquo;ve earned and when. They show with your collection
                  when it&rsquo;s public.
                </li>
                <li>
                  <strong>Page settings:</strong> how your collector page looks (header background, accent colour,
                  the title you pick, which tab opens first, and your Limited Editions wall).
                </li>
                <li>
                  <strong>Your listing wording</strong> if you save it in the eBay listing helper.
                </li>
                <li>
                  <strong>A record of collection milestones</strong> (shards added, sets completed). When your
                  collection is public, Community shows these as recent activity, along with Limited Editions you add
                  (never what you paid, or a copy&rsquo;s number).
                </li>
              </ul>
              <p>
                You don&rsquo;t need an account to browse the catalog, the Marketplace or collectors&rsquo; public
                pages.
              </p>
            </>
          ),
        },
        {
          id: "visible",
          title: "Who can see what",
          body: (
            <>
              <p>
                New collections start <strong>private</strong>. You choose on your{" "}
                <Link href="/account/" className={a}>
                  account page
                </Link>{" "}
                whether to make yours public.
              </p>
              <ul>
                <li>
                  <strong>Public:</strong> anyone can see your page: your username, display name and bio, the
                  shards you own, favorites, duplicates, wishlist and misprints, the Limited Editions you own (with
                  condition, box and certificate) or want, what you&rsquo;ve offered (with asking
                  prices, listing links and the country you ship from), your achievements and your page settings.
                  You&rsquo;re listed in Community, and your offers show in the Marketplace. Hiding a tab tidies your
                  page, but what&rsquo;s in it is still public: it can show elsewhere, such as in trade matches.
                </li>
                <li>
                  <strong>Private:</strong> no other collector sees your collection or your offers.
                  Shardfolio&rsquo;s admins can see what you offer when they review an account.
                </li>
                <li>
                  <strong>Always private:</strong> your email address, your notes, what you paid for a Limited Edition,
                  the number of any copy unless you choose to show it, your saved listing wording and who
                  you follow. Other collectors never see these, and nobody can see who follows them. Shardfolio&rsquo;s
                  admins can look up your email address, and can export the rest to answer a request for your data.
                </li>
                <li>
                  <strong>Signed-in collectors only:</strong> your contact handles.
                </li>
                <li>
                  <strong>Pings:</strong> only you and the collector you pinged see a ping. They see your username,
                  your Discord username and, for a trade, the shards and Limited Editions you listed as what you&rsquo;d put
                  in (never a copy&rsquo;s number), even if your collection is private. So only list what
                  you&rsquo;re happy for them to know you have. You
                  see only whether they answered.
                </li>
                <li>
                  <strong>Reports</strong> are seen only by Shardfolio&rsquo;s admins. We never publish them or tell
                  the collector who reported them. If we suspend a collector, the people they exchanged pings with in
                  the last 90 days may be told they were suspended, by username, with no reason given.
                </li>
                <li>
                  <strong>Sale reports</strong> feed shard and Limited Edition values and recent-sales lists, without your name. Set ideas and backing plate
                  ideas you publish are public, with your username. Who liked a plate is private; only the count
                  shows.
                </li>
                <li>
                  <strong>Your Displate artist page,</strong> once approved, is public: it shows on your collector
                  page, and backing plates of your designs name you, even if your collection is private. Until
                  it&rsquo;s approved only you and Shardfolio&rsquo;s admins see it.
                </li>
              </ul>
            </>
          ),
        },
        {
          id: "use",
          title: "How we use it",
          body: (
            <ul>
              <li>To run the site: your collection, set progress, offers, values and Community.</li>
              <li>
                To show you notices on the site: the bell counts new pings, answers to your pings, warnings meant
                for you, and notices about your backing plates and artist page.
              </li>
              <li>To sign you in. The only emails Shardfolio sends are sign-in links; there&rsquo;s no newsletter or marketing.</li>
              <li>
                To keep the site working and safe, for example removing spam or false sale reports, and reviewing
                reports about collectors. When an account is suspended, that can include telling the collectors it
                exchanged pings with, so they don&rsquo;t send anything on an open deal.
              </li>
            </ul>
          ),
        },
        {
          id: "providers",
          title: "Services that help run the site",
          body: (
            <>
              <p>Shardfolio doesn&rsquo;t sell or share your data with advertisers. A few services handle it on its behalf:</p>
              <ul>
                <li>
                  <strong>Supabase</strong> stores the database and handles sign-in. Like most services, it keeps
                  technical logs (such as IP addresses and sign-in times) for security.
                </li>
                <li>
                  <strong>Brevo</strong> sends the sign-in emails, so it receives your email address.
                </li>
                <li>
                  <strong>GitHub Pages</strong> hosts the site and may log visits (such as IP addresses) as any web
                  host does.
                </li>
              </ul>
              <p>
                Shard and Limited Edition art loads straight from Displate&rsquo;s servers, and eBay listing photos from eBay&rsquo;s, so
                your browser contacts them when you view those images. Links out to Displate, eBay, Mercari and
                other sites follow those sites&rsquo; own privacy policies.
              </p>
              <p>
                When you add a Displate design link, Shardfolio&rsquo;s server reads that design&rsquo;s public page
                (its name, artist and picture), and once a day it looks the design up again to hide plates whose
                design Displate has removed. These requests send Displate only the design&rsquo;s address, nothing
                about you.
              </p>
              <p>
                If you&rsquo;re a verified artist on Displate, the artist search and your page here show what your public
                page there does: your name, picture, artworks and collections, with links to buy them. We read those
                pages from time to time to keep up. To be left out, email us.
              </p>
              <p>
                These services may store data outside your country. We may also share information if the law
                requires it.
              </p>
            </>
          ),
        },
        {
          id: "storage",
          title: "Cookies and browser storage",
          body: (
            <p>
              Shardfolio uses no advertising or tracking cookies and no analytics. Your browser keeps your sign-in
              session and a few small preferences (such as having read the trading safety tips) in its own storage,
              so the site remembers you. Signing out clears your session. When you&rsquo;re signed in, which tips and
              guides you&rsquo;ve dismissed are also kept on your account, so they don&rsquo;t come back on another
              device.
            </p>
          ),
        },
        {
          id: "delete",
          title: "Keeping and deleting your data",
          body: (
            <>
              <p>
                Your data stays until you change or delete it. You can delete your account at any time from your{" "}
                <Link href="/account/" className={a}>
                  account page
                </Link>
                . That removes your profile, collection (Limited Editions included), notes, offers, contact handles, sale reports, set ideas, backing
                plate ideas (and their likes), the plates you liked or reported, your artist page link{AI_RECORDS_OPEN && ", what you said about AI and your own work"}, follows, pings
                (sent and received), notices, page settings, achievements and saved wording. Copies can linger in our
                providers&rsquo; backups for a short while before they cycle out.
              </p>
              <p>
                Pings stay until you or the other collector deletes their account. Reports you made about other
                collectors are kept after you delete your account, without your name, so admins still have the record.
                If an account is suspended or removed for breaking the Terms, a short record (the username, what
                happened and why) is kept so repeat problems can be spotted. If an admin removes something you added,
                such as an offer, that record includes what it was.
              </p>
              <p>
                You can also ask for a copy of your data, or for anything to be corrected or deleted, by contacting{" "}
                <ContactEmail subject={SUBJECTS.privacy} />. Depending on where you live (for example the EU, UK or California), you may have
                these rights by law; Shardfolio honors them for everyone. Requests are answered within 30 days,
                usually much sooner.
              </p>
              <p>
                <a
                  href={contactHref(
                    SUBJECTS.privacy,
                    "Your Shardfolio username:\n\nWhat you'd like (a copy of your data, a correction, or deletion):\n\n",
                  )}
                  className="inline-flex h-9 items-center rounded-full border border-ink/15 bg-surface px-4 text-sm font-semibold no-underline hover:border-ink"
                >
                  Make a privacy request
                </a>
              </p>
            </>
          ),
        },
        {
          id: "children",
          title: "Children",
          body: (
            <p>
              Shardfolio isn&rsquo;t meant for children under 13, and doesn&rsquo;t knowingly collect their data. If
              you think a child under 13 has an account, contact <ContactEmail subject={SUBJECTS.privacy} /> and it will be deleted.
              Collectors under 18 need a parent or guardian&rsquo;s permission to trade or sell (see the{" "}
              <Link href="/terms/#using" className={a}>
                Terms
              </Link>
              ).
            </p>
          ),
        },
        {
          id: "changes",
          title: "Changes and contact",
          body: (
            <p>
              If this policy changes, the date at the top changes too, and big changes will be noted on the site.
              Questions or requests: <ContactEmail subject={SUBJECTS.privacy} />.
            </p>
          ),
        },
      ]}
    />
  );
}
