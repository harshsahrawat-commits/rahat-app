// What the Departments page says a place in a department lets a person see,
// school by school: Transport's buses and Library's books are said to wait where
// the school does not use Rahat's transport or library yet (transport_on(),
// library_on()), Finance's and Medical's never.
import { describe, expect, it } from "vitest";
import { createMockSupabase, type MockResponses } from "@/lib/test-utils/supabase-mock";
import { departmentsCopy } from "./copy";
import { readDepartmentsPage } from "./read";

const DEPARTMENTS = [
  { id: "fin", built_in_key: "finance", name: "Finance", purpose: "", is_on: true, work_goes_to: null, sort_order: 2 },
  { id: "bus", built_in_key: "transport", name: "Buses", purpose: "", is_on: true, work_goes_to: null, sort_order: 7 },
  { id: "own", built_in_key: null, name: "Transport help", purpose: "", is_on: true, work_goes_to: null, sort_order: 20 },
];
const PLACE = { valid_from: "2026-12-01", valid_to: null, is_head: false, head_from: null, head_to: null, carries_access: true };

/** The page of a school where Mr Dev is in every department and the Staff page took transport away from him. */
const page = (over: MockResponses) =>
  readDepartmentsPage(
    createMockSupabase({
      user: { id: "admin" },
      responses: {
        "departments.select": { data: DEPARTMENTS },
        "department_members.select": { data: DEPARTMENTS.map((d) => ({ id: `${d.id}-dev`, department_id: d.id, staff_id: "dev", ...PLACE })) },
        "department_jobs.select": { data: [] },
        "department_member_jobs.select": { data: [] },
        "staff.select": { data: [{ id: "dev", full_name: "Mr Dev", email: null, kind_id: "teacher", joined_on: null, left_on: null }] },
        "staff_kinds.select": { data: [{ id: "teacher", no_sign_in: false }] },
        "subjects.select": { data: [] },
        "rpc.subject_department_staff": { data: [] },
        "staff_abilities.select": { data: [{ staff_id: "dev", code: "transport.manage" }] },
        "rpc.transport_on": { data: true },
        "rpc.library_on": { data: false },
        ...over,
      },
    }) as never,
    "school",
    "2026-12-22",
  );
const accessOf = async (over: MockResponses) => Object.fromEntries((await page(over)).departments.map((d) => [d.name, d.accessWaits ? `${d.access} later` : d.access]));

describe("what a place in a department lets a person see, on the Departments page", () => {
  it("is the buses in Transport where the school uses Rahat's transport, whatever the school calls the department, and nothing in one of its own", async () => {
    expect(await accessOf({})).toEqual({ Finance: "pay.manage", Buses: "transport.manage", "Transport help": null });
  });

  it("is the buses in Transport later, at a school that does not use Rahat's transport yet, so the admin is told before the day and can untick it", async () => {
    const off = { "rpc.transport_on": { data: false } };
    expect(await accessOf(off)).toEqual({ Finance: "pay.manage", Buses: "transport.manage later", "Transport help": null });
    expect((await page(off)).departments.find((d) => d.name === "Buses")!.members[0]!.accessTaken).toBe(true);
  });

  it("says when the Staff page took the buses away from a person in Transport, and before he is put in it", async () => {
    const { departments, staff } = await page({});
    expect(departments.map((d) => [d.name, d.members[0]!.accessTaken])).toEqual([["Finance", false], ["Buses", true], ["Transport help", false]]);
    expect(staff).toMatchObject([{ id: "dev", name: "Mr Dev", signsIn: true, takenAway: ["transport.manage"] }]);
  });

  it("shows a driver as someone who signs in to their own bus only, so never to the department's work", async () => {
    const { departments, staff } = await page({ "staff_kinds.select": { data: [{ id: "teacher", no_sign_in: true, built_in_key: "driver" }] } });
    expect(departments[1]!.members[0]).toMatchObject({ signsIn: false, ownBus: true });
    expect(staff[0]).toMatchObject({ signsIn: false, ownBus: true });
  });

  it("shows its error when Rahat cannot read whether the school uses transport, never a department that looks to give nothing", async () => {
    await expect(page({ "rpc.transport_on": { data: null, error: { message: "down" } } })).rejects.toThrow();
  });

  it("says, once the admin ticks or unticks bus lists for Mr Dev, what he sees now, or what he will see once the school uses Rahat's transport", () => {
    const { accessOn, accessOff } = departmentsCopy().member;
    expect(accessOn("Mr Dev", "Buses", "transport.manage", false)).toBe("Mr Dev sees bus lists through Buses again.");
    expect(accessOn("Mr Dev", "Buses", "transport.manage", true)).toBe("Mr Dev will see bus lists through Buses once the school uses Rahat's transport.");
    expect(accessOff("Mr Dev", "Buses", "transport.manage", false)).toBe("Mr Dev no longer sees bus lists through Buses. They still get its work.");
    expect(accessOff("Mr Dev", "Buses", "transport.manage", true)).toBe("Mr Dev won't see bus lists through Buses once the school uses Rahat's transport. They still get its work.");
  });

  it("is the library's books in Library where the school uses Rahat's library, and later where it does not yet", async () => {
    const LIBRARY = { id: "lib", built_in_key: "library", name: "Books", purpose: "", is_on: true, work_goes_to: null, sort_order: 6 };
    const at = (data: boolean) => ({ "departments.select": { data: [...DEPARTMENTS, LIBRARY] }, "rpc.library_on": { data } });
    // Each waits for its own: Transport's buses are not held up by the library, nor the other way round.
    expect(await accessOf(at(true))).toMatchObject({ Buses: "transport.manage", Books: "library.manage" });
    expect(await accessOf(at(false))).toMatchObject({ Buses: "transport.manage", Books: "library.manage later" });
    expect(await accessOf({ ...at(true), "rpc.transport_on": { data: false } })).toMatchObject({ Buses: "transport.manage later", Books: "library.manage" });
    await expect(page({ ...at(true), "rpc.library_on": { data: null, error: { message: "down" } } })).rejects.toThrow();
  });

  it("says, before Mr Dev joins Library and once the admin ticks him again, that it starts when the school uses Rahat's library", () => {
    const { member, add } = departmentsCopy();
    expect(member.accessOn("Mr Dev", "Library", "library.manage", true)).toBe("Mr Dev will see library books through Library once the school uses Rahat's library.");
    expect(add.accessNote("Mr Dev", "Library", "library.manage", true, true)).toBe("Once the school uses Rahat's library, being in Library lets Mr Dev keep the library: give, renew and take back its books.");
  });
});

