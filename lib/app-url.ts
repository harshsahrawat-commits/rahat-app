/**
 * Where Rahat's app lives, without a trailing slash: NEXT_PUBLIC_SITE_URL, as
 * the parent invite has always used; the live app when it is unset. Used for
 * the addresses Rahat writes out for people: the staff welcome email
 * ("open app.userahat.com") and a school's QR poster (docs/admissions.md,
 * step 5).
 */
export function appUrl(): string {
  return (process.env.NEXT_PUBLIC_SITE_URL?.trim() || "https://app.userahat.com").replace(/\/$/, "");
}
