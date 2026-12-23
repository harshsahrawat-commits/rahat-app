/**
 * Two of the owner's wording rules, made checks so that a new screen cannot
 * break them (CLAUDE.md, "Working with the owner"):
 *
 *   - Buttons and labels are one plain word, two at most (the owner, 8 and
 *     9 December 2026). `findLongControlWords` reads the words on every
 *     button, link, fold-open line, menu option and field label of one file.
 *   - Say substitution, never cover (the owner, 21 November 2026).
 *     `findCoverWords` reads every piece of text a screen can show.
 *
 * Rahat's code still holds old words that the sweep has not reached, so the
 * scan test (`lib/screen-words-lint.test.ts`) compares what it finds with a
 * list of the words already there (`lib/screen-words-baseline.json`): a word
 * on that list passes, a new one fails, and a word that has been fixed must
 * leave the list, so the list only ever shrinks.
 *
 * A deliberate exception carries a marker with its reason on the same line,
 * the line above, or the line of the copy entry that holds the words:
 * `button-words-allow: <reason>` (for example a clear form that needs three
 * words, which CLAUDE.md allows when the pull request says so) or
 * `cover-word-allow: <reason>` (for example "covers" in its everyday sense).
 *
 * Pure and deterministic: it reads source text, never runs it. Words held in a
 * copy object (`w.save` where `const w = SIGNING_WORDS` and SIGNING_WORDS is
 * imported) are followed one file deep through `readSource`.
 */

import path from "node:path";
import ts from "typescript";

export const BUTTON_ALLOW = "button-words-allow:";
export const COVER_ALLOW = "cover-word-allow:";

export type WordHit = {
  /** Repository-relative path of the screen file. */
  file: string;
  /** 1-based line of the element (or of the string, for cover). */
  line: number;
  /** The words as a person reads them. */
  text: string;
};

/** Reads another file of the repository by its repository-relative path; undefined when it does not exist. */
export type SourceReader = (repoPath: string) => string | undefined;

/** Elements whose own text is a control a person presses or opens. */
const CONTROL_TAG = /^(button|summary|option|label|a|Link|[A-Z]\w*Button)$/;
/** Elements whose `label` prop is shown as a field label or a control's words. */
const LABEL_PROP_TAG = /(Field|Input|Select|Textarea|Checkbox|Radio|Toggle|Switch|Button)/;

/** How many words a control's text has: brackets such as "(optional)" or "(3)" and tokens with no letter are not words. */
export function countWords(text: string): number {
  return text
    .replace(/&#?\w+;/g, " ")
    .replace(/\([^)]*\)/g, " ")
    .split(/\s+/)
    .filter((t) => /\p{L}/u.test(t)).length;
}

function unwrap(expr: ts.Expression): ts.Expression {
  let e = expr;
  while (ts.isAsExpression(e) || ts.isSatisfiesExpression(e) || ts.isParenthesizedExpression(e) || ts.isTypeAssertionExpression(e)) {
    e = e.expression;
  }
  return e;
}

/** "a.b.c" for an identifier or a chain of property reads, else undefined. */
function chainOf(expr: ts.Expression): string | undefined {
  const e = unwrap(expr);
  if (ts.isIdentifier(e)) return e.text;
  if (ts.isPropertyAccessExpression(e)) {
    const left = chainOf(e.expression);
    return left === undefined ? undefined : `${left}.${e.name.text}`;
  }
  return undefined;
}

function stringOf(expr: ts.Expression): string | undefined {
  const e = unwrap(expr);
  if (ts.isStringLiteral(e) || ts.isNoSubstitutionTemplateLiteral(e)) return e.text;
  return undefined;
}

type Entry = { text: string; line: number; file: string };

/** What one file declares: its copy entries by path ("WORDS.save"), its aliases and its imports. */
type FileFacts = {
  sf: ts.SourceFile;
  lines: string[];
  entries: Map<string, Entry>;
  aliases: Map<string, string>;
  imports: Map<string, { from: string; name: string }>;
};

