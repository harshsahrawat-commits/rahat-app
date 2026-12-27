import { createMockSupabase } from "@/lib/test-utils/supabase-mock";
import { describe, expect, it, vi } from "vitest";
import { defaultKind } from "@/lib/permissions/catalogue";
import { KIND_CODES, ticked, type KindChange } from "../changes/setup-kinds";
import type { ServerSupabase, StaffToolContext, StaffWho } from "./context";
import type { SetupClass, SetupSession } from "./setup";
import { REAL_SETUP_KIND_READS, setupKindTools, type DepartmentPlace, type KindPerson, type KindRow, type PersonAbility, type SetupKindReads } from "./setup-kinds";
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

  it("says a driver signs in to their own bus only, and gives that kind no ticks and that person no abilities", async () => {
    const withDriver = () =>
      asAdmin(reads({ kinds: vi.fn(async () => [...KINDS, kind(35, "driver")]), people: vi.fn(async () => [...PEOPLE, person(66, "Suresh Driver Test", uid(35))]) }));
    const own = expect.stringContaining("own bus only");
    expect((await run(withDriver(), "kinds_of_account", { ...READ, kind: "driver" })).output).toMatchObject({ ownBusOnly: own });
    expect((await run(withDriver(), "kinds_of_account", { ...READ, person: "Suresh" })).output).toMatchObject({ noAbilities: own });
    expect((await run(withDriver(), "change_kind_of_account", { ...KIND, do: "change", kind: "Driver", add: ["health.see"] })).output).toMatchObject({ notProposed: own });
    expect((await run(withDriver(), "change_ability", { ...ABILITY, person: "Suresh", ability: "health.see" })).output).toMatchObject({ notProposed: own });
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
    expect(() => named(asAdmin(), "change_ability").input.parse({ ...ABILITY, person: "Sunita", ability: "documents.capture" })).toThrow();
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
  const NAMES: Record<string, string> = { finance: "Finance", medical: "Medical", office: "Office", transport: "Transport", library: "Library" };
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
    accessWaits: false,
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
    expect(await read(withPlaces([place(61, "finance", { carriesAccess: false })]))).not.toHaveProperty("throughDepartments");
    const taken = withPlaces([place(61, "finance")], { abilities: vi.fn(async () => [...ABILITIES, ability(58, 61, "pay.manage", { given: false, from: "2026-10-01" })]) });
    expect((await read(taken)).throughDepartments).toEqual(["Finance would let them look after salaries, but that was taken away on their Staff page"]);
    // A take-away already in force is not offered again.
    expect((await takeAway(taken, {})).output).toMatchObject({ notProposed: expect.stringContaining("has that already") });
  });

  // Harsh, 26 December 2026: everyone in the Office handles admissions and a child leaving (migration 20261226120000).
  it("tells the admin that Omkar admits children through the Office, also once that was taken away on his Staff page", async () => {
    const read = async (r: SetupKindReads) => (await run(asAdmin(r), "kinds_of_account", { kind: null, person: "Omkar" })).output as Record<string, unknown>;
    const ADMITS = "Admits children, records a child leaving and does the rest of the office's work through";
    expect((await read(withPlaces([place(63, "office")]))).throughDepartments).toEqual([`${ADMITS} the Office`]);
    const taken = { abilities: vi.fn(async () => [...ABILITIES, ability(58, 63, "pupils.admit", { given: false, from: "2026-10-01" })]) };
    expect((await read(withPlaces([place(63, "office", { department: "Front desk" })], taken))).throughDepartments).toEqual([`${ADMITS} Front desk`]);
    // The take-away itself is read as doing nothing while he is in the Office, and as it stands once he is not.
    const line = (r: Record<string, unknown>) => (r.abilitiesNow as string[]).filter((x) => x.startsWith("Taken away: admit"));
    expect(line(await read(withPlaces([place(63, "office", { department: "Front desk" })], taken)))).toEqual([expect.stringMatching(/ \(from 1 Oct 2026; no effect while they are in Front desk\)$/)]);
    expect(line(await read(withPlaces([place(63, "office", { to: "2026-11-04" })], taken)))).toEqual([expect.stringMatching(/ \(from 1 Oct 2026\)$/)]);
    // A take-away of other work does stop him, so nothing says it has no effect.
    const other = { abilities: vi.fn(async () => [...ABILITIES, ability(58, 63, "pay.manage", { given: false, from: "2026-10-01" })]) };
    const salaries = (await read(withPlaces([place(63, "office")], other))).abilitiesNow as string[];
    expect(salaries).toContainEqual(expect.stringMatching(/^Taken away: .* \(from 1 Oct 2026\)$/));
    expect(salaries.join()).not.toContain("no effect");
  });

  it("never offers to take admitting children from Omkar while he is in the Office, and says to end his place there; before it begins, it offers it", async () => {
    const stop = (places: DepartmentPlace[], over: object = {}) => takeAway(withPlaces(places), { person: "Omkar", ability: "pupils.admit", ...over });
    const refused = {
      notProposed:
        "Omkar Office Test is in the Office, and everyone in the Office admits children and records a child leaving. To stop them, end their place in the Office on the Departments page. If you also gave them \"admit children\" as an ability of their own, end that on their Staff page too.",
    };
    const inOffice = await stop([place(63, "office")]);
    expect(inOffice.card).toBeUndefined();
    expect(inOffice.output).toEqual(refused);
    expect((await stop([place(63, "office")], { where: "classes", classes: ["Class I"] })).output).toEqual(refused);
    // From 1 October, before his place there began on 20 October: today, 5 November, it would do nothing.
    expect((await stop([place(63, "office", { from: "2026-10-20" })], { on: "2026-10-01" })).output).toEqual(refused);
    // His Office kind of account gives it too, so before his place there begins it is taken away as before.
    const offered = { proposal: { staffId: uid(63), code: "pupils.admit", given: false, scope: "school" } };
    expect((await stop([place(63, "office", { from: "2026-12-01" })])).card).toMatchObject(offered);
    expect((await stop([place(62, "office")])).card).toMatchObject(offered);
    // Still in the Office on 5 November, and out of it from 1 January: his kind of account stops giving it that day by
    // itself (migration 20261226140000), so nothing is left to take away, unless the admin also gave it by name.
    const untilDecember = [place(63, "office", { to: "2026-12-31" })];
    expect((await stop(untilDecember, { on: "2027-01-01" })).output).toEqual({
      notProposed:
        "Omkar Office Test's place in the Office ends on 31 Dec 2026, and from the day after their kind of account no longer lets them admit children or record a child leaving. So there is nothing to take away.",
    });
    expect((await stop(untilDecember, { on: "2026-12-31" })).output).toEqual(refused);
  });

  // Harsh, 26 December 2026: admissions come with being in the Office, so they end with it (migration 20261226140000).
  it("says Omkar stopped admitting children when his place in the Office ended on 4 November, offers to give it to him by name, and has nothing to take away", async () => {
    const ENDED =
      "Omkar Office Test's place in the Office ended on 4 Nov 2026, so their kind of account no longer lets them admit children or record a child leaving. If they still should, give them \"admit children\" for the whole school as an ability of their own, or put them back in the Office.";
    const ended = [place(63, "office", { to: "2026-11-04" })];
    const read = async (r: SetupKindReads) => (await run(asAdmin(r), "kinds_of_account", { kind: null, person: "Omkar" })).output as Record<string, unknown>;
    expect(await read(withPlaces(ended))).toMatchObject({ noLongerAdmits: ENDED });
    expect(await read(withPlaces([place(63, "office")]))).not.toHaveProperty("noLongerAdmits");
    expect(await read(withPlaces([]))).not.toHaveProperty("noLongerAdmits");
    // Given by name, he still admits them.
    const byName = { abilities: vi.fn(async () => [...ABILITIES, ability(58, 63, "pupils.admit", { from: "2026-10-01" })]) };
    expect(await read(withPlaces(ended, byName))).not.toHaveProperty("noLongerAdmits");
    // Given for Class I alone, or from a later day, he still admits nobody else today.
    for (const over of [{ scope: "classes" as const, classIds: [uid(11)] }, { from: "2026-12-01" }]) {
      const notNow = { abilities: vi.fn(async () => [...ABILITIES, ability(58, 63, "pupils.admit", { from: "2026-10-01", ...over })]) };
      expect(await read(withPlaces(ended, notNow)), JSON.stringify(over)).toMatchObject({ noLongerAdmits: ENDED });
    }
    // Given by name while an older take-away for the whole school stands, he admits nobody: the take-away ends first.
    const older = ability(59, 63, "pupils.admit", { from: "2026-08-01", given: false });
    const both = { abilities: vi.fn(async () => [...ABILITIES, older, ability(58, 63, "pupils.admit", { from: "2026-10-01" })]) };
    const TAKEN =
      "Omkar Office Test's place in the Office ended on 4 Nov 2026, so their kind of account no longer lets them admit children or record a child leaving. \"Admit children\" is also taken away from them for the whole school. If they still should, end that on their Staff page";
    expect(await read(withPlaces(ended, both))).toMatchObject({ noLongerAdmits: `${TAKEN}, and what they were given by name lets them again, or put them back in the Office.` });
    const takenOnly = { abilities: vi.fn(async () => [...ABILITIES, older]) };
    expect(await read(withPlaces(ended, takenOnly))).toMatchObject({ noLongerAdmits: `${TAKEN} first and give them "admit children" for the whole school as an ability of their own, or put them back in the Office.` });
    // Once he has left the school there is nothing to give back.
    const gone = { people: vi.fn(async () => PEOPLE.map((p) => (p.id === uid(63) ? { ...p, left: true } : p))) };
    const left = await read(withPlaces(ended, gone));
    expect(left).toMatchObject({ left: "They have left the school." });
    expect(left).not.toHaveProperty("noLongerAdmits");

    const give = await run(asAdmin(withPlaces(ended)), "change_ability", { ...ABILITY, do: "give", person: "Omkar", ability: "pupils.admit" });
    expect(give.card).toMatchObject({ proposal: { staffId: uid(63), code: "pupils.admit", given: true, scope: "school" } });
    // Asked on 5 November to give it from 1 November, while he was still in the Office: he lacks it now, so it is offered.
    const back = await run(asAdmin(withPlaces(ended)), "change_ability", { ...ABILITY, do: "give", person: "Omkar", ability: "pupils.admit", on: "2026-11-01" });
    expect(back.card).toMatchObject({ proposal: { staffId: uid(63), code: "pupils.admit", given: true } });
    const nothing = await takeAway(withPlaces(ended), { person: "Omkar", ability: "pupils.admit" });
    expect(nothing.card).toBeUndefined();
    expect(nothing.output).toEqual({ notProposed: `${ENDED} So there is nothing to take away.` });
    // Asked to take it away while it is taken away already, it names that take-away as well.
    expect((await takeAway(withPlaces(ended, takenOnly), { person: "Omkar", ability: "pupils.admit" })).output).toEqual({
      notProposed: `${TAKEN} first and give them "admit children" for the whole school as an ability of their own, or put them back in the Office. So there is nothing to take away.`,
    });
    // A take-away of his own from today, after his last day there, counts; one a colleague in the Office has does not.
    const since = { abilities: vi.fn(async () => [...ABILITIES, ability(59, 63, "pupils.admit", { from: "2026-11-05", given: false })]) };
    const colleagues = { abilities: vi.fn(async () => [...ABILITIES, ability(59, 62, "pupils.admit", { from: "2026-08-01", given: false })]) };
    const takenWords = `${TAKEN} first and give them "admit children" for the whole school as an ability of their own, or put them back in the Office.`;
    for (const [reads, words] of [[since, takenWords], [colleagues, ENDED]] as const) {
      expect(await read(withPlaces(ended, reads))).toMatchObject({ noLongerAdmits: words });
      expect((await takeAway(withPlaces(ended, reads), { person: "Omkar", ability: "pupils.admit" })).output).toEqual({ notProposed: `${words} So there is nothing to take away.` });
    }
    // Only of admitting children: what else his Office kind gives is still his, and is taken away as before.
    expect((await takeAway(withPlaces(ended), { person: "Omkar", ability: "health.see" })).card).toMatchObject({ proposal: { staffId: uid(63), code: "health.see", given: false } });
    const other = await takeAway(withPlaces(ended), { person: "Omkar", ability: "pay.manage" });
    expect(other.output).toEqual({ notProposed: "Omkar Office Test's kind of account, Office, doesn't give that, so there is nothing to take away." });
  });

  it("tells the admin reading Tarun that he looks after the school's buses through Transport, and offers to take that away", async () => {
    const transport = withPlaces([place(61, "transport")]);
    const read = (await run(asAdmin(transport), "kinds_of_account", { kind: null, person: "Tarun" })).output as Record<string, unknown>;
    expect(read.throughDepartments).toEqual(["Looks after the school's buses and sees every child's stop through Transport"]);
    expect((await takeAway(transport, { ability: "transport.manage" })).card).toMatchObject({ proposal: { staffId: uid(61), code: "transport.manage", given: false, through: "Transport" } });
  });

  it("never tells the admin that Tarun, in Transport, sees every child's stop at a school that does not use Rahat's transport yet, only that he will", async () => {
    const read = async (r: SetupKindReads) => (await run(asAdmin(r), "kinds_of_account", { kind: null, person: "Tarun" })).output as Record<string, unknown>;
    const waiting = place(61, "transport", { accessWaits: true });
    expect((await read(withPlaces([waiting]))).throughDepartments).toEqual([
      "Will look after the school's buses and see every child's stop through Transport once the school uses Rahat's transport, which it does not yet",
    ]);
    // Taken away on the Staff page, it is not coming either.
    const taken = withPlaces([waiting], { abilities: vi.fn(async () => [...ABILITIES, ability(58, 61, "transport.manage", { given: false, from: "2026-10-01" })]) });
    expect((await read(taken)).throughDepartments).toEqual(["Transport would let them look after the school's buses and see every child's stop, but that was taken away on their Staff page"]);
  });

  it.each([[true, false], [false, true]])("reads from the database whether the school uses Rahat's transport (%s), for a place in Transport alone", async (uses, waits) => {
    const PLACE = { staff_id: uid(61), valid_from: "2026-06-01", valid_to: null, carries_access: true };
    const db = (on: { data: boolean | null; error?: { message: string } }) =>
      createMockSupabase({
        responses: {
          "departments.select": { data: [{ id: "fin", name: "Finance", built_in_key: "finance", is_on: true }, { id: "bus", name: "Buses", built_in_key: "transport", is_on: true }] },
          "department_members.select": { data: ["fin", "bus"].map((d) => ({ ...PLACE, department_id: d })) },
          "staff.select": { data: [{ id: uid(61), joined_on: null, left_on: null }] },
          "rpc.transport_on": on,
          "rpc.library_on": { data: false },
        },
      }) as unknown as ServerSupabase;
    const places = await REAL_SETUP_KIND_READS.departmentPlaces({ ...ctxFor(ADMIN), db: db({ data: uses }) });
    expect(places.map((p) => [p.department, p.accessWaits])).toEqual([["Finance", false], ["Buses", waits]]);
    // When that cannot be read it is an error, never a guess about who sees children's stops.
    await expect(REAL_SETUP_KIND_READS.departmentPlaces({ ...ctxFor(ADMIN), db: db({ data: null, error: { message: "down" } }) })).rejects.toThrow();
  });

  it("tells the admin reading Tarun that he keeps the library through Library, and at a school that does not use Rahat's library yet only that he will", async () => {
    const read = async (r: SetupKindReads) => (await run(asAdmin(r), "kinds_of_account", { kind: null, person: "Tarun" })).output as Record<string, unknown>;
    const library = withPlaces([place(61, "library")]);
    expect((await read(library)).throughDepartments).toEqual(["Keeps the school's library and sees which books every person has through Library"]);
    expect((await takeAway(library, { ability: "library.manage" })).card).toMatchObject({ proposal: { staffId: uid(61), code: "library.manage", given: false, through: "Library" } });
    expect((await read(withPlaces([place(61, "library", { accessWaits: true })]))).throughDepartments).toEqual([
      "Will keep the school's library and see which books every person has through Library once the school uses Rahat's library, which it does not yet",
    ]);
  });

  it.each([[true, false], [false, true]])("reads from the database whether the school uses Rahat's library (%s), for a place in Library alone", async (uses, waits) => {
    const PLACE = { staff_id: uid(61), valid_from: "2026-06-01", valid_to: null, carries_access: true };
    const db = (on: { data: boolean | null; error?: { message: string } }) =>
      createMockSupabase({
        responses: {
          "departments.select": { data: [{ id: "bus", name: "Buses", built_in_key: "transport", is_on: true }, { id: "lib", name: "Books", built_in_key: "library", is_on: true }] },
          "department_members.select": { data: ["bus", "lib"].map((d) => ({ ...PLACE, department_id: d })) },
          "staff.select": { data: [{ id: uid(61), joined_on: null, left_on: null }] },
          "rpc.transport_on": { data: true },
          "rpc.library_on": on,
        },
      }) as unknown as ServerSupabase;
    const places = await REAL_SETUP_KIND_READS.departmentPlaces({ ...ctxFor(ADMIN), db: db({ data: uses }) });
    expect(places.map((p) => [p.department, p.accessWaits])).toEqual([["Buses", false], ["Books", waits]]);
    // When that cannot be read it is an error, never a guess about who sees who has which book.
    await expect(REAL_SETUP_KIND_READS.departmentPlaces({ ...ctxFor(ADMIN), db: db({ data: null, error: { message: "down" } }) })).rejects.toThrow();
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

  // Part 54's review of #1582: See salaries (pay.see) and looking after salaries (pay.manage) each show every employee's
  // payslips, so taking one away leaves the other showing them, as health.see and health.manage do above.
  const seePay = (over: Partial<PersonAbility> = {}) => ability(57, 61, "pay.see", over);
  const tarunWith = (places: DepartmentPlace[], abilities: PersonAbility[] = ABILITIES, kinds: KindRow[] = KINDS) =>
    withPlaces(places, { abilities: vi.fn(async () => abilities), kinds: vi.fn(async () => kinds) });
  // A school that ticks See salaries on its Teacher kind.
  const teachersSeePay = () => KINDS.map((k) => (k.builtInKey === "teacher" ? kind(31, "teacher", { codes: [...preset("teacher").codes, "pay.see"] }) : k));
  const onAccounts = (abilities: PersonAbility[] = ABILITIES) =>
    reads({
      kinds: vi.fn(async () => [...KINDS, kind(35, "accounts")]),
      people: vi.fn(async () => PEOPLE.map((p) => (p.id === uid(61) ? { ...p, kindId: uid(35) } : p))),
      abilities: vi.fn(async () => abilities),
    });

  it("taking away Tarun's salaries through Finance while See salaries is his own or his kind's, says he can no longer record them and that he still sees every payslip", async () => {
    const own = await takeAway(tarunWith([place(61, "finance")], [...ABILITIES, seePay()]), {});
    expect(own.card).toMatchObject({ proposal: { code: "pay.manage", given: false, through: "Finance", paySeenAlsoBy: "an ability given to them on its own" } });
    expect((await takeAway(tarunWith([place(61, "finance")], ABILITIES, teachersSeePay()), {})).card).toMatchObject({
      proposal: { code: "pay.manage", through: "Finance", paySeenAlsoBy: "their kind of account (Teacher)" },
    });
    // Looking after salaries from the Accounts kind, with See salaries of his own: the card names that too.
    const accounts = await takeAway(onAccounts([...ABILITIES, seePay()]), {});
    expect(accounts.card).toMatchObject({ proposal: { code: "pay.manage", given: false, paySeenAlsoBy: "an ability given to them on its own" } });
    expect(accounts.card!.proposal).not.toHaveProperty("through");
    // Without See salaries, or with it ended or taken away, the card says nothing more.
    for (const [why, extra] of [
      ["never given", []],
      ["ended on 31 October", [seePay({ to: "2026-10-31" })]],
      ["taken away", [seePay({ given: false })]],
    ] as const) {
      const card = (await takeAway(tarunWith([place(61, "finance")], [...ABILITIES, ...extra]), {})).card;
      expect(card, why).toMatchObject({ proposal: { code: "pay.manage", given: false, through: "Finance" } });
      expect(card!.proposal, why).not.toHaveProperty("paySeenAlsoBy");
    }
  });

  it("taking away See salaries that Tarun's kind gives, while Finance or an ability of his own lets him look after salaries, makes the card and names what still shows him every payslip", async () => {
    const seeing = { ability: "pay.see" };
    const finance = await takeAway(tarunWith([place(61, "finance")], ABILITIES, teachersSeePay()), seeing);
    expect(finance.card).toMatchObject({ proposal: { code: "pay.see", given: false, scope: "school", paidAlsoBy: "their place in Finance" } });
    expect(finance.card!.proposal).not.toHaveProperty("through");
    expect((await takeAway(tarunWith([], [...ABILITIES, ability(58, 61, "pay.manage")], teachersSeePay()), seeing)).card).toMatchObject({
      proposal: { code: "pay.see", paidAlsoBy: "an ability given to them on its own" },
    });
    // Nothing else lets him look after salaries, or Finance's is taken away for good: the card names nothing more.
    for (const [why, places, abilities] of [
      ["no place in Finance", [], ABILITIES],
      ["Finance's taken away for good", [place(61, "finance")], [...ABILITIES, ability(58, 61, "pay.manage", { given: false, from: "2026-10-01" })]],
    ] as const) {
      const card = (await takeAway(tarunWith([...places], [...abilities], teachersSeePay()), seeing)).card;
      expect(card, why).toMatchObject({ proposal: { code: "pay.see", given: false } });
      expect(card!.proposal, why).not.toHaveProperty("paidAlsoBy");
    }
  });

  it("asked to stop Tarun seeing salaries when only Finance, the Accounts kind or an ability of his own to look after them shows him every payslip, says what does and how to stop it, never that there is nothing to take away", async () => {
    const seeing = { ability: "pay.see" };
    const finance = await takeAway(tarunWith([place(61, "finance")]), seeing);
    expect(finance.card).toBeUndefined();
    expect(finance.output).toEqual({
      notProposed:
        "Their place in Finance lets Tarun Teacher Test look after salaries, which shows every employee's payslips (pay.manage), so taking away only seeing them (pay.see) would not stop it: to stop it, take away pay.manage.",
    });
    expect((await takeAway(onAccounts(), seeing)).output).toEqual({
      notProposed:
        "Their kind of account (Accounts) lets Tarun Teacher Test look after salaries, which shows every employee's payslips (pay.manage), so taking away only seeing them (pay.see) would not stop it: to stop it, take away pay.manage.",
    });
    expect((await takeAway(tarunWith([], [...ABILITIES, ability(58, 61, "pay.manage")]), seeing)).output).toEqual({
      notProposed:
        "An ability given to them on its own lets Tarun Teacher Test look after salaries, which shows every employee's payslips (pay.manage), so taking away only seeing them (pay.see) would not stop it: to stop it, end what they were given on its own (Given: look after salaries: see every employee's pay and record each month's, across the school).",
    });
    // See salaries of his own as well: the admin is told to end that too.
    expect((await takeAway(tarunWith([place(61, "finance")], [...ABILITIES, seePay()]), seeing)).output).toMatchObject({
      notProposed: expect.stringContaining("to stop it, take away pay.manage and end what they were given on its own (Given: see salaries: every employee's payslips, without recording them, across the school)."),
    });
    // His kind gives See salaries and it is already taken away, while Finance still shows him every payslip.
    const seeingTaken = await takeAway(tarunWith([place(61, "finance")], [...ABILITIES, seePay({ given: false, from: "2026-10-01" })], teachersSeePay()), seeing);
    expect(seeingTaken.output).toEqual({
      notProposed:
        "Tarun Teacher Test has that already: Taken away: see salaries: every employee's payslips, without recording them, across the school. Their place in Finance still lets Tarun Teacher Test look after salaries, which shows every employee's payslips (pay.manage): to stop it, take away pay.manage.",
    });
    // Nothing that lets him look after salaries: nothing to take away, as before.
    expect((await takeAway(tarunWith([]), seeing)).output).toMatchObject({ notProposed: expect.stringContaining("nothing to take away") });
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

  // Rahat's own Office kind does not tick seeing health information; Omkar is on it here.
  const officeKind = () => KINDS.map((k) => (k.builtInKey === "office" ? kind(32, "office") : k));
  const omkarWith = (places: DepartmentPlace[], abilities: PersonAbility[] = ABILITIES, kinds: KindRow[] = officeKind()) =>
    withPlaces(places, { kinds: vi.fn(async () => kinds), abilities: vi.fn(async () => abilities) });
  const RECORDS = (by: string) =>
    `${by} Omkar Office Test see and record children's health information (health.manage), so taking away only seeing it (health.see) would not stop it: to stop it, take away health.manage.`;
  // An ability of one's own that gives health.manage only shows health information: only Rahat's own Medical kind or a
  // place in Medical records it (schools_i_record_health(), 20261221200000; #1626's third review).
  const OWN_MANAGE = "Given: see children's health information; records it only in Medical, across the school";

  it("asked to stop Omkar seeing health information, names his place in Medical and Rahat's Medical kind as letting him record it, an ability of his own as letting him see it, and never says there is nothing to take away", async () => {
    const seeing = { person: "Omkar", ability: "health.see" };
    const inMedical = await takeAway(omkarWith([place(63, "medical")]), seeing);
    expect(inMedical.card).toBeUndefined();
    expect(inMedical.output).toEqual({ notProposed: RECORDS("Their place in Medical lets") });
    // A nurse on Rahat's own Medical kind, with no place in the department.
    const nurse = officeKind().map((k) => (k.builtInKey === "office" ? kind(32, "medical") : k));
    expect((await takeAway(omkarWith([], ABILITIES, nurse), seeing)).output).toEqual({ notProposed: RECORDS("Their kind of account (Medical) lets") });
    // Given health.manage on his own, which shows it but records nothing: ending that is what stops it.
    expect((await takeAway(omkarWith([], [...ABILITIES, ability(57, 63, "health.manage")]), seeing)).output).toEqual({
      notProposed: `An ability given to them on its own lets Omkar Office Test see children's health information (health.manage), so taking away only seeing it (health.see) would not stop it: to stop it, end what they were given on its own (${OWN_MANAGE}).`,
    });
    // Both a place and an ability of his own: the place records it, his own ability only shows it, and taking away
    // health.manage wins over both.
    expect((await takeAway(omkarWith([place(63, "medical")], [...ABILITIES, ability(57, 63, "health.manage")]), seeing)).output).toEqual({
      notProposed:
        "Their place in Medical lets Omkar Office Test see and record children's health information, and an ability given to them on its own lets them see it (health.manage), so taking away only seeing it (health.see) would not stop it: to stop it, take away health.manage.",
    });
    // Given seeing it on his own as well, the admin is told to end that too.
    const alsoGiven = await takeAway(omkarWith([place(63, "medical")], [...ABILITIES, ability(57, 63, "health.see", { scope: "classes", classIds: [uid(11)] })]), seeing);
    expect(alsoGiven.output).toMatchObject({ notProposed: expect.stringContaining("to stop it, take away health.manage and end what they were given on its own (Given: see children's health information, in Class I).") });
    // Without anything that lets him record it, there is nothing to take away, as before.
    expect((await takeAway(omkarWith([]), seeing)).output).toMatchObject({ notProposed: expect.stringContaining("nothing to take away") });
  });

  it("still names Omkar's place in Medical while what it gives is taken away only until 30 November, only in Class I, only from 1 December, or only from Sunita, and not once it is taken away for good", async () => {
    const seeing = { person: "Omkar", ability: "health.see" };
    const medicalTaken = (who: number, over: Partial<PersonAbility>) =>
      omkarWith([place(63, "medical")], [...ABILITIES, ability(58, who, "health.manage", { given: false, from: "2026-10-01", ...over })]);
    for (const [why, r] of [
      ["taken away only until 30 November", medicalTaken(63, { to: "2026-11-30" })],
      ["taken away only in Class I", medicalTaken(63, { scope: "classes", classIds: [uid(11)] })],
      ["taken away only from 1 December", medicalTaken(63, { from: "2026-12-01" })],
      ["Sunita's take-away, not his", medicalTaken(62, {})],
    ] as const) {
      expect((await takeAway(r, seeing)).output, why).toEqual({ notProposed: RECORDS("Their place in Medical lets") });
    }
    expect((await takeAway(medicalTaken(63, {}), seeing)).output).toMatchObject({ notProposed: expect.stringContaining("nothing to take away") });
  });

  it("asked to take away Sunita's seeing health information while she is in Medical, makes the card and says her place in Medical still lets her see and record it", async () => {
    const out = await takeAway(withPlaces([place(62, "medical")]), { person: "Sunita", ability: "health.see" });
    expect(out.card).toMatchObject({ proposal: { code: "health.see", given: false, scope: "school", managedAlsoBy: "their place in Medical" } });
    expect(out.card!.proposal).not.toHaveProperty("seenAlsoBy");
    // What Medical gives already taken away for good where she asks, the card has nothing more to say.
    const medicalTaken = (over: Partial<PersonAbility>) =>
      withPlaces([place(62, "medical")], { abilities: vi.fn(async () => [...ABILITIES, ability(58, 62, "health.manage", { given: false, from: "2026-10-01", ...over })]) });
    for (const [why, r, ask] of [
      ["taken away for the whole school", medicalTaken({}), {}],
      ["taken away in Class I, asked in Class I", medicalTaken({ scope: "classes", classIds: [uid(11)] }), { where: "classes", classes: ["Class I"] }],
      ["taken away in Class IV, asked in 4-A", medicalTaken({ scope: "classes", classIds: [uid(14)] }), { where: "section", section: "4-A" }],
    ] as const) {
      const card = (await takeAway(r, { person: "Sunita", ability: "health.see", ...ask })).card;
      expect(card, why).toMatchObject({ proposal: { code: "health.see", given: false } });
      expect(card!.proposal, why).not.toHaveProperty("managedAlsoBy");
    }
    // Taken away in Class I only, a card for the whole school, or for Class I and Class II, still names the place.
    for (const ask of [{}, { where: "classes", classes: ["Class I", "Class II"] }]) {
      const partly = await takeAway(medicalTaken({ scope: "classes", classIds: [uid(11)] }), { person: "Sunita", ability: "health.see", ...ask });
      expect(partly.card, JSON.stringify(ask)).toMatchObject({ proposal: { managedAlsoBy: "their place in Medical" } });
    }
  });

  it("gives Omkar seeing health information while he is in Medical, with nothing said of Medical on the card", async () => {
    const out = await run(asAdmin(omkarWith([place(63, "medical")])), "change_ability", { ...ABILITY, do: "give", person: "Omkar", ability: "health.see" });
    expect(out.card).toMatchObject({ tool: "give_ability", proposal: { code: "health.see", given: true } });
    expect(out.card!.proposal).not.toHaveProperty("managedAlsoBy");
  });

  it("taking away what Medical gives from Sunita names her kind, Teacher, and her own ability as what still lets her see health information, never whose; from Omkar, nothing", async () => {
    const medical = (who: number, abilities: PersonAbility[], kinds: KindRow[] = KINDS) =>
      withPlaces([place(who, "medical")], { abilities: vi.fn(async () => abilities), kinds: vi.fn(async () => kinds) });
    const noOwn = ABILITIES.filter((x) => x.code !== "health.see");
    const manage = (person: string) => ({ person, ability: "health.manage" });
    const sunita = await takeAway(medical(62, noOwn), manage("Sunita"));
    expect(sunita.card).toMatchObject({ proposal: { code: "health.manage", given: false, through: "Medical", seenAlsoBy: "their kind of account (Teacher)" } });
    // ABILITIES gives her seeing it across the school on her own too.
    expect((await takeAway(medical(62, ABILITIES), manage("Sunita"))).card).toMatchObject({
      proposal: { seenAlsoBy: "their kind of account (Teacher) and an ability given to them on its own" },
    });
    // Her seeing it taken away for good, nothing else lets her see it.
    const seeingTaken = await takeAway(medical(62, [...noOwn, ability(58, 62, "health.see", { given: false, from: "2026-10-01" })]), manage("Sunita"));
    expect(seeingTaken.card!.proposal).not.toHaveProperty("seenAlsoBy");
    // Omkar's Office kind does not give it; an ability of his own does while it runs, for any Classes, never once it has
    // ended or when it is a take-away.
    const omkar = (abilities: PersonAbility[]) => takeAway(medical(63, abilities, officeKind()), manage("Omkar"));
    const none = await omkar(ABILITIES);
    expect(none.card).toMatchObject({ proposal: { code: "health.manage", through: "Medical" } });
    expect(none.card!.proposal).not.toHaveProperty("seenAlsoBy");
    expect((await omkar([...ABILITIES, ability(57, 63, "health.see", { scope: "classes", classIds: [uid(12)] })])).card).toMatchObject({
      proposal: { seenAlsoBy: "an ability given to them on its own" },
    });
    for (const [why, x] of [
      ["ended on 31 October", ability(57, 63, "health.see", { to: "2026-10-31" })],
      ["a take-away, not a gift", ability(57, 63, "health.see", { given: false })],
    ] as const) {
      expect((await omkar([...ABILITIES, x])).card!.proposal, why).not.toHaveProperty("seenAlsoBy");
    }
  });

  it("asked again to stop Sunita seeing health information already taken away, says her place in Medical still lets her see and record it, and how to stop that", async () => {
    const seeingTaken = ability(58, 62, "health.see", { given: false, from: "2026-10-01" });
    const out = await takeAway(withPlaces([place(62, "medical")], { abilities: vi.fn(async () => [...ABILITIES, seeingTaken]) }), { person: "Sunita", ability: "health.see" });
    expect(out.card).toBeUndefined();
    expect(out.output).toEqual({
      notProposed:
        "Sunita Teacher Test has that already: Taken away: see children's health information, across the school. Their place in Medical still lets Sunita Teacher Test see and record children's health information (health.manage): to stop it, take away health.manage.",
    });
    // What Medical gives taken away for good as well, nothing else shows it, and the answer is only that she has that.
    const both = withPlaces([place(62, "medical")], { abilities: vi.fn(async () => [...ABILITIES, seeingTaken, ability(59, 62, "health.manage", { given: false, from: "2026-10-01" })]) });
    expect((await takeAway(both, { person: "Sunita", ability: "health.see" })).output).toEqual({
      notProposed: "Sunita Teacher Test has that already: Taken away: see children's health information, across the school.",
    });
  });

  it("taking away Sunita's seeing health information while a school's own kind or an ability of her own gives health.manage, says on the card that it shows it, never that it records it", async () => {
    // A school's own kind, Nurse aide, that ticks both: it records nothing, as only Rahat's Medical kind or a place does.
    const aide = KINDS.map((k) => (k.builtInKey === "teacher" ? kind(31, null, { name: "Nurse aide", codes: ["health.see", "health.manage"] }) : k));
    const byKind = await takeAway(withPlaces([], { kinds: vi.fn(async () => aide) }), { person: "Sunita", ability: "health.see" });
    expect(byKind.card).toMatchObject({ proposal: { code: "health.see", given: false, managedSeenBy: "their kind of account (Nurse aide)" } });
    expect(byKind.card!.proposal).not.toHaveProperty("managedAlsoBy");
    // Her Teacher kind gives seeing it; health.manage given on her own only shows it.
    const byOwn = await takeAway(withPlaces([], { abilities: vi.fn(async () => [...ABILITIES, ability(57, 62, "health.manage")]) }), { person: "Sunita", ability: "health.see" });
    expect(byOwn.card).toMatchObject({ proposal: { code: "health.see", given: false, managedSeenBy: "an ability given to them on its own" } });
    expect(byOwn.card!.proposal).not.toHaveProperty("managedAlsoBy");
    // With a place in Medical too, the place is named as recording it and her own ability as showing it.
    const both = await takeAway(withPlaces([place(62, "medical")], { abilities: vi.fn(async () => [...ABILITIES, ability(57, 62, "health.manage")]) }), { person: "Sunita", ability: "health.see" });
    expect(both.card).toMatchObject({ proposal: { managedAlsoBy: "their place in Medical", managedSeenBy: "an ability given to them on its own" } });
  });

  it("names an ability of Omkar's own that runs until 31 March by its last day, whether he is asked about seeing health information or about health.manage, and never sends the admin in a circle", async () => {
    const seeing = { person: "Omkar", ability: "health.see" };
    const lasts = (words: string) => `what they were given on its own (${words}) holds until its last day, 31 Mar 2027, unless it is taken away from an earlier day on their page under Staff`;
    // Given health.manage on his own until 31 March: stopping him seeing it names that ability and its last day.
    const manageUntil = omkarWith([], [...ABILITIES, ability(57, 63, "health.manage", { to: "2027-03-31" })]);
    expect((await takeAway(manageUntil, seeing)).output).toEqual({
      notProposed: `An ability given to them on its own lets Omkar Office Test see children's health information (health.manage), so taking away only seeing it (health.see) would not stop it: ${lasts(OWN_MANAGE)}.`,
    });
    // Asked then about health.manage, the same ability, never "nothing to take away" with no word of it.
    expect((await takeAway(manageUntil, { person: "Omkar", ability: "health.manage" })).output).toEqual({
      notProposed: `Omkar Office Test's kind of account, Office, doesn't give that, so there is nothing to take away: ${lasts(OWN_MANAGE)}.`,
    });
    // In Medical, and given seeing it on his own until 31 March: both are named.
    const seeUntil = omkarWith([place(63, "medical")], [...ABILITIES, ability(57, 63, "health.see", { to: "2027-03-31" })]);
    expect((await takeAway(seeUntil, seeing)).output).toEqual({
      notProposed: `Their place in Medical lets Omkar Office Test see and record children's health information (health.manage), so taking away only seeing it (health.see) would not stop it: to stop it, take away health.manage; ${lasts("Given: see children's health information, across the school")}.`,
    });
    // One that ended on 31 October is no longer named.
    expect((await takeAway(omkarWith([], [...ABILITIES, ability(57, 63, "health.manage", { to: "2026-10-31" })]), seeing)).output).toMatchObject({
      notProposed: expect.stringContaining("nothing to take away."),
    });
  });
});

describe("someone whose last day is still ahead has not left, to the Rahat bar (#1632)", () => {
  it.each([
    ["no last day", null, false],
    ["a last day still ahead", "2026-12-31", false],
    ["a last day that is today", "2026-11-05", false],
    ["a last day that has passed", "2026-11-04", true],
  ])("with %s", async (_, left_on, left) => {
    const db = createMockSupabase({ responses: { "staff.select": { data: [{ id: "s1", full_name: "Tarun", user_id: "u", kind_id: null, left_on }] } } });
    const people = await REAL_SETUP_KIND_READS.people({ ...ctxFor({ admin: true } as unknown as StaffWho), db: db as unknown as ServerSupabase });
    expect(people[0]!.left).toBe(left);
  });
});

describe("Rahat's answer about an ability for 3-A of 2026-27, once 2027-28 is started (#1741)", () => {
  /** Sunita (teacher) was given "See health" for 3-A of 2026-27, read as the real reads read it. */
  const about = async (today: string, over: { valid_from?: string; valid_to?: string | null } = {}) => {
    const db = createMockSupabase({
      responses: {
        "staff_abilities.select": { data: [{ id: uid(51), staff_id: uid(62), code: "health.see", given: true, scope: "section", class_level_ids: null, section_id: uid(44), valid_from: "2026-06-01", valid_to: null, ...over }] },
        "sections.select": { data: [{ id: uid(44), session_id: "y26" }] },
        "academic_sessions.select": {
          data: [
            { id: "y26", name: "2026-27", starts_on: "2026-04-01", ends_on: "2027-03-31" },
            { id: "y27", name: "2027-28", starts_on: "2027-04-01", ends_on: "2028-03-31" },
          ],
        },
        "schools.select": { data: { current_session_id: "y27" } },
      },
    });
    const ctx = { ...ctxFor(ADMIN), today, db: db as unknown as ServerSupabase };
    return setupKindTools(ctx, reads({ abilities: REAL_SETUP_KIND_READS.abilities }));
  };
  const listed = async (tools: Awaited<ReturnType<typeof about>>) => (await run(tools, "kinds_of_account", { ...READ, person: "Sunita" })).output as Record<string, string[]>;
  const end = async (tools: Awaited<ReturnType<typeof about>>, on: string) => run(tools, "change_ability", { ...ABILITY, do: "end", person: "Sunita", ability: "health.see", on });

  it("says it ran until 31 March 2027, never that Sunita (teacher) still holds it, and offers no end for it", async () => {
    const tools = await about("2027-04-05");
    const out = await listed(tools);
    expect(out.abilitiesNow).toEqual([]);
    expect(out.abilitiesEarlier).toEqual([expect.stringContaining("(1 Jun 2026 to 31 Mar 2027)")]);
    expect((await end(tools, "2027-04-05")).output).toMatchObject({ notProposed: expect.stringContaining("no ability to") });
  });

  it("with 2027-28 started early, says 31 March on 28 March, and can still end it sooner", async () => {
    const tools = await about("2027-03-28");
    expect((await listed(tools)).abilitiesNow).toEqual([expect.stringContaining("(1 Jun 2026 to 31 Mar 2027)")]);
    expect((await end(tools, "2027-03-29")).card).toMatchObject({ tool: "end_ability", proposal: { on: "2027-03-29" } });
    expect((await listed(await about("2027-03-28", { valid_to: "2027-06-30" }))).abilitiesNow).toEqual([expect.stringContaining("to 31 Mar 2027)")]);
  });

  it("says one to begin on 5 April 2027 ended with 2026-27, and never lists it as held", async () => {
    const out = await listed(await about("2027-03-28", { valid_from: "2027-04-05" }));
    expect(out.abilitiesNow).toEqual([]);
    expect(out.abilitiesEarlier).toEqual([expect.stringContaining("(ended with 2026-27)")]);
  });
});
