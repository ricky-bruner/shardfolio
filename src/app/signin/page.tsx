import type { Metadata } from "next";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="mx-auto flex max-w-md flex-col px-4 pt-16 pb-8 sm:px-6">
      <div className="rounded-3xl border border-line bg-surface p-7 shadow-[0_18px_40px_-28px_rgb(23_21_28/0.45)] sm:p-9">
        <h1 className="font-display text-4xl font-extrabold tracking-tight">Sign in</h1>
        <p className="mt-2 text-muted">
          Track the shards and Limited Editions you own, keep a wishlist and see your set progress.
          No password: we&apos;ll email you a sign-in link. New here? The same
          link creates your account.
        </p>
        <SignInForm />
      </div>
    </main>
  );
}
