/**
 * Working out every formula of a Rahat sheet (the sheet plan,
 * /mnt/project-files/step-4/sheet-plan.md). Results are never saved: the
 * sheet page works them out when a sheet opens and after each change, and
 * Rahat's server does the same before reading a sheet to Rahat or writing
 * the Excel download, so all three always agree.
 *
 * Each formula is read once, the cells it depends on are found, and the
 * formulas are worked out in an order where every formula comes after the
 * ones it uses (Tarjan's method, without recursion, so a chain of a
 * thousand rows cannot run out of stack). Formulas that lead back to
 * themselves, directly or through others, show #LOOP!; a reference to a tab
 * that does not exist shows #REF!.
 */

import { cellName, parseCellName } from "./address";
import { parseFormula, walk, type Node } from "./formula";
import { runFunction, type Arg } from "./functions";
import type { Sheet } from "./model";
import { compareValues, err, isError, toNumber, toText, type Value } from "./values";

/** The worked-out value of every cell that holds something, by tab id, then by address. */
export type SheetValues = Map<string, Map<string, Value>>;

type FormulaCell = { tab: number; row: number; col: number; node: Node | null };

const key = (tab: number, row: number, col: number) => `${tab}:${row}:${col}`;

/** Each tab's index, by its name in small letters, as formulas name tabs. */
function tabIndexByName(sheet: Sheet): Map<string, number> {
  return new Map(sheet.tabs.map((t, i) => [t.name.toLowerCase(), i]));
}

/** Works out every cell of a sheet. */
export function calculate(sheet: Sheet): SheetValues {
  const byName = tabIndexByName(sheet);
  const formulas = new Map<string, FormulaCell>();
  // Each tab's formula cells, so a range finds the formulas inside it quickly.
  const perTab: FormulaCell[][] = sheet.tabs.map(() => []);

  sheet.tabs.forEach((tab, t) => {
    for (const [address, cell] of Object.entries(tab.cells)) {
      if (cell.f === undefined) continue;
      const place = parseCellName(address);
      if (!place) continue;
      const parsed = parseFormula(cell.f);
      const fc: FormulaCell = { tab: t, row: place.row, col: place.col, node: parsed.ok ? parsed.node : null };
      formulas.set(key(t, place.row, place.col), fc);
      perTab[t]!.push(fc);
    }
  });

  const tabOf = (own: number, name: string | undefined) => (name === undefined ? own : byName.get(name.toLowerCase()));

  // The formulas each formula uses.
  const uses = new Map<string, string[]>();
  for (const [k, fc] of formulas) {
    const deps = new Set<string>();
    const addArea = (t: number, top: number, left: number, bottom: number, right: number) => {
      if ((bottom - top + 1) * (right - left + 1) <= perTab[t]!.length) {
        for (let r = top; r <= bottom; r += 1)
          for (let c = left; c <= right; c += 1) {
            const d = key(t, r, c);
            if (formulas.has(d)) deps.add(d);
          }
        return;
      }
      for (const o of perTab[t]!) {
        if (o.row >= top && o.row <= bottom && o.col >= left && o.col <= right) deps.add(key(t, o.row, o.col));
      }
    };
    if (fc.node) {
      // A SUMIF's sum range as written, counted by its area instead (below).
      const asWritten = new Set<Node>();
      for (const n of walk(fc.node)) {
        if (asWritten.has(n)) continue;
        if (n.type === "call") {
          // SUMIF and AVERAGEIF read a sum area as large as their test area, from the sum range's
          // top-left cell, whatever size the sum range is written (=SUMIF(A1:A40,">=33",B1) adds
          // B1:B40, and =SUMIF(A1:A2,1,B1:B3) only B1:B2), so that area comes first, and only it.
          const sum = sumArea(n, fc.tab, tabOf);
          if (sum) {
            addArea(sum.tab, sum.top, sum.left, sum.bottom, sum.right);
            for (const inner of walk(n.args[2]!)) asWritten.add(inner);
          }
          continue;
        }
        if (n.type !== "ref" && n.type !== "range") continue;
        const t = tabOf(fc.tab, n.tab);
        if (t === undefined) continue;
        if (n.type === "ref") addArea(t, n.at.row, n.at.col, n.at.row, n.at.col);
        else addArea(t, n.from.row, n.from.col, n.to.row, n.to.col);
      }
    }
    uses.set(k, [...deps]);
  }

  const order = workingOrder([...formulas.keys()], uses);
  const results = new Map<string, Value>();

  const read = (t: number, row: number, col: number): Value => {
    const k = key(t, row, col);
    if (formulas.has(k)) return results.get(k) ?? null;
    const tab = sheet.tabs[t];
    const cell = tab?.cells[cellName({ row, col })];
    return cell?.v ?? null;
  };

  for (const group of order) {
    if (group.loop) {
      for (const k of group.cells) results.set(k, err("#LOOP!"));
      continue;
    }
    const k = group.cells[0]!;
    const fc = formulas.get(k)!;
    results.set(k, fc.node ? finish(evaluate(fc.node, fc.tab, { read, tabOf })) : err("#ERROR!"));
  }

  const values: SheetValues = new Map();
  sheet.tabs.forEach((tab, t) => {
    const m = new Map<string, Value>();
    for (const [address, cell] of Object.entries(tab.cells)) {
      if (cell.f === undefined) {
        m.set(address, cell.v ?? null);
        continue;
      }
      const place = parseCellName(address);
      m.set(address, place ? (results.get(key(t, place.row, place.col)) ?? null) : err("#REF!"));
    }
    values.set(tab.id, m);
  });
  return values;
}

