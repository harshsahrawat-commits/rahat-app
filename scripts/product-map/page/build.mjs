#!/usr/bin/env node
/**
 * Builds the product map page (docs/product-map.md, "The page") from the
 * map's two files and a screenshot run of scripts/product-map/capture.mjs.
 *
 * It reads docs/product-map/screens.json and code-facts.json, and the run's
 * results.json and screenshots, and writes into a folder outside the
 * repository: index.html (template.html with the map's data inside) and
 * img/, one small JPEG per distinct screenshot. Claude Code publishes that
 * folder as the private claude.ai page with its Artifact tool. The page keeps the owner's layout,
 * notes and proposed changes in its own store, not in this repository.
 *
 *   node scripts/product-map/page/build.mjs --capture ~/rahat-map-screenshots/<date> --out ~/rahat-map-page
 *
 * The pictures are made with sips, which comes with macOS, or with
 * ImageMagick where there is no sips (a cloud machine).
 */

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(HERE, "../../..");

const args = { capture: null, out: path.join(os.homedir(), "rahat-map-page") };
for (let i = 2; i < process.argv.length; i += 2) {
  const value = process.argv[i + 1]?.replace(/^~(?=\/)/, os.homedir());
  if (process.argv[i] === "--capture") args.capture = path.resolve(value);
  else if (process.argv[i] === "--out") args.out = path.resolve(value);
  else throw new Error(`Unknown option ${process.argv[i]}. See the comment at the top of this file.`);
}
if (!args.capture || !existsSync(path.join(args.capture, "results.json"))) {
  throw new Error("Pass --capture with a folder that capture.mjs wrote (it holds results.json).");
}
if (args.out.startsWith(ROOT + path.sep)) throw new Error("Keep the built page outside the repository.");

const words = JSON.parse(readFileSync(path.join(ROOT, "docs/product-map/screens.json"), "utf8"));
const facts = JSON.parse(readFileSync(path.join(ROOT, "docs/product-map/code-facts.json"), "utf8"));
const run = JSON.parse(readFileSync(path.join(args.capture, "results.json"), "utf8"));
const commit = execFileSync("git", ["rev-parse", "--short", "HEAD"], { cwd: ROOT, encoding: "utf8" }).trim();

