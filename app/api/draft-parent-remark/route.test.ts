import { describe, it, expect, vi, beforeEach } from "vitest";
import type { NextRequest } from "next/server";

// The Anthropic SDK is mocked so `new Anthropic()` returns a stub whose
// `messages.parse()` we control per test. Error classes are kept from the
// real module so `instanceof Anthropic.RateLimitError` still works in route
// code. vi.hoisted is needed because vi.mock factories run before the file
// top-level — without hoisting, mockParse wouldn't exist when the factory
// initializes.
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
  // AnthropicError is a named export — the route imports it directly to
  // detect structured-output parse failures, so the mock must re-expose it.
  return { default: MockedAnthropic, AnthropicError: actual.AnthropicError };
});

vi.mock("@/lib/supabase/server", () => ({ createClient: vi.fn() }));

import Anthropic, { AnthropicError } from "@anthropic-ai/sdk";
import { POST } from "./route";
import { createClient } from "@/lib/supabase/server";
import {
  createMockSupabase,
  type MockSupabase,
  type MockResponses,
} from "@/lib/test-utils/supabase-mock";

const mockedCreateClient = vi.mocked(createClient);

function setupClient(supabase: MockSupabase) {
  mockedCreateClient.mockResolvedValue(supabase as never);
}

function makeReq(body: unknown): NextRequest {
  return new Request("http://localhost/api/draft-parent-remark", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: typeof body === "string" ? body : JSON.stringify(body),
  }) as NextRequest;
}

// Realistic per-table responses for the 5 parallel queries the route runs.
// Use a fresh user id per test so the module-level rate-limiter never
// cross-contaminates between cases.
function defaultResponses(opts?: { archived?: boolean }): MockResponses {
  return {
    // currentSchoolId() resolves the signed-in user's active school via a
    // staff lookup before any data fetch — every test that runs past auth
    // needs this so school resolution succeeds.
    "staff.select": {
      data: [{ id: "st1", school_id: "school-1", role: "principal" }],
      error: null,
    },
    "class_roster.select": {
      data: {
        id: "s1",
        full_name: "Rohan Verma",
        archived_at: opts?.archived ? "2026-05-01T00:00:00Z" : null,
      },
      error: null,
    },
    "classes.select": {
      data: { id: "c1", name: "Class 8 — A", subject: "Hindi" },
      error: null,
    },
    "attendance.select": {
      data: [
        { day: "2026-05-01", status: "present", student_id: "s1" },
        { day: "2026-05-02", status: "present", student_id: "s1" },
      ],
      error: null,
    },
    "assessments.select": {
      data: [
        {
          id: "a1",
          name: "PT1",
          conducted_on: "2026-04-01",
          created_at: "2026-04-01T00:00:00Z",
          max_marks: 50,
          archived_at: null,
        },
      ],
      error: null,
    },
    "marks.select": {
      data: [
        {
          assessment_id: "a1",
          student_id: "s1",
          obtained_marks: 30,
          status: "submitted",
        },
      ],
      error: null,
    },
  };
}

beforeEach(() => {
  mockedCreateClient.mockReset();
  mockParse.mockReset();
  vi.stubEnv("ANTHROPIC_API_KEY", "sk-test-fake");
  vi.spyOn(console, "error").mockImplementation(() => {});
  vi.spyOn(console, "warn").mockImplementation(() => {});
});

// ---- Auth + body validation -----------------------------------------------

