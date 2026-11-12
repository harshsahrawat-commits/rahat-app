// What the Workspace's list says on each row (lib/documents/workspace-view.ts),
// and the times it says them in (whenInWords in lib/documents/words.ts).

import { describe, expect, it } from "vitest";
import type { Workspace, WorkspaceItem } from "./reads";
import { whenInWords } from "./words";
import { editingWords, fileWords, findRows, rowFor, rowsFor, savedByWords, tabHref, workspaceTab } from "./workspace-view";

// Monday 2 November 2026, 11:00 am in India.
const NOW = new Date("2026-11-02T05:30:00Z");

function item(over: Partial<WorkspaceItem> = {}): WorkspaceItem {
  return {
    id: "d1",
    title: "PTM letter, Term 2",
    kind: "document",
    fileType: null,
    isTemplate: false,
    ownerId: "u1",
    ownerName: "You",
    access: "own",
    editingBy: null,
    updatedAt: "2026-11-02T05:15:00Z",
    savedAt: "2026-11-02T05:12:00Z",
    savedByName: "Meena Iyer",
    sharedWith: [],
    deletedAt: null,
    ...over,
  };
}

describe("whenInWords", () => {
  it("says today and yesterday with the time, a day this year by its name, and an older one with its year, in India's time", () => {
    expect(whenInWords("2026-11-02T05:12:00Z", NOW)).toBe("Today, 10:42 am");
    // 11:30 pm on 1 November in India is still yesterday, though it is 2 November in UTC… and the reverse.
    expect(whenInWords("2026-11-01T18:00:00Z", NOW)).toBe("Yesterday, 11:30 pm");
    expect(whenInWords("2026-11-01T18:31:00Z", NOW)).toBe("Today, 12:01 am");
    expect(whenInWords("2026-10-29T10:45:00Z", NOW)).toBe("Thursday, 29 October");
    expect(whenInWords("2025-10-29T10:45:00Z", NOW)).toBe("29 October 2025");
    expect(whenInWords("not a date", NOW)).toBe("");
  });
});

describe("the tab in the address", () => {
  it("is My documents unless it names another", () => {
    expect(workspaceTab(undefined)).toBe("mine");
    expect(workspaceTab("shared")).toBe("shared");
    expect(workspaceTab(["deleted", "shared"])).toBe("deleted");
    expect(workspaceTab("everything")).toBe("mine");
    expect(tabHref("sunrise", "mine")).toBe("/sunrise/workspace");
    expect(tabHref("sunrise", "deleted")).toBe("/sunrise/workspace?tab=deleted");
  });
});