/** The short names the map shows, in the order each column lists them. */
const SHORT = {
  "/": "Why Rahat",
  "/meet-rahat": "Meet Rahat",
  "/our-journey": "Our Journey",
  "/trust": "Trust & data",
  "/privacy": "Privacy",
  "/terms": "Terms",
  "/sign-in": "Sign in",
  "/sign-in/team": "Team sign-in",
  "/sign-in/team/password": "Team password",
  "/sign-in/team/code": "Team code",
  "/sign-up": "Getting an account",
  "/app": "After sign-in",
  "/team": "Rahat team",
  "/team/[school]": "Case file",
  "/team/[school]/sources/[source]": "What Rahat read",
  "/team/[school]/plan": "Week-two plan",
  "/team/[school]/feedback": "Feedback (team)",
  "/team/[school]/updates": "New updates (team)",
  "/parent": "Parent home",
  "/parent/children/[studentId]": "A child, for a parent",
  "/parent/children/[studentId]/clubs": "Choosing clubs, for a parent",
  "/parent/guide": "Welcome to the school",
  "/[school]": "Staff home",
  "/[school]/sections/[sectionId]/attendance": "Attendance register",
  "/[school]/students": "Students",
  "/[school]/students/admit": "Admit a child",
  "/[school]/students/board-registration": "Board registration",
  "/[school]/admissions": "Applications",
  "/[school]/admissions/[applicationId]": "An application",
  "/[school]/admissions/[applicationId]/accept": "Accept an application",
  "/[school]/admissions/settings": "Admissions settings",
  "/[school]/admissions/entry-level": "Entry-level admissions",
  "/[school]/admissions/entry-level/claims": "Checking claims",
  "/[school]/admissions/entry-level/lists": "Lists",
  "/[school]/admissions/entry-level/draws": "Draws of lots",
  "/[school]/admissions/entry-level/draws/screen": "Draw on screen",
  "/[school]/admissions/entry-level/draws/slips": "Slips for the draw",
  "/[school]/admissions/entry-level/questions": "Questions from parents",
  "/[school]/admissions/poster": "QR poster",
  "/apply/[school]": "Apply for admission",
  "/apply/[school]/lists": "Admission lists",
  "/apply/[school]/status": "Check your application",
  "/check": "Check a document",
  "/check/[code]": "Document checked",
  "/[school]/students/[studentId]": "A child's record",
  "/[school]/students/[studentId]/attendance": "Child attendance",
  "/[school]/students/[studentId]/attendance-letter": "Attendance letter",
  "/[school]/your-class": "Your Class",
  "/[school]/your-class/report-cards": "Report cards",
  "/[school]/classes": "Classes",
  "/[school]/classes/attendance-rules": "Attendance rules",
  "/[school]/classes/attendance-rules/[ruleId]": "Shortage list",
  "/[school]/classes/[classId]": "A Class",
  "/[school]/classes/sections/[sectionId]": "A Section in Classes",
  "/[school]/classes/sections/[sectionId]/children": "A Section's children",
  "/[school]/classes/sections/[sectionId]/attendance": "A Section's attendance today",
  "/[school]/classes/sections/[sectionId]/term-attendance": "A Section's attendance this term",
  "/[school]/classes/sections/[sectionId]/teachers": "A Section's teachers",
  "/[school]/classes/sections/[sectionId]/coming-up": "Coming up for a Section",
  "/[school]/classes/sections/[sectionId]/notices": "A Section's notices to families",
  "/[school]/classes/sections/[sectionId]/analytics": "How a Section is doing",
  "/[school]/classes/sections/[sectionId]/remarks": "A Section's remarks",
  "/[school]/classes/sections/[sectionId]/analytics/subjects/[subjectId]": "A Section in one subject",
  "/[school]/classes/sections/[sectionId]/analytics/tests/[testId]": "A Section in one test",
  "/[school]/report-cards": "Report cards to issue",
  "/[school]/report-cards/[sectionId]": "A Section's report cards to issue",
  "/[school]/marks": "Marks",
  "/[school]/marks/groups/[groupId]": "A group's tests",
  "/[school]/marks/tests/[testId]": "A test",
  "/[school]/marks/sections/[sectionId]": "A Section's results",
  "/[school]/[...rest]": "Any other school address",
  "/[school]/admin": "Set-up overview",
  "/[school]/admin/session": "Session and terms",
  "/[school]/admin/classes": "Classes and Sections",
  "/[school]/admin/classes/[classId]": "One Class",
  "/[school]/admin/subjects": "Subjects",
  "/[school]/admin/subjects/[classId]": "Subjects in one Class",
  "/[school]/admin/staff": "Staff",
  "/[school]/admin/staff/add": "Add person",
  "/[school]/admin/staff/people": "Your staff",
  "/[school]/admin/staff/kinds": "Kinds of account",
  "/[school]/admin/staff/titles": "Post titles",
  "/[school]/admin/staff/class-teachers": "Class teachers",
  "/[school]/admin/staff/responsibilities": "Other responsibilities",
  "/[school]/admin/departments": "Departments",
  "/[school]/admin/staff/[staffId]": "A person's page",
  "/[school]/me": "My details",
  "/[school]/me/habits": "How Rahat arranges your screens",
  "/[school]/memory": "My memory",
  "/[school]/feedback": "Feedback and ideas",
  "/[school]/fit": "Fit my school",
  "/[school]/updates": "New updates",
  "/[school]/memory/skills": "Your skills",
  "/[school]/cover": "Substitution",
  "/[school]/cover/month": "Substitutions this month",
  "/[school]/pay": "My pay",
  "/[school]/pay/[month]": "A month's payslip",
  "/[school]/your-time": "Your time at the school",
  "/[school]/your-time/pay/[month]": "A payslip after the last day",
  "/[school]/your-time/messages/[requestId]": "A message after the last day",
  "/[school]/salaries": "Salaries",
  "/[school]/medical-room": "Medical room",
  "/[school]/fees": "Fees",
  "/[school]/fees/not-paid": "Fees not paid",
  "/[school]/fees/to-confirm": "Payments to confirm",
  "/[school]/library": "Library",
  "/[school]/library/books": "Books",
  "/[school]/library/rules": "Loan rules",
  "/[school]/fees/ways": "Online payments",
  "/[school]/fees/children/[studentId]": "A child's fees",
  "/[school]/fees/plan": "Fee plan",
  "/[school]/fees/sections/[sectionId]": "A Section's fees",
  "/[school]/transport": "Transport",
  "/[school]/transport/buses/[busId]": "One bus",
  "/[school]/transport/routes/[routeId]": "One route",
  "/[school]/transport/changes": "Changes",
  "/[school]/transport/children": "Children",
  "/[school]/transport/children/[studentId]": "One child",
  "/[school]/transport/routes/[routeId]/list": "Bus list",
  "/[school]/transport/upload": "Upload sheet",
  "/[school]/bus-changes": "Bus changes",
  "/[school]/your-bus": "Your bus",
  "/[school]/circulars": "Board circulars",
  "/[school]/salaries/[month]": "A month's salaries",
  "/[school]/salaries/[month]/[staffId]": "A person's month for Accounts",
  "/[school]/chats": "Your chats",
  "/parent/me": "My details (parent)",
  "/parent/consent": "Consent (parent)",
  "/parent/memory": "My memory (parent)",
  "/parent/feedback": "Feedback and ideas (parent)",
  "/parent/updates": "New updates (parent)",
  "/parent/chats": "Your chats (parent)",
  "/[school]/admin/teaching": "Who teaches what",
  "/[school]/admin/settings": "Settings",
  "/[school]/admin/documents": "Document look",
  "/[school]/admin/guide": "Welcome guide",
  "/[school]/admin/[area]": "Any other set-up address",
  // A new screen goes last. Each screen outside the page's first layout (template.html, LAYOUT) has a row of
  // the column on the left, in this order, and stands there until the owner moves it; a screen added higher
  // up would move down every screen below it that the owner has not moved.
  "/marketing/phone": "Why Rahat (phone)",
  "/marketing/phone/meet-rahat": "Meet Rahat (phone)",
  "/marketing/phone/our-journey": "Our Journey (phone)",
  "/marketing/phone/trust": "Trust & data (phone)",
  "/marketing/phone/privacy": "Privacy (phone)",
  "/marketing/phone/terms": "Terms (phone)",
  "/[school]/notices": "Notices",
  "/[school]/notices/new": "Write a notice",
  "/[school]/notices/[noticeId]": "A notice",
  "/[school]/messages": "Messages",
  "/[school]/messages/new": "New message",
  "/[school]/messages/[requestId]": "A conversation",
  "/parent/notices": "Notices (parent)",
  "/parent/fees": "Fees (parent)",
  "/parent/notices/[noticeId]": "A notice, for a parent",
  "/parent/messages": "Messages (parent)",
  "/parent/messages/new": "New message, for a parent",
  "/parent/messages/[requestId]": "A conversation, for a parent",
  "/[school]/homework": "Homework",
  "/[school]/homework/[homeworkId]": "Change homework",
  "/[school]/remarks": "Remarks",
  "/[school]/remarks/groups/[groupId]": "A group's remarks",
  "/[school]/remarks/sections/[sectionId]": "Your Class's remarks",
  "/[school]/remarks/children/[studentId]": "A child's remark",
  "/[school]/admin/calendar": "Calendar",
  "/[school]/calendar": "Calendar",
  "/[school]/calendar/meeting/new": "New meeting",
  "/[school]/calendar/meeting/[meetingId]": "Change meeting",
  "/[school]/workspace": "Workspace",
  "/[school]/workspace/[documentId]": "A document",
  "/[school]/signing/[signingId]": "Signing",
  "/parent/calendar": "Calendar (parent)",
  "/[school]/admin/documents/report-cards/[stage]": "A stage's report card",
  "/[school]/admin/documents/school-documents/[layoutId]": "One of the school's documents",
  "/[school]/admin/timetable": "Timetable",
  "/[school]/admin/timetable/sections/[sectionId]": "A Section's week",
  "/[school]/admin/timetable/teachers/[staffId]": "A teacher's week",
  "/[school]/timetable": "Timetable (in charge)",
  "/[school]/timetable/sections/[sectionId]": "A Section's week (in charge)",
  "/[school]/admin/leave": "Leave set-up",
  "/[school]/admin/attendance": "Attendance rules",
  "/[school]/leave": "Leave",
  "/[school]/rules": "School rules",
  "/[school]/leave/plan": "Long leave plan",
  "/[school]/handover/[staffId]": "Handover package",
  "/[school]/staff": "People",
  "/[school]/staff/[staffId]": "A staff member's page",
  "/[school]/admin/clubs": "Clubs, houses and teams",
  "/[school]/admin/clubs/houses": "Give houses",
  "/[school]/admin/clubs/points": "House points",
  "/[school]/admin/clubs/choices": "Club choices",
  "/[school]/admin/clubs/choices/places": "Club places",
  "/[school]/clubs/[studentGroupId]": "A house, club or team",
  "/[school]/clubs/[studentGroupId]/children": "Choose children",
};
const AREAS = [
  { id: "Public website", say: "What anyone can read" },
  { id: "Getting in", say: "Signing in, and where Rahat sends you" },
  { id: "Parents", say: "A parent's side" },
  { id: "Staff", say: "Everyday school work" },
  { id: "School set-up", say: "The admin's control room" },
];
const PEOPLE_LABEL = { custom: "Accounts", counselor: "Counsellor", "other-school-staff": "Another school's staff" };
/** The sample people of supabase/seed.sql that capture.mjs signs in as. */
const SAMPLE = {
  visitor: "not signed in",
  admin: "Anita Admin Test",
  principal: "Priya Principal Test",
  teacher: "Tarun Teacher Test, Class teacher of 4-A",
  office: "Omkar Office Test",
  counselor: "Chitra Counsellor Test",
  custom: "Arun Accounts Test, on the Accounts kind",
  parent: "Parent of Aarav Test (one child)",
  "other-school-staff": "Omar Other Test, principal at Other School",
};
const VARIANT = {
  "not-an-id": "A mistyped address",
  "no-such-class": "A Class that isn't there",
  "no-such-person": "Someone not on the staff",
  "no-such-section": "A Section that isn't there",
  "no-such-child": "A child who isn't there",
  "not-their-child": "Another family's child",
  "no-such-application": "An application that isn't there",
  "no-such-draw": "A draw that isn't there",
  "no-such-stage": "A stage that isn't there",
};

