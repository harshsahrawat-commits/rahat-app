import { describe, expect, it, vi } from "vitest";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import {
  addClassChange,
  addSectionChange,
  addSessionChange,
  ClassMove,
  currentSessionChange,
  editClassChange,
  editSectionChange,
  REMOVAL_LINE,
  removeSessionChange,
  SectionAdd,
  SessionEdit,
  SETUP_CHANGES,
  SETUP_SUMMARIES,
  TermAdd,
} from "./setup";
import { setupRuntimes, SETUP_WORDS, type SetupActions, type SetupNow } from "./setup-run";
import { CALENDAR_STARTS_LINE, TELL_LINE } from "./setup-calendar";
import { ABILITY_ENDED_LINE, ABILITY_STAYS_LINE } from "./setup-kinds";
import { ENDS_TEACHING_LINE } from "./setup-lists";
import { ENDED_STAYS_LINE, HELD_STAYS_LINE } from "./setup-responsibilities";
import { WELCOME_LINE } from "./setup-staff";
import { ASSIGN_STAYS_LINE, CLOSE_LINE, END_STAYS_LINE, SECTION_STAYS_LINE } from "./setup-teaching";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: { from: () => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: { school_id: uid(1) }, error: null }) }) }) }) } as never, cardId: uid(900) };

