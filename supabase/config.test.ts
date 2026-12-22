// Settings in the local stack's config.toml that the owner decided, kept from
// drifting back by an edit or a CLI upgrade that rewrites the file. Hosted
// does not read this file: docs/operations.md, "Hosted settings read in the
// dashboard", records the same values there.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const config = readFileSync(path.join(here, "config.toml"), "utf8");

describe("supabase/config.toml", () => {
  it("lets a sign-in pass work for 15 minutes, so a copied one stops soon after its person signs out (#354)", () => {
    const auth = /^\[auth\]\n([\s\S]*?)\n\[/m.exec(config)?.[1] ?? "";
    expect(auth).toMatch(/^jwt_expiry = 900$/m);
  });

  it("asks check_sign_in() before every sign-in, so the Rahat team gets in with its password only (audit F-106)", () => {
    // The table's lines, up to the blank line that ends it.
    const hook = /^\[auth\.hook\.custom_access_token\]\n([\s\S]*?)\n\n/m.exec(config)?.[1] ?? "";
    expect(hook).toMatch(/^enabled = true$/m);
    expect(hook).toMatch(/^uri = "pg-functions:\/\/postgres\/public\/check_sign_in"$/m);
  });

  it("lets the Rahat team add and use an authenticator app, its second step after the password (#1003)", () => {
    const totp = /^\[auth\.mfa\.totp\]\n([\s\S]*?)\n\n/m.exec(config)?.[1] ?? "";
    expect(totp).toMatch(/^enroll_enabled = true$/m);
    expect(totp).toMatch(/^verify_enabled = true$/m);
  });
});
