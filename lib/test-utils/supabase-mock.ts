/**
 * Minimal mock of the Supabase JS client for unit-testing server actions.
 *
 * What it does:
 *   - Stubs `auth.getUser()` with a configurable user (or null = "not signed in").
 *   - Stubs `from(table)` with a chainable proxy that records every method call
 *     (so tests can assert exactly what was passed to insert / upsert / select).
 *   - Resolves the awaited chain with a configured `{ data, error }` keyed by
 *     `${table}.${operation}` where operation is the first of
 *     insert / select / update / upsert / delete invoked in the chain.
 *
 * What it does NOT do:
 *   - Enforce RLS — who reaches what (each school alone, the access rule) is proven by the
 *     real-Postgres integration suite (`supabase/rls.integration.test.ts`).
 *     Mocks can't catch RLS holes.
 *   - Validate column types or constraints — that's real schema's job.
 *   - Resolve onConflict semantics — real upsert behavior is the DB's job.
 *
 * Use this for: catching regressions in auth gates, input validation, field
 * mapping (assert what fields land in insert/upsert), error message bubbling,
 * and revalidatePath calls.
 *
 * Tests configure a response per `${table}.${operation}` key. If a key is
 * missing, the chain resolves to `{ data: null, error: null }`.
 *
 * Example:
 *
 *   const supabase = createMockSupabase({
 *     user: { id: "teacher-1" },
 *     responses: {
 *       "students.select": { data: [{ id: "s1" }], error: null },
 *       "attendance.upsert": { error: null },
 *     },
 *   });
 *   mockedCreateClient.mockResolvedValue(supabase as never);
 *   // … run the action, then …
 *   expect(supabase.callsFor("attendance")).toContainEqual(
 *     expect.objectContaining({ method: "upsert" }),
 *   );
 */

/** `count` stands in for a `{ count: "exact" }` read, as readCount() takes it. */
type RpcCall = PromiseLike<{ data: unknown; error: unknown }> & {
  order: (column: string) => RpcCall;
  range: (from: number, to: number) => RpcCall;
  or: (filters: string) => RpcCall;
  eq: (column: string, value: unknown) => RpcCall;
  limit: (rows: number) => RpcCall;
  in: (column: string, values: readonly unknown[]) => RpcCall;
  lt: (column: string, value: unknown) => RpcCall;
};

export type MockResult = { data?: unknown; error?: unknown; count?: number | null };
export type MockResponseValue =
  | MockResult
  | ((chain: CallRecord[]) => MockResult);
export type MockResponses = Record<string, MockResponseValue>;

export type CallRecord = {
  table: string;
  method: string;
  args: unknown[];
};

export type MockSupabase = {
  auth: {
    getUser: () => Promise<{
      data: { user: { id: string } | null };
      error: null;
    }>;
    getClaims: () => Promise<{ data: { claims: { aal: string } } | null; error: null }>;
  };
  from: (table: string) => unknown;
  /** Postgres function call. Records under table key `rpc.<fn>` and resolves
   * from the response configured at the same key. No chaining — callers await
   * it directly, page it with `.order()` and `.range()`, filter its rows with
   * `.eq()`, or narrow it with `.or()`, which the mock lets through unfiltered,
   * as the real client allows. */
  rpc: (fn: string, args?: unknown) => RpcCall;
  /** Every recorded method call across all tables, in insertion order. */
  calls: CallRecord[];
  /** Helper: every call against a specific table, in insertion order. */
  callsFor: (table: string) => CallRecord[];
};

const TERMINAL_OPS = new Set([
  "insert",
  "select",
  "update",
  "upsert",
  "delete",
]);

