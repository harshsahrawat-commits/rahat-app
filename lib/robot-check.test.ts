import { describe, expect, it, vi } from "vitest";
import { ROBOT_CHECK_HEADER, TURNSTILE_TEST_SITE_KEY } from "./feature-flags";
import { formsRobotCheckSiteKey, passesRobotCheck, robotCheckEnforced, robotCheckSecret, TURNSTILE_TEST_SECRET } from "./robot-check";

const HOSTED = "https://buyjohsdepphcghazcdj.supabase.co";
const LOCAL = "http://127.0.0.1:54321";
const BOTH = { NEXT_PUBLIC_SUPABASE_URL: HOSTED, TURNSTILE_SITE_KEY: "0x4AAA-site", TURNSTILE_SECRET_KEY: "0x4AAA-secret" };

function request(token?: string) {
  return { headers: new Headers(token === undefined ? {} : { [ROBOT_CHECK_HEADER]: token }) };
}

function cloudflare(answer: unknown, status = 200) {
  return vi.fn(async () => new Response(JSON.stringify(answer), { status })) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

describe("robotCheckSecret", () => {
  it("is the deployment's secret, or Cloudflare's test secret against the local stack, or none", () => {
    expect(robotCheckSecret({ TURNSTILE_SECRET_KEY: " 0x4AAA-secret ", NEXT_PUBLIC_SUPABASE_URL: HOSTED })).toBe("0x4AAA-secret");
    expect(robotCheckSecret({ NEXT_PUBLIC_SUPABASE_URL: LOCAL })).toBe(TURNSTILE_TEST_SECRET);
    expect(robotCheckSecret({ NEXT_PUBLIC_SUPABASE_URL: HOSTED })).toBeNull();
    expect(robotCheckSecret({})).toBeNull();
  });

  it("is the always-pass test secret, the pair of the test site key", () => {
    expect(TURNSTILE_TEST_SECRET).toBe("1x0000000000000000000000000000000AA");
    expect(TURNSTILE_TEST_SITE_KEY).toBe("1x00000000000000000000AA");
  });
});

describe("robotCheckEnforced", () => {
  it("checks the forms only with both keys, so neither can be set too early", () => {
    expect(robotCheckEnforced(BOTH)).toBe(true);
    expect(robotCheckEnforced({ ...BOTH, TURNSTILE_SECRET_KEY: "" })).toBe(false);
    expect(robotCheckEnforced({ ...BOTH, TURNSTILE_SITE_KEY: "" })).toBe(false);
    expect(robotCheckEnforced({ NEXT_PUBLIC_SUPABASE_URL: HOSTED })).toBe(false);
  });

  it("is on against the local stack, with Cloudflare's test keys", () => {
    expect(robotCheckEnforced({ NEXT_PUBLIC_SUPABASE_URL: LOCAL })).toBe(true);
  });
});

describe("formsRobotCheckSiteKey", () => {
  it("shows the forms' check only while the server checks it, so one key alone never holds a form up (found in review)", () => {
    expect(formsRobotCheckSiteKey(BOTH)).toBe("0x4AAA-site");
    // Only the site key: sign-in shows its check, the forms do not.
    expect(formsRobotCheckSiteKey({ ...BOTH, TURNSTILE_SECRET_KEY: "" })).toBeNull();
    expect(formsRobotCheckSiteKey({ ...BOTH, TURNSTILE_SITE_KEY: "" })).toBeNull();
    expect(formsRobotCheckSiteKey({ NEXT_PUBLIC_SUPABASE_URL: LOCAL })).toBe(TURNSTILE_TEST_SITE_KEY);
  });
});

describe("passesRobotCheck", () => {
  it("lets everything through, without asking Cloudflare, while the check is off", async () => {
    const ask = cloudflare({ success: false });
    expect(await passesRobotCheck(request(), "203.0.113.7", { ...BOTH, TURNSTILE_SECRET_KEY: "" }, ask)).toBe(true);
    expect(await passesRobotCheck(request(), "203.0.113.7", { ...BOTH, TURNSTILE_SITE_KEY: "" }, ask)).toBe(true);
    expect(ask).not.toHaveBeenCalled();
  });

  it("refuses a request with no token, or one longer than any Cloudflare makes, without asking", async () => {
    const ask = cloudflare({ success: true });
    expect(await passesRobotCheck(request(), "203.0.113.7", BOTH, ask)).toBe(false);
    expect(await passesRobotCheck(request("   "), "203.0.113.7", BOTH, ask)).toBe(false);
    expect(await passesRobotCheck(request("x".repeat(2049)), "203.0.113.7", BOTH, ask)).toBe(false);
    expect(ask).not.toHaveBeenCalled();
  });

  it("asks Cloudflare with the secret, the token and the visitor's address, and goes on when it says yes", async () => {
    const ask = cloudflare({ success: true });
    expect(await passesRobotCheck(request("tok-1"), "203.0.113.7", BOTH, ask)).toBe(true);
    const [url, init] = ask.mock.calls[0]! as unknown as [string, RequestInit];
    expect(url).toBe("https://challenges.cloudflare.com/turnstile/v0/siteverify");
    expect(JSON.parse(String(init.body))).toEqual({ secret: "0x4AAA-secret", response: "tok-1", remoteip: "203.0.113.7" });
  });

  it("leaves the address out when there is none", async () => {
    const ask = cloudflare({ success: true });
    await passesRobotCheck(request("tok-1"), "unknown", BOTH, ask);
    const [, init] = ask.mock.calls[0]! as unknown as [string, RequestInit];
    expect(JSON.parse(String(init.body))).toEqual({ secret: "0x4AAA-secret", response: "tok-1" });
  });

  it("refuses a spent, forged or expired token", async () => {
    vi.spyOn(console, "warn").mockImplementation(() => {});
    expect(await passesRobotCheck(request("tok-1"), "203.0.113.7", BOTH, cloudflare({ success: false, "error-codes": ["timeout-or-duplicate"] }))).toBe(false);
    expect(await passesRobotCheck(request("tok-1"), "203.0.113.7", BOTH, cloudflare({ success: "true" }))).toBe(false);
    expect(await passesRobotCheck(request("tok-1"), "203.0.113.7", BOTH, cloudflare({}, 500))).toBe(false);
  });

  it("refuses when Cloudflare cannot be reached, rather than let the form through unchecked", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    const down = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    expect(await passesRobotCheck(request("tok-1"), "203.0.113.7", BOTH, down)).toBe(false);
  });
});
