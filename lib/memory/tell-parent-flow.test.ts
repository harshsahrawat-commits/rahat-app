import { describe, expect, it, vi } from "vitest";
import { JEV_MODEL, TELL_PARENT_CHECK_MODEL } from "@/lib/ai-models";
import { TellParent } from "@/lib/agent/changes/tell-parent";
import { noteCase, tellingCard, tellParentAbout, tellParentChecker, tellParentDirect, writerLine, type NoteToJudge, type TellFlowDeps } from "./tell-parent-flow";
import type { NoteAnswers, NoteVerdict, TellParentChecks } from "./tell-parent";

/** Rahat reading a new note for the child's parents (memory's idea B, step 3): what it asks, what it records, and when the writer gets the card. */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const NOTE: NoteToJudge = {
  noteId: uid(1),
  writerUserId: uid(2),
  child: { id: uid(3), name: "Aarav Mehta" },
  section: "4-A",
  classTeacher: "Ritu Sharma",
  body: "Aarav is struggling with fractions and needs more practice.",
};
const RITU = { name: "Ritu Sharma", kind: "Teacher", isCounsellor: false };

const NO: NoteAnswers = { counselling: false, home: false, underReview: false, health: false, otherChild: false, schoolAction: false, judgesChild: false };

function checks(verdict: Partial<NoteVerdict> | Error): TellParentChecks & { judge: ReturnType<typeof vi.fn> } {
  return {
    id: "stand-in",
    judge: vi.fn(async () => {
      if (verdict instanceof Error) throw verdict;
      return { outcome: "writer", answers: { ...NO, judgesChild: true }, model: "stand-in", ...verdict };
    }),
  } as TellParentChecks & { judge: ReturnType<typeof vi.fn> };
}

function deps(over: Partial<TellFlowDeps> = {}) {
  return {
    read: vi.fn(async () => NOTE),
    checks: checks({}),
    askedOf: "stand-in",
    direct: false,
    record: vi.fn(async () => ({ ok: true as const, value: { id: uid(9), state: "offered" as const } })),
    offer: vi.fn(async () => undefined),
    ...over,
  } as TellFlowDeps & { read: ReturnType<typeof vi.fn>; record: ReturnType<typeof vi.fn>; offer: ReturnType<typeof vi.fn> };
}

describe("the note as the checks read it", () => {
  it("names the child with their Section, and the writer by their post: Class teacher of the child's Section, else their kind of account", () => {
    expect(noteCase(NOTE, RITU)).toEqual({
      child: "Aarav Mehta, 4-A",
      writer: "Ritu Sharma, Class teacher of 4-A",
      writerIsCounsellor: false,
      note: "Aarav is struggling with fractions and needs more practice.",
    });
    expect(writerLine(NOTE, { name: "Sunil Verma", kind: "Teacher", isCounsellor: false })).toBe("Sunil Verma, Teacher");
    expect(writerLine({ section: null, classTeacher: null }, { name: "Sunil Verma", kind: null, isCounsellor: false })).toBe("Sunil Verma");
    expect(writerLine(NOTE, { name: null, kind: null, isCounsellor: false })).toBe("A member of staff");
    expect(noteCase({ ...NOTE, section: null }, RITU).child).toBe("Aarav Mehta");
  });
});

describe("the writer's card", () => {
  it("asks the writer about the telling, with the note as written and the same words for the family until they edit them", () => {
    const card = tellingCard(NOTE, uid(9));
    expect(card).toEqual({
      userId: uid(2),
      title: "Tell Aarav Mehta's parents about your note",
      proposal: { telling: uid(9), child: { id: uid(3), name: "Aarav Mehta" }, note: NOTE.body, words: NOTE.body },
    });
    expect(TellParent.safeParse(card.proposal).success).toBe(true);
  });

  it("keeps the title within 200 characters, as the card's record does", () => {
    expect(tellingCard({ ...NOTE, child: { id: uid(3), name: "x".repeat(200) } }, uid(9)).title.length).toBeLessThanOrEqual(200);
  });
});

