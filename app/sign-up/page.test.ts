// The public sign-up door is CLOSED. Rahat is invite-only: accounts are created
// by the school or by Rahat, never self-made (founder ruling 2026-08-06), and
// the self-provisioning trigger that used to hand every new auth user a tenant
// is retired (F32, migration 20260806130000). This page is the last piece of
// that door — it must explain, not enrol.
//
// SOURCE SCAN, deliberately. The repo runs vitest in a node environment with no
// JSX/DOM renderer (`vitest.config.mts`: environment "node", include
// "**/*.test.ts"), so a server component's rendered output cannot be asserted
// here. The rule this file guards — "no account-creating form on this route" —
// is a property of the SOURCE, and the source is exactly where a regression
// would reappear: someone puts <AuthForm mode="sign-up"> back. Scanning the file
// catches that, which a copy-only assertion would not.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PAGE = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "page.tsx",
);

const source = readFileSync(PAGE, "utf8");

// Strip // and /* */ comments so prose ABOUT the retired form never satisfies
// (or trips) an assertion about the rendered page.
function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

const code = stripComments(source);

describe("the /sign-up route no longer creates accounts", () => {
  it("renders no auth form — the account-creating door is gone", () => {
    expect(code).not.toMatch(/AuthForm/);
    expect(code).not.toMatch(/mode\s*=\s*["'{]?sign-up/);
    // Nothing that could send a magic link or create a user from this page.
    expect(code).not.toMatch(/signInWithOtp|shouldCreateUser/);
    // No form element of any kind.
    expect(code).not.toMatch(/<form\b/i);
  });

  it("explains that a Rahat sign-in is created by the school, not by the visitor", () => {
    // The page must actually say who makes the account. Asserting on the idea,
    // not on one exact sentence, so calm rewording does not break the test.
    expect(code).toMatch(/no public sign-?up/i);
    expect(code).toMatch(/school/i);
  });

  it("says only what is true about who makes accounts (issue #132)", () => {
    // Today the Rahat team makes every account; schools begin adding staff
    // and parents later in the rebuild. The sentence has to hold for both.
    expect(code).toMatch(/Accounts are made by your school or by the\s+Rahat team\./);
    expect(code).not.toMatch(/Your school sets up accounts for its/);
  });

  it("offers the way out: a link to /sign-in", () => {
    expect(code).toMatch(/["'`]\/sign-in/);
    expect(code).toMatch(/Sign in/);
  });

  it("keeps the route indexable-never and the metadata shape intact", () => {
    // The route stays (old links must not 404) but stays out of search.
    // Until launch the page may say "Launching soon" instead, which is noindex
    // too (components/auth/LaunchingSoon.tsx), so the title is chosen per request.
    expect(code).toMatch(/const SIGN_UP_METADATA: Metadata/);
    expect(code).toMatch(/robots:\s*\{\s*index:\s*false/);
    expect(code).toMatch(/signInOpen\(\) \? SIGN_UP_METADATA : LAUNCHING_SOON_METADATA/);
  });

  it("holds the voice rules: no exclamation marks, no emoji", () => {
    // Voice binds every user-facing string on the page. Scanned over the whole
    // source (comments stripped) rather than per-literal — a stray "!" in JSX
    // text is exactly the miss a literal-only scan would let through. `!==`,
    // `!x` and JSX `!` operators are excluded by requiring a non-operator "!".
    const bangs = code.match(/!(?![=.])/g) ?? [];
    expect(bangs).toEqual([]);
    // Emoji: pictographic ranges. The product voice has none anywhere.
    expect(code).not.toMatch(/\p{Extended_Pictographic}/u);
  });
});
