import { describe, expect, it, vi } from "vitest";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { defaultKind } from "@/lib/permissions/catalogue";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import {
  ABILITY_CODES,
  ABILITY_ENDED_LINE,
  ABILITY_STAYS_LINE,
  AbilityGive,
  changeKindChange,
  endAbilityChange,
  giveAbilityChange,
  KIND_CODES,
  kindInUseChange,
  makeKindChange,
  OFFICE_STILL_ADMITS_LINE,
  NOTHING_TICKED_LINE,
  REACH_WORDS,
  resetKindChange,
  SETUP_KIND_CHANGES,
  SETUP_KIND_SUMMARIES,
  ticked,
  ticksFor,
  type KindChange,
  type KindMake,
  type KindReset,
} from "./setup-kinds";
import { setupKindRuntimes, type KindNow, type SetupKindActions, type SetupKindNow } from "./setup-kinds-run";
import { SETUP_WORDS } from "./setup-run";
import { TICKED } from "./spec";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };
const SCHOOL = uid(1);

const MAKE: KindMake = {
  schoolId: SCHOOL,
  name: "Bus conductor",
  description: "Rides the school bus and needs the parents' numbers of the children on it.",
  reach: "school",
  ticks: ticksFor(["pupils.family", "attendance.see"]),
};
const OFFICE_CODES = [...defaultKind("office")!.codes];
const OFFICE = { name: "Office", description: "Keeps the school's records.", reach: "school" as const, codes: OFFICE_CODES };
const CHANGE: KindChange = {
  schoolId: SCHOOL,
  kindId: uid(31),
  before: OFFICE,
  name: "Office",
  description: OFFICE.description,
  reach: "school",
  ticks: ticksFor([...OFFICE_CODES, "health.see"].filter((c) => c !== "notices.send")),
  noSignIn: false,
  holders: 2,
};
/** The Office kind with "admit children" unticked. */
const NO_ADMIT: KindChange = { ...CHANGE, ticks: ticksFor(OFFICE_CODES.filter((c) => c !== "pupils.admit")) };
const RESET: KindReset = {
  schoolId: SCHOOL,
  kindId: uid(32),
  name: "Teacher",
  before: { codes: ["attendance.mark", "attendance.see"], reach: "school" },
  codes: [...defaultKind("teacher")!.codes],
  reach: "own",
  holders: 1,
};
const GIVE: AbilityGive = {
  staffId: uid(62),
  person: "Sunita Teacher Test",
  code: "health.see",
  given: true,
  scope: "school",
  classIds: [],
  classNames: [],
  sectionId: null,
  section: null,
  from: "2026-11-09",
};
const END = { abilityId: uid(51), person: "Sunita Teacher Test", what: "Given: see children's health information, across the school", from: "2026-04-01", on: "2026-11-05" };

function actions(over: Partial<SetupKindActions> = {}): SetupKindActions {
  return {
    approveKind: vi.fn(async () => ({ ok: true as const, id: uid(33) })),
    updateKind: vi.fn(async () => ({ ok: true as const, id: uid(31) })),
    resetKindToDefault: vi.fn(async () => ({ ok: true as const, id: uid(32) })),
    retireKind: vi.fn(async () => ({ ok: true as const, id: uid(31) })),
    restoreKind: vi.fn(async () => ({ ok: true as const, id: uid(31) })),
    recordAbility: vi.fn(async () => ({ ok: true as const, id: uid(52) })),
    endAbility: vi.fn(async () => ({ ok: true as const, id: uid(51) })),
    ...over,
  };
}
const kindNow = (over: Partial<KindNow> = {}): KindNow => ({ ...OFFICE, retired: false, holders: 0, ...over });
const now = (k: KindNow | null = kindNow()): SetupKindNow => ({ kind: vi.fn(async () => k) });

