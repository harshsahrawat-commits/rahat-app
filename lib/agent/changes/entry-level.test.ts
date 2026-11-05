import { describe, expect, it, vi } from "vitest";
import { claimsCopy } from "@/app/[school]/admissions/entry-level/claims/copy";
import { DEFAULT_TERMS } from "@/lib/terms";
import { changeRuntime } from "./carry-out";
import {
  answerChange,
  answerSummary,
  buildListChange,
  buildListSummary,
  checkClaimsChange,
  checkClaimsSummary,
  ClaimDecision,
  claimSummary,
  claimTitle,
  decideClaimChange,
  endOfferChange,
  endOfferSummary,
} from "./entry-level";
import { answerRuntime, buildListRuntime, checkClaimsRuntime, decideClaimRuntime, endOfferRuntime, ENTRY_WORDS, type EntryActions } from "./entry-level-run";
import { changeSpec, editedVersion, fieldsOf } from "./index";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };

const CHECKS = { schemeId: uid(30), session: "2027-28", unchecked: 14 };
const BANDS = [
  { id: uid(41), label: "Up to 1 km", points: 40 },
  { id: uid(42), label: "1 to 3 km", points: 30 },
];
const SIBLING = {
  claimId: uid(60),
  reference: "ADM-5EED-0011",
  child: "Aarav Sharma",
  className: "Nursery",
  criterion: "A brother or sister studies here",
  claimed: "Name: Diya Sharma, Section: 3-B",
  typed: null,
  from: "unchecked" as const,
  fromReason: null,
  fromNote: null,
  fromBandId: null,
  to: "refused" as const,
  reason: "not_found" as const,
  note: null,
  bandId: null,
  bands: [],
};
const TYPED = { ...SIBLING, claimId: uid(61), criterion: "Distance from home", claimed: "Rohini Sector 99", typed: "Rohini Sector 99", to: "accepted" as const, reason: null, bandId: uid(42), bands: BANDS };
const LIST = { schemeId: uid(30), classLevelId: uid(1), className: "Nursery", session: "2027-28", round: "first" as const, on: "2027-01-23", replacesDraft: false };
const OFFER = {
  applicationId: uid(111),
  reference: "ADM-5EED-0011",
  child: "Aarav Sharma",
  className: "Nursery",
  round: "first" as const,
  reason: "lapsed" as const,
  claimKind: null,
  claimLabel: null,
  deadline: "2027-02-08",
  alsoEnds: [],
  note: null,
};
const ANSWER = { questionId: uid(70), reference: "ADM-5EED-0011", child: "Aarav Sharma", question: "Why did we get no points for distance?", answer: "Your locality is outside every band the school declared." };

function actions(over: Partial<EntryActions> = {}) {
  return {
    checkClaims: vi.fn(async () => ({ ok: true as const, accepted: 6, refused: 2, left: 6 })),
    decideClaim: vi.fn(async () => ({ ok: true as const })),
    buildList: vi.fn(async () => ({ ok: true as const })),
    endOffer: vi.fn(async () => ({ ok: true as const, emailedTo: "neha@example.test", emailFailed: false })),
    answerQuestion: vi.fn(async () => ({ ok: true as const, emailed: true })),
    claimNow: vi.fn(async () => null),
    listPublished: vi.fn(async () => false),
    offerNow: vi.fn(async () => ({ round: "first" as const, open: true })),
    ...over,
  } satisfies EntryActions;
}

