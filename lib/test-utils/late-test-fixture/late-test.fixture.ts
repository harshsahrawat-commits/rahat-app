// Two tests that share one connection, run by lib/test-utils/shared-connection.test.ts in a Vitest of their own
// (#1268). The first runs past its time limit and only then tries to end its transaction, as a slow database test
// did on #1265; the second must pass all the same. A stand-in connection keeps this free of a database.
import { afterAll, aroundEach, beforeAll, expect, it } from "vitest";
import { testLimit } from "../../test-time";
import { endNothing, sharedConnection } from "../shared-connection";

/** A stand-in for a database connection: it knows whether a transaction is open, and refuses everything once ended. */
class StandIn {
  static opened = 0;
  readonly number = ++StandIn.opened;
  ended = false;
  inTransaction = false;

  /** Runs `sql`; when `held` is given, the statement takes until `held` settles, like a slow one. */
  async query(sql: string, held?: Promise<void>): Promise<void> {
    if (this.ended) throw new Error(`connection ${this.number} is closed`);
    if (held) await held;
    if (sql === "begin") this.inTransaction = true;
    if (sql === "rollback") this.inTransaction = false;
  }

  async end(): Promise<void> {
    this.ended = true;
  }

  on(): this {
    return this;
  }
}

const db = sharedConnection(async () => new StandIn(), endNothing);
const client = db.client;

beforeAll(() => db.open());
aroundEach((runTest, context) => db.around(runTest, context));
afterAll(() => db.close());

// The second test lets the first one's slow statement finish, then waits to hear what its rollback met.
let letTheLateTestGoOn!: () => void;
const goOn = new Promise<void>((resolve) => (letTheLateTestGoOn = resolve));
let tellWhatTheRollbackMet!: (outcome: string) => void;
const whatTheRollbackMet = new Promise<string>((resolve) => (tellWhatTheRollbackMet = resolve));

it("runs past its time limit", async () => {
  await client.query("begin");
  try {
    await client.query("select a slow statement", goOn);
  } finally {
    tellWhatTheRollbackMet(
      await client.query("rollback").then(
        () => "reached a connection",
        (e: Error) => `refused: ${e.message}`,
      ),
    );
  }
}, testLimit(200));

it("runs next, on a fresh connection, and passes", async () => {
  await client.query("begin");
  letTheLateTestGoOn();
  expect(await whatTheRollbackMet).toBe("refused: connection 1 is closed");
  expect(client.number).toBe(2);
  expect(client.inTransaction).toBe(true);
  await client.query("rollback");
});
