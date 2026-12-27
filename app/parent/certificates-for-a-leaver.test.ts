// @vitest-environment happy-dom
//
// The parts of the family's page for a child who has left: "Ask for a
// certificate" stays, since a character certificate is often wanted then,
// while "Leaving the school" goes (should-have b50; part 60's review of #1829).

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";

const { children } = vi.hoisted(() => ({ children: [] as object[] }));
vi.mock("./parent-api", () => ({ fetchChild: vi.fn(async () => ({ ok: true, value: { fullName: "Zoya Khan", schoolId: "school-dev" } })), fetchAttendanceRules: vi.fn(() => new Promise(() => {})) }));
vi.mock("./FamilyGate", () => ({ useFamily: () => ({ children }) }));
vi.mock("./ParentLists", () => ({ useParentLists: () => ({ lists: null }) }));
const nothing = vi.hoisted(() => () => ({ default: () => null }));
vi.mock("./DetailsSection", nothing);
vi.mock("./AskTheSchool", nothing);
vi.mock("./AttendanceSection", nothing);
vi.mock("./BusSection", nothing);
vi.mock("./ConsentAnswer", nothing);
vi.mock("./GroupsSection", nothing);
vi.mock("./LeaveSection", nothing);
vi.mock("./EarlyCollectionSection", nothing);
vi.mock("./HomeworkSection", nothing);
vi.mock("./DocumentsSection", nothing);
vi.mock("./RemarksSection", nothing);
vi.mock("./MedicalRoomSection", nothing);
vi.mock("./ResultsSection", nothing);
vi.mock("./FamilyLists", nothing);
vi.mock("@/components/app/ScrollToHash", nothing);
vi.mock("./CertificatesSection", () => ({ default: ({ left }: { left: boolean }) => `Ask for a certificate, ${left ? "has left" : "at school"}` }));
vi.mock("./LeavingSection", () => ({ default: () => "Leaving the school" }));

import ChildDashboard from "./ChildDashboard";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

async function pageFor(row: object): Promise<string> {
  children.splice(0, children.length, { id: "stu-zoya", ...row });
  const page = document.body.appendChild(document.createElement("div"));
  const root = createRoot(page);
  await act(async () => root.render(createElement(ChildDashboard, { studentId: "stu-zoya" })));
  const words = page.textContent ?? "";
  await act(async () => root.unmount());
  page.remove();
  return words;
}

describe("Ask for a certificate on Zoya's page", () => {
  it("stays once she has left, when Leaving the school is gone", async () => {
    const words = await pageFor({ atSchool: false, lastDay: "2026-12-11", readsUntil: "2027-03-11" });
    expect(words).toContain("Ask for a certificate, has left");
    expect(words).not.toContain("Leaving the school");
  });

  it("is there beside Leaving the school while she is at the school", async () => {
    const words = await pageFor({ atSchool: true, lastDay: null, readsUntil: null });
    expect(words).toContain("Ask for a certificate, at school");
    expect(words).toContain("Leaving the school");
  });
});
