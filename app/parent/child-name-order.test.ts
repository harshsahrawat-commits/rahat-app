// @vitest-environment happy-dom
//
// The child's page reads the record again after a name change, and two reads
// can answer out of order on a slow line: the heading keeps the newest (#1768).

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const { fetchChild } = vi.hoisted(() => ({ fetchChild: vi.fn() }));
vi.mock("./parent-api", () => ({ fetchChild, fetchAttendanceRules: vi.fn(() => new Promise(() => {})) }));
vi.mock("./FamilyGate", () => ({ useFamily: () => ({ children: [] }) }));
vi.mock("./ParentLists", () => ({ useParentLists: () => ({ lists: null }) }));
// The page's sections are not what is tested; the details column is a button that says the name changed, with the
// name the save answered with when it answered with one.
const { saved } = vi.hoisted(() => ({ saved: { name: undefined as string | undefined } }));
vi.mock("./DetailsSection", () => ({ default: ({ onNameChanged }: { onNameChanged: (name?: string) => void }) => createElement("button", { onClick: () => onNameChanged(saved.name) }, "Name changed") }));
vi.mock("./AskTheSchool", () => ({ default: () => null }));
vi.mock("./AttendanceSection", () => ({ default: () => null }));
vi.mock("./BusSection", () => ({ default: () => null }));
vi.mock("./ConsentAnswer", () => ({ default: () => null }));
vi.mock("./LeaveSection", () => ({ default: () => null }));
vi.mock("./EarlyCollectionSection", () => ({ default: () => null }));
vi.mock("./GroupsSection", () => ({ default: () => null }));
vi.mock("./DocumentsSection", () => ({ default: () => null }));
vi.mock("./CertificatesSection", () => ({ default: () => null }));
vi.mock("./LeavingSection", () => ({ default: () => null }));
vi.mock("./RemarksSection", () => ({ default: () => null }));
vi.mock("./MedicalRoomSection", () => ({ default: () => null }));
vi.mock("./ResultsSection", () => ({ default: () => null }));
vi.mock("./HomeworkSection", () => ({ default: () => null }));
vi.mock("./FamilyLists", () => ({ default: () => null }));
vi.mock("@/components/app/ScrollToHash", () => ({ default: () => null }));

import ChildDashboard from "./ChildDashboard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

const record = (fullName: string) => ({ ok: true, value: { fullName, schoolId: "school-dev" } });

describe("the name in the child page's heading", () => {
  it("stays the name saved last when the read after the first change answers after the read after the second", async () => {
    fetchChild.mockResolvedValueOnce(record("Aarav Kumar"));
    const page = document.body.appendChild(document.createElement("div"));
    const root = createRoot(page);
    await act(async () => root.render(createElement(ChildDashboard, { studentId: "stu-aarav" })));

    const answers: ((name: string) => void)[] = [];
    fetchChild.mockImplementation(() => new Promise((resolve) => answers.push((name) => resolve(record(name)))));
    const change = () => act(async () => page.querySelector("button")!.click());
    await change();
    await change();
    await act(async () => answers[1]("Aarav Dev Kumar"));
    await act(async () => answers[0]("Aarav D Kumar"));

    expect(page.querySelector("h1")!.textContent).toBe("Aarav Dev Kumar");
    await act(async () => root.unmount());
    page.remove();
  });

  it("is the name the save answered with at once, and stays it when the read after fails (#1768)", async () => {
    fetchChild.mockReset();
    fetchChild.mockResolvedValueOnce(record("Aarav Kumar"));
    const page = document.body.appendChild(document.createElement("div"));
    const root = createRoot(page);
    await act(async () => root.render(createElement(ChildDashboard, { studentId: "stu-aarav" })));

    let fail!: () => void;
    fetchChild.mockImplementation(() => new Promise((resolve) => (fail = () => resolve({ ok: false, error: "No connection." }))));
    saved.name = "Aarav Dev Kumar";
    await act(async () => page.querySelector("button")!.click());
    expect(page.querySelector("h1")!.textContent).toBe("Aarav Dev Kumar");
    await act(async () => fail());
    expect(page.querySelector("h1")!.textContent).toBe("Aarav Dev Kumar");
    await act(async () => root.unmount());
    page.remove();
    saved.name = undefined;
  });
});
