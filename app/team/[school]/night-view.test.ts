import { describe, expect, it } from "vitest";
import { NIGHT_COPY, nightView, type NightStatus } from "./night-view";

const SHARMA = { id: "p-sharma", full_name: "Mrs Sharma", role: "Class teacher", stopped_at: null };
const RAO = { id: "p-rao", full_name: "Ms Rao", role: "Office", stopped_at: null };
const SOURCES = [
  { id: "s-hand", person_id: null, removed_at: null },
  { id: "s-reply", person_id: SHARMA.id, removed_at: null },
];
const NIGHT = {
  id: "n-25",
  night_on: "2026-11-25",
  brief: {
    learned: ["Lunch duty goes in turns."],
    contradicted: ["Whether the rota is followed."],
    stillOpen: [],
    cannotDo: ["A paper register."],
    toLookAt: [{ findingId: "f-1", unsure: "The page is hard to read." }, { findingId: "f-struck", unsure: "Gone." }],
    dropped: { newFindings: 0 },
  },
};
const question = (over: Record<string, unknown> = {}) => ({
  id: "q-1", person_id: SHARMA.id, body: "Who takes lunch duty on Saturdays?", why: "Turns may skip Saturdays.", unsure: "Check the handbook first.",
  via: "email", night_id: NIGHT.id, approved_at: null, sent_at: null, withdrawn_at: null, answered_by_source_id: null, ...over,
});
const FINDINGS = [
  { id: "f-1", source_id: "s-hand", sentence: "A lunch-duty rota is followed.", outcome: "written_down", struck_at: null },
  { id: "f-2", source_id: "s-reply", sentence: "Nobody follows the rota.", outcome: "gap", struck_at: null },
  { id: "f-3", source_id: "s-reply", sentence: "Lunch duty goes in turns.", outcome: "fits", struck_at: null },
  { id: "f-4", source_id: "s-hand", sentence: "Assembly is at 8.", outcome: null, struck_at: null },
  { id: "f-struck", source_id: "s-hand", sentence: "Struck out.", outcome: "fits", struck_at: "2026-11-25T10:00:00Z" },
];
const saved = (night_on = "2026-11-25"): NightStatus => ({ id: "r", night_on, state: "saved", reason: null, night_id: NIGHT.id });

const view = (over: Partial<Parameters<typeof nightView>[0]> = {}) =>
  nightView({
    status: [saved()],
    nights: [NIGHT],
    people: [SHARMA, RAO],
    sources: SOURCES,
    questions: [question()],
    findings: FINDINGS,
    contradictions: [{ id: "c-1", what: "Whether the rota is followed.", night_id: NIGHT.id, chosen_at: null }],
    links: [{ contradiction_id: "c-1", finding_id: "f-1" }, { contradiction_id: "c-1", finding_id: "f-2" }],
    ...over,
  });

