// The journey kit: what every user journey needs to use Rahat the way a
// person does (docs/user-journeys.md). It signs in any person of the made-up
// Dev School with the six-digit code from the test mailbox, stands in for
// Cloudflare's robot check, names each step so a failure says which one
// broke, and keeps proof: a picture of each person's last screen on every
// run, and a short video of each person's screen when a journey fails.
import { mkdir, rm } from "node:fs/promises";
import { createRequire } from "node:module";
import { pathToFileURL } from "node:url";
import { test as base, expect, type Browser, type BrowserContext, type Locator, type Page, type TestInfo } from "@playwright/test";
import { todayInIndia } from "../lib/attendance/register";
import { testLimit } from "../lib/test-time";
import { appCode } from "./app-code";
import { PACED_PATHS, paceWait } from "./family-pace";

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
  tara: { email: "team@rahat.test", name: "Tara Team Test", is: "Rahat team; on no school's staff" },
} as const;

/**
 * The Rahat team's made-up password on the test stack (supabase/seed.sql,
 * "A MEMBER OF THE RAHAT TEAM"). It exists nowhere else.
 */
const TEAM_PASSWORD = "rahat-team-local";

/**
 * The key of the Rahat team's made-up authenticator app on the test stack
 * (supabase/seed.sql; #1003). It exists nowhere else.
 */
const TEAM_APP_KEY = "RAHATTEAMLOCALAPPSECRETONLYTEST2";


export type Person = keyof typeof PEOPLE;

/** Dev School's address in Rahat: every school page starts with it. */
export const SCHOOL = "/dev-school";

/** Anita (admin) gives the school's numbers the prefix DEV: Rahat issues nothing until one is set, and the sample school has none. Already fixed at DEV, it is left as it is. */
export async function setPrefix(anita: Page): Promise<void> {
  await anita.goto(`${SCHOOL}/admin/documents`);
  // The letterhead, font and prefix are one form, saved by its own Save (the page has another Save button).
  const look = anita.locator("form").filter({ has: anita.getByRole("textbox", { name: /^Prefix/ }) });
  const prefix = look.getByRole("textbox", { name: /^Prefix/ });
  await expect(prefix).toBeVisible();
  // Once the school has issued anything the prefix is fixed (an earlier journey of this run may have issued with DEV).
  if (!(await prefix.isEditable())) {
    await expect(prefix).toHaveValue("DEV");
    await expect(anita.getByText("Fixed, because your school has issued documents with it.")).toBeVisible();
    return;
  }
  await prefix.fill("DEV");
  await look.getByRole("button", { name: "Save", exact: true }).click();
  await expect(anita.getByText("Saved. Documents show it the next time they are opened.")).toBeVisible();
}

/** Today in India, as the app counts it ("2026-12-09"). */
export function today(): string {
  return todayInIndia();
}

/**
 * The first school day after today for every Class of Dev School, as the
 * setup works it out by Rahat's own rule before the run (journeys/school-day.ts,
 * nextOpenDay). A journey that needs a later day (leave applied for a day
 * ahead, a notice's deadline) takes it from here.
 */
export function nextSchoolDay(): string {
  const day = process.env.JOURNEY_NEXT_SCHOOL_DAY;
  if (!day) throw new Error("Dev School has no school day after today in this session (today is its last), so this journey cannot run today.");
  return day;
}

