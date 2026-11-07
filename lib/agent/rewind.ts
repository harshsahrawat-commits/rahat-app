/**
 * The gate's rewind run (docs/rahat-bar.md, section 9, "The gate", the
 * Rewind row; decision 2): every kind of card Rahat can propose is carried
 * out on the local stack under the person's own sign-in, through the same
 * Approve and Undo a tap takes (./card-decide.ts), and the school's records
 * are read whole before and after each step. For each kind it checks:
 *
 *   - in time: Undo within 30 minutes puts every record back as it was
 *     before the Approve;
 *   - after: Undo tried once the 30 minutes have passed is refused with the
 *     card's words, and changes nothing;
 *   - a colleague: when someone changed the record between the Approve and
 *     the Undo, Undo leaves it as they left it, tells the person so, and the
 *     step records it as changed since;
 *   - a card that cannot be undone says so before the tap, and its Undo is
 *     refused.
 *
 * This file is the pure half: what a case is, how two readings of the
 * records are compared, each case's verdict and the report. The cases are
 * in ./rewind-cases.ts and the run itself, which needs the local stack, in
 * ./rewind.live.test.ts (`npm run gate:rewind`). It spends nothing: every
 * card is proposed by a stand-in model, so no model is asked.
 */

/** Who taps, by the seeded dev school's sign-ins (supabase/seed.sql). */
export type RewindSeat = "teacher" | "teacher2" | "principal" | "office" | "admin" | "counsellor" | "parent";

/** One call of a proposing tool, as the stand-in model makes it. */
export type RewindCall = { tool: string; input: Record<string, unknown> };

/** The school's records, read whole: each table's rows by key. */
export type Snapshot = Record<string, Record<string, Record<string, unknown>>>;

/** One row that differs between two readings; an added row carries what it holds. */
export type RowChange = { table: string; key: string; kind: "added" | "removed" | "changed"; columns: string[]; row?: Record<string, unknown> };

/**
 * Columns that only say when a row was last written: Undo writes the row
 * again, so these move even when everything a person sees is back as it was.
 */
export const WRITE_TIME_COLUMNS: readonly string[] = ["updated_at", "updated_by"];

/** The rows that differ from `a` to `b`, a table at a time, ignoring when a row was last written. */
export function diffSnapshots(a: Snapshot, b: Snapshot, ignore: readonly string[] = WRITE_TIME_COLUMNS): RowChange[] {
  const out: RowChange[] = [];
  const tables = [...new Set([...Object.keys(a), ...Object.keys(b)])].sort();
  for (const table of tables) {
    const was = a[table] ?? {};
    const now = b[table] ?? {};
    for (const key of [...new Set([...Object.keys(was), ...Object.keys(now)])].sort()) {
      const before = was[key];
      const after = now[key];
      if (!before) {
        out.push({ table, key, kind: "added", columns: [], row: after });
        continue;
      }
      if (!after) {
        out.push({ table, key, kind: "removed", columns: [] });
        continue;
      }
      const columns = [...new Set([...Object.keys(before), ...Object.keys(after)])]
        .filter((c) => !ignore.includes(c) && JSON.stringify(before[c] ?? null) !== JSON.stringify(after[c] ?? null))
        .sort();
      if (columns.length > 0) out.push({ table, key, kind: "changed", columns });
    }
  }
  return out;
}

/**
 * What a case says Undo leaves on purpose (./rewind-cases.ts, RewindCase.leaves):
 * columns it writes again, and rows it adds, by table. A row added is
 * explained only when its table is named, and, where the case gives a test,
 * only when the row passes it ("closed", "retired"), so a row Undo should
 * have closed and did not still fails.
 */
export type Leaves = {
  columns?: Record<string, readonly string[]>;
  rowsAdded?: Record<string, true | ((row: Record<string, unknown>) => boolean)>;
  why: string;
};

/**
 * The differences Undo left that the case does not explain: a row changed in
 * a column the case does not name, or added to a table it does not name (or
 * failing its test), or removed. `explained` says whether any difference was
 * the case's own.
 */
export function unexplained(changes: readonly RowChange[], leaves: Leaves | undefined): { left: RowChange[]; explained: boolean } {
  const left = changes.filter((c) => {
    if (c.kind === "added") {
      const rule = leaves?.rowsAdded?.[c.table];
      return rule === undefined || (rule !== true && !rule(c.row ?? {}));
    }
    if (c.kind === "changed") return !c.columns.every((col) => (leaves?.columns?.[c.table] ?? []).includes(col));
    return true;
  });
  return { left, explained: left.length < changes.length };
}

