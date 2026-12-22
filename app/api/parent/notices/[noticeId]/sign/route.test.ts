// The family's signing endpoints (sign, sign/code, sign/finish): the
// signed-in parent, the notice and child named, the engine's answer as it is;
// a refusal is a 409 in words, Rahat's own failure a 502. The engine itself
// is tested in lib/documents/signing/family.test.ts.

import { beforeEach, describe, expect, it, vi } from "vitest";
import { createMockSupabase } from "@/lib/test-utils/supabase-mock";

const { mockResolveApiSession, mockSign, mockCode, mockFinish } = vi.hoisted(() => ({
  mockResolveApiSession: vi.fn(),
  mockSign: vi.fn(),
  mockCode: vi.fn(),
  mockFinish: vi.fn(),
}));
vi.mock("@/lib/supabase/api-session", () => ({ resolveApiSession: mockResolveApiSession }));
vi.mock("@/lib/documents/signing/family", () => ({ signFamilyCopy: mockSign, requestFamilyCode: mockCode, finishFamilyCopy: mockFinish }));

import { FAMILY_COULDNT } from "@/lib/documents/signing/family-routes";
import { FAMILY_SIGNING_WORDS } from "@/lib/documents/words";
import { POST as code } from "./code/route";
import { POST as finish } from "./finish/route";
import { POST as sign } from "./route";

const NOTICE = "dddddddd-0000-4000-8000-000000000001";
const STUDENT = "dddddddd-0000-4000-8000-0000000000a1";

function signedIn(userId = `p-${Math.random()}`) {
  const supabase = createMockSupabase({ user: { id: userId } });
  mockResolveApiSession.mockResolvedValue({ supabase, user: { id: userId, email: "priya@example.test" }, via: "cookie" });
  return { supabase, userId };
}

const req = (body: unknown, headers: Record<string, string> = {}) =>
  new Request(`http://localhost/api/parent/notices/${NOTICE}/sign`, {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
const params = (noticeId = NOTICE) => ({ params: Promise.resolve({ noticeId }) });

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
});

describe("POST /api/parent/notices/[noticeId]/sign", () => {
  it("401s when signed out", async () => {
    mockResolveApiSession.mockResolvedValue(null);
    expect((await sign(req({ studentId: STUDENT }), params())).status).toBe(401);
  });

  it("answers a malformed notice or child like a stranger's, without signing", async () => {
    signedIn();
    expect((await sign(req({ studentId: "nope" }), params())).status).toBe(404);
    expect((await sign(req("{broken"), params())).status).toBe(404);
    expect((await sign(req({ studentId: STUDENT }), params("nope"))).status).toBe(404);
    expect(mockSign).not.toHaveBeenCalled();
  });

  it("hands the engine the parent, the child, the answer, the IP address and the device", async () => {
    const { userId } = signedIn();
    mockSign.mockResolvedValue({ ok: true, completed: true, warning: null });
    const res = await sign(
      req(
        { studentId: STUDENT.toUpperCase(), answer: "consent", typedName: "Priya Kumar", code: "123456", useImage: true },
        { "x-real-ip": "203.0.113.9", "user-agent": "Mozilla/5.0" },
      ),
      params(),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, completed: true, warning: null });
    expect(mockSign.mock.calls[0]![1]).toEqual({
      noticeId: NOTICE,
      studentId: STUDENT,
      userId,
      code: "123456",
      typedName: "Priya Kumar",
      answer: "consent",
      useImage: true,
      ip: "203.0.113.9",
      device: "Mozilla/5.0",
    });
  });

  it("is a 409 with the engine's words for a refusal, and a 502 when Rahat couldn't do it", async () => {
    signedIn();
    mockSign.mockResolvedValue({ ok: false, error: FAMILY_SIGNING_WORDS.errors.answer });
    let res = await sign(req({ studentId: STUDENT }), params());
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ ok: false, error: FAMILY_SIGNING_WORDS.errors.answer });
    mockSign.mockResolvedValue({ ok: false, error: FAMILY_COULDNT });
    res = await sign(req({ studentId: STUDENT }), params());
    expect(res.status).toBe(502);
  });
});

describe("POST /api/parent/notices/[noticeId]/sign/code", () => {
  it("asks the engine for a code, giving it the sign-in email, and says where the engine sent it: the family's contact email when set (the families plan, reading 5)", async () => {
    const { userId } = signedIn();
    mockCode.mockResolvedValue({ ok: true, email: "priya.work@mail.test" });
    const res = await code(req({ studentId: STUDENT }), params());
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, email: "priya.work@mail.test" });
    expect(mockCode.mock.calls[0]![1]).toEqual({ noticeId: NOTICE, studentId: STUDENT, userId, email: "priya@example.test" });
  });
});

describe("POST /api/parent/notices/[noticeId]/sign/finish", () => {
  it("asks the engine to finish the family's copy", async () => {
    const { userId } = signedIn();
    mockFinish.mockResolvedValue({ ok: true });
    expect((await finish(req({ studentId: STUDENT }), params())).status).toBe(200);
    expect(mockFinish.mock.calls[0]![1]).toEqual({ noticeId: NOTICE, studentId: STUDENT, userId });
  });
});
