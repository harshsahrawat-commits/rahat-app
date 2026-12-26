// The address a tap on "Not done" is sent to (docs/homework.md): it hands the
// tap to markHomeworkNotDone(), which decides who may mark whom, and gives its
// answer back, with the moment a mark was kept.

import { beforeEach, describe, expect, it, vi } from "vitest";

const { markHomeworkNotDone } = vi.hoisted(() => ({ markHomeworkNotDone: vi.fn() }));
vi.mock("@/app/actions/homework", () => ({ markHomeworkNotDone }));

import { POST } from "./route";

const call = (body: unknown) =>
  POST(new Request("http://localhost/api/homework/h-1/not-done", { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body) }), {
    params: Promise.resolve({ homeworkId: "h-1" }),
  });

beforeEach(() => markHomeworkNotDone.mockReset());

describe("POST /api/homework/[homeworkId]/not-done", () => {
  it("Mrs Rao's tap beside Dev is kept under her school and that piece, and the answer comes back uncached, with a moment after it was kept", async () => {
    let clock = 1_000;
    vi.spyOn(Date, "now").mockImplementation(() => clock);
    markHomeworkNotDone.mockImplementation(async () => {
      clock = 2_000;
      return { ok: true };
    });
    const res = await call({ school: "sunrise", studentId: "dev", notDone: true });
    expect(markHomeworkNotDone).toHaveBeenCalledWith("sunrise", { homeworkId: "h-1", studentId: "dev", notDone: true });
    expect([res.status, res.headers.get("Cache-Control"), await res.json()]).toEqual([200, "no-store", { ok: true, at: 2_000 }]);
    vi.restoreAllMocks();
  });

  it("a refusal keeps its words, for the list to say beside the child", async () => {
    markHomeworkNotDone.mockResolvedValue({ ok: false, error: "That homework was already deleted." });
    expect(await (await call({ school: "sunrise", studentId: "dev", notDone: false })).json()).toEqual({ ok: false, error: "That homework was already deleted." });
  });

  it("something that is not a tap is refused before anything is asked", async () => {
    for (const body of ["not json", null, {}, { school: "sunrise", studentId: "dev" }, { school: 5, studentId: "dev", notDone: true }, { school: "sunrise", studentId: 5, notDone: true }]) {
      expect((await call(body)).status).toBe(400);
    }
    expect(markHomeworkNotDone).not.toHaveBeenCalled();
  });
});
