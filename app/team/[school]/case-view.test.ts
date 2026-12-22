// A school's case file as the Rahat team sees it: the people, notes and
// documents worked out from the case's rows, and that the page is the team's
// alone. The page and its parts are checked by SOURCE SCAN, as
// app/[school]/layout.test.ts explains: vitest runs in node with no JSX
// renderer, so their output cannot be asserted here.

import { describe, expect, it } from "vitest";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { CASE_COPY, SOURCES_SHOWN, caseFileHref, caseSchool, peopleView, sizeWords, sourcesView, type FileRead, type PersonRead, type SourceRead } from "./case-view";

const HERE = path.dirname(fileURLToPath(import.meta.url));
const stripComments = (src: string) => src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const read = (file: string) => stripComments(readFileSync(path.join(HERE, file), "utf8"));
const page = read("page.tsx");
const parts = readdirSync(HERE).filter((f) => f.endsWith(".tsx") && f !== "page.tsx");

const id = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CASE = id(3);
const w = CASE_COPY;

const person = (n: number, over: Partial<PersonRead> = {}): PersonRead => ({
  id: id(n), full_name: `Person ${n}`, role: "Teacher", role_plural: null, email: null, is_head: false, stopped_at: null, removed_at: null, ...over,
});
const source = (n: number, over: Partial<SourceRead> = {}): SourceRead => ({
  id: id(n), kind: "owner_note", via: "owner", person_id: null, title: null, body: "Words.", received_at: "2026-11-10T06:30:00+00:00", added_at: "2026-11-10T12:00:00+00:00",
  removed_at: null, removed_why: null, ...over,
});
const file = (n: number, sourceId: string | null, over: Partial<FileRead> = {}): FileRead => ({
  file_id: id(n), source_id: sourceId, part_no: 1, original_name: `file-${n}.pdf`, size_bytes: 2048, ...over,
});

describe("the school a case page is for", () => {
  const rows = [
    { school_id: id(1), slug: "sunrise", name: "Sunrise School", case_id: CASE, case_opened_at: "2026-11-11T19:00:00+00:00" },
    { school_id: id(2), slug: "nextgen", name: "NextGen", case_id: null, case_opened_at: null },
  ];

  it("finds the school by its address, whatever the case of the letters typed, with its case when one is open", () => {
    expect(caseSchool(rows, "Sunrise")).toEqual({ id: id(1), slug: "sunrise", name: "Sunrise School", caseId: CASE, openedAt: "2026-11-11T19:00:00+00:00" });
    expect(caseSchool(rows, "nextgen")).toEqual({ id: id(2), slug: "nextgen", name: "NextGen", caseId: null, openedAt: null });
    expect(caseSchool(rows, "no-such-school")).toBeNull();
    expect(caseSchool([], "sunrise")).toBeNull();
  });
});

describe("the people chosen", () => {
  it("lists the heads first and then by name, with those taken off the list apart", () => {
    const view = peopleView([
      person(1, { full_name: "Zoya Khan" }),
      person(2, { full_name: "asha rao", role_plural: "PGTs (Maths)", email: "asha@sunrise.in" }),
      person(3, { full_name: "Mr Verma", is_head: true }),
      person(4, { full_name: "Gone Person", removed_at: "2026-11-12T00:00:00+00:00" }),
      person(5, { full_name: "Mrs Kapoor", is_head: true, stopped_at: "2026-11-11T19:00:00+00:00" }),
    ]);
    expect(view.chosen.map((p) => p.name)).toEqual(["Mr Verma", "Mrs Kapoor", "asha rao", "Zoya Khan"]);
    expect(view.removed.map((p) => p.name)).toEqual(["Gone Person"]);
    expect(view.chosen[2]).toEqual({ id: id(2), name: "asha rao", role: "Teacher", rolePlural: "PGTs (Maths)", email: "asha@sunrise.in", isHead: false, stopped: false, stoppedWords: null });
    // "Said stop" is dated by the day in India: 19:00 UTC on the 11th is the 12th there.
    expect(view.chosen[1]).toMatchObject({ stopped: true, stoppedWords: w.people.stopped("12 Nov 2026"), email: "", rolePlural: "" });
  });

  it("is two empty lists for a case with nobody named", () => {
    expect(peopleView([])).toEqual({ chosen: [], removed: [] });
  });
});

