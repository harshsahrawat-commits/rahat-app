/**
 * Next year's Sections, as rules (docs/school-architecture.md, part 8; audit
 * F-172 (a); the owner, 22 December 2026): in March whoever holds Section
 * allotment for a Class arranges which Section each child sits in next year,
 * on a list that Rahat fills first. The database keeps the lists and decides
 * who may read and change them (migration 20261224230000); this file works
 * out what the page shows beside them: which school year is next, the year
 * and the Class the children come from, each child's average of this year's
 * published marks, the third of the Class it falls in, and how each new
 * Section is balanced.
 *
 * SAID TWICE. next_year_year_before(), next_year_start_class() and the three thirds
 * are the database's own rules, used when it fills a list, and are not
 * callable by a signed-in person. The tenant-isolation suite runs both over
 * the same school and fails if they disagree.
 *
 * A child whose marks the reader may not open is never counted as a child
 * with no marks: the page says so (the coordinator, 22 December 2026).
 *
 * Pure: no Supabase, no React.
 */

export type YearRow = { id: string; name: string; startsOn: string; endsOn: string; archivedAt: string | null };

/**
 * The school year just before this one: the latest, not archived, that ends
 * before it starts (next_year_year_before()).
 */
export function yearBefore(years: readonly YearRow[], yearId: string): YearRow | null {
  const next = years.find((y) => y.id === yearId);
  if (!next) return null;
  const before = years.filter((y) => y.archivedAt === null && y.endsOn < next.startsOn);
  before.sort((a, b) => (a.endsOn !== b.endsOn ? (a.endsOn < b.endsOn ? 1 : -1) : a.id < b.id ? -1 : 1));
  return before[0] ?? null;
}

/**
 * The school years whose lists the page can show, the one it opens on first:
 * the next one after the current school year, then the current one while it
 * has lists of its own, or children are still in the year before it: a list
 * saved after the first day still moves its children (the owner, 22 December
 * 2026, 14:53Z), and one nobody had started by then must still be startable.
 * Each needs a year before it, which its children come from.
 */
export function yearsToArrange(
  years: readonly YearRow[],
  currentId: string | null,
  listYearIds: ReadonlySet<string>,
  childrenBehind: boolean,
): YearRow[] {
  const current = years.find((y) => y.id === currentId) ?? null;
  if (!current) return [];
  const next = years
    .filter((y) => y.archivedAt === null && y.startsOn > current.startsOn && yearBefore(years, y.id) !== null)
    .sort((a, b) => (a.startsOn < b.startsOn ? -1 : 1))[0];
  const out = next ? [next] : [];
  if ((childrenBehind || listYearIds.has(current.id)) && yearBefore(years, current.id) !== null) out.push(current);
  return out;
}

/** Whether Home names this year's lists to whoever arranges them: before the year is current, then only while children are still in the year before. */
export function namedOnHome(shown: YearRow, currentId: string | null, childrenBehind: boolean): boolean {
  return shown.id !== currentId || childrenBehind;
}

export type ClassRow = { id: string; sortOrder: number };

/**
 * The Class whose children start on this Class's list: the nearest Class
 * before it with a Section in the year the children come from, unless a
 * Class with a Section next year stands between the two, because then they go
 * up into that one (next_year_start_class(), read from the other end). A
 * Class the school no longer runs is passed over; none for the first Class.
 */
export function classComingUp(
  classes: readonly ClassRow[],
  runsNow: ReadonlySet<string>,
  runsNext: ReadonlySet<string>,
  classId: string,
): string | null {
  const inOrderOfClass = [...classes].sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : 1));
  const here = inOrderOfClass.findIndex((c) => c.id === classId);
  if (here < 0 || !runsNext.has(classId)) return null;
  for (let i = here - 1; i >= 0; i--) {
    const { id } = inOrderOfClass[i]!;
    if (runsNow.has(id)) return id;
    if (runsNext.has(id)) return null;
  }
  return null;
}

/** One of this year's Classes whose children wait, because the Class they go into has no Section next year yet. */
export type WaitingClass = { forClassId: string; fromClassId: string; children: number };

/** The children on no list yet, counted by the Class they wait for and the Class they are in, in the school's own order. */
export function waitingClasses(rows: readonly { waitsFor: string; from: string }[], classes: readonly ClassRow[]): WaitingClass[] {
  const place = new Map([...classes].sort((a, b) => a.sortOrder - b.sortOrder || (a.id < b.id ? -1 : 1)).map((c, i) => [c.id, i] as const));
  const out = new Map<string, WaitingClass>();
  for (const r of rows) {
    const key = `${r.waitsFor} ${r.from}`;
    const w = out.get(key) ?? { forClassId: r.waitsFor, fromClassId: r.from, children: 0 };
    out.set(key, { ...w, children: w.children + 1 });
  }
  const at = (id: string) => place.get(id) ?? classes.length;
  return [...out.values()].sort((a, b) => at(a.forClassId) - at(b.forClassId) || at(a.fromClassId) - at(b.fromClassId));
}

/** One published mark: out of what, and how much. */
export type PublishedMark = { studentId: string; obtained: number; max: number };

