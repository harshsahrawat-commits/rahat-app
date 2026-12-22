import { describe, expect, it } from "vitest";
import { Node as PmNode } from "@tiptap/pm/model";
import { EditorState, TextSelection } from "@tiptap/pm/state";
import { documentSchema } from "./schema";
import { colleaguesMatching, MENTION_DISMISS, mentionAt, mentionKey, mentionPlugin, mentionText, openMention, pickMention } from "./mention";

/**
 * Typing "@" and a colleague's name in a Rahat document picks the person
 * (audit F-272, decided by Harsh on 5 December 2026). These checks are the
 * editor's half: when the list of colleagues opens, whom it offers, and the
 * words a pick leaves on the page. Whether the owner is then asked "Share
 * with Ritu Sharma?" is lib/documents/mention-share.ts.
 */

const p = (...content: unknown[]) => ({ type: "paragraph", content });
const t = (text: string) => ({ type: "text", text });

/** A page whose cursor stands at the end of the first paragraph's words (or at `at`, counted in that paragraph). */
function typed(paragraph: ReturnType<typeof p>, at?: number) {
  const doc = PmNode.fromJSON(documentSchema(), { type: "doc", content: [paragraph] });
  const end = 1 + (at ?? doc.firstChild!.content.size);
  return EditorState.create({ doc, selection: TextSelection.create(doc, end) });
}

const STAFF = [
  { userId: "u-ritu", name: "Ritu Sharma" },
  { userId: "u-arun", name: "Arun Mehta" },
  { userId: "u-sunita", name: "Sunita Rao" },
  { userId: "u-ravi", name: "Ravi Kumar" },
];

describe("When Mrs Sharma types @ in her lesson plan, the list of colleagues opens", () => {
  it("opens on '@Ri' typed after a space, with Ri as what to look for", () => {
    const state = typed(p(t("Please check this, @Ri")));
    expect(mentionAt(state)).toEqual({ from: 20, to: 23, query: "Ri" });
  });

  it("opens on '@' at the start of a line, with nothing typed yet", () => {
    expect(mentionAt(typed(p(t("@"))))).toEqual({ from: 1, to: 2, query: "" });
  });

  it("keeps a first name and a surname together, as in '@Ritu Sh'", () => {
    expect(mentionAt(typed(p(t("Ask @Ritu Sh"))))?.query).toBe("Ritu Sh");
  });

  it("opens after an opening bracket or quote", () => {
    expect(mentionAt(typed(p(t("(@Ar"))))?.query).toBe("Ar");
    expect(mentionAt(typed(p(t("\u201C@Su"))))?.query).toBe("Su");
  });

  it("does not open inside an email address such as ritu@school.in", () => {
    expect(mentionAt(typed(p(t("Write to ritu@school"))))).toBeNull();
  });

  it("closes once the words after @ no longer look like a name: a space first, two spaces, a third word or a long run", () => {
    expect(mentionAt(typed(p(t("@ Ritu"))))).toBeNull();
    expect(mentionAt(typed(p(t("@Ritu  Sharma"))))).toBeNull();
    expect(mentionAt(typed(p(t("@Ritu Sharma will check it"))))).toBeNull();
    expect(mentionAt(typed(p(t(`@${"a".repeat(41)}`))))).toBeNull();
  });

  it("looks only at the words before the cursor", () => {
    // The cursor right after "@Ri", with more words after it.
    expect(mentionAt(typed(p(t("@Ri and more")), 3))).toEqual({ from: 1, to: 4, query: "Ri" });
  });

  it("does not open while words are selected", () => {
    const state = typed(p(t("@Ri")));
    const selected = state.apply(state.tr.setSelection(TextSelection.create(state.doc, 1, 4)));
    expect(mentionAt(selected)).toBeNull();
  });

  it("counts a field chip before the @ as one place, so the @ is found where it stands", () => {
    const state = typed(p({ type: "field", attrs: { key: "child.name", label: "Child's name" } }, t(" @Ar")));
    expect(mentionAt(state)).toEqual({ from: 3, to: 6, query: "Ar" });
    expect(state.doc.textBetween(3, 4)).toBe("@");
  });
});

describe("Whom the list offers", () => {
  it("offers Ritu Sharma for 'Ri', and only colleagues whose name holds every word typed", () => {
    expect(colleaguesMatching(STAFF, "Ri").map((c) => c.name)).toEqual(["Ritu Sharma"]);
    expect(colleaguesMatching(STAFF, "r sh").map((c) => c.name)).toEqual(["Ritu Sharma"]);
    expect(colleaguesMatching(STAFF, "ra").map((c) => c.name)).toEqual(["Sunita Rao", "Ravi Kumar"]);
  });

  it("offers the first colleagues by name before anything is typed, at most eight at once", () => {
    const many = Array.from({ length: 12 }, (_, i) => ({ userId: `u${i}`, name: `Teacher ${i}` }));
    expect(colleaguesMatching(many, "")).toHaveLength(8);
    expect(colleaguesMatching(STAFF, "")).toHaveLength(4);
  });

  it("offers nobody when no name holds the words", () => {
    expect(colleaguesMatching(STAFF, "zz")).toEqual([]);
  });
});

describe("What a pick leaves on the page", () => {
  it("is '@Ritu Sharma' and a space, so typing carries on after the name", () => {
    expect(mentionText("Ritu Sharma")).toBe("@Ritu Sharma ");
  });
});

/** A page with the list's plugin on it, the cursor at the end of the first paragraph's words. */
function watched(paragraph: ReturnType<typeof p>) {
  const doc = PmNode.fromJSON(documentSchema(), { type: "doc", content: [paragraph] });
  return EditorState.create({ doc, selection: TextSelection.create(doc, 1 + doc.firstChild!.content.size), plugins: [mentionPlugin(() => false)] });
}

describe("After Mrs Sharma picks Ritu Sharma, the list stays shut", () => {
  it("leaves 'Please check, @Ritu Sharma ' and no list, though the name still stands after the @ (so Enter then starts a new line)", () => {
    const state = watched(p(t("Please check, @Ri")));
    const at = openMention(state)!;
    expect(at.query).toBe("Ri");
    const picked = state.apply(pickMention(state, at, "Ritu Sharma"));
    expect(picked.doc.textContent).toBe("Please check, @Ritu Sharma ");
    expect(mentionAt(picked)?.query).toBe("Ritu Sharma ");
    expect(openMention(picked)).toBeNull();
  });

  it("stays shut while she types on after the name, and opens again for her next @", () => {
    const state = watched(p(t("@Ri")));
    let page = state.apply(pickMention(state, openMention(state)!, "Ritu Sharma"));
    page = page.apply(page.tr.insertText("to"));
    expect(openMention(page)).toBeNull();
    page = page.apply(page.tr.insertText(" and @Ar"));
    expect(openMention(page)?.query).toBe("Ar");
  });

  it("is shut by Escape the same way, until a new @ is typed", () => {
    const state = watched(p(t("@Ri")));
    const shut = state.apply(state.tr.setMeta(mentionKey, MENTION_DISMISS));
    expect(openMention(shut)).toBeNull();
    expect(openMention(shut.apply(shut.tr.insertText("t")))).toBeNull();
  });
});