describe("notes and documents", () => {
  const people = [person(1, { full_name: "Mrs Kapoor" }), person(2, { full_name: "Mr Verma", removed_at: "2026-11-12T00:00:00+00:00" })];

  it("shows the newest first by the day it was said or received, then by when it was added", () => {
    const view = sourcesView(
      [
        source(10, { received_at: "2026-11-10T06:30:00+00:00", added_at: "2026-11-14T00:00:00+00:00", title: "Older, added last" }),
        source(11, { received_at: "2026-11-12T06:30:00+00:00", added_at: "2026-11-12T08:00:00+00:00", title: "Newest day, added first" }),
        source(12, { received_at: "2026-11-12T06:30:00+00:00", added_at: "2026-11-12T09:00:00+00:00", title: "Newest day, added second" }),
      ],
      [],
      people,
      CASE,
    );
    expect(view.kept.map((s) => s.title)).toEqual(["Newest day, added second", "Newest day, added first", "Older, added last"]);
    expect(view).toMatchObject({ removed: [], shown: 3, all: 3 });
  });

  it("says who each came from, naming someone taken off the list by name and someone it cannot find in words", () => {
    const from = (over: Partial<SourceRead>) => sourcesView([source(10, over)], [], people, CASE).kept[0]!.from;
    expect(from({ kind: "owner_note", via: "owner" })).toBe(w.sources.from.owner);
    expect(from({ kind: "owner_note", via: "in_person", person_id: id(1) })).toBe("Mrs Kapoor told you");
    expect(from({ kind: "owner_note", via: "in_person" })).toBe(w.sources.from.inPersonUnnamed);
    expect(from({ kind: "document", via: "document" })).toBe(w.sources.from.handedOver);
    expect(from({ kind: "photo", via: "document", person_id: id(2) })).toBe("Handed over by Mr Verma");
    expect(from({ kind: "document", via: "email" })).toBe(w.sources.from.emailed);
    expect(from({ kind: "email_answer", via: "email", person_id: id(1) })).toBe("Emailed by Mrs Kapoor");
    expect(from({ kind: "document", via: "document", person_id: id(99) })).toBe(`Handed over by ${w.sources.someone}`);
  });

  it("gives each document its own files in page order, each opening through the case, and never a proposal's picture or another source's file", () => {
    const view = sourcesView(
      [source(10, { kind: "photo", via: "document", body: null }), source(11, { kind: "document", via: "document", body: null, title: "Staff handbook" })],
      [
        file(20, id(10), { part_no: 2, original_name: "IMG_2.jpg", size_bytes: 3 * 1024 * 1024 }),
        file(21, id(10), { part_no: 1, original_name: "IMG_1.jpg", size_bytes: 500 }),
        file(22, id(11), { original_name: "handbook.pdf", size_bytes: 340 * 1024 }),
        file(23, null, { part_no: null, original_name: "logo.png" }),
        file(24, id(77), { original_name: "elsewhere.pdf" }),
      ],
      people,
      CASE,
    );
    const [photo, handbook] = [view.kept.find((s) => s.id === id(10))!, view.kept.find((s) => s.id === id(11))!];
    expect(photo.files).toEqual([
      { id: id(21), name: "IMG_1.jpg", size: "500 bytes", href: `/api/team/files/${id(21)}?case=${CASE}` },
      { id: id(20), name: "IMG_2.jpg", size: "3.0 MB", href: `/api/team/files/${id(20)}?case=${CASE}` },
    ]);
    // A document with no title is known by its first file's name; a title, once given, is what it shows.
    expect(photo).toMatchObject({ kind: "Photo", title: "IMG_1.jpg", savedTitle: "", body: null });
    expect(handbook).toMatchObject({ kind: "Document", title: "Staff handbook", savedTitle: "Staff handbook" });
    expect(handbook.files.map((f) => f.size)).toEqual(["340 KB"]);
    expect(caseFileHref(CASE, id(22))).toBe(handbook.files[0]!.href);
  });

  it("knows a note with no heading by its day, in India, and keeps its words whole", () => {
    const note = sourcesView([source(10, { received_at: "2026-11-11T19:00:00+00:00", body: "Line one.\n\nLine two." })], [], people, CASE).kept[0]!;
    expect(note).toMatchObject({ kind: "Note", title: w.sources.untitledNote("12 Nov 2026"), savedTitle: "", day: "12 Nov 2026", body: "Line one.\n\nLine two.", files: [] });
    expect(note.removedWords).toBeNull();
  });

  it("sets apart what was marked removed, with the day and why when one was given", () => {
    const view = sourcesView(
      [
        source(10),
        source(11, { removed_at: "2026-11-13T04:00:00+00:00", removed_why: "Another school's file." }),
        source(12, { removed_at: "2026-11-13T04:00:00+00:00" }),
      ],
      [],
      people,
      CASE,
    );
    expect(view.kept.map((s) => s.id)).toEqual([id(10)]);
    expect(view.removed.map((s) => [s.id, s.removedWords, s.removedWhy])).toEqual([
      [id(11), w.sources.removedOn("13 Nov 2026"), w.sources.removedWhy("Another school's file.")],
      [id(12), w.sources.removedOn("13 Nov 2026"), null],
    ]);
  });

  it("shows the newest of a long case and says how many there are in all", () => {
    const many = Array.from({ length: 7 }, (_, i) => source(100 + i, { received_at: `2026-11-0${i + 1}T06:30:00+00:00`, title: `Day ${i + 1}` }));
    const view = sourcesView(many, [], people, CASE, 3);
    expect(view.kept.map((s) => s.title)).toEqual(["Day 7", "Day 6", "Day 5"]);
    expect([view.shown, view.all]).toEqual([3, 7]);
    expect(w.sources.cut(view.shown, view.all)).toBe("The newest 3 of 7 are shown.");
    expect(SOURCES_SHOWN).toBe(500);
    expect(sourcesView(many, [], people, CASE)).toMatchObject({ shown: 7, all: 7 });
  });

  it("says a file's size as a person reads it", () => {
    expect([0, 1023, 1024, 340 * 1024, 1024 * 1024, 25 * 1024 * 1024].map(sizeWords)).toEqual(["0 bytes", "1023 bytes", "1 KB", "340 KB", "1.0 MB", "25.0 MB"]);
    expect(sizeWords(Number.NaN)).toBe("");
    expect(sizeWords(-1)).toBe("");
  });
});

