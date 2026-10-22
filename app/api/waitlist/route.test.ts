import { describe, it, expect, beforeEach, vi } from "vitest";
import { NextRequest } from "next/server";
import { POST } from "./route";
import { createAdminClient } from "@/lib/supabase/admin";
import { sendWaitlistConfirmation } from "@/lib/waitlist-email";
import { passesRobotCheck } from "@/lib/robot-check";

// The route persists via the service-role Supabase client and sends a
// best-effort confirmation email. Both are mocked here so the suite stays a
// pure unit test (no DB, no network); the real insert is exercised by the RLS
// integration suite, and the real email by lib/waitlist-email.test.ts.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/waitlist-email", () => ({ sendWaitlistConfirmation: vi.fn() }));
// The check itself is tested in lib/robot-check.test.ts; here, what the route does with its answer.
vi.mock("@/lib/robot-check", () => ({ passesRobotCheck: vi.fn() }));

const mockedCreateAdmin = vi.mocked(createAdminClient);
const mockedSendEmail = vi.mocked(sendWaitlistConfirmation);
const mockedRobotCheck = vi.mocked(passesRobotCheck);

// Wire createAdminClient() to a fake client whose .from("waitlist").insert()
// resolves to `result`. Returns the insert spy for asserting the stored row.
function wireInsert(result: { error: unknown } = { error: null }) {
  const insert = vi.fn().mockResolvedValue(result);
  const from = vi.fn(() => ({ insert }));
  mockedCreateAdmin.mockReturnValue({
    from,
  } as unknown as ReturnType<typeof createAdminClient>);
  return insert;
}

