import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import { setupStaffTools, type SetupKind, type SetupPerson, type SetupStaffReads, type SetupTitle } from "./setup-staff";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const PRINCIPAL: StaffWho = { admin: false, codes: ["pupils.admit"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: uid(1), slug: "dev-school", today: "2026-11-05", sections: async () => [], who });

const KINDS: SetupKind[] = [
  { id: uid(31), name: "Teacher", status: "active", noSignIn: false },
  { id: uid(32), name: "Support", status: "active", noSignIn: true },
  { id: uid(33), name: "Office", status: "active", noSignIn: false },
  { id: uid(34), name: "Old kind", status: "retired", noSignIn: false },
];
const TITLES: SetupTitle[] = [
  { id: uid(41), name: "PGT", kindId: uid(31), archived: false },
  { id: uid(42), name: "Librarian", kindId: null, archived: false },
  { id: uid(43), name: "Clerk", kindId: uid(33), archived: true },
];
const STAFF: SetupPerson[] = [
  { id: uid(51), name: "Tarun Teacher Test", email: "teacher@dev-school.test", kindId: uid(31), designationId: uid(41), joinedOn: "2023-04-01", leftOn: null, hasSignIn: true },
  { id: uid(52), name: "Mohan Lal", email: null, kindId: uid(32), designationId: null, joinedOn: null, leftOn: null, hasSignIn: false },
];

function reads(over: Partial<SetupStaffReads> = {}): SetupStaffReads {
  return { staff: vi.fn(async () => STAFF), kinds: vi.fn(async () => KINDS), titles: vi.fn(async () => TITLES), ...over };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupStaffReads = reads()) => setupStaffTools(ctxFor(ADMIN), r);

const ASK = { do: "add", person: null, name: null, email: null, kind: null, postTitle: null, joinedOn: null, leftOn: null };
const TITLE = { do: "add", title: null, name: null };

