"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import { useAuth } from "@/lib/auth";
import { supabase } from "@/lib/supabase";

const USERNAME_RE = /^[a-z0-9_]{3,24}$/;

export function UsernameForm() {
  const router = useRouter();
  const { ready, user, profile, refreshProfile } = useAuth();
  const [name, setName] = useState("");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  if (!ready) return null;

  if (!user) {
    return (
      <p className="mt-8 text-sm">
        <Link href="/signin/" className="font-medium text-accent hover:underline">
          Sign in
        </Link>{" "}
        first.
      </p>
    );
  }

  const value = name || profile?.username || "";
  const valid = USERNAME_RE.test(value);

  return (
    <form
      className="mt-8 space-y-3"
      onSubmit={async (e) => {
        e.preventDefault();
        if (!valid) return;
        setSaving(true);
        setError(null);
        const { error: err } = await supabase
          .from("profiles")
          .update({ username: value })
          .eq("id", user.id);
        setSaving(false);
        if (err) {
          setError(
            err.code === "23505"
              ? "That username is taken. Try another."
              : "Couldn't save your username. Please try again.",
          );
          return;
        }
        await refreshProfile();
        router.push("/collection/");
      }}
    >
      <label className="block">
        <span className="text-sm font-medium">Username</span>
        <div className="mt-1 flex h-11 items-center rounded-xl border border-line bg-surface px-4 focus-within:border-accent focus-within:ring-2 focus-within:ring-accent-soft">
          <span className="text-muted">@</span>
          <input
            value={value}
            onChange={(e) => setName(e.target.value.toLowerCase().replace(/\s/g, "_"))}
            maxLength={24}
            autoFocus
            autoComplete="username"
            className="ml-0.5 h-full flex-1 bg-transparent outline-none"
            placeholder="shard_hunter"
          />
        </div>
        <span className="mt-1 block text-xs text-muted">
          3–24 characters: lowercase letters, numbers and underscores.
        </span>
      </label>
      {error && (
        <p role="alert" className="text-sm text-red-700">
          {error}
        </p>
      )}
      <button
        type="submit"
        disabled={!valid || saving}
        className="h-11 w-full rounded-full bg-ink font-semibold text-white hover:bg-ink/85 disabled:opacity-50"
      >
        {saving ? "Saving…" : "Save username"}
      </button>
    </form>
  );
}
