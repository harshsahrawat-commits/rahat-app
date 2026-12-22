/**
 * Who is late with fees, and how much of what has fallen due is paid
 * (docs/fees.md, part 8; the office and Accounts plan's B5; the fees plan's
 * check 9): Mr Arun's "Fees not paid" and the principal's tile.
 *
 * Nothing here works out a fee. The database gives each child's months with
 * what is due, by when, what stands paid and what a family said it paid that
 * waits for the school to confirm (fee_school_months()), and which children
 * share a guardian (fee_family_links()); this only sorts and adds them up.
 *
 * - A month is late once its due day has passed (on 11 December, December
 *   due on the 10th is late; on the 10th it is not) and part of it is still
 *   owed.
 * - Brothers and sisters are one family: children who share a guardian,
 *   directly or through a brother or sister, count once.
 * - A family whose late months are all covered by an "I've paid" waiting for
 *   the school is shown apart, not as late (B5: "families waiting for
 *   confirmation are shown apart").
 *
 * Amounts are added in paise, so they never drift by a fraction of a paisa.
 * Pure, so it is tested without a database.
 */

/** One child's month, or the part of it due on one day, as fee_school_months() gives it. */
export type SchoolMonth = { student_id: string; month: string; due: number; due_on: string; paid: number; waiting: number };

/** A child and a guardian, as fee_family_links() gives them. */
export type FamilyLink = { student_id: string; guardian_id: string };

export type LateFamily = {
  /** The family's children, by id, in a fixed order. */
  children: string[];
  /** The late months still owed after what is waiting, earliest first ("2026-10-01"). */
  months: string[];
  /** The earliest due day among them: how long the family has been late. */
  since: string;
  /** Owed for the late months, less what waits for the school to confirm. */
  owed: number;
  /** What the family said it paid for the late months, waiting for the school. */
  waiting: number;
};

export type NotPaid = { late: LateFamily[]; waiting: LateFamily[] };

const paise = (rupees: number) => Math.round(Number(rupees) * 100);

/** Each child's family, as the smallest child id of the family: children who share a guardian, however far the chain. */
export function familiesOf(links: readonly FamilyLink[]): Map<string, string> {
  const parent = new Map<string, string>();
  const find = (x: string): string => {
    let root = x;
    while (parent.get(root) !== root) root = parent.get(root) ?? root;
    // Shorten the path, so a long chain is walked once.
    for (let at = x; at !== root; ) {
      const next = parent.get(at)!;
      parent.set(at, root);
      at = next;
    }
    return root;
  };
  const add = (x: string) => {
    if (!parent.has(x)) parent.set(x, x);
  };
  const byGuardian = new Map<string, string>();
  for (const { student_id, guardian_id } of links) {
    add(student_id);
    const first = byGuardian.get(guardian_id);
    if (!first) {
      byGuardian.set(guardian_id, student_id);
      continue;
    }
    const [a, b] = [find(first), find(student_id)];
    // The smaller id leads, so the answer does not depend on the order of the links.
    if (a !== b) parent.set(a < b ? b : a, a < b ? a : b);
  }
  return new Map([...parent.keys()].map((x) => [x, find(x)]));
}

/** The families late on `today`, longest late first, and those whose late months all wait for the school to confirm. */
export function notPaid(rows: readonly SchoolMonth[], links: readonly FamilyLink[], today: string): NotPaid {
  const family = familiesOf(links);
  type Acc = { children: Set<string>; months: Set<string>; since: string | null; owed: number; waiting: number; outstanding: number };
  const byFamily = new Map<string, Acc>();
  for (const row of rows) {
    if (!(row.due_on < today)) continue;
    const outstanding = paise(row.due) - paise(row.paid);
    if (outstanding <= 0) continue;
    const waiting = Math.min(Math.max(paise(row.waiting), 0), outstanding);
    const key = family.get(row.student_id) ?? row.student_id;
    const acc = byFamily.get(key) ?? { children: new Set(), months: new Set(), since: null, owed: 0, waiting: 0, outstanding: 0 };
    acc.children.add(row.student_id);
    acc.outstanding += outstanding;
    acc.waiting += waiting;
    if (outstanding > waiting) {
      acc.owed += outstanding - waiting;
      acc.months.add(row.month);
      if (acc.since === null || row.due_on < acc.since) acc.since = row.due_on;
    }
    byFamily.set(key, acc);
  }
  const late: LateFamily[] = [];
  const waiting: LateFamily[] = [];
  for (const acc of byFamily.values()) {
    const months = [...acc.months].sort();
    const family: LateFamily = {
      children: [...acc.children].sort(),
      months,
      since: acc.since ?? "",
      owed: acc.owed / 100,
      waiting: acc.waiting / 100,
    };
    (acc.owed > 0 ? late : waiting).push(family);
  }
  late.sort((a, b) => a.since.localeCompare(b.since) || b.owed - a.owed || a.children[0].localeCompare(b.children[0]));
  waiting.sort((a, b) => b.waiting - a.waiting || a.children[0].localeCompare(b.children[0]));
  return { late, waiting };
}