/** A formula's final value: an empty result shows 0, as in Excel; a number too large to hold shows #NUM!. */
function finish(v: Value): Value {
  if (v === null) return 0;
  if (typeof v === "number" && !Number.isFinite(v)) return err("#NUM!");
  return v;
}

/**
 * The cells a SUMIF or AVERAGEIF adds up: as many rows and columns as its
 * test area, counted from the top-left cell of its sum range, as Excel reads
 * them. Null for any other function, or when either range is not a plain
 * reference.
 */
function sumArea(
  node: Extract<Node, { type: "call" }>,
  own: number,
  tabOf: (own: number, name: string | undefined) => number | undefined,
): { tab: number; top: number; left: number; bottom: number; right: number } | null {
  if ((node.name !== "SUMIF" && node.name !== "AVERAGEIF") || node.args.length < 3) return null;
  const test = unwrap(node.args[0]!);
  const sum = unwrap(node.args[2]!);
  if ((test.type !== "ref" && test.type !== "range") || (sum.type !== "ref" && sum.type !== "range")) return null;
  const t = tabOf(own, sum.tab);
  if (t === undefined) return null;
  const [height, width] = test.type === "ref" ? [1, 1] : [test.to.row - test.from.row + 1, test.to.col - test.from.col + 1];
  const top = sum.type === "ref" ? sum.at.row : sum.from.row;
  const left = sum.type === "ref" ? sum.at.col : sum.from.col;
  return { tab: t, top, left, bottom: top + height - 1, right: left + width - 1 };
}

type Group = { cells: string[]; loop: boolean };

/**
 * The formulas in an order where each comes after those it uses, grouped so
 * the formulas of a loop come together (Tarjan's strongly connected
 * components, walked with a stack of our own).
 */
export function workingOrder(nodes: string[], uses: Map<string, string[]>): Group[] {
  let next = 0;
  const index = new Map<string, number>();
  const low = new Map<string, number>();
  const onStack = new Set<string>();
  const stack: string[] = [];
  const out: Group[] = [];

  for (const start of nodes) {
    if (index.has(start)) continue;
    const work: { node: string; i: number }[] = [{ node: start, i: 0 }];
    index.set(start, next);
    low.set(start, next);
    next += 1;
    stack.push(start);
    onStack.add(start);
    while (work.length) {
      const frame = work[work.length - 1]!;
      const deps = uses.get(frame.node) ?? [];
      if (frame.i < deps.length) {
        const d = deps[frame.i]!;
        frame.i += 1;
        if (!index.has(d)) {
          index.set(d, next);
          low.set(d, next);
          next += 1;
          stack.push(d);
          onStack.add(d);
          work.push({ node: d, i: 0 });
        } else if (onStack.has(d)) {
          low.set(frame.node, Math.min(low.get(frame.node)!, index.get(d)!));
        }
        continue;
      }
      work.pop();
      if (work.length) {
        const parent = work[work.length - 1]!.node;
        low.set(parent, Math.min(low.get(parent)!, low.get(frame.node)!));
      }
      if (low.get(frame.node) === index.get(frame.node)) {
        const cells: string[] = [];
        for (;;) {
          const n = stack.pop()!;
          onStack.delete(n);
          cells.push(n);
          if (n === frame.node) break;
        }
        const loop = cells.length > 1 || (uses.get(frame.node) ?? []).includes(frame.node);
        out.push({ cells, loop });
      }
    }
  }
  return out;
}

