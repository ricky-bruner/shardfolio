/** Same rules as the `profiles` table checks in the database. */
export const USERNAME_RE = /^[a-z0-9_]{3,24}$/;
export const DISPLAY_NAME_MAX = 50;
export const BIO_MAX = 500;

/** Lowercase and swap spaces for underscores as the user types. */
export function cleanUsername(input: string) {
  return input.toLowerCase().replace(/\s/g, "_");
}