const SESSION = { name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-31" };
const EDIT = { sessionId: uid(27), before: SESSION, ...SESSION, endsOn: "2028-03-15" };
const CURRENT = { sessionId: uid(27), name: "2027-28", fromId: uid(26), fromName: "2026-27" };
const CLASS = { name: "Class XIII", shortName: "13", level: null, after: "end" as const, afterName: null };
const CLASS_EDIT = { classId: uid(8), before: { name: "Class VIII", shortName: "8", level: 8 }, name: "Class VIII", shortName: "VIII", level: 8 };
const SECTION = { sessionId: uid(26), session: "2026-27", classId: uid(4), className: "Class IV", shortName: "4", name: "B", capacity: 35, unnamed: { id: uid(41), capacity: 30 }, nameForUnnamed: "A" };
const SECTION_EDIT = { sectionId: uid(81), session: "2026-27", className: "Class VIII", shortName: "8", before: { name: "A", capacity: 35 }, name: "A", capacity: 40 };

function actions(over: Partial<SetupActions> = {}): SetupActions {
  const ok = vi.fn(async () => ({ ok: true as const, id: uid(500) }));
  return {
    addSession: ok,
    updateSession: vi.fn(async () => ({ ok: true as const })),
    makeSessionCurrent: vi.fn(async () => ({ ok: true as const })),
    removeSession: vi.fn(async () => ({ ok: true as const })),
    addTerm: ok,
    updateTerm: vi.fn(async () => ({ ok: true as const })),
    removeTerm: vi.fn(async () => ({ ok: true as const })),
    addClass: ok,
    updateClass: vi.fn(async () => ({ ok: true as const })),
    saveClassOrder: vi.fn(async () => ({ ok: true as const })),
    removeClass: vi.fn(async () => ({ ok: true as const })),
    addSection: ok,
    updateSection: vi.fn(async () => ({ ok: true as const })),
    removeSection: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}

function now(over: Partial<SetupNow> = {}): SetupNow {
  return {
    session: vi.fn(async () => ({ name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-15" })),
    sessionHasTerm: vi.fn(async () => false),
    currentSession: vi.fn(async () => uid(27)),
    term: vi.fn(async () => null),
    klass: vi.fn(async () => ({ name: "Class VIII", shortName: "VIII", level: 8 })),
    classOrder: vi.fn(async () => [uid(8), uid(4)]),
    section: vi.fn(async () => ({ name: "A", capacity: 30 })),
    moveWaiting: vi.fn(async () => false),
    ...over,
  };
}

describe("School set-up's cards, part 1", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_CHANGES).toHaveLength(14);
  });

  it("read what each one does", () => {
    expect(addSessionChange.lines(SESSION)[0]).toBe("2027-28: 1 Apr 2027 to 31 Mar 2028");
    expect(currentSessionChange.lines(CURRENT)[0]).toBe("2027-28 becomes the current session, in place of 2026-27");
    expect(removeSessionChange.lines({ sessionId: uid(27), ...SESSION, terms: ["Term I", "Term II"], hasSubjects: true })).toEqual([
      "2027-28: 1 Apr 2027 to 31 Mar 2028",
      "Its terms go with it: Term I, Term II.",
      "The subjects set for its Classes go with it.",
      "If it was a mistake, add it again in School set-up.",
    ]);
    expect(addClassChange.lines(CLASS)).toContain("Year of school: None of these");
    expect(editClassChange.lines(CLASS_EDIT)).toContain("Its Sections' labels change with the short name, such as VIII-A.");
    expect(addSectionChange.lines(SECTION)).toEqual(["4-B in 2026-27, for 35 children", "Class IV's one Section is named 4-A first, so the two can be told apart."]);
    expect(editSectionChange.lines(SECTION_EDIT)).toEqual(["8-A in 2026-27, for 40 children", "It was 8-A, for 35 children"]);
  });

  it("leave saying it can't be undone to the card's own last words, so no card says it twice (#602)", () => {
    const lines = [
      REMOVAL_LINE,
      CALENDAR_STARTS_LINE,
      TELL_LINE,
      ABILITY_STAYS_LINE,
      ABILITY_ENDED_LINE,
      ENDS_TEACHING_LINE,
      HELD_STAYS_LINE,
      ENDED_STAYS_LINE,
      WELCOME_LINE,
      SECTION_STAYS_LINE,
      CLOSE_LINE,
      ASSIGN_STAYS_LINE,
      END_STAYS_LINE,
    ];
    for (const line of lines) expect(line, line).not.toMatch(/undone|undo/i);
    expect(SETUP_WORDS.noRemovalUndo).toContain("can't be undone");
  });

  it("keep each change to what the page's action takes", () => {
    expect(SessionEdit.safeParse(EDIT).success).toBe(true);
    expect(SessionEdit.safeParse({ ...EDIT, endsOn: SESSION.endsOn }).success).toBe(false);
    expect(SessionEdit.safeParse({ ...EDIT, endsOn: "2027-03-01" }).success).toBe(false);
    expect(TermAdd.safeParse({ sessionId: uid(26), session: "2026-27", name: "Term III", startsOn: "2027-01-01", endsOn: "2027-01-01" }).success).toBe(true);
    expect(ClassMove.safeParse({ classId: uid(4), name: "Class IV", before: [uid(4), uid(8)], order: [uid(4), uid(8)], afterName: null }).success).toBe(false);
    expect(ClassMove.safeParse({ classId: uid(4), name: "Class IV", before: [uid(4), uid(8)], order: [uid(8), uid(9)], afterName: null }).success).toBe(false);
    // A named Section never stands beside an unnamed one, and the two names differ.
    expect(SectionAdd.safeParse(SECTION).success).toBe(true);
    expect(SectionAdd.safeParse({ ...SECTION, nameForUnnamed: null }).success).toBe(false);
    expect(SectionAdd.safeParse({ ...SECTION, nameForUnnamed: "b" }).success).toBe(false);
    expect(SectionAdd.safeParse({ ...SECTION, name: null }).success).toBe(false);
  });

  it("let the admin edit names, dates, years of school and seats", () => {
    expect(fieldsOf(addSessionChange, SESSION).map((f) => f.key)).toEqual(["name", "startsOn", "endsOn"]);
    expect(editedVersion(addSessionChange, SESSION, { name: "2027-28", startsOn: "2027-04-01", endsOn: "2028-03-30" })).toEqual({ ...SESSION, endsOn: "2028-03-30" });
    expect(draftFrom(editClassChange, CLASS_EDIT)).toEqual({ name: "Class VIII", shortName: "VIII", level: "8" });
    expect(editedVersion(editClassChange, CLASS_EDIT, { name: "Class VIII", shortName: "VIII", level: "" })).toEqual({ ...CLASS_EDIT, level: null });
    expect(editedVersion(editClassChange, CLASS_EDIT, { name: "Class VIII", shortName: "VIII", level: "7" })).toEqual({ ...CLASS_EDIT, level: 7 });
    expect(editedVersion(editSectionChange, SECTION_EDIT, { name: "A", capacity: "" })).toEqual({ ...SECTION_EDIT, capacity: null });
    expect(editedVersion(editSectionChange, SECTION_EDIT, { name: "A", capacity: "35" })).toBeNull();
  });
});

describe("carrying out School set-up's cards", () => {
  it("adds through the page's action, and Undo removes it again", async () => {
    const a = actions();
    const run = setupRuntimes(a, now()).add_session!;
    const done = await run.carryOut(SESSION, CTX);
    expect(a.addSession).toHaveBeenCalledWith("dev-school", SESSION);
    expect(done).toMatchObject({ ok: true, summary: SETUP_SUMMARIES.addSession(SESSION), after: { sessionId: uid(500) } });
    if (!done.ok) throw new Error("not carried out");
    expect(await run.undo(done, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeSession).toHaveBeenCalledWith("dev-school", uid(500));
  });

  it("leaves something added as it is when something was put on it since, and says so when the sign-in has ended", async () => {
    const held = setupRuntimes(actions({ removeClass: vi.fn(async () => ({ ok: false as const, error: "Class XIII has Sections." })) }), now()).add_class!;
    expect(await held.undo({ after: {}, undoWith: { classId: uid(500) } }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    const signedOut = setupRuntimes(actions({ removeClass: vi.fn(async () => ({ ok: false as const, error: ADMIN_COPY.refusals.signIn })) }), now()).add_class!;
    expect(await signedOut.undo({ after: {}, undoWith: { classId: uid(500) } }, CTX)).toEqual({ ok: false, words: ADMIN_COPY.refusals.signIn });
  });

  it("leaves something added as it is when someone changed it since, so Undo never takes their change with it (#640)", async () => {
    const TERM = { sessionId: uid(27), session: "2027-28", name: "Term II", startsOn: "2027-10-01", endsOn: "2028-03-31" };
    const NEW_SECTION = { ...SECTION, unnamed: null, nameForUnnamed: null };
    const cases = [
      { kind: "add_session", proposal: SESSION, reader: "session", made: SESSION, since: { ...SESSION, name: "Session 2027-28" }, remove: "removeSession" },
      { kind: "add_term", proposal: TERM, reader: "term", made: { name: "Term II", startsOn: "2027-10-01", endsOn: "2028-03-31" }, since: { name: "Second term", startsOn: "2027-10-01", endsOn: "2028-03-31" }, remove: "removeTerm" },
      { kind: "add_class", proposal: CLASS, reader: "klass", made: { name: "Class XIII", shortName: "13", level: null }, since: { name: "Bridge Year", shortName: "BY", level: null }, remove: "removeClass" },
      { kind: "add_section", proposal: NEW_SECTION, reader: "section", made: { name: "B", capacity: 35 }, since: { name: "B", capacity: 30 }, remove: "removeSection" },
    ] as const;
    for (const c of cases) {
      const a = actions();
      // Read back as the card made it once added, and as the colleague left it at Undo.
      const n = now({ [c.reader]: vi.fn().mockResolvedValueOnce(c.made).mockResolvedValue(c.since) });
      const run = setupRuntimes(a, n)[c.kind]!;
      const done = await run.carryOut(c.proposal, CTX);
      if (!done.ok) throw new Error(`${c.kind} not carried out`);
      expect(done.undoWith, c.kind).toMatchObject({ made: c.made });
      expect(await run.undo(done, CTX), c.kind).toEqual({ ok: true, outcome: "changed_since" });
      expect(a[c.remove], c.kind).not.toHaveBeenCalled();
      // Unchanged since: removed.
      const same = setupRuntimes(a, now({ [c.reader]: vi.fn(async () => c.made) }))[c.kind]!;
      expect(await same.undo(done, CTX), c.kind).toEqual({ ok: true, outcome: "undone" });
      expect(a[c.remove], c.kind).toHaveBeenCalledWith("dev-school", uid(500));
    }

    // A term put on the new session since would go with it: left as it is.
    const a = actions();
    const n = now({ session: vi.fn(async () => SESSION) });
    const done = await setupRuntimes(a, n).add_session!.carryOut(SESSION, CTX);
    if (!done.ok) throw new Error("not carried out");
    vi.mocked(n.sessionHasTerm).mockResolvedValue(true);
    expect(await setupRuntimes(a, n).add_session!.undo(done, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(a.removeSession).not.toHaveBeenCalled();
  });

  it("keeps the card's own values when what it added can't be read back, and a card kept before that goes straight to the remove", async () => {
    const a = actions();
    const run = setupRuntimes(a, now({ klass: vi.fn(async () => Promise.reject(new Error("out of reach"))) })).add_class!;
    const done = await run.carryOut(CLASS, CTX);
    expect(done).toMatchObject({ ok: true, undoWith: { classId: uid(500), made: { name: "Class XIII", shortName: "13", level: null } } });
    const older = setupRuntimes(a, now({ klass: vi.fn(async () => ({ name: "Bridge Year", shortName: "BY", level: null })) })).add_class!;
    expect(await older.undo({ after: {}, undoWith: { classId: uid(500) } }, CTX)).toEqual({ ok: true, outcome: "undone" });
  });

  it("changes back what it changed, unless it was changed again since", async () => {
    const a = actions();
    // Before Approve the session is as the card showed it; after, as Rahat left it.
    const n = now();
    vi.mocked(n.session).mockResolvedValueOnce(SESSION);
    const run = setupRuntimes(a, n).edit_session!;
    const done = await run.carryOut(EDIT, CTX);
    if (!done.ok) throw new Error("not carried out");
    expect(await run.undo(done, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.updateSession).toHaveBeenLastCalledWith("dev-school", uid(27), SESSION);
    const moved = setupRuntimes(a, now({ session: vi.fn(async () => ({ ...SESSION, name: "2027-2028" })) })).edit_session!;
    expect(await moved.undo(done, CTX)).toEqual({ ok: true, outcome: "changed_since" });

    const k = now();
    vi.mocked(k.klass).mockResolvedValueOnce(CLASS_EDIT.before);
    const cls = setupRuntimes(a, k).edit_class!;
    const changed = await cls.carryOut(CLASS_EDIT, CTX);
    if (!changed.ok) throw new Error("not carried out");
    expect(await cls.undo(changed, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.updateClass).toHaveBeenLastCalledWith("dev-school", uid(8), CLASS_EDIT.before);
  });

  it("makes the session before current again, and puts a Class's order back", async () => {
    const a = actions();
    const n = now();
    vi.mocked(n.currentSession).mockResolvedValueOnce(uid(26));
    vi.mocked(n.classOrder).mockResolvedValueOnce([uid(4), uid(8)]);
    const current = setupRuntimes(a, n).make_session_current!;
    const done = await current.carryOut(CURRENT, CTX);
    if (!done.ok) throw new Error("not carried out");
    expect(await current.undo(done, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.makeSessionCurrent).toHaveBeenLastCalledWith("dev-school", uid(26));
    expect(await setupRuntimes(a, now({ currentSession: vi.fn(async () => uid(28)) })).make_session_current!.undo(done, CTX)).toEqual({ ok: true, outcome: "changed_since" });

    const move = setupRuntimes(a, n).move_class!;
    const moved = await move.carryOut({ classId: uid(8), name: "Class VIII", before: [uid(4), uid(8)], order: [uid(8), uid(4)], afterName: null }, CTX);
    if (!moved.ok) throw new Error("not carried out");
    expect(await move.undo(moved, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.saveClassOrder).toHaveBeenLastCalledWith("dev-school", [uid(4), uid(8)]);
  });

  it("adds a Section beside an unnamed one, and Undo takes the first one's name away again", async () => {
    const a = actions();
    const n = now({ section: vi.fn(async () => ({ name: "A", capacity: 30 })) });
    vi.mocked(n.section).mockResolvedValueOnce({ name: null, capacity: 30 });
    const run = setupRuntimes(a, n).add_section!;
    const done = await run.carryOut(SECTION, CTX);
    expect(a.addSection).toHaveBeenCalledWith("dev-school", uid(26), uid(4), { name: "B", capacity: 35, nameForUnnamed: "A" });
    if (!done.ok) throw new Error("not carried out");
    expect(await run.undo(done, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeSection).toHaveBeenCalledWith("dev-school", uid(500));
    expect(a.updateSection).toHaveBeenLastCalledWith("dev-school", uid(41), { name: null, capacity: 30 });
  });

  it("leaves an added Section on Undo when a child is planned to move there (#1644)", async () => {
    const a = actions();
    const n = now({ section: vi.fn(async () => ({ name: "B", capacity: 35 })), moveWaiting: vi.fn(async () => true) });
    vi.mocked(n.section).mockResolvedValueOnce({ name: null, capacity: 30 });
    const run = setupRuntimes(a, n).add_section!;
    const done = await run.carryOut(SECTION, CTX);
    if (!done.ok) throw new Error("not carried out");
    expect(await run.undo(done, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(n.moveWaiting).toHaveBeenCalledWith(CTX.db, uid(500));
    expect(a.removeSection).not.toHaveBeenCalled();
  });

  it("refuses a card whose change, current session, order or unnamed Section was changed since, changing nothing", async () => {
    const a = actions();
    const stale = (over: Partial<SetupNow>) => setupRuntimes(a, now(over));
    const refused = { ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince };
    // Someone renamed the session, made another current, moved a Class, named the unnamed Section or changed the seats.
    expect(await stale({ session: vi.fn(async () => ({ ...SESSION, name: "2027-2028" })) }).edit_session!.carryOut(EDIT, CTX)).toEqual(refused);
    expect(await stale({ currentSession: vi.fn(async () => uid(28)) }).make_session_current!.carryOut(CURRENT, CTX)).toEqual(refused);
    expect(await stale({ classOrder: vi.fn(async () => [uid(8), uid(4)]) }).move_class!.carryOut({ classId: uid(8), name: "Class VIII", before: [uid(4), uid(8)], order: [uid(8), uid(4)], afterName: null }, CTX)).toEqual(refused);
    expect(await stale({ section: vi.fn(async () => ({ name: "C", capacity: 30 })) }).add_section!.carryOut(SECTION, CTX)).toEqual(refused);
    expect(await stale({ section: vi.fn(async () => ({ name: "A", capacity: 38 })) }).edit_section!.carryOut(SECTION_EDIT, CTX)).toEqual(refused);
    for (const action of [a.updateSession, a.makeSessionCurrent, a.saveClassOrder, a.addSection, a.updateSection]) expect(action).not.toHaveBeenCalled();
    // The order of an object's keys does not count as a change.
    const n = now({ klass: vi.fn(async () => ({ level: 8, shortName: "8", name: "Class VIII" })) });
    expect(await setupRuntimes(a, n).edit_class!.carryOut(CLASS_EDIT, CTX)).toMatchObject({ ok: true });
  });

  it("removes through the page's action, which cannot be undone from the card", async () => {
    const a = actions();
    const run = setupRuntimes(a, now()).remove_section!;
    expect(await run.carryOut({ sectionId: uid(81), label: "8-A", session: "2026-27" }, CTX)).toMatchObject({ ok: true, summary: "Removed 8-A from 2026-27" });
    expect(await run.undo({ after: {}, undoWith: {} }, CTX)).toEqual({ ok: false, words: SETUP_WORDS.noRemovalUndo });
    const refused = setupRuntimes(actions({ removeSection: vi.fn(async () => ({ ok: false as const, error: "8-A has children." })) }), now()).remove_section!;
    expect(await refused.carryOut({ sectionId: uid(81), label: "8-A", session: "2026-27" }, CTX)).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't do it: 8-A has children." });
  });
});
