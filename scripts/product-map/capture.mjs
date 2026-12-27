#!/usr/bin/env node
/**
 * Photographs every screen of the product map as every kind of person, and
 * checks that what really happens is what docs/product-map/screens.json says
 * happens (docs/product-map.md, "The screenshots").
 *
 * Each sample person of supabase/seed.sql signs in the way a person does: the
 * email on /sign-in, then the six-digit code from Mailpit. Then every screen
 * is opened at a sample address, 1440 px wide, and photographed full length.
 * The website's phone screens are the exception: a phone is shown them at the
 * website's own addresses, so they are opened there, 360 px wide, in a phone
 * browser that carries the same sign-in (openingOf).
 * A few screens are opened a second time with an address that names nothing
 * (a Class, a Section or a child that is not there), because screens.json
 * says what happens then too. For every visit it records what happened:
 * the screen opened, it sent the person somewhere else (and where), or it
 * said "This page doesn't exist.". That is compared with the screen's
 * access list in screens.json.
 *
 * It drives the Google Chrome installed on this computer through
 * playwright-core, which is not one of Rahat's dependencies. It reads
 * lib/website-design.ts itself, so it needs Node 22.18 or newer, which runs
 * TypeScript files. Install it in a
 * folder outside the repository and name that folder in PLAYWRIGHT_CORE_DIR:
 *
 *   npm install --prefix /tmp/rahat-map-tools playwright-core
 *   supabase db reset                 the sample people of supabase/seed.sql
 *   npm run build && npm start        the app on http://localhost:3000
 *   PLAYWRIGHT_CORE_DIR=/tmp/rahat-map-tools node scripts/product-map/capture.mjs
 *
 * Options: --out <folder> (default ~/rahat-map-screenshots/<today>; keep it
 * outside the repository), --only admin,parent (some kinds of person only),
 * --base <address> (default http://localhost:3000), --mailpit <address>
 * (default http://127.0.0.1:54324), --chrome <file> (a Chrome or Chromium to
 * drive instead of the installed Google Chrome, such as a cloud machine's
 * Playwright Chromium) and --no-cloudflare (for a computer that cannot reach
 * Cloudflare: the sign-in page's robot check is answered in the browser, see
 * TURNSTILE_STAND_IN).
 *
 * Writes <out>/<person>/<screen>.png and <out>/results.json, prints what it
 * found, and exits 1 when anything differs from screens.json. It works on
 * the local stack only, and refuses any other address: the sample people
 * exist nowhere else.
 */

