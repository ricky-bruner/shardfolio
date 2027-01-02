"use client";

import Link from "next/link";
import { blockPings, interestDiscordChanged, loadBlocks } from "@/lib/interest";
import { useRouter } from "next/navigation";
import { useEffect, useMemo, useState } from "react";
import { siteUrl, useAuth, type Profile } from "@/lib/auth";
import { useCollection } from "@/lib/collection";
import { editionName, TIER_LABEL } from "@/lib/editions";
import { CONDITION_LABEL, type Copy, useEditionsById, useMyEditions } from "@/lib/myEditions";
import { BIO_MAX, cleanUsername, DISPLAY_NAME_MAX, USERNAME_RE } from "@/lib/profile";
import {
  type ArtistLink,
  displateArtistUrl,
  loadMyArtistLink,
  parseArtistNick,
  removeArtistLink,
  saveArtistLink,
} from "@/lib/artists";
import { AI_RECORDS_OPEN } from "@/lib/site";
import { AiFreeClaim } from "./AiFreeClaim";
import { supabase } from "@/lib/supabase";
import { PageBand } from "../PageBand";
import { Avatar } from "../UserMenu";
import { countryName, OFFER_LABEL, SHIP_COUNTRIES } from "@/lib/market";
import {
  CONTACT_FIELDS,
  EMPTY_CONTACTS,
  hasContacts,
  loadContacts,
  NOTE_MAX,
  saveContacts,
  type Contacts,
} from "@/lib/contacts";

/** The catalog fields the collection export needs. */
export type ExportShard = {
  shard_id: number;
  item_code: string;
  name: string;
  rarity: string;
  set: string;
  creator: string;
  drop_type: string;
  misprints: { id: number; kind: "box" | "shard" | "prototype"; label: string }[];
};

export function AccountView({ shards }: { shards: ExportShard[] }) {
  const { ready, user, profile } = useAuth();

  if (!ready) {
    return (
      <PageBand className="py-10 sm:py-16">
        <p className="text-white/60">Loading your account…</p>
      </PageBand>
    );
  }

  if (!user) {
    return (
      <>
        <AccountBand title="Account settings" />
        <div className="mx-auto max-w-3xl px-4 py-10 sm:px-6">
          <Card title="Signed out">
            <p className="text-muted">
              <Link href="/signin/" className="font-medium text-accent hover:underline">
                Sign in
              </Link>{" "}
              to manage your profile, privacy and account.
            </p>
          </Card>
        </div>
      </>
    );
  }

  const name = profile?.username ?? user.email ?? "You";

  return (
    <>
      <AccountBand
        title="Account settings"
        avatar={name}
        subtitle={profile?.username ? `@${profile.username}` : user.email}
      />
      <div className="mx-auto max-w-3xl space-y-6 px-4 py-10 sm:px-6">
        {/* Remount when the saved profile changes so the form starts from it. */}
        {profile && <ProfileCard key={profile.username ?? ""} profile={profile} />}
        {profile && <ContactCard profile={profile} />}
        {profile && <ArtistCard profile={profile} />}
        {profile && <PingsCard profile={profile} />}
        {profile && <VisibilityCard profile={profile} />}
        <EmailCard />
        <ExportCard shards={shards} />
        <SessionsCard />
        <DeleteCard />
      </div>
    </>
  );
}

function AccountBand({
  title,
  avatar,
  subtitle,
}: {
  title: string;
  avatar?: string;
  subtitle?: string | null;
}) {
  return (
    <PageBand className="py-6 sm:py-10 md:py-12">
      <div className="flex items-center gap-5">
        {avatar && (
          <span className="rounded-full p-1 ring-2 ring-white/20">
            <Avatar name={avatar} size={64} />
          </span>
        )}
        <div className="min-w-0">
          <p className="text-xs font-semibold uppercase tracking-[0.2em] text-[#b9a9ff]">
            Your account
          </p>
          <h1 className="font-display mt-1 text-4xl font-extrabold tracking-tight sm:text-5xl">
            {title}
          </h1>
          {subtitle && <p className="mt-1 truncate text-white/60">{subtitle}</p>}
        </div>
      </div>
    </PageBand>
  );
}

