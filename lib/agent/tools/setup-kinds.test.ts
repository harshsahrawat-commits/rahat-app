import { describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { KIND_CODES, ticked, type KindChange } from "../changes/setup-kinds";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import type { SetupClass, SetupSession } from "./setup";
import { setupKindTools, type DepartmentPlace, type KindPerson, type KindRow, type PersonAbility, type SetupKindReads } from "./setup-kinds";
import type { TeachSection } from "./setup-teaching";
import type { AnyRahatTool } from "./shape";

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

const ADMIN: StaffWho = { admin: true, codes: ["setup.school"] };
const TEACHER: StaffWho = { admin: false, codes: ["attendance.take"] };
const ctxFor = (who: StaffWho): StaffToolContext => ({ db: {} as ServerSupabase, userId: "user-sharma", schoolId: uid(1), slug: "dev-school", today: "2026-11-05", sections: async () => [], who });

const NOW: SetupSession = { id: uid(26), name: "2026-27", startsOn: "2026-04-01", endsOn: "2027-03-31", current: true, terms: [], hasSections: true, hasSubjects: true };
const SECTIONS: TeachSection[] = [
  { id: uid(41), label: "4-A", classId: uid(14), className: "Class IV" },
  { id: uid(43), label: "8-A", classId: uid(18), className: "Class VIII" },
];
const CLASSES: SetupClass[] = [
  { id: uid(11), name: "Class I", shortName: "1", standardLevel: 1 },
  { id: uid(12), name: "Class II", shortName: "2", standardLevel: 2 },
  { id: uid(14), name: "Class IV", shortName: "4", standardLevel: 4 },
];
const preset = (key: string) => defaultKind(key)!;
const kind = (n: number, key: string | null, over: Partial<KindRow> = {}): KindRow => ({
  id: uid(n),
  name: key ? preset(key).name : "",
  description: key ? preset(key).description : "",
  codes: key ? [...preset(key).codes] : [],
  reach: key ? preset(key).reach : "school",
  builtInKey: key,
  noSignIn: key ? preset(key).noSignIn === true : false,
  retired: false,
  ...over,
});
const KINDS: KindRow[] = [
  kind(30, "admin"),
  kind(31, "teacher"),
  kind(32, "office", { codes: [...preset("office").codes, "health.see"] }),
  kind(33, "support"),
  kind(34, null, { name: "Bus conductor", description: "Rides the school bus.", codes: ["pupils.family"], retired: true }),
];
const person = (n: number, name: string, kindId: string | null, over: Partial<KindPerson> = {}): KindPerson => ({ id: uid(n), name, kindId, signsIn: true, left: false, ...over });
const PEOPLE: KindPerson[] = [
  person(60, "Anita Admin Test", uid(30)),
  person(61, "Tarun Teacher Test", uid(31)),
  person(62, "Sunita Teacher Test", uid(31)),
  person(63, "Omkar Office Test", uid(32)),
  person(64, "Ramesh Guard Test", uid(33), { signsIn: false }),
  person(65, "Old Teacher Test", uid(31), { left: true }),
];
const ability = (n: number, staff: number, code: string, over: Partial<PersonAbility> = {}): PersonAbility => ({
  id: uid(n),
  staffId: uid(staff),
  code,
  given: true,
  scope: "school",
  classIds: null,
  sectionId: null,
  from: "2026-04-01",
  to: null,
  ...over,
});
const ABILITIES: PersonAbility[] = [
  ability(51, 62, "health.see"),
  ability(52, 61, "attendance.mark", { given: false, scope: "section", sectionId: uid(43) }),
  ability(53, 61, "pupils.family", { from: "2025-04-01", to: "2026-03-31", scope: "classes", classIds: [uid(11), uid(12)] }),
  ability(54, 62, "reports.issue", { from: "2026-10-01" }),
];

function reads(over: Partial<SetupKindReads> = {}): SetupKindReads {
  return {
    sessions: vi.fn(async () => [NOW]),
    classes: vi.fn(async () => CLASSES),
    sections: vi.fn(async () => SECTIONS),
    kinds: vi.fn(async () => KINDS),
    people: vi.fn(async () => PEOPLE),
    abilities: vi.fn(async () => ABILITIES),
    departmentPlaces: vi.fn(async () => []),
    ...over,
  };
}

const named = (tools: AnyRahatTool[], name: string) => tools.find((t) => t.name === name)!;
const run = (tools: AnyRahatTool[], name: string, input: unknown) => named(tools, name).run(named(tools, name).input.parse(input), undefined);
const asAdmin = (r: SetupKindReads = reads()) => setupKindTools(ctxFor(ADMIN), r);

const READ = { kind: null, person: null };
const KIND = { do: "add", kind: null, name: null, description: null, reach: null, can: null, add: null, remove: null };
const ABILITY = { do: "give", person: null, ability: null, where: null, classes: null, section: null, on: null };

describe("Rahat's School set-up, kinds of account and abilities", () => {
  it("is the admin's: anyone else gets no card", async () => {
    const tools = setupKindTools(ctxFor(TEACHER), reads());
    for (const [name, input] of [
      ["kinds_of_account", READ],
      ["change_kind_of_account", { ...KIND, name: "Bus conductor", description: "Rides the bus." }],
      ["change_ability", { ...ABILITY, person: "Sunita", ability: "health.see" }],
    ] as const) {
      const out = await run(tools, name, input);
      expect(out.card, name).toBeUndefined();
      expect(out.output, name).toMatchObject({ notForThisPerson: expect.stringContaining("admin") });
    }
  });

  it("reads the kinds as the Staff page holds them, one kind with its people, and one person's abilities", async () => {
    const all = (await run(asAdmin(), "kinds_of_account", READ)).output as { kinds: Record<string, unknown>[]; catalogue: string[] };
    expect(all.kinds.map((k) => k.name)).toEqual(["Admin", "Teacher", "Office", "Support, no access", "Bus conductor"]);
    expect(all.kinds[0]).toMatchObject({ fixed: expect.stringContaining("cannot be changed") });
    expect(all.kinds[1]).toMatchObject({ people: 2, rahats: "One of Rahat's defaults", reach: expect.stringContaining("in their care") });
    expect(all.kinds[2]).toMatchObject({ people: 1, rahats: "One of Rahat's defaults, changed from Rahat's ticks", canDo: expect.arrayContaining(["See children's health information"]) });
    expect(all.kinds[3]).toMatchObject({ noSignIn: expect.any(String) });
    expect(all.kinds[4]).toMatchObject({ retired: expect.any(String), schoolsOwn: true });
    expect(all.catalogue).toHaveLength(KIND_CODES.length);
    expect(all.catalogue.some((c) => c.startsWith("setup.manage"))).toBe(false);

    expect((await run(asAdmin(), "kinds_of_account", { ...READ, kind: "teacher" })).output).toMatchObject({ name: "Teacher", peopleOnIt: ["Tarun Teacher Test", "Sunita Teacher Test"] });
    expect((await run(asAdmin(), "kinds_of_account", { ...READ, person: "Tarun" })).output).toMatchObject({
      person: "Tarun Teacher Test",
      kind: { name: "Teacher" },
      // Audit F-046: the tick reads registers and opens none to mark.
      abilitiesNow: ["Taken away: read any Section's attendance register, in 8-A (from 1 Apr 2026)"],
      abilitiesEarlier: ["Given: see a child's family: parents' names, phone numbers and emails, in Class I and Class II (1 Apr 2025 to 31 Mar 2026)"],
    });
    expect((await run(asAdmin(), "kinds_of_account", { ...READ, person: "Ramesh" })).output).toMatchObject({ noAbilities: expect.stringContaining("never signs in") });
  });

  it("proposes a new kind with the ticks the admin named, and makes no model call for it", async () => {
    const out = await run(asAdmin(), "change_kind_of_account", { ...KIND, name: "Transport in-charge", description: "Plans the bus routes and calls parents when a bus is late.", can: ["pupils.family", "attendance.see"] });
    expect(out.card).toMatchObject({ tool: "make_kind", title: "Add the kind of account Transport in-charge", cannotUndo: false, proposal: { name: "Transport in-charge", reach: "school", schoolId: uid(1) } });
    expect(ticked((out.card!.proposal as { ticks: { code: string; on: boolean }[] }).ticks)).toEqual(["pupils.family", "attendance.see"]);
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, name: "Transport", description: null })).output).toMatchObject({ notProposed: expect.stringContaining("what a person of this kind does") });
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, name: "bus  Conductor", description: "Rides." })).output).toMatchObject({ notProposed: expect.stringContaining("retired: use it again") });
    // School set-up and managing staff are not even a code the bar can name.
    expect(() => named(asAdmin(), "change_kind_of_account").input.parse({ ...KIND, name: "Deputy", description: "Helps.", can: ["setup.manage"] })).toThrow();
  });

  it("changes a kind on what it has, and refuses the Admin's, a no-change and ticks for a kind with no sign-in", async () => {
    const out = await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "change", kind: "office", add: ["remarks.write"], remove: ["health.see"] });
    expect(out.card).toMatchObject({ tool: "change_kind", title: "Change the kind of account Office", proposal: { kindId: uid(32), holders: 1, noSignIn: false } });
    const p = out.card!.proposal as KindChange;
    expect(ticked(p.ticks)).toContain("remarks.write");
    expect(ticked(p.ticks)).not.toContain("health.see");
    expect(p.before.codes).toContain("health.see");

    const renamed = await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "change", kind: "Teacher", name: "Class teacher", reach: "school" });
    expect(renamed.card?.proposal).toMatchObject({ name: "Class teacher", reach: "school", before: { name: "Teacher", reach: "own" } });

    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "change", kind: "Admin", add: ["health.see"] })).output).toMatchObject({ notProposed: expect.stringContaining("Admin kind is fixed") });
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "change", kind: "Office", add: ["health.see"] })).output).toMatchObject({ notProposed: "That is how Office is already." });
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "change", kind: "Support", add: ["health.see"] })).output).toMatchObject({ notProposed: expect.stringContaining("never sign in") });
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "change", kind: "Teacher", name: "Office" })).output).toMatchObject({ notProposed: "The school already has a kind called Office." });
  });

  it("puts one of Rahat's kinds back to its default, retires a kind and uses one again", async () => {
    const back = await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "back_to_default", kind: "Office" });
    expect(back.card).toMatchObject({ tool: "reset_kind", title: "Put Office back to Rahat's default", proposal: { kindId: uid(32), reach: "school" } });
    expect((back.card!.proposal as { codes: string[] }).codes).not.toContain("health.see");
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "back_to_default", kind: "Teacher" })).output).toMatchObject({ notProposed: "Teacher has Rahat's default ticks already." });
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "back_to_default", kind: "Bus conductor" })).output).toMatchObject({ notProposed: expect.stringContaining("school's own kind") });

    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "retire", kind: "Office" })).card).toMatchObject({ tool: "kind_in_use", title: "Retire the kind Office", proposal: { inUse: false, holders: 1 } });
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "use_again", kind: "Bus conductor" })).card).toMatchObject({ tool: "kind_in_use", title: "Use the kind Bus conductor again", proposal: { inUse: true } });
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "retire", kind: "Bus conductor" })).output).toMatchObject({ notProposed: "Bus conductor is retired already." });
    expect((await run(asAdmin(), "change_kind_of_account", { ...KIND, do: "retire", kind: "Admin" })).output).toMatchObject({ notProposed: expect.stringContaining("fixed") });
  });

  it("gives one person an ability, for the school, some Classes or one Section, from a day", async () => {
    const health = await run(asAdmin(), "change_ability", { ...ABILITY, person: "Tarun", ability: "health.see", on: "2026-11-09" });
    expect(health.card).toMatchObject({ tool: "give_ability", title: "Give Tarun Teacher Test an ability", cannotUndo: true, proposal: { staffId: uid(61), code: "health.see", given: true, scope: "school", from: "2026-11-09" } });
    const classes = await run(asAdmin(), "change_ability", { ...ABILITY, person: "Sunita", ability: "pupils.admit", classes: ["Class I", "class ii"] });
    expect(classes.card?.proposal).toMatchObject({ scope: "classes", classIds: [uid(11), uid(12)], classNames: ["Class I", "Class II"], from: "2026-11-05" });
    const section = await run(asAdmin(), "change_ability", { ...ABILITY, do: "take_away", person: "Sunita", ability: "remarks.write", section: "4a" });
    expect(section.card).toMatchObject({ title: "Take an ability away from Sunita Teacher Test", proposal: { given: false, scope: "section", sectionId: uid(41), section: "4-A" } });
  });

  it("gives no ability for the whole school when a Class or Section is named, and ends none held for other Classes", async () => {
    const card = async (input: object, r?: Parameters<typeof asAdmin>[0]) => (await run(asAdmin(r), "change_ability", { ...ABILITY, person: "Sunita", ability: "pupils.admit", ...input })).card;
    expect(await card({ where: "school", classes: ["Class I"] })).toBeUndefined();
    expect(await card({ where: "school", section: "4-A" })).toBeUndefined();
    const both = await run(asAdmin(), "change_ability", { ...ABILITY, person: "Sunita", ability: "pupils.admit", where: "section", section: "4-A", classes: ["Class I"] });
    expect(both.output).toEqual({ notProposed: 'With where "section", Class I would be left out: ask the admin where it applies.' });
    const held = reads({ abilities: vi.fn(async () => [ability(59, 62, "pupils.admit", { scope: "classes", classIds: [uid(11), uid(12)] })]) });
    expect(await card({ do: "end", classes: ["Class IV"] }, held)).toBeUndefined();
    expect(await card({ do: "end", classes: ["Class II", "Class I"] }, held)).toMatchObject({ tool: "end_ability", proposal: { abilityId: uid(59) } });
    expect(await card({ do: "end" }, held)).toMatchObject({ tool: "end_ability" });
  });

  it("refuses an ability for the admin, someone who never signs in, one their kind already gives everyone, one it doesn't give, or one they have", async () => {
    const said = async (input: object) => (await run(asAdmin(), "change_ability", { ...ABILITY, ...input })).output;
    expect(await said({ person: "Anita", ability: "health.see" })).toMatchObject({ notProposed: expect.stringContaining("abilities are for other staff") });
    expect(await said({ person: "Ramesh", ability: "health.see" })).toMatchObject({ notProposed: expect.stringContaining("never signs in") });
    expect(await said({ person: "Omkar", ability: "health.see" })).toMatchObject({ notProposed: expect.stringContaining("already lets them") });
    // The Teacher kind gives health information for the children in their care: that one can be taken away.
    expect((await run(asAdmin(), "change_ability", { ...ABILITY, do: "take_away", person: "Sunita", ability: "health.see" })).card).toMatchObject({ tool: "give_ability", proposal: { given: false } });
    expect(await said({ do: "take_away", person: "Sunita", ability: "pupils.admit" })).toMatchObject({ notProposed: "Sunita Teacher Test's kind of account, Teacher, doesn't give that, so there is nothing to take away." });
    expect(await said({ do: "take_away", person: "Sunita", ability: "reports.issue" })).toMatchObject({ notProposed: expect.stringContaining("end that instead") });
    expect(await said({ person: "Sunita", ability: "health.see" })).toMatchObject({ notProposed: expect.stringContaining("has that already") });
    expect(await said({ person: "Old Teacher", ability: "health.see" })).toMatchObject({ notProposed: "Old Teacher Test has left the school." });
    expect(await said({ person: "Sunita", ability: null })).toMatchObject({ notFound: "Ask the admin which ability." });
    expect(await said({ person: "Sunita", ability: "health.see", section: "9-Z" })).toMatchObject({ notFound: expect.stringContaining("9-Z") });
    // A feature not built is not an ability the bar can name.
    expect(() => named(asAdmin(), "change_ability").input.parse({ ...ABILITY, person: "Sunita", ability: "transport.manage" })).toThrow();
  });

  it("ends one of a person's abilities on its last day", async () => {
    const out = await run(asAdmin(), "change_ability", { ...ABILITY, do: "end", person: "Sunita", ability: "health.see", on: "2026-11-30" });
    expect(out.card).toMatchObject({
      tool: "end_ability",
      title: "End an ability of Sunita Teacher Test",
      cannotUndo: true,
      proposal: { abilityId: uid(51), what: "Given: see children's health information, across the school", from: "2026-04-01", on: "2026-11-30" },
    });
    expect((await run(asAdmin(), "change_ability", { ...ABILITY, do: "end", person: "Sunita", ability: "remarks.write" })).output).toMatchObject({ notProposed: expect.stringContaining("no ability to") });
    expect((await run(asAdmin(), "change_ability", { ...ABILITY, do: "end", person: "Sunita", ability: "health.see", on: "2026-03-01" })).output).toMatchObject({ notProposed: expect.stringContaining("can't be before") });
  });
});

