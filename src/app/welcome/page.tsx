import type { Metadata } from "next";
import { UsernameForm } from "./UsernameForm";

export const metadata: Metadata = { title: "Choose a username" };

export default function WelcomePage() {
  return (
    <main className="mx-auto flex max-w-md flex-col px-4 pt-16 pb-8 sm:px-6">
      <div className="rounded-3xl border border-line bg-surface p-7 shadow-[0_18px_40px_-28px_rgb(23_21_28/0.45)] sm:p-9">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">Welcome to Shardfolio</h1>
        <p className="mt-2 text-muted">
          Pick a username. It&apos;s how other collectors will see you if you
          share your collection.
        </p>
        <UsernameForm />
      </div>
    </main>
  );
}
