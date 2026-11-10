import { beforeEach, describe, expect, it, vi } from "vitest";

// The wiring of Rahat's clock for one person (./away-deps.ts): the reads
// behind it, the pass, the tasks and the replies are stood in, so what is
// tested is how a visit runs them: tasks and replies side by side, replies
// kept out of the quiet hours, and a failure in the replies never stopping
// the tasks. The rule of who is visited is ./away.test.ts.
const { mockAsker, mockRunDue, mockPrepare, mockSettings, mockRealPrepareDeps } = vi.hoisted(() => ({
  mockAsker: vi.fn(),
  mockRunDue: vi.fn(),
  mockPrepare: vi.fn(),
  mockSettings: vi.fn(),
  mockRealPrepareDeps: vi.fn(),
}));
vi.mock("./ask", () => ({ awayAsker: mockAsker }));
vi.mock("./away-pass", () => ({ mintPass: () => ({ token: "pass", expiresAt: new Date("2026-11-10T03:00:00Z") }) }));
vi.mock("./due", () => ({ runDue: mockRunDue }));
vi.mock("./due-deps", () => ({ realDueDeps: () => ({}) }));
vi.mock("./prepare", () => ({ prepareReplies: mockPrepare }));
vi.mock("./prepare-deps", () => ({ realPrepareDeps: mockRealPrepareDeps }));
vi.mock("@/lib/settings/read", () => ({ readSchoolSettings: mockSettings }));

import { realAwayDeps } from "./away-deps";

const WHO = { userId: "user-sharma", schoolId: "school-dev" };
const FOUND = { ok: true, db: {}, asker: { userId: WHO.userId, schoolId: WHO.schoolId }, deps: {}, tools: [] };
const QUIET = { from: "21:00", to: "06:00" };
// 8:05 and 21:30 in India.
const MORNING = new Date("2026-11-10T02:35:00Z");
const NIGHT = new Date("2026-11-10T16:00:00Z");

function deps(at: Date, rows: { prepare?: unknown[] } = {}) {
  const rpc = vi.fn(async () => ({ data: rows.prepare ?? [], error: null }));
  const d = realAwayDeps({ admin: { rpc } as never, key: {} as never, clientFor: () => ({}) as never, now: () => at });
  return { d, rpc };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockAsker.mockResolvedValue(FOUND);
  mockRunDue.mockResolvedValue({ ran: 1, skipped: 0, held: 0 });
  mockPrepare.mockResolvedValue({ prepared: 2 });
  mockSettings.mockResolvedValue({ quietHours: QUIET });
  mockRealPrepareDeps.mockReturnValue({});
});

describe("Rahat's clock for one person", () => {
  it("reads who has a reply to prepare from the clock's second read", async () => {
    const { d, rpc } = deps(MORNING, { prepare: [{ school_id: "school-dev", user_id: "user-sharma", last_message_at: "2026-11-10T02:10:00+00:00" }] });
    expect(await d.preparing(MORNING)).toEqual([{ schoolId: "school-dev", userId: "user-sharma", lastMessageAt: "2026-11-10T02:10:00+00:00" }]);
    expect(rpc).toHaveBeenCalledWith("rahat_away_prepare_due", { p_now: MORNING.toISOString(), p_limit: 20 });
  });

  it("runs the person's tasks and prepares their replies, kept as prepared while they were away", async () => {
    const { d } = deps(MORNING);
    expect(await d.runFor(WHO)).toEqual({ ran: 1, skipped: 0, held: 0, prepared: 2 });
    expect(mockRealPrepareDeps).toHaveBeenCalledWith(FOUND, "while_away");
  });

  it("prepares nothing in the school's quiet hours, and still runs the tasks", async () => {
    const { d } = deps(NIGHT);
    expect(await d.runFor(WHO)).toEqual({ ran: 1, skipped: 0, held: 0, prepared: 0 });
    expect(mockPrepare).not.toHaveBeenCalled();
    expect(mockRunDue).toHaveBeenCalledTimes(1);
  });

  it("keeps the tasks when the replies fail, and logs no more than that they failed", async () => {
    mockPrepare.mockRejectedValue(new Error("model down"));
    const { d } = deps(MORNING);
    expect(await d.runFor(WHO)).toEqual({ ran: 1, skipped: 0, held: 0, prepared: 0 });
    expect(vi.mocked(console.error).mock.calls).toEqual([["[clock/tasks] a person's replies could not be prepared:", "model down"]]);
  });

  it("answers not_staff, running nothing, when the person's pass finds them on no staff there", async () => {
    mockAsker.mockResolvedValue({ ok: false, refusal: "not_staff" });
    const { d } = deps(MORNING);
    expect(await d.runFor(WHO)).toBe("not_staff");
    expect(mockRunDue).not.toHaveBeenCalled();
    expect(mockPrepare).not.toHaveBeenCalled();
  });
});