// The open gaps of issue #202 (1 and 2 went with the parked paperwork pipeline,
// #210; 3, 4, 6, 7, 8 and 9 are fixed; 5, the switch between the staff and
// parent sides, is the menu under the person's name since #225). Add a gap here
// when a review finds one. (The owner's proposed changes live in the page's own
// store, not here.)
const GAPS = [];

const missing = words.screens.map((s) => s.route).filter((r) => !SHORT[r]);
if (missing.length) throw new Error(`Give these screens a short name in SHORT: ${missing.join(", ")}`);

// A link written in a file that three or more screens share (a header, a side
// menu, the website's menu and footer) is a menu link: the map draws it only
// while its screen is selected, so the sheet is not buried in arrows.
const usedBy = new Map();
for (const s of words.screens) for (const l of s.leadsTo) {
  const file = l.at?.split(":")[0];
  if (!file) continue;
  if (!usedBy.has(file)) usedBy.set(file, new Set());
  usedBy.get(file).add(s.route);
}
const isMenu = (l) => (usedBy.get(l.at?.split(":")[0])?.size ?? 0) >= 3;

// The frames (headers, side menus) around a screen, from the layout files the code wraps it in.
const framesOf = (route) => {
  const code = facts.screens.find((s) => s.route === route);
  const files = new Set([...(code?.layouts ?? []), ...(code?.links ?? []).filter((l) => l.from === "layout").map((l) => l.at.split(":")[0])]);
  return words.layouts.filter((l) => files.has(l.file)).map((l) => l.name);
};