function Card({
  title,
  description,
  danger = false,
  children,
}: {
  title: string;
  description?: React.ReactNode;
  danger?: boolean;
  children: React.ReactNode;
}) {
  const id = title.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  // Links like /account/#contact land here once the card has rendered.
  useEffect(() => {
    if (window.location.hash === `#${id}`) document.getElementById(id)?.scrollIntoView({ block: "start" });
  }, [id]);
  return (
    <section
      id={id}
      className={`scroll-mt-24 rounded-3xl border bg-surface p-6 shadow-[0_18px_40px_-30px_rgb(23_21_28/0.45)] sm:p-8 ${
        danger ? "border-red-200" : "border-line"
      }`}
    >
      <h2
        className={`font-display text-2xl font-bold tracking-tight ${danger ? "text-red-800" : ""}`}
      >
        {title}
      </h2>
      {description && <p className="mt-1 text-sm text-muted">{description}</p>}
      <div className="mt-5">{children}</div>
    </section>
  );
}

const inputBox =
  "rounded-xl border border-line bg-paper/40 px-4 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft";
const primaryButton =
  "h-10 rounded-full bg-ink px-5 text-sm font-semibold text-white hover:bg-ink/85 disabled:opacity-50";
const outlineButton =
  "h-10 rounded-full border border-ink/15 px-5 text-sm font-semibold hover:bg-ink hover:text-white disabled:opacity-50";

function Status({ ok, error }: { ok?: string | null; error?: string | null }) {
  if (error)
    return (
      <p role="alert" className="text-sm text-red-700">
        {error}
      </p>
    );
  if (ok)
    return (
      <p role="status" className="text-sm text-emerald-700">
        {ok}
      </p>
    );
  return null;
}

// --- Profile -------------------------------------------------------------------

function ProfileCard({ profile }: { profile: Profile }) {
  const { refreshProfile } = useAuth();
  const [username, setUsername] = useState(profile.username ?? "");
  const [displayName, setDisplayName] = useState(profile.display_name ?? "");
  const [bio, setBio] = useState(profile.bio ?? "");
  const [shipsFrom, setShipsFrom] = useState(profile.ships_from ?? "");
  const [saving, setSaving] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const validUsername = USERNAME_RE.test(username);
  const changed =
    username !== (profile.username ?? "") ||
    displayName.trim() !== (profile.display_name ?? "") ||
    bio.trim() !== (profile.bio ?? "") ||
    shipsFrom !== (profile.ships_from ?? "");

  return (
    <Card
      title="Profile"
      description="How other collectors see you on your public page and in Community."
    >
      <form
        className="space-y-5"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!validUsername || !changed) return;
          setSaving(true);
          setOk(null);
          setError(null);
          const { error: err } = await supabase
            .from("profiles")
            .update({
              username,
              display_name: displayName.trim() || null,
              bio: bio.trim() || null,
              // Only sent when changed, so saving works before the offers migration.
              ...(shipsFrom !== (profile.ships_from ?? "") ? { ships_from: shipsFrom || null } : {}),
            })
            .eq("id", profile.id);
          setSaving(false);
          if (err) {
            setError(
              err.code === "23505"
                ? "That username is taken. Try another."
                : "Couldn't save your profile. Please try again.",
            );
            return;
          }
          setOk("Saved.");
          await refreshProfile();
        }}
      >
        <label className="block">
          <span className="text-sm font-medium">Username</span>
          <div className={`mt-1 flex h-11 items-center ${inputBox}`}>
            <span className="text-muted">@</span>
            <input
              value={username}
              onChange={(e) => {
                setUsername(cleanUsername(e.target.value));
                setOk(null);
              }}
              maxLength={24}
              autoComplete="username"
              className="ml-0.5 h-full flex-1 bg-transparent outline-none"
              placeholder="shard_hunter"
            />
          </div>
          <span className={`mt-1 block text-xs ${validUsername ? "text-muted" : "text-red-700"}`}>
            3–24 characters: lowercase letters, numbers and underscores.
          </span>
        </label>

        <label className="block">
          <span className="text-sm font-medium">Display name</span>
          <span className="text-sm text-muted"> (optional)</span>
          <div className={`mt-1 flex h-11 items-center ${inputBox}`}>
            <input
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setOk(null);
              }}
              maxLength={DISPLAY_NAME_MAX}
              autoComplete="nickname"
              className="h-full flex-1 bg-transparent outline-none"
              placeholder="Alex"
            />
          </div>
        </label>

        <label className="block">
          <span className="text-sm font-medium">Bio</span>
          <span className="text-sm text-muted"> (optional)</span>
          <div className={`mt-1 py-2.5 ${inputBox}`}>
            <textarea
              value={bio}
              onChange={(e) => {
                setBio(e.target.value);
                setOk(null);
              }}
              maxLength={BIO_MAX}
              rows={3}
              className="block w-full resize-y bg-transparent outline-none"
              placeholder="Chasing every Ultra-Rare…"
            />
          </div>
          <span className="mt-1 block text-right text-xs text-muted tabular-nums">
            {bio.length}/{BIO_MAX}
          </span>
        </label>

        <label className="block">
          <span className="text-sm font-medium">Ships from</span>
          <span className="text-sm text-muted"> (optional, shown with what you offer)</span>
          <div className={`mt-1 flex h-11 items-center ${inputBox}`}>
            <select
              value={shipsFrom}
              onChange={(e) => {
                setShipsFrom(e.target.value);
                setOk(null);
              }}
              className="h-full flex-1 bg-transparent outline-none"
            >
              <option value="">Not shown</option>
              {[...new Set([...SHIP_COUNTRIES, ...(profile.ships_from ? [profile.ships_from] : [])])]
                .map((c) => [c, countryName(c)] as const)
                .sort((a, b) => a[1].localeCompare(b[1]))
                .map(([c, name]) => (
                  <option key={c} value={c}>
                    {name}
                  </option>
                ))}
            </select>
          </div>
        </label>

        <div className="flex flex-wrap items-center gap-4">
          <button type="submit" disabled={!validUsername || !changed || saving} className={primaryButton}>
            {saving ? "Saving…" : "Save profile"}
          </button>
          <Status ok={ok} error={error} />
        </div>
      </form>
    </Card>
  );
}

