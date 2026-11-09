/**
 * Reading and writing a formula of a Rahat sheet, in Excel's own spelling
 * ("=SUM(C2:C41)", "=IF(G2/4>=91,\"A1\",\"A2\")", "=Marks!C42",
 * "='Unit Test 2'!C2"), so formulas survive the Excel download and come in
 * when pasted from Excel or Google Sheets (the sheet plan,
 * /mnt/project-files/step-4/sheet-plan.md).
 *
 * parseFormula() turns the words after "=" into a tree; writeFormula() turns
 * a tree back into words, which is how references are moved when rows are
 * added, removed or sorted (./shift.ts). Excel's order of operations holds:
 * comparisons, then &, then + and -, then * and /, then ^ (left to right, as
 * Excel does: 2^3^2 is 64), then %, then a leading minus (-2^2 is 4).
 * Whole-column references (C:C), the space and comma operators and array
 * formulas are not read: a formula that uses them shows #ERROR!.
 *
 * Pure: the sheet page and Rahat's server read formulas the same way.
 */

import { columnIndex, columnName, MAX_COLS, MAX_ROWS } from "./address";
import { ERROR_CODES, type ErrorCode } from "./values";

/** One corner of a reference: its place, and whether each part is fixed with a dollar sign. */
export type RefCorner = { row: number; col: number; rowFixed: boolean; colFixed: boolean };

export type Node =
  | { type: "number"; value: number }
  | { type: "string"; value: string }
  | { type: "boolean"; value: boolean }
  | { type: "error"; value: ErrorCode }
  /** A left-out argument, as in IF(A1,,1). */
  | { type: "empty" }
  /** One cell, on another tab when `tab` is set. */
  | { type: "ref"; tab?: string; at: RefCorner }
  /** A rectangle of cells, top-left first. */
  | { type: "range"; tab?: string; from: RefCorner; to: RefCorner }
  | { type: "unary"; op: "-" | "+"; arg: Node }
  | { type: "percent"; arg: Node }
  | { type: "binary"; op: BinaryOp; left: Node; right: Node }
  | { type: "call"; name: string; args: Node[] }
  /** Brackets the person typed, kept so the formula reads back as written. */
  | { type: "group"; arg: Node };

export type BinaryOp = "+" | "-" | "*" | "/" | "^" | "&" | "=" | "<>" | "<" | ">" | "<=" | ">=";

/** The longest formula, in characters, and the deepest brackets a formula may nest. */
export const MAX_FORMULA_CHARS = 2000;
const MAX_DEPTH = 64;

export type ParseResult = { ok: true; node: Node } | { ok: false };

type Token =
  | { kind: "number"; value: number }
  | { kind: "string"; value: string }
  | { kind: "error"; value: ErrorCode }
  | { kind: "word"; value: string }
  | { kind: "tab"; value: string }
  | { kind: "op"; value: string }
  | { kind: "end" };

class Unreadable extends Error {}

