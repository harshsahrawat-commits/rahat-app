/**
 * Worked examples of an address the next holder of a school's admin account can
 * sign in with, shared by two tests so the app's check (checkHandOn() in
 * lib/staff-page/hand-on.ts) and the database's (hand_on_admin_account(),
 * migration 20261223150000) are tried on the same cases and cannot drift apart:
 * lib/staff-page/hand-on.test.ts runs them through the app, and
 * supabase/rls.integration.test.ts through Postgres.
 *
 * The answer each case expects is Supabase's sign-in service's own: it accepts
 * an address only in the form the HTML standard calls a valid email address
 * (html.spec.whatwg.org, "valid e-mail address", the pattern supabase/auth's
 * validateEmail() uses), so an address it refuses could never be given a code.
 * Rahat also asks for a dot in the part after the @, as it always has. Part 45's
 * third review of #1571 found "kavita@example.com," with its comma let through.
 */
export const SIGN_IN_ADDRESS_CASES: readonly { address: string; signsIn: boolean; why: string }[] = [
  { address: "kavita.rao@example.test", signsIn: true, why: "an everyday address" },
  { address: "kavita.rao+school@example.test", signsIn: true, why: "a plus part" },
  { address: "o'neil@example.test", signsIn: true, why: "an apostrophe, which the standard allows" },
  { address: "k_rao-1@mail.example-school.co.in", signsIn: true, why: "underscores, hyphens inside a part, and several dots" },
  { address: "kavita@example.com,", signsIn: false, why: "a comma pasted from a list" },
  { address: "kavita,rao@example.test", signsIn: false, why: "a comma before the @" },
  { address: "kavita;rao@example.test", signsIn: false, why: "a semicolon" },
  { address: "\"kavita\"@example.test", signsIn: false, why: "quotes" },
  { address: "kavita:rao@example.test", signsIn: false, why: "a colon" },
  { address: "<kavita@example.test>", signsIn: false, why: "angle brackets" },
  { address: "kavita@[192.0.2.1]", signsIn: false, why: "square brackets" },
  { address: "kavita rao@example.test", signsIn: false, why: "a space" },
  { address: "kavita@example..test", signsIn: false, why: "an empty part between two dots" },
  { address: "kavita@.example.test", signsIn: false, why: "a part after the @ that begins with a dot" },
  { address: "kavita@example.test.", signsIn: false, why: "a dot at the very end" },
  { address: "kavita@-example.test", signsIn: false, why: "a part that begins with a hyphen" },
  { address: "kavita@example-.test", signsIn: false, why: "a part that ends with a hyphen" },
  { address: "kavita@example", signsIn: false, why: "no dot after the @" },
  { address: "kavita@exa@mple.test", signsIn: false, why: "two @" },
];
