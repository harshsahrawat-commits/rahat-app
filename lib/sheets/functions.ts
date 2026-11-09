/**
 * The functions a Rahat sheet's formulas can use: about 25 a school needs
 * (totals, averages, counts, grades with IF, ranks, rounding, words), each
 * behaving as Excel's of the same name does, so the Excel download gives the
 * same results (the sheet plan, /mnt/project-files/step-4/sheet-plan.md).
 * More are added only when a school needs them; any other name shows #NAME?.
 *
 * A function gets its arguments as Arg: a reference or range (the cells it
 * covers, read lazily) or a single value; IF, IFERROR, AND and OR get them
 * unread, so IF(A1=0,0,1/A1) never divides by zero.
 */

import { compareValues, err, isError, toBool, toNumber, toText, type CellError, type Value } from "./values";

/** A range argument: its cells, row by row, and where it sits (for SUMIF's sum range). */
export type RangeArg = {
  kind: "range";
  tab: number;
  top: number;
  left: number;
  bottom: number;
  right: number;
  values: () => Value[][];
};
export type Arg = RangeArg | { kind: "value"; value: Value };

/** What a function needs from the sheet besides its arguments. */
export type FunctionContext = {
  /** Reads an argument when the function asks for it (lazy arguments). */
  arg: (index: number) => Arg;
  count: number;
  /** Reads cells of a tab by place, for SUMIF's and AVERAGEIF's sum range. */
  read: (tab: number, row: number, col: number) => Value;
};

type Fn = { min: number; max: number; run: (c: FunctionContext) => Value };

function flat(a: RangeArg): Value[] {
  return a.values().flat();
}

/** The numbers a SUM-like function counts: numbers in ranges; values typed in the formula, read as numbers. */
function numbers(c: FunctionContext): number[] | CellError {
  const out: number[] = [];
  for (let i = 0; i < c.count; i += 1) {
    const a = c.arg(i);
    if (a.kind === "range") {
      for (const v of flat(a)) {
        if (isError(v)) return v;
        if (typeof v === "number") out.push(v);
      }
    } else {
      const n = toNumber(a.value);
      if (isError(n)) return n;
      out.push(n);
    }
  }
  return out;
}

function scalar(c: FunctionContext, i: number): Value {
  const a = c.arg(i);
  if (a.kind === "value") return a.value;
  // A range where one value is wanted: one cell gives its value, more give #VALUE!.
  return a.top === a.bottom && a.left === a.right ? (a.values()[0]?.[0] ?? null) : err("#VALUE!");
}

function num(c: FunctionContext, i: number): number | CellError {
  return toNumber(scalar(c, i));
}

function text(c: FunctionContext, i: number): string | CellError {
  return toText(scalar(c, i));
}

function rangeOf(c: FunctionContext, i: number): RangeArg | CellError {
  const a = c.arg(i);
  return a.kind === "range" ? a : err("#VALUE!");
}

/**
 * The smallest and largest of many numbers, found one by one: spreading them
 * into Math.min would overflow the stack for a formula that reads a few full
 * tabs (three ranges of 52,000 cells).
 */
function smallest(ns: number[]): number {
  let m = ns[0]!;
  for (const n of ns) if (n < m) m = n;
  return m;
}

function largest(ns: number[]): number {
  let m = ns[0]!;
  for (const n of ns) if (n > m) m = n;
  return m;
}

/** Excel's rounding: halves away from zero, to `digits` places (negative rounds to tens, hundreds). */
export function roundTo(n: number, digits: number, mode: "half" | "up" | "down"): number {
  const d = Math.trunc(digits);
  const sign = n < 0 ? -1 : 1;
  const shifted = shiftPoint(Math.abs(n), d);
  // Clear the floating-point noise first, so 2.675 rounds to 2.68 as in Excel.
  const clean = Number(shifted.toPrecision(15));
  const whole = mode === "half" ? Math.round(clean) : mode === "up" ? Math.ceil(clean) : Math.floor(clean);
  return sign * shiftPoint(whole, -d);
}

