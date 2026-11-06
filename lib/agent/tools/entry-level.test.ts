import { describe, expect, it, vi } from "vitest";
import { CARD_WAITING } from "../cards";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import { bandNamed, claimedWords, claimsNamed, entryLevelTools, type ClassLists, type EntryApplication, type EntryClaim, type EntryReads, type EntryScheme } from "./entry-level";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const OFFICE: StaffWho = { admin: false, codes: ["pupils.admit"] };
const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const TEACHER: StaffWho = { admin: false, codes: ["attendance.take"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: "school-dev", slug: "dev-school", today: "2027-02-10", sections: async () => [], who });

const SCHEME: EntryScheme = {
  id: uid(30),
  status: "published",
  steps: [
    { step: "forms_open", startsOn: "2026-12-04", endsOn: null },
    { step: "first_list", startsOn: "2027-01-23", endsOn: null },
    { step: "second_list", startsOn: "2027-02-09", endsOn: null },
    { step: "closing", startsOn: "2027-03-19", endsOn: null },
  ],
  classes: [
    { id: uid(1), name: "Nursery", shortName: "N", standardLevel: -1, seats: 60 },
    { id: uid(2), name: "KG", shortName: "KG", standardLevel: 0, seats: 40 },
  ],
};

const LISTS: ClassLists = {
  rounds: [
    { round: "first", on: "2027-01-23", status: "published" },
    { round: "second", on: "2027-02-09", status: "draft" },
  ],
  next: "second",
  openOffers: [{ applicationId: uid(111), childName: "Aarav Sharma", reference: "ADM-5EED-0011", round: "first", deadline: "2027-02-08", lapsable: true }],
  applications: 84,
  unchecked: 0,
};

const app = (n: number, over: Partial<EntryApplication>): EntryApplication => ({
  id: uid(110 + n),
  reference: `ADM-5EED-001${n}`,
  child: "Aarav Sharma",
  status: "submitted",
  classId: uid(1),
  className: "Nursery",
  schemeId: uid(30),
  ...over,
});
const AARAV = app(1, {});
const MIRA = app(2, { child: "Mira Iyer", classId: uid(2), className: "KG" });

const claim = (n: number, over: Partial<EntryClaim>): EntryClaim => ({
  id: uid(60 + n),
  kind: "sibling",
  label: "A brother or sister studies here",
  status: "unchecked",
  reason: null,
  note: null,
  option: "Yes",
  points: 20,
  locality: null,
  typed: null,
  placedOptionId: null,
  placed: null,
  placedPoints: null,
  details: { name: "Diya Sharma", section: "3-B" },
  finding: "sibling_not_found",
  found: null,
  byRahat: false,
  applicationId: AARAV.id,
  reference: AARAV.reference,
  child: AARAV.child,
  ...over,
});
const SIBLING = claim(0, {});
const TYPED = claim(1, { kind: "distance", label: "Distance from home", option: null, points: null, typed: "Rohini Sector 99", details: {}, finding: null });
const SINGLE = claim(2, { kind: "single_parent", label: "A single parent", status: "accepted", points: 10, details: {}, finding: null });
const BANDS = [
  { id: uid(41), label: "Up to 1 km", points: 40 },
  { id: uid(42), label: "1 to 3 km", points: 30 },
];

function reads(over: Partial<EntryReads> = {}): EntryReads {
  return {
    sessions: vi.fn(async () => ({
      offered: [
        { id: uid(26), name: "2026-27" },
        { id: uid(27), name: "2027-28" },
      ],
      opensOn: { id: uid(27), name: "2027-28" },
    })),
    scheme: vi.fn(async () => SCHEME),
    lists: vi.fn(async () => LISTS),
    unchecked: vi.fn(async () => 14),
    applications: vi.fn(async () => [AARAV, MIRA]),
    claims: vi.fn(async () => ({ claims: [SIBLING, TYPED, SINGLE], total: 3 })),
    bands: vi.fn(async () => BANDS),
    questions: vi.fn(async () => [
      { id: uid(70), applicationId: AARAV.id, reference: AARAV.reference, child: AARAV.child, className: "Nursery", round: "first", question: "Why no points for distance?", askedAt: "2027-01-25T05:00:00Z" },
    ]),
    offer: vi.fn(async () => ({ round: "first" as const, open: true, deadline: "2027-02-08", ended: false })),
    twins: vi.fn(async () => []),
    ...over,
  };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);