function resolveImport(fromFile: string, spec: string, read: SourceReader): string | undefined {
  let base: string;
  if (spec.startsWith("@/")) base = spec.slice(2);
  else if (spec.startsWith(".")) base = path.posix.join(path.posix.dirname(fromFile), spec);
  else return undefined;
  for (const candidate of [base, `${base}.ts`, `${base}.tsx`, `${base}/index.ts`, `${base}/index.tsx`]) {
    if (/\.tsx?$/.test(candidate) && read(candidate) !== undefined) return candidate;
  }
  return undefined;
}

function factsOf(file: string, source: string, read: SourceReader): FileFacts {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const entries = new Map<string, Entry>();
  const aliases = new Map<string, string>();
  // A name declared twice in one file (two functions that each have a `const t`)
  // cannot be told apart without scopes, so it is never followed.
  const declared = new Map<string, number>();
  const imports = new Map<string, { from: string; name: string }>();
  const lineOf = (n: ts.Node) => sf.getLineAndCharacterOfPosition(n.getStart(sf)).line + 1;

  const flatten = (prefix: string, obj: ts.ObjectLiteralExpression) => {
    for (const prop of obj.properties) {
      if (!ts.isPropertyAssignment(prop)) continue;
      const key = ts.isIdentifier(prop.name) || ts.isStringLiteral(prop.name) ? prop.name.text : undefined;
      if (key === undefined) continue;
      const value = unwrap(prop.initializer);
      const text = stringOf(value);
      if (text !== undefined) entries.set(`${prefix}.${key}`, { text, line: lineOf(prop), file });
      else if (ts.isObjectLiteralExpression(value)) flatten(`${prefix}.${key}`, value);
    }
  };

  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) && ts.isStringLiteral(node.moduleSpecifier)) {
      const from = resolveImport(file, node.moduleSpecifier.text, read);
      const bindings = node.importClause?.namedBindings;
      if (from && bindings && ts.isNamedImports(bindings)) {
        for (const el of bindings.elements) imports.set(el.name.text, { from, name: (el.propertyName ?? el.name).text });
      }
    }
    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) declared.set(node.name.text, (declared.get(node.name.text) ?? 0) + 1);
    if (ts.isVariableDeclaration(node) && ts.isObjectBindingPattern(node.name)) {
      for (const el of node.name.elements) if (ts.isIdentifier(el.name)) declared.set(el.name.text, (declared.get(el.name.text) ?? 0) + 1);
    }
    if (ts.isVariableDeclaration(node) && node.initializer) {
      const init = unwrap(node.initializer);
      if (ts.isIdentifier(node.name)) {
        const text = stringOf(init);
        if (text !== undefined) entries.set(node.name.text, { text, line: lineOf(node), file });
        else if (ts.isObjectLiteralExpression(init)) flatten(node.name.text, init);
        else {
          const chain = chainOf(init);
          if (chain !== undefined && chain !== node.name.text) aliases.set(node.name.text, chain);
        }
      } else if (ts.isObjectBindingPattern(node.name)) {
        const chain = chainOf(init);
        if (chain !== undefined) {
          for (const el of node.name.elements) {
            if (!ts.isIdentifier(el.name) || el.dotDotDotToken) continue;
            const key = el.propertyName && ts.isIdentifier(el.propertyName) ? el.propertyName.text : el.name.text;
            aliases.set(el.name.text, `${chain}.${key}`);
          }
        }
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  for (const [name, count] of declared) {
    if (count < 2) continue;
    aliases.delete(name);
    for (const key of [...entries.keys()]) if (key === name || key.startsWith(`${name}.`)) entries.delete(key);
  }
  return { sf, lines: source.split("\n"), entries, aliases, imports };
}

/** Looks a chain such as "w.save" up through aliases and one import; returns the entry or undefined. */
function lookup(chain: string, facts: FileFacts, read: SourceReader, cache: Map<string, FileFacts>): Entry | undefined {
  let current = chain;
  for (let i = 0; i < 6; i++) {
    const found = facts.entries.get(current);
    if (found) return found;
    const root = current.split(".")[0];
    const rest = current.slice(root.length);
    const alias = facts.aliases.get(root);
    if (alias !== undefined) {
      current = alias + rest;
      continue;
    }
    const imported = facts.imports.get(root);
    if (!imported) return undefined;
    let other = cache.get(imported.from);
    if (!other) {
      const src = read(imported.from);
      if (src === undefined) return undefined;
      other = factsOf(imported.from, src, read);
      cache.set(imported.from, other);
    }
    return other.entries.get(imported.name + rest);
  }
  return undefined;
}

function tagName(node: ts.JsxOpeningLikeElement): string {
  return node.tagName.getText();
}

/** A line that holds only a comment, so a marker there speaks for the line below. */
const COMMENT_ONLY = /^\s*(\/\/|\/\*|\{\s*\/\*|\*)/;

/**
 * Whether a marker with a reason stands on the lines of an element, or alone
 * on the line above it. The reason is read only inside the comment (up to its
 * `*\/`), so the words of a button after it never count as one.
 */
export function hasMarker(lines: string[], fromLine: number, toLine: number, marker: string): boolean {
  const reasoned = (raw: string) => {
    const at = raw.indexOf(marker);
    if (at === -1) return false;
    const after = raw.slice(at + marker.length);
    const end = after.indexOf("*/");
    return /\p{L}/u.test(end === -1 ? after : after.slice(0, end));
  };
  const above = lines[fromLine - 2];
  if (above !== undefined && COMMENT_ONLY.test(above) && !/[<>]/.test(above.replace(/\{?\/\*|\*\/\}?/g, "")) && reasoned(above)) return true;
  for (let l = fromLine; l <= toLine; l++) if (reasoned(lines[l - 1] ?? "")) return true;
  return false;
}

/**
 * One screen file, read once: its tree and lines, and how to work out the
 * words an element shows, following copy objects one file deep. The delete
 * check (lib/delete-confirm-lint.ts) reads screens through this too.
 */
export function screenReader(file: string, source: string, read: SourceReader = () => undefined) {
  const cache = new Map<string, FileFacts>();
  const facts = factsOf(file, source, read);
  cache.set(file, facts);
  const { sf } = facts;
  const lineOf = (pos: number) => sf.getLineAndCharacterOfPosition(pos).line + 1;

  /**
   * The words one expression can show and where each was written: one for a
   * string or a copy entry, two for `pending ? "Saving…" : "Save"`, none when
   * the code does not say (a name, a count).
   */
  const wordsOf = (expr: ts.Expression): Entry[] => {
    const e = unwrap(expr);
    if (ts.isConditionalExpression(e)) return [...wordsOf(e.whenTrue), ...wordsOf(e.whenFalse)];
    if (ts.isBinaryExpression(e) && (e.operatorToken.kind === ts.SyntaxKind.BarBarToken || e.operatorToken.kind === ts.SyntaxKind.QuestionQuestionToken)) {
      return [...wordsOf(e.left), ...wordsOf(e.right)];
    }
    const text = stringOf(e);
    if (text !== undefined) return [{ text, line: lineOf(e.getStart(sf)), file }];
    const chain = chainOf(e);
    const found = chain === undefined ? undefined : lookup(chain, facts, read, cache);
    return found ? [found] : [];
  };

  /**
   * Every way the children of an element can read: text, copy entries, both
   * sides of a choice, and the text of a single tag wrapped round the words
   * (<span>Save</span>). A control that holds several tags (a title and a line
   * that explains it, or a field inside its label) is read only from its own
   * text, because the explaining line is a sentence beside the words.
   */
  const childVariants = (children: ts.NodeArray<ts.JsxChild>): { text: string; sources: Entry[] }[] => {
    const tags = children.filter((c) => ts.isJsxElement(c) || ts.isJsxSelfClosingElement(c));
    const readInside = tags.length === 1 && ts.isJsxElement(tags[0]) && children.every((c) => !ts.isJsxText(c) || c.text.trim() === "");
    let variants: { text: string; sources: Entry[] }[] = [{ text: "", sources: [] }];
    const add = (options: { text: string; sources: Entry[] }[]) => {
      if (options.length === 0) return;
      const next: { text: string; sources: Entry[] }[] = [];
      for (const v of variants) for (const o of options) next.push({ text: `${v.text} ${o.text}`, sources: [...v.sources, ...o.sources] });
      variants = next.slice(0, 16);
    };
    for (const child of children) {
      if (ts.isJsxText(child)) add([{ text: child.text, sources: [] }]);
      else if (ts.isJsxExpression(child) && child.expression) add(wordsOf(child.expression).map((w) => ({ text: w.text, sources: [w] })));
      else if (ts.isJsxElement(child) && readInside) add(childVariants(child.children));
    }
    return variants;
  };

  return { sf, lines: facts.lines, cache, lineOf, wordsOf, childVariants };
}

/**
 * Every button, link, fold-open line, menu option and field label in one
 * screen file whose words, as a person reads them, run past two. Names and
 * counts written as {…} are not words; words kept in a copy file are followed.
 */
export function findLongControlWords(file: string, source: string, read: SourceReader = () => undefined): WordHit[] {
  const { sf, lines, cache, lineOf, wordsOf, childVariants } = screenReader(file, source, read);
  const hits: WordHit[] = [];

  const report = (text: string, start: number, end: number, sources: Entry[]) => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (countWords(clean) <= 2) return;
    if (hasMarker(lines, lineOf(start), lineOf(end), BUTTON_ALLOW)) return;
    for (const s of sources) {
      if (s.line >= lineOf(start) && s.line <= lineOf(end) && s.file === file) continue;
      const at = s.file === file ? lines : cache.get(s.file)?.lines ?? [];
      if (hasMarker(at, s.line, s.line, BUTTON_ALLOW)) return;
    }
    hits.push({ file, line: lineOf(start), text: clean });
  };

  const visit = (node: ts.Node) => {
    if (ts.isJsxElement(node) && CONTROL_TAG.test(tagName(node.openingElement))) {
      for (const v of childVariants(node.children)) report(v.text, node.getStart(sf), node.openingElement.getEnd(), v.sources);
    }
    if (ts.isJsxOpeningElement(node) || ts.isJsxSelfClosingElement(node)) {
      const tag = tagName(node);
      for (const attr of node.attributes.properties) {
        if (!ts.isJsxAttribute(attr) || !attr.initializer) continue;
        const name = attr.name.getText();
        // `label` on a field or a button; `confirmLabel`, `pendingLabel` and the like on a button;
        // `value` on <input type="submit">, which is the button's words.
        const shown =
          (LABEL_PROP_TAG.test(tag) && (name === "label" || (/Button/.test(tag) && /^[a-z]\w*Label$/.test(name)))) ||
          (tag === "input" && name === "value" && /type=["'](submit|button|reset)["']/.test(node.getText(sf)));
        if (!shown) continue;
        const init = attr.initializer;
        const words = ts.isStringLiteral(init)
          ? [{ text: init.text, line: lineOf(init.getStart(sf)), file }]
          : ts.isJsxExpression(init) && init.expression
            ? wordsOf(init.expression)
            : [];
        for (const w of words) report(w.text, attr.getStart(sf), attr.getEnd(), [w]);
      }
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

/** Attribute values that are code, never shown: a class name, an address, an id. */
const CODE_ATTRS = new Set(["className", "href", "src", "id", "key", "rel", "type", "htmlFor", "name", "role", "as", "path", "d", "viewBox", "fill", "stroke", "data-testid", "value", "method", "action", "target"]);

/** "cover", "covers", "covered", "covering" as a word of its own, not "discover", "object-cover", "/cover" or "arrange_cover". */
const COVER_WORD = /(?<![\w\-/])cover(s|ed|ing)?(?![\w\-/])/i;
/** A string that is code (an enum value, a route, a key): one lowercase token. */
const CODE_TOKEN = /^[a-z0-9_\-/.:[\]]+$/;

/** Database query parts and log lines: text no person is shown. */
const QUERY_METHODS = new Set(["select", "from", "rpc", "eq", "neq", "in", "is", "order", "filter", "match", "or", "not", "channel", "on"]);
function isNeverShown(call: ts.CallExpression): boolean {
  const callee = call.expression;
  if (!ts.isPropertyAccessExpression(callee)) return false;
  if (ts.isIdentifier(callee.expression) && callee.expression.text === "console") return true;
  return QUERY_METHODS.has(callee.name.text);
}

/** Every piece of text a person can be shown in one file that says "cover". */
export function findCoverWords(file: string, source: string): WordHit[] {
  const sf = ts.createSourceFile(file, source, ts.ScriptTarget.Latest, true, file.endsWith(".tsx") ? ts.ScriptKind.TSX : ts.ScriptKind.TS);
  const lines = source.split("\n");
  const hits: WordHit[] = [];
  const check = (node: ts.Node, text: string) => {
    const clean = text.replace(/\s+/g, " ").trim();
    if (!COVER_WORD.test(clean) || CODE_TOKEN.test(clean)) return;
    const start = sf.getLineAndCharacterOfPosition(node.getStart(sf)).line + 1;
    const end = sf.getLineAndCharacterOfPosition(node.getEnd()).line + 1;
    if (hasMarker(lines, start, end, COVER_ALLOW)) return;
    hits.push({ file, line: start, text: clean.length > 120 ? `${clean.slice(0, 117)}...` : clean });
  };
  const visit = (node: ts.Node) => {
    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) return;
    if (ts.isJsxAttribute(node) && CODE_ATTRS.has(node.name.getText())) {
      // Except the words on <input type="submit" value="…">, which a person reads.
      const owner = node.parent.parent;
      if (!(node.name.getText() === "value" && /^input$/.test(owner.tagName.getText()) && /type=["'](submit|button|reset)["']/.test(owner.getText(sf)))) return;
    }
    if (ts.isCallExpression(node) && isNeverShown(node)) return;
    if (ts.isPropertyAssignment(node)) {
      // The key is code; only the value can be shown.
      visit(node.initializer);
      return;
    }
    if (ts.isCallExpression(node) && ts.isIdentifier(node.expression) && node.expression.text === "require") return;
    if (ts.isJsxText(node)) check(node, node.text);
    else if (ts.isStringLiteral(node) || ts.isNoSubstitutionTemplateLiteral(node)) {
      if (!ts.isLiteralTypeNode(node.parent)) check(node, node.text);
    } else if (ts.isTemplateExpression(node)) {
      check(node, [node.head.text, ...node.templateSpans.map((s) => s.literal.text)].join(" "));
    }
    ts.forEachChild(node, visit);
  };
  visit(sf);
  return hits;
}

/** A list of words per file, as the baseline holds it, sorted so it diffs cleanly. */
export type WordList = Record<string, string[]>;

export function toWordList(hits: WordHit[]): WordList {
  const out: WordList = {};
  for (const h of hits) (out[h.file] ??= []).push(h.text);
  const sorted: WordList = {};
  for (const file of Object.keys(out).sort()) sorted[file] = out[file].sort();
  return sorted;
}

/**
 * Compares what the code holds now with the baseline. `added` are new words
 * that break the rule; `fixed` are baseline words the code no longer holds,
 * which must leave the baseline so it cannot be used up again.
 */
export function compareWithBaseline(now: WordList, baseline: WordList): { added: string[]; fixed: string[] } {
  const added: string[] = [];
  const fixed: string[] = [];
  for (const file of new Set([...Object.keys(now), ...Object.keys(baseline)])) {
    const left = [...(baseline[file] ?? [])];
    for (const text of now[file] ?? []) {
      const at = left.indexOf(text);
      if (at === -1) added.push(`${file}: "${text}"`);
      else left.splice(at, 1);
    }
    for (const text of left) fixed.push(`${file}: "${text}"`);
  }
  return { added, fixed };
}