/**
 * Moves a number's decimal point by `places` through its written form, which
 * keeps it exact (2.675 moved by 2 is 267.5, not 267.49999). A number already
 * written with an exponent (1e-7, 1e+21) has `places` added to that exponent.
 */
function shiftPoint(n: number, places: number): number {
  const [digits, exponent = "0"] = String(n).split("e");
  return Number(`${digits}e${Number(exponent) + places}`);
}

/** A criteria test as COUNTIF, SUMIF and AVERAGEIF read it: 5, ">=33", "<>", "A*", "Absent". */
export function criteriaTest(criteria: Value): (v: Value) => boolean {
  if (isError(criteria)) return () => false;
  if (typeof criteria === "number") {
    return (v) => (typeof v === "number" ? v === criteria : typeof v === "string" && v.trim() !== "" && Number(v) === criteria);
  }
  if (typeof criteria === "boolean") return (v) => v === criteria;
  const s = criteria ?? "";
  const m = /^(<=|>=|<>|<|>|=)?([\s\S]*)$/.exec(s)!;
  const op = m[1] ?? "=";
  const operand = m[2]!;
  const asNumber = operand.trim() !== "" && !Number.isNaN(Number(operand)) ? Number(operand) : null;
  const blank = (v: Value) => v === null || v === "";
  if (operand === "") {
    if (op === "=") return blank;
    if (op === "<>") return (v) => !blank(v);
  }
  if (asNumber !== null) {
    const cmp = (v: Value): number | null => (typeof v === "number" ? v - asNumber : null);
    switch (op) {
      case "=":
        return (v) => cmp(v) === 0 || (typeof v === "string" && v.trim() !== "" && Number(v) === asNumber);
      case "<>":
        return (v) => !(cmp(v) === 0 || (typeof v === "string" && v.trim() !== "" && Number(v) === asNumber));
      case "<":
        return (v) => (cmp(v) ?? 0) < 0 && cmp(v) !== null;
      case ">":
        return (v) => (cmp(v) ?? 0) > 0 && cmp(v) !== null;
      case "<=":
        return (v) => cmp(v) !== null && cmp(v)! <= 0;
      default:
        return (v) => cmp(v) !== null && cmp(v)! >= 0;
    }
  }
  const up = operand.toUpperCase();
  if ((op === "=" || op === "<>") && (up === "TRUE" || up === "FALSE")) {
    const b = up === "TRUE";
    return op === "=" ? (v) => v === b : (v) => v !== b;
  }
  // Words: * stands for any run of characters, ? for one, ~ before either for itself; capitals ignored.
  const source = operand.replace(/~([*?~])|([*?])|([.+^$(){}|[\]\\])/g, (_all, escaped?: string, wild?: string, special?: string) =>
    escaped ? `\\${escaped}` : wild ? (wild === "*" ? "[\\s\\S]*" : "[\\s\\S]") : `\\${special}`,
  );
  const pattern = new RegExp(`^${source}$`, "i");
  switch (op) {
    case "=":
      return (v) => typeof v === "string" && pattern.test(v);
    case "<>":
      return (v) => !(typeof v === "string" && pattern.test(v));
    default: {
      const sign = op === "<" ? -1 : op === ">" ? 1 : 0;
      return (v) => {
        if (typeof v !== "string") return false;
        const c = compareValues(v, operand);
        return op === "<" || op === ">" ? Math.sign(c) === sign : op === "<=" ? c <= 0 : c >= 0;
      };
    }
  }
}

/** COUNTIF, SUMIF, AVERAGEIF: the cells that meet the test, and the values beside them in the sum range. */
function matching(c: FunctionContext): { values: Value[] } | CellError {
  const range = rangeOf(c, 0);
  if (isError(range)) return range;
  const criteria = scalar(c, 1);
  if (isError(criteria)) return criteria;
  const test = criteriaTest(criteria);
  const rows = range.values();
  let sum: RangeArg | null = null;
  if (c.count > 2) {
    const s = rangeOf(c, 2);
    if (isError(s)) return s;
    sum = s;
  }
  const values: Value[] = [];
  rows.forEach((row, r) =>
    row.forEach((v, k) => {
      if (!test(v)) return;
      values.push(sum ? c.read(sum.tab, sum.top + r, sum.left + k) : v);
    }),
  );
  return { values };
}