import { mkdirSync, writeFileSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { websiteAddressOf } from "../../lib/website-design.ts";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");
const WORDS = path.join(ROOT, "docs/product-map/screens.json");

/**
 * An honest refusal's title (lib/school/refusal.ts, REFUSAL_PATTERN; a test in
 * capture.test.ts keeps the two the same): the page exists and says who it is
 * for, instead of "This page doesn't exist" (#228).
 */
export const REFUSAL =
  /this page is for (the school['’]s staff|the school['’]s admin|the staff who take this class['’]s attendance|the staff who admit children|the staff who run admissions|the staff who send notices|the child['’]s Class teacher, the principal and the admin)\.|this page belongs to a school you don['’]t work at\.|your time at .+ ended on /i;

/** The sample school of supabase/seed.sql, whose address every school screen is opened at. */
export const SCHOOL = "dev-school";

/** One sample person of supabase/seed.sql for each kind of person the map knows. */
export const SAMPLE_PEOPLE = {
  visitor: null,
  admin: "admin@dev-school.test",
  principal: "principal@dev-school.test",
  teacher: "teacher@dev-school.test",
  office: "office@dev-school.test",
  counselor: "counsellor@dev-school.test",
  custom: "accounts@dev-school.test",
  parent: "parent@dev-school.test",
  "other-school-staff": "staff@other-school.test",
};

/** A well-formed id that names nothing, for the visits that ask for something not there. */
const NOWHERE = "00000000-0000-4000-8000-000000000000";

/**
 * A well-formed document check code (lib/documents/issue.ts, three groups of four) that no issued document has: the
 * local data issues none, so /check/<code> is shown answering a code it does not know.
 */
const UNKNOWN_CODE = "2222-2222-2222";

/**
 * Cloudflare's robot-check script (components/auth/RobotCheck.tsx), stood in for with --no-cloudflare on a computer
 * that cannot reach Cloudflare, such as a cloud machine. It passes every check at once with Cloudflare's own test
 * token, as the test site key the local stack uses always does (lib/feature-flags.ts), so the pictures are the same.
 * The local stack's Auth asks Cloudflare about every token too, so that stack must be started with [auth.captcha]
 * switched off in its copy of supabase/config.toml (docs/product-map.md, "The screenshots").
 */
export const TURNSTILE_STAND_IN = `(() => {
  const widgets = {};
  let made = 0;
  const pass = (id) => setTimeout(() => widgets[id] && widgets[id].callback && widgets[id].callback("XXXX.DUMMY.TOKEN.XXXX"), 50);
  window.turnstile = {
    render(container, options) { const id = "stand-in-" + ++made; widgets[id] = options; if (options.execution !== "execute") pass(id); return id; },
    execute(id) { pass(id); },
    reset(id) { if (widgets[id] && widgets[id].execution !== "execute") pass(id); },
    remove(id) { delete widgets[id]; },
  };
})();`;

const WIDTH = 1440;

/**
 * The window a phone screen is photographed in: a phone browser, 360 by 800, as Next.js's userAgent() reads a phone,
 * with two pixels to each point as a phone's screen has, so the picture is 720 wide like the desktop ones on the map.
 */
export const PHONE_WINDOW = {
  viewport: { width: 360, height: 800 },
  userAgent: "Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/130.0.0.0 Mobile Safari/537.36",
  isMobile: true,
  hasTouch: true,
  deviceScaleFactor: 2,
};

/**
 * Where, and in which window, a screen is opened. The website's phone pages
 * are kept under /marketing/phone but shown only at the website's own
 * addresses, to a phone; opened at their own address they send the visitor
 * on (lib/website-design.ts). So a phone screen is opened at the address it
 * belongs to in a phone's window, and every other screen at its own address
 * in the desktop window.
 */
export function openingOf(route, address) {
  const site = websiteAddressOf(route);
  return site ? { address: site, window: "phone" } : { address, window: "desktop" };
}

/**
 * The screen an address belongs to: the most specific route that matches it,
 * so /dev-school/admin is School set-up and not the catch-all.
 */
export function screenOf(pathname, routes) {
  const clean = pathname.length > 1 ? pathname.replace(/\/+$/, "") : pathname;
  let best = null;
  for (const route of routes) {
    const parts = route.split("/").filter(Boolean);
    const source = parts
      .map((p) => (p.startsWith("[...") ? ".+" : p.startsWith("[") ? "[^/]+" : p.replace(/[.*+?^${}()|\\]/g, "\\$&")))
      .join("/");
    if (!new RegExp(`^/${source}$`).test(clean)) continue;
    const score = [parts.filter((p) => !p.startsWith("[")).length, parts.some((p) => p.startsWith("[...")) ? 0 : 1, parts.length];
    if (!best || compareScores(score, best.score) > 0) best = { route, score };
  }
  return best?.route ?? null;
}

function compareScores(a, b) {
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) return a[i] - b[i];
  return 0;
}

/**
 * What a visit did, in screens.json's words. `hops` are the addresses the
 * browser passed through, the one asked for first. The screen's own answer
 * is the first place it sent the person (a sign-in page sends a signed-in
 * person to /app, which sends them on again; the sign-in page's answer is
 * /app). Staying put, it said who the page is for (a refusal, #228), said the
 * page doesn't exist, or opened.
 */
export function outcomeOf(hops, text, routes) {
  const asked = new URL(hops[0]).pathname;
  const next = hops.map((h) => new URL(h).pathname).find((p) => p !== asked);
  if (next) return `redirect:${screenOf(next, routes) ?? next}`;
  if (REFUSAL.test(text)) return "refused";
  if (/this page doesn[’']t exist/i.test(text)) return "not-found";
  if (/something went wrong/i.test(text)) return "error";
  return "opens";
}

function parseArgs(argv) {
  const today = new Date().toLocaleDateString("en-CA");
  const args = {
    out: path.join(os.homedir(), "rahat-map-screenshots", today),
    only: null,
    base: "http://localhost:3000",
    mailpit: "http://127.0.0.1:54324",
    chrome: null,
    cloudflare: true,
  };
  for (let i = 0; i < argv.length; i++) {
    const [flag, value] = [argv[i], argv[i + 1]];
    if (flag === "--no-cloudflare") {
      args.cloudflare = false;
      continue;
    }
    if (flag === "--out") args.out = path.resolve(value.replace(/^~(?=\/)/, os.homedir()));
    else if (flag === "--only") args.only = value.split(",");
    else if (flag === "--base") args.base = value.replace(/\/$/, "");
    else if (flag === "--mailpit") args.mailpit = value.replace(/\/$/, "");
    else if (flag === "--chrome") args.chrome = path.resolve(value);
    else throw new Error(`Unknown option ${flag}. See the comment at the top of this file.`);
    i++;
  }
  for (const address of [args.base, args.mailpit]) {
    if (!["localhost", "127.0.0.1"].includes(new URL(address).hostname)) {
      throw new Error(`${address} is not this computer. The sample people exist only on the local stack.`);
    }
  }
  if (path.resolve(args.out).startsWith(ROOT + path.sep)) {
    throw new Error("Keep the screenshots outside the repository: pass --out with a folder elsewhere.");
  }
  return args;
}

function loadPlaywright() {
  const dir = process.env.PLAYWRIGHT_CORE_DIR;
  if (!dir) throw new Error("Set PLAYWRIGHT_CORE_DIR to the folder playwright-core is installed in (see the top of this file).");
  return createRequire(path.join(path.resolve(dir), "package.json"))("playwright-core");
}

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** The newest message in Mailpit for this address, or null. */
async function newestMail(mailpit, email) {
  const res = await fetch(`${mailpit}/api/v1/search?query=${encodeURIComponent(`to:"${email}"`)}&limit=1`);
  if (!res.ok) throw new Error(`Mailpit answered ${res.status}. Is the local stack running (supabase start)?`);
  const { messages = [] } = await res.json();
  return messages[0] ?? null;
}

/** Waits for a sign-in email newer than `before` and reads the six-digit code from it. */
async function codeFrom(mailpit, email, before) {
  for (let i = 0; i < 60; i++) {
    const mail = await newestMail(mailpit, email);
    if (mail && mail.ID !== before?.ID) {
      const full = await (await fetch(`${mailpit}/api/v1/message/${mail.ID}`)).json();
      const code = /^\s*(\d{6})\s*$/m.exec(full.Text ?? "")?.[1];
      if (code) return code;
    }
    await sleep(500);
  }
  throw new Error(
    `No sign-in code reached Mailpit for ${email}. With --no-cloudflare, start the local stack with [auth.captcha] off (see TURNSTILE_STAND_IN).`,
  );
}

/** Signs in through /sign-in as a person does, and returns where Rahat took them. */
async function signIn(context, args, email) {
  const page = await context.newPage();
  const before = await newestMail(args.mailpit, email);
  await page.goto(`${args.base}/sign-in`);
  await page.fill("#email", email);
  await page.click('form button[type="submit"]');
  await page.waitForSelector("#code");
  // The field signs in by itself on the sixth digit.
  await page.fill("#code", await codeFrom(args.mailpit, email, before));
  await page.waitForURL((url) => !["/sign-in", "/app"].includes(url.pathname), { timeout: 30_000 });
  await settle(page);
  const home = new URL(page.url()).pathname;
  await page.close();
  return home;
}

/** Each open page's requests to this computer still waiting for an answer, and how many it has made (watchRequests). */
const traffic = new WeakMap();
const isLocal = (url) => {
  try {
    return ["localhost", "127.0.0.1"].includes(new URL(url).hostname);
  } catch {
    return false;
  }
};

/**
 * The requests a page sends without waiting for an answer: habits' visit and
 * choice reports (components/app/VisitRecorder.tsx, lib/habits/remember.ts)
 * go with `keepalive`, and the browser never tells Playwright such a request
 * has finished, so waiting on one would hold every staff screen for the full
 * fifteen seconds.
 */
const UNWAITED = /^\/api\/habits\//;

/**
 * Keeps count of every page's requests to this computer: the app and the local
 * stack. Requests elsewhere are left out, because the sign-in page's robot
 * check and the website's visitor counter keep talking to Cloudflare and
 * Plausible and never go quiet (#367).
 */
function watchRequests(context) {
  context.on("page", (page) => {
    const mine = { open: new Set(), made: 0 };
    traffic.set(page, mine);
    page.on("request", (r) => {
      if (!isLocal(r.url()) || UNWAITED.test(new URL(r.url()).pathname)) return;
      mine.open.add(r);
      mine.made++;
    });
    const done = (r) => mine.open.delete(r);
    page.on("requestfinished", done);
    page.on("requestfailed", done);
  });
}

/**
 * Waits until the screen has finished: loaded, no request to the app or the
 * local stack still waiting, and its address held still, all for a moment,
 * because some screens load their data from the browser and some send a
 * person on from the browser after loading (the parent pages do).
 */
async function settle(page) {
  await page.waitForLoadState("load", { timeout: 15_000 }).catch(() => {});
  const mine = traffic.get(page) ?? { open: new Set(), made: 0 };
  let [last, made, still] = [page.url(), mine.made, 0];
  for (let waited = 0; waited < 15_000 && still < 1_000; waited += 250) {
    await sleep(250);
    still = page.url() === last && mine.made === made && mine.open.size === 0 ? still + 250 : 0;
    [last, made] = [page.url(), mine.made];
  }
}

/** The first link on a page whose address matches, preferring one whose words match `prefer`. */
async function findLink(page, address, pattern, prefer) {
  await page.goto(address);
  await settle(page);
  const links = await page.$$eval("a[href]", (as) => as.map((a) => ({ href: a.getAttribute("href"), text: a.innerText })));
  const found = links.filter((l) => pattern.test(l.href ?? ""));
  const pick = (prefer && found.find((l) => prefer.test(l.text))) ?? found[0];
  if (!pick) throw new Error(`No link matching ${pattern} on ${address}: has the seed changed?`);
  return { pick: pick.href, all: found.map((l) => l.href) };
}

/** Every link on a page, with its words. */
async function linksOn(page, address) {
  await page.goto(address);
  await settle(page);
  return page.$$eval("a[href]", (as) => as.map((a) => ({ href: a.getAttribute("href") ?? "", text: a.innerText })));
}

/** The first of these links whose address matches, preferring one whose words match `prefer`, or null. */
function pickLink(links, pattern, prefer) {
  const found = links.filter((l) => pattern.test(l.href));
  return ((prefer && found.find((l) => prefer.test(l.text))) ?? found[0])?.href ?? null;
}

/**
 * A meeting the person set up, from My calendar: its Change link is only on
 * the card that opens when the meeting is pressed, so each meeting on the
 * calendar (drawn with a thick left edge, tone() in
 * app/[school]/calendar/EntryButton.tsx) is opened in turn. Null when they
 * have none.
 */
async function ownMeeting(page, address) {
  await page.goto(address);
  await settle(page);
  const items = await page.locator("main button[class*='border-l-4']").all();
  for (const item of items.slice(0, 20)) {
    await item.click().catch(() => {});
    const href = await page.$$eval("a[href*='/calendar/meeting/']", (as) =>
      as.map((a) => a.getAttribute("href") ?? "").find((h) => /\/calendar\/meeting\/[0-9a-f-]{36}$/.test(h)) ?? null,
    );
    if (href) return href;
    await page.keyboard.press("Escape");
  }
  return null;
}

/**
 * The addresses the sample visits need, read from the screens themselves, as
 * a person would find them: a Class's two set-up pages from the links on
 * Classes and Sections and on Subjects (each carries the session it shows),
 * a member of staff's own page from the Staff list (the sample teacher),
 * the teacher's own Section (4-A) from the principal's page of its Class,
 * which lists it every day, open or closed (#1388: the teacher's home page
 * links it only on a school day), the parent's child from
 * the parent pages, another child of the school from Students, an
 * application from the office's Applications, a draw of lots from the
 * office's Draws of lots when the data has one (the seed has none, so the
 * slips page is then opened without a draw), and a notice from the
 * principal's Notices when they have sent one (the seed has none, so a
 * notice's page is then opened for a notice that does not exist), and the
 * teacher's group from Marks, which takes a teacher with one group straight
 * to it, with a test from that group's page when one has been added (the
 * seed has none, so a test's page is then opened for a test that does not
 * exist). Since the map's refresh of 9 November 2026 also: a stage's report
 * card and one of the school's documents from the admin's Document look, a
 * Class from the principal's Classes, a subject and a test from how the
 * teacher's Section is doing, and the teacher's own Workspace document and
 * meeting when they have one (the seed has neither, so those pages are then
 * opened for one that does not exist). Since #1308 also: a month with a
 * payslip from the teacher's My pay, and a Board rule from the principal's
 * Attendance rules when the school has one (the seed has none, so a rule's
 * shortage list is then opened for a rule that does not exist).
 */
async function sampleIds(contexts, args) {
  const ids = {};
  const open = async (who) => contexts[who].newPage();
  const adminPage = await open("admin");
  const klass = await findLink(adminPage, `${args.base}/${SCHOOL}/admin/classes`, /\/admin\/classes\/[0-9a-f-]{36}(\?|$)/, /\bIV\b/);
  ids.classAddress = klass.pick;
  const subjects = await findLink(adminPage, `${args.base}/${SCHOOL}/admin/subjects`, /\/admin\/subjects\/[0-9a-f-]{36}(\?|$)/, /\bIV\b/);
  ids.subjectsAddress = subjects.pick;
  const person = await findLink(adminPage, `${args.base}/${SCHOOL}/admin/staff/people`, /\/admin\/staff\/[0-9a-f-]{36}$/, /Tarun/);
  ids.staffId = person.pick.split("/").pop();
  const look = await linksOn(adminPage, `${args.base}/${SCHOOL}/admin/documents`);
  ids.stageAddress = pickLink(look, /\/admin\/documents\/report-cards\/[a-z]+$/, /Preparatory/i);
  ids.layoutAddress = pickLink(look, /\/admin\/documents\/school-documents\/[0-9a-f-]{36}$/);
  await adminPage.close();
  const teacherPage = await open("teacher");
  await teacherPage.goto(`${args.base}/${SCHOOL}/marks`);
  await settle(teacherPage);
  const group = /\/marks\/groups\/([0-9a-f-]{36})$/.exec(new URL(teacherPage.url()).pathname);
  ids.groupId = group
    ? group[1]
    : (await findLink(teacherPage, `${args.base}/${SCHOOL}/marks`, /\/marks\/groups\/[0-9a-f-]{36}$/)).pick.split("/").pop();
  await teacherPage.goto(`${args.base}/${SCHOOL}/marks/groups/${ids.groupId}`);
  await settle(teacherPage);
  ids.testAddress = await teacherPage.$$eval("a[href*='/marks/tests/']", (as) =>
    as.map((a) => a.getAttribute("href") ?? "").find((h) => /\/marks\/tests\/[0-9a-f-]{36}$/.test(h)) ?? null,
  );
  // A piece of homework the teacher set, from the list on her Homework page.
  ids.homeworkAddress = pickLink(await linksOn(teacherPage, `${args.base}/${SCHOOL}/homework`), /\/homework\/[0-9a-f-]{36}$/);
  // A Workspace document and a meeting are seen only by the person who made them (and whom they share them with).
  ids.documentAddress = pickLink(await linksOn(teacherPage, `${args.base}/${SCHOOL}/workspace`), /\/workspace\/[0-9a-f-]{36}$/);
  ids.meetingAddress = await ownMeeting(teacherPage, `${args.base}/${SCHOOL}/calendar`);
  // A month with a payslip, from My pay: the seed records the three months before this one for every sample member
  // of staff, so the same month opens each one's own payslip, the admin's Salaries month and the teacher's line in it.
  const month = await findLink(teacherPage, `${args.base}/${SCHOOL}/pay`, new RegExp(`^/${SCHOOL}/pay/\\d{4}-\\d{2}$`));
  ids.payMonth = month.pick.split("/").pop();
  await teacherPage.close();
  // A parent with one child is taken straight to that child's page.
  const parentPage = await open("parent");
  await parentPage.goto(`${args.base}/parent`);
  await settle(parentPage);
  const straight = /^\/parent\/children\/([0-9a-f-]{36})$/.exec(new URL(parentPage.url()).pathname);
  ids.childId = straight
    ? straight[1]
    : (await findLink(parentPage, `${args.base}/parent`, /^\/parent\/children\/[0-9a-f-]{36}$/)).pick.split("/").pop();
  // A notice sent to the family, if one is in their lists (the seed has none: send one first to see it).
  await parentPage.goto(`${args.base}/parent/children/${ids.childId}`);
  await settle(parentPage);
  ids.parentNoticeAddress = await parentPage.$$eval("a[href^='/parent/notices/']", (as) =>
    as.map((a) => a.getAttribute("href") ?? "").find((h) => /^\/parent\/notices\/[0-9a-f-]{36}$/.test(h)) ?? null,
  );
  await parentPage.close();
  const principalPage = await open("principal");
  // Students lists the school's Sections, and a Section's children once it is chosen (?section=), so the children
  // are read from each Section's list in turn.
  const child = new RegExp(`^/${SCHOOL}/students/([0-9a-f-]{36})$`);
  const studentsPage = await linksOn(principalPage, `${args.base}/${SCHOOL}/students`);
  const studentIds = [];
  for (const view of [null, ...new Set(studentsPage.filter((l) => /\/students\?section=/.test(l.href)).map((l) => l.href.replace(/#.*$/, "")))]) {
    for (const l of view ? await linksOn(principalPage, `${args.base}${view}`) : studentsPage) {
      const id = child.exec(l.href)?.[1];
      if (id && !studentIds.includes(id)) studentIds.push(id);
    }
  }
  if (!studentIds.length) throw new Error(`No child's page linked from ${args.base}/${SCHOOL}/students or its Sections: has the seed changed?`);
  ids.studentId = studentIds.includes(ids.childId) ? ids.childId : studentIds[0];
  ids.otherStudentId = studentIds.find((id) => id !== ids.childId);
  ids.classPageAddress = pickLink(await linksOn(principalPage, `${args.base}/${SCHOOL}/classes`), new RegExp(`^/${SCHOOL}/classes/[0-9a-f-]{36}$`), /\bIV\b/);
  // The teacher's own Section, 4-A, from its Class's page, which lists every Section on any day (#1388).
  if (!ids.classPageAddress) throw new Error(`No Class linked from ${args.base}/${SCHOOL}/classes: has the seed changed?`);
  // Only 4-A itself: another Section would not be the teacher's, and her visits would be refused for the wrong reason.
  const section = (await linksOn(principalPage, `${args.base}${ids.classPageAddress}`)).find(
    (l) => new RegExp(`^/${SCHOOL}/classes/sections/[0-9a-f-]{36}$`).test(l.href) && /\b4-A\b/.test(l.text),
  )?.href;
  if (!section) throw new Error(`No link to 4-A on ${args.base}${ids.classPageAddress}: has the seed changed?`);
  ids.sectionId = section.split("/").pop();
  const doing = `/${SCHOOL}/classes/sections/${ids.sectionId}/analytics`;
  ids.subjectAddress = pickLink(await linksOn(principalPage, `${args.base}${doing}`), /\/analytics\/subjects\/[0-9a-f-]{36}(\?|$)/, /Mathematics/);
  ids.analyticsTestAddress = ids.subjectAddress
    ? pickLink(await linksOn(principalPage, `${args.base}${ids.subjectAddress}`), /\/analytics\/tests\/[0-9a-f-]{36}$/)
    : null;
  await principalPage.goto(`${args.base}/${SCHOOL}/notices`);
  await settle(principalPage);
  ids.noticeAddress = await principalPage.$$eval("a[href*='/notices/']", (as) =>
    as.map((a) => a.getAttribute("href") ?? "").find((h) => /\/notices\/[0-9a-f-]{36}$/.test(h)) ?? null,
  );
  // A Board rule's shortage list, when the school has a Board rule (the seed has none, so the page is then opened for
  // a rule that does not exist).
  ids.ruleAddress = pickLink(
    await linksOn(principalPage, `${args.base}/${SCHOOL}/classes/attendance-rules`),
    new RegExp(`^/${SCHOOL}/classes/attendance-rules/[0-9a-f-]{36}$`),
  );
  await principalPage.close();
  const officePage = await open("office");
  // The application from a parent the school already has, so the Accept page shows its link.
  const application = await findLink(officePage, `${args.base}/${SCHOOL}/admissions`, new RegExp(`^/${SCHOOL}/admissions/[0-9a-f-]{36}$`), /Anika/);
  ids.applicationId = application.pick.split("/").pop();
  await officePage.goto(`${args.base}/${SCHOOL}/admissions/entry-level/draws`);
  await settle(officePage);
  ids.slipsAddress = await officePage.$$eval("a[href*='/draws/slips?draw=']", (as) => as[0]?.getAttribute("href") ?? null);
  await officePage.close();
  return ids;
}

/** The address each screen is opened at, and the extra visits that ask for something not there. */
export function visitsFor(routes, ids) {
  const sample = {
    "/[school]/[...rest]": `/${SCHOOL}/no-such-page`,
    "/[school]/admin/[area]": `/${SCHOOL}/admin/no-such-area`,
    "/[school]/admin/classes/[classId]": ids.classAddress,
    "/[school]/admin/subjects/[classId]": ids.subjectsAddress,
    "/[school]/admin/staff/[staffId]": `/${SCHOOL}/admin/staff/${ids.staffId}`,
    "/[school]/admissions/entry-level/draws/slips": ids.slipsAddress ?? `/${SCHOOL}/admissions/entry-level/draws/slips`,
    "/[school]/notices/[noticeId]": ids.noticeAddress ?? `/${SCHOOL}/notices/${NOWHERE}`,
    // The seed holds no conversation: the page's "doesn't exist" for everyone.
    "/[school]/messages/[requestId]": `/${SCHOOL}/messages/${NOWHERE}`,
    "/parent/notices/[noticeId]": ids.parentNoticeAddress ?? `/parent/notices/${NOWHERE}`,
    // The seed holds no conversation: the page opens and says the conversation isn't the family's.
    "/parent/messages/[requestId]": `/parent/messages/${NOWHERE}`,
    "/[school]/marks/groups/[groupId]": `/${SCHOOL}/marks/groups/${ids.groupId}`,
    // The teacher's Marks group is one she teaches, so it is hers in Remarks too.
    "/[school]/remarks/groups/[groupId]": `/${SCHOOL}/remarks/groups/${ids.groupId}`,
    "/[school]/marks/tests/[testId]": ids.testAddress ?? `/${SCHOOL}/marks/tests/${NOWHERE}`,
    "/[school]/homework/[homeworkId]": ids.homeworkAddress ?? `/${SCHOOL}/homework/${NOWHERE}`,
    // Always found: without it the run stops, as the teacher's Section is read from it (#1388).
    "/[school]/classes/[classId]": ids.classPageAddress,
    // The same Class: the seed has no next year, so the page says it isn't set up yet.
    "/[school]/next-year/[classId]": String(ids.classPageAddress).replace("/classes/", "/next-year/"),
    "/[school]/classes/sections/[sectionId]/analytics/subjects/[subjectId]":
      ids.subjectAddress ?? `/${SCHOOL}/classes/sections/${ids.sectionId}/analytics/subjects/${NOWHERE}`,
    "/[school]/classes/sections/[sectionId]/analytics/tests/[testId]":
      ids.analyticsTestAddress ?? `/${SCHOOL}/classes/sections/${ids.sectionId}/analytics/tests/${NOWHERE}`,
    "/[school]/workspace/[documentId]": ids.documentAddress ?? `/${SCHOOL}/workspace/${NOWHERE}`,
    "/[school]/calendar/meeting/[meetingId]": ids.meetingAddress ?? `/${SCHOOL}/calendar/meeting/${NOWHERE}`,
    "/[school]/admin/documents/report-cards/[stage]": ids.stageAddress ?? `/${SCHOOL}/admin/documents/report-cards/preparatory`,
    "/[school]/admin/documents/school-documents/[layoutId]":
      ids.layoutAddress ?? `/${SCHOOL}/admin/documents/school-documents/${NOWHERE}`,
    "/check/[code]": `/check/${UNKNOWN_CODE}`,
    "/[school]/pay/[month]": `/${SCHOOL}/pay/${ids.payMonth}`,
    "/[school]/salaries/[month]": `/${SCHOOL}/salaries/${ids.payMonth}`,
    // The sample teacher, whose payslip the month holds.
    "/[school]/salaries/[month]/[staffId]": `/${SCHOOL}/salaries/${ids.payMonth}/${ids.staffId}`,
    "/[school]/admin/timetable/teachers/[staffId]": `/${SCHOOL}/admin/timetable/teachers/${ids.staffId}`,
    // The sample teacher, who is not leaving: the page opens and the database shows nothing for anyone (#1388).
    "/[school]/handover/[staffId]": `/${SCHOOL}/handover/${ids.staffId}`,
    // The seed holds no house, club or team: the page's "doesn't exist" for everyone.
    "/[school]/clubs/[studentGroupId]": `/${SCHOOL}/clubs/${NOWHERE}`,
    "/[school]/clubs/[studentGroupId]/children": `/${SCHOOL}/clubs/${NOWHERE}/children`,
    // The sample teacher's page, which every member of staff opens.
    "/[school]/staff/[staffId]": `/${SCHOOL}/staff/${ids.staffId}`,
    "/[school]/classes/attendance-rules/[ruleId]": ids.ruleAddress ?? `/${SCHOOL}/classes/attendance-rules/${NOWHERE}`,
    // The seed holds no signing: the page's "doesn't exist" for everyone.
    "/[school]/signing/[signingId]": `/${SCHOOL}/signing/${NOWHERE}`,
    // The seeded school does not use Transport, so both pages are "doesn't exist" for everyone.
    "/[school]/transport/buses/[busId]": `/${SCHOOL}/transport/buses/${NOWHERE}`,
    "/[school]/transport/routes/[routeId]": `/${SCHOOL}/transport/routes/${NOWHERE}`,
    "/[school]/transport/routes/[routeId]/list": `/${SCHOOL}/transport/routes/${NOWHERE}/list`,
    "/[school]/transport/children/[studentId]": `/${SCHOOL}/transport/children/${NOWHERE}`,
    "/team/[school]/sources/[source]": `/team/${SCHOOL}/sources/no-such-source`,
    // Every sample member of staff is still at the school, so the pages of the days after a last day are not found
    // for them (screens.json says so beside what a leaver sees).
    "/[school]/your-time/pay/[month]": `/${SCHOOL}/your-time/pay/${ids.payMonth}`,
    "/[school]/your-time/messages/[requestId]": `/${SCHOOL}/your-time/messages/${NOWHERE}`,
  };
  const fill = (route) =>
    sample[route] ??
    route
      .replace("[school]", SCHOOL)
      .replace("[sectionId]", ids.sectionId)
      .replace("/parent/children/[studentId]", `/parent/children/${ids.childId}`)
      .replace("[studentId]", ids.studentId)
      .replace("[applicationId]", ids.applicationId);
  const visits = routes.map((route) => ({ route, variant: null, ...openingOf(route, fill(route)) }));
  const extra = [
    ["/[school]/admin/classes/[classId]", "not-an-id", `/${SCHOOL}/admin/classes/not-an-id`],
    ["/[school]/admin/classes/[classId]", "no-such-class", `/${SCHOOL}/admin/classes/${NOWHERE}`],
    ["/[school]/admin/subjects/[classId]", "not-an-id", `/${SCHOOL}/admin/subjects/not-an-id`],
    ["/[school]/admin/subjects/[classId]", "no-such-class", `/${SCHOOL}/admin/subjects/${NOWHERE}`],
    ["/[school]/admin/staff/[staffId]", "not-an-id", `/${SCHOOL}/admin/staff/not-an-id`],
    ["/[school]/admin/staff/[staffId]", "no-such-person", `/${SCHOOL}/admin/staff/${NOWHERE}`],
    ["/[school]/sections/[sectionId]/attendance", "not-an-id", `/${SCHOOL}/sections/not-an-id/attendance`],
    ["/[school]/sections/[sectionId]/attendance", "no-such-section", `/${SCHOOL}/sections/${NOWHERE}/attendance`],
    ["/[school]/students/[studentId]", "not-an-id", `/${SCHOOL}/students/not-an-id`],
    ["/[school]/students/[studentId]", "no-such-child", `/${SCHOOL}/students/${NOWHERE}`],
    ["/[school]/remarks/children/[studentId]", "not-an-id", `/${SCHOOL}/remarks/children/not-an-id`],
    ["/[school]/admissions/[applicationId]", "not-an-id", `/${SCHOOL}/admissions/not-an-id`],
    ["/[school]/admissions/[applicationId]", "no-such-application", `/${SCHOOL}/admissions/${NOWHERE}`],
    ["/[school]/admissions/[applicationId]/accept", "not-an-id", `/${SCHOOL}/admissions/not-an-id/accept`],
    ["/[school]/admissions/[applicationId]/accept", "no-such-application", `/${SCHOOL}/admissions/${NOWHERE}/accept`],
    ["/[school]/admissions/entry-level/draws/slips", "not-an-id", `/${SCHOOL}/admissions/entry-level/draws/slips?draw=not-an-id`],
    ["/[school]/admissions/entry-level/draws/slips", "no-such-draw", `/${SCHOOL}/admissions/entry-level/draws/slips?draw=${NOWHERE}`],
    ["/[school]/notices/[noticeId]", "not-an-id", `/${SCHOOL}/notices/not-an-id`],
    ["/[school]/messages/[requestId]", "not-an-id", `/${SCHOOL}/messages/not-an-id`],
    ["/parent/children/[studentId]", "not-an-id", "/parent/children/not-an-id"],
    ["/parent/children/[studentId]", "not-their-child", `/parent/children/${ids.otherStudentId}`],
    ["/parent/notices/[noticeId]", "not-an-id", "/parent/notices/not-an-id"],
    ["/[school]/workspace/[documentId]", "not-an-id", `/${SCHOOL}/workspace/not-an-id`],
    ["/[school]/calendar/meeting/[meetingId]", "not-an-id", `/${SCHOOL}/calendar/meeting/not-an-id`],
    ["/[school]/admin/documents/report-cards/[stage]", "no-such-stage", `/${SCHOOL}/admin/documents/report-cards/no-such-stage`],
    ["/[school]/admin/documents/school-documents/[layoutId]", "not-an-id", `/${SCHOOL}/admin/documents/school-documents/not-an-id`],
  ];
  for (const [route, variant, address] of extra) visits.push({ route, variant, address, window: "desktop" });
  return visits;
}

const fileNameOf = (visit) =>
  `${visit.route === "/" ? "home" : visit.route.slice(1).replace(/[[\].]/g, "").replace(/\//g, "_")}${visit.variant ? `--${visit.variant}` : ""}.png`;

/** Opens one address as one person, photographs it, and says what happened. */
async function visit(context, args, person, v, routes, expected) {
  const page = await context.newPage();
  const problems = [];
  page.on("pageerror", (e) => problems.push(`Page error: ${e.message.split("\n")[0]}`));
  page.on("console", (m) => {
    if (m.type() === "error" && !/^Failed to load resource/.test(m.text())) problems.push(`Console: ${m.text().split("\n")[0]}`);
  });
  page.on("response", (r) => {
    const type = r.request().resourceType();
    if (r.status() >= 400 && ["fetch", "xhr"].includes(type) && !r.url().includes("_rsc=")) {
      problems.push(`${r.request().method()} ${new URL(r.url()).pathname} answered ${r.status()}`);
    }
  });
  const response = await page.goto(`${args.base}${v.address}`).catch((e) => {
    problems.push(`Could not open: ${e.message.split("\n")[0]}`);
    return null;
  });
  const hops = [];
  for (let req = response?.request(); req; req = req.redirectedFrom()) hops.unshift(req.url());
  if (hops.length === 0) hops.push(`${args.base}${v.address}`);
  await settle(page);
  if (page.url() !== hops.at(-1)) hops.push(page.url());
  const text = await page.locator("body").innerText().catch(() => "");
  const heading = (await page.locator("h1").first().innerText({ timeout: 1_000 }).catch(() => "")).trim();
  const outcome = outcomeOf(hops, text, routes);
  if (v.window === "phone") {
    // A phone page's bar of pages is fixed to the foot of the screen. A full-length picture taken in an
    // 800-high window draws it 800 down, over the page; a window as tall as the page puts it at the end,
    // where a person sees it once they have scrolled down.
    const height = await page.evaluate(() => document.documentElement.scrollHeight);
    await page.setViewportSize({ width: PHONE_WINDOW.viewport.width, height });
    await settle(page);
  }
  const shot = path.join(args.out, person, fileNameOf(v));
  await page.screenshot({ path: shot, fullPage: true }).catch((e) => problems.push(`No screenshot: ${e.message.split("\n")[0]}`));
  const landed = new URL(page.url()).pathname + new URL(page.url()).search;
  const title = await page.title();
  await page.close();
  return {
    person,
    screen: v.route,
    variant: v.variant,
    address: v.address,
    window: v.window,
    landed,
    outcome,
    expected,
    matches: expected.includes(outcome),
    status: response?.status() ?? null,
    title,
    heading,
    problems: [...new Set(problems)],
    screenshot: path.relative(args.out, shot),
  };
}

async function inTurns(items, size, work) {
  const queue = [...items];
  await Promise.all(Array.from({ length: size }, async () => {
    while (queue.length) await work(queue.shift());
  }));
}

const short = (outcome) =>
  outcome === "opens" ? "opens" : outcome === "not-found" ? "not found" : outcome.replace(/^redirect:/, "→ ");

async function main() {
  const args = parseArgs(process.argv.slice(2));
  const { chromium } = loadPlaywright();
  const words = JSON.parse(readFileSync(WORDS, "utf8"));
  const routes = words.screens.map((s) => s.route);
  const people = words.people.map((p) => p.id).filter((id) => !args.only || args.only.includes(id));
  for (const id of people) {
    if (!(id in SAMPLE_PEOPLE)) throw new Error(`screens.json knows a kind of person (${id}) with no sample person here.`);
  }
  mkdirSync(args.out, { recursive: true });

  const browser = await chromium.launch(args.chrome ? { executablePath: args.chrome, headless: true } : { channel: "chrome", headless: true });
  const prepare = async (context) => {
    watchRequests(context);
    if (!args.cloudflare) {
      await context.route("https://challenges.cloudflare.com/**", (route) =>
        route.fulfill({ status: 200, contentType: "text/javascript", body: TURNSTILE_STAND_IN }),
      );
    }
    return context;
  };
  const contexts = {};
  const phones = {};
  const homes = {};
  try {
    // Every sample person is signed in, so the ids can be read from their screens.
    for (const id of Object.keys(SAMPLE_PEOPLE)) {
      contexts[id] = await prepare(await browser.newContext({
        viewport: { width: WIDTH, height: 900 },
        colorScheme: "light",
        reducedMotion: "reduce",
        locale: "en-IN",
        timezoneId: "Asia/Kolkata",
      }));
      if (SAMPLE_PEOPLE[id]) homes[id] = await signIn(contexts[id], args, SAMPLE_PEOPLE[id]);
      // The same person on a phone: the sign-in travels with the cookies.
      phones[id] = await prepare(await browser.newContext({
        ...PHONE_WINDOW,
        storageState: await contexts[id].storageState(),
        colorScheme: "light",
        reducedMotion: "reduce",
        locale: "en-IN",
        timezoneId: "Asia/Kolkata",
      }));
      console.log(`Signed in: ${id}${SAMPLE_PEOPLE[id] ? ` (${SAMPLE_PEOPLE[id]}) → ${homes[id]}` : " (not signed in)"}`);
    }
    const ids = await sampleIds(contexts, args);
    const visits = visitsFor(routes, ids);

    const results = [];
    await inTurns(people, 3, async (person) => {
      mkdirSync(path.join(args.out, person), { recursive: true });
      for (const v of visits) {
        const screen = words.screens.find((s) => s.route === v.route);
        const expected = [...new Set(screen.access.filter((a) => a.people.includes(person)).map((a) => a.result))];
        results.push(await visit((v.window === "phone" ? phones : contexts)[person], args, person, v, routes, expected));
      }
      console.log(`Done: ${person}`);
    });
    results.sort((a, b) => routes.indexOf(a.screen) - routes.indexOf(b.screen) || (a.variant ?? "").localeCompare(b.variant ?? "") || people.indexOf(a.person) - people.indexOf(b.person));

    // An outcome screens.json expects that no visit produced: either the
    // sample data cannot show it, or the map is wrong.
    const unseen = [];
    for (const screen of words.screens) {
      for (const person of people) {
        const mine = results.filter((r) => r.screen === screen.route && r.person === person);
        for (const a of screen.access.filter((x) => x.people.includes(person))) {
          if (!mine.some((r) => r.outcome === a.result)) unseen.push({ screen: screen.route, person, result: a.result, note: a.note });
        }
      }
    }
    const mismatches = results.filter((r) => !r.matches);
    writeFileSync(
      path.join(args.out, "results.json"),
      JSON.stringify({ taken: new Date().toISOString(), base: args.base, homes, ids, mismatches: mismatches.length, unseen, results }, null, 2) + "\n",
    );

    console.log(`\n${results.length} visits, ${results.filter((r) => r.matches).length} as screens.json says.`);
    for (const r of mismatches) {
      console.log(`DIFFERS  ${r.person} at ${r.address}${r.variant ? ` (${r.variant})` : ""}: ${short(r.outcome)}; screens.json says ${r.expected.map(short).join(" or ") || "nothing"}`);
    }
    for (const u of unseen) console.log(`NOT SEEN ${u.person} at ${u.screen}: ${short(u.result)} (${u.note})`);
    for (const r of results.filter((x) => x.problems.length)) {
      console.log(`PROBLEM  ${r.person} at ${r.address}: ${r.problems.join("; ")}`);
    }
    console.log(`\nScreenshots and results.json are in ${args.out}`);
    process.exitCode = mismatches.length ? 1 : 0;
  } finally {
    await browser.close();
  }
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  main().catch((e) => {
    console.error(e.message);
    process.exit(2);
  });
}