export function spoken(day: string): string {
  return new Date(`${day}T00:00:00Z`).toLocaleDateString("en-GB", { weekday: "long", day: "numeric", month: "long", timeZone: "UTC" }).replace(",", "");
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

/** The six digits in the newest email to `email` since `since` (ms), from the test mailbox: a sign-in code, or any code Rahat emails. */
export async function codeFor(email: string, since: number): Promise<string> {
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

/** The words of the email with this subject that reached `email` since `since` (ms), from the test mailbox. */
export async function mailTo(email: string, subject: string, since: number): Promise<string> {
  for (let i = 0; i < 60; i++) {
    const res = await fetch(`${MAILBOX}/api/v1/search?query=${encodeURIComponent(`to:${email}`)}`);
    const list = (await res.json()) as { messages?: (MailSummary & { Subject: string })[] };
    const mail = (list.messages ?? []).find((m) => m.Subject === subject && new Date(m.Created).getTime() >= since);
    if (mail) return ((await (await fetch(`${MAILBOX}/api/v1/message/${mail.ID}`)).json()) as { Text?: string }).Text ?? "";
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error(`No email "${subject}" reached the test mailbox for ${email}.`);
}

/** Signs a person in on the sign-in page with the code from the test mailbox. */
export async function signIn(page: Page, who: Person): Promise<void> {
  await signInByEmail(page, PEOPLE[who].email);
}

/** Signs in whoever owns `email`, also someone a journey has just added to the school, with the code from the test mailbox. */
export async function signInByEmail(page: Page, email: string): Promise<void> {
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
 * Signs a member of the Rahat team in with their password, on the team's own
 * sign-in page, then the code from their authenticator app (#1003).
 */
export async function signInWithPassword(page: Page, who: "tara"): Promise<void> {
  await page.goto("/sign-in/team/password");
  await page.getByRole("textbox", { name: "Email" }).fill(PEOPLE[who].email);
  await page.getByRole("textbox", { name: "Password" }).fill(TEAM_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => url.pathname === "/sign-in/team/code", { timeout: testLimit(30_000) });
  await page.getByRole("textbox", { name: "Code" }).fill(appCode(TEAM_APP_KEY));
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL((url) => !url.pathname.startsWith("/sign-in"), { timeout: testLimit(30_000) });
}

/**
 * The words of a PDF, page after page, as one line. pdfjs-dist comes with
 * react-pdf, which Rahat uses to show PDFs; its build for Node reads a file's
 * words. It is found from react-pdf's own place, so it keeps loading wherever
 * npm puts react-pdf's copy.
 */
export async function pdfWords(pdf: Buffer): Promise<string> {
  const fromReactPdf = createRequire(require.resolve("react-pdf"));
  const pdfjs: typeof import("pdfjs-dist/legacy/build/pdf.mjs") = await import(pathToFileURL(fromReactPdf.resolve("pdfjs-dist/legacy/build/pdf.mjs")).href);
  const file = await pdfjs.getDocument({ data: new Uint8Array(pdf) }).promise;
  let words = "";
  for (let n = 1; n <= file.numPages; n++) {
    const content = await (await file.getPage(n)).getTextContent();
    words += ` ${content.items.map((item) => ("str" in item ? item.str : "")).join(" ")}`;
  }
  return words.replace(/\s+/g, " ").trim();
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

/**
 * Every press, choice and keystroke of a journey first waits until React has
 * taken over the box or button it lands on. A page that arrives by a full
 * load (an address, a reload, or a plain link, which Rahat uses where Next.js
 * 15.5 can stall an in-app move, #252) is drawn by the server first; text
 * typed into a box before React takes it over is wiped when React does, and a
 * press can do nothing. A journey run on 9 December 2026 lost Tarun's reply
 * that way. A person is slower than that moment; a script is not, so the kit
 * waits for it in one place and no journey has to remember to. React marks
 * each element it owns with properties whose names start "__reactFiber" and
 * "__reactProps" (React 17 and later); a press that still arrives while React
 * is finishing the page is one React replays itself. Links are left alone: a
 * plain link works before React does.
 */
const WAITING_ACTIONS = ["click", "dblclick", "fill", "pressSequentially", "press", "check", "uncheck", "setChecked", "selectOption", "setInputFiles", "tap"] as const;
let actionsWait = false;

function waitForReactBeforeActions(page: Page): void {
  if (actionsWait) return;
  actionsWait = true;
  const locator = Object.getPrototypeOf(page.locator("body")) as Record<string, unknown>;
  for (const name of WAITING_ACTIONS) {
    const action = locator[name] as (this: Locator, ...args: unknown[]) => Promise<unknown>;
    locator[name] = async function (this: Locator, ...args: unknown[]) {
      // If the element never comes, the action below fails in its own words, naming the press or the box.
      await this.evaluate(
        (el, limit) =>
          new Promise<void>((resolve) => {
            const keys = () => Object.keys(el);
            const owned = () => !el.matches("input, textarea, select, button") || (keys().some((key) => key.startsWith("__reactFiber")) && keys().some((key) => key.startsWith("__reactProps")));
            if (owned()) return resolve();
            const started = Date.now();
            const timer = setInterval(() => {
              // Past the limit the action goes ahead and fails, if it must, with its own words.
              if (owned() || Date.now() - started > limit) {
                clearInterval(timer);
                resolve();
              }
            }, 20);
          }),
        testLimit(10_000),
      ).catch(() => undefined);
      return action.apply(this, args);
    };
  }
}

/**
 * Every address a journey opens starts from a quiet page. A page keeps working
 * after it is shown: Rahat's own calls for the visit and the due tasks, the
 * pages its links prepare in advance, the redraws Next.js 15.5 nudges (#252).
 * Opening another address while that work is still in flight can make Chrome
 * cancel the new one (net::ERR_ABORTED, #1359: journey 11's last step failed
 * that way on 20 and 21 December 2026, only now and then, and always straight
 * after the page before it was shown). A person opens the next page seconds
 * later; a script does it in the same breath, so the kit first waits until the
 * page has no request in flight for a moment (at most `testLimit(3_000)`; a
 * page that streams for ever is not waited on beyond that). If an address
 * still fails to open, the error lists what the page was doing, so the cause
 * is on the check's result and not guessed.
 */
function openAddressesFromAQuietPage(page: Page): void {
  const open = new Map<string, number>();
  const moves: string[] = [];
  let lastActivity = Date.now();
  const note = (request: { url(): string }, change: number) => {
    const key = request.url();
    open.set(key, (open.get(key) ?? 0) + change);
    if ((open.get(key) ?? 0) <= 0) open.delete(key);
    lastActivity = Date.now();
  };
  page.on("request", (request) => note(request, 1));
  page.on("requestfinished", (request) => note(request, -1));
  page.on("requestfailed", (request) => note(request, -1));
  page.on("framenavigated", (frame) => {
    if (frame === page.mainFrame()) moves.push(`${new Date().toISOString().slice(11, 23)} ${frame.url()}`);
  });
  const quiet = async () => {
    const give = Date.now() + testLimit(3_000);
    while (Date.now() < give && (open.size > 0 || Date.now() - lastActivity < 300)) await new Promise((r) => setTimeout(r, 50));
  };
  const goto = page.goto.bind(page);
  page.goto = async (url, options) => {
    await quiet();
    const stillOpen = [...open.keys()];
    try {
      return await goto(url, options);
    } catch (error) {
      if (error instanceof Error) {
        error.message += `\nBefore it, the page still had ${stillOpen.length} request(s) open${stillOpen.length ? `: ${stillOpen.slice(0, 5).join(", ")}` : ""}.\nIts moves so far:\n${moves.slice(-8).join("\n")}`;
      }
      throw error;
    }
  };
}

/**
 * Each person's reads of the family pages' paced paths, by sign-in address
 * and path, kept for the whole run: the server's count outlives a journey, so
 * this one does too (journeys/family-pace.ts says why, #1524).
 */
const familyReads = new Map<string, number[]>();

/**
 * Before this person's page opens an address, wait while their last minute
 * already holds PACE_BUDGET reads of a paced path, and note every such read
 * the page makes. Only a family page makes them, so nobody else ever waits.
 */
function keepFamilyPace(page: Page, who: string): void {
  page.on("request", (request) => {
    const path = new URL(request.url()).pathname;
    if (!(PACED_PATHS as readonly string[]).includes(path)) return;
    const key = `${who} ${path}`;
    familyReads.set(key, [...(familyReads.get(key) ?? []), Date.now()]);
  });
  const pace = async (what: string) => {
    const wait = Math.max(0, ...PACED_PATHS.map((path) => paceWait(familyReads.get(`${who} ${path}`) ?? [], Date.now())));
    if (wait > 0) {
      console.log(`Waiting ${Math.ceil(wait / 1000)} s before ${who} ${what}: their last minute already holds the family pages' reads the server allows (#1524).`);
      await new Promise((r) => setTimeout(r, wait));
    }
  };
  const goto = page.goto.bind(page);
  page.goto = async (url, options) => {
    await pace(`opens ${url}`);
    return goto(url, options);
  };
  // A reload reads the family's pages again just as opening one does (journey 6 reloads Pooja's).
  const reload = page.reload.bind(page);
  page.reload = async (options) => {
    await pace("reloads the page");
    return reload(options);
  };
}

type Seat = { label: string; context: BrowserContext; page: Page; videoDir: string };

/** The people of one journey, each in a browser of their own. */
export class Cast {
  private readonly seats: Seat[] = [];
  constructor(
    private readonly browser: Browser,
    private readonly info: TestInfo,
  ) {}

  private async seat(label: string, email?: string): Promise<Page> {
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
    waitForReactBeforeActions(page);
    openAddressesFromAQuietPage(page);
    if (email) keepFamilyPace(page, email);
    this.seats.push({ label, context, page, videoDir });
    return page;
  }

  /** A browser with this person signed in. */
  async as(who: Person): Promise<Page> {
    const page = await this.seat(PEOPLE[who].name, PEOPLE[who].email);
    await signIn(page, who);
    return page;
  }

  /**
   * A browser with someone the journey itself added signed in (a new teacher),
   * by the six-digit code sent to their email. `name` labels their proof.
   */
  async asNewcomer(name: string, email: string): Promise<Page> {
    const page = await this.seat(name, email);
    await signInByEmail(page, email);
    return page;
  }

  /** A browser with a member of the Rahat team signed in by their password. */
  async asTeam(who: "tara"): Promise<Page> {
    const page = await this.seat(PEOPLE[who].name);
    await signInWithPassword(page, who);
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
