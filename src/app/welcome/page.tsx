import type { Metadata } from "next";
import { UsernameForm } from "./UsernameForm";

export const metadata: Metadata = { title: "Choose a username" };

export default function WelcomePage() {
  return (
    <main className="mx-auto flex max-w-md flex-col px-4 pt-16 pb-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Welcome to Shardfolio</h1>
      <p className="mt-2 text-muted">
        Pick a username. It&apos;s how other collectors will see you if you
        share your collection.
      </p>
      <UsernameForm />
    </main>
  );
}
