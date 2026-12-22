// @vitest-environment happy-dom
// A delete whose request never comes back (the connection drops) leaves the box usable, not the page locked.

import { act, createElement } from "react";
import { createRoot, type Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NO_ANSWER } from "@/app/[school]/admin/ui/useSetupAction";
import WorkspaceList from "./WorkspaceList";

vi.mock("next/navigation", () => ({ useRouter: () => ({ push: () => {}, refresh: () => {} }) }));
// The server actions are stood in for: the real module only runs on the server.
vi.mock("@/app/actions/documents", () => ({
  deleteWorkspaceDocument: vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))),
  createWorkspaceDocument: vi.fn(),
  createWorkspaceDocumentFromFormat: vi.fn(),
  createWorkspaceDocumentFromTemplate: vi.fn(),
  createWorkspaceDeck: vi.fn(),
  createWorkspaceDeckFromSchoolTemplate: vi.fn(),
  createWorkspaceSheet: vi.fn(),
  restoreWorkspaceDocument: vi.fn(),
}));
vi.mock("./useUploads", () => ({ useUploads: () => ({ state: { busy: false, progress: null, done: null, problems: [] }, upload: () => {}, clear: () => {} }) }));

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

let root: Root;
let page: HTMLDivElement;

beforeEach(() => {
  page = document.createElement("div");
  document.body.append(page);
  root = createRoot(page);
});

afterEach(() => {
  act(() => root.unmount());
  page.remove();
});

const row = {
  id: "d1",
  title: "Fractions worksheet",
  isUpload: false,
  isSheet: false,
  isSlides: false,
  fileKind: null,
  isTemplate: false,
  editing: null,
  when: "Today",
  people: "You",
  peopleMuted: false,
  canShare: false,
  canDelete: true,
  canRestore: false,
};

describe("Deleting from the Workspace", () => {
  it("says so in the box, which can still be closed, when the request never comes back", async () => {
    act(() => root.render(createElement(WorkspaceList, { school: "s", tab: "mine", counts: { mine: 1, shared: 0, deleted: 0 }, rows: [row] })));
    const button = (words: string, within: Element = page) => [...within.querySelectorAll("button")].find((b) => b.textContent === words)!;
    act(() => button("Delete").click());
    await act(async () => button("Delete", page.querySelector("dialog")!).click());
    const box = page.querySelector("dialog")!;
    expect(box.textContent).toContain(NO_ANSWER);
    expect(button("Cancel", box).getAttribute("aria-disabled")).toBeNull();
    act(() => button("Cancel", box).click());
    expect(page.querySelector("dialog")).toBeNull();
  });
});