describe("POST /api/draft-parent-remark — auth & input", () => {
  it("returns 401 when no user is signed in", async () => {
    setupClient(createMockSupabase({ user: null }));
    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(401);
    const json = await res.json();
    expect(json).toEqual({ ok: false, error: "Sign in again." });
    expect(mockParse).not.toHaveBeenCalled();
  });

  // Issue #33: a failed read of who is asking is Rahat's hiccup, not the
  // teacher's. 503 and "try again", never 401 "sign in again", and no draft.
  it("returns 503 'try again' when the membership read fails", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-read-down" },
        responses: {
          ...defaultResponses(),
          "staff.select": { data: null, error: { message: "connection refused", code: "08006" } },
        },
      }),
    );
    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ ok: false, error: "Couldn't reach Rahat just now. Try again." });
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("returns 401 'sign in again' for a signed-in person with no school", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-no-school" },
        responses: { ...defaultResponses(), "staff.select": { data: [], error: null } },
      }),
    );
    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ ok: false, error: "Sign in again." });
  });

  it("returns 400 on malformed JSON body", async () => {
    setupClient(createMockSupabase({ user: { id: "t-bad-json" } }));
    const res = await POST(makeReq("{not json"));
    expect(res.status).toBe(400);
  });

  it("returns 400 when classId or studentId is missing", async () => {
    setupClient(createMockSupabase({ user: { id: "t-missing" } }));
    const res = await POST(makeReq({ classId: "c1" }));
    expect(res.status).toBe(400);
  });

  it("returns 400 when classId is suspiciously long (>100 chars)", async () => {
    setupClient(createMockSupabase({ user: { id: "t-long" } }));
    const res = await POST(
      makeReq({ classId: "x".repeat(200), studentId: "s1" }),
    );
    expect(res.status).toBe(400);
  });
});

// ---- API key / config -----------------------------------------------------

describe("POST /api/draft-parent-remark — config gates", () => {
  it("returns 503 when ANTHROPIC_API_KEY is not set", async () => {
    vi.stubEnv("ANTHROPIC_API_KEY", "");
    setupClient(createMockSupabase({ user: { id: "t-no-key" } }));
    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(503);
    const json = await res.json();
    expect(json.error).toContain("isn't wired up");
    expect(mockParse).not.toHaveBeenCalled();
  });
});

// ---- Re-fetch + archived-student guard -----------------------------------

describe("POST /api/draft-parent-remark — data fetch", () => {
  it("returns 404 when the student is not in this teacher's class", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-404" },
        responses: {
          "staff.select": {
            data: [{ id: "st1", school_id: "school-1", role: "principal" }],
            error: null,
          },
          "class_roster.select": { data: null, error: null },
          "classes.select": { data: null, error: null },
        },
      }),
    );
    const res = await POST(makeReq({ classId: "c1", studentId: "s-missing" }));
    expect(res.status).toBe(404);
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("returns 422 when the student is archived (button is supposed to be hidden, but defense in depth)", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-archived" },
        responses: defaultResponses({ archived: true }),
      }),
    );
    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(422);
    const json = await res.json();
    expect(json.error).toContain("archived");
    expect(mockParse).not.toHaveBeenCalled();
  });

  it("scopes student / class queries by school_id (defense in depth on RLS)", async () => {
    const supabase = createMockSupabase({
      user: { id: "teacher-9" },
      responses: defaultResponses(),
    });
    setupClient(supabase);
    mockParse.mockResolvedValue({
      parsed_output: {
        remark:
          "Rohan's first assessment scored 30 out of 50, which is 60 percent.",
        facts_cited: [],
      },
      stop_reason: "end_turn",
    });

    await POST(makeReq({ classId: "c1", studentId: "s1" }));

    const studentEqs = supabase
      .callsFor("class_roster")
      .filter((c) => c.method === "eq");
    expect(studentEqs.map((c) => c.args)).toContainEqual([
      "school_id",
      "school-1",
    ]);
  });
});

// ---- Happy path -----------------------------------------------------------

describe("POST /api/draft-parent-remark — happy path", () => {
  it("returns the remark when the model output passes fact validation", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-happy" },
        responses: defaultResponses(),
      }),
    );
    // 30 (score) and 50 (max_marks) and 60 (percent) all derive from the
    // single assessment in defaultResponses().
    mockParse.mockResolvedValue({
      parsed_output: {
        remark:
          "Rohan scored 30 in his first assessment, which is 60 percent.",
        facts_cited: [
          { fact: "30", source: "trajectory[0].score" },
          { fact: "60 percent", source: "trajectory[0].percent" },
        ],
      },
      stop_reason: "end_turn",
    });

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.ok).toBe(true);
    expect(json.remark).toContain("Rohan");
    expect(mockParse).toHaveBeenCalledTimes(1);
  });
});