describe("app/team/[school]: the case page is the team's alone", () => {
  it("shows nothing of the case, its feedback, its plan or what Rahat read until the authenticator app's code was typed after the password (#1003)", () => {
    for (const file of ["page.tsx", "feedback/page.tsx", "plan/page.tsx", "sources/[source]/page.tsx"]) {
      const src = read(file);
      expect(src, file).toMatch(/if \(!\(await hasTypedTeamCode\(\)\)\) return null;/);
      expect(src.indexOf("hasTypedTeamCode()"), file).toBeLessThan(src.indexOf("supabase.rpc("));
    }
  });

  it("asks the database who is on the team before it reads anything, and shows anyone else nothing", () => {
    expect(page).toMatch(/if \(!\(await isRahatTeam\(\)\)\) return null;/);
    expect(page.indexOf("isRahatTeam()")).toBeLessThan(page.indexOf('rpc("team_schools")'));
    expect(page.indexOf("isRahatTeam()")).toBeLessThan(page.indexOf("caseRows("));
  });

  it("reads the case through the team's functions, never a table, and a failed read is never an empty list", () => {
    for (const table of ["case_people", "case_sources", "case_files"]) expect(page).toContain(`caseRows(supabase, "${table}", school.caseId)`);
    expect(page).not.toMatch(/\.from\(/);
    expect(page).toMatch(/readData\(await supabase\.rpc\("team_schools"\)\)/);
    for (const read of ["peopleRead", "sourcesRead", "filesRead"]) expect(page).toContain(`readData(${read})`);
    expect(page).not.toMatch(/\.data \?\?/);
  });

  it("reads nothing of a case until one is open, and offers to open it", () => {
    expect(page.indexOf("if (!school.caseId)")).toBeLessThan(page.indexOf("caseRows("));
    expect(page).toMatch(/<OpenCaseButton slug=\{school\.slug\} \/>/);
  });

  it("its parts change the case only through the server's actions, and send a file only to the place the server named", () => {
    expect(parts.sort()).toEqual(["AddNote.tsx", "LastNight.tsx", "MorningQuestions.tsx", "OpenCaseButton.tsx", "PeopleChosen.tsx", "SourceList.tsx", "UploadFiles.tsx"]);
    for (const part of parts) {
      const src = read(part);
      // Last night's reading only shows what the page read, and hands this
      // morning's questions to their own part: it reaches no action and no
      // client at all.
      if (part === "LastNight.tsx") {
        expect(src).not.toMatch(/@\/app\/actions|supabase|\.rpc\(|\.from\(/);
        continue;
      }
      // This morning's questions are approved and sent through their own actions (A9).
      expect(src, part).toMatch(part === "MorningQuestions.tsx" ? /from "@\/app\/actions\/case-emails"/ : /from "@\/app\/actions\/case-file"/);
      expect(src, part).not.toMatch(/\.rpc\(|supabase\/server|supabase\/admin/);
      // The browser's own client appears once, for storage alone: never a table.
      if (part === "UploadFiles.tsx") {
        expect(src).toMatch(/createClient\(\)\.storage\.from\(WORKSPACE_BUCKET\)/);
        expect(src).toMatch(/uploadToSignedUrl\(link\.path, link\.token, file, \{ contentType: type \}\)/);
        expect(src.match(/createClient\(\)/g)).toHaveLength(1);
      } else {
        expect(src, part).not.toMatch(/supabase\/client|\.from\(/);
      }
    }
  });
});
