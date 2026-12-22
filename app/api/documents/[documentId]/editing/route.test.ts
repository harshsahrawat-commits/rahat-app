// The address the editor saves a Workspace document through (#1633): each step runs the server action of the
// same name, so its checks are the only ones.

import { describe, expect, it, vi } from "vitest";
import { POST } from "./route";

const actions = vi.hoisted(() => ({
  lockWorkspaceDocument: vi.fn(async () => ({ ok: true, value: "2026-12-22T10:02:00Z" })),
  saveWorkspaceDocument: vi.fn(async () => ({ ok: true, value: 2 })),
  unlockWorkspaceDocument: vi.fn(async () => ({ ok: true })),
}));
vi.mock("@/app/actions/documents", () => actions);

const send = (body: unknown) =>
  POST(new Request("http://localhost/api/documents/d1/editing", { method: "POST", body: JSON.stringify(body) }), {
    params: Promise.resolve({ documentId: "d1" }),
  });

describe("what the editor sends while a person types", () => {
  it("saves through the same action, and its checks, as the rest of the Workspace", async () => {
    const res = await send({ school: "dev-school", op: "save", seenVersion: 1, body: { type: "doc" }, name: null });
    expect(await res.json()).toEqual({ ok: true, value: 2 });
    expect(actions.saveWorkspaceDocument).toHaveBeenCalledWith("dev-school", { documentId: "d1", seenVersion: 1, body: { type: "doc" }, name: null });
  });

  it("takes and lets go of the document for its school", async () => {
    await send({ school: "dev-school", op: "lock" });
    await send({ school: "dev-school", op: "unlock" });
    expect(actions.lockWorkspaceDocument).toHaveBeenCalledWith("dev-school", { documentId: "d1" });
    expect(actions.unlockWorkspaceDocument).toHaveBeenCalledWith("dev-school", { documentId: "d1" });
  });

  it("refuses a request that names no school or no such step", async () => {
    expect((await send({ op: "unlock" })).status).toBe(400);
    expect((await send({ school: "dev-school", op: "delete" })).status).toBe(400);
    expect((await send(null)).status).toBe(400);
  });
});