// ---- Validation retry -----------------------------------------------------

describe("POST /api/draft-parent-remark — fact-check retry", () => {
  it("retries once with a stricter user message when the first remark invents a number", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-retry-ok" },
        responses: defaultResponses(),
      }),
    );
    mockParse
      .mockResolvedValueOnce({
        // 99 is nowhere in the input — should fail validation.
        parsed_output: {
          remark: "Rohan scored 99 percent on PT1.",
          facts_cited: [],
        },
        stop_reason: "end_turn",
      })
      .mockResolvedValueOnce({
        // Retry returns a remark with only allowed numbers (30, 60, 50).
        parsed_output: {
          remark: "Rohan scored 30 in PT1, which is 60 percent.",
          facts_cited: [{ fact: "30", source: "trajectory[0].score" }],
        },
        stop_reason: "end_turn",
      });

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(200);
    expect(mockParse).toHaveBeenCalledTimes(2);
    // The second call must include the explicit correction feedback.
    const secondCallArgs = mockParse.mock.calls[1]![0] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userContent = secondCallArgs.messages[0]!.content;
    expect(userContent).toContain("rejected by an automated check");
    // The specific invented number is fed back so the retry can fix it.
    expect(userContent).toContain("99");
  });

  it("returns 502 when both attempts fail fact validation", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-retry-bad" },
        responses: defaultResponses(),
      }),
    );
    mockParse.mockResolvedValue({
      parsed_output: {
        remark: "Rohan scored 99 percent on PT1.",
        facts_cited: [],
      },
      stop_reason: "end_turn",
    });

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(502);
    expect(mockParse).toHaveBeenCalledTimes(2);
    const json = await res.json();
    expect(json.error).toContain("Couldn't draft");
  });
});

// ---- Voice-rule enforcement (checkVoice wired into the live path) ---------

describe("POST /api/draft-parent-remark — voice-rule enforcement", () => {
  it("retries when the first remark uses a forbidden phrase, then succeeds", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-voice-retry" },
        responses: defaultResponses(),
      }),
    );
    mockParse
      .mockResolvedValueOnce({
        // Facts are clean (no numbers) but "shows great potential" is on the
        // FORBIDDEN PHRASES list — only checkVoice catches this.
        parsed_output: {
          remark: "Rohan shows great potential in his first assessment.",
          facts_cited: [],
        },
        stop_reason: "end_turn",
      })
      .mockResolvedValueOnce({
        parsed_output: {
          remark: "Rohan scored 30 in his first assessment, which is 60 percent.",
          facts_cited: [],
        },
        stop_reason: "end_turn",
      });

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(200);
    expect(mockParse).toHaveBeenCalledTimes(2);
    const secondCallArgs = mockParse.mock.calls[1]![0] as {
      messages: Array<{ role: string; content: string }>;
    };
    const userContent = secondCallArgs.messages[0]!.content;
    expect(userContent).toContain("rejected by an automated check");
    expect(userContent).toContain("banned-phrase");
  });

  it("returns 502 when the remark keeps breaking a voice rule (exclamation mark)", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-voice-bad" },
        responses: defaultResponses(),
      }),
    );
    // Facts clean, but the exclamation mark is a hard voice violation on both
    // attempts → no reliable remark → 502.
    mockParse.mockResolvedValue({
      parsed_output: {
        remark: "Rohan did really well this term!",
        facts_cited: [],
      },
      stop_reason: "end_turn",
    });

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(502);
    expect(mockParse).toHaveBeenCalledTimes(2);
  });
});

// ---- Typed Anthropic errors -----------------------------------------------

