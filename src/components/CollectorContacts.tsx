"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { useAuth } from "@/lib/auth";
import { CONTACT_FIELDS, hasContacts, loadContacts, type Contacts } from "@/lib/contacts";

/**
 * How to reach a collector, on the dark band of their page. Only signed-in
 * collectors see the handles; Shardfolio itself carries no messages.
 */
export function CollectorContacts({ userId, name, isMe }: { userId: string; name: string; isMe: boolean }) {
  const { user, ready } = useAuth();
  // undefined: loading (or before the migration); null: none to show.
  const [contacts, setContacts] = useState<Contacts | null | undefined>(undefined);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    if (!user) return;
    loadContacts(userId).then(setContacts);
  }, [user, userId]);

  if (!ready) return null;
  if (!user) {
    return (
      <p id="contact" className="mt-5 text-sm text-white/60">
        <Link href="/signin/" className="font-semibold text-[#c7b4ff] hover:underline">
          Sign in
        </Link>{" "}
        to see how to reach {name} about trades and sales.
      </p>
    );
  }
  if (contacts === undefined) return null;
  if (!hasContacts(contacts)) {
    return (
      <p id="contact" className="mt-5 text-sm text-white/50">
        {isMe ? (
          <>
            Add where collectors can reach you on your{" "}
            <Link href="/account/" className="font-semibold text-[#c7b4ff] hover:underline">
              account page
            </Link>
            .
          </>
        ) : (
          `${name} hasn't added contact details yet.`
        )}
      </p>
    );
  }

  const c = contacts!;
  const pill =
    "inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5 text-sm text-white ring-1 ring-white/15";
  return (
    <div id="contact" className="mt-5 max-w-xl">
      <p className="text-xs font-medium uppercase tracking-[0.14em] text-white/45">Reach {isMe ? "you" : name} on</p>
      <ul className="mt-2 flex flex-wrap gap-2">
        {CONTACT_FIELDS.filter((f) => c[f.key]).map((f) => {
          const v = c[f.key]!;
          return (
            <li key={f.key}>
              {f.href ? (
                <a href={f.href(v)} target="_blank" rel="noopener noreferrer nofollow" className={`${pill} hover:bg-white/20`}>
                  <span className="text-white/55">{f.label}</span>
                  <span className="font-semibold">{f.show(v)}</span>
                  <span aria-hidden="true" className="text-white/45">
                    ↗
                  </span>
                </a>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    navigator.clipboard?.writeText(v).then(() => {
                      setCopied(true);
                      setTimeout(() => setCopied(false), 1500);
                    });
                  }}
                  title={`Copy ${f.label} username`}
                  className={`${pill} hover:bg-white/20`}
                >
                  <span className="text-white/55">{f.label}</span>
                  <span className="font-semibold">{f.show(v)}</span>
                  <span className="text-xs text-white/45">{copied ? "Copied" : "Copy"}</span>
                </button>
              )}
            </li>
          );
        })}
      </ul>
      {c.note && <p className="mt-2 text-sm text-white/70">{c.note}</p>}
    </div>
  );
}
