import { describe, expect, it, vi } from "vitest";
import { ADMIN_COPY } from "@/app/[school]/admin/copy";
import { changeRuntime } from "./carry-out";
import { changeSpec, draftFrom, editedVersion, fieldsOf } from "./index";
import { REMOVAL_LINE } from "./setup";
import { SETUP_WORDS } from "./setup-run";
import {
  addStaffChange,
  editStaffChange,
  LEAVING_ENDS_LINE,
  LEAVING_KEPT_LINE,
  removeStaffChange,
  SETUP_STAFF_CHANGES,
  signOutChange,
  WELCOME_LINE,
  type StaffEdit,
} from "./setup-staff";
import { REAL_STAFF_NOW, setupStaffRuntimes, SETUP_STAFF_WORDS, type SetupStaffActions, type SetupStaffNow } from "./setup-staff-run";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const CTX = { slug: "dev-school", db: {} as never, cardId: uid(900) };

const TEACHER_KIND = uid(31);
const SUPPORT_KIND = uid(32);
const PGT = uid(41);
const ADD = { name: "Ravi Kumar", email: "ravi@school.test", kindId: TEACHER_KIND, kind: "Teacher", noSignIn: false, designationId: PGT, designation: "PGT", joinedOn: "2026-11-01" };
const GUARD = { name: "Mohan Lal", email: null, kindId: SUPPORT_KIND, kind: "Support", noSignIn: true, designationId: null, designation: null, joinedOn: null };
const BEFORE = { name: "Tarun Teacher Test", kindId: TEACHER_KIND, kind: "Teacher", designationId: PGT, designation: "PGT", joinedOn: "2023-04-01", leftOn: null };
const EDIT: StaffEdit = { staffId: uid(51), before: BEFORE, ...BEFORE, leftOn: "2027-03-31" };
// A last day moved later: it gives back what the earlier day ended (#921), and can be undone.
const LATER: StaffEdit = { staffId: uid(51), before: { ...BEFORE, leftOn: "2026-12-20" }, ...BEFORE, leftOn: "2027-03-31" };
const AS_NOW = { name: "Tarun Teacher Test", kindId: TEACHER_KIND, designationId: PGT, joinedOn: "2023-04-01", leftOn: "2027-03-31" };

function actions(over: Partial<SetupStaffActions> = {}): SetupStaffActions {
  return {
    addStaffMember: vi.fn(async () => ({ ok: true as const, id: uid(60), signIn: "none" as const, emailed: false })),
    updateStaffMember: vi.fn(async () => ({ ok: true as const, id: uid(51), backWords: null })),
    signOutEverywhere: vi.fn(async () => ({ ok: true as const, sessions: 2 })),
    removeStaffMember: vi.fn(async () => ({ ok: true as const })),
    addDesignation: vi.fn(async () => ({ ok: true as const, id: uid(70) })),
    renameDesignation: vi.fn(async () => ({ ok: true as const })),
    archiveDesignation: vi.fn(async () => ({ ok: true as const })),
    restoreDesignation: vi.fn(async () => ({ ok: true as const })),
    removeDesignation: vi.fn(async () => ({ ok: true as const })),
    ...over,
  };
}

function now(over: Partial<SetupStaffNow> = {}): SetupStaffNow {
  return {
    person: vi.fn(async () => AS_NOW),
    title: vi.fn(async () => ({ name: "Lab assistant", archived: false })),
    losesBusSignIn: vi.fn(async () => false),
    ...over,
  };
}

