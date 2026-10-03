// The sign-in email carries a six-digit code and nothing else. Three things have
// to agree for that to stay true, and they live in three different places: the
// two HTML files, the local stack's config, and the sentence on the screen. This
// file is where they meet. (Hosted does not read config.toml: the owner pastes
// these same two files into the dashboard. See docs/operations.md, "Hosted
// settings read in the dashboard".)

import { describe, expect, it } from "vitest";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CODE_LENGTH, CODE_TTL_SECONDS } from "@/components/auth/sign-in-flow";

const here = path.dirname(fileURLToPath(import.meta.url));
const repoRoot = path.resolve(here, "..", "..");
const config = readFileSync(path.join(repoRoot, "supabase", "config.toml"), "utf8");

// A confirmed account gets "magic_link"; an account that exists but has never
// confirmed its address gets "confirmation". Either can answer a sign-in request.
const TEMPLATES = {
  magic_link: "magic-link.html",
  confirmation: "confirm-signup.html",
  // Changing a sign-in email from My details (#225): the code goes to the new address.
  email_change: "email-change.html",
} as const;

/** The uncommented body of one `[table]` in config.toml. */
function table(name: string): string {
  const lines = config.split("\n");
  const start = lines.findIndex((line) => line.trim() === `[${name}]`);
  if (start === -1) return "";
  const rest = lines.slice(start + 1);
  const end = rest.findIndex((line) => /^\s*\[/.test(line));
  return (end === -1 ? rest : rest.slice(0, end)).filter((line) => !line.trim().startsWith("#")).join("\n");
}

describe.each(Object.entries(TEMPLATES))("the %s email", (key, file) => {
  const html = readFileSync(path.join(here, file), "utf8");

  it("carries the code, exactly once", () => {
    expect(html.match(/\{\{\s*\.Token\s*\}\}/g)).toHaveLength(1);
  });

  it("carries no link of any kind — a scanner that opens a link would use the code up", () => {
    expect(html).not.toMatch(/ConfirmationURL|TokenHash|SiteURL|RedirectTo/);
    expect(html).not.toMatch(/href\s*=/i);
    expect(html).not.toMatch(/\blinks?\b/i);
  });

  it("states the code's real lifetime", () => {
    expect(html).toContain(`${CODE_TTL_SECONDS / 60} minutes`);
  });

  it("holds the voice rules: no exclamation marks, no emoji", () => {
    const text = html.replace(/<!DOCTYPE[^>]*>/i, "");
    expect(text).not.toMatch(/!/);
    expect(text).not.toMatch(/\p{Extended_Pictographic}/u);
  });

  it("is the file the local stack sends", () => {
    const block = table(`auth.email.template.${key}`);
    const contentPath = block.match(/content_path\s*=\s*"([^"]+)"/)?.[1];
    expect(contentPath).toBe(`./supabase/email-templates/${file}`);
    // The CLI resolves content_path from the repository root, not from supabase/.
    expect(existsSync(path.resolve(repoRoot, contentPath!))).toBe(true);
    expect(block).toMatch(/subject\s*=\s*"[^"]+"/);
    // The subject shows on a locked phone. The code must not.
    expect(block).not.toMatch(/\.Token/);
  });
});

describe("who may create an account", () => {
  it("is never the person themselves: public sign-ups are off (issue #59)", () => {
    // shouldCreateUser false on the sign-in page is a request option; this is the
    // rule. Hosted must match: "Allow new users to sign up" OFF in the dashboard.
    expect(table("auth")).toMatch(/^enable_signup\s*=\s*false\s*$/m);
  });

  it("keeps email and phone sign-in themselves switched on", () => {
    // These two are the on/off switches for the channels, despite their names.
    expect(table("auth.email")).toMatch(/^enable_signup\s*=\s*true\s*$/m);
    expect(table("auth.sms")).toMatch(/^enable_signup\s*=\s*true\s*$/m);
  });
});

describe("the local stack's code settings", () => {
  const email = table("auth.email");

  it("expire a code when the screen and the email say it expires", () => {
    expect(email).toMatch(new RegExp(`^otp_expiry\\s*=\\s*${CODE_TTL_SECONDS}\\s*$`, "m"));
  });

  it("make a code as long as the field expects", () => {
    expect(email).toMatch(new RegExp(`^otp_length\\s*=\\s*${CODE_LENGTH}\\s*$`, "m"));
  });
});
