/**
 * Where Rahat's app lives, without a trailing slash: NEXT_PUBLIC_SITE_URL, or
 * the live app when it is unset. Used for the addresses Rahat writes out for
 * people: the staff and parent welcome emails ("open app.userahat.com") and a
 * school's QR poster (docs/admissions.md, steps 5 and 9).
 */
export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://app.userahat.com").replace(/\/$/, "");
}
