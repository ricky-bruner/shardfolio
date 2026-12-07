import type { Metadata } from "next";
import { SignInForm } from "./SignInForm";

export const metadata: Metadata = { title: "Sign in" };

export default function SignInPage() {
  return (
    <main className="mx-auto flex max-w-md flex-col px-4 pt-16 pb-8 sm:px-6">
      <h1 className="text-3xl font-semibold tracking-tight">Sign in</h1>
      <p className="mt-2 text-muted">
        Track the shards you own, keep a wishlist and see your set progress.
        No password: we&apos;ll email you a sign-in link. New here? The same
        link creates your account.
      </p>
      <SignInForm />
    </main>
  );
}
