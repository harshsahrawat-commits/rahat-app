/**
 * The words in a text box on a slide (the slides plan, section 9 of
 * docs/documents-plan.md, pull request 1): the same editor engine as a Rahat
 * document, cut down to what a slide's text box holds, so the slide editor,
 * the server's save check and the PowerPoint download all read one schema.
 *
 * A text box holds paragraphs and bulleted or numbered lists (two levels, as
 * PowerPoint's points and sub-points), with bold, italic and underline, and
 * paragraphs aligned left, centre or right. Nothing else: no headings (a
 * box's role, title or body, sets its size), no tables or pictures (those are
 * boxes of their own), no field chips, no links. It is kept as the engine's
 * JSON, as a document is (lib/documents/editor/schema.ts), and lives here
 * because every Tiptap import in Rahat sits in this folder
 * (one-module.test.ts).
 *
 * Nothing here touches the browser, so the server checks a save against the
 * very schema the slide editor uses (checkSlideText).
 */

import { Extension, getSchema, type AnyExtension } from "@tiptap/core";
import { Node as PmNode } from "@tiptap/pm/model";
import { Plugin } from "@tiptap/pm/state";
import StarterKit from "@tiptap/starter-kit";
import TextAlign from "@tiptap/extension-text-align";
import { plainBody } from "./plain-body";

/** The most characters a text box holds; a slide that needs more is two slides. */
export const MAX_SLIDE_TEXT_CHARS = 3000;
/** A list inside a list inside a list goes no deeper than PowerPoint's second level. */
export const MAX_LIST_DEPTH = 2;

/** A slide's text box extensions, the same for the slide editor and the server. */
export function slideTextExtensions(): AnyExtension[] {
  return [
    StarterKit.configure({
      heading: false,
      blockquote: false,
      code: false,
      codeBlock: false,
      strike: false,
      link: false,
      horizontalRule: false,
      trailingNode: false,
    }),
    TextAlign.configure({ types: ["paragraph"], alignments: ["left", "center", "right"] }),
  ];
}

/**
 * Keeps a text box within what a slide allows while it is typed in: a
 * change that would take its words past MAX_SLIDE_TEXT_CHARS, or a list
 * past the second level (Tab in a sub-point, or a deep list pasted in), is
 * not made, so every save passes checkSlideText.
 */
export const SlideTextLimits = Extension.create({
  name: "slideTextLimits",
  addProseMirrorPlugins() {
    return [slideTextLimitPlugin()];
  },
});

/** The plugin behind SlideTextLimits: a change that would break a limit is not made. */
export function slideTextLimitPlugin(): Plugin {
  return new Plugin({ filterTransaction: (tr) => !tr.docChanged || slideTextFits(tr.doc) });
}

/** The slide editor's extensions: the slide's schema, kept within its limits as it is typed in. */
export function slideTextEditorExtensions(): AnyExtension[] {
  return [...slideTextExtensions(), SlideTextLimits];
}

/** Whether a text box's words are within a slide's limits: few enough characters, lists no deeper than two. */
export function slideTextFits(node: PmNode): boolean {
  return node.textContent.length <= MAX_SLIDE_TEXT_CHARS && blockProblem(node, 0) !== "deep";
}

let schema: ReturnType<typeof getSchema> | null = null;
/** The ProseMirror schema of a slide's text box, made once. */
export function slideTextSchema() {
  if (!schema) schema = getSchema(slideTextExtensions());
  return schema;
}

export type SlideTextProblem = "shape" | "block" | "attribute" | "deep" | "long";

const isNull = (v: unknown) => v === null || v === undefined;
const ATTRIBUTE_RULES: Record<string, Record<string, (v: unknown) => boolean>> = {
  paragraph: { textAlign: (v) => isNull(v) || v === "left" || v === "center" || v === "right" },
  orderedList: { start: (v) => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= 9999, type: (v) => isNull(v) || v === "1" },
};

/**
 * Whether a text box's words are what a slide allows: only the blocks and
 * marks above, lists no deeper than two, and at most MAX_SLIDE_TEXT_CHARS
 * characters. Answers the words as the schema writes them, so anything the
 * schema does not know is dropped before it is saved.
 */
export function checkSlideText(body: unknown): { ok: true; text: Record<string, unknown> } | { ok: false; problem: SlideTextProblem } {
  if (typeof body !== "object" || body === null || Array.isArray(body) || (body as { type?: unknown }).type !== "doc") {
    return { ok: false, problem: "shape" };
  }
  let node: PmNode;
  try {
    node = PmNode.fromJSON(slideTextSchema(), body as Record<string, unknown>);
    node.check();
  } catch {
    return { ok: false, problem: "block" };
  }
  if (node.textContent.length > MAX_SLIDE_TEXT_CHARS) return { ok: false, problem: "long" };
  const problem = blockProblem(node, 0);
  // As plain objects: ProseMirror builds attributes with no prototype, which a
  // server action's packing sends as a placeholder ("$T"), so a deck read back
  // and saved again would be refused (plain-body.ts; the Mac check of #786).
  return problem ? { ok: false, problem } : { ok: true, text: plainBody(node.toJSON()) as Record<string, unknown> };
}

/** The first thing wrong with a block or anything inside it: an attribute it may not hold, or a list too deep. */
function blockProblem(n: PmNode, lists: number): SlideTextProblem | null {
  const isList = n.type.name === "bulletList" || n.type.name === "orderedList";
  const depth = isList ? lists + 1 : lists;
  if (depth > MAX_LIST_DEPTH) return "deep";
  const rules = ATTRIBUTE_RULES[n.type.name] ?? {};
  for (const [name, value] of Object.entries(n.attrs)) {
    const rule = rules[name];
    if (!rule || !rule(value)) return "attribute";
  }
  let found: SlideTextProblem | null = null;
  n.forEach((child) => {
    if (!found) found = blockProblem(child, depth);
  });
  return found;
}