function textFn(f: (s: string) => Value): Fn {
  return {
    min: 1,
    max: 1,
    run: (c) => {
      const t = text(c, 0);
      return isError(t) ? t : f(t);
    },
  };
}

function rounding(mode: "half" | "up" | "down"): Fn {
  return {
    min: 2,
    max: 2,
    run: (c) => {
      const n = num(c, 0);
      if (isError(n)) return n;
      const d = num(c, 1);
      if (isError(d)) return d;
      return roundTo(n, d, mode);
    },
  };
}

function concat(c: FunctionContext): Value {
  let out = "";
  for (let i = 0; i < c.count; i += 1) {
    const a = c.arg(i);
    const parts = a.kind === "range" ? flat(a) : [a.value];
    for (const v of parts) {
      const t = toText(v);
      if (isError(t)) return t;
      out += t;
    }
  }
  return out;
}

function rank(c: FunctionContext): Value {
  const n = num(c, 0);
  if (isError(n)) return n;
  const range = rangeOf(c, 1);
  if (isError(range)) return range;
  let ascending = false;
  if (c.count > 2) {
    const o = num(c, 2);
    if (isError(o)) return o;
    ascending = o !== 0;
  }
  const cells = flat(range);
  // A broken mark in the list breaks the rank, as in Excel, rather than ranking without it.
  const broken = cells.find(isError);
  if (broken) return broken;
  const list = cells.filter((v): v is number => typeof v === "number");
  if (!list.includes(n)) return err("#N/A");
  return 1 + list.filter((v) => (ascending ? v < n : v > n)).length;
}

function logical(all: boolean) {
  return (c: FunctionContext): Value => {
    let seen = false;
    let result = all;
    for (let i = 0; i < c.count; i += 1) {
      const a = c.arg(i);
      const parts = a.kind === "range" ? flat(a).filter((v) => typeof v === "number" || typeof v === "boolean" || isError(v)) : [a.value];
      for (const v of parts) {
        const b = toBool(v);
        if (isError(b)) return b;
        seen = true;
        result = all ? result && b : result || b;
      }
    }
    return seen ? result : err("#VALUE!");
  };
}

