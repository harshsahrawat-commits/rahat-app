import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// The Anthropic SDK is mocked so `new Anthropic()` returns a stub whose
// `messages.parse()` we control per test. Error classes are kept from the
// real module so `instanceof` checks still work in route code — including
// AnthropicError, which the route imports by name to detect structured-
// output parse failures. vi.hoisted is needed because the vi.mock factory
// runs before the file top-level.
const { mockParse } = vi.hoisted(() => ({ mockParse: vi.fn() }));

vi.mock("@anthropic-ai/sdk", async () => {
  const actual =
    await vi.importActual<typeof import("@anthropic-ai/sdk")>(
      "@anthropic-ai/sdk",
    );
  function MockedAnthropic() {
    return { messages: { parse: mockParse } };
  }
  Object.assign(MockedAnthropic, {
    RateLimitError: actual.default.RateLimitError,
    APIError: actual.default.APIError,
  });
  return { default: MockedAnthropic, AnthropicError: actual.AnthropicError };
});

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { POST } from "./route";
import { createClient } from "@/lib/supabase/server";
import {
  createMockSupabase,
  type MockSupabase,
} from "@/lib/test-utils/supabase-mock";

const mockedCreateClient = vi.mocked(createClient);

function setupClient(supabase: MockSupabase) {
  mockedCreateClient.mockResolvedValue(supabase as never);
}

function makeReq(body: unknown): NextRequest {
  return new Request("http://localhost/api/parse-roster", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }) as NextRequest;
}

// One valid parsed student row, matching ParsedStudentSchema. The route
// passes parsed_output.students straight through, so the shape only needs
// to satisfy the happy-path assertions.
const SAMPLE_STUDENT = {
  roll_no: "1",
  admission_no: "4521",
  full_name: "Aarav Sharma",
  father_name: "Rajesh Sharma",
  mother_name: null,
  date_of_birth: "2014-05-12",
};

// Each test uses a distinct user id: the rate limiter is module-level and
// in-memory, so a shared id would let counts bleed between tests.
beforeEach(() => {
  mockedCreateClient.mockReset();
  mockParse.mockReset();
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-test-fake");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

// ---- Auth + input validation ----------------------------------------------

describe("POST /api/parse-roster — auth & input", () => {
  it("returns 401 when no user is signed in", async () => {
    setupClient(createMockSupabase({ user: null }));
    const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json).toEqual({ ok: false, error: "Sign in again." });
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("returns 400 on a malformed JSON body", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-badjson" } }));
    const res = await POST(makeReq("{not json"));
    expect(res.status).toBe(400);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("returns 400 when rawText is missing", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-missing" } }));
    const res = await POST(makeReq({}));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("Paste your roster text");
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("returns 400 when rawText is whitespace only", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-whitespace" } }));
    const res = await POST(makeReq({ rawText: "   \n  \t " }));
    expect(res.status).toBe(400);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("returns 400 when rawText exceeds 50,000 characters", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-toolong" } }));
    const res = await POST(makeReq({ rawText: "x".repeat(50_001) }));
    expect(res.status).toBe(400);
    const json = await res.json();
    expect(json.error).toContain("a lot to parse");
    expect(mockParse).not.toHaveBeenCalled();
  });
});

// ---- Config gates ---------------------------------------------------------

describe("POST /api/parse-roster — config gates", () => {
  it("returns 503 when ANTHROPIC_API_KEY is not set", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    setupClient(createMockSupabase({ user: { id: "t-roster-no-key" } }));
    const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toContain("isn't wired up");
    expect(mockParse).not.toHaveBeenCalled();
  });
});

// ---- Happy path -----------------------------------------------------------

describe("POST /api/parse-roster — happy path", () => {
  it("returns 200 with parsed students and notes on success", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-happy" } }));
    mockParse.mockResolvedValue({
      parsed_output: {
        students: [SAMPLE_STUDENT],
        notes: "Skipped one header row.",
      },
      stop_reason: "end_turn",
    });

    const res = await POST(
      makeReq({ rawText: "Roll Name AdmNo\n1 Aarav Sharma 4521" }),
    );
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.students).toEqual([SAMPLE_STUDENT]);
    expect(json.notes).toBe("Skipped one header row.");
    expect(mockParse).toHaveBeenCalledTimes(1);
  });
});

// ---- AI response handling -------------------------------------------------

describe("POST /api/parse-roster — AI response handling", () => {
  it("returns 502 when the model returns no parsed_output", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-no-output" } }));
    mockParse.mockResolvedValue({
      parsed_output: undefined,
      stop_reason: "max_tokens",
    });

    const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain("Couldn't make sense");
  });

  it("returns 422 when the model finds no student rows", async () => {
    setupClient(
      createMockSupabase({ user: { id: "t-roster-empty-students" } }),
    );
    mockParse.mockResolvedValue({
      parsed_output: { students: [], notes: "No rows recognised." },
      stop_reason: "end_turn",
    });

    const res = await POST(makeReq({ rawText: "just prose, no roster here" }));
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toContain("No student rows found");
  });
});

// ---- Anthropic error ladder ----------------------------------------------

describe("POST /api/parse-roster — Anthropic error ladder", () => {
  it("returns 429 when Anthropic throws RateLimitError", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-anthropic-429" } }));
    // Object.create so `instanceof Anthropic.RateLimitError` succeeds without
    // invoking the real constructor.
    const rateLimit = Object.create(Anthropic.RateLimitError.prototype);
    rateLimit.status = 429;
    rateLimit.message = "rate limit exceeded";
    mockParse.mockRejectedValue(rateLimit);

    const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
    expect(res.status).toBe(429);
  });

  it("returns 502 when Anthropic throws a generic APIError", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-anthropic-502" } }));
    const apiErr = Object.create(Anthropic.APIError.prototype);
    apiErr.status = 500;
    apiErr.message = "internal server error";
    mockParse.mockRejectedValue(apiErr);

    const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain("Couldn't reach the AI");
  });

  it("returns 502 when structured output fails schema validation (AnthropicError)", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-parse-fail" } }));
    // The SDK's zodOutputFormat helper throws a base AnthropicError when the
    // model's structured output fails Zod validation or isn't valid JSON.
    // This is the parse-roster half of the task-D error branch.
    mockParse.mockRejectedValue(
      new AnthropicError(
        "Failed to parse structured output: invalid_type\nValidation issues:\n  - students.0.full_name: expected string",
      ),
    );

    const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain("couldn't structure that cleanly");
  });

  it("returns 500 on a truly unexpected error", async () => {
    setupClient(createMockSupabase({ user: { id: "t-roster-unexpected" } }));
    mockParse.mockRejectedValue(new Error("totally unrelated"));

    const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
    expect(res.status).toBe(500);
  });
});