describe("finding what the person named", () => {
  it("finds a claim by the words of its label or its kind", () => {
    expect(claimsNamed([SIBLING, TYPED, SINGLE], "sibling")).toEqual([SIBLING]);
    expect(claimsNamed([SIBLING, TYPED, SINGLE], "brother")).toEqual([SIBLING]);
    expect(claimsNamed([SIBLING, TYPED, SINGLE], "distance")).toEqual([TYPED]);
    expect(claimsNamed([SIBLING, TYPED, SINGLE], "a")).toHaveLength(2);
    expect(claimsNamed([SIBLING], "  ")).toEqual([]);
  });

  it("finds a band by its label or its first words", () => {
    expect(bandNamed(BANDS, "1 to 3 km")?.id).toBe(uid(42));
    expect(bandNamed(BANDS, "up to")?.id).toBe(uid(41));
    expect(bandNamed(BANDS, "5 km")).toBeNull();
  });

  it("words what the family claimed", () => {
    expect(claimedWords(SIBLING)).toBe("Yes; Name: Diya Sharma, Section: 3-B");
    expect(claimedWords(TYPED)).toBe("Rohini Sector 99");
  });
});

describe("Rahat's entry-level reads", () => {
  it("tell the office where the session's scheme stands, Class by Class", async () => {
    const r = reads();
    const out = await run(entryLevelTools(ctxFor(OFFICE), r), "entry_level", { session: null });
    expect(r.scheme).toHaveBeenCalledWith(expect.anything(), uid(27));
    expect(out.output).toMatchObject({
      session: "2027-28",
      questionsToAnswer: 1,
      classes: [
        {
          class: "Nursery",
          seats: 60,
          claimsToCheck: 0,
          lists: ["first list, 23 Jan 2027: published", "second list, 9 Feb 2027: built as a draft"],
          buildNext: "second list",
          seatsOfferedStillOpen: ["Aarav Sharma (ADM-5EED-0011), first list, last day 8 Feb 2027, passed: it can be marked lapsed"],
        },
        { class: "KG" },
      ],
    });
  });

  it("say when the session named has no scheme, or it is not published", async () => {
    expect((await run(entryLevelTools(ctxFor(OFFICE), reads()), "entry_level", { session: "2030-31" })).output).toMatchObject({ notFound: 'No session called "2030-31".', sessions: ["2026-27", "2027-28"] });
    expect((await run(entryLevelTools(ctxFor(OFFICE), reads({ scheme: vi.fn(async () => null) })), "entry_level", { session: "2026-27" })).line).toBe("No scheme");
    const draft = reads({ scheme: vi.fn(async () => ({ ...SCHEME, status: "draft" as const })) });
    expect((await run(entryLevelTools(ctxFor(OFFICE), draft), "entry_level", { session: null })).line).toBe("Scheme not published");
    expect((await run(entryLevelTools(ctxFor(OFFICE), draft), "entry_claims", { session: null, className: "Nursery", application: null, status: null })).line).toBe("Scheme not published");
  });

  it("list a Class's claims to check, or one child's", async () => {
    const r = reads({ claims: vi.fn(async () => ({ claims: [SIBLING], total: 23 })) });
    const out = await run(entryLevelTools(ctxFor(OFFICE), r), "entry_claims", { session: null, className: "nursery", application: null, status: null });
    expect(r.claims).toHaveBeenCalledWith(expect.anything(), uid(30), { classLevelId: uid(1), status: "unchecked" });
    expect(out.output).toMatchObject({
      class: "Nursery",
      total: 23,
      notListed: 22,
      claims: [
        {
          child: "Aarav Sharma (ADM-5EED-0011)",
          claim: "A brother or sister studies here",
          points: 20,
          status: "to check",
          rahatsRecords: "Rahat's records: no child of that name at the school with a parent's mobile or email from this form.",
        },
      ],
    });
    const one = await run(entryLevelTools(ctxFor(OFFICE), r), "entry_claims", { session: null, className: null, application: "ADM-5EED-0011", status: null });
    expect(r.claims).toHaveBeenLastCalledWith(expect.anything(), uid(30), { applicationId: AARAV.id });
    expect(one.line).toBe("1 claim for ADM-5EED-0011");
    // With two entry Classes and none named, Rahat asks which.
    expect((await run(entryLevelTools(ctxFor(OFFICE), r), "entry_claims", { session: null, className: null, application: null, status: "refused" })).line).toBe("Which Class?");
  });

  it("list the families' questions waiting for an answer", async () => {
    const out = await run(entryLevelTools(ctxFor(ADMIN), reads()), "admission_questions", {});
    expect(out.output).toMatchObject({ toAnswer: [{ child: "Aarav Sharma, Nursery (ADM-5EED-0011)", about: "the first list", question: "Why no points for distance?" }] });
  });

  it("are for the admin and the office only", async () => {
    for (const name of ["entry_level", "entry_claims", "admission_questions"]) {
      const tool = named(entryLevelTools(ctxFor(TEACHER), reads()), name);
      const out = await tool.run(tool.input.parse(name === "admission_questions" ? {} : name === "entry_level" ? { session: null } : { session: null, className: null, application: null, status: null }), undefined);
      expect(out.line, name).toBe("Not this person's work");
    }
  });
});

