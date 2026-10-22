import { beforeEach, describe, expect, it, vi } from "vitest";
import { NextRequest } from "next/server";
import { accessCodeHash } from "@/lib/admissions/access-code";
import { sendStatusCode } from "@/lib/email/status-code";
import { passesRobotCheck } from "@/lib/robot-check";
import { createAdminClient } from "@/lib/supabase/admin";
import { POST as code } from "./code/route";
import { POST as question } from "./question/route";
import { POST as status } from "./route";

// The service-role client and the email are mocked: what the database
// releases is proven in the tenant-isolation suite. Here: what the three
// routes of an application's own page (step 18) let through, what they send,
// and that they never tell a stranger whether a reference exists.
vi.mock("@/lib/supabase/admin", () => ({ createAdminClient: vi.fn() }));
vi.mock("@/lib/email/status-code", () => ({ sendStatusCode: vi.fn() }));
// The check itself is tested in lib/robot-check.test.ts; here, what the route does with its answer.
vi.mock("@/lib/robot-check", () => ({ passesRobotCheck: vi.fn(async () => true) }));
const mockedAdmin = vi.mocked(createAdminClient);
const mockedEmail = vi.mocked(sendStatusCode);
const mockedRobotCheck = vi.mocked(passesRobotCheck);

function wire(result: { data?: unknown; error?: unknown }) {
  const rpc = vi.fn(async (fn: string, args?: unknown) => {
    void fn;
    void args;
    return { data: null, error: null, ...result };
  });
  mockedAdmin.mockReturnValue({ rpc } as unknown as ReturnType<typeof createAdminClient>);
  return rpc;
}

let ip = 0;
type Route = (req: NextRequest, ctx: { params: Promise<{ school: string }> }) => Promise<Response>;
const call = (route: Route, body: unknown, school = "sunrise", contentType = "application/json") => {
  ip += 1;
  const req = new NextRequest(`http://localhost/api/apply/${school}/status`, {
    method: "POST",
    headers: { "content-type": contentType, "x-real-ip": `10.2.0.${ip}` },
    body: typeof body === "string" ? body : JSON.stringify(body),
  });
  return route(req, { params: Promise.resolve({ school }) });
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.spyOn(console, "error").mockImplementation(() => {});
  mockedEmail.mockResolvedValue({ ok: true });
});

describe("POST /api/apply/<school>/status", () => {
  it("sends the reference and only the code's hash, and gives back what the database releases", async () => {
    const rpc = wire({ data: { application: { reference: "ADM-7F3A-91C2" } } });
    const res = await call(status, { reference: "adm-7f3a-91c2", code: "k7qm 2xdp" });
    expect(res.status).toBe(200);
    expect(res.headers.get("cache-control")).toBe("no-store");
    expect(await res.json()).toEqual({ ok: true, status: { application: { reference: "ADM-7F3A-91C2" } } });
    expect(rpc).toHaveBeenCalledWith("admission_status", {
      p_slug: "sunrise",
      p_reference: "ADM-7F3A-91C2",
      p_code_hash: accessCodeHash("ADM-7F3A-91C2", "K7QM2XDP"),
    });
    expect(JSON.stringify(rpc.mock.calls)).not.toContain("K7QM");
  });

  it("answers a wrong code, a wrong reference and a code that can't be one the same way", async () => {
    wire({ data: null });
    for (const body of [{ reference: "ADM-7F3A-91C2", code: "K7QM-2XDP" }, { reference: "nonsense", code: "K7QM-2XDP" }, { reference: "ADM-7F3A-91C2", code: "0000" }]) {
      const res = await call(status, body);
      expect(res.status).toBe(404);
      expect(await res.json()).toEqual({ ok: false, error: "unknown" });
    }
  });

  it("refuses a body that isn't JSON or is too large, and an address that can't be a school's", async () => {
    wire({ data: null });
    expect((await call(status, "{not json")).status).toBe(400);
    expect((await call(status, { reference: "ADM-7F3A-91C2", code: "K7QM-2XDP", pad: "x".repeat(5_000) })).status).toBe(413);
    expect((await call(status, { reference: "ADM-7F3A-91C2", code: "K7QM-2XDP" }, "Not A School")).status).toBe(404);
  });
});

describe("the requests of an application's own page (#353)", () => {
  it("take only the JSON media type, not a type that merely contains the words", async () => {
    const rpc = wire({ data: null });
    for (const route of [status, code, question]) {
      const res = await call(route, { reference: "ADM-7F3A-91C2", code: "K7QM-2XDP", question: "Why?" }, "sunrise", "application/x-www-form-urlencoded; x=application/json");
      expect(res.status).toBe(400);
      expect(await res.json()).toEqual({ ok: false, error: "invalid_request" });
    }
    expect(rpc).not.toHaveBeenCalled();
  });
});

