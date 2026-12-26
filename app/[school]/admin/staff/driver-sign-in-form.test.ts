// @vitest-environment happy-dom
//
// The two forms with which the admin gives Ramesh (driver of Bus 4) his
// sign-in, changes it or takes it away: Add person and Edit on the Staff page,
// drawn and pressed, reading what each one saves (#1886's review). What the
// save then does is tested in app/actions/setup-staff.test.ts.

import { act, createElement, type ReactElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEFAULT_TERMS } from "@/lib/terms";
import { staffCopy } from "./copy";
import type { KindOption } from "./options";

const { addStaffMember, updateStaffMember } = vi.hoisted(() => ({ addStaffMember: vi.fn(), updateStaffMember: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: () => {} }) }));
vi.mock("@/app/actions/setup-staff", () => ({ addStaffMember, updateStaffMember, removeStaffMember: vi.fn(), signOutEverywhere: vi.fn() }));
vi.mock("@/app/actions/setup-staff-roles", () => ({ recordWhatTheyDo: vi.fn() }));
vi.mock("@/app/actions/leaving-notice", () => ({ confirmLeavingNotice: vi.fn() }));
vi.mock("./LeavingPreview", () => ({ default: () => null }));

import AddPersonForm from "./AddPersonForm";
import StaffManager, { type StaffView } from "./StaffManager";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const kind = (id: string, name: string, builtInKey: string, noSignIn: boolean): KindOption => ({ id, name, builtInKey, noSignIn, active: true });
const KINDS = [kind("k-teacher", "Teacher", "teacher", false), kind("k-driver", "Driver", "driver", true), kind("k-support", "Support", "support", true)];
const FIELDS = staffCopy(DEFAULT_TERMS).fields;

let root: Root;
let page: HTMLElement;
beforeEach(() => {
  vi.clearAllMocks();
  addStaffMember.mockResolvedValue({ ok: true, id: "s1", signIn: "created", emailed: true });
  updateStaffMember.mockResolvedValue({ ok: true, id: "s1", backWords: null });
  page = document.body.appendChild(document.createElement("div"));
  root = createRoot(page);
});
afterEach(async () => {
  await act(async () => root.unmount());
  page.remove();
});

const draw = (what: ReactElement) => act(async () => root.render(what));
/** The box under a label's first words; the email box is there or it is not. */
const box = (label: string) => {
  const found = [...page.querySelectorAll("label")].find((l) => l.textContent?.startsWith(label));
  return found ? (document.getElementById(found.htmlFor) as HTMLInputElement | HTMLSelectElement) : null;
};
const fill = (label: string, value: string) =>
  act(async () => {
    const at = box(label)!;
    const proto = at instanceof HTMLSelectElement ? HTMLSelectElement.prototype : HTMLInputElement.prototype;
    Object.getOwnPropertyDescriptor(proto, "value")!.set!.call(at, value);
    at.dispatchEvent(new Event(at instanceof HTMLSelectElement ? "change" : "input", { bubbles: true }));
  });
const save = () => act(async () => page.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true })));

describe("Edit on the Staff page, for Ramesh (driver)", () => {
  const ramesh = (busEmail: string | null): StaffView => ({
    id: "s1", name: "Ramesh", signIn: busEmail !== null, busEmail, kindId: "k-driver", kindName: "Driver", designationId: null, designationName: null, joinedOn: "2026-04-01", leftOn: null, does: null,
  });
  const list = (person: StaffView) =>
    draw(createElement(StaffManager, { school: "dev-school", terms: DEFAULT_TERMS, staff: [person], kinds: KINDS, designations: [], noticeRule: { days: 30, today: "2026-12-26" } }));
  const edit = async (person: StaffView) => {
    await list(person);
    await act(async () => page.querySelector<HTMLButtonElement>('button[aria-label="Edit Ramesh"]')!.click());
  };
  const saved = () => updateStaffMember.mock.calls[0]![2];

  it("with no sign-in yet, an address typed in his email box is sent with the save", async () => {
    await edit(ramesh(null));
    expect(box(FIELDS.email)!.value).toBe("");
    await fill(FIELDS.email, "ramesh@mail.test");
    await save();
    expect(updateStaffMember).toHaveBeenCalledExactlyOnceWith("dev-school", "s1", expect.objectContaining({ kindId: "k-driver", email: "ramesh@mail.test" }));
  });

  it("the box shows the address he signs in with, and emptied it is sent empty, which takes his sign-in away", async () => {
    await edit(ramesh("ramesh@mail.test"));
    expect(box(FIELDS.email)!.value).toBe("ramesh@mail.test");
    await fill(FIELDS.email, "");
    await save();
    expect(saved().email).toBe("");
  });

  it("only his joining day changed, no address is sent: one he has meanwhile changed himself is not put back, though the page behind the open form has read it", async () => {
    await edit(ramesh("ramesh@mail.test"));
    await fill(FIELDS.joinedOn, "2026-05-01");
    await list(ramesh("ramesh.new@mail.test"));
    await save();
    expect(saved()).toMatchObject({ name: "Ramesh", joinedOn: "2026-05-01" });
    expect(saved()).not.toHaveProperty("email");
  });

  it("moved to Support, who have no sign-in, has no email box", async () => {
    await edit(ramesh(null));
    await fill(FIELDS.kind, "k-support");
    expect(box(FIELDS.email)).toBeNull();
    await save();
    expect(saved()).not.toHaveProperty("email");
  });
});

describe("Add person, for Ramesh (driver)", () => {
  const add = async (email: string | null) => {
    await draw(createElement(AddPersonForm, { school: "dev-school", terms: DEFAULT_TERMS, kinds: KINDS, titles: [], duties: [], roles: { classes: [], allClasses: [], classTeachers: [] } as never }));
    await fill(FIELDS.kind, "k-driver");
    await fill(FIELDS.name, "Ramesh");
    if (email !== null) await fill(FIELDS.email, email);
    await save();
  };

  it("the address typed is sent, so he is given his sign-in", async () => {
    await add("ramesh@mail.test");
    expect(addStaffMember).toHaveBeenCalledExactlyOnceWith("dev-school", expect.objectContaining({ name: "Ramesh", kindId: "k-driver", email: "ramesh@mail.test" }));
  });

  it("he can be added before the school has his address", async () => {
    await add(null);
    expect(addStaffMember).toHaveBeenCalledExactlyOnceWith("dev-school", expect.objectContaining({ name: "Ramesh", kindId: "k-driver", email: "" }));
  });
});