describe("a row of the list", () => {
  it("in My documents: when and by whom it last changed, who is editing, and who it is shared with", () => {
    const row = rowFor(
      item({ editingBy: "Meena Iyer", sharedWith: [{ name: "Meena Iyer", access: "edit" }, { name: "Anil Kumar", access: "view" }] }),
      "mine",
      NOW,
    );
    expect(row).toMatchObject({
      when: "Today, 10:42 am, by Meena Iyer",
      editing: "Meena Iyer is editing",
      people: "Meena Iyer, can edit; Anil Kumar, can view",
      peopleMuted: false,
      canShare: true,
      canDelete: true,
      canRestore: false,
    });
    expect(rowFor(item({ savedByName: "You" }), "mine", NOW)).toMatchObject({ when: "Today, 10:42 am, by you", people: "Not shared", peopleMuted: true });
  });

  it("before its first save (an upload), says when it last changed", () => {
    expect(rowFor(item({ kind: "upload", savedAt: null, savedByName: null }), "mine", NOW)).toMatchObject({ when: "Today, 10:45 am", isUpload: true });
  });

  // Found in the browser check of pull request 6: fees.xlsx and fees.csv both showed as "fees", "Uploaded file".
  it("says an upload's kind of file, so two files of the same name can be told apart", () => {
    const upload = (fileType: string | null) => rowFor(item({ kind: "upload", fileType, savedAt: null, savedByName: null }), "mine", NOW).fileKind;
    expect(upload("application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")).toBe("Excel file");
    expect(upload("text/csv")).toBe("CSV file");
    expect(upload("application/pdf")).toBe("PDF");
    expect(upload(null)).toBe("Uploaded file");
    expect(rowFor(item(), "mine", NOW).fileKind).toBeNull();
  });

  it("names a Rahat sheet as a sheet, so it is told apart from a document of the same name", () => {
    expect(rowFor(item({ kind: "sheet" }), "mine", NOW)).toMatchObject({ isSheet: true, isUpload: false, fileKind: "Sheet" });
    expect(rowFor(item(), "mine", NOW)).toMatchObject({ isSheet: false, fileKind: null });
    expect(rowFor(item({ kind: "slides" }), "mine", NOW)).toMatchObject({ isSlides: true, isSheet: false, isUpload: false, fileKind: "Presentation" });
    expect(rowFor(item(), "mine", NOW)).toMatchObject({ isSlides: false });
  });

  it("in Shared with me: whose it is and what the person may do, with no Share or Delete", () => {
    const row = rowFor(item({ ownerName: "Ritu Sharma", access: "view" }), "shared", NOW);
    expect(row).toMatchObject({ people: "Ritu Sharma; you can view", canShare: false, canDelete: false, canRestore: false });
    expect(rowFor(item({ ownerName: "Ritu Sharma", access: "edit" }), "shared", NOW).people).toBe("Ritu Sharma; you can edit");
  });

  it("in Deleted: when it was deleted and whose it is; only the owner puts it back, and no one is editing it", () => {
    const deleted = item({ deletedAt: "2026-10-29T10:45:00Z", editingBy: "Meena Iyer" });
    expect(rowFor(deleted, "deleted", NOW)).toMatchObject({ when: "Thursday, 29 October", people: "You", editing: null, canRestore: true, canDelete: false });
    expect(rowFor({ ...deleted, ownerName: "Ritu Sharma", access: "edit" }, "deleted", NOW)).toMatchObject({ people: "Ritu Sharma", canRestore: false });
  });

  it("says who is editing in words", () => {
    expect(editingWords(null)).toBeNull();
    expect(editingWords("You")).toBe("You are editing");
    expect(editingWords("Anil Kumar")).toBe("Anil Kumar is editing");
    expect(savedByWords("2026-11-02T05:12:00Z", "You", NOW)).toBe("Today, 10:42 am, by you");
  });

  it("each tab's rows come from its own list", () => {
    const workspace: Workspace = { mine: [item()], shared: [item({ id: "d2" }), item({ id: "d3" })], deleted: [] };
    expect(rowsFor(workspace, "shared", NOW).map((r) => r.id)).toEqual(["d2", "d3"]);
    expect(rowsFor(workspace, "deleted", NOW)).toEqual([]);
  });
});

describe("finding a document by its name", () => {
  const rows = ["PTM letter, Term 2", "Sports Day circular", "8-B seating plan"].map((title, i) => rowFor(item({ id: `d${i}`, title }), "mine", NOW));

  it("keeps the rows whose name holds every word typed, in any order and case", () => {
    expect(findRows(rows, "").length).toBe(3);
    expect(findRows(rows, "  ").length).toBe(3);
    expect(findRows(rows, "term ptm").map((r) => r.title)).toEqual(["PTM letter, Term 2"]);
    expect(findRows(rows, "CIRC").map((r) => r.title)).toEqual(["Sports Day circular"]);
    expect(findRows(rows, "letter circular")).toEqual([]);
  });
});

describe("an uploaded file in words", () => {
  it("names its kind and its size", () => {
    expect(fileWords("application/pdf", 245_760)).toBe("PDF, 240 KB");
    expect(fileWords("application/vnd.openxmlformats-officedocument.wordprocessingml.document", 49_152)).toBe("Word file, 48 KB");
    expect(fileWords("image/png", 3_355_443)).toBe("Picture, 3.2 MB");
    expect(fileWords("text/csv", 2_097_152)).toBe("CSV file, 2 MB");
    expect(fileWords("text/plain", 10)).toBe("Text file, 1 KB");
    expect(fileWords("application/zip", 2048)).toBe("File, 2 KB");
  });
});