export const FUNCTIONS: Record<string, Fn> = {
  SUM: {
    min: 1,
    max: 255,
    run: (c) => {
      const ns = numbers(c);
      return isError(ns) ? ns : ns.reduce((a, b) => a + b, 0);
    },
  },
  AVERAGE: {
    min: 1,
    max: 255,
    run: (c) => {
      const ns = numbers(c);
      if (isError(ns)) return ns;
      return ns.length === 0 ? err("#DIV/0!") : ns.reduce((a, b) => a + b, 0) / ns.length;
    },
  },
  MIN: {
    min: 1,
    max: 255,
    run: (c) => {
      const ns = numbers(c);
      return isError(ns) ? ns : ns.length === 0 ? 0 : smallest(ns);
    },
  },
  MAX: {
    min: 1,
    max: 255,
    run: (c) => {
      const ns = numbers(c);
      return isError(ns) ? ns : ns.length === 0 ? 0 : largest(ns);
    },
  },
  MEDIAN: {
    min: 1,
    max: 255,
    run: (c) => {
      const ns = numbers(c);
      if (isError(ns)) return ns;
      if (ns.length === 0) return err("#NUM!");
      const s = [...ns].sort((a, b) => a - b);
      const mid = Math.floor(s.length / 2);
      return s.length % 2 ? s[mid]! : (s[mid - 1]! + s[mid]!) / 2;
    },
  },
  COUNT: {
    min: 1,
    max: 255,
    run: (c) => {
      let n = 0;
      for (let i = 0; i < c.count; i += 1) {
        const a = c.arg(i);
        if (a.kind === "range") n += flat(a).filter((v) => typeof v === "number").length;
        else if (a.value !== null && !isError(toNumber(a.value))) n += 1;
      }
      return n;
    },
  },
  COUNTA: {
    min: 1,
    max: 255,
    run: (c) => {
      let n = 0;
      for (let i = 0; i < c.count; i += 1) {
        const a = c.arg(i);
        if (a.kind === "range") n += flat(a).filter((v) => v !== null).length;
        else if (a.value !== null) n += 1;
      }
      return n;
    },
  },
  COUNTBLANK: {
    min: 1,
    max: 1,
    run: (c) => {
      const r = rangeOf(c, 0);
      return isError(r) ? r : flat(r).filter((v) => v === null || v === "").length;
    },
  },
  COUNTIF: {
    min: 2,
    max: 2,
    run: (c) => {
      const m = matching(c);
      return isError(m) ? m : m.values.length;
    },
  },
  SUMIF: {
    min: 2,
    max: 3,
    run: (c) => {
      const m = matching(c);
      if (isError(m)) return m;
      let total = 0;
      for (const v of m.values) {
        if (isError(v)) return v;
        if (typeof v === "number") total += v;
      }
      return total;
    },
  },
  AVERAGEIF: {
    min: 2,
    max: 3,
    run: (c) => {
      const m = matching(c);
      if (isError(m)) return m;
      const ns: number[] = [];
      for (const v of m.values) {
        if (isError(v)) return v;
        if (typeof v === "number") ns.push(v);
      }
      return ns.length === 0 ? err("#DIV/0!") : ns.reduce((a, b) => a + b, 0) / ns.length;
    },
  },
  ROUND: rounding("half"),
  ROUNDUP: rounding("up"),
  ROUNDDOWN: rounding("down"),
  ABS: {
    min: 1,
    max: 1,
    run: (c) => {
      const n = num(c, 0);
      return isError(n) ? n : Math.abs(n);
    },
  },
  IF: {
    min: 1,
    max: 3,
    run: (c) => {
      const cond = toBool(scalar(c, 0));
      if (isError(cond)) return cond;
      if (cond) return c.count > 1 ? scalar(c, 1) ?? 0 : true;
      return c.count > 2 ? scalar(c, 2) ?? 0 : false;
    },
  },
  IFERROR: {
    min: 2,
    max: 2,
    run: (c) => {
      const v = scalar(c, 0);
      return isError(v) ? (scalar(c, 1) ?? 0) : v;
    },
  },
  AND: { min: 1, max: 255, run: logical(true) },
  OR: { min: 1, max: 255, run: logical(false) },
  NOT: {
    min: 1,
    max: 1,
    run: (c) => {
      const b = toBool(scalar(c, 0));
      return isError(b) ? b : !b;
    },
  },
  RANK: { min: 2, max: 3, run: rank },
  "RANK.EQ": { min: 2, max: 3, run: rank },
  CONCAT: { min: 1, max: 255, run: concat },
  CONCATENATE: { min: 1, max: 255, run: concat },
  LEN: textFn((s) => s.length),
  UPPER: textFn((s) => s.toUpperCase()),
  LOWER: textFn((s) => s.toLowerCase()),
  TRIM: textFn((s) => s.replace(/ +/g, " ").replace(/^ | $/g, "")),
};

/** The function names, for the sheet page's hints and Rahat's tool description. */
export const FUNCTION_NAMES = Object.keys(FUNCTIONS).sort();

/** Runs a function by name; #NAME? for one Rahat does not have, #N/A for the wrong number of arguments. */
export function runFunction(name: string, c: FunctionContext): Value {
  const fn = FUNCTIONS[name];
  if (!fn) return err("#NAME?");
  if (c.count < fn.min || c.count > fn.max) return err("#N/A");
  const v = fn.run(c);
  if (typeof v === "number" && !Number.isFinite(v)) return err("#NUM!");
  return v;
}