/** A difference in a line: "class_levels: 1 added", "attendance: 2 changed (status)". */
export function describeChanges(changes: readonly RowChange[]): string {
  if (changes.length === 0) return "nothing";
  const byTable = new Map<string, RowChange[]>();
  for (const c of changes) byTable.set(c.table, [...(byTable.get(c.table) ?? []), c]);
  return [...byTable.entries()]
    .map(([table, rows]) => {
      const parts = (["added", "removed", "changed"] as const).flatMap((kind) => {
        const of = rows.filter((r) => r.kind === kind);
        if (of.length === 0) return [];
        const cols = kind === "changed" ? ` (${[...new Set(of.flatMap((r) => r.columns))].join(", ")})` : "";
        return [`${of.length} ${kind}${cols}`];
      });
      return `${table}: ${parts.join(", ")}`;
    })
    .join("; ");
}

/** What one scenario of a case found. */
export type Scenario =
  | { ok: true; note?: string }
  | { ok: false; why: string };

/** What the run found for one kind of card. */
export type RewindResult = {
  id: string;
  /** The change the card carries out (rahat_cards.tool). */
  kind: string;
  /** Which of two cases of one kind this is, when the kind has two. */
  variant?: string;
  who: RewindSeat;
  /** The card said it cannot be undone. */
  cannotUndo: boolean;
  /** The Approve: what it changed, in a line. */
  carried: Scenario & { changed?: string };
  /** Undo within the 30 minutes (for a card that can be undone), or refused (for one that cannot). */
  inTime: Scenario;
  /** Undo tried after the 30 minutes. */
  after: Scenario | null;
  /** Undo after a colleague changed the record in between, one scenario each. */
  colleague: Scenario[];
};

/** Whether a case passed every scenario it ran. */
export const passed = (r: RewindResult) => r.carried.ok && r.inTime.ok && (r.after?.ok ?? true) && r.colleague.every((c) => c.ok);

const cell = (s: Scenario | null) => (s === null ? "not run" : s.ok ? (s.note ? `yes (${s.note})` : "yes") : `**no**: ${s.why}`);
const cells = (s: readonly Scenario[]) => (s.length === 0 ? "not run" : s.map(cell).join("; "));
const card = (r: RewindResult) => (r.variant ? `${r.kind} (${r.variant})` : r.kind);

/** The run's report, in Markdown, for the owner and docs/rahat-bar.md. */
export function rewindReport(results: readonly RewindResult[], o: { ranAt: string; commit: string; seconds: number }): string {
  const undoable = results.filter((r) => !r.cannotUndo);
  const fixed = results.filter((r) => r.cannotUndo);
  const ok = results.filter(passed).length;
  const lines = [
    `# The gate's rewind run, ${o.ranAt}`,
    "",
    `At ${o.commit}, on the local stack with the seed, every card proposed by a stand-in model (nothing spent), in ${o.seconds} s.`,
    "",
    `**${ok} of ${results.length} cases passed**, over ${new Set(results.map((r) => r.kind)).size} kinds of card (a kind with two cases is tried both ways). ${undoable.length} cases are cards that can be undone, and ${fixed.length} cards that say before the tap that they cannot.`,
    "",
    "## Cards that can be undone",
    "",
    "| Card | Who | Approve changed | Undo in time puts it back | Undo after 30 minutes refused | A colleague's change left alone |",
    "| --- | --- | --- | --- | --- | --- |",
    ...undoable.map((r) => `| ${card(r)} | ${r.who} | ${r.carried.ok ? r.carried.changed ?? "" : `**no**: ${r.carried.why}`} | ${cell(r.inTime)} | ${cell(r.after)} | ${cells(r.colleague)} |`),
    "",
    "## Cards that cannot be undone",
    "",
    "| Card | Who | Approve changed | Card says so, Undo refused |",
    "| --- | --- | --- | --- |",
    ...fixed.map((r) => `| ${card(r)} | ${r.who} | ${r.carried.ok ? r.carried.changed ?? "" : `**no**: ${r.carried.why}`} | ${cell(r.inTime)} |`),
    "",
  ];
  return lines.join("\n");
}
