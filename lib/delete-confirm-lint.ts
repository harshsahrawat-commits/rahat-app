/**
 * Nothing in Rahat is deleted on one press (the owner, 22 December 2026).
 * These two readings of a screen file make that a check, so a new delete
 * cannot skip the box (components/app/ConfirmDelete.tsx):
 *
 *   - `findBareDeleteButtons`: a button, menu row or link whose words say
 *     delete, remove, discard, erase, forget or clear (written, or a copy
 *     object's entry of that name), and that neither is the box nor opens it.
 *   - `findUnaskedDeletes`: a server action that deletes (by its name) used
 *     anywhere but behind the box's confirming button, whatever its button
 *     says, an icon included.
 *
 * A control that says one of those words and deletes nothing carries
 * `delete-confirm-allow: <reason>` on its line or the line above.
 *
 * Pure: it reads source text, never runs it. What it cannot see is an edit
 * made in the browser whose words come from data (the sheet's Rows & columns
 * menu) or a key press; those ask where they are written, and are drawn and
 * pressed in components/documents/delete-asks.test.ts. A key that only
 * empties cells, or cuts, is typing and does not ask.
 */

import ts from "typescript";
import { hasMarker, screenReader, type SourceReader } from "./screen-words-lint";

export const DELETE_ALLOW = "delete-confirm-allow:";

export type DeleteHit = { file: string; line: number; text: string };

// A label read from a copy object by one of these names says as much as the word itself: `copy.list.remove`.
const DELETE_KEYS: [RegExp, string][] = [
  [/^(delete|deleting)$/i, "delete"],
  [/^(remove|removing)$/i, "remove"],
  [/^(discard|discarding)$/i, "discard"],
  [/^(erase|erasing)$/i, "erase"],
  [/^(forget|forgetting)$/i, "forget"],
  [/^trash$/i, "trash"],
];
const DELETE_WORD = /\b(delete|remove|discard|erase|forget|trash)\b|^\W*(clear|drop)\b/i;

/** The box itself, and the hook's two names for opening it. */
const BOX = new Set(["ConfirmDelete", "ConfirmDeleteSave", "DeleteDialog"]);
const OPEN = "askDelete";

/** Elements a person presses or opens (the same as the wording rules', and the older two-step control). */
const CONTROL = /^(button|summary|option|a|Link|ConfirmRemove|[A-Z]\w*Button)$/;

/** A function that deletes, as Rahat names its server actions. */
const DELETING = /^(delete|remove|discard|forget|erase|unshare|unlink|clear)[A-Z]/;
/** Where a screen's server actions come from. */
const ACTIONS = /^(@\/app\/actions\/|.*parent-api$)/;

type Named = ts.FunctionDeclaration | ts.VariableDeclaration;

const walk = (node: ts.Node, visit: (n: ts.Node) => void) => {
  visit(node);
  ts.forEachChild(node, (child) => walk(child, visit));
};

/** The function a name belongs to: `function save()` or `const save = () => …`. */
function namedFunction(node: ts.Node): Named | undefined {
  if (ts.isFunctionDeclaration(node) && node.name) return node;
  if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name) && node.initializer) {
    const init = node.initializer;
    if (ts.isArrowFunction(init) || ts.isFunctionExpression(init)) return node;
  }
  return undefined;
}

/** The names of the file's functions that open the box, directly or through another of them. */
function askers(sf: ts.SourceFile): Set<string> {
  const bodies = new Map<string, Set<string>>();
  walk(sf, (node) => {
    const fn = namedFunction(node);
    if (!fn?.name) return;
    const called = new Set<string>();
    walk(fn, (n) => {
      if (ts.isCallExpression(n) && ts.isIdentifier(n.expression)) called.add(n.expression.text);
    });
    bodies.set(fn.name.getText(sf), called);
  });
  const found = new Set([OPEN]);
  for (let grew = true; grew; ) {
    grew = false;
    for (const [name, called] of bodies) {
      // A screen's own component calls the hook, but is not itself a way to open the box.
      if (found.has(name) || /^[A-Z]/.test(name)) continue;
      if ([...called].some((c) => found.has(c))) {
        found.add(name);
        grew = true;
      }
    }
  }
  return found;
}

