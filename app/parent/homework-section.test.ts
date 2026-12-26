// @vitest-environment happy-dom
// Homework on the family's page of a child, once his mother hands a piece in
// (HomeworkSection.tsx; docs/homework.md): what the page tells the rest of
// itself, and what "Change" starts from. The form alone is hand-in.test.ts.

import { act, createElement } from "react";
import { createRoot } from "react-dom/client";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { ChildHomework, HandedIn } from "@/lib/parent/homework";
import type { FamilyLists } from "@/lib/parent/waiting";

/** What the page needs of a notification here. */
type Line = Pick<FamilyLists["waiting"][number], "schoolId" | "key" | "what">;
const rahat = vi.hoisted(() => ({
  handedIn: null as HandedIn | null,
  /** Each list handed in, with what the page said was there. */
  sent: [] as { files: readonly string[]; shown: readonly string[] }[],
}));
vi.mock("next/navigation", () => ({ usePathname: () => "/parent" }));
vi.mock("./hand-in-photo", () => ({ readyToHandIn: async (file: File, type: string) => ({ blob: file, type, name: file.name }) }));
vi.mock("./parent-api", () => ({
  UNREACHABLE: "Couldn't reach Rahat.",
  homeworkFileAt: (student: string, file: string) => `/files/${student}/${file}`,
  handedInFileAt: (student: string, file: string) => `/handed-in/${student}/${file}`,
  fetchHomework: async () => ({
    ok: true,
    value: {
      today: "2027-01-06",
      homework: [
        {
          homeworkId: "h-1",
          subject: "Hindi",
          body: "Write page 12 again.",
          dueOn: "2027-01-07",
          setBy: "Mrs Rao",
          setAt: "2027-01-04T05:30:00Z",
          changedAt: null,
          notDoneAt: null,
          files: [],
          canHandIn: true,
          handedIn: rahat.handedIn,
        },
      ],
    } satisfies ChildHomework,
  }),
  // A piece handed in has no notification any more (GET /api/parent/waiting).
  fetchWaiting: async () => ({
    ok: true,
    value: { today: "2027-01-06", waiting: rahat.handedIn ? [] : [{ schoolId: "sunrise", key: "homework:h-1", what: "Hindi homework" } satisfies Line], information: [] },
  }),
  askHandInLink: async () => ({ ok: true, value: { fileId: "unnamed", url: "https://store.test/up" } }),
  sendFileBytes: async () => ({ ok: true, value: null }),
  keepHandInFile: async (_s: string, _h: string, file: { name: string }) => ({ ok: true, value: { fileId: `upload of ${file.name}`, name: file.name } }),
  handInHomework: async (_s: string, _h: string, files: readonly string[], shown: readonly string[]) => {
    rahat.sent.push({ files, shown });
    rahat.handedIn = {
      at: "2027-01-06T14:00:00Z",
      changedAt: null,
      files: files.map((uploadId) => ({ fileId: `link to ${uploadId}`, uploadId, name: uploadId.replace("upload of ", ""), type: "image/jpeg" })),
    };
    return { ok: true, value: null };
  },
}));

import HomeworkSection from "./HomeworkSection";
import ParentListsProvider, { useParentLists } from "./ParentLists";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

/** What stands under Waiting for you, and in the bell. */
function Waiting() {
  const { lists } = useParentLists();
  return createElement("ol", null, lists?.ok ? lists.value.waiting.map((i) => createElement("li", { key: i.key }, i.what)) : null);
}

let page: HTMLElement;
let root: ReturnType<typeof createRoot>;
beforeEach(async () => {
  rahat.handedIn = null;
  rahat.sent = [];
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
  await act(async () =>
    root.render(createElement(ParentListsProvider, null, createElement(Waiting), createElement(HomeworkSection, { studentId: "aarav", childName: "Aarav", left: false }))),
  );
});
afterEach(() => {
  act(() => root.unmount());
  page.remove();
});
const press = (name: string) => act(async () => [...page.querySelectorAll("button")].find((b) => b.textContent === name)!.click());
const add = (name: string) =>
  act(async () => {
    const input = page.querySelector<HTMLInputElement>('input[type="file"]')!;
    Object.defineProperty(input, "files", { configurable: true, value: [new File(["page"], name, { type: "image/jpeg" })] });
    input.dispatchEvent(new Event("change", { bubbles: true }));
  });
const waiting = () => [...page.querySelectorAll("ol li")].map((li) => li.textContent);

it("Aarav's mother hands his Hindi in: its notification leaves the page she has open, and Change keeps the photo that is there beside a new one", async () => {
  expect(waiting()).toEqual(["Hindi homework"]);
  await press("Hand in");
  await add("Page 12.jpg");
  expect(waiting()).toEqual(["Hindi homework"]);
  await press("Hand in");
  expect(waiting()).toEqual([]);
  // Rahat knows a photo she keeps by its upload, not by the link it is opened with.
  await press("Change");
  await add("Page 13.jpg");
  await press("Hand in");
  expect(rahat.sent).toEqual([
    { files: ["upload of Page 12.jpg"], shown: [] },
    { files: ["upload of Page 12.jpg", "upload of Page 13.jpg"], shown: ["upload of Page 12.jpg"] },
  ]);
});