// Each test uses a distinct x-real-ip so the module-level rate limiter (which
// persists across tests in this file) doesn't bleed between cases.
function makeReq(
  body: unknown,
  headers: Record<string, string> = {},
): NextRequest {
  return new NextRequest("http://localhost/api/waitlist", {
    method: "POST",
    headers: { "content-type": "application/json", ...headers },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
}

// Pull the row passed to .insert() in the most recent call.
function insertedRow(insert: ReturnType<typeof vi.fn>) {
  return insert.mock.calls[0]![0] as Record<string, unknown>;
}

beforeEach(() => {
  vi.restoreAllMocks();
  // restoreAllMocks resets spyOn mocks but not the module-mock vi.fn()s above —
  // clear their call history so assertions don't see prior tests' calls.
  vi.clearAllMocks();
  vi.spyOn(console, "warn").mockImplementation(() => {});
  vi.spyOn(console, "error").mockImplementation(() => {});
  // Default: a fresh successful insert and a no-op email.
  wireInsert({ error: null });
  mockedSendEmail.mockResolvedValue({ ok: false, skipped: true });
  mockedRobotCheck.mockResolvedValue(true);
});

describe("POST /api/waitlist", () => {
  it("rejects a non-JSON content-type with 415", async () => {
    const res = await POST(
      makeReq("plain text", {
        "content-type": "text/plain",
        "x-real-ip": "10.0.0.1",
      }),
    );
    expect(res.status).toBe(415);
  });

  it("rejects an over-sized body with 413", async () => {
    const huge = JSON.stringify({ contact: "a@b.com", name: "x".repeat(5000) });
    const res = await POST(makeReq(huge, { "x-real-ip": "10.0.0.2" }));
    expect(res.status).toBe(413);
  });

  it("rejects malformed JSON with 400", async () => {
    const res = await POST(makeReq("{not json", { "x-real-ip": "10.0.0.3" }));
    expect(res.status).toBe(400);
  });

  it("answers JSON that is not an object (null, a number, a list) with 400, not a crash (#353)", async () => {
    const insert = wireInsert({ error: null });
    for (const [i, raw] of ["null", "42", '"text"', "[]", '[{"contact":"a@b.com"}]'].entries()) {
      const res = await POST(makeReq(raw, { "x-real-ip": `10.0.3.${i}` }));
      expect(res.status, raw).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "invalid_request" });
    }
    expect(insert).not.toHaveBeenCalled();
  });

  it("takes only the JSON media type, not a type that merely contains the words (#353)", async () => {
    const loose = await POST(
      makeReq({ contact: "a@b.com" }, { "content-type": "application/x-www-form-urlencoded; x=application/json", "x-real-ip": "10.0.4.1" }),
    );
    expect(loose.status).toBe(415);
    const withCharset = await POST(
      makeReq({ contact: "charset@example.com" }, { "content-type": "application/json; charset=utf-8", "x-real-ip": "10.0.4.2" }),
    );
    expect(withCharset.status).toBe(200);
  });

  it("rejects an invalid contact with 400 (shared classifyContact)", async () => {
    const res = await POST(
      makeReq({ contact: "not-a-real-contact" }, { "x-real-ip": "10.0.0.4" }),
    );
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ ok: false, error: "invalid_contact" });
  });

  it("saves a valid email signup and tags contact_kind 'email'", async () => {
    const insert = wireInsert({ error: null });
    const res = await POST(
      makeReq({ contact: "teacher@example.com" }, { "x-real-ip": "10.0.0.5" }),
    );
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ ok: true });
    expect(insertedRow(insert)).toMatchObject({
      contact: "teacher@example.com",
      contact_kind: "email",
    });
  });

  it("saves a valid Indian phone signup and tags contact_kind 'phone'", async () => {
    const insert = wireInsert({ error: null });
    const res = await POST(
      makeReq({ contact: "98765 43210" }, { "x-real-ip": "10.0.0.6" }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(insertedRow(insert)).toMatchObject({ contact_kind: "phone" });
  });

  it("canonicalizes a phone contact to bare digits before storing (so formats dedupe)", async () => {
    const insert = wireInsert({ error: null });
    await POST(
      makeReq({ contact: "+91 98765 43210" }, { "x-real-ip": "10.0.0.16" }),
    );
    expect(insertedRow(insert).contact).toBe("9876543210");
  });

  it("sends a confirmation email on a new signup", async () => {
    wireInsert({ error: null });
    await POST(
      makeReq(
        { contact: "asha@example.com", name: "Asha", school: "Green Valley" },
        { "x-real-ip": "10.0.0.13" },
      ),
    );
    // The school is saved, but never put into the email (#349).
    expect(mockedSendEmail).toHaveBeenCalledWith({
      to: "asha@example.com",
      name: "Asha",
    });
  });

  it("refuses a signup without the robot check's pass: nothing saved, no email, no slot spent (#349)", async () => {
    const insert = wireInsert({ error: null });
    mockedRobotCheck.mockResolvedValue(false);
    const ip = { "x-real-ip": "10.0.0.40" };
    const res = await POST(makeReq({ contact: "bot@example.com" }, ip));
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "robot_check" });
    expect(insert).not.toHaveBeenCalled();
    expect(mockedSendEmail).not.toHaveBeenCalled();
    expect(mockedRobotCheck).toHaveBeenCalledWith(expect.anything(), "10.0.0.40");
    // The refused try did not take the 30-second slot.
    mockedRobotCheck.mockResolvedValue(true);
    expect((await POST(makeReq({ contact: "person@example.com" }, ip))).status).toBe(200);
  });

  it("treats a duplicate contact (23505) as success without re-sending the email", async () => {
    wireInsert({ error: { code: "23505", message: "duplicate key value" } });
    const res = await POST(
      makeReq({ contact: "dupe@example.com" }, { "x-real-ip": "10.0.0.14" }),
    );
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(mockedSendEmail).not.toHaveBeenCalled();
  });

  it("rate-limits a rapid second submission from the same IP", async () => {
    const ip = { "x-real-ip": "10.0.0.7" };
    const first = await POST(makeReq({ contact: "a@b.com" }, ip));
    expect((await first.json()).ok).toBe(true);
    const second = await POST(makeReq({ contact: "a@b.com" }, ip));
    expect(second.status).toBe(429);
    expect(await second.json()).toMatchObject({ error: "rate_limited" });
  });

  it("does NOT consume the rate-limit slot when the save fails (retry allowed)", async () => {
    wireInsert({ error: { code: "500", message: "boom" } });
    const ip = { "x-real-ip": "10.0.0.8" };

    const first = await POST(makeReq({ contact: "a@b.com" }, ip));
    expect(first.status).toBe(502);
    // A genuine retry must not be locked out for 30s after a server-side failure.
    const second = await POST(makeReq({ contact: "a@b.com" }, ip));
    expect(second.status).toBe(502);
    expect(second.status).not.toBe(429);
  });

  it("returns 502 when the admin client cannot be created", async () => {
    mockedCreateAdmin.mockImplementation(() => {
      throw new Error("SUPABASE_SECRET_KEY is not set");
    });
    const res = await POST(
      makeReq({ contact: "a@b.com" }, { "x-real-ip": "10.0.0.15" }),
    );
    expect(res.status).toBe(502);
    expect(await res.json()).toMatchObject({ ok: false, error: "save_failed" });
  });

  it("drops an unknown role to empty before storing (allowlist)", async () => {
    const insert = wireInsert({ error: null });
    await POST(
      makeReq(
        { contact: "e@f.com", role: "Supreme Overlord" },
        { "x-real-ip": "10.0.0.9" },
      ),
    );
    expect(insertedRow(insert).role).toBe("");
  });

  it("stores a known role unchanged", async () => {
    const insert = wireInsert({ error: null });
    await POST(
      makeReq(
        { contact: "g@h.com", role: "Principal / Head" },
        { "x-real-ip": "10.0.0.10" },
      ),
    );
    expect(insertedRow(insert).role).toBe("Principal / Head");
  });

  it("caps over-long free-text fields to 200 chars before storing", async () => {
    const insert = wireInsert({ error: null });
    await POST(
      makeReq(
        {
          contact: "a@b.com",
          name: "n".repeat(300),
          school: "s".repeat(300),
          city: "c".repeat(300),
          source: "x".repeat(300),
        },
        { "x-real-ip": "10.0.0.11" },
      ),
    );
    const row = insertedRow(insert);
    expect(row.name).toHaveLength(200);
    expect(row.school).toHaveLength(200);
    expect(row.city).toHaveLength(200);
    expect(row.source).toHaveLength(200);
  });

  it("defaults a missing source to 'unknown' and trims fields", async () => {
    const insert = wireInsert({ error: null });
    await POST(
      makeReq({ contact: "a@b.com", name: "  Asha  " }, { "x-real-ip": "10.0.0.12" }),
    );
    const row = insertedRow(insert);
    expect(row.name).toBe("Asha");
    expect(row.source).toBe("unknown");
  });
});