describe("judging a note once it is saved", () => {
  it("asks the checks, records the judgement with the note's words, and offers the writer the card when the record says so", async () => {
    const d = deps();
    expect(await tellParentAbout(d, RITU, uid(1))).toEqual({ judged: true, state: "offered", tellingId: uid(9), offered: true });
    expect((d.checks.judge as ReturnType<typeof vi.fn>).mock.calls[0]![0]).toEqual(noteCase(NOTE, RITU));
    expect(d.record).toHaveBeenCalledWith(uid(1), { verdict: "writer", checkedBy: "stand-in", answers: { ...NO, judgesChild: true }, words: NOTE.body }, false);
    expect(d.offer).toHaveBeenCalledWith(tellingCard(NOTE, uid(9)));
  });

  it("asks the record to send directly only while TELL_PARENT_DIRECT is on, and only a direct judgement", async () => {
    const direct = { ...NO, schoolAction: true };
    const off = deps({ checks: checks({ outcome: "direct", answers: direct }) });
    await tellParentAbout(off, RITU, uid(1));
    expect(off.record.mock.calls[0]![1]).toMatchObject({ verdict: "direct", words: NOTE.body });
    expect(off.record.mock.calls[0]![2]).toBe(false);
    expect(off.offer).toHaveBeenCalledTimes(1);

    const sent = deps({
      direct: true,
      checks: checks({ outcome: "direct", answers: direct }),
      record: vi.fn(async () => ({ ok: true as const, value: { id: uid(9), state: "sent" as const } })),
    });
    expect(await tellParentAbout(sent, RITU, uid(1))).toEqual({ judged: true, state: "sent", tellingId: uid(9), offered: false });
    expect(sent.record.mock.calls[0]![2]).toBe(true);
    expect(sent.offer).not.toHaveBeenCalled();

    // The school's direct sending was closed: the record offers it to the writer instead.
    const closed = deps({ direct: true, checks: checks({ outcome: "direct", answers: direct }) });
    expect(await tellParentAbout(closed, RITU, uid(1))).toMatchObject({ state: "offered", offered: true });

    const asked = deps({ direct: true });
    await tellParentAbout(asked, RITU, uid(1));
    expect(asked.record.mock.calls[0]![2]).toBe(false);
  });

  it("makes no card for a note held back, and keeps no words for it", async () => {
    const d = deps({
      checks: checks({ outcome: "never", answers: { ...NO, home: true } }),
      record: vi.fn(async () => ({ ok: true as const, value: { id: uid(9), state: "held" as const } })),
    });
    expect(await tellParentAbout(d, RITU, uid(1))).toEqual({ judged: true, state: "held", tellingId: uid(9), offered: false });
    expect(d.record.mock.calls[0]![1]).toMatchObject({ verdict: "never", words: null });
    expect(d.offer).not.toHaveBeenCalled();
  });

  it("asks no model about a counsellor's note, and records it as held back by code", async () => {
    const c = checks({});
    const d = deps({ checks: c, record: vi.fn(async () => ({ ok: true as const, value: { id: uid(9), state: "held" as const } })) });
    await tellParentAbout(d, { name: "Deepa Nair", kind: "Counsellor", isCounsellor: true }, uid(1));
    expect(c.judge).not.toHaveBeenCalled();
    expect(d.record.mock.calls[0]![1]).toEqual({ verdict: "never", checkedBy: "code", answers: null, words: null });
    expect(d.offer).not.toHaveBeenCalled();
  });

  it("records a check that failed as held back under who was asked, and logs only the failure", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    const d = deps({ checks: checks(new Error("JEV did not answer")), record: vi.fn(async () => ({ ok: true as const, value: { id: uid(9), state: "held" as const } })) });
    await tellParentAbout(d, RITU, uid(1));
    expect(d.record.mock.calls[0]![1]).toEqual({ verdict: "failed", checkedBy: "stand-in", answers: null, words: null });
    expect(log.mock.calls.flat().join(" ")).not.toContain("fractions");
    log.mockRestore();
  });

  it("reads nothing more for a note that is not on a child, or no longer current", async () => {
    const d = deps({ read: vi.fn(async () => null) });
    expect(await tellParentAbout(d, RITU, uid(1))).toEqual({ judged: false, why: "not_a_child" });
    expect(d.checks.judge).not.toHaveBeenCalled();
    expect(d.record).not.toHaveBeenCalled();
  });

  it("is quiet when the record refuses as it should (a newer version, a family already told), and logs anything else", async () => {
    const log = vi.spyOn(console, "error").mockImplementation(() => {});
    for (const refusal of ["replaced", "already_told"] as const) {
      const d = deps({ record: vi.fn(async () => ({ ok: false as const, refusal })) });
      expect(await tellParentAbout(d, RITU, uid(1))).toEqual({ judged: false, why: "not_recorded" });
      expect(d.offer).not.toHaveBeenCalled();
    }
    expect(log).not.toHaveBeenCalled();
    await tellParentAbout(deps({ record: vi.fn(async () => ({ ok: false as const, refusal: "try_again" as const })) }), RITU, uid(1));
    expect(log).toHaveBeenCalledTimes(1);
    log.mockRestore();
  });
});

describe("who judges", () => {
  it("is nobody until TELL_PARENT_CHECKER names the contestant the bank picked and its key is set", () => {
    expect(tellParentChecker({})).toBeNull();
    expect(tellParentChecker({ TYPESAFE_API_KEY: "k", ANTHROPIC_API_KEY: "k" })).toBeNull();
    expect(tellParentChecker({ TELL_PARENT_CHECKER: "jev" })).toBeNull();
    expect(tellParentChecker({ TELL_PARENT_CHECKER: "sonnet-low" })).toBeNull();
    expect(tellParentChecker({ TELL_PARENT_CHECKER: "someone-else", TYPESAFE_API_KEY: "k", ANTHROPIC_API_KEY: "k" })).toBeNull();
  });

  it("is JEV or Sonnet at low, each recorded under its own name", () => {
    const jev = tellParentChecker({ TELL_PARENT_CHECKER: "jev", TYPESAFE_API_KEY: "k" });
    expect(jev?.checks.id).toBe("jev");
    expect(jev?.askedOf).toBe(JEV_MODEL);
    const sonnet = tellParentChecker({ TELL_PARENT_CHECKER: " sonnet-low ", ANTHROPIC_API_KEY: "k" });
    expect(sonnet?.checks.id).toBe("sonnet-low");
    expect(sonnet?.askedOf).toBe(TELL_PARENT_CHECK_MODEL);
  });
});

describe("sending straight to the family", () => {
  it("is off until TELL_PARENT_DIRECT is exactly on", () => {
    expect(tellParentDirect({})).toBe(false);
    expect(tellParentDirect({ TELL_PARENT_DIRECT: "1" })).toBe(false);
    expect(tellParentDirect({ TELL_PARENT_DIRECT: "yes" })).toBe(false);
    expect(tellParentDirect({ TELL_PARENT_DIRECT: " on " })).toBe(true);
  });
});