describe("taking away salaries or health information that Finance or Medical gives (#967)", () => {
  const NAMES: Record<string, string> = { finance: "Finance", medical: "Medical", office: "Office" };
  const place = (staff: number, key: string, over: Partial<DepartmentPlace> = {}): DepartmentPlace => ({
    staffId: uid(staff),
    department: NAMES[key] ?? key,
    key,
    isOn: true,
    carriesAccess: true,
    from: "2026-06-01",
    to: null,
    joinedOn: null,
    leftOn: null,
    ...over,
  });
  const withPlaces = (places: DepartmentPlace[], over: Partial<SetupKindReads> = {}) => reads({ departmentPlaces: vi.fn(async () => places), ...over });
  const takeAway = async (r: SetupKindReads, input: object) => run(asAdmin(r), "change_ability", { ...ABILITY, do: "take_away", person: "Tarun", ability: "pay.manage", ...input });
  const NOTHING = "Tarun Teacher Test's kind of account, Teacher, doesn't give that, so there is nothing to take away.";

  it("offers to take away Tarun's salaries while his place in Finance gives them", async () => {
    const out = await takeAway(withPlaces([place(61, "finance")]), {});
    expect(out.card).toMatchObject({
      tool: "give_ability",
      title: "Take an ability away from Tarun Teacher Test",
      proposal: { staffId: uid(61), code: "pay.manage", given: false, scope: "school", from: "2026-11-05", through: "Finance" },
    });
  });

  it("offers to take away Sunita's health information while her place in Medical gives it, but not salaries, which Medical doesn't give", async () => {
    const medical = withPlaces([place(62, "medical")]);
    expect((await takeAway(medical, { person: "Sunita", ability: "health.manage" })).card).toMatchObject({ proposal: { staffId: uid(62), code: "health.manage", given: false } });
    expect((await takeAway(medical, { person: "Sunita" })).output).toMatchObject({ notProposed: expect.stringContaining("nothing to take away") });
  });

  it("still finds nothing to take away when Tarun's place gives no salaries: unticked, Finance switched off, ended, in the Office, or someone else's", async () => {
    for (const [why, places] of [
      ["unticked by the admin", [place(61, "finance", { carriesAccess: false })]],
      ["Finance switched off", [place(61, "finance", { isOn: false })]],
      ["ended yesterday", [place(61, "finance", { to: "2026-11-04" })]],
      ["ended on the day he left the school", [place(61, "finance", { leftOn: "2026-11-04" })]],
      ["a place in the Office", [place(61, "office")]],
      ["Sunita's place in Finance", [place(62, "finance")]],
    ] as const) {
      const out = await takeAway(withPlaces([...places]), {});
      expect(out.card, why).toBeUndefined();
      expect(out.output, why).toEqual({ notProposed: NOTHING });
    }
  });

  it("takes away salaries Tarun's place in Finance gives only from 1 December, or once he joins, from the day the admin names, so it holds when the place begins", async () => {
    const fromDecember = withPlaces([place(61, "finance", { from: "2026-12-01" })]);
    expect((await takeAway(fromDecember, {})).card).toMatchObject({ proposal: { code: "pay.manage", given: false, from: "2026-11-05", through: "Finance" } });
    expect((await takeAway(fromDecember, { on: "2026-12-10" })).card).toMatchObject({ proposal: { from: "2026-12-10" } });
    expect((await takeAway(withPlaces([place(61, "finance", { joinedOn: "2026-11-20" })]), {})).card).toMatchObject({ proposal: { from: "2026-11-05" } });
    // A place whose last day is before the day named gives nothing from then on.
    expect((await takeAway(withPlaces([place(61, "finance", { to: "2026-11-30" })]), { on: "2026-12-01" })).output).toEqual({ notProposed: NOTHING });
  });

  it("names Tarun's kind on the card, not Finance, when his kind of account gives salaries as well", async () => {
    const accounts = reads({
      kinds: vi.fn(async () => [...KINDS, kind(35, "accounts")]),
      people: vi.fn(async () => PEOPLE.map((p) => (p.id === uid(61) ? { ...p, kindId: uid(35) } : p))),
      departmentPlaces: vi.fn(async () => [place(61, "finance")]),
    });
    const out = await takeAway(accounts, {});
    expect(out.card).toMatchObject({ proposal: { code: "pay.manage", given: false } });
    expect(out.card!.proposal).not.toHaveProperty("through");
  });

  it("tells the admin reading Tarun that he looks after salaries through Finance, by the school's own name for it, and when the Staff page took it away", async () => {
    const read = async (r: SetupKindReads, who = "Tarun") => (await run(asAdmin(r), "kinds_of_account", { kind: null, person: who })).output as Record<string, unknown>;
    expect((await read(withPlaces([place(61, "finance", { department: "Accounts office" })]))).throughDepartments).toEqual(["Looks after salaries through Accounts office"]);
    expect((await read(withPlaces([place(62, "medical")]), "Sunita")).throughDepartments).toEqual(["Sees and records health information through Medical"]);
    expect(await read(withPlaces([place(61, "finance", { carriesAccess: false }), place(61, "office")]))).not.toHaveProperty("throughDepartments");
    const taken = withPlaces([place(61, "finance")], { abilities: vi.fn(async () => [...ABILITIES, ability(58, 61, "pay.manage", { given: false, from: "2026-10-01" })]) });
    expect((await read(taken)).throughDepartments).toEqual(["Finance would let them look after salaries, but that was taken away on their Staff page"]);
    // A take-away already in force is not offered again.
    expect((await takeAway(taken, {})).output).toMatchObject({ notProposed: expect.stringContaining("has that already") });
  });

  it("tells the admin only of Tarun's own place in Finance that gives salaries today, and calls it taken away only by a take-away for the whole school that has begun", async () => {
    const read = async (r: SetupKindReads) => (await run(asAdmin(r), "kinds_of_account", { kind: null, person: "Tarun" })).output as Record<string, unknown>;
    const LOOKS = ["Looks after salaries through Finance"];
    // Sunita's place in Finance is hers, not Tarun's.
    expect(await read(withPlaces([place(62, "finance")]))).not.toHaveProperty("throughDepartments");
    // A place that begins on 1 December gives nothing on 5 November.
    expect(await read(withPlaces([place(61, "finance", { from: "2026-12-01" })]))).not.toHaveProperty("throughDepartments");
    const takenWhen = (over: Partial<PersonAbility>) =>
      withPlaces([place(61, "finance")], { abilities: vi.fn(async () => [...ABILITIES, ability(58, 61, "pay.manage", { given: false, from: "2026-10-01", ...over })]) });
    // Taken away in Class I only, Finance still gives salaries for the whole school.
    expect((await read(takenWhen({ scope: "classes", classIds: [uid(11)] }))).throughDepartments).toEqual(LOOKS);
    // Taken away from 1 December, Finance still gives them on 5 November.
    expect((await read(takenWhen({ from: "2026-12-01" }))).throughDepartments).toEqual(LOOKS);
  });

  it("says nothing of a place in Finance or Medical for Anita, the admin, or for Ramesh, who never signs in", async () => {
    const read = async (r: SetupKindReads, who: string) => (await run(asAdmin(r), "kinds_of_account", { kind: null, person: who })).output as Record<string, unknown>;
    const anita = await read(withPlaces([place(60, "medical"), place(60, "finance")]), "Anita");
    expect(anita).not.toHaveProperty("throughDepartments");
    expect(anita.noAbilities).toBe("The Admin's account does what the Admin kind gives; abilities are for other staff.");
    const ramesh = await read(withPlaces([place(64, "finance")]), "Ramesh");
    expect(ramesh).not.toHaveProperty("throughDepartments");
    expect(ramesh.noAbilities).toBe("Ramesh Guard Test never signs in, so there is nothing to give or take away.");
  });

  it("asked to stop Omkar seeing health information, points the admin to what his place in Medical gives and never says there is nothing to take away", async () => {
    // Rahat's own Office kind does not tick seeing health information.
    const office = (places: DepartmentPlace[], abilities: PersonAbility[] = ABILITIES) =>
      withPlaces(places, { kinds: vi.fn(async () => KINDS.map((k) => (k.builtInKey === "office" ? kind(32, "office") : k))), abilities: vi.fn(async () => abilities) });
    const out = await takeAway(office([place(63, "medical")]), { person: "Omkar", ability: "health.see" });
    expect(out.card).toBeUndefined();
    expect(out.output).toEqual({
      notProposed:
        "Omkar Office Test's place in Medical lets them see and record every child's health information, and taking away seeing it would not stop that. To stop it, take away what Medical gives instead: health.manage.",
    });
    // Given seeing it on their own as well, the admin is told to end that too.
    const alsoGiven = await takeAway(office([place(63, "medical")], [...ABILITIES, ability(57, 63, "health.see", { scope: "classes", classIds: [uid(11)] })]), { person: "Omkar", ability: "health.see" });
    expect(alsoGiven.output).toMatchObject({ notProposed: expect.stringContaining("They were also given seeing it on its own, in Class I: end that too.") });
    // Without the place, the answer is as before.
    expect((await takeAway(office([]), { person: "Omkar", ability: "health.see" })).output).toMatchObject({ notProposed: expect.stringContaining("nothing to take away") });
  });

  it("asked to take away Sunita's seeing health information while she is in Medical, asks which of the two ways she sees it, and makes no card", async () => {
    const out = await takeAway(withPlaces([place(62, "medical")]), { person: "Sunita", ability: "health.see" });
    expect(out.card).toBeUndefined();
    expect(out.output).toEqual({
      notProposed:
        "Sunita Teacher Test sees children's health information two ways: their kind of account, Teacher, for the children in their care, and their place in Medical, which lets them see and record every child's. Taking away one leaves the other: ask the admin whether to take away what Medical gives (health.manage), what their kind gives (health.see), or both.",
    });
    // Once what Medical gives is taken away for the whole school, seeing it is taken away from her kind as before.
    const medicalTaken = withPlaces([place(62, "medical")], { abilities: vi.fn(async () => [...ABILITIES, ability(58, 62, "health.manage", { given: false, from: "2026-10-01" })]) });
    expect((await takeAway(medicalTaken, { person: "Sunita", ability: "health.see" })).card).toMatchObject({ proposal: { code: "health.see", given: false } });
  });

  it("taking away what Medical gives from Sunita, a teacher, says she still sees the health information of the children in her care; from Omkar, nothing stays", async () => {
    const noOwn = ABILITIES.filter((x) => x.code !== "health.see");
    const sunita = await takeAway(withPlaces([place(62, "medical")], { abilities: vi.fn(async () => noOwn) }), { person: "Sunita", ability: "health.manage" });
    expect(sunita.card).toMatchObject({
      proposal: { code: "health.manage", given: false, through: "Medical", stillSees: { everyChild: false, how: "the health information of the children in their care, which their kind of account, Teacher, gives" } },
    });
    // Given seeing it across the school on her own, she still sees every child's.
    const given = await takeAway(withPlaces([place(62, "medical")]), { person: "Sunita", ability: "health.manage" });
    expect(given.card).toMatchObject({ proposal: { stillSees: { everyChild: true, how: "every child's health information, which they were given on its own" } } });
    const omkar = await takeAway(
      withPlaces([place(63, "medical")], { kinds: vi.fn(async () => KINDS.map((k) => (k.builtInKey === "office" ? kind(32, "office") : k))) }),
      { person: "Omkar", ability: "health.manage" },
    );
    expect(omkar.card).toMatchObject({ proposal: { code: "health.manage", through: "Medical" } });
    expect(omkar.card!.proposal).not.toHaveProperty("stillSees");
  });
});
