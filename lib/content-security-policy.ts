/**
 * The browser's script rule (#351, step 2): the Content-Security-Policy that
 * names what a Rahat page may load and run, so the browser turns everything
 * else away. It matters because the sign-in lives in cookies the page's own
 * scripts can read (lib/supabase/client.ts): a stranger's script that got onto
 * a signed-in page could copy them. Under this rule it would not run.
 *
 * It is on trial (the owner, 25 October 2026): middleware.ts sends it as
 * Content-Security-Policy-Report-Only, so the browser blocks nothing and lists
 * in its console what it would have blocked. It names no report-to, so nothing
 * is sent anywhere. Making it block is a later step, with the owner's yes.
 * Until then no enforced Content-Security-Policy is sent at all, because
 * Next.js would read its stamp from that one first (next.config.ts), and
 * framing is refused by X-Frame-Options.
 *
 * Two forms, because Next.js can stamp only a page it renders for the visit:
 * - A page rendered for each visit (the product, sign-in, a school's admission
 *   form) may run only scripts that carry this visit's stamp (a nonce) or come
 *   from an address named here. Next.js finds the stamp in the request's own
 *   copy of the policy, which middleware.ts sets, and puts it on its scripts
 *   (next/dist/server/app-render/app-render.js reads Content-Security-Policy or
 *   Content-Security-Policy-Report-Only).
 * - The website's pages are built once, ahead of any visit, in both designs, so
 *   they cannot carry a stamp. The scripts written into them (Next.js's own and
 *   the first-visit loader's, components/marketing/InkLoader.tsx) are allowed
 *   as written, and scripts from any other address are still turned away. They
 *   hold no sign-in: it lives on app.userahat.com.
 *
 * Besides Rahat's own address, both forms allow:
 * - Cloudflare's robot check (components/auth/RobotCheck.tsx): its script and
 *   the frame it shows its box in, the two Cloudflare's CSP page names.
 * - Supabase: sign-in calls and file uploads from the browser, and a claim's
 *   proof on the claims board, shown as a picture or a framed PDF.
 * A page rendered for the visit may also show pictures from its own memory
 * (blob: and data:): the picture of the screen that goes with feedback is
 * drawn as a data: picture and looked at as a blob: one before it is sent
 * (components/app/screen-picture.ts, FeedbackForm.tsx). Neither can run a
 * script or reach another address.
 * Styles written into a page are allowed, because React writes some
 * (style={…}) and a style cannot run a script.
 */

export const POLICY_HEADER = "Content-Security-Policy-Report-Only";

const ROBOT_CHECK = "https://challenges.cloudflare.com";

/** A fresh stamp for one visit: 16 random bytes, in base64. */
export function makeNonce(): string {
  return btoa(String.fromCharCode(...crypto.getRandomValues(new Uint8Array(16))));
}

export type PolicyOptions = {
  /** This visit's stamp, or null for a page built ahead of any visit. */
  nonce: string | null;
  /** NEXT_PUBLIC_SUPABASE_URL. A Preview has none, and then nothing is allowed for it. */
  supabaseUrl: string | undefined;
  /** `next dev`, whose React needs eval to show where an error came from. */
  development: boolean;
};

export function contentSecurityPolicy({ nonce, supabaseUrl, development }: PolicyOptions): string {
  const supabase = originOf(supabaseUrl);
  const written = nonce ? `'nonce-${nonce}'` : "'unsafe-inline'";
  const directives = [
    ["default-src", "'self'"],
    ["script-src", "'self'", written, ROBOT_CHECK, ...(development ? ["'unsafe-eval'"] : [])],
    ["style-src", "'self'", "'unsafe-inline'"],
    ["img-src", "'self'", ...supabase, ...(nonce ? ["blob:", "data:"] : [])],
    ["font-src", "'self'"],
    ["connect-src", "'self'", ...supabase],
    // 'self' keeps Rahat free to frame its own pages, as frame-ancestors and
    // X-Frame-Options do (next.config.ts); no page does today.
    ["frame-src", "'self'", ...supabase, ROBOT_CHECK],
    ["object-src", "'none'"],
    ["base-uri", "'self'"],
    ["form-action", "'self'"],
    ["frame-ancestors", "'self'"],
  ];
  return directives.map((directive) => directive.join(" ")).join("; ");
}

// The address alone (scheme, host and port), which is what a policy names.
function originOf(url: string | undefined): string[] {
  if (!url) return [];
  try {
    return [new URL(url).origin];
  } catch {
    return [];
  }
}