describe("Rahat's School set-up for staff and post titles", () => {
  it("is the admin's: anyone else gets no card", async () => {
    const tools = setupStaffTools(ctxFor(PRINCIPAL), reads());
    for (const [name, input] of [
      ["school_staff", { person: null }],
      ["change_staff", { ...ASK, name: "Ravi Kumar", kind: "Teacher", email: "ravi@school.test" }],
      ["change_post_title", { ...TITLE, name: "Lab assistant" }],
    ] as const) {
      const out = await run(tools, name, input);
      expect(out.card, name).toBeUndefined();
      expect(out.output, name).toMatchObject({ notForThisPerson: expect.stringContaining("admin") });
    }
  });

  it("reads the staff, their kinds of account and post titles", async () => {
    const out = await run(asAdmin(), "school_staff", { person: null });
    expect(out.output).toEqual({
      staff: [
        { name: "Tarun Teacher Test", kind: "Teacher", postTitle: "PGT", joined: "1 Apr 2023" },
        { name: "Mohan Lal", kind: "Support", postTitle: "none", noSignIn: true },
      ],
      kindsOfAccount: ["Teacher", "Support (no sign-in)", "Office"],
      postTitles: ["PGT", "Librarian", "Clerk (no longer used)"],
    });
    expect((await run(asAdmin(), "school_staff", { person: "tarun teacher test" })).output).toMatchObject({ name: "Tarun Teacher Test", email: "teacher@dev-school.test" });
    expect((await run(asAdmin(), "school_staff", { person: "Tarun" })).output).toEqual({ notFound: 'No one on the staff is called exactly "Tarun".', closest: ["Tarun Teacher Test"] });
  });

  it("proposes a new member of staff, with no Undo once a sign-in is emailed", async () => {
    const out = await run(asAdmin(), "change_staff", { ...ASK, name: "Ravi Kumar", kind: "teacher", email: "Ravi@School.test", postTitle: "PGT", joinedOn: "2026-11-01" });
    expect(out.card).toMatchObject({
      tool: "add_staff_member",
      title: "Add Ravi Kumar to the staff",
      cannotUndo: true,
      proposal: { name: "Ravi Kumar", email: "ravi@school.test", kindId: uid(31), noSignIn: false, designationId: uid(41), designation: "PGT", joinedOn: "2026-11-01" },
    });
    // A guard on record has no sign-in, and can be taken away again.
    const guard = await run(asAdmin(), "change_staff", { ...ASK, name: "Raju", kind: "Support", email: "raju@school.test" });
    expect(guard.card).toMatchObject({ cannotUndo: false, proposal: { email: null, noSignIn: true } });
  });

  it("adds Ramesh (driver) with his email, which opens his own bus only, or without one until the school has it", async () => {
    const withDriver = reads({ kinds: vi.fn(async () => [...KINDS, { id: uid(35), name: "Driver", status: "active", noSignIn: true, ownBus: true as const }]) });
    const add = (email: string | null) => run(asAdmin(withDriver), "change_staff", { ...ASK, name: "Ramesh Test", kind: "driver", email });
    expect((await add("Ramesh@School.test")).card).toMatchObject({ cannotUndo: true, proposal: { email: "ramesh@school.test", noSignIn: false, ownBus: true } });
    expect((await add(null)).card).toMatchObject({ cannotUndo: false, proposal: { email: null, noSignIn: true, ownBus: true } });
    expect((await add("ramesh at school")).line).toBe("Email not right");
    expect((await run(asAdmin(withDriver), "school_staff", { person: null })).output).toMatchObject({ kindsOfAccount: expect.arrayContaining(["Driver (signs in to their own bus only)"]) });
  });

  it("asks or refuses before a card when the person can't be added", async () => {
    const add = (over: object) => run(asAdmin(), "change_staff", { ...ASK, name: "Ravi Kumar", kind: "Teacher", email: "ravi@school.test", ...over });
    expect((await add({ kind: null })).line).toBe("Name and kind?");
    expect((await add({ kind: "Old kind" })).line).toBe("Which kind?");
    expect((await add({ email: null })).line).toBe("Which email?");
    expect((await add({ email: "ravi at school" })).line).toBe("Email not right");
    expect((await add({ email: "TEACHER@dev-school.test" })).line).toBe("Already staff");
    expect((await add({ kind: "Office", postTitle: "PGT" })).line).toBe("Title of another kind");
    expect((await add({ kind: "Office", postTitle: "Clerk" })).line).toBe("Title not used");
    expect((await add({ postTitle: "Librarian" })).card?.proposal).toMatchObject({ designation: "Librarian" });
  });

  it("moves a driver who signs in to no kind that would end it: that is done on the person's page; one with no sign-in yet, or a driver made a marshal, gets a card", async () => {
    const kinds = vi.fn(async () => [...KINDS, { id: uid(35), name: "Driver", status: "active" as const, noSignIn: true, ownBus: true as const }, { id: uid(36), name: "Marshal", status: "active" as const, noSignIn: true, ownBus: true as const }]);
    const ramesh = (hasSignIn: boolean) => reads({ kinds, staff: vi.fn(async () => [{ ...(await reads().staff(null as never))[1]!, id: uid(59), name: "Ramesh Kumar", kindId: uid(35), hasSignIn }]) });
    const to = (hasSignIn: boolean, kind: string) => run(asAdmin(ramesh(hasSignIn)), "change_staff", { ...ASK, do: "edit", person: "Ramesh Kumar", kind });
    const refused = await to(true, "Support");
    expect(refused.line).toBe("Sign-in differs");
    expect(refused.card).toBeUndefined();
    expect(refused.output).toMatchObject({ notProposed: expect.stringContaining("change Ramesh Kumar's kind on their page") });
    expect((await to(false, "Support")).card).toMatchObject({ proposal: { kind: "Support" } });
    expect((await to(true, "Marshal")).card).toMatchObject({ proposal: { kind: "Marshal" } });
  });

  it("proposes a change to a person, from how they are now", async () => {
    const out = await run(asAdmin(), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", postTitle: "none", leftOn: "2027-03-31" });
    expect(out.card).toMatchObject({
      tool: "edit_staff_member",
      title: "Change Tarun Teacher Test's details",
      cannotUndo: false,
      proposal: {
        staffId: uid(51),
        before: { name: "Tarun Teacher Test", kindId: uid(31), designationId: uid(41), designation: "PGT", leftOn: null },
        designationId: null,
        designation: null,
        leftOn: "2027-03-31",
      },
    });
    // A PGT title doesn't go with the Office kind; a sign-in kind doesn't swap with one without.
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", kind: "Office" })).line).toBe("Title of another kind");
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", kind: "Support" })).line).toBe("Sign-in differs");
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", kind: "Office", postTitle: "none" })).card).toMatchObject({ proposal: { kind: "Office", designationId: null } });
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", leftOn: "2020-01-01" })).line).toBe("Nothing to change");
    // "none" clears a day; null leaves it as it is.
    const left: SetupPerson[] = [{ ...STAFF[0], leftOn: "2026-03-31" }, STAFF[1]];
    const back = await run(asAdmin(reads({ staff: vi.fn(async () => left) })), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", leftOn: "none" });
    expect(back.card).toMatchObject({ proposal: { leftOn: null, joinedOn: "2023-04-01", before: { leftOn: "2026-03-31" } } });
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", joinedOn: "none" })).card).toMatchObject({ proposal: { joinedOn: null, leftOn: null } });
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", leftOn: "none" })).line).toBe("Nothing to change");
    // A name with extra spaces is put on the card as the page saves it.
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "edit", person: "Tarun Teacher Test", name: "Tarun  Teacher Test", leftOn: "2027-03-31" })).card).toMatchObject({ proposal: { name: "Tarun Teacher Test" } });
  });

  it("signs out or removes a person, with no Undo", async () => {
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "sign_out", person: "Tarun Teacher Test" })).card).toMatchObject({ tool: "sign_out_everywhere", cannotUndo: true });
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "sign_out", person: "Mohan Lal" })).line).toBe("No sign-in");
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "remove", person: "Mohan Lal" })).card).toMatchObject({ tool: "remove_staff_member", cannotUndo: true, proposal: { staffId: uid(52), name: "Mohan Lal" } });
    expect((await run(asAdmin(), "change_staff", { ...ASK, do: "remove", person: null })).line).toBe("Who?");
  });

  it("proposes each step on the post titles", async () => {
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, name: "Lab assistant" })).card).toMatchObject({ tool: "add_post_title", proposal: { name: "Lab assistant" } });
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, name: "clerk" })).line).toBe("Already there");
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, name: " Lab  assistant " })).card).toMatchObject({ proposal: { name: "Lab assistant" } });
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, do: "rename", title: "PGT", name: "PGT (Senior)" })).card).toMatchObject({ tool: "rename_post_title", proposal: { before: "PGT", name: "PGT (Senior)" } });
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, do: "rename", title: "PGT", name: "librarian" })).line).toBe("Already there");
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, do: "stop", title: "Librarian" })).card).toMatchObject({ tool: "stop_post_title", cannotUndo: false });
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, do: "stop", title: "Clerk" })).line).toBe("Already stopped");
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, do: "restore", title: "Clerk" })).card).toMatchObject({ tool: "restore_post_title" });
    // Someone holds PGT: it stays. Nobody holds Librarian: removed, with no Undo.
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, do: "remove", title: "PGT" })).line).toBe("Someone holds it");
    expect((await run(asAdmin(), "change_post_title", { ...TITLE, do: "remove", title: "Librarian" })).card).toMatchObject({ tool: "remove_post_title", cannotUndo: true });
  });
});