/** Each child's average as a percentage, every test counting once (as the database averages when it spreads by results). */
export function averages(marks: readonly PublishedMark[]): Map<string, number> {
  const sums = new Map<string, { total: number; n: number }>();
  for (const m of marks) {
    if (!(m.max > 0)) continue;
    const s = sums.get(m.studentId) ?? { total: 0, n: 0 };
    sums.set(m.studentId, { total: s.total + m.obtained / m.max, n: s.n + 1 });
  }
  // Rounded so that two children with the same results are a tie, whatever order their tests were added up in.
  return new Map([...sums].map(([id, s]) => [id, Number(((s.total / s.n) * 100).toFixed(9))] as const));
}

/** The top, middle and bottom third of the Class by average; "none" has no published marks; "closed" is not open to the reader. */
export type Band = "top" | "middle" | "bottom" | "none" | "closed";
const THIRDS = ["top", "middle", "bottom"] as const;

/**
 * Which third of the children each one falls in, as the database deals them
 * out (ntile(3) over the average, highest first, then by id): where the
 * number does not divide by three, the higher thirds hold one more.
 */
export function bandsOf(children: readonly { studentId: string; average: number | null; marksOpen: boolean }[]): Map<string, Band> {
  const out = new Map<string, Band>();
  const scored: { studentId: string; average: number }[] = [];
  for (const c of children) {
    if (!c.marksOpen) out.set(c.studentId, "closed");
    else if (c.average === null) out.set(c.studentId, "none");
    else scored.push({ studentId: c.studentId, average: c.average });
  }
  scored.sort((a, b) => b.average - a.average || (a.studentId < b.studentId ? -1 : 1));
  const size = Math.floor(scored.length / 3);
  const extra = scored.length % 3;
  let i = 0;
  THIRDS.forEach((band, t) => {
    const until = i + size + (t < extra ? 1 : 0);
    for (; i < until; i++) out.set(scored[i]!.studentId, band);
  });
  return out;
}

/** Of the ticked children, those still on the list: someone else may have taken one off since the tick. */
export function tickedOf(chosen: ReadonlySet<string>, items: readonly { studentId: string }[]): string[] {
  return items.filter((c) => chosen.has(c.studentId)).map((c) => c.studentId);
}

/** A child on a Class's list, as the page shows them. */
export type NextYearChild = {
  studentId: string;
  name: string;
  /** This year's Section, "3-A". */
  fromLabel: string;
  /** Repeating: this year's Class is the list's own, and a person said the child stays in it. */
  repeating: boolean;
  outcome: "placed" | "leaves" | null;
  toSectionId: string | null;
  filledBy: "kept_together" | "spread_by_results" | "by_hand" | null;
  /** Who placed the child by hand. */
  setByName: string | null;
  average: number | null;
  marksOpen: boolean;
  /** The child has published tests that open whole only because they are coming up to the reader's list: they show beside the list, not on the child's page. */
  marksHere: boolean;
  /** Some of the child's published tests are not open to the reader (taken in another Class), so the average leaves them out. */
  testsClosed: boolean;
  band: Band;
};

export type NextYearSection = { id: string; label: string; capacity: number | null; alreadyPlaced: number };

/** How one of next year's Sections stands: its children, its seats, and its share of each third. */
export type SectionBalance = NextYearSection & {
  children: number;
  repeating: number;
  bands: Record<Band, number>;
  overSeats: boolean;
};

/**
 * Each new Section's balance. The thirds count the children coming up;
 * a child repeating the Class is counted beside them, never in a third of a
 * Class they are not from. A child already given a place next year (a new
 * admission) takes a seat too.
 */
export function balance(sections: readonly NextYearSection[], children: readonly NextYearChild[]): SectionBalance[] {
  return sections.map((s) => {
    const here = children.filter((c) => c.outcome === "placed" && c.toSectionId === s.id);
    const bands: Record<Band, number> = { top: 0, middle: 0, bottom: 0, none: 0, closed: 0 };
    for (const c of here) if (!c.repeating) bands[c.band] += 1;
    const total = here.length + s.alreadyPlaced;
    return {
      ...s,
      children: total,
      repeating: here.filter((c) => c.repeating).length,
      bands,
      overSeats: s.capacity !== null && total > s.capacity,
    };
  });
}

export type ListStatus = "open" | "saved" | "done";

/** The orders the list can be read in. */
export const ORDERS = ["next", "now", "average", "name"] as const;
export type Order = (typeof ORDERS)[number];

/** The children in the order asked for: next year's Section with those not yet placed first, this year's Section, the average, or the name. */
export function inOrder(children: readonly NextYearChild[], sections: readonly { id: string }[], order: Order): NextYearChild[] {
  const place = new Map(sections.map((s, i) => [s.id, i + 1] as const));
  const next = (c: NextYearChild) => (c.outcome === null ? 0 : c.outcome === "leaves" ? sections.length + 1 : (place.get(c.toSectionId ?? "") ?? 0));
  const byName = (a: NextYearChild, b: NextYearChild) => a.name.localeCompare(b.name, "en-IN") || (a.studentId < b.studentId ? -1 : 1);
  const byFrom = (a: NextYearChild, b: NextYearChild) => a.fromLabel.localeCompare(b.fromLabel, "en", { numeric: true });
  return [...children].sort((a, b) => {
    if (order === "next") return next(a) - next(b) || byName(a, b);
    if (order === "now") return byFrom(a, b) || byName(a, b);
    if (order === "average") return (b.average ?? -1) - (a.average ?? -1) || byName(a, b);
    return byName(a, b);
  });
}

/** The most children one press may change: more than any Class holds, and a limit on what one request may ask for. */
export const MOST_AT_ONCE = 300;
