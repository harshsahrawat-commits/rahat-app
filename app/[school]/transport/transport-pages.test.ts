import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { DELETE_WORDS } from "@/components/app/delete-words";
import { TRANSPORT_ERRORS, transportError } from "@/lib/transport/words";

// The Transport pages (docs/transport.md, part 2) open only for whoever keeps
// transport at the school and the admin, through transportForPage()
// (lib/transport/reads.ts, tested beside it). vitest here cannot render a
// page, so this reads the code, as app/[school]/fees/fee-pages.test.ts does.

const here = path.dirname(fileURLToPath(import.meta.url));

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

const src = (file: string) => stripComments(readFileSync(path.join(here, file), "utf8"));
const LIST = "page.tsx";
const BUS = path.join("buses", "[busId]", "page.tsx");
const ROUTE = path.join("routes", "[routeId]", "page.tsx");
const STOPS = path.join("routes", "[routeId]", "StopRows.tsx");
const CHANGES = path.join("changes", "page.tsx");
/** The pages something is saved on; Changes is only read. */
const SAVED = [LIST, BUS, ROUTE];
const PAGES = [...SAVED, CHANGES];

describe("the Transport pages", () => {
  it("open only for whoever keeps transport, and are not found for anyone else", () => {
    expect(src(LIST)).toMatch(/const actor = await transportForPage\(school\);\s*if \(!actor\) notFound\(\);/);
    expect(src(BUS)).toMatch(/const actor = await transportForPage\(school\);\s*if \(!actor \|\| !isUuid\(busId\)\) notFound\(\);/);
    expect(src(CHANGES)).toMatch(/const actor = await transportForPage\(school\);\s*if \(!actor\) notFound\(\);/);
    expect(src(ROUTE)).toMatch(/const actor = await transportForPage\(school\);\s*if \(!actor \|\| !isUuid\(routeId\)\) notFound\(\);/);
    for (const file of PAGES) expect(src(file), file).not.toMatch(/createAdminClient|service_role/);
  });

  it("a bus or a route of another school, or one that was removed, is not found", () => {
    // readBuses() and readRoutes() read this school's buses and routes in use only.
    expect(src(ROUTE)).toMatch(/const route = routes\.find\(\(r\) => r\.id === routeId\);\s*if \(!route\) notFound\(\);/);
    expect(src(BUS)).toMatch(/const bus = all\.buses\.find\(\(b\) => b\.id === busId\);\s*if \(!bus\) notFound\(\);/);
  });

  it("every save opens the saved page as a full page load, so it shows without a reload", () => {
    const action = stripComments(readFileSync(path.join(here, "..", "..", "actions", "transport.ts"), "utf8"));
    expect(action).not.toMatch(/\bredirect\(/);
    expect(action).toMatch(/&n=\$\{saveMark\(\)\}/);
    for (const file of SAVED) {
      expect(src(file), file).not.toMatch(/<form\b/);
      expect(src(file), file).toMatch(/<SaveForm\b/);
    }
  });

  it("removing a bus, a route or a stop asks first, in the owner's words, naming what goes", () => {
    expect(`${DELETE_WORDS.delete.heading("Bus 4")} ${DELETE_WORDS.delete.ask}`).toBe("You are about to delete Bus 4. Do you still want to delete it?");
    // Rahat's one box for every delete (components/app/ConfirmDeleteSave.tsx): the first tap only asks, the bus goes on the second.
    expect(src(BUS)).toMatch(/<ConfirmDeleteSave[^>]*what=\{bus\.name\}[^>]*action=\{removeBus\.bind/);
    expect(src(ROUTE)).toMatch(/<ConfirmDeleteSave[^>]*what=\{route\.name\}[^>]*action=\{removeRoute\.bind/);
    expect(src(STOPS)).toMatch(/<ConfirmDeleteSave[^>]*what=\{stop\.name\}[^>]*action=\{removeStop\.bind/);
  });

  it("how a save went is said at the part of the page it was made in, so a refusal is never out of sight", () => {
    const action = stripComments(readFileSync(path.join(here, "..", "..", "actions", "transport.ts"), "utf8"));
    const page: Record<string, string> = { crew: BUS, routes: LIST, bus: ROUTE, stops: ROUTE };
    const parts = new Set([...action.matchAll(/answer(?:On)?\([^\n]*, "([a-z]+)"\)/g)].map((m) => m[1]!));
    expect([...parts].sort()).toEqual(Object.keys(page).sort());
    for (const at of parts) {
      expect(src(page[at]!), at).toMatch(new RegExp(`<section id="${at}"`));
      expect(src(page[at]!), at).toContain(`<Notice asked={asked} at="${at}" />`);
    }
    for (const file of SAVED) expect(src(file), file).toContain("<Notice asked={asked} />");
  });

  it("the list of every change is only read, and opens from the Transport page, a bus and a route, each showing its own", () => {
    expect(src(CHANGES)).not.toMatch(/<SaveForm|<button|app\/actions/);
    expect(src(LIST)).toContain("href={`/${school}/transport/changes`}");
    expect(src(BUS)).toContain("href={`/${school}/transport/changes?bus=${bus.id}`}");
    expect(src(ROUTE)).toContain("href={`/${school}/transport/changes?route=${route.id}`}");
  });

  it("a bus's page says on which days the bus runs each of its routes, not only which routes they are", () => {
    // The words themselves are tested beside words.runs() (lib/transport/view.test.ts).
    expect(src(BUS)).toContain("const mine = routesOf(bus.id, routes);");
    expect(src(BUS)).toMatch(/mine\.map\(\(\{ route, when \}\) => \([\s\S]*?\{\[words\.stopsCount\(route\.stopCount\), \.\.\.words\.runs\(bus\.name, when, today\)\]\.join\(" · "\)\}/);
  });

  it("a bus's page gives the driver's and the marshal's last day, those who follow with their days, and says when nobody has the job today", () => {
    expect(src(BUS)).toContain("{now.to ? words.upTo(now.to) : words.since(now.from)}");
    expect(src(BUS)).toContain("{turn.name} <span className=\"text-muted\">· {turn.to ? words.days(turn.from, turn.to) : words.onwards(turn.from)}</span>");
    expect(src(BUS)).toContain("{words.nobodyToday[job]}");
  });

  it("a route's page gives its bus's last day and every bus planned with its days, says how to take a planned one back, and says when no bus runs it today", () => {
    expect(src(ROUTE)).toMatch(/\{now\.to \? <span[^>]*>\{words\.upTo\(now\.to\)\}<\/span> : null\}/);
    expect(src(ROUTE)).toMatch(/\{next\.map\(\(span\) => \(\s*<p[^>]*>\s*\{words\.planned\(busName\(span\.value\), span\.from, span\.to\)\}/);
    expect(src(ROUTE)).toMatch(/\{next\.length > 0 \? <p[^>]*>\{words\.takeBack\}<\/p> : null\}/);
    expect(src(ROUTE)).toContain("{words.noBusToday}");
  });

  it("a change the families read says so beside the reason, one only the staff read says that", () => {
    expect(src(ROUTE)).toMatch(/<DaysBoxes [^>]*id="route-bus"[^>]*reasonHint=\{words\.familyReasonHint\}/);
    expect(src(BUS)).toMatch(/<DaysBoxes [^>]*id=\{job\}[^>]*reasonHint=\{words\.crewReasonHint\}/);
  });

  it("a mistake is said in words, and an address nobody sent says nothing", () => {
    for (const [word, sentence] of Object.entries(TRANSPORT_ERRORS)) expect(transportError(word)).toBe(sentence);
    expect(transportError("toString")).toBeNull();
    expect(transportError(undefined)).toBeNull();
  });
});