// --- Contact ---------------------------------------------------------------------

function ContactCard({ profile }: { profile: Profile }) {
  const { user } = useAuth();
  // undefined: loading; null: not available yet (before the migration).
  const [saved, setSaved] = useState<Contacts | null | undefined>(undefined);
  const [form, setForm] = useState<Record<string, string>>({});
  // Whether you already have a contacts row (update it) or not (add one).
  const [exists, setExists] = useState(false);
  const [saving, setSaving] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadContacts(user.id).then((c) => {
      if (c === undefined) return setSaved(null);
      setExists(c !== null);
      const start = c ?? EMPTY_CONTACTS;
      setSaved(start);
      setForm(Object.fromEntries(Object.entries(start).map(([k, v]) => [k, v ?? ""])));
    });
  }, [user]);

  if (!user || saved === null) return null;

  const cleaned: Contacts = {
    ...EMPTY_CONTACTS,
    ...Object.fromEntries(CONTACT_FIELDS.map((f) => [f.key, f.clean(form[f.key] ?? "") || null])),
    note: (form.note ?? "").trim() || null,
  };
  const invalid = CONTACT_FIELDS.filter((f) => cleaned[f.key] && !f.pattern.test(cleaned[f.key]!));
  const changed =
    !!saved && (Object.keys(cleaned) as (keyof Contacts)[]).some((k) => (cleaned[k] ?? null) !== (saved[k] ?? null));

  return (
    <Card
      title="Contact"
      description={
        <>
          Where other collectors can reach you about trades and sales. Only signed-in collectors see
          these, on your collector page and with your offers
          {profile.is_public ? "" : ", once your collection is public"}. Shardfolio doesn&rsquo;t
          carry messages.
        </>
      }
    >
      {saved === undefined ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : (
        <form
          className="space-y-5"
          onSubmit={async (e) => {
            e.preventDefault();
            setSaving(true);
            setOk(null);
            setError(null);
            const failed = await saveContacts(user.id, cleaned, exists);
            setSaving(false);
            if (failed) setError(failed);
            else {
              setSaved(cleaned);
              setExists(hasContacts(cleaned));
              setForm(Object.fromEntries(Object.entries(cleaned).map(([k, v]) => [k, v ?? ""])));
              setOk("Contact details saved.");
              interestDiscordChanged(cleaned.discord);
            }
          }}
        >
          <div className="grid gap-5 sm:grid-cols-2">
            {CONTACT_FIELDS.map((f) => {
              const bad = invalid.includes(f);
              return (
                <label key={f.key} className="block">
                  <span className="text-sm font-medium">{f.label}</span>
                  <div className={`mt-1 flex h-11 items-center ${inputBox}`}>
                    <input
                      value={form[f.key] ?? ""}
                      onChange={(e) => {
                        setForm({ ...form, [f.key]: e.target.value });
                        setOk(null);
                      }}
                      autoComplete="off"
                      spellCheck={false}
                      className="h-full flex-1 bg-transparent outline-none"
                      placeholder={f.placeholder}
                    />
                  </div>
                  <span className={`mt-1 block text-xs ${bad ? "text-red-700" : "text-muted"}`}>
                    {bad ? `That doesn't look like a ${f.label} ${f.key === "mercari" ? "profile link" : "username"}.` : f.hint}
                  </span>
                </label>
              );
            })}
          </div>
          <label className="block">
            <span className="text-sm font-medium">Note</span>
            <span className="text-sm text-muted"> (optional)</span>
            <div className={`mt-1 flex h-11 items-center ${inputBox}`}>
              <input
                value={form.note ?? ""}
                onChange={(e) => {
                  setForm({ ...form, note: e.target.value });
                  setOk(null);
                }}
                maxLength={NOTE_MAX}
                className="h-full flex-1 bg-transparent outline-none"
                placeholder="Best reached on Discord. Ships worldwide."
              />
            </div>
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={!changed || invalid.length > 0 || saving} className={primaryButton}>
              {saving ? "Saving…" : "Save contact details"}
            </button>
            <Status ok={ok} error={error} />
          </div>
        </form>
      )}
    </Card>
  );
}