describe("the office's entry-level cards", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    expect(changeSpec("check_entry_claims")).toBe(checkClaimsChange);
    expect(changeSpec("decide_entry_claim")).toBe(decideClaimChange);
    expect(changeSpec("build_entry_list")).toBe(buildListChange);
    expect(changeSpec("end_entry_offer")).toBe(endOfferChange);
    expect(changeSpec("answer_admission_question")).toBe(answerChange);
    for (const tool of ["check_entry_claims", "decide_entry_claim", "build_entry_list", "end_entry_offer", "answer_admission_question"]) expect(changeRuntime(tool), tool).not.toBeNull();
  });

  it("read what each one does, and what the family is told", () => {
    expect(checkClaimsChange.lines(CHECKS)[0]).toBe("14 claims still to check for 2027-28");
    expect(decideClaimChange.lines(SIBLING)).toEqual([
      "Aarav Sharma, Nursery (ADM-5EED-0011): A brother or sister studies here",
      "Claimed: Name: Diya Sharma, Section: 3-B",
      "Refuse it: not found in the school's records",
    ]);
    expect(decideClaimChange.lines(TYPED)).toContain("Accept it, in the band 1 to 3 km (30 points)");
    expect(decideClaimChange.lines(TYPED)).toContain("Rohini Sector 99, typed by the family: not in the school's list of localities");
    expect(buildListChange.lines(LIST)).toEqual([
      "Nursery's first list for 2027-28, from the checked points and groups",
      "It stays a draft that only the office sees until you publish it on the Lists page.",
    ]);
    expect(buildListChange.lines({ ...LIST, replacesDraft: true })).toContain("It replaces the draft built before.");
    expect(endOfferChange.lines(OFFER)).toEqual([
      "Aarav Sharma, Nursery (ADM-5EED-0011): the seat offered on the first list (the family's last day: Monday, 8 February 2027)",
      "Ends it: the family didn't complete the admission in time, so the seat passes down",
      "The application is withdrawn and the seat passes down the waiting list.",
      "Rahat emails the family at once.",
    ]);
    const turned = endOfferChange.lines({ ...OFFER, reason: "turned_down", alsoEnds: ["Anvi Sharma"] });
    expect(turned).toContain("Twins go through the lists together, so this ends Anvi Sharma's offer too.");
    expect(turned.at(-1)).toBe("No email goes: the family told the school.");
    expect(endOfferChange.lines({ ...OFFER, reason: "original_mismatch", claimKind: "single_parent", claimLabel: "A single parent" })).toContain(
      "That claim counts no points, and the child stays on the waiting list for the next list.",
    );
    expect(answerChange.lines(ANSWER)[2]).toMatch(/emailed to them at once/);
  });

  it("keep a claim's decision to what decide_entry_claim takes", () => {
    expect(ClaimDecision.safeParse(SIBLING).success).toBe(true);
    // A refusal needs its reason; nothing else has one.
    expect(ClaimDecision.safeParse({ ...SIBLING, reason: null }).success).toBe(false);
    expect(ClaimDecision.safeParse({ ...SIBLING, to: "accepted" }).success).toBe(false);
    // A typed locality is accepted only in one of the scheme's bands; nothing else takes a band.
    expect(ClaimDecision.safeParse(TYPED).success).toBe(true);
    expect(ClaimDecision.safeParse({ ...TYPED, bandId: null }).success).toBe(false);
    expect(ClaimDecision.safeParse({ ...TYPED, bandId: uid(49) }).success).toBe(false);
    expect(ClaimDecision.safeParse({ ...SIBLING, to: "accepted", reason: null, bandId: uid(41), bands: BANDS }).success).toBe(false);
    // A change, and no note when put back.
    expect(ClaimDecision.safeParse({ ...SIBLING, to: "unchecked", reason: null }).success).toBe(false);
    expect(ClaimDecision.safeParse({ ...SIBLING, from: "refused", fromReason: "not_found" }).success).toBe(false);
    expect(ClaimDecision.safeParse({ ...SIBLING, from: "refused", fromReason: "no_proof" }).success).toBe(true);
    expect(ClaimDecision.safeParse({ ...SIBLING, from: "accepted", to: "unchecked", reason: null, note: "Asked again" }).success).toBe(false);
    expect(ClaimDecision.safeParse({ ...SIBLING, note: "x".repeat(301) }).success).toBe(false);
  });

  it("let the person change the reason, the band and the note before approving", () => {
    expect(fieldsOf(decideClaimChange, SIBLING).map((f) => f.key)).toEqual(["reason", "note"]);
    expect(fieldsOf(decideClaimChange, TYPED).map((f) => f.key)).toEqual(["bandId", "note"]);
    expect(fieldsOf(decideClaimChange, { ...SIBLING, from: "accepted", to: "unchecked", reason: null }).map((f) => f.key)).toEqual([]);
    expect(editedVersion(decideClaimChange, SIBLING, { reason: "no_proof", note: "Asked the family" })).toEqual({ ...SIBLING, reason: "no_proof", note: "Asked the family" });
    expect(editedVersion(decideClaimChange, TYPED, { bandId: uid(41), note: "" })).toEqual({ ...TYPED, bandId: uid(41) });
    expect(editedVersion(decideClaimChange, SIBLING, { reason: "", note: "" })).toBeNull();
    expect(fieldsOf(endOfferChange, OFFER).map((f) => f.key)).toEqual(["note"]);
    expect(fieldsOf(answerChange, ANSWER).map((f) => [f.key, f.kind])).toEqual([["answer", "long"]]);
    expect(editedVersion(answerChange, ANSWER, { answer: "" })).toBeNull();
  });

  it("are titled and summed up as the person reads them", () => {
    expect(claimTitle(SIBLING)).toBe("Refuse a claim on Aarav Sharma's application");
    expect(claimTitle({ ...SIBLING, to: "unchecked" })).toBe("Put a claim on Aarav Sharma's application back to unchecked");
    expect(claimSummary(SIBLING)).toBe('Refused Aarav Sharma\'s claim "A brother or sister studies here": not found in the school\'s records');
    expect(checkClaimsSummary(CHECKS, { accepted: 6, refused: 2, left: 6 })).toBe("Checked 2027-28's claims: 6 accepted, 2 refused, 6 left for the office");
    expect(buildListSummary(LIST)).toBe("Built Nursery's first list for 2027-28, as a draft");
    expect(endOfferSummary(OFFER, { emailedTo: "neha@example.test", emailFailed: false })).toMatch(/, and emailed neha@example.test$/);
    expect(endOfferSummary(OFFER, { emailedTo: null, emailFailed: true })).toMatch(/tell the family yourself$/);
    expect(endOfferSummary({ ...OFFER, reason: "turned_down" }, { emailedTo: null, emailFailed: false })).toBe("Ended the seat offered to Aarav Sharma: the family turned the seat down");
    expect(answerSummary(ANSWER, false)).toMatch(/the answer is on their page$/);
  });
});