export function findBareDeleteButtons(file: string, source: string, read: SourceReader = () => undefined): DeleteHit[] {
  const { sf, lines, lineOf, wordsOf, childVariants } = screenReader(file, source, read);
  const opens = askers(sf);
  const hits: DeleteHit[] = [];

  /** Whether one of the element's handlers opens the box. */
  const asks = (element: ts.JsxOpeningLikeElement) =>
    element.attributes.properties.some((attr) => {
      if (!ts.isJsxAttribute(attr) || !/^on[A-Z]/.test(attr.name.getText(sf)) || !attr.initializer) return false;
      let found = false;
      walk(attr.initializer, (n) => {
        if (ts.isCallExpression(n) && ts.isIdentifier(n.expression) && opens.has(n.expression.text)) found = true;
        if (ts.isJsxExpression(n) && n.expression && ts.isIdentifier(n.expression) && opens.has(n.expression.text)) found = true;
      });
      return found;
    });

  const attrWords = (element: ts.JsxOpeningLikeElement, wanted: RegExp): string[] =>
    element.attributes.properties.flatMap((attr) => {
      if (!ts.isJsxAttribute(attr) || !attr.initializer || !wanted.test(attr.name.getText(sf))) return [];
      const init = attr.initializer;
      if (ts.isStringLiteral(init)) return [init.text];
      return ts.isJsxExpression(init) && init.expression ? wordsOf(init.expression).map((w) => w.text) : [];
    });

  /**
   * The delete words a button reads from a copy object the check cannot open, by their names:
   * `copy.list.remove`, `words.removing`, `c.delete.label`. Handlers are left out.
   */
  const namedWords = (node: ts.Node): string[] => {
    const out: string[] = [];
    const visit = (n: ts.Node) => {
      if (ts.isJsxAttributes(n)) return;
      if (ts.isPropertyAccessExpression(n) && !ts.isPropertyAccessExpression(n.parent) && wordsOf(n).length === 0) {
        const last = n.name.text;
        const before = ts.isPropertyAccessExpression(n.expression) ? n.expression.name.text : "";
        const key = /^(label|button)$/.test(last) ? before : last;
        const word = DELETE_KEYS.find(([names]) => names.test(key));
        if (word) out.push(word[1]);
      }
      ts.forEachChild(n, visit);
    };
    visit(node);
    return out;
  };

  const report = (element: ts.JsxOpeningLikeElement, end: number, words: string[]) => {
    const said = words.map((w) => w.replace(/\s+/g, " ").trim()).find((w) => DELETE_WORD.test(w));
    if (said === undefined) return;
    const tag = element.tagName.getText(sf);
    if (BOX.has(tag) || asks(element)) return;
    const line = lineOf(element.getStart(sf));
    if (hasMarker(lines, line, lineOf(end), DELETE_ALLOW)) return;
    hits.push({ file, line, text: said });
  };

  const readElement = (element: ts.JsxOpeningLikeElement, children: ts.NodeArray<ts.JsxChild> | undefined) => {
    const tag = element.tagName.getText(sf);
    const control = CONTROL.test(tag);
    const own = children ? childVariants(children).map((v) => v.text) : [];
    const words = [
      // The props a button's words come in.
      ...attrWords(element, /^(label|submit|submitLabel|confirmLabel)$/),
      // What a button says on itself, or, for an icon alone, to a screen reader and on hover.
      ...(control ? [...own, ...(own.some((w) => /\p{L}/u.test(w)) ? [] : attrWords(element, /^(aria-label|ariaLabel|title)$/))] : []),
      // The same, where the words are a copy object's and only their names can be read.
      ...element.attributes.properties.flatMap((a) =>
        ts.isJsxAttribute(a) && /^(label|submit|submitLabel|confirmLabel)$/.test(a.name.getText(sf)) && a.initializer && ts.isJsxExpression(a.initializer) && a.initializer.expression
          ? namedWords(a.initializer.expression)
          : [],
      ),
      ...(control ? (children ?? ([] as ts.JsxChild[])).flatMap((c) => namedWords(c)) : []),
    ];
    report(element, element.getEnd(), words);
  };

  walk(sf, (node) => {
    if (ts.isJsxElement(node)) readElement(node.openingElement, node.children);
    else if (ts.isJsxSelfClosingElement(node)) readElement(node, undefined);
  });
  return hits;
}

