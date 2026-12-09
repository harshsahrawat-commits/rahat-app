/**
 * One database connection shared by the tests of a file, which a test that ran past its time limit cannot reach once
 * the next test has started (#1268).
 *
 * Vitest stops waiting for a test at its time limit and starts the next one, but the late test keeps running. On a
 * plain shared connection its remaining statements, and the rollback that ends its transaction, then land in the
 * next test's transaction: one slow test showed up as two failures, and the second looked like a real bug (#1265's
 * "sessions of one school cannot overlap", #1267's "entry-level claims").
 *
 * So each test runs bound to the connection that was current when it started (Vitest's aroundEach with Node's
 * AsyncLocalStorage, which follows every statement the test starts, however late). After a test fails, its
 * connection is ended, at the database as well, and a fresh one serves the tests after it: a late test then finds
 * its own connection closed and reaches nobody else's. A test that passes leaves the connection as it is, and the
 * hooks outside a test (beforeAll, afterAll) use the current connection.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import type { Client } from "pg";

/** What this needs of a connection; pg's Client has it. */
export interface Endable {
  end(): Promise<void>;
  on(event: "error", listener: (err: Error) => void): unknown;
}

/** What aroundEach hands over of the test that just ran: its outcome. */
type RanTest = { task: { result?: { state: string } } };

export interface SharedConnection<C extends Endable> {
  /** Stands for the connection of the test that is running, or the current one outside a test. */
  readonly client: C;
  /** Opens the first connection: call it in beforeAll. */
  open(): Promise<void>;
  /** For aroundEach: runs one test on the current connection, and replaces that connection if the test failed. */
  around(runTest: () => Promise<void>, context: RanTest): Promise<void>;
  /** Ends the current connection: call it in afterAll. */
  close(): Promise<void>;
}

/**
 * `connect` opens and checks a new connection. `endOld(fresh, old)` ends a failed test's connection at the database,
 * from the fresh one, before that connection is ended here too (see endAtTheDatabase for pg).
 */
export function sharedConnection<C extends Endable>(
  connect: () => Promise<C>,
  endOld: (fresh: C, old: C) => Promise<void>,
): SharedConnection<C> {
  const runningTest = new AsyncLocalStorage<C>();
  let current: C | undefined;

  const now = (): C => {
    const c = runningTest.getStore() ?? current;
    if (!c) throw new Error("The shared database connection is not open: call open() in beforeAll.");
    return c;
  };

  const client = new Proxy({} as C, {
    get(_target, prop) {
      const c = now();
      const value: unknown = Reflect.get(c, prop, c);
      return typeof value === "function" ? value.bind(c) : value;
    },
  });

  return {
    client,
    async open() {
      current = await connect();
    },
    async around(runTest, context) {
      const mine = now();
      await runningTest.run(mine, runTest);
      if (context.task.result?.state !== "fail") return;
      // The test may still be running on `mine` (it ran past its time limit), so a fresh connection takes over,
      // and `mine` is ended under it. Its error event, when the database ends it, must not stop the run.
      const fresh = await connect();
      mine.on("error", () => {});
      try {
        await endOld(fresh, mine);
      } finally {
        current = fresh;
        // Not awaited: the late test may hold a statement on it, and the database has ended its session already.
        mine.end().catch(() => {});
      }
    },
    async close() {
      await current?.end();
      current = undefined;
    },
  };
}

/** For a connection with nothing to end at a database (a stand-in in a test). */
export async function endNothing(): Promise<void> {}

/**
 * For pg: ends the old connection's session at the database, from the fresh connection, and waits up to 5 seconds
 * for it to go. The late test's statement stops and its transaction rolls back at once, so a lock or a half-done
 * write of it never waits in the way of the next test.
 */
export async function endAtTheDatabase(fresh: Client, old: Client): Promise<void> {
  // pg keeps the session's number (Postgres's process id) on the connection, though its types do not name it. A
  // connection that never finished connecting has none, and no session at the database to end.
  const pid = (old as Client & { processID?: number | null }).processID;
  if (!pid) return;
  const ended = await fresh.query<{ ended: boolean }>("select pg_terminate_backend($1, 5000) as ended", [pid]);
  if (ended.rows[0]?.ended) return;
  // False also when the session had already gone by itself; only one still there is a failure to say out loud,
  // since its locks would hold up the next test, the very thing this file is here to stop.
  const left = await fresh.query("select 1 from pg_stat_activity where pid = $1", [pid]);
  if (left.rowCount) throw new Error(`The late test's database session (process ${pid}) did not end within 5 seconds.`);
}
