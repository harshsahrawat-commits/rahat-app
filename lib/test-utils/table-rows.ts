/**
 * What a table that holds these rows answers a read, for createMockSupabase():
 * the filters, the order and the limit of the read itself, applied to the rows
 * as the database applies them. A read that loses one of its filters then
 * answers with another school's row, or another year's, instead of the same one.
 */

import type { CallRecord, MockResult } from "./supabase-mock";

export const tableRows =
  (rows: readonly Record<string, unknown>[]) =>
  (chain: CallRecord[]): MockResult => {
    let kept = [...rows];
    for (const { method, args } of chain) {
      const [column, value, third] = args as [string, unknown, unknown];
      if (method === "eq" || method === "is") kept = kept.filter((r) => r[column] === value);
      if (method === "not") kept = kept.filter((r) => r[column] !== third);
      if (method === "order") kept.sort((a, b) => String(a[column]).localeCompare(String(b[column])) * ((value as { ascending?: boolean } | undefined)?.ascending === false ? -1 : 1));
      if (method === "limit") kept = kept.slice(0, column as unknown as number);
    }
    if (!chain.some((c) => c.method === "maybeSingle")) return { data: kept };
    return kept.length > 1 ? { error: { message: "more than one row" } } : { data: kept[0] ?? null };
  };