function tokenize(text: string): Token[] {
  const tokens: Token[] = [];
  let i = 0;
  while (i < text.length) {
    const ch = text[i]!;
    if (/\s/.test(ch)) {
      i += 1;
      continue;
    }
    if (ch === '"') {
      let value = "";
      i += 1;
      for (;;) {
        if (i >= text.length) throw new Unreadable();
        if (text[i] === '"') {
          if (text[i + 1] === '"') {
            value += '"';
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        value += text[i];
        i += 1;
      }
      tokens.push({ kind: "string", value });
      continue;
    }
    if (ch === "'") {
      // A quoted tab name: 'Unit Test 2'!C2, with '' for a quote inside.
      let value = "";
      i += 1;
      for (;;) {
        if (i >= text.length) throw new Unreadable();
        if (text[i] === "'") {
          if (text[i + 1] === "'") {
            value += "'";
            i += 2;
            continue;
          }
          i += 1;
          break;
        }
        value += text[i];
        i += 1;
      }
      if (text[i] !== "!" || value === "") throw new Unreadable();
      i += 1;
      tokens.push({ kind: "tab", value });
      continue;
    }
    if (ch === "#") {
      const code = ERROR_CODES.find((c) => text.slice(i, i + c.length).toUpperCase() === c);
      if (!code) throw new Unreadable();
      tokens.push({ kind: "error", value: code });
      i += code.length;
      continue;
    }
    const num = /^(\d+\.?\d*|\.\d+)([eE][+-]?\d+)?/.exec(text.slice(i));
    if (num) {
      tokens.push({ kind: "number", value: Number(num[0]) });
      i += num[0].length;
      continue;
    }
    const word = /^[A-Za-z_$][A-Za-z0-9_.$]*/.exec(text.slice(i));
    if (word) {
      i += word[0].length;
      if (text[i] === "!") {
        i += 1;
        tokens.push({ kind: "tab", value: word[0] });
      } else {
        tokens.push({ kind: "word", value: word[0] });
      }
      continue;
    }
    const two = text.slice(i, i + 2);
    if (two === "<>" || two === "<=" || two === ">=") {
      tokens.push({ kind: "op", value: two });
      i += 2;
      continue;
    }
    if ("+-*/^&=<>%(),:".includes(ch)) {
      tokens.push({ kind: "op", value: ch });
      i += 1;
      continue;
    }
    throw new Unreadable();
  }
  tokens.push({ kind: "end" });
  return tokens;
}

const CORNER = /^(\$?)([A-Za-z]{1,3})(\$?)([1-9][0-9]{0,6})$/;

/** A corner such as "$B4", or null when the word is not a cell's address. */
function readCorner(word: string): RefCorner | null {
  const m = CORNER.exec(word);
  if (!m) return null;
  const col = columnIndex(m[2]!);
  const row = Number(m[4]) - 1;
  if (col < 0) return null;
  return { row, col, rowFixed: m[3] === "$", colFixed: m[1] === "$" };
}

function inLimits(c: RefCorner): boolean {
  return c.row >= 0 && c.row < MAX_ROWS && c.col >= 0 && c.col < MAX_COLS;
}

class Parser {
  private at = 0;
  private depth = 0;
  constructor(private readonly tokens: Token[]) {}

  private peek(): Token {
    return this.tokens[this.at]!;
  }
  private next(): Token {
    const t = this.tokens[this.at]!;
    this.at += 1;
    return t;
  }
  private isOp(value: string): boolean {
    const t = this.peek();
    return t.kind === "op" && t.value === value;
  }
  private expectOp(value: string) {
    if (!this.isOp(value)) throw new Unreadable();
    this.at += 1;
  }

  whole(): Node {
    const node = this.comparison();
    if (this.peek().kind !== "end") throw new Unreadable();
    return node;
  }

  private comparison(): Node {
    let left = this.concat();
    for (;;) {
      const t = this.peek();
      if (t.kind === "op" && ["=", "<>", "<", ">", "<=", ">="].includes(t.value)) {
        this.at += 1;
        left = { type: "binary", op: t.value as BinaryOp, left, right: this.concat() };
      } else return left;
    }
  }
  private concat(): Node {
    let left = this.additive();
    while (this.isOp("&")) {
      this.at += 1;
      left = { type: "binary", op: "&", left, right: this.additive() };
    }
    return left;
  }
  private additive(): Node {
    let left = this.multiplicative();
    while (this.isOp("+") || this.isOp("-")) {
      const op = (this.next() as { value: string }).value as BinaryOp;
      left = { type: "binary", op, left, right: this.multiplicative() };
    }
    return left;
  }
  private multiplicative(): Node {
    let left = this.exponent();
    while (this.isOp("*") || this.isOp("/")) {
      const op = (this.next() as { value: string }).value as BinaryOp;
      left = { type: "binary", op, left, right: this.exponent() };
    }
    return left;
  }
  private exponent(): Node {
    let left = this.percent();
    while (this.isOp("^")) {
      this.at += 1;
      left = { type: "binary", op: "^", left, right: this.percent() };
    }
    return left;
  }
  private percent(): Node {
    let node = this.unary();
    while (this.isOp("%")) {
      this.at += 1;
      node = { type: "percent", arg: node };
    }
    return node;
  }
  private unary(): Node {
    if (this.isOp("-") || this.isOp("+")) {
      const op = (this.next() as { value: string }).value as "-" | "+";
      this.enter();
      const arg = this.unary();
      this.depth -= 1;
      return { type: "unary", op, arg };
    }
    return this.primary();
  }
  private enter() {
    this.depth += 1;
    if (this.depth > MAX_DEPTH) throw new Unreadable();
  }

  private primary(): Node {
    const t = this.next();
    switch (t.kind) {
      case "number":
        return { type: "number", value: t.value };
      case "string":
        return { type: "string", value: t.value };
      case "error":
        return { type: "error", value: t.value };
      case "tab": {
        const w = this.next();
        if (w.kind !== "word") throw new Unreadable();
        return this.reference(w.value, t.value);
      }
      case "word": {
        if (this.isOp("(")) return this.call(t.value);
        const up = t.value.toUpperCase();
        if (up === "TRUE" || up === "FALSE") return { type: "boolean", value: up === "TRUE" };
        return this.reference(t.value, undefined);
      }
      case "op":
        if (t.value === "(") {
          this.enter();
          const arg = this.comparison();
          this.expectOp(")");
          this.depth -= 1;
          return { type: "group", arg };
        }
        throw new Unreadable();
      default:
        throw new Unreadable();
    }
  }

  private reference(word: string, tab: string | undefined): Node {
    const from = readCorner(word);
    if (!from) {
      // A word that is no address, function or TRUE/FALSE: Excel's #NAME?.
      if (tab !== undefined) throw new Unreadable();
      return { type: "error", value: "#NAME?" };
    }
    if (!this.isOp(":")) {
      return inLimits(from) ? withTab({ type: "ref", at: from }, tab) : { type: "error", value: "#REF!" };
    }
    this.at += 1;
    const w = this.next();
    const to = w.kind === "word" ? readCorner(w.value) : null;
    if (!to) throw new Unreadable();
    if (!inLimits(from) || !inLimits(to)) return { type: "error", value: "#REF!" };
    return withTab(ordered(from, to), tab);
  }

  private call(word: string): Node {
    this.expectOp("(");
    this.enter();
    const args: Node[] = [];
    if (this.isOp(")")) {
      this.at += 1;
      this.depth -= 1;
      return { type: "call", name: word.toUpperCase(), args };
    }
    for (;;) {
      if (this.isOp(",") || this.isOp(")")) args.push({ type: "empty" });
      else args.push(this.comparison());
      if (this.isOp(",")) {
        this.at += 1;
        continue;
      }
      this.expectOp(")");
      break;
    }
    this.depth -= 1;
    return { type: "call", name: word.toUpperCase(), args };
  }
}

function withTab<T extends { type: "ref" | "range" }>(node: T, tab: string | undefined): T {
  return tab === undefined ? node : { ...node, tab };
}

/** A range with its top-left corner first, each corner keeping its own dollar signs per row and column. */
export function ordered(a: RefCorner, b: RefCorner): Extract<Node, { type: "range" }> {
  const [top, bottom] = a.row <= b.row ? [a, b] : [b, a];
  const [left, right] = a.col <= b.col ? [a, b] : [b, a];
  return {
    type: "range",
    from: { row: top.row, rowFixed: top.rowFixed, col: left.col, colFixed: left.colFixed },
    to: { row: bottom.row, rowFixed: bottom.rowFixed, col: right.col, colFixed: right.colFixed },
  };
}

/** The tree of a formula, from its words with or without the leading "=". */
export function parseFormula(formula: string): ParseResult {
  const text = formula.startsWith("=") ? formula.slice(1) : formula;
  if (text.trim() === "" || formula.length > MAX_FORMULA_CHARS) return { ok: false };
  try {
    return { ok: true, node: new Parser(tokenize(text)).whole() };
  } catch (e) {
    if (e instanceof Unreadable) return { ok: false };
    throw e;
  }
}

/** A tab's name as a formula writes it: Marks!, or 'Unit Test 2'! when it needs quotes. */
export function tabPrefix(name: string): string {
  const plain = /^[A-Za-z_][A-Za-z0-9_.]*$/.test(name) && !CORNER.test(name) && !/^(TRUE|FALSE)$/i.test(name);
  return plain ? `${name}!` : `'${name.replace(/'/g, "''")}'!`;
}

function cornerText(c: RefCorner): string {
  return `${c.colFixed ? "$" : ""}${columnName(c.col)}${c.rowFixed ? "$" : ""}${c.row + 1}`;
}

function numberLiteral(n: number): string {
  return String(n).replace("e+", "E+").replace("e-", "E-");
}

/** A tree written back as words, with the leading "=". */
export function writeFormula(node: Node): string {
  return `=${write(node)}`;
}

function write(node: Node): string {
  switch (node.type) {
    case "number":
      return numberLiteral(node.value);
    case "string":
      return `"${node.value.replace(/"/g, '""')}"`;
    case "boolean":
      return node.value ? "TRUE" : "FALSE";
    case "error":
      return node.value;
    case "empty":
      return "";
    case "ref":
      return `${node.tab === undefined ? "" : tabPrefix(node.tab)}${cornerText(node.at)}`;
    case "range":
      return `${node.tab === undefined ? "" : tabPrefix(node.tab)}${cornerText(node.from)}:${cornerText(node.to)}`;
    case "unary":
      return `${node.op}${write(node.arg)}`;
    case "percent":
      return `${write(node.arg)}%`;
    case "binary":
      return `${write(node.left)}${node.op}${write(node.right)}`;
    case "call":
      return `${node.name}(${node.args.map(write).join(",")})`;
    case "group":
      return `(${write(node.arg)})`;
  }
}

/** Every node of a tree, the tree itself first. */
export function* walk(node: Node): Generator<Node> {
  yield node;
  switch (node.type) {
    case "unary":
    case "percent":
    case "group":
      yield* walk(node.arg);
      break;
    case "binary":
      yield* walk(node.left);
      yield* walk(node.right);
      break;
    case "call":
      for (const a of node.args) yield* walk(a);
      break;
    default:
      break;
  }
}

/** A copy of a tree with each reference replaced by what `swap` gives for it. */
export function mapRefs(node: Node, swap: (ref: Extract<Node, { type: "ref" | "range" }>) => Node): Node {
  switch (node.type) {
    case "ref":
    case "range":
      return swap(node);
    case "unary":
      return { ...node, arg: mapRefs(node.arg, swap) };
    case "percent":
    case "group":
      return { ...node, arg: mapRefs(node.arg, swap) };
    case "binary":
      return { ...node, left: mapRefs(node.left, swap), right: mapRefs(node.right, swap) };
    case "call":
      return { ...node, args: node.args.map((a) => mapRefs(a, swap)) };
    default:
      return node;
  }
}