describe("Rahat's entry-level cards", () => {
  it("propose running Rahat's checks, which cannot be undone from the card", async () => {
    const out = await run(entryLevelTools(ctxFor(OFFICE), reads()), "check_entry_claims", { session: null });
    expect(out.output).toEqual({ waiting: CARD_WAITING, session: "2027-28", toCheck: 14 });
    expect(out.card).toMatchObject({ tool: "check_entry_claims", title: "Run Rahat's checks on 2027-28's claims", proposal: { schemeId: uid(30), unchecked: 14 }, cannotUndo: true });
    expect((await run(entryLevelTools(ctxFor(OFFICE), reads({ unchecked: vi.fn(async () => 0) })), "check_entry_claims", { session: null })).line).toBe("Nothing to check");
  });

  it("propose refusing a claim with its reason, which Undo puts back", async () => {
    const out = await run(entryLevelTools(ctxFor(OFFICE), reads()), "decide_entry_claim", { application: "Aarav", claim: "sibling", decision: "refuse", reason: "not_found", band: null, note: "No Diya in 3-B" });
    expect(out.card).toMatchObject({
      tool: "decide_entry_claim",
      title: "Refuse a claim on Aarav Sharma's application",
      proposal: { claimId: SIBLING.id, from: "unchecked", to: "refused", reason: "not_found", note: "No Diya in 3-B", bandId: null },
      cannotUndo: false,
    });
    expect((await run(entryLevelTools(ctxFor(OFFICE), reads()), "decide_entry_claim", { application: "Aarav", claim: "sibling", decision: "refuse", reason: null, band: null, note: null })).line).toBe("Why refused?");
  });

  it("place a typed locality in a band to accept it", async () => {
    const tools = entryLevelTools(ctxFor(OFFICE), reads());
    expect((await run(tools, "decide_entry_claim", { application: "Aarav", claim: "distance", decision: "accept", reason: null, band: null, note: null })).output).toMatchObject({
      bands: ["Up to 1 km (40 points)", "1 to 3 km (30 points)"],
    });
    const out = await run(tools, "decide_entry_claim", { application: "Aarav", claim: "distance", decision: "accept", reason: null, band: "1 to 3", note: null });
    expect(out.card?.proposal).toMatchObject({ to: "accepted", typed: "Rohini Sector 99", bandId: uid(42) });
    expect((await run(tools, "decide_entry_claim", { application: "Aarav", claim: "sibling", decision: "accept", reason: null, band: "1 to 3", note: null })).line).toBe("No band here");
  });

  it("ask which claim when the words fit none or several, and refuse what changes nothing", async () => {
    const tools = entryLevelTools(ctxFor(OFFICE), reads());
    expect((await run(tools, "decide_entry_claim", { application: "Aarav", claim: "alumni", decision: "accept", reason: null, band: null, note: null })).line).toBe("No such claim");
    expect((await run(tools, "decide_entry_claim", { application: "Aarav", claim: "a", decision: "accept", reason: null, band: null, note: null })).line).toBe("Several claims match");
    expect((await run(tools, "decide_entry_claim", { application: "Aarav", claim: "single", decision: "accept", reason: null, band: null, note: null })).line).toBe("Nothing to change");
    expect((await run(tools, "decide_entry_claim", { application: "Aarav", claim: "sibling", decision: "put_back", reason: null, band: null, note: null })).line).toBe("Already to check");
  });

  it("propose building a Class's next list once its claims are checked", async () => {
    const out = await run(entryLevelTools(ctxFor(OFFICE), reads()), "build_entry_list", { session: null, className: "Nursery" });
    expect(out.card).toMatchObject({ tool: "build_entry_list", title: "Build Nursery's second list", proposal: { round: "second", on: "2027-02-09", replacesDraft: true }, cannotUndo: true });
    const unchecked = reads({ lists: vi.fn(async () => ({ ...LISTS, unchecked: 3 })) });
    expect((await run(entryLevelTools(ctxFor(OFFICE), unchecked), "build_entry_list", { session: null, className: "Nursery" })).line).toBe("Claims still to check");
    const done = reads({ lists: vi.fn(async () => ({ ...LISTS, next: null })) });
    expect((await run(entryLevelTools(ctxFor(OFFICE), done), "build_entry_list", { session: null, className: "Nursery" })).line).toBe("Every list published");
  });

  it("propose ending an offered seat: lapsed only after the family's last day, an original by its claim, twins together", async () => {
    const r = reads({ twins: vi.fn(async () => ["Anvi Sharma"]) });
    const out = await run(entryLevelTools(ctxFor(OFFICE), r), "end_entry_offer", { application: "Aarav", reason: "lapsed", claim: null, note: null });
    expect(out.card).toMatchObject({ tool: "end_entry_offer", title: "End the seat offered to Aarav Sharma", proposal: { reason: "lapsed", deadline: "2027-02-08", alsoEnds: ["Anvi Sharma"] }, cannotUndo: true });

    const early = reads({ offer: vi.fn(async () => ({ round: "first" as const, open: true, deadline: "2027-02-20", ended: false })) });
    expect((await run(entryLevelTools(ctxFor(OFFICE), early), "end_entry_offer", { application: "Aarav", reason: "lapsed", claim: null, note: null })).line).toBe("Still has time");

    // Only a claim proved by a paper that earned points: here the single parent's, not the brother's (school records, unchecked).
    const mismatch = await run(entryLevelTools(ctxFor(OFFICE), reads()), "end_entry_offer", { application: "Aarav", reason: "original_mismatch", claim: null, note: null });
    expect(mismatch.card?.proposal).toMatchObject({ claimKind: "single_parent", claimLabel: "A single parent" });

    const closed = reads({ offer: vi.fn(async () => ({ round: "first" as const, open: false, deadline: null, ended: true })) });
    expect((await run(entryLevelTools(ctxFor(OFFICE), closed), "end_entry_offer", { application: "Aarav", reason: "turned_down", claim: null, note: null })).output).toEqual({
      notProposed: "The seat offered to Aarav Sharma has already ended.",
    });
  });

  it("propose answering a family's question, which cannot be called back", async () => {
    const out = await run(entryLevelTools(ctxFor(OFFICE), reads()), "answer_admission_question", { application: "Aarav Sharma", question: null, answer: "Rohini Sector 99 is outside every band." });
    expect(out.card).toMatchObject({ tool: "answer_admission_question", title: "Answer Aarav Sharma's family", proposal: { questionId: uid(70), answer: "Rohini Sector 99 is outside every band." }, cannotUndo: true });
    expect((await run(entryLevelTools(ctxFor(OFFICE), reads()), "answer_admission_question", { application: "Mira", question: null, answer: "Yes." })).line).toBe("No such question");
  });

  it("are the office's: the admin only sees, and the rest of the staff are told it isn't their work", async () => {
    const asks: [string, unknown][] = [
      ["check_entry_claims", { session: null }],
      ["decide_entry_claim", { application: "Aarav", claim: "sibling", decision: "accept", reason: null, band: null, note: null }],
      ["build_entry_list", { session: null, className: "Nursery" }],
      ["end_entry_offer", { application: "Aarav", reason: "turned_down", claim: null, note: null }],
      ["answer_admission_question", { application: "Aarav", question: null, answer: "Yes." }],
    ];
    for (const [name, input] of asks) {
      expect((await run(entryLevelTools(ctxFor(ADMIN), reads()), name, input)).line, name).toBe("The admin only sees");
      expect((await run(entryLevelTools(ctxFor(TEACHER), reads()), name, input)).line, name).toBe("Not this person's work");
    }
  });
});
