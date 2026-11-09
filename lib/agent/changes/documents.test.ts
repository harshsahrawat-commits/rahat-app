import { describe, expect, it, vi } from "vitest";
import type { ServerSupabase } from "../tools/context";
import { createFileChange, createSummary, firstWords, type CreateFile } from "./documents";
import { createFileRuntime, type CreateFileActions } from "./documents-run";

// The real actions sit behind the secret key's server-only module; the tests hand theirs in.
vi.mock("server-only", () => ({}));

const DOC = "dddddddd-0000-4000-8000-0000000000d1";
const TEMPLATE = "aaaaaaaa-0000-4000-8000-0000000000a1";
const CARD = "cccccccc-0000-4000-8000-0000000000c1";
const db = {} as ServerSupabase;
const ctx = { slug: "dev-school", db, cardId: CARD };

const PTM: CreateFile = {
  title: "PTM circular, 14 November",
  templateId: null,
  templateTitle: null,
  words: "[The school's letterhead]\n\n## Parent-teacher meeting\n\nDear parents,\n\nThe meeting is on **14 November** at 10 am.",
};

describe("a document Rahat makes, on its card", () => {
  it("reads its name, what it starts from, its first words and where it goes", () => {
    expect(createFileChange.lines(PTM)).toEqual([
      "PTM circular, 14 November",
      "On a blank page",
      "Starts: Parent-teacher meeting",
      "In My documents, where only you can open it until you share it",
    ]);
    expect(createFileChange.lines({ ...PTM, templateId: TEMPLATE, templateTitle: "Circular", words: null })).toEqual([
      "PTM circular, 14 November",
      'From the template "Circular"',
      "In My documents, where only you can open it until you share it",
    ]);
  });

  it("takes the first words as plain words, past the letterhead, a page break and a table's rule line", () => {
    expect(firstWords("[Page break]\n\n| --- | --- |\n\n- **Bring** the *diary*")).toBe("Bring the diary");
    expect(firstWords("<u>Note</u>: fees are due")).toBe("Note: fees are due");
    expect(firstWords("x".repeat(200))).toHaveLength(120);
    expect(firstWords("\n\n")).toBe("");
  });

  it("keeps its line for What Rahat did for you short, on one line", () => {
    expect(createSummary({ title: "PTM  circular\n14 November" })).toBe("Made a document in My documents: PTM circular 14 November");
    expect(createSummary({ title: "x".repeat(400) }).length).toBeLessThanOrEqual(300);
  });

  it("refuses a card with no name, or a template that is not an id", () => {
    expect(createFileChange.schema.safeParse({ ...PTM, title: "  " }).success).toBe(false);
    expect(createFileChange.schema.safeParse({ ...PTM, templateId: "Circular" }).success).toBe(false);
    expect(createFileChange.schema.safeParse(PTM).success).toBe(true);
  });
});

function actions(over: Partial<CreateFileActions> = {}) {
  return {
    make: vi.fn(async () => ({ ok: true as const, value: DOC })),
    remove: vi.fn(async () => ({ ok: true as const })),
    read: vi.fn(async () => ({ title: "PTM circular, 14 November", versionNo: 1, deletedAt: null, editing: false, shared: false })),
    ...over,
  } as unknown as CreateFileActions & { make: ReturnType<typeof vi.fn>; remove: ReturnType<typeof vi.fn>; read: ReturnType<typeof vi.fn> };
}

describe("making the document", () => {
  it("makes exactly the card's document, its words as the editor's blocks, and tells Rahat its id with a button to it", async () => {
    const a = actions();
    const done = await createFileRuntime(a).carryOut({ ...PTM, title: "PTM  circular, 14 November " }, ctx);
    expect(a.make).toHaveBeenCalledTimes(1);
    const [slug, input] = a.make.mock.calls[0]!;
    expect(slug).toBe("dev-school");
    expect(input.title).toBe("PTM circular, 14 November");
    expect(input.templateId).toBeNull();
    expect(input.body.type).toBe("doc");
    expect(input.body.content.map((b: { type: string }) => b.type)).toEqual(["letterhead", "heading", "paragraph", "paragraph"]);
    expect(done).toEqual({
      ok: true,
      summary: "Made a document in My documents: PTM circular, 14 November",
      before: null,
      after: { documentId: DOC, title: "PTM circular, 14 November", versionNo: 1 },
      undoWith: { documentId: DOC },
      told: { documentId: DOC, title: "PTM circular, 14 November", where: "In the person's My documents, shared with nobody." },
      link: { href: `/dev-school/workspace/${DOC}`, title: "Open PTM circular, 14 November" },
    });
  });

  it("makes a blank page or the template alone when there are no words", async () => {
    const a = actions();
    await createFileRuntime(a).carryOut({ ...PTM, templateId: TEMPLATE, templateTitle: "Circular", words: "  \n" }, ctx);
    expect(a.make.mock.calls[0]![1]).toEqual({ title: "PTM circular, 14 November", templateId: TEMPLATE, body: null });
  });

  it("says why when nothing was made, and makes nothing of a card that is not right", async () => {
    const refused = actions({ make: vi.fn(async () => ({ ok: false as const, error: "That template is not there any more." })) });
    expect(await createFileRuntime(refused).carryOut(PTM, ctx)).toEqual({ ok: false, reason: "refused", words: "That template is not there any more." });
    const a = actions();
    expect(await createFileRuntime(a).carryOut({ ...PTM, title: "" }, ctx)).toMatchObject({ ok: false, reason: "not_valid" });
    expect(a.make).not.toHaveBeenCalled();
  });
});

describe("Undo of a document Rahat made", () => {
  const change = { after: { documentId: DOC, title: "PTM circular, 14 November", versionNo: 1 }, undoWith: { documentId: DOC } };

  it("puts it in the Deleted list while nobody touched it", async () => {
    const a = actions();
    expect(await createFileRuntime(a).undo(change, ctx)).toEqual({ ok: true, outcome: "undone" });
    expect(a.read).toHaveBeenCalledWith(db, DOC);
    expect(a.remove).toHaveBeenCalledWith("dev-school", { documentId: DOC });
  });

  it("leaves it as it is once saved again, open for editing, shared, renamed, deleted or out of reach", async () => {
    const now = { title: "PTM circular, 14 November", versionNo: 1, deletedAt: null, editing: false, shared: false };
    for (const since of [
      { ...now, versionNo: 2 },
      { ...now, editing: true },
      { ...now, shared: true },
      { ...now, title: "PTM circular (final)" },
      { ...now, deletedAt: "2026-11-09T10:00:00Z" },
      null,
    ]) {
      const a = actions({ read: vi.fn(async () => since) });
      expect(await createFileRuntime(a).undo(change, ctx)).toEqual({ ok: true, outcome: "changed_since" });
      expect(a.remove).not.toHaveBeenCalled();
    }
  });

  it("says why when the Workspace refused, and when there is nothing to undo", async () => {
    const a = actions({ remove: vi.fn(async () => ({ ok: false as const, error: "Rahat couldn't do that just now." })) });
    expect(await createFileRuntime(a).undo(change, ctx)).toEqual({ ok: false, words: "Rahat couldn't do that just now." });
    expect(await createFileRuntime(actions()).undo({ after: null, undoWith: null }, ctx)).toMatchObject({ ok: false });
  });
});