// --- Displate artist ---------------------------------------------------------------

function ArtistCard({ profile }: { profile: Profile }) {
  const { user } = useAuth();
  // undefined: loading; null: not available yet (before the migration).
  const [link, setLink] = useState<ArtistLink | null | undefined>(undefined);
  const [ready, setReady] = useState(false);
  const [input, setInput] = useState("");
  const [saving, setSaving] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!user) return;
    loadMyArtistLink(user.id).then((l) => {
      setReady(l !== undefined);
      setLink(l ?? null);
      setInput(l ? displateArtistUrl(l.artist_nick) : "");
    });
  }, [user]);

  if (!user || (link !== undefined && !ready)) return null;

  const nick = parseArtistNick(input);
  const same = !!link && !!nick && nick === link.artist_nick;
  // A turned-down link can be sent again unchanged.
  const canSend = !!nick && (!same || link?.status === "rejected");

  async function send() {
    if (!user || !nick) return;
    setSaving(true);
    setOk(null);
    setError(null);
    const failed = await saveArtistLink(user.id, nick, !!link);
    setSaving(false);
    if (failed) return setError(failed);
    setLink({ artist_nick: nick, status: "pending", review_note: null, reviewed_at: null });
    setInput(displateArtistUrl(nick));
    setOk("Sent for review. It shows once it's approved.");
  }

  async function remove() {
    if (!user) return;
    setSaving(true);
    setOk(null);
    setError(null);
    const failed = await removeArtistLink(user.id);
    setSaving(false);
    if (failed) return setError(failed);
    setLink(null);
    setInput("");
    setOk("Artist page removed.");
  }

  return (
    <Card
      title="Displate artist"
      description={
        <>
          Sell your own designs on Displate? Link your artist page. Once we&rsquo;ve checked it&rsquo;s you, your
          collector page links to your Displate shop, backing plate ideas that use your designs credit you, and
          verified artists who don&rsquo;t use AI can add the AI Free seal to their page here.
        </>
      }
    >
      {link === undefined ? (
        <p className="text-sm text-muted">Loading…</p>
      ) : !profile.username ? (
        <p className="text-sm text-muted">Pick a username above first.</p>
      ) : (
        <form
          className="space-y-4"
          onSubmit={(e) => {
            e.preventDefault();
            if (canSend) send();
          }}
        >
          {link && (
            <p className="text-sm">
              {link.status === "approved" ? (
                <span className="text-emerald-700">
                  Approved: it shows on your collector page.
                  {(AI_RECORDS_OPEN || profile.role === "admin") && (
                    <>
                      {" "}
                      <Link href="/ai-art/" className="font-medium text-accent hover:underline">
                        Say whether you use AI in your work
                      </Link>
                    </>
                  )}
                </span>
              ) : link.status === "pending" ? (
                <span className="text-muted">Waiting for review. We check that the artist page is yours.</span>
              ) : (
                <span className="text-red-700">
                  Not approved{link.review_note ? `: ${link.review_note}` : "."} You can change it, or send it
                  again.
                </span>
              )}
            </p>
          )}
          <label className="block">
            <span className="text-sm font-medium">Your Displate artist page</span>
            <div className={`mt-1 flex h-11 items-center ${inputBox}`}>
              <input
                value={input}
                onChange={(e) => {
                  setInput(e.target.value);
                  setOk(null);
                  setError(null);
                }}
                autoComplete="off"
                spellCheck={false}
                className="h-full flex-1 bg-transparent outline-none"
                placeholder="https://displate.com/artist/yourname"
              />
            </div>
            <span className={`mt-1 block text-xs ${input.trim() && !nick ? "text-red-700" : "text-muted"}`}>
              {input.trim() && !nick
                ? "Paste the link to your artist page, like displate.com/artist/yourname."
                : "The page with all your designs. Changing it sends it for review again."}
            </span>
          </label>
          <div className="flex flex-wrap items-center gap-4">
            <button type="submit" disabled={!canSend || saving} className={primaryButton}>
              {saving ? "Saving…" : link?.status === "rejected" && same ? "Send again" : "Send for review"}
            </button>
            {link && (
              <button type="button" onClick={remove} disabled={saving} className={outlineButton}>
                Remove
              </button>
            )}
            <Status ok={ok} error={error} />
          </div>
        </form>
      )}
      {link?.status === "approved" && <AiFreeClaim key={link.artist_nick} />}
    </Card>
  );
}