// Harsh, 26 December 2026: a person is in only one of the Office, Finance, HR and IT, and a teacher in none of them.
describe("what the Departments page knows of a person before they are put in the Office, Finance, HR or IT", () => {
  const FOUR = [
    { id: "off", built_in_key: "office", name: "Office", purpose: "", is_on: true, work_goes_to: null, sort_order: 1 },
    ...DEPARTMENTS,
    { id: "med", built_in_key: "medical", name: "Medical", purpose: "", is_on: true, work_goes_to: null, sort_order: 9 },
  ];
  const at = (staff_id: string, department_id: string, valid_from: string, valid_to: string | null) => ({ ...PLACE, id: `${department_id}-${staff_id}-${valid_from}`, staff_id, department_id, valid_from, valid_to });

  it("is Mrs Gupta's own places in the four, ended ones too, never one in Medical, and each person's kind of account", async () => {
    const { staff } = await page({
      "departments.select": { data: FOUR },
      "department_members.select": {
        data: [at("gupta", "fin", "2026-12-20", null), at("gupta", "off", "2026-06-01", "2026-12-18"), at("gupta", "med", "2026-06-01", null), at("dev", "med", "2026-06-01", null)],
      },
      "staff.select": {
        data: [
          { id: "gupta", full_name: "Mrs Gupta", email: null, role: "office", kind_id: "clerk", joined_on: null, left_on: null },
          { id: "dev", full_name: "Mr Dev", email: null, role: "teacher", kind_id: "teacher", joined_on: null, left_on: null },
        ],
      },
    });
    expect(staff.map((s) => [s.name, s.role, s.operations])).toEqual([
      ["Mr Dev", "teacher", []],
      [
        "Mrs Gupta",
        "office",
        [
          { departmentId: "off", name: "Office", key: "office", from: "2026-06-01", to: "2026-12-18" },
          { departmentId: "fin", name: "Finance", key: "finance", from: "2026-12-20", to: null },
        ],
      ],
    ]);
  });

  it("says under the picker what to do about Mrs Gupta's place in the Office: end one that runs, remove one that has not begun, and start the day after one with a last day", () => {
    const say = (from: string, to: string | null) => departmentsCopy().add.inAnother("Mrs Gupta", { name: "Office", key: "office", from, to }, "2026-12-22");
    expect(say("2026-06-01", null)).toMatch(/End that place first, then put them in this one from the day after\.$/);
    expect(say("2027-01-01", null)).toMatch(/^Mrs Gupta is to be in the Office from 1 January 2027, .* Remove that place first\.$/);
    expect(say("2026-06-01", "2026-12-18")).toMatch(/^Mrs Gupta has a place in the Office up to 18 December 2026, .* Put them in this one from the day after\.$/);
  });
});
