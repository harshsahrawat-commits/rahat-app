// The journey kit: what every user journey needs to use Rahat the way a
// person does (docs/user-journeys.md). It signs in any person of the made-up
// Dev School with the six-digit code from the test mailbox, stands in for
// Cloudflare's robot check, names each step so a failure says which one
// broke, and keeps proof: a picture of each person's last screen on every
// run, and a short video of each person's screen when a journey fails.
import { mkdir, rm } from "node:fs/promises";
import { test as base, expect, type Browser, type BrowserContext, type Page, type TestInfo } from "@playwright/test";
import { todayInIndia } from "../lib/attendance/register";
import { testLimit } from "../lib/test-time";

export { expect };

/** The test mailbox of the local stack (Mailpit). */
const MAILBOX = process.env.JOURNEY_MAILBOX_URL ?? "http://127.0.0.1:54324";

/**
 * The made-up people of Dev School (supabase/seed.sql), by first name. In the
 * data every name ends in "Test". `is` says who they are, as the owner reads
 * a person: their user type and responsibilities.
 */
export const PEOPLE = {
  tarun: { email: "teacher@dev-school.test", name: "Tarun Teacher Test", is: "teacher; Class teacher of 4-A" },
  sunita: { email: "teacher2@dev-school.test", name: "Sunita Teacher Test", is: "teacher; Class teacher of 8-A" },
  priya: { email: "principal@dev-school.test", name: "Priya Principal Test", is: "principal" },
  anita: { email: "admin@dev-school.test", name: "Anita Admin Test", is: "admin" },
  omkar: { email: "office@dev-school.test", name: "Omkar Office Test", is: "office; admits children" },
  arun: { email: "accounts@dev-school.test", name: "Arun Accounts Test", is: "Accounts; looks after salaries" },
  pooja: { email: "parent@dev-school.test", name: "Pooja Parent Test", is: "parent; mother of Aarav in 4-A" },
  omar: { email: "staff@other-school.test", name: "Omar Other Test", is: "principal at Other School" },
} as const;

export type Person = keyof typeof PEOPLE;

/** Dev School's address in Rahat: every school page starts with it. */
export const SCHOOL = "/dev-school";

/** Today in India, as the app counts it ("2026-12-09"). */
export function today(): string {
  return todayInIndia();
}

/**
 * Cloudflare's robot check, stood in for, so no run depends on the widget.
 * Auth then either has its check switched off on the stack (on a machine that
 * cannot reach Cloudflare, and on GitHub's machines, so a run never waits on
 * Cloudflare), or accepts the stand-in's token through the test secret in
 * supabase/config.toml, Cloudflare's published one that always passes.
 */
const ROBOT_CHECK_STAND_IN = `window.turnstile = { _o: {}, _n: 0,
  render(el, o) { const id = "w" + (++this._n); this._o[id] = o; if (o.execution !== "execute") setTimeout(() => o.callback("XXXX.DUMMY.TOKEN.XXXX"), 20); return id; },
  execute(id) { const o = this._o[id]; setTimeout(() => o.callback("XXXX.DUMMY.TOKEN.XXXX"), 20); },
  reset(id) { const o = this._o[id]; if (o && o.execution !== "execute") setTimeout(() => o.callback("XXXX.DUMMY.TOKEN.XXXX"), 20); },
  remove() {} };`;

type MailSummary = { ID: string; Created: string };

