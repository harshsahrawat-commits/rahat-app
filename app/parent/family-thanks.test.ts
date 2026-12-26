// @vitest-environment happy-dom
// A family's New updates in Rahat, drawn as Pooja sees it: the thank-you stands
// on the update her own feedback asked for and on no other (F-285, b68).

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { expect, it, vi } from "vitest";

const { kids, updates } = vi.hoisted(() => ({ kids: vi.fn(), updates: vi.fn() }));
vi.mock("./parent-api", () => ({ fetchChildren: kids, fetchUpdates: updates }));
import FamilyUpdates from "./FamilyUpdates";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

it("Pooja (parent; mother of Aarav in 4-A) reads the thank-you under the update her own feedback asked for and under no other", async () => {
  const at = "2026-12-24T05:30:00Z";
  kids.mockResolvedValue({ ok: true, value: [{ studentId: "a", fullName: "Aarav Test", schoolId: "s", schoolName: "Dev School", classLabel: "4-A", atSchool: true }] });
  updates.mockResolvedValue({ ok: true, value: [
    { id: "1", title: "Fees by UPI", words: "Pay by UPI.", release: "full", released_at: at, thanked: false },
    { id: "2", title: "Missed lessons", words: "See each missed lesson.", release: "full", released_at: at, thanked: true },
  ] });
  const page = document.createElement("div");
  const root = createRoot(page);
  await act(async () => root.render(createElement(FamilyUpdates)));
  expect([...page.querySelectorAll("li")].map((li) => li.textContent?.includes("Thank you: your feedback asked for this."))).toEqual([false, true]);
  act(() => root.unmount());
});