type EvalContext = {
  read: (tab: number, row: number, col: number) => Value;
  tabOf: (own: number, name: string | undefined) => number | undefined;
};

function unwrap(node: Node): Node {
  return node.type === "group" ? unwrap(node.arg) : node;
}

/** A function's argument: a reference or range stays one (read when asked); anything else is worked out. */
function argOf(node: Node, own: number, ctx: EvalContext): Arg {
  const n = unwrap(node);
  if (n.type === "ref" || n.type === "range") {
    const t = ctx.tabOf(own, n.tab);
    if (t === undefined) return { kind: "value", value: err("#REF!") };
    const [top, left, bottom, right] =
      n.type === "ref" ? [n.at.row, n.at.col, n.at.row, n.at.col] : [n.from.row, n.from.col, n.to.row, n.to.col];
    return {
      kind: "range",
      tab: t,
      top,
      left,
      bottom,
      right,
      values: () => {
        const rows: Value[][] = [];
        for (let r = top; r <= bottom; r += 1) {
          const row: Value[] = [];
          for (let c = left; c <= right; c += 1) row.push(ctx.read(t, r, c));
          rows.push(row);
        }
        return rows;
      },
    };
  }
  if (n.type === "empty") return { kind: "value", value: null };
  return { kind: "value", value: evaluate(n, own, ctx) };
}

/** Works out one formula's tree, on tab `own`. */
export function evaluate(node: Node, own: number, ctx: EvalContext): Value {
  switch (node.type) {
    case "number":
      return node.value;
    case "string":
      return node.value;
    case "boolean":
      return node.value;
    case "error":
      return { error: node.value };
    case "empty":
      return null;
    case "group":
      return evaluate(node.arg, own, ctx);
    case "ref": {
      const t = ctx.tabOf(own, node.tab);
      return t === undefined ? err("#REF!") : ctx.read(t, node.at.row, node.at.col);
    }
    case "range":
      // A range where one value is wanted (=A1:A3+1): Excel 365 would spill; Rahat says #VALUE!.
      return ctx.tabOf(own, node.tab) === undefined ? err("#REF!") : err("#VALUE!");
    case "unary": {
      const n = toNumber(evaluate(node.arg, own, ctx));
      if (isError(n)) return n;
      return node.op === "-" ? -n : n;
    }
    case "percent": {
      const n = toNumber(evaluate(node.arg, own, ctx));
      return isError(n) ? n : n / 100;
    }
    case "binary":
      return binary(node.op, evaluate(node.left, own, ctx), evaluate(node.right, own, ctx));
    case "call": {
      const cache = new Map<number, Arg>();
      return runFunction(node.name, {
        count: node.args.length,
        arg: (i) => {
          let a = cache.get(i);
          if (!a) {
            a = argOf(node.args[i]!, own, ctx);
            cache.set(i, a);
          }
          return a;
        },
        read: ctx.read,
      });
    }
  }
}

function binary(op: string, a: Value, b: Value): Value {
  if (isError(a)) return a;
  if (isError(b)) return b;
  if (op === "&") {
    const x = toText(a);
    const y = toText(b);
    if (isError(x)) return x;
    if (isError(y)) return y;
    return x + y;
  }
  if (op === "=" || op === "<>" || op === "<" || op === ">" || op === "<=" || op === ">=") {
    const c = compareValues(a, b);
    switch (op) {
      case "=":
        return c === 0;
      case "<>":
        return c !== 0;
      case "<":
        return c < 0;
      case ">":
        return c > 0;
      case "<=":
        return c <= 0;
      default:
        return c >= 0;
    }
  }
  const x = toNumber(a);
  const y = toNumber(b);
  if (isError(x)) return x;
  if (isError(y)) return y;
  switch (op) {
    case "+":
      return x + y;
    case "-":
      return x - y;
    case "*":
      return x * y;
    case "/":
      return y === 0 ? err("#DIV/0!") : x / y;
    default: {
      if (x === 0 && y === 0) return err("#NUM!");
      const p = Math.pow(x, y);
      return Number.isFinite(p) ? p : err(x === 0 ? "#DIV/0!" : "#NUM!");
    }
  }
}