export function createMockSupabase(
  opts: {
    user?: { id: string } | null;
    responses?: MockResponses;
    /** The sign-in's level in its checked claims: aal2 (the default) once the
     * Rahat team's authenticator code was typed, aal1 after a password or an
     * emailed code alone (#1003). */
    aal?: "aal1" | "aal2";
  } = {},
): MockSupabase {
  const calls: CallRecord[] = [];

  function makeBuilder(table: string): unknown {
    let operation: string | null = null;
    const chain: CallRecord[] = [];

    // We return the same proxy from every method call so the chain shares
    // state (operation + chain log) — `new Proxy({}, handler)` per call would
    // create a fresh state per link, breaking the lookup. The handler closure
    // captures `proxy` before it's assigned (chicken-and-egg with const).
    // eslint-disable-next-line prefer-const
    let proxy: unknown;

    const handler: ProxyHandler<object> = {
      get(_target, prop) {
        if (typeof prop !== "string") return undefined;

        // Promise resolution — Supabase builders are themselves thenables, so
        // `await query` triggers .then. Resolve with the configured response.
        if (prop === "then") {
          return (
            onFulfilled?: (v: MockResult) => unknown,
            onRejected?: (e: unknown) => unknown,
          ) => {
            const key = `${table}.${operation ?? "select"}`;
            const responseOrFn = opts.responses?.[key];
            const baseResult: MockResult =
              typeof responseOrFn === "function"
                ? responseOrFn(chain)
                : (responseOrFn ?? { data: null, error: null });
            // Normalize so `data` and `error` are always present, and `count`
            // when the response gives one.
            const normalized = {
              data: baseResult.data ?? null,
              error: baseResult.error ?? null,
              ...(baseResult.count !== undefined ? { count: baseResult.count } : {}),
            };
            return Promise.resolve(normalized).then(onFulfilled, onRejected);
          };
        }

        // Don't trap .catch / .finally — let them surface as undefined; await
        // semantics only need .then. Anything else not on the chain is also
        // undefined and won't be called.
        if (prop === "catch" || prop === "finally") {
          return undefined;
        }

        // Method call: log it, set operation if it's the first terminal op.
        return (...args: unknown[]) => {
          if (TERMINAL_OPS.has(prop) && operation === null) {
            operation = prop;
          }
          const record: CallRecord = { table, method: prop, args };
          chain.push(record);
          calls.push(record);
          return proxy;
        };
      },
    };

    proxy = new Proxy({}, handler);
    return proxy;
  }

  return {
    auth: {
      getUser: async () => ({
        data: { user: opts.user ?? null },
        error: null,
      }),
      getClaims: async () => ({
        data: opts.user ? { claims: { aal: opts.aal ?? "aal2" } } : null,
        error: null,
      }),
    },
    from: (table: string) => makeBuilder(table),
    // Like the real client's, awaited as it is, or paged with `.order()` and `.range()` for a function that answers rows.
    rpc: (fn: string, args?: unknown) => {
      const key = `rpc.${fn}`;
      const record: CallRecord = { table: key, method: "rpc", args: [args] };
      calls.push(record);
      const responseOrFn = opts.responses?.[key];
      let window: [number, number] | null = null;
      const filters: [string, unknown][] = [];
      const answer = () => {
        const result: MockResult =
          typeof responseOrFn === "function"
            ? responseOrFn([
                record,
                ...filters.map(([column, value]) => ({ table: key, method: "eq", args: [column, value] }) as CallRecord),
                ...(window ? [{ table: key, method: "range", args: window } as CallRecord] : []),
              ])
            : (responseOrFn ?? { data: null, error: null });
        // Rows that fail an `.eq()` are left out, as the real client's filter does.
        let rows = Array.isArray(result.data)
          ? (result.data as Record<string, unknown>[]).filter((row) => filters.every(([column, value]) => row[column] === value))
          : null;
        if (rows && window) rows = rows.slice(window[0], window[1] + 1);
        const data = rows ?? result.data ?? null;
        return { data, error: result.error ?? null };
      };
      const builder: RpcCall = {
        order: () => builder,
        or: (filter: string) => {
          calls.push({ table: key, method: "or", args: [filter] });
          return builder;
        },
        // Recorded, so a test can check whose rows, and of which days, were asked for; the mock's answer is what the test typed in.
        in: (column: string, values: readonly unknown[]) => {
          calls.push({ table: key, method: "in", args: [column, values] });
          return builder;
        },
        lt: (column: string, value: unknown) => {
          calls.push({ table: key, method: "lt", args: [column, value] });
          return builder;
        },
        eq: (column: string, value: unknown) => {
          filters.push([column, value]);
          calls.push({ table: key, method: "eq", args: [column, value] });
          return builder;
        },
        limit: () => builder,
        range: (from: number, to: number) => {
          window = [from, to];
          return builder;
        },
        then: (resolve, reject) => Promise.resolve().then(answer).then(resolve, reject),
      };
      return builder;
    },
    calls,
    callsFor: (table: string) => calls.filter((c) => c.table === table),
  };
}
