/** Where collectors, rights holders and anyone else can reach Shardfolio.
 *  Used on the About, Privacy and Terms pages and in the footer. */
export const CONTACT_EMAIL = "hello@shardfolio.com";

/** When the Privacy Policy and Terms last changed (shown on both). */
export const POLICIES_UPDATED = "December 11, 2026";

/** Subject lines for the site's "email us" links. Each starts with a fixed
 *  phrase so a mail filter can label it (e.g. subject:"Takedown request"). */
export const SUBJECTS = {
  catalog: "Catalog fix",
  collector: "Report a collector",
  privacy: "Privacy request",
  takedown: "Takedown request",
  signIn: "Sign-in help",
  general: "Hello from a collector",
} as const;

/** A mailto: link to the contact address with the subject (and an optional
 *  starter body) filled in. */
export function contactHref(subject: string, body?: string): string {
  const q = [`subject=${encodeURIComponent(subject)}`];
  if (body) q.push(`body=${encodeURIComponent(body)}`);
  return `mailto:${CONTACT_EMAIL}?${q.join("&")}`;
}