describe("nightView", () => {
  it("shows the latest night saved: the brief, what to look at, this morning's questions and the contradictions", () => {
    const v = view();
    expect(v.status).toBeNull();
    expect(v.saved).toEqual({
      heading: "What Rahat learned on the night of 25 Nov 2026",
      brief: [
        { title: "What Rahat learned", lines: ["Lunch duty goes in turns."] },
        { title: "Where the school says two things", lines: ["Whether the rota is followed."] },
        { title: "Still open", lines: [] },
        { title: "What Rahat cannot do yet", lines: ["A paper register."] },
      ],
      // A struck finding is not looked at again.
      toLookAt: ["A lunch-duty rota is followed. The page is hard to read."],
      questions: [
        { id: "q-1", personId: SHARMA.id, to: "To Mrs Sharma, Class teacher, by email", text: "Who takes lunch duty on Saturdays?", why: "Turns may skip Saturdays.", unsure: "Check the handbook first.", byEmail: true, approved: false },
      ],
      contradictions: [{ about: "Whether the rota is followed.", findings: ["A lunch-duty rota is followed.", "Nobody follows the rota."] }],
    });
    expect(v.sorted).toBe("Of the case's 4 findings: 1 fits Rahat, 1 is written down, 1 is a gap, and 1 not sorted yet.");
  });

  it("asks this morning only what is still to ask, whichever night wrote it, in person where the case has no address, and only of people still chosen", () => {
    const v = view({
      questions: [
        question({ id: "q-sent", sent_at: "2026-11-26T04:00:00Z" }),
        question({ id: "q-gone", withdrawn_at: "2026-11-26T03:00:00Z" }),
        question({ id: "q-done", answered_by_source_id: "s-1" }),
        question({ id: "q-old", night_id: "n-24" }),
        question({ id: "q-removed", person_id: "p-removed" }),
        question({ id: "q-rao", person_id: RAO.id, via: "in_person", why: null, unsure: null }),
        question({ id: "q-stopped", person_id: "p-verma" }),
      ],
      people: [SHARMA, RAO, { id: "p-verma", full_name: "Mr Verma", role: "Vice principal", stopped_at: "2026-11-26T02:00:00Z" }],
    });
    // q-old was written by an earlier night and is still waiting: no later night writes it again.
    expect(v.saved!.questions).toEqual([
      { id: "q-old", personId: SHARMA.id, to: "To Mrs Sharma, Class teacher, by email", text: "Who takes lunch duty on Saturdays?", why: "Turns may skip Saturdays.", unsure: "Check the handbook first.", byEmail: true, approved: false },
      { id: "q-rao", personId: RAO.id, to: "To Ms Rao, Office, in person", text: "Who takes lunch duty on Saturdays?", why: null, unsure: null, byEmail: false, approved: false },
    ]);
  });

  it("lists every contradiction nobody has chosen between yet, whichever night listed it", () => {
    const v = view({
      contradictions: [
        { id: "c-old", what: "Who keeps the rota.", night_id: "n-24", chosen_at: null },
        { id: "c-chosen", what: "Already settled.", night_id: NIGHT.id, chosen_at: "2026-11-26T05:00:00Z" },
      ],
      links: [
        { contradiction_id: "c-old", finding_id: "f-1" }, { contradiction_id: "c-old", finding_id: "f-2" },
        { contradiction_id: "c-chosen", finding_id: "f-1" }, { contradiction_id: "c-chosen", finding_id: "f-3" },
      ],
    });
    expect(v.saved!.contradictions).toEqual([{ about: "Who keeps the rota.", findings: ["A lunch-duty rota is followed.", "Nobody follows the rota."] }]);
  });

  it("counts, looks at and sets against each other only the findings the night reads, and drops a contradiction left with one", () => {
    // The handbook was removed as the wrong file: its findings are read by no night.
    const v = view({ sources: [{ ...SOURCES[0]!, removed_at: "2026-11-25T11:00:00Z" }, SOURCES[1]!] });
    expect(v.sorted).toBe("Of the case's 2 findings: 1 fits Rahat, 0 are written down, 1 is a gap, and 0 not sorted yet.");
    expect(v.saved!.toLookAt).toEqual([]);
    expect(v.saved!.contradictions).toEqual([]);
    // What a person since removed said is left out the same way.
    expect(view({ people: [RAO] }).sorted).toBe("Of the case's 2 findings: 0 fit Rahat, 1 is written down, 0 are gaps, and 1 not sorted yet.");
  });

  it("says where a later night stands above the last one saved", () => {
    expect(view({ status: [saved("2026-11-25"), { id: "r2", night_on: "2026-11-26", state: "sent", reason: null, night_id: null }] }).status).toBe(
      "Rahat is reading what came in for the night of 26 Nov 2026.",
    );
    expect(view({ status: [{ id: "r2", night_on: "2026-11-26", state: "to_ask", reason: "errored", night_id: null }, saved()] }).status).toBe(
      "Rahat is reading what came in for the night of 26 Nov 2026.",
    );
    expect(view({ status: [{ id: "r2", night_on: "2026-11-26", state: "failed", reason: "no_key", night_id: null }, saved()] }).status).toBe(
      "The reading for the night of 26 Nov 2026 did not finish: Rahat's reader is not switched on here.",
    );
    expect(view({ status: [{ id: "r2", night_on: "2026-11-26", state: "failed", reason: "something_new", night_id: null }] }).status).toBe(
      "The reading for the night of 26 Nov 2026 did not finish: something went wrong.",
    );
  });

  it("before the first night, says when Rahat will read the case", () => {
    const v = view({ status: [], nights: [], questions: [], contradictions: [], links: [], findings: [] });
    expect(v).toEqual({ status: NIGHT_COPY.none, saved: null, sorted: "The case holds no findings yet." });
  });

  it("reads a brief that holds less than it should without failing", () => {
    const v = view({ nights: [{ ...NIGHT, brief: { learned: "not a list", toLookAt: [{ findingId: 3 }] } }] });
    expect(v.saved!.brief.every((b) => b.lines.length === 0)).toBe(true);
    expect(v.saved!.toLookAt).toEqual([]);
  });
});
