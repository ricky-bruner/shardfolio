"use client";

import Link from "next/link";
import { contactHref, SUBJECTS } from "@/lib/site";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/lib/auth";

const inputClass =
  "mt-1 h-11 w-full rounded-xl border border-line bg-surface px-4 outline-none focus:border-accent focus:ring-2 focus:ring-accent-soft";
const buttonClass =
  "h-11 w-full rounded-full bg-ink font-semibold text-white hover:bg-ink/85 disabled:opacity-60";

function friendly(err: string) {
  if (/rate limit/i.test(err)) {
    return "Too many sign-in emails were sent recently, so a new one can't go out yet. If you received one in the last hour, its link may still work. Otherwise please try again later (it can take up to an hour).";
  }
  if (/expired|invalid/i.test(err)) {
    return "That code didn't work. It may have expired: codes last an hour and only the newest one counts.";
  }
  return err;
}

export function SignInForm() {
  const { user, ready, profile, sendSignInLink, verifyCode } = useAuth();
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "verifying">("idle");
  const [error, setError] = useState<string | null>(null);

  if (ready && user) {
    return (
      <p className="mt-8 rounded-xl border border-line bg-surface p-4 text-sm">
        You&apos;re signed in.{" "}
        <Link
          href={profile && !profile.username ? "/welcome/" : "/collection/"}
          className="font-medium text-accent hover:underline"
        >
          {profile && !profile.username ? "Choose a username →" : "Go to My Collection →"}
        </Link>
      </p>
    );
  }

  if (status === "sent" || status === "verifying") {
    return (
      <form
        className="mt-8 rounded-2xl bg-paper p-5"
        onSubmit={async (e) => {
          e.preventDefault();
          setError(null);
          setStatus("verifying");
          const { error: err } = await verifyCode(email.trim(), code.replace(/\s/g, ""));
          if (err) {
            setStatus("sent");
            setError(friendly(err));
          } else {
            router.push("/collection/");
          }
        }}
      >
        <p className="font-medium">Check your email</p>
        <p className="mt-1 text-sm text-muted">
          We sent a sign-in email to <strong className="text-ink">{email}</strong>.
          Open its link in this browser to finish signing in (or, if the email
          has a code, type it below). It can take a minute to arrive; check
          spam if it doesn&apos;t.
        </p>
        <p className="mt-2 text-xs text-muted">
          Still nothing after a few minutes?{" "}
          <a
            href={contactHref(SUBJECTS.signIn, `I tried to sign in with: ${email}\n\nWhat happened:\n\n`)}
            className="font-medium text-accent hover:underline"
          >
            Email us
          </a>{" "}
          and we&apos;ll sort it out.
        </p>
        <label className="mt-4 block">
          <span className="text-sm font-medium">Code (optional)</span>
          <input
            inputMode="numeric"
            autoComplete="one-time-code"
            required
            pattern="[0-9 ]{6,12}"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="123456"
            className={`${inputClass} font-mono tracking-[0.3em]`}
          />
        </label>
        {error && (
          <p role="alert" className="mt-2 text-sm text-red-700">
            {error}
          </p>
        )}
        <button type="submit" disabled={status === "verifying"} className={`${buttonClass} mt-3`}>
          {status === "verifying" ? "Checking…" : "Sign in"}
        </button>
        <button
          type="button"
          onClick={() => {
            setStatus("idle");
            setCode("");
            setError(null);
          }}
          className="mt-3 text-sm font-medium text-accent hover:underline"
        >
          Use a different email or send a new one
        </button>
      </form>
    );
  }

  return (
    <form
      className="mt-8 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        setError(null);
        setStatus("sending");
        const { error: err } = await sendSignInLink(email.trim());
        if (err) {
          setStatus("idle");
          setError(friendly(err));
        } else {
          setStatus("sent");
        }
      }}
    >
      <label className="block">
        <span className="text-sm font-medium">Email</span>
        <input
          type="email"
          required
          autoComplete="email"
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="you@example.com"
          className={inputClass}
        />
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button type="submit" disabled={status === "sending"} className={buttonClass}>
        {status === "sending" ? "Sending…" : "Email me a sign-in link"}
      </button>
    </form>
  );
}