describe("carrying out the entry-level cards", () => {
  it("runs Rahat's checks through the Claims page's action, and points to that page for Undo", async () => {
    const a = actions();
    const done = await checkClaimsRuntime(a).carryOut(CHECKS, CTX);
    expect(a.checkClaims).toHaveBeenCalledWith("dev-school", uid(30));
    expect(done).toMatchObject({ ok: true, after: { accepted: 6, refused: 2, left: 6 } });
    expect(await checkClaimsRuntime(a).undo({ after: null, undoWith: null }, CTX)).toEqual({ ok: false, words: ENTRY_WORDS.noChecksUndo });
  });

  it("decides one claim from where it stood, and Undo decides it back", async () => {
    const a = actions();
    const run = decideClaimRuntime(a);
    const done = await run.carryOut({ ...SIBLING, from: "accepted", fromNote: "Rahat's records", note: "Not  at the school" }, CTX);
    expect(a.decideClaim).toHaveBeenCalledWith("dev-school", uid(60), "accepted", "refused", "not_found", "Not  at the school", null);
    if (!done.ok) throw new Error("not carried out");
    // The claim still holds what Rahat left (the note as the database keeps it).
    vi.mocked(a.claimNow).mockResolvedValueOnce({ status: "refused", reason: "not_found", note: "Not at the school", bandId: null });
    expect(await run.undo({ after: done.after, undoWith: done.undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.claimNow).toHaveBeenLastCalledWith(CTX.db, uid(60));
    expect(a.decideClaim).toHaveBeenLastCalledWith("dev-school", uid(60), "refused", "accepted", null, "Rahat's records", null);

    // A typed locality goes back to its band.
    const typed = await run.carryOut({ ...TYPED, from: "accepted", fromBandId: uid(41) }, CTX);
    if (!typed.ok) throw new Error("not carried out");
    vi.mocked(a.claimNow).mockResolvedValueOnce({ status: "accepted", reason: null, note: null, bandId: uid(42) });
    expect(await run.undo({ after: typed.after, undoWith: typed.undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.decideClaim).toHaveBeenLastCalledWith("dev-school", uid(61), "accepted", "accepted", null, "", uid(41));
  });

  it("leaves a claim someone decided since as it is", async () => {
    const moved = claimsCopy(DEFAULT_TERMS).errors.moved;
    const a = actions({
      decideClaim: vi.fn(async () => ({ ok: false as const, error: moved })),
      claimNow: vi.fn(async () => ({ status: "refused", reason: null, note: null, bandId: null })),
    });
    const run = decideClaimRuntime(a);
    expect(await run.carryOut(SIBLING, CTX)).toEqual({ ok: false, reason: "refused", words: ENTRY_WORDS.refused(moved) });
    // The database finds its status changed as Undo goes through.
    expect(await run.undo({ after: {}, undoWith: { claimId: uid(60), from: "refused", to: "unchecked", reason: null, note: null, bandId: null } }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await run.undo({ after: {}, undoWith: null }, CTX)).toEqual({ ok: false, words: ENTRY_WORDS.lost });
    vi.mocked(a.claimNow).mockResolvedValueOnce(null);
    expect(await run.undo({ after: {}, undoWith: { claimId: uid(60), from: "refused", to: "unchecked", reason: null, note: null, bandId: null } }, CTX)).toEqual({ ok: false, words: ENTRY_WORDS.lost });
  });

  it("leaves a claim whose band, reason or note was changed since as it is, though its status is the same", async () => {
    const a = actions();
    const run = decideClaimRuntime(a);
    // Rahat moved a typed locality from the first band to the second; someone then placed it in a third.
    const typed = await run.carryOut({ ...TYPED, from: "accepted", fromBandId: uid(41) }, CTX);
    if (!typed.ok) throw new Error("not carried out");
    const decided = vi.mocked(a.decideClaim).mock.calls.length;
    vi.mocked(a.claimNow).mockResolvedValueOnce({ status: "accepted", reason: null, note: null, bandId: uid(43) });
    expect(await run.undo({ after: typed.after, undoWith: typed.undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });

    const refused = await run.carryOut({ ...SIBLING, note: "Not on the register" }, CTX);
    if (!refused.ok) throw new Error("not carried out");
    vi.mocked(a.claimNow).mockResolvedValueOnce({ status: "refused", reason: "other", note: "Not on the register", bandId: null });
    expect(await run.undo({ after: refused.after, undoWith: refused.undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    vi.mocked(a.claimNow).mockResolvedValueOnce({ status: "refused", reason: "not_found", note: "Checked again with the school", bandId: null });
    expect(await run.undo({ after: refused.after, undoWith: refused.undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    // Only the two cards were decided: no Undo went through.
    expect(a.decideClaim).toHaveBeenCalledTimes(decided + 1);
  });

  it("builds a list, ends an offer and answers a question through the pages' own actions, none of which comes back", async () => {
    const a = actions();
    expect(await buildListRuntime(a).carryOut(LIST, CTX)).toMatchObject({ ok: true, summary: "Built Nursery's first list for 2027-28, as a draft" });
    expect(a.buildList).toHaveBeenCalledWith("dev-school", uid(30), uid(1));
    expect(await buildListRuntime(a).undo({ after: null, undoWith: null }, CTX)).toEqual({ ok: false, words: ENTRY_WORDS.noListUndo });

    expect(await endOfferRuntime(a).carryOut({ ...OFFER, reason: "original_mismatch", claimKind: "single_parent", claimLabel: "A single parent", note: "Different name" }, CTX)).toMatchObject({ ok: true });
    expect(a.endOffer).toHaveBeenCalledWith("dev-school", uid(111), "original_mismatch", "single_parent", "Different name");
    expect(await endOfferRuntime(a).undo({ after: null, undoWith: null }, CTX)).toEqual({ ok: false, words: ENTRY_WORDS.noOfferUndo });

    expect(await answerRuntime(a).carryOut(ANSWER, CTX)).toMatchObject({ ok: true, after: { emailed: true } });
    expect(a.answerQuestion).toHaveBeenCalledWith("dev-school", uid(70), ANSWER.answer);
    expect(await answerRuntime(a).undo({ after: null, undoWith: null }, CTX)).toEqual({ ok: false, words: ENTRY_WORDS.noAnswerUndo });
  });

  it("refuses a list published since, and an offer ended or moved on since, changing nothing", async () => {
    const a = actions({ listPublished: vi.fn(async () => true) });
    expect(await buildListRuntime(a).carryOut(LIST, CTX)).toEqual({ ok: false, reason: "changed_since", words: ENTRY_WORDS.listMovedOn("Nursery", "first") });
    expect(a.listPublished).toHaveBeenCalledWith(CTX.db, uid(30), uid(1), "first");
    expect(a.buildList).not.toHaveBeenCalled();

    // The child is on the second list since; the seat it ends is the one the card showed, or none.
    for (const now of [{ round: "second" as const, open: true }, { round: "first" as const, open: false }, null]) {
      const b = actions({ offerNow: vi.fn(async () => now) });
      expect(await endOfferRuntime(b).carryOut({ ...OFFER, reason: "turned_down" }, CTX), JSON.stringify(now)).toEqual({ ok: false, reason: "changed_since", words: ENTRY_WORDS.offerMovedOn("Aarav Sharma") });
      expect(b.offerNow).toHaveBeenCalledWith(CTX.db, uid(111));
      expect(b.endOffer).not.toHaveBeenCalled();
    }
  });

  it("says plainly when the page's action refuses", async () => {
    const run = buildListRuntime(actions({ buildList: vi.fn(async () => ({ ok: false as const, error: "Every claim needs a decision first." })) }));
    expect(await run.carryOut(LIST, CTX)).toEqual({ ok: false, reason: "refused", words: "Rahat couldn't do it: Every claim needs a decision first." });
    expect(await endOfferRuntime(actions()).carryOut({ ...OFFER, reason: "original_mismatch" }, CTX)).toMatchObject({ ok: false, reason: "not_valid" });
  });
});