describe("POST /api/draft-parent-remark — Anthropic error ladder", () => {
  it("returns 429 with Retry-After when Anthropic throws RateLimitError", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-anthropic-429" },
        responses: defaultResponses(),
      }),
    );
    // Build a real RateLimitError instance via Object.create so
    // `instanceof Anthropic.RateLimitError` succeeds in the route.
    const rateLimit = Object.create(Anthropic.RateLimitError.prototype);
    rateLimit.status = 429;
    rateLimit.message = "rate limit exceeded";
    mockParse.mockRejectedValue(rateLimit);

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(429);
  });

  it("returns 502 when Anthropic throws a generic APIError", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-anthropic-502" },
        responses: defaultResponses(),
      }),
    );
    const apiErr = Object.create(Anthropic.APIError.prototype);
    apiErr.status = 500;
    apiErr.message = "internal server error";
    mockParse.mockRejectedValue(apiErr);

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(502);
  });

  it("returns 502 when structured output fails schema validation (AnthropicError)", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-parse-fail" },
        responses: defaultResponses(),
      }),
    );
    // The SDK's zodOutputFormat helper throws a base AnthropicError when the
    // model's structured output fails Zod validation or isn't valid JSON.
    mockParse.mockRejectedValue(
      new AnthropicError(
        "Failed to parse structured output: invalid_type\nValidation issues:\n  - remark: expected string",
      ),
    );

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain("unexpected response");
  });

  it("returns 502 when the model returns no parsed output", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-no-output" },
        responses: defaultResponses(),
      }),
    );
    // parsed_output absent (e.g. the model hit max_tokens) — callModel throws
    // an AnthropicError, which lands in the same 502 branch.
    mockParse.mockResolvedValue({
      parsed_output: undefined,
      stop_reason: "max_tokens",
    });

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(502);
    const json = await res.json();
    expect(json.error).toContain("unexpected response");
  });

  it("returns 500 on a truly unexpected error", async () => {
    setupClient(
      createMockSupabase({
        user: { id: "t-unexpected" },
        responses: defaultResponses(),
      }),
    );
    mockParse.mockRejectedValue(new Error("totally unrelated"));

    const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
    expect(res.status).toBe(500);
  });
});

// ---- Rate limit -----------------------------------------------------------

describe("POST /api/draft-parent-remark — per-user rate limit", () => {
  it("returns 429 on the 6th request within 5 minutes for the same user", async () => {
    // Same user across all 6 calls so the limiter's per-key counter triggers.
    const sharedUserId = "t-ratelimited-user";
    const responses = defaultResponses();

    mockParse.mockResolvedValue({
      parsed_output: {
        remark:
          "Rohan scored 30 in his first assessment, which is 60 percent.",
        facts_cited: [],
      },
      stop_reason: "end_turn",
    });

    let lastStatus = 0;
    for (let i = 0; i < 6; i++) {
      // Re-stub the client each iteration. Each POST calls createClient twice
      // (route handler + currentSchoolId's staff lookup), so set the default
      // resolution — both calls in this iteration share the same mock instance.
      mockedCreateClient.mockResolvedValue(
        createMockSupabase({
          user: { id: sharedUserId },
          responses,
        }) as never,
      );
      const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
      lastStatus = res.status;
    }

    expect(lastStatus).toBe(429);
  });

  it("frees the slot on an upstream failure, so a genuine retry isn't locked out", async () => {
    // Fairness fix: when the request was admitted but the model fails for a
    // reason that isn't the teacher's fault (here, an Anthropic APIError),
    // limiter.forget() gives the slot back. Six straight upstream failures for
    // one teacher must therefore all reach the model (502), never trip the 429
    // rate limit — without the fix the 6th check() would return 429.
    const sharedUserId = "t-upstream-fail-frees-slot";
    const responses = defaultResponses();

    const apiErr = Object.create(Anthropic.APIError.prototype);
    apiErr.status = 503;
    apiErr.message = "service unavailable";
    mockParse.mockRejectedValue(apiErr);

    const statuses: number[] = [];
    for (let i = 0; i < 6; i++) {
      // createClient is called twice per POST (route + currentSchoolId), so set
      // the default resolution rather than a single once-value.
      mockedCreateClient.mockResolvedValue(
        createMockSupabase({ user: { id: sharedUserId }, responses }) as never,
      );
      const res = await POST(makeReq({ classId: "c1", studentId: "s1" }));
      statuses.push(res.status);
    }

    // Every call hit the upstream-error branch; none was rate-limited.
    expect(statuses).toEqual([502, 502, 502, 502, 502, 502]);
  });
});