describe("POST /api/apply/<school>/status/code", () => {
  it("makes a new code, keeps its hash, emails the code to the family, and says nothing about the reference", async () => {
    const rpc = wire({
      data: { set: true, school: "Sunrise School", class_name: "Nursery", session_name: "2027-28", child: "Aarav Sharma", family: { name: "Neha Sharma", email: "neha@example.test" } },
    });
    const res = await call(code, { reference: "ADM-7F3A-91C2" });
    expect(await res.json()).toEqual({ ok: true });
    const sentCode = mockedEmail.mock.calls[0]![0].accessCode;
    expect(sentCode).toMatch(/^[A-HJKMNP-Z2-9]{4}-[A-HJKMNP-Z2-9]{4}$/);
    expect(rpc).toHaveBeenCalledWith("set_admission_code", {
      p_slug: "sunrise",
      p_reference: "ADM-7F3A-91C2",
      p_code_hash: accessCodeHash("ADM-7F3A-91C2", sentCode),
      p_replace: true,
    });
    expect(mockedEmail).toHaveBeenCalledWith(expect.objectContaining({ to: "neha@example.test", reference: "ADM-7F3A-91C2", childName: "Aarav Sharma" }));
  });

  it("refuses a request without the robot check's pass, and makes and sends no code (#349)", async () => {
    const rpc = wire({ data: { set: true, family: { name: "Neha Sharma", email: "neha@example.test" } } });
    mockedRobotCheck.mockResolvedValueOnce(false);
    const res = await call(code, { reference: "ADM-7F3A-91C2" });
    expect(res.status).toBe(403);
    expect(await res.json()).toEqual({ ok: false, error: "robot_check" });
    expect(rpc).not.toHaveBeenCalled();
    expect(mockedEmail).not.toHaveBeenCalled();
  });

  it("answers the same when there is no such application, or the code changed a moment ago, and sends nothing", async () => {
    for (const data of [null, { set: false, wait: true }]) {
      wire({ data });
      expect(await (await call(code, { reference: "ADM-7F3A-91C2" })).json()).toEqual({ ok: true });
    }
    wire({ error: { code: "08006" } });
    expect(await (await call(code, { reference: "ADM-7F3A-91C2" })).json()).toEqual({ ok: true });
    expect(mockedEmail).not.toHaveBeenCalled();
  });
});

describe("POST /api/apply/<school>/status/question", () => {
  it("sends the question with the reference and the code's hash", async () => {
    const rpc = wire({ data: "q-1" });
    const res = await call(question, { reference: "ADM-7F3A-91C2", code: "K7QM-2XDP", question: "  Why is our distance 50?  " });
    expect(await res.json()).toEqual({ ok: true });
    expect(rpc).toHaveBeenCalledWith("ask_admission_question", {
      p_slug: "sunrise",
      p_reference: "ADM-7F3A-91C2",
      p_code_hash: accessCodeHash("ADM-7F3A-91C2", "K7QM-2XDP"),
      p_question: "Why is our distance 50?",
    });
  });

  it("puts the database's refusals into answers the page understands", async () => {
    for (const [hint, error] of [
      ["admission_status_unknown", "unknown"],
      ["admission_questions_entry_only", "entry_only"],
      ["admission_questions_closed", "closed"],
      ["admission_question_invalid", "invalid"],
      ["admission_questions_too_many", "too_many"],
    ]) {
      wire({ error: { code: "23514", hint } });
      expect(await (await call(question, { reference: "ADM-7F3A-91C2", code: "K7QM-2XDP", question: "Why?" })).json(), hint).toEqual({ ok: false, error });
    }
    wire({ error: { code: "08006" } });
    expect(await (await call(question, { reference: "ADM-7F3A-91C2", code: "K7QM-2XDP", question: "Why?" })).json()).toEqual({ ok: false, error: "failed" });
  });

  it("refuses an empty or long question before asking the database", async () => {
    const rpc = wire({ data: "q-1" });
    expect((await call(question, { reference: "ADM-7F3A-91C2", code: "K7QM-2XDP", question: "   " })).status).toBe(400);
    expect((await call(question, { reference: "ADM-7F3A-91C2", code: "K7QM-2XDP", question: "x".repeat(1001) })).status).toBe(400);
    expect(rpc).not.toHaveBeenCalled();
  });
});
