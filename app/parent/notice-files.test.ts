// @vitest-environment happy-dom
// The PDFs and photos that came with a notice, on the family's own page of it
// (the owner, 22 December 2026): listed under its words, and gone with them
// when the notice is withdrawn while a parent has it open.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { describe, expect, it, vi } from "vitest";
import type { FamilyNotice } from "@/lib/notices/parent-items";

const trip: FamilyNotice = {
  id: "trip",
  schoolId: "sch",
  title: "Zoo trip on Friday",
  body: "The form is in the bag too.",
  level: "waiting",
  dueOn: "2027-01-10",
  leadDays: null,
  audienceLabel: "4-A",
  senderName: "Mrs Rao",
  sentAt: "2027-01-04T05:00:00Z",
  children: [{ id: "aarav", name: "Aarav Mehta" }],
  doneAt: null,
  asksReply: false,
  repliesCloseOn: null,
  replyText: null,
  repliedAt: null,
  remindedAt: null,
  withdrawnAt: null,
  withdrawnByName: null,
  closedAt: null,
  closedByName: null,
} as unknown as FamilyNotice;

const answers = vi.hoisted(() => ({ again: null as unknown }));
vi.mock("./parent-api", () => ({
  fetchNoticePage: async () => ({ ok: true, value: { notice: trip, carries: [], photo: false, files: [{ id: "form", name: "Zoo trip form.pdf" }] } }),
  fetchNotice: async () => ({ ok: true, value: answers.again }),
  markNoticeDone: async () => ({ ok: true }),
  noticeFileHref: (notice: string, file: string) => `/files/${notice}/${file}`,
}));
vi.mock("./ParentLists", () => ({ useParentLists: () => ({ drop: () => undefined }) }));

import ParentNotice from "./ParentNotice";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** The notice open on Pooja's phone, then Done pressed, with the notice as the school has it by then. */
async function pressesDone(then: Partial<FamilyNotice>) {
  answers.again = { ...trip, ...then };
  const page = document.createElement("div");
  document.body.append(page);
  const root = createRoot(page);
  await act(async () => root.render(createElement(ParentNotice, { noticeId: "trip" })));
  const files = () => [...page.querySelectorAll('a[href^="/files/"]')].map((a) => a.textContent);
  const before = files();
  const done = [...page.querySelectorAll("button")].find((b) => b.textContent === "Done");
  await act(async () => done!.click());
  const after = files();
  const text = page.textContent ?? "";
  act(() => root.unmount());
  page.remove();
  return { before, after, text };
}

describe("The files that came with a notice, on the family's page", () => {
  it("stay under its words once Pooja has pressed Done", async () => {
    const { before, after, text } = await pressesDone({ doneAt: "2027-01-05T05:00:00Z" });
    expect(before).toEqual(["Zoo trip form.pdf"]);
    expect(after).toEqual(["Zoo trip form.pdf"]);
    expect(text).toContain("The form is in the bag too.");
  });

  it("stay under its words when Mrs Rao closed it after its deadline while Pooja had it open", async () => {
    const { after, text } = await pressesDone({ closedAt: "2027-01-12T05:00:00Z", closedByName: "Mrs Rao" });
    expect(text).toContain("The form is in the bag too.");
    expect(after).toEqual(["Zoo trip form.pdf"]);
  });

  it("go with its words when Mrs Rao withdrew it while Pooja had it open", async () => {
    const { before, after, text } = await pressesDone({ body: "", withdrawnAt: "2027-01-05T05:00:00Z", withdrawnByName: "Mrs Rao" });
    expect(before).toEqual(["Zoo trip form.pdf"]);
    expect(text).not.toContain("The form is in the bag too.");
    expect(after).toEqual([]);
  });
});