describe("School set-up's cards for kinds of account and abilities", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_KIND_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_KIND_CHANGES).toHaveLength(6);
  });

  it("never put School set-up or managing staff on a kind, nor an unbuilt feature on one person", () => {
    expect(KIND_CODES).not.toContain("setup.manage");
    expect(KIND_CODES).not.toContain("staff.manage");
    expect(KIND_CODES).toContain("fees.manage");
    // Built since payments (docs/fees.md part 4), "Keep fees" is given to one person for the whole school only (staff_abilities_fees_whole_school).
    expect(ABILITY_CODES).toContain("fees.manage");
    // So is "Keep transport", built since the Transport pages (docs/transport.md part 2).
    expect(ABILITY_CODES).toContain("transport.manage");
    // And "Keep the library", built since the Library page (docs/library.md part 2).
    expect(ABILITY_CODES).toContain("library.manage");
    expect(ABILITY_CODES).not.toContain("documents.capture");
    expect(ABILITY_CODES).toContain("health.see");
    expect(makeKindChange.schema.safeParse({ ...MAKE, ticks: [...MAKE.ticks, { code: "setup.manage", on: true }] }).success).toBe(false);
    expect(giveAbilityChange.schema.safeParse({ ...GIVE, code: "staff.manage" }).success).toBe(false);
    expect(giveAbilityChange.schema.safeParse({ ...GIVE, code: "documents.capture" }).success).toBe(false);
    // Where it applies is whole: Classes for classes, a Section for section.
    expect(giveAbilityChange.schema.safeParse({ ...GIVE, scope: "classes" }).success).toBe(false);
    expect(giveAbilityChange.schema.safeParse({ ...GIVE, scope: "section" }).success).toBe(false);
  });

  it("read what each one does, and say before the tap what can't come back", () => {
    expect(makeKindChange.lines(MAKE)).toEqual([
      "Bus conductor joins the school's kinds of account",
      "What they do: Rides the school bus and needs the parents' numbers of the children on it.",
      "They can: see a child's family: parents' names, phone numbers and emails; see any Section's attendance.",
      REACH_WORDS.school,
      "Staff can then be put on it.",
    ]);
    // With nothing ticked there are no records to reach, so the card does not say whose they would be (#602).
    expect(makeKindChange.lines({ ...MAKE, ticks: ticksFor([]) })).toEqual([
      "Bus conductor joins the school's kinds of account",
      "What they do: Rides the school bus and needs the parents' numbers of the children on it.",
      NOTHING_TICKED_LINE,
      "Staff can then be put on it.",
    ]);
    expect(changeKindChange.lines({ ...CHANGE, reach: "own", ticks: ticksFor([]) })).not.toContain(REACH_WORDS.own);
    expect(changeKindChange.lines({ ...CHANGE, reach: "own", ticks: ticksFor([]) })).toContain(NOTHING_TICKED_LINE);
    expect(resetKindChange.lines({ ...RESET, codes: [] })).toContain(NOTHING_TICKED_LINE);
    expect(resetKindChange.lines({ ...RESET, codes: [] })).not.toContain(REACH_WORDS.own);
    expect(changeKindChange.lines(CHANGE)).toEqual([
      "Office changes",
      "They can now: see children's health information.",
      "They can no longer: send notices to parents.",
      "The 2 people on it get this at once.",
    ]);
    expect(changeKindChange.lines({ ...CHANGE, name: "Front office", reach: "own", holders: 1 })).toEqual([
      "Office is renamed Front office",
      "They can now: see children's health information.",
      "They can no longer: send notices to parents.",
      REACH_WORDS.own,
      "The one person on it gets this at once.",
    ]);
    // Unticking "admit children" takes nothing from anyone in the Office, so the card says so (Harsh, 26 December 2026), and only then.
    expect(changeKindChange.lines(NO_ADMIT)).toContain(OFFICE_STILL_ADMITS_LINE);
    expect(resetKindChange.lines({ ...RESET, before: { ...RESET.before, codes: ["pupils.admit"] }, codes: [] })).toContain(OFFICE_STILL_ADMITS_LINE);
    expect(changeKindChange.lines(CHANGE)).not.toContain(OFFICE_STILL_ADMITS_LINE);
    expect(resetKindChange.lines(RESET)[0]).toBe("Teacher goes back to Rahat's default ticks");
    expect(resetKindChange.lines(RESET)).toContain(REACH_WORDS.own);
    expect(resetKindChange.lines(RESET)).toContain("Its name and description stay as the school wrote them.");
    expect(kindInUseChange.lines({ schoolId: SCHOOL, kindId: uid(31), name: "Office", inUse: false, holders: 3 })).toEqual([
      "Retire Office",
      "Nobody new can be put on it. The 3 people already on it keep it until they are moved.",
    ]);
    expect(kindInUseChange.lines({ schoolId: SCHOOL, kindId: uid(31), name: "Office", inUse: true, holders: 0 })).toEqual(["Office can be given again", "Staff can be put on it again."]);
    expect(giveAbilityChange.lines(GIVE)).toEqual([
      "Sunita Teacher Test can also see children's health information across the school, from 9 Nov 2026",
      "This is beyond what their kind of account gives.",
      ABILITY_STAYS_LINE,
    ]);
    expect(giveAbilityChange.lines({ ...GIVE, given: false, scope: "classes", classIds: [uid(11), uid(12)], classNames: ["Class I", "Class II"] })[0]).toBe(
      "Sunita Teacher Test can no longer see children's health information in Class I and Class II, from 9 Nov 2026",
    );
    // #967: taken away from what a place in Finance gives, the card names the place, never the kind, which gives no such thing.
    expect(giveAbilityChange.lines({ ...GIVE, code: "pay.manage", given: false, through: "Accounts office" })).toEqual([
      "Sunita Teacher Test can no longer look after salaries: see every employee's pay and record each month's across the school, from 9 Nov 2026",
      "Their place in Accounts office gives it; this takes it away for them alone.",
      ABILITY_STAYS_LINE,
    ]);
    expect(giveAbilityChange.lines({ ...GIVE, given: false })[1]).toBe("Their kind of account gives it; this takes it away for them alone.");
    // #1626's review: taking away what Medical gives says it goes through that place, and names what else lets the person
    // see health information without working out whose children that leaves; the line kept once approved says the same.
    const MEDICAL = { ...GIVE, code: "health.manage", given: false, through: "Medical" } as const;
    expect(giveAbilityChange.lines({ ...MEDICAL, person: "Omkar Office Test" })).toEqual([
      "Omkar Office Test can no longer see or record children's health information through their place in Medical across the school, from 9 Nov 2026",
      "Their place in Medical gives it; this takes it away for them alone.",
      ABILITY_STAYS_LINE,
    ]);
    expect(giveAbilityChange.lines({ ...MEDICAL, seenAlsoBy: "their kind of account (Teacher)" })).toEqual([
      "Sunita Teacher Test can no longer see or record children's health information through their place in Medical across the school, from 9 Nov 2026",
      "Their place in Medical gives it; this takes it away for them alone.",
      "Seeing children's health information also comes from their kind of account (Teacher), and this leaves that as it is.",
      ABILITY_STAYS_LINE,
    ]);
    expect(SETUP_KIND_SUMMARIES.give({ ...MEDICAL, seenAlsoBy: "their kind of account (Teacher)" })).toBe(
      "Sunita Teacher Test can no longer see or record children's health information through their place in Medical across the school from 9 Nov 2026",
    );
    // Taking away only seeing it (health.see) from someone who also records it names what lets them record it.
    const SEE = { ...GIVE, given: false } as const;
    expect(giveAbilityChange.lines({ ...SEE, managedAlsoBy: "their place in Medical" })).toEqual([
      "Sunita Teacher Test can no longer see children's health information across the school, from 9 Nov 2026",
      "Their kind of account gives it; this takes it away for them alone.",
      "Seeing and recording children's health information also comes from their place in Medical, and this leaves that as it is: take that away too to stop it.",
      ABILITY_STAYS_LINE,
    ]);
    expect(SETUP_KIND_SUMMARIES.give(SEE)).toBe("Sunita Teacher Test can no longer see children's health information across the school from 9 Nov 2026");
    // What else lets them see goes only on a take-away of what Medical gives; what else lets them record, only on a
    // take-away of seeing; neither on a card that gives.
    expect(AbilityGive.safeParse({ ...MEDICAL, seenAlsoBy: "their kind of account (Teacher)" }).success).toBe(true);
    expect(AbilityGive.safeParse({ ...MEDICAL, given: true, seenAlsoBy: "their kind of account (Teacher)" }).success).toBe(false);
    expect(AbilityGive.safeParse({ ...MEDICAL, through: undefined, seenAlsoBy: "their kind of account (Teacher)" }).success).toBe(false);
    expect(AbilityGive.safeParse({ ...SEE, seenAlsoBy: "their kind of account (Teacher)" }).success).toBe(false);
    expect(AbilityGive.safeParse({ ...SEE, managedAlsoBy: "their place in Medical" }).success).toBe(true);
    expect(AbilityGive.safeParse({ ...GIVE, managedAlsoBy: "their place in Medical" }).success).toBe(false);
    expect(AbilityGive.safeParse({ ...MEDICAL, managedAlsoBy: "their place in Medical" }).success).toBe(false);
    // #1626's third review: an ability of their own or a school's own kind that gives health.manage only shows children's
    // health information (schools_i_record_health(), 20261221200000), so the card says "seeing" for it, never "recording".
    expect(giveAbilityChange.lines({ ...SEE, managedAlsoBy: "their place in Medical", managedSeenBy: "an ability given to them on its own" })).toEqual([
      "Sunita Teacher Test can no longer see children's health information across the school, from 9 Nov 2026",
      "Their kind of account gives it; this takes it away for them alone.",
      "Seeing and recording children's health information also comes from their place in Medical, and this leaves that as it is: take that away too to stop it.",
      "Seeing children's health information also comes from an ability given to them on its own (health.manage), and this leaves that as it is.",
      ABILITY_STAYS_LINE,
    ]);
    expect(AbilityGive.safeParse({ ...SEE, managedSeenBy: "their kind of account (Nurse aide)" }).success).toBe(true);
    expect(AbilityGive.safeParse({ ...GIVE, managedSeenBy: "their kind of account (Nurse aide)" }).success).toBe(false);
    expect(AbilityGive.safeParse({ ...MEDICAL, managedSeenBy: "an ability given to them on its own" }).success).toBe(false);
    // Part 54's review of #1582: See salaries (pay.see) and looking after salaries (pay.manage) each show every
    // employee's payslips, so a card that takes one away while the other stays never says they no longer see them, and
    // names what still shows them.
    const PAY = { ...GIVE, person: "Tarun Teacher Test", code: "pay.manage", given: false, through: "Finance" } as const;
    expect(giveAbilityChange.lines({ ...PAY, paySeenAlsoBy: "an ability given to them on its own" })).toEqual([
      "Tarun Teacher Test can no longer record each month's salaries across the school, from 9 Nov 2026",
      "Their place in Finance gives it; this takes it away for them alone.",
      "Seeing every employee's payslips also comes from an ability given to them on its own (pay.see), and this leaves that as it is.",
      ABILITY_STAYS_LINE,
    ]);
    expect(SETUP_KIND_SUMMARIES.give({ ...PAY, paySeenAlsoBy: "an ability given to them on its own" })).toBe(
      "Tarun Teacher Test can no longer record each month's salaries across the school from 9 Nov 2026",
    );
    // With nothing else showing them, the card says what goes, as before.
    expect(giveAbilityChange.lines(PAY)[0]).toBe("Tarun Teacher Test can no longer look after salaries: see every employee's pay and record each month's across the school, from 9 Nov 2026");
    const SEE_PAY = { ...GIVE, person: "Tarun Teacher Test", code: "pay.see", given: false } as const;
    expect(giveAbilityChange.lines({ ...SEE_PAY, paidAlsoBy: "their place in Finance" })).toEqual([
      "Tarun Teacher Test no longer has See salaries across the school, from 9 Nov 2026",
      "Their kind of account gives it; this takes it away for them alone.",
      "Every employee's payslips still show through their place in Finance, which lets them look after salaries (pay.manage), and this leaves that as it is: take that away too to stop it.",
      ABILITY_STAYS_LINE,
    ]);
    // What else shows the payslips goes only on a take-away of the other tick, never on a card that gives.
    expect(AbilityGive.safeParse({ ...PAY, paySeenAlsoBy: "their kind of account (Teacher)" }).success).toBe(true);
    expect(AbilityGive.safeParse({ ...PAY, through: undefined, paySeenAlsoBy: "their kind of account (Teacher)" }).success).toBe(true);
    expect(AbilityGive.safeParse({ ...PAY, given: true, through: undefined, paySeenAlsoBy: "their kind of account (Teacher)" }).success).toBe(false);
    expect(AbilityGive.safeParse({ ...SEE_PAY, paySeenAlsoBy: "their kind of account (Teacher)" }).success).toBe(false);
    expect(AbilityGive.safeParse({ ...SEE_PAY, paidAlsoBy: "their place in Finance" }).success).toBe(true);
    expect(AbilityGive.safeParse({ ...SEE_PAY, given: true, paidAlsoBy: "their place in Finance" }).success).toBe(false);
    expect(AbilityGive.safeParse({ ...PAY, paidAlsoBy: "their place in Finance" }).success).toBe(false);
    expect(endAbilityChange.lines(END)).toEqual([
      "Sunita Teacher Test's ability ends: Given: see children's health information, across the school",
      "Its last day is 5 Nov 2026; it has held since 1 Apr 2026.",
      ABILITY_ENDED_LINE,
    ]);
  });

  it("open a box for every tick in Edit, and refuse an edit that changes nothing or ticks a kind with no sign-in", () => {
    const fields = fieldsOf(changeKindChange, CHANGE);
    expect(fields.slice(0, 3).map((f) => f.key)).toEqual(["name", "description", "reach"]);
    expect(fields.filter((f) => f.kind === "check")).toHaveLength(KIND_CODES.length);
    // The fees tick keeps the fee plan and records payments (docs/fees.md, parts 2 and 4), so it no longer says payments are not built.
    expect(fields.find((f) => f.key === `ticks.${KIND_CODES.indexOf("fees.manage")}.on`)?.label).toBe("Keep fee schedules, charges and payments");

    const draft = draftFrom(changeKindChange, CHANGE);
    const health = `ticks.${KIND_CODES.indexOf("health.see")}.on`;
    expect(draft[health]).toBe(TICKED);
    const edited = editedVersion(changeKindChange, CHANGE, { ...draft, [health]: "" });
    expect(edited && ticked((edited as KindChange).ticks)).not.toContain("health.see");
    // Unticking health and ticking notices again is the kind as it was: nothing to carry out.
    const notices = `ticks.${KIND_CODES.indexOf("notices.send")}.on`;
    expect(editedVersion(changeKindChange, CHANGE, { ...draft, [health]: "", [notices]: TICKED })).toBeNull();

    const support = { ...CHANGE, before: { ...OFFICE, name: "Support, no access", codes: [] }, name: "Support, no access", noSignIn: true, ticks: ticksFor([]), description: "Looks after the buildings." };
    expect(fieldsOf(changeKindChange, support).map((f) => f.key)).toEqual(["name", "description"]);
    expect(changeKindChange.schema.safeParse({ ...support, ticks: ticksFor(["health.see"]) }).success).toBe(false);
  });

  it("carry out each one through the Staff page's own action, with the ticks the card shows", async () => {
    const a = actions();
    const r = setupKindRuntimes(a, now());
    expect(await r.make_kind!.carryOut(MAKE, CTX)).toMatchObject({ ok: true, summary: "Added the kind of account Bus conductor", undoWith: { kindId: uid(33) } });
    expect(a.approveKind).toHaveBeenCalledWith("dev-school", { proposalId: null, name: "Bus conductor", description: MAKE.description, codes: ["pupils.family", "attendance.see"], reach: "school" });

    expect(await r.change_kind!.carryOut(CHANGE, CTX)).toMatchObject({ ok: true, summary: "Changed the kind of account Office" });
    expect(a.updateKind).toHaveBeenCalledWith("dev-school", uid(31), expect.objectContaining({ codes: expect.arrayContaining(["health.see"]) }));
    expect((a.updateKind as ReturnType<typeof vi.fn>).mock.calls[0]![2].codes).not.toContain("notices.send");

    expect(await setupKindRuntimes(a, now(kindNow({ codes: RESET.before.codes }))).reset_kind!.carryOut(RESET, CTX)).toMatchObject({ ok: true, summary: "Put Teacher back to Rahat's default ticks" });
    expect(a.resetKindToDefault).toHaveBeenCalledWith("dev-school", uid(32));

    await setupKindRuntimes(a, now(kindNow({ retired: false }))).kind_in_use!.carryOut({ schoolId: SCHOOL, kindId: uid(31), name: "Office", inUse: false, holders: 0 }, CTX);
    expect(a.retireKind).toHaveBeenCalledWith("dev-school", uid(31));

    await r.give_ability!.carryOut({ ...GIVE, scope: "section", sectionId: uid(41), section: "4-A" }, CTX);
    expect(a.recordAbility).toHaveBeenCalledWith("dev-school", { staffId: uid(62), code: "health.see", given: true, scope: "section", classLevelIds: null, sectionId: uid(41), from: "2026-11-09" });
    await r.end_ability!.carryOut(END, CTX);
    expect(a.endAbility).toHaveBeenCalledWith("dev-school", uid(51), "2026-11-05", { onlyIfNoLastDay: true });
  });

  it("carry out a card only on the kind it showed", async () => {
    const a = actions();
    const renamed = setupKindRuntimes(a, now(kindNow({ name: "Front office" })));
    expect(await renamed.change_kind!.carryOut(CHANGE, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
    expect(await renamed.reset_kind!.carryOut(RESET, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
    expect(await setupKindRuntimes(a, now(kindNow({ retired: true }))).kind_in_use!.carryOut({ schoolId: SCHOOL, kindId: uid(31), name: "Office", inUse: false, holders: 0 }, CTX)).toMatchObject({
      ok: false,
      reason: "changed_since",
    });
    expect(a.updateKind).not.toHaveBeenCalled();
    expect(a.resetKindToDefault).not.toHaveBeenCalled();
    expect(a.retireKind).not.toHaveBeenCalled();
    // The codes may come back in any order: the same codes are the same kind.
    expect(await setupKindRuntimes(a, now(kindNow({ codes: [...OFFICE_CODES].reverse() }))).change_kind!.carryOut(CHANGE, CTX)).toMatchObject({ ok: true });
  });

  it("undo a kind added by retiring it, unless someone was put on it or it changed", async () => {
    const made = { kindId: uid(33), made: { name: MAKE.name, description: MAKE.description, reach: MAKE.reach, codes: ticked(MAKE.ticks) } };
    const card = { undoWith: made } as never;
    const a = actions();
    const asMade = kindNow({ ...made.made });
    expect(await setupKindRuntimes(a, now(asMade)).make_kind!.undo(card, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.retireKind).toHaveBeenCalledWith("dev-school", uid(33));
    for (const since of [kindNow({ ...made.made, holders: 1 }), kindNow({ ...made.made, name: "Conductor" }), kindNow({ ...made.made, retired: true }), null]) {
      const b = actions();
      expect(await setupKindRuntimes(b, now(since)).make_kind!.undo(card, CTX)).toEqual({ ok: true, outcome: "changed_since" });
      expect(b.retireKind).not.toHaveBeenCalled();
    }
    expect(await setupKindRuntimes(a, now(asMade)).make_kind!.undo({ undoWith: {} } as never, CTX)).toEqual({ ok: false, words: SETUP_WORDS.lost });
  });

  it("undo a change or a reset by putting the kind back as the card found it, unless it changed since", async () => {
    const to = { name: CHANGE.name, description: CHANGE.description, reach: CHANGE.reach, codes: ticked(CHANGE.ticks) };
    const card = { undoWith: { kindId: uid(31), now: to, before: OFFICE } } as never;
    const a = actions();
    expect(await setupKindRuntimes(a, now(kindNow(to))).change_kind!.undo(card, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.updateKind).toHaveBeenCalledWith("dev-school", uid(31), { name: "Office", description: OFFICE.description, codes: OFFICE_CODES, reach: "school" });
    const b = actions();
    expect(await setupKindRuntimes(b, now(kindNow({ ...to, reach: "own" }))).change_kind!.undo(card, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(b.updateKind).not.toHaveBeenCalled();
    const refused = actions({ updateKind: vi.fn(async () => ({ ok: false as const, error: ADMIN_COPY.refusals.notAdmin })) });
    expect(await setupKindRuntimes(refused, now(kindNow(to))).change_kind!.undo(card, CTX)).toEqual({ ok: false, words: ADMIN_COPY.refusals.notAdmin });

    // A reset keeps the name and description it found, and puts the old ticks back.
    const c = actions();
    const found = kindNow({ name: "Teacher", description: "Teaches.", codes: RESET.before.codes, reach: "school" });
    const done = await setupKindRuntimes(c, now(found)).reset_kind!.carryOut(RESET, CTX);
    expect(done).toMatchObject({ ok: true, undoWith: { kindId: uid(32), before: { name: "Teacher", description: "Teaches.", codes: RESET.before.codes, reach: "school" } } });
    const afterReset = kindNow({ name: "Teacher", description: "Teaches.", codes: RESET.codes, reach: "own" });
    expect(await setupKindRuntimes(c, now(afterReset)).reset_kind!.undo({ undoWith: (done as { undoWith: unknown }).undoWith } as never, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(c.updateKind).toHaveBeenCalledWith("dev-school", uid(32), { name: "Teacher", description: "Teaches.", codes: RESET.before.codes, reach: "school" });
  });

  it("undo a retire or a use again by turning it back, unless it changed since", async () => {
    const a = actions();
    expect(await setupKindRuntimes(a, now(kindNow({ retired: true }))).kind_in_use!.undo({ undoWith: { kindId: uid(31), inUse: false } } as never, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.restoreKind).toHaveBeenCalledWith("dev-school", uid(31));
    expect(await setupKindRuntimes(a, now(kindNow({ retired: false }))).kind_in_use!.undo({ undoWith: { kindId: uid(31), inUse: true } } as never, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.retireKind).toHaveBeenCalledWith("dev-school", uid(31));
    const b = actions();
    expect(await setupKindRuntimes(b, now(kindNow({ retired: false }))).kind_in_use!.undo({ undoWith: { kindId: uid(31), inUse: false } } as never, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(b.restoreKind).not.toHaveBeenCalled();
  });

  it("pass the page's own refusal on, and keep no Undo for an ability", async () => {
    const a = actions({ recordAbility: vi.fn(async () => ({ ok: false as const, error: "The Admin's account does what the Admin kind gives; abilities are for other staff." })) });
    expect(await setupKindRuntimes(a, now()).give_ability!.carryOut(GIVE, CTX)).toMatchObject({ ok: false, words: expect.stringContaining("abilities are for other staff") });
    expect(await setupKindRuntimes(a, now()).give_ability!.undo({ undoWith: {} } as never, CTX)).toMatchObject({ ok: false });
    expect(await setupKindRuntimes(a, now()).end_ability!.undo({ undoWith: {} } as never, CTX)).toMatchObject({ ok: false });
  });
});
