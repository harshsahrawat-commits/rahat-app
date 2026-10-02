#!/usr/bin/env node
/**
 * Builds the product map page (docs/product-map.md, "The page") from the
 * map's two files and a screenshot run of scripts/product-map/capture.mjs.
 *
 * It reads docs/product-map/screens.json and code-facts.json, and the run's
 * results.json and screenshots, and writes into a folder outside the
 * repository: index.html (template.html with the map's data inside) and
 * img/, one small JPEG per distinct screenshot. Claude Code publishes that
 * folder as the private claude.ai page with its Artifact tool; Codex can
 * build it but has no way to publish it.
 *
 *   node scripts/product-map/page/build.mjs --capture ~/rahat-map-screenshots/<date> --out ~/rahat-map-page
 *
 * The pictures are made with sips, which comes with macOS.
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
  "/sign-up": "Getting an account",
  "/app": "After sign-in",
  "/parent": "Parent home",
  "/parent/children/[studentId]": "A child, for a parent",
  "/[school]": "Staff home",
  "/[school]/sections/[sectionId]/attendance": "Attendance register",
  "/[school]/students": "Students",
  "/[school]/students/[studentId]": "A child's record",
  "/[school]/documents": "Add a document",
  "/[school]/tasks": "Tasks",
  "/[school]/[...rest]": "Any other school address",
  "/[school]/admin": "Set-up overview",
  "/[school]/admin/session": "Session and terms",
  "/[school]/admin/classes": "Classes and Sections",
  "/[school]/admin/classes/[classId]": "One Class",
  "/[school]/admin/subjects": "Subjects",
  "/[school]/admin/subjects/[classId]": "Subjects in one Class",
  "/[school]/admin/staff": "Staff",
  "/[school]/admin/teaching": "Who teaches what",
  "/[school]/admin/settings": "Settings",
  "/[school]/admin/[area]": "Any other set-up address",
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
  "no-such-section": "A Section that isn't there",
  "no-such-child": "A child who isn't there",
  "not-their-child": "Another family's child",
};

// The gaps of issue #202 and the changes the owner has decided on, until the
// page's edit mode keeps them. Update these when an item is fixed or decided.
const GAPS = [
  { n: 1, title: "Add a document can't be reached by clicking", plain: "No menu, button or link leads to it; it opens only by typing its address. Students names it in words, not as a link.", screens: ["/[school]/documents", "/[school]/students"] },
  { n: 2, title: "Upload messages point teachers to Tasks, which they can't open", plain: "Status lines say the office can try again from Tasks; teachers, counsellors and the school's other kinds can't open Tasks.", screens: ["/[school]/documents", "/[school]/tasks"] },
  { n: 3, title: "Set-up still says staff pages don't use it", plain: "The overview's closing note and the Settings word cards say set-up doesn't change what staff see. Untrue since the attendance page.", screens: ["/[school]/admin", "/[school]/admin/settings"] },
  { n: 4, title: "The overview's ticks don't mean done", plain: "Staff is always ticked because the admin counts as staff; Settings is never ticked, whatever is saved.", screens: ["/[school]/admin"] },
  { n: 5, title: "Staff can open the parent pages", plain: "Staff who type the parent address see every child of their school as 'Your children', can open each child's parent page, see 'Nothing marked yet' for attendance whatever was marked, and have no way back. Confirmed in the browser on 2 October 2026. Your decision: the staff-and-parent switch.", screens: ["/parent", "/parent/children/[studentId]"], proposal: 1 },
  { n: 6, title: "A parent's child page has no way back to the list", plain: "The words 'All children' exist but are never shown.", screens: ["/parent/children/[studentId]"] },
  { n: 7, title: "The register's browser tab doesn't name the class", plain: "It always says 'Attendance — Rahat'.", screens: ["/[school]/sections/[sectionId]/attendance"] },
  { n: 8, title: "Four staff pages take the school from the person, not the address", plain: "Students, a child's record, Add a document and Tasks use the person's first staff record. The rest of step 5's 'the school comes from the address' work.", screens: ["/[school]/students", "/[school]/students/[studentId]", "/[school]/documents", "/[school]/tasks"] },
  { n: 9, title: "A mistyped child address shows an error", plain: "'Couldn't load this… Try again', and Try again never works. Every other screen says 'This page doesn't exist.'", screens: ["/[school]/students/[studentId]"] },
];
const PROPOSALS = [
  {
    id: 1,
    title: "Switch account type, for staff who are also parents",
    status: "Decided 2 October 2026 · not built yet",
    why: "A teacher whose own child studies at a school using Rahat needs both sides with one sign-in.",
    decisions: [
      "One sign-in, and a simple “switch account type” between the staff side and the parent side, like the row of names a parent with several children switches between. Only people who are both see it.",
      "After signing in they land on the staff side, as today. The parent side is one tap away.",
      "Staff who are not parents and type the parent address are taken back to their own home page.",
      "The parent side shows only their own children.",
      "The same switch works when the child is at a different school that uses Rahat.",
      "The admin account never gets the switch: it is a separate, unique kind of account. An admin who is also a parent signs in as a parent with another account.",
    ],
    screens: ["/parent", "/parent/children/[studentId]", "/[school]", "/app"],
  },
];

const missing = words.screens.map((s) => s.route).filter((r) => !SHORT[r]);
if (missing.length) throw new Error(`Give these screens a short name in SHORT: ${missing.join(", ")}`);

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
    leadsTo: s.leadsTo.map((l) => ({ label: l.label, to: l.to, when: l.when })),
    access: s.access.map((a) => ({ people: a.people, result: a.result, note: a.note })),
    differences: s.differences,
    asBuilt: s.asBuilt,
    frames: framesOf(route),
  };
});

// One small JPEG per distinct screenshot: many screens look the same for several people.
mkdirSync(path.join(args.out, "img"), { recursive: true });
const imageOf = new Map();
for (const r of run.results) {
  const file = path.join(args.capture, r.screenshot);
  const hash = createHash("md5").update(readFileSync(file)).digest("hex").slice(0, 10);
  const jpeg = path.join(args.out, "img", `${hash}.jpg`);
  if (!existsSync(jpeg)) {
    execFileSync("sips", ["-s", "format", "jpeg", "-s", "formatOptions", "72", "--resampleWidth", "720", file, "--out", jpeg], { stdio: "ignore" });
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
  proposals: PROPOSALS,
};
const html = readFileSync(path.join(HERE, "template.html"), "utf8").replace(
  "/*MAP_DATA*/null",
  JSON.stringify(data).replace(/</g, "\\u003c"),
);
writeFileSync(path.join(args.out, "index.html"), html);
console.log(
  `Wrote ${path.join(args.out, "index.html")} (${Math.round(html.length / 1024)} KB): ${screens.length} screens, ${visits.length} visits, ${new Set(imageOf.values()).size} pictures, at ${commit}.`,
);