describe("School set-up's cards for staff and post titles", () => {
  it("are the changes Rahat knows, each with its own server half", () => {
    for (const spec of SETUP_STAFF_CHANGES) {
      expect(changeSpec(spec.tool), spec.tool).toBe(spec);
      expect(changeRuntime(spec.tool), spec.tool).not.toBeNull();
    }
    expect(SETUP_STAFF_CHANGES).toHaveLength(9);
  });

  it("say before the tap what can't come back", () => {
    expect(addStaffChange.lines(ADD)).toEqual(["Ravi Kumar, ravi@school.test", "Kind of account: Teacher. Post title: PGT.", "Joined on 1 Nov 2026", WELCOME_LINE]);
    expect(addStaffChange.lines(GUARD)).toEqual(["Mohan Lal", "Kind of account: Support. Post title: none.", "Support has no sign-in, so nothing is emailed: they are on record only."]);
    expect(editStaffChange.lines(EDIT)).toEqual(["Tarun Teacher Test", "Left on: 31 Mar 2027 (it was none). After that day they can no longer sign in.", LEAVING_ENDS_LINE]);
    expect(editStaffChange.lines(LATER)).toEqual(["Tarun Teacher Test", "Left on: 31 Mar 2027 (it was 20 Dec 2026). After that day they can no longer sign in.", LEAVING_KEPT_LINE]);
    expect(editStaffChange.lines({ ...LATER, leftOn: null })).toEqual(["Tarun Teacher Test", "Left on: none (it was 20 Dec 2026)", LEAVING_KEPT_LINE]);
    expect(editStaffChange.lines({ ...LATER, leftOn: "2026-12-01" }).at(-1)).toBe(LEAVING_ENDS_LINE);
    // The card's own last words say these can't be undone (CARD_WORDS.cannotUndo), so no line says it again.
    expect(signOutChange.lines({ staffId: uid(51), name: "Tarun Teacher Test" })).toEqual([
      "Tarun Teacher Test is signed out of Rahat on every device, at once.",
      "They can sign in again with a new six-digit code.",
    ]);
    expect(WELCOME_LINE).not.toContain("undone");
    expect(removeStaffChange.lines({ staffId: uid(51), name: "Tarun Teacher Test" }).at(-1)).toBe(REMOVAL_LINE);
  });

  it("say that a driver's sign-in opens their own bus only, or that it comes once the school has their email", () => {
    const driver = { ...GUARD, name: "Ramesh Test", kind: "Driver", ownBus: true };
    expect(addStaffChange.lines({ ...driver, email: "ramesh@school.test", noSignIn: false }).slice(2)).toEqual([WELCOME_LINE, "Their sign-in opens their own bus only."]);
    expect(addStaffChange.lines(driver).slice(2)).toEqual(["Nothing is emailed yet: they can sign in once you add their email on their page."]);
  });

  it("opens the email only for a person with a sign-in, and checks an edit", () => {
    expect(fieldsOf(addStaffChange, ADD).map((f) => f.key)).toEqual(["name", "email", "joinedOn"]);
    expect(fieldsOf(addStaffChange, GUARD).map((f) => f.key)).toEqual(["name", "joinedOn"]);
    expect(draftFrom(editStaffChange, EDIT)).toEqual({ name: "Tarun Teacher Test", joinedOn: "2023-04-01", leftOn: "2027-03-31" });
    // Leaving before joining, or no change at all, is not a version the card carries out.
    expect(editedVersion(editStaffChange, EDIT, { name: "Tarun Teacher Test", joinedOn: "2023-04-01", leftOn: "2022-01-01" })).toBeNull();
    expect(editedVersion(editStaffChange, EDIT, { name: "Tarun Teacher Test", joinedOn: "2023-04-01", leftOn: "" })).toBeNull();
  });

  it("adds a person with a sign-in through the page, with no Undo", async () => {
    const a = actions();
    const run = setupStaffRuntimes(a, now()).add_staff_member!;
    const done = await run.carryOut(ADD, CTX);
    expect(a.addStaffMember).toHaveBeenCalledWith("dev-school", { name: "Ravi Kumar", email: "ravi@school.test", kindId: TEACHER_KIND, designationId: PGT, joinedOn: "2026-11-01" });
    expect(done).toMatchObject({ ok: true, summary: "Added Ravi Kumar to the staff, as Teacher" });
    const undoWith = done.ok ? done.undoWith : null;
    expect(await run.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: false, words: SETUP_STAFF_WORDS.welcomeSent });
    expect(a.removeStaffMember).not.toHaveBeenCalled();
  });

  it("takes away a person on record with no sign-in, unless changed or given work since", async () => {
    const a = actions();
    const asAdded = now({ person: vi.fn(async () => ({ name: "Mohan Lal", kindId: SUPPORT_KIND, designationId: null, joinedOn: null, leftOn: null })) });
    const run = setupStaffRuntimes(a, asAdded).add_staff_member!;
    const done = await run.carryOut(GUARD, CTX);
    expect(a.addStaffMember).toHaveBeenCalledWith("dev-school", expect.objectContaining({ email: "" }));
    const undoWith = done.ok ? done.undoWith : null;
    expect(await run.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeStaffMember).toHaveBeenCalledWith("dev-school", uid(60));

    expect(await setupStaffRuntimes(actions(), now()).add_staff_member!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    const held = actions({ removeStaffMember: vi.fn(async () => ({ ok: false as const, error: "They have teaching on record." })) });
    expect(await setupStaffRuntimes(held, asAdded).add_staff_member!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });

    // A name typed with extra spaces on the card is saved folded by the page, and Undo still knows them.
    const spaced = await setupStaffRuntimes(actions(), asAdded).add_staff_member!.carryOut({ ...GUARD, name: " Mohan  Lal " }, CTX);
    const spacedWith = spaced.ok ? spaced.undoWith : null;
    expect(await setupStaffRuntimes(actions(), asAdded).add_staff_member!.undo({ after: spacedWith, undoWith: spacedWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
  });

  it("changes a person only as the card showed them, and back unless changed again", async () => {
    const a = actions();
    const asBefore = now({ person: vi.fn(async () => ({ ...AS_NOW, leftOn: "2026-12-20" })) });
    const done = await setupStaffRuntimes(a, asBefore).edit_staff_member!.carryOut(LATER, CTX);
    expect(a.updateStaffMember).toHaveBeenCalledWith("dev-school", uid(51), { name: "Tarun Teacher Test", kindId: TEACHER_KIND, designationId: PGT, joinedOn: "2023-04-01", leftOn: "2027-03-31" });
    const undoWith = done.ok ? done.undoWith : null;
    expect(await setupStaffRuntimes(a, now()).edit_staff_member!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.updateStaffMember).toHaveBeenLastCalledWith("dev-school", uid(51), { ...AS_NOW, leftOn: "2026-12-20" });
    expect(await setupStaffRuntimes(a, asBefore).edit_staff_member!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    // Changed by someone else since the card: refused, nothing written.
    const b = actions();
    expect(await setupStaffRuntimes(b, now()).edit_staff_member!.carryOut(LATER, CTX)).toEqual({ ok: false, reason: "changed_since", words: SETUP_WORDS.changedSince });
    expect(b.updateStaffMember).not.toHaveBeenCalled();
    // The last admin, refused by the database on the way back: said so.
    const last = actions({ updateStaffMember: vi.fn(async () => ({ ok: false as const, error: ADMIN_COPY.refusals.notAdmin })) });
    expect(await setupStaffRuntimes(last, now()).edit_staff_member!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: false, words: ADMIN_COPY.refusals.notAdmin });
  });

  it("leaves Ramesh (driver) as he is when he was given his sign-in since: he is not removed by an Undo, nor moved to a kind that would end it", async () => {
    const asAdded = { person: vi.fn(async () => ({ name: "Mohan Lal", kindId: SUPPORT_KIND, designationId: null, joinedOn: null, leftOn: null })) };
    const a = actions();
    const done = await setupStaffRuntimes(a, now(asAdded)).add_staff_member!.carryOut(GUARD, CTX);
    const added = done.ok ? done.after! : {};
    const signsIn = now({ ...asAdded, losesBusSignIn: vi.fn(async () => true) });
    expect(await setupStaffRuntimes(a, signsIn).add_staff_member!.undo({ after: added, undoWith: added }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(signsIn.losesBusSignIn).toHaveBeenCalledWith(CTX.db, uid(60), null);
    expect(a.removeStaffMember).not.toHaveBeenCalled();

    const asBefore = { person: vi.fn(async () => ({ ...AS_NOW, leftOn: "2026-12-20" })) };
    const edited = await setupStaffRuntimes(a, now(asBefore)).edit_staff_member!.carryOut(LATER, CTX);
    const editedWith = edited.ok ? edited.after! : {};
    const losing = now({ losesBusSignIn: vi.fn(async () => true) });
    expect(await setupStaffRuntimes(a, losing).edit_staff_member!.undo({ after: editedWith, undoWith: editedWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(losing.losesBusSignIn).toHaveBeenCalledWith(CTX.db, uid(51), TEACHER_KIND);
    // Nor is a card made before he had the sign-in carried out after it.
    expect(await setupStaffRuntimes(a, now({ ...asBefore, losesBusSignIn: vi.fn(async () => true) })).edit_staff_member!.carryOut(LATER, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(a.updateStaffMember).toHaveBeenCalledTimes(1);
  });

  it("asks the school's records whether a driver's sign-in would end: only one he has, and only by a removal or a kind with no bus", async () => {
    const reading = (busUser: string | null, kind: { built_in_key: string | null; no_sign_in: boolean } | null) =>
      ({ from: (table: string) => ({ select: () => ({ eq: () => ({ maybeSingle: async () => ({ data: table === "staff" ? { bus_user_id: busUser } : kind, error: null }) }) }) }) }) as never;
    const loses = REAL_STAFF_NOW.losesBusSignIn;
    expect(await loses(reading(null, null), uid(60), null)).toBe(false);
    expect(await loses(reading(uid(1), null), uid(60), null)).toBe(true);
    expect(await loses(reading(uid(1), { built_in_key: "support", no_sign_in: true }), uid(60), SUPPORT_KIND)).toBe(true);
    expect(await loses(reading(uid(1), { built_in_key: "marshal", no_sign_in: true }), uid(60), uid(36))).toBe(false);
    expect(await loses(reading(uid(1), { built_in_key: "office", no_sign_in: false }), uid(60), uid(37))).toBe(false);
  });

  it("undoes a leaving day by putting the day back, which gives back what it ended (#323, #921)", async () => {
    const a = actions();
    const asBefore = now({ person: vi.fn(async () => ({ ...AS_NOW, leftOn: null })) });
    const done = await setupStaffRuntimes(a, asBefore).edit_staff_member!.carryOut(EDIT, CTX);
    const undoWith = done.ok ? done.undoWith : null;
    expect(await setupStaffRuntimes(a, now()).edit_staff_member!.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.updateStaffMember).toHaveBeenLastCalledWith("dev-school", uid(51), { ...AS_NOW, leftOn: null });
    // Brought forward ends them sooner: Undo puts the later day back.
    const sooner = await setupStaffRuntimes(a, now()).edit_staff_member!.carryOut({ ...EDIT, before: { ...BEFORE, leftOn: "2027-03-31" }, leftOn: "2026-12-20" }, CTX);
    const soonerWith = sooner.ok ? sooner.undoWith : null;
    const asSooner = now({ person: vi.fn(async () => ({ ...AS_NOW, leftOn: "2026-12-20" })) });
    expect(await setupStaffRuntimes(a, asSooner).edit_staff_member!.undo({ after: soonerWith, undoWith: soonerWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.updateStaffMember).toHaveBeenLastCalledWith("dev-school", uid(51), { ...AS_NOW, leftOn: "2027-03-31" });
    // The Undo says what came back and what stays ended, as the page's save does.
    const words = "Given back: English (3-A), 3-A. Stays ended, as someone else holds it now: Class teacher, 3-A.";
    vi.mocked(a.updateStaffMember).mockResolvedValueOnce({ ok: true, id: uid(51), backWords: words });
    expect(await setupStaffRuntimes(a, asSooner).edit_staff_member!.undo({ after: soonerWith, undoWith: soonerWith }, CTX)).toEqual({ ok: true, outcome: "undone", words });
    // A card approved before a last day taken back gave anything back: its Undo stays away.
    const old = { ...(undoWith as Record<string, unknown>), givesBack: undefined };
    expect(await setupStaffRuntimes(a, now()).edit_staff_member!.undo({ after: old, undoWith: old }, CTX)).toEqual({ ok: false, words: SETUP_STAFF_WORDS.leavingEnded });
  });

  it("signs out and removes a person with no Undo", async () => {
    const a = actions();
    const out = setupStaffRuntimes(a, now()).sign_out_everywhere!;
    const done = await out.carryOut({ staffId: uid(51), name: "Tarun Teacher Test" }, CTX);
    expect(a.signOutEverywhere).toHaveBeenCalledWith("dev-school", uid(51));
    const undoWith = done.ok ? done.undoWith : null;
    expect(await out.undo({ after: undoWith, undoWith }, CTX)).toEqual({ ok: false, words: SETUP_STAFF_WORDS.signedOut });
    const gone = setupStaffRuntimes(a, now()).remove_staff_member!;
    await gone.carryOut({ staffId: uid(51), name: "Tarun Teacher Test" }, CTX);
    expect(a.removeStaffMember).toHaveBeenCalledWith("dev-school", uid(51));
    expect(await gone.undo({ after: {}, undoWith: {} }, CTX)).toEqual({ ok: false, words: SETUP_WORDS.noRemovalUndo });
  });

  it("counts a removal as done when only the sign-out after it failed, and says so on the card (#900)", async () => {
    const note = "Rahat couldn't sign them out of their devices just now, but they can no longer open your school's pages.";
    const a = actions({ removeStaffMember: vi.fn(async () => ({ ok: true as const, id: uid(51), note })) });
    const done = await setupStaffRuntimes(a, now()).remove_staff_member!.carryOut({ staffId: uid(51), name: "Tarun Teacher Test" }, CTX);
    expect(done).toMatchObject({ ok: true, summary: `Removed Tarun Teacher Test from the staff. ${note}` });
  });

  it("adds, renames, stops and uses again a post title, each undone unless changed since", async () => {
    const a = actions();
    const add = setupStaffRuntimes(a, now()).add_post_title!;
    const added = await add.carryOut({ name: "Lab assistant" }, CTX);
    expect(a.addDesignation).toHaveBeenCalledWith("dev-school", "Lab assistant");
    const addedWith = added.ok ? added.undoWith : null;
    expect(await add.undo({ after: addedWith, undoWith: addedWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.removeDesignation).toHaveBeenCalledWith("dev-school", uid(70));
    // Someone holds it since: the page refuses, and it stays.
    const held = actions({ removeDesignation: vi.fn(async () => ({ ok: false as const, error: "Someone holds that post title." })) });
    expect(await setupStaffRuntimes(held, now()).add_post_title!.undo({ after: addedWith, undoWith: addedWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });

    const rename = { designationId: uid(41), before: "PGT", name: "PGT (Senior)" };
    const asBefore = now({ title: vi.fn(async () => ({ name: "PGT", archived: false })) });
    const asAfter = now({ title: vi.fn(async () => ({ name: "PGT (Senior)", archived: false })) });
    const renamed = await setupStaffRuntimes(a, asBefore).rename_post_title!.carryOut(rename, CTX);
    const renamedWith = renamed.ok ? renamed.undoWith : null;
    expect(await setupStaffRuntimes(a, asAfter).rename_post_title!.undo({ after: renamedWith, undoWith: renamedWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.renameDesignation).toHaveBeenLastCalledWith("dev-school", uid(41), "PGT");
    expect(await setupStaffRuntimes(a, asAfter).rename_post_title!.carryOut(rename, CTX)).toMatchObject({ ok: false, reason: "changed_since" });

    const ref = { designationId: uid(41), name: "PGT" };
    const stopped = now({ title: vi.fn(async () => ({ name: "PGT", archived: true })) });
    const stop = await setupStaffRuntimes(a, asBefore).stop_post_title!.carryOut(ref, CTX);
    const stopWith = stop.ok ? stop.undoWith : null;
    expect(await setupStaffRuntimes(a, stopped).stop_post_title!.undo({ after: stopWith, undoWith: stopWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
    expect(a.restoreDesignation).toHaveBeenCalledWith("dev-school", uid(41));
    expect(await setupStaffRuntimes(a, asBefore).stop_post_title!.undo({ after: stopWith, undoWith: stopWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });
    expect(await setupStaffRuntimes(a, asBefore).restore_post_title!.carryOut(ref, CTX)).toMatchObject({ ok: false, reason: "changed_since" });

    // Renamed since the card was made: stop, use again and remove are refused, and nothing is written.
    const b = actions();
    const renamedSince = now({ title: vi.fn(async () => ({ name: "Librarian", archived: false })) });
    const renamedStopped = now({ title: vi.fn(async () => ({ name: "Librarian", archived: true })) });
    expect(await setupStaffRuntimes(b, renamedSince).stop_post_title!.carryOut(ref, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(await setupStaffRuntimes(b, renamedStopped).restore_post_title!.carryOut(ref, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(await setupStaffRuntimes(b, renamedSince).remove_post_title!.carryOut(ref, CTX)).toMatchObject({ ok: false, reason: "changed_since" });
    expect(b.archiveDesignation).not.toHaveBeenCalled();
    expect(b.restoreDesignation).not.toHaveBeenCalled();
    expect(b.removeDesignation).not.toHaveBeenCalled();
    // Renamed after it was stopped: Undo leaves it as it is.
    expect(await setupStaffRuntimes(b, renamedStopped).stop_post_title!.undo({ after: stopWith, undoWith: stopWith }, CTX)).toEqual({ ok: true, outcome: "changed_since" });

    // A title typed with extra spaces is saved folded by the page, and Undo still finds it.
    const c = actions();
    const spaced = await setupStaffRuntimes(c, now()).add_post_title!.carryOut({ name: "Lab  assistant" }, CTX);
    const spacedWith = spaced.ok ? spaced.undoWith : null;
    expect(await setupStaffRuntimes(c, now()).add_post_title!.undo({ after: spacedWith, undoWith: spacedWith }, CTX)).toEqual({ ok: true, outcome: "undone" });
  });
});