// --- Pings -----------------------------------------------------------------------

function PingsCard({ profile }: { profile: Profile }) {
  const { refreshProfile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [blocks, setBlocks] = useState<{ username: string; blocked_at: string }[] | null | undefined>(undefined);
  const on = profile.accepts_interest !== false;

  useEffect(() => {
    let cancelled = false;
    loadBlocks().then((b) => !cancelled && setBlocks(b));
    return () => {
      cancelled = true;
    };
  }, []);

  async function toggle() {
    setSaving(true);
    setError(null);
    const { error: err } = await supabase.from("profiles").update({ accepts_interest: !on }).eq("id", profile.id);
    if (err) setError("Couldn't change that. Please try again.");
    else await refreshProfile();
    setSaving(false);
  }

  return (
    <Card
      title="Pings"
      description={
        <>
          Collectors can press &ldquo;I&rsquo;m interested&rdquo; on your offers. You&rsquo;ll see it on your{" "}
          <Link href="/interest/" className="font-medium text-accent hover:underline">
            Interest page
          </Link>{" "}
          with their Discord username, and choose whether to reach out. To ping others, add your Discord
          username above.
        </>
      }
    >
      <label className="flex cursor-pointer items-start gap-3">
        <input
          type="checkbox"
          checked={on}
          disabled={saving}
          onChange={toggle}
          className="mt-1 h-4 w-4 accent-[#5b3cf5]"
        />
        <span>
          <span className="block font-semibold">Let collectors ping me about my offers</span>
          <span className="mt-0.5 block text-sm text-muted">
            Turning this off stops new pings. Ones you&rsquo;ve already had stay on your Interest page.
          </span>
        </span>
      </label>
      {blocks && blocks.length > 0 && (
        <div className="mt-5">
          <p className="text-sm font-medium">Blocked from pinging you</p>
          <ul className="mt-2 divide-y divide-line rounded-xl border border-line">
            {blocks.map((b) => (
              <li key={b.username} className="flex items-center justify-between px-4 py-2 text-sm">
                <span>@{b.username}</span>
                <button
                  type="button"
                  onClick={async () => {
                    if (await blockPings(b.username, false)) {
                      setBlocks((list) => list?.filter((x) => x.username !== b.username));
                    }
                  }}
                  className="text-xs font-semibold text-accent hover:underline"
                >
                  Unblock
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="mt-3">
        <Status error={error} />
      </div>
    </Card>
  );
}

// --- Visibility ------------------------------------------------------------------

function VisibilityCard({ profile }: { profile: Profile }) {
  const { refreshProfile } = useAuth();
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function choose(isPublic: boolean) {
    if (isPublic === profile.is_public || saving) return;
    setSaving(true);
    setError(null);
    const { error: err } = await supabase
      .from("profiles")
      .update({ is_public: isPublic })
      .eq("id", profile.id);
    if (err) setError("Couldn't change your visibility. Please try again.");
    else await refreshProfile();
    setSaving(false);
  }

  const options = [
    {
      value: false,
      label: "Private",
      text: "Only you can see your profile and collection. You aren't listed in Community.",
    },
    {
      value: true,
      label: "Public",
      text: "You're listed in Community, and anyone can see your page: the shards you own, your favorites, duplicates, wishlist and misprints, your Limited Editions, and what you offer. Notes, what you paid and copy numbers you don't show stay private.",
    },
  ];

  return (
    <Card
      title="Collection visibility"
      description="Whether your collection has a public page and is listed in Community."
    >
      <fieldset disabled={saving} className="grid gap-3 sm:grid-cols-2">
        <legend className="sr-only">Who can see your collection</legend>
        {options.map((o) => {
          const active = profile.is_public === o.value;
          return (
            <label
              key={o.label}
              className={`flex cursor-pointer gap-3 rounded-2xl border p-4 transition ${
                active ? "border-accent bg-accent-soft/40 ring-1 ring-accent" : "border-line hover:border-ink/30"
              }`}
            >
              <input
                type="radio"
                name="visibility"
                checked={active}
                onChange={() => choose(o.value)}
                className="mt-1 accent-[#5b3cf5]"
              />
              <span>
                <span className="block font-semibold">{o.label}</span>
                <span className="mt-0.5 block text-sm text-muted">{o.text}</span>
              </span>
            </label>
          );
        })}
      </fieldset>
      <div className="mt-3">
        <Status error={error} />
      </div>
    </Card>
  );
}

// --- Email -----------------------------------------------------------------------

function EmailCard() {
  const { user } = useAuth();
  const [email, setEmail] = useState("");
  const [sending, setSending] = useState(false);
  const [ok, setOk] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  if (!user) return null;

  const next = email.trim().toLowerCase();
  const valid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(next) && next !== user.email;

  return (
    <Card title="Sign-in email" description="Shardfolio signs you in with links sent to this address.">
      <p className="text-sm">
        Current address: <span className="font-semibold">{user.email}</span>
      </p>
      {user.new_email && (
        <p className="mt-2 rounded-xl bg-amber-50 px-4 py-2.5 text-sm text-amber-900">
          Waiting for you to confirm the change to <strong>{user.new_email}</strong>. Open the
          links in the emails we sent.
        </p>
      )}
      <form
        className="mt-5 flex flex-wrap items-end gap-3"
        onSubmit={async (e) => {
          e.preventDefault();
          if (!valid) return;
          setSending(true);
          setOk(null);
          setError(null);
          const { error: err } = await supabase.auth.updateUser(
            { email: next },
            { emailRedirectTo: siteUrl("/account/") },
          );
          setSending(false);
          if (err) {
            setError(
              /rate limit|too many/i.test(err.message)
                ? "Too many emails were sent recently. Please try again later."
                : /already/i.test(err.message)
                  ? "That address is already used by another account."
                  : "Couldn't start the change. Please try again.",
            );
            return;
          }
          setEmail("");
          setOk(
            "Check your inbox. You may get a confirmation link at both your current and new address; the change happens once confirmed.",
          );
        }}
      >
        <label className="block min-w-60 flex-1">
          <span className="text-sm font-medium">New email address</span>
          <div className={`mt-1 flex h-11 items-center ${inputBox}`}>
            <input
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              autoComplete="email"
              className="h-full flex-1 bg-transparent outline-none"
              placeholder="you@example.com"
            />
          </div>
        </label>
        <button type="submit" disabled={!valid || sending} className={`${primaryButton} h-11`}>
          {sending ? "Sending…" : "Change email"}
        </button>
      </form>
      <div className="mt-3">
        <Status ok={ok} error={error} />
      </div>
    </Card>
  );
}

// --- Export --------------------------------------------------------------------

function ExportCard({ shards }: { shards: ExportShard[] }) {
  const mine = useMyEditions();
  const editionIds = useMemo(() => [...mine.copies.map((c) => c.displate_id), ...mine.wishes], [mine.copies, mine.wishes]);
  const { editions } = useEditionsById(editionIds);
  const editionRow = (id: number, c?: Copy) => {
    const e = editions?.get(id);
    return {
      displate_id: id,
      name: e ? editionName(e) : "",
      maker: e?.maker_name ?? "",
      tier: e ? TIER_LABEL[e.tier] : "",
      owned: !!c,
      wishlist: mine.wishes.has(id),
      copy_number: c?.copy_no ?? "",
      run_size: e?.run_size ?? "",
      condition: c?.condition ? CONDITION_LABEL[c.condition] : "",
      box: c?.has_box ?? "",
      certificate: c?.has_certificate ?? "",
      paid_usd: c?.price_paid ?? "",
      offer: c?.offer ? OFFER_LABEL[c.offer] : "",
      asking_usd: c?.asking_price ?? "",
      listing: c?.listing_url ?? "",
    };
  };
  // A row for each copy, then the ones only wished for.
  const editionRows = [
    ...mine.copies.map((c) => editionRow(c.displate_id, c)),
    ...[...mine.wishes].filter((id) => !mine.copiesOf(id).length).map((id) => editionRow(id)),
  ];
  const { loaded, holdings, ownedMisprints } = useCollection();
  const shardRows = shards
    .filter((s) => holdings.has(s.shard_id))
    .map((s) => {
      const h = holdings.get(s.shard_id)!;
      return {
        item_code: s.item_code,
        name: s.name,
        rarity: s.rarity,
        set: s.set,
        creator: s.creator,
        drop_type: s.drop_type,
        owned: h.qty_owned,
        for_trade: h.qty_for_trade,
        favorite: h.is_favorite,
        wishlist: h.on_wishlist,
      };
    });
  // Owned misprints, tracked apart from the shards themselves.
  const misprintRows = shards.flatMap((s) =>
    s.misprints
      .filter((m) => ownedMisprints.has(m.id))
      .map((m) => ({
        item_code: s.item_code,
        name: s.name,
        rarity: s.rarity,
        set: s.set,
        creator: s.creator,
        drop_type: s.drop_type,
        misprint_kind: m.kind,
        misprint: m.label,
        owned: ownedMisprints.get(m.id)!,
      })),
  );
  const count = shardRows.length + misprintRows.length;

  function download(kind: "csv" | "json" | "editions") {
    const date = new Date().toISOString().slice(0, 10);
    const body =
      kind === "json"
        ? JSON.stringify({ exported: date, shards: shardRows, misprints: misprintRows, limited_editions: editionRows }, null, 2)
        : kind === "editions"
          ? toCsv(editionRows)
          : toCsv([
            ...shardRows.map((r) => ({ ...r, misprint_kind: "", misprint: "" })),
            ...misprintRows.map((r) => ({ ...r, for_trade: 0, favorite: false, wishlist: false })),
          ]);
    const blob = new Blob([body], {
      type: kind === "json" ? "application/json" : "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = kind === "editions" ? `shardfolio-limited-editions-${date}.csv` : `shardfolio-collection-${date}.${kind}`;
    a.click();
    URL.revokeObjectURL(url);
  }

  return (
    <Card
      title="Export your collection"
      description="Download every shard you've marked as owned, favorite or wishlisted, plus the misprints and prototypes you own. Limited Editions have their own CSV, since each copy is a row. Opens in Excel, Google Sheets or Numbers."
    >
      <div className="flex flex-wrap items-center gap-3">
        <button
          type="button"
          disabled={!loaded || count === 0}
          onClick={() => download("csv")}
          className={primaryButton}
        >
          Download CSV
        </button>
        {editionRows.length > 0 && (
          <button type="button" disabled={!editions} onClick={() => download("editions")} className={outlineButton}>
            Limited Editions CSV
          </button>
        )}
        <button
          type="button"
          disabled={!loaded || (count === 0 && editionRows.length === 0) || (editionRows.length > 0 && !editions)}
          onClick={() => download("json")}
          className={outlineButton}
        >
          Download JSON
        </button>
        <span className="text-sm text-muted">
          {!loaded
            ? "Loading…"
            : count + editionRows.length === 0
              ? "Nothing to export yet."
              : [
                  `${shardRows.length} shards`,
                  misprintRows.length && `${misprintRows.length} oddities`,
                  editionRows.length && `${editionRows.length} Limited Editions`,
                ]
                  .filter(Boolean)
                  .join(", ")}
        </span>
      </div>
    </Card>
  );
}

function toCsv(rows: Record<string, string | number | boolean>[]) {
  if (!rows.length) return "";
  const cell = (v: string | number | boolean) => {
    const s = String(v);
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
  };
  const headers = Object.keys(rows[0]);
  // The byte-order mark makes Excel read the file as UTF-8.
  return (
    "﻿" +
    [headers.join(","), ...rows.map((r) => headers.map((h) => cell(r[h])).join(","))].join("\r\n")
  );
}

// --- Sessions ------------------------------------------------------------------

function SessionsCard() {
  const router = useRouter();
  const { signOut } = useAuth();
  const [busy, setBusy] = useState(false);

  return (
    <Card
      title="Sign out everywhere"
      description="Signs you out on every device and browser, including this one. Handy if you signed in on a shared computer."
    >
      <button
        type="button"
        disabled={busy}
        onClick={async () => {
          setBusy(true);
          await signOut("global");
          router.push("/");
        }}
        className={outlineButton}
      >
        {busy ? "Signing out…" : "Sign out on all devices"}
      </button>
    </Card>
  );
}

// --- Delete --------------------------------------------------------------------

function DeleteCard() {
  const router = useRouter();
  const { profile, signOut } = useAuth();
  const [open, setOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const confirmWord = profile?.username ?? "delete";

  return (
    <Card
      title="Delete account"
      danger
      description="Permanently removes your account, profile and collection. This can't be undone."
    >
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          className="h-10 rounded-full border border-red-300 px-5 text-sm font-semibold text-red-800 hover:bg-red-700 hover:text-white"
        >
          Delete my account…
        </button>
      ) : (
        <form
          className="space-y-3"
          onSubmit={async (e) => {
            e.preventDefault();
            if (typed !== confirmWord) return;
            setBusy(true);
            setError(null);
            const { error: err } = await supabase.rpc("delete_my_account");
            if (err) {
              setBusy(false);
              setError("Couldn't delete your account. Please try again.");
              return;
            }
            await signOut("local");
            router.push("/");
          }}
        >
          <p className="text-sm">
            Consider downloading your collection first. Type{" "}
            <strong className="font-mono">{confirmWord}</strong> to confirm.
          </p>
          <div className={`flex h-11 max-w-sm items-center ${inputBox}`}>
            <input
              value={typed}
              onChange={(e) => setTyped(e.target.value)}
              autoFocus
              autoComplete="off"
              aria-label={`Type ${confirmWord} to confirm`}
              className="h-full flex-1 bg-transparent outline-none"
            />
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <button
              type="submit"
              disabled={typed !== confirmWord || busy}
              className="h-10 rounded-full bg-red-700 px-5 text-sm font-semibold text-white hover:bg-red-800 disabled:opacity-50"
            >
              {busy ? "Deleting…" : "Delete forever"}
            </button>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setTyped("");
              }}
              className="text-sm font-medium text-muted hover:text-ink"
            >
              Cancel
            </button>
          </div>
          <Status error={error} />
        </form>
      )}
    </Card>
  );
}