const screens = Object.keys(SHORT).map((route) => {
  const s = words.screens.find((x) => x.route === route);
  if (!s) throw new Error(`${route} has a short name but is not in screens.json`);
  return {
    route,
    short: SHORT[route],
    area: s.area,
    purpose: s.purpose,
    shows: s.shows,
    actions: s.actions.map((a) => ({ label: a.label, does: a.does })),
    leadsTo: s.leadsTo.map((l) => ({ label: l.label, to: l.to, when: l.when, menu: isMenu(l) })),
    access: s.access.map((a) => ({ people: a.people, result: a.result, note: a.note })),
    differences: s.differences,
    asBuilt: s.asBuilt,
    frames: framesOf(route),
  };
});

// One small JPEG per distinct screenshot: many screens look the same for several people. sips comes with macOS;
// elsewhere ImageMagick does the same: 720 wide, quality 72.
const hasSips = (() => {
  try {
    execFileSync("which", ["sips"], { stdio: "ignore" });
    return true;
  } catch {
    return false;
  }
})();
const toJpeg = (file, jpeg) =>
  hasSips
    ? execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "72", "--resampleWidth", "720", file, "--out", jpeg], { stdio: "ignore" })
    : execFileSync("convert", [file, "-resize", "720x", "-quality", "72", jpeg], { stdio: "ignore" });