/** Of everything fallen due by `today` (its due day reached), how much stands paid: the principal's "₹X of ₹Y paid". */
export function paidOfDue(rows: readonly SchoolMonth[], today: string): { paid: number; due: number } {
  let due = 0;
  let paid = 0;
  for (const row of rows) {
    if (row.due_on > today) continue;
    const d = paise(row.due);
    due += d;
    // A month paid ahead or a line no longer owed adds nothing beyond what was due.
    paid += Math.min(Math.max(paise(row.paid), 0), d);
  }
  return { paid: paid / 100, due: due / 100 };
}

/** Whole days from a due day to today: how late a family is. */
export function daysLate(since: string, today: string): number {
  const ms = Date.parse(`${today}T00:00:00Z`) - Date.parse(`${since}T00:00:00Z`);
  return Number.isFinite(ms) ? Math.max(0, Math.round(ms / 86_400_000)) : 0;
}

/**
 * "₹38.2 lakh" for a principal's tile: rupees under a lakh as they are, then
 * lakh and crore to one decimal. What is paid rounds down and what has fallen
 * due rounds up ("up"), so a tile that is short never reads as paid in full:
 * ₹38,20,000 of ₹38,29,000 reads "₹38.2 lakh of ₹38.3 lakh" (tileRupees()).
 */
export function shortRupees(amount: number, round: "down" | "up" = "down"): string {
  // The small nudge keeps 38.2 * 10 from landing on 381.999… and losing a tenth.
  const step = round === "up" ? (n: number) => Math.ceil(n - 1e-9) : (n: number) => Math.floor(n + 1e-9);
  const one = (n: number) => (step(n * 10) / 10).toFixed(1).replace(/\.0$/, "");
  if (amount >= 1_00_00_000) return `₹${one(amount / 1_00_00_000)} crore`;
  if (amount >= 1_00_000) return `₹${one(amount / 1_00_000)} lakh`;
  return `₹${new Intl.NumberFormat("en-IN", { maximumFractionDigits: 0 }).format(step(amount))}`;
}

/**
 * The tile's two amounts in words: what is paid rounded down, what has fallen
 * due rounded up, and, once everything due is paid, both written alike
 * (₹38,29,000 of ₹38,29,000 reads "₹38.3 lakh of ₹38.3 lakh").
 */
export function tileRupees(paid: number, due: number): { paid: string; due: string } {
  const dueWords = shortRupees(due, "up");
  return { paid: paid >= due ? dueWords : shortRupees(paid), due: dueWords };
}

const SHORT = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];

/** "Oct to Dec 2026" for months in a row, "Oct, Dec 2026" otherwise, "Dec 2026 to Jan 2027" across a year: the late months in a few words. */
export function lateMonthsWords(months: readonly string[]): string {
  const ms = [...months].sort();
  if (ms.length === 0) return "";
  const parts = ms.map((m) => ({ y: Number(m.slice(0, 4)), m: Number(m.slice(5, 7)) }));
  const index = (p: { y: number; m: number }) => p.y * 12 + p.m;
  const word = (p: { y: number; m: number }, year: boolean) => `${SHORT[p.m - 1]}${year ? ` ${p.y}` : ""}`;
  const first = parts[0];
  const last = parts[parts.length - 1];
  const oneYear = first.y === last.y;
  if (parts.length === 1) return word(first, true);
  const inARow = parts.every((p, i) => i === 0 || index(p) === index(parts[i - 1]) + 1);
  if (inARow) return `${word(first, !oneYear)} to ${word(last, true)}`;
  return parts.map((p, i) => word(p, i === parts.length - 1 || (!oneYear && parts[i + 1].y !== p.y))).join(", ");
}