/** The six-digit code the test mailbox received for `email` after `since`. */
async function codeFor(email: string, since: number): Promise<string> {
  for (let i = 0; i < 60; i++) {
    const res = await fetch(`${MAILBOX}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const list = (await res.json()) as { messages?: MailSummary[] };
    const mail = (list.messages ?? []).find((m) => new Date(m.Created).getTime() >= since);
    if (mail) {
      const full = (await (await fetch(`${MAILBOX}/api/v1/message/${mail.ID}`)).json()) as { Text?: string; Subject?: string };
      const code = `${full.Subject ?? ""} ${full.Text ?? ""}`.match(/\b(\d{6})\b/);
      if (code) return code[1];
    }
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No sign-in code reached the test mailbox for ${email}.`);
}

/** Signs a person in on the sign-in page with the code from the test mailbox. */
export async function signIn(page: Page, who: Person): Promise<void> {
  const { email } = PEOPLE[who];
  const since = Date.now() - 2_000;
  await page.goto("/sign-in");
  await page.locator('input[autocomplete="email"]').fill(email);
  await page.getByRole("button", { name: "Send code" }).click();
  const code = await codeFor(email, since);
  await page.locator('input[autocomplete="one-time-code"]').fill(code);
  // The sixth digit signs in by itself.
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: testLimit(30_000) });
}

/**
 * One step of a journey. Its title is a plain sentence ("Step 2: Tarun saves
 * 4-A's attendance register"); when anything inside fails, the error opens
 * with that title, so the check's result names the step that broke.
 */
export async function step(title: string, body: () => Promise<void>): Promise<void> {
  await test.step(title, async () => {
    try {
      await body();
    } catch (error) {
      if (error instanceof Error && !error.message.startsWith("Step ")) error.message = `${title}: ${error.message}`;
      throw error;
    }
  });
}

/**
 * The screens a journey walks, by their routes in the product map
 * (docs/product-map/screens.json), so the journey and the map share one name
 * for each screen. Call it first in the journey.
 */
export function walks(...routes: string[]): void {
  for (const route of routes) test.info().annotations.push({ type: "screen", description: route });
}

type Seat = { label: string; context: BrowserContext; page: Page; videoDir: string };

/** The people of one journey, each in a browser of their own. */
export class Cast {
  private readonly seats: Seat[] = [];
  constructor(
    private readonly browser: Browser,
    private readonly info: TestInfo,
  ) {}

  private async seat(label: string): Promise<Page> {
    const videoDir = this.info.outputPath(`video-${this.seats.length + 1}-${label.replace(/\W+/g, "-").toLowerCase()}`);
    await mkdir(videoDir, { recursive: true });
    const context = await this.browser.newContext({
      ...this.info.project.use,
      baseURL: this.info.project.use.baseURL,
      viewport: { width: 1440, height: 900 },
      recordVideo: { dir: videoDir, size: { width: 1440, height: 900 } },
    });
    await context.route("https://challenges.cloudflare.com/**", (route) =>
      route.fulfill({ contentType: "application/javascript", body: ROBOT_CHECK_STAND_IN }),
    );
    const page = await context.newPage();
    this.seats.push({ label, context, page, videoDir });
    return page;
  }

  /** A browser with this person signed in. */
  async as(who: Person): Promise<Page> {
    const page = await this.seat(PEOPLE[who].name);
    await signIn(page, who);
    return page;
  }

  /** A browser with nobody signed in. */
  async visitor(): Promise<Page> {
    return this.seat("Visitor");
  }

  /** Pictures of every person's last screen; videos too when the journey failed. */
  async close(): Promise<void> {
    const failed = this.info.status !== this.info.expectedStatus;
    for (const seat of this.seats) {
      const picture = await seat.page.screenshot({ fullPage: true }).catch(() => null);
      if (picture) await this.info.attach(`Last screen: ${seat.label}`, { body: picture, contentType: "image/png" });
      await seat.context.close();
      const video = await seat.page.video()?.path().catch(() => null);
      if (failed && video) await this.info.attach(`Video: ${seat.label}`, { path: video, contentType: "video/webm" });
      if (!failed) await rm(seat.videoDir, { recursive: true, force: true });
    }
  }
}

/** Journeys use `cast` to bring in their people; the kit closes them and keeps the proof. */
export const test = base.extend<{ cast: Cast }>({
  cast: async ({ browser }, provide, testInfo) => {
    const cast = new Cast(browser, testInfo);
    await provide(cast);
    await cast.close();
  },
});