mkdirSync(path.join(args.out, "img"), { recursive: true });
const imageOf = new Map();
for (const r of run.results) {
  const file = path.join(args.capture, r.screenshot);
  const hash = createHash("md5").update(readFileSync(file)).digest("hex").slice(0, 10);
  const jpeg = path.join(args.out, "img", `${hash}.jpg`);
  if (!existsSync(jpeg)) {
    toJpeg(file, jpeg);
  }
  imageOf.set(r.screenshot, hash);
}

const UUID = /[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/g;
const visits = run.results.map((r) => ({
  person: r.person,
  screen: r.screen,
  variant: r.variant ? (VARIANT[r.variant] ?? r.variant) : null,
  address: r.address.replace(UUID, "…"),
  outcome: r.outcome,
  landed: r.landed.replace(/\?.*$/, "").replace(UUID, "…"),
  heading: r.heading,
  img: imageOf.get(r.screenshot),
  matches: r.matches,
}));

const data = {
  commit,
  taken: run.taken,
  visitsTotal: visits.length,
  visitsMatching: visits.filter((v) => v.matches).length,
  areas: AREAS,
  people: words.people.map((p) => ({ id: p.id, name: PEOPLE_LABEL[p.id] ?? p.name, plain: p.plain, sample: SAMPLE[p.id], home: run.homes[p.id] ?? null })),
  screens,
  visits,
  frames: words.layouts.map((l) => ({ name: l.name, leadsTo: l.leadsTo.map((x) => ({ label: x.label, to: x.to, when: x.when })) })),
  gaps: GAPS,
};
const html = readFileSync(path.join(HERE, "template.html"), "utf8").replace(
  "/*MAP_DATA*/null",
  JSON.stringify(data).replace(/</g, "\\u003c"),
);
writeFileSync(path.join(args.out, "index.html"), html);
console.log(
  `Wrote ${path.join(args.out, "index.html")} (${Math.round(html.length / 1024)} KB): ${screens.length} screens, ${visits.length} visits, ${new Set(imageOf.values()).size} pictures, at ${commit}.`,
);