/** Whether this use of a deleting action can only run after the box's confirming button. */
function behindTheBox(
  use: ts.Node,
  sf: ts.SourceFile,
  opens: Set<string>,
  usesOf: (fn: Named) => ts.Identifier[],
  seen: Set<Named>,
): boolean {
  for (let node: ts.Node = use; node.parent; node = node.parent) {
    const parent: ts.Node = node.parent;
    // <ConfirmDelete onConfirm={…}>, <DeleteDialog onConfirm={…}> and <ConfirmDeleteSave action={…}>.
    if (ts.isJsxAttribute(parent) && /^(onConfirm|action)$/.test(parent.name.getText(sf))) {
      if (BOX.has(parent.parent.parent.tagName.getText(sf))) return true;
    }
    // askDelete({ what, onConfirm: … }), or the same through a function of the screen's own.
    if ((ts.isPropertyAssignment(parent) || ts.isShorthandPropertyAssignment(parent)) && parent.name.getText(sf) === "onConfirm") {
      const call = parent.parent.parent;
      if (ts.isCallExpression(call) && ts.isIdentifier(call.expression) && opens.has(call.expression.text)) return true;
    }
    // ask("the row", () => …): the function given to a screen's own asker is its confirming step.
    if (ts.isCallExpression(parent) && ts.isIdentifier(parent.expression) && parent.expression.text !== OPEN && opens.has(parent.expression.text) && ts.isArrowFunction(node)) {
      return true;
    }
    // Inside a function of the file: every use of that function must be behind the box.
    const fn = namedFunction(node);
    if (fn && !/^[A-Z]/.test(fn.name!.getText(sf))) {
      if (seen.has(fn)) return true;
      seen.add(fn);
      const uses = usesOf(fn);
      return uses.length > 0 && uses.every((u) => behindTheBox(u, sf, opens, usesOf, seen));
    }
  }
  return false;
}

export function findUnaskedDeletes(file: string, source: string): DeleteHit[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = source.split("\n");
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

  const deleting = new Set<string>();
  walk(sf, (node) => {
    if (!ts.isImportDeclaration(node) || !ts.isStringLiteral(node.moduleSpecifier) || !ACTIONS.test(node.moduleSpecifier.text)) return;
    if (node.importClause?.isTypeOnly) return;
    const bindings = node.importClause?.namedBindings;
    if (bindings && ts.isNamedImports(bindings)) {
      for (const el of bindings.elements) if (!el.isTypeOnly && DELETING.test(el.name.text)) deleting.add(el.name.text);
    }
  });
  if (deleting.size === 0) return [];

  /** Every place a name is used as a value: not where it is declared, imported, or only named as a type. */
  const uses = new Map<string, ts.Identifier[]>();
  walk(sf, (node) => {
    if (!ts.isIdentifier(node)) return;
    const p = node.parent;
    if (ts.isImportSpecifier(p) || ts.isTypeQueryNode(p) || ts.isTypeReferenceNode(p)) return;
    if ((ts.isFunctionDeclaration(p) || ts.isVariableDeclaration(p) || ts.isPropertyAssignment(p) || ts.isPropertyAccessExpression(p) || ts.isJsxAttribute(p)) && p.name === node) return;
    uses.set(node.text, [...(uses.get(node.text) ?? []), node]);
  });

  const opens = askers(sf);
  const usesOf = (fn: Named) => uses.get(fn.name!.getText(sf)) ?? [];
  const hits: DeleteHit[] = [];
  for (const name of deleting) {
    for (const use of uses.get(name) ?? []) {
      const line = lineOf(use);
      if (hasMarker(lines, line, line, DELETE_ALLOW)) continue;
      if (!behindTheBox(use, sf, opens, usesOf, new Set())) hits.push({ file, line, text: name });
    }
  }
  return hits.sort((a, b) => a.line - b.line);
}
