/**
 * Who joins, leaves or gets another stop on the signed-in driver's or
 * marshal's own bus, in the words of Your bus (docs/transport.md, "Driver and
 * Marshal"). The database decides which bus and which children
 * (my_bus_joining_leaving(), migration 20261223130000); here they are only put
 * together and into words. The day itself is lib/transport/bus-day.ts.
 */

import type { Database } from "@/lib/supabase/database.types";
import { clockInWords, shortTime } from "@/lib/timetable/times";
import type { Trip } from "./form";
import { YOUR_BUS_WORDS as words } from "./your-bus-words";

type Rows<F extends keyof Database["public"]["Functions"]> = Database["public"]["Functions"][F]["Returns"] extends (infer R)[] ? R : never;
/** The generated types do not say which columns of a function can be null. */
type Nullable<R, K extends keyof R> = Omit<R, K> & { [P in K]: R[P] | null };

export type MoveRow = Omit<Nullable<Rows<"my_bus_joining_leaving">, "section" | "until" | "stop" | "at" | "was_stop">, "bus_id">;

/** Everyone who joins, leaves or gets another stop on the same days, so that a bus's whole first list is one box and not 48. */
export type Moves = { key: string; what: string; days: string; children: { id: string; name: string; section: string | null; lines: string[] }[] };

function lineOf(row: MoveRow): string {
  const way = words.way[row.trip as Trip];
  if (row.what === "leaves") return words.leavesFrom(way, row.was_stop ?? "");
  const at = row.at === null ? "" : clockInWords(shortTime(row.at));
  return row.what === "moves" ? words.movesTo(way, row.stop ?? "", at, row.was_stop ?? "") : words.joinsAt(way, row.stop ?? "", at);
}

/** Who joins the bus, leaves it or gets another stop on it, in the database's order (by day, then by name); both journeys of one child on the same days are one. */
export function movesInWords(rows: readonly MoveRow[]): Moves[] {
  const groups = new Map<string, Moves>();
  for (const row of rows) {
    const key = `${row.what} ${row.on_day} ${row.until ?? ""}`;
    const group = groups.get(key) ?? { key, what: row.what, days: words.days(row.on_day, row.until), children: [] };
    let child = group.children.find((c) => c.id === row.student_id);
    if (!child) group.children.push((child = { id: row.student_id, name: row.child, section: row.section, lines: [] }));
    child.lines.push(lineOf(row));
    groups.set(key, group);
  }
  return [...groups.values()];
}