// ---- Rate limit -----------------------------------------------------------

describe("POST /api/parse-roster — per-user rate limit", () => {
  it("returns 429 on the 11th request within 5 minutes for the same user", async () => {
    // Limiter is 10 calls per 5 minutes — the 11th for the same user trips it.
    const sharedUserId = "t-roster-ratelimited-user";
    mockParse.mockResolvedValue({
      parsed_output: { students: [SAMPLE_STUDENT], notes: null },
      stop_reason: "end_turn",
    });

    let lastStatus = 0;
    for (let i = 0; i < 11; i++) {
      // Re-stub the client each iteration since the previous run consumed it.
      mockedCreateClient.mockResolvedValueOnce(
        createMockSupabase({ user: { id: sharedUserId } }) as never,
      );
      const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
      lastStatus = res.status;
    }

    expect(lastStatus).toBe(429);
  });

  it("frees the slot on an upstream failure, so a genuine retry isn't locked out", async () => {
    // Fairness fix: an admitted request that fails upstream (Anthropic
    // APIError) gives its slot back via limiter.forget(). Eleven straight
    // upstream failures for one teacher must all reach the model (502), never
    // trip the 10/5min limit — without the fix the 11th would return 429.
    const sharedUserId = "t-roster-upstream-fail-frees-slot";

    const apiErr = Object.create(Anthropic.APIError.prototype);
    apiErr.status = 503;
    apiErr.message = "service unavailable";
    mockParse.mockRejectedValue(apiErr);

    const statuses: number[] = [];
    for (let i = 0; i < 11; i++) {
      mockedCreateClient.mockResolvedValueOnce(
        createMockSupabase({ user: { id: sharedUserId } }) as never,
      );
      const res = await POST(makeReq({ rawText: "1 Aarav Sharma" }));
      statuses.push(res.status);
    }

    // Every call hit the upstream-error branch; none was rate-limited.
    expect(statuses.every((s) => s === 502)).toBe(true);
  });
});
