import { describe, expect, it, vi } from "vitest";
import { askMeant } from "./ask-meant";

const ASK = { schoolId: "school", page: { kind: "marks" as const, testId: "test" }, said: "swavik", doubtful: ["swavik"] };
const SOUVIK = { id: "souvik", name: "Souvik Das" };
const answering = (body: unknown, status = 200) => vi.fn(async () => new Response(typeof body === "string" ? body : JSON.stringify(body), { status }));

describe("asking who the teacher meant", () => {
  it("sends the school, the page and her words, and gives back the children to offer", async () => {
    const send = answering({ ok: true, children: [[SOUVIK]] });
    expect(await askMeant(ASK, send as unknown as typeof fetch)).toEqual([[SOUVIK]]);
    const [address, init] = send.mock.calls[0] as unknown as [string, RequestInit];
    expect(address).toBe("/api/speech/meant");
    expect(JSON.parse(init.body as string)).toEqual({ school: "school", page: { kind: "marks", testId: "test" }, said: "swavik", doubtful: ["swavik"] });
  });

  it.each([
    ["is refused", answering({ ok: false }, 403)],
    ["fails", answering({ ok: false }, 502)],
    ["cannot be read", answering("<html>")],
    ["is not the children", answering({ ok: true, children: ["Souvik Das"] })],
    ["is about more words than were asked", answering({ ok: true, children: [[SOUVIK], [SOUVIK]] })],
    ["never comes", vi.fn(async () => Promise.reject(new DOMException("late", "TimeoutError")))],
  ])("is no answer, so the page keeps its line, when the answer %s", async (_, send) => {
    expect(await askMeant(ASK, send as unknown as typeof fetch)).toBeNull();
  });
});
