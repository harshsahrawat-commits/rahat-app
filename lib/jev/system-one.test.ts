import { describe, expect, it, vi } from "vitest";
import { JEV_MODEL } from "@/lib/ai-models";
import { jevAsker, jevJudge, jevKey, JevError, type Asked, type ChoiceQuestion } from "./system-one";

const KEY = { TYPESAFE_API_KEY: "ts-test-key" };
const QUESTION: ChoiceQuestion<"yes" | "no"> = { instructions: "Is `notice` about a closure?", criteria: { yes: "A closure", no: "Anything else" } };
const noWait = async () => {};

function typesafe(...replies: { status?: number; body?: unknown; requestId?: string }[]) {
  let i = 0;
  return vi.fn(async () => {
    const r = replies[Math.min(i++, replies.length - 1)]!;
    return new Response(r.body === undefined ? "" : JSON.stringify(r.body), {
      status: r.status ?? 200,
      headers: r.requestId ? { "x-typesafe-request-id": r.requestId } : {},
    });
  }) as unknown as typeof fetch & ReturnType<typeof vi.fn>;
}

const ANSWER = {
  model: "jev-1.14.0",
  answers: { answer: { type: "choice", choice: "yes", probabilities: { yes: 0.9, no: 0.1 }, confidence: 0.8 } },
  usage: { input_tokens: 40, output_tokens: 3 },
};

describe("jevKey", () => {
  it("is TYPESAFE_API_KEY, trimmed, or none", () => {
    expect(jevKey({ TYPESAFE_API_KEY: " ts-abc " })).toBe("ts-abc");
    expect(jevKey({ TYPESAFE_API_KEY: "  " })).toBeNull();
    expect(jevKey({})).toBeNull();
  });
});

describe("jevJudge", () => {
  it("is null without a key, so the caller uses its own rule and nothing is sent", () => {
    expect(jevJudge({}, typesafe({ body: ANSWER }))).toBeNull();
  });

  it("asks one Choice question with the key, the pinned model and the state", async () => {
    const ask = typesafe({ body: ANSWER });
    const answer = await jevJudge(KEY, ask, noWait)!.choose({ notice: "School closed tomorrow" }, QUESTION);
    expect(answer).toEqual({ choice: "yes", probabilities: { yes: 0.9, no: 0.1 }, confidence: 0.8, model: "jev-1.14.0" });

    const [url, init] = ask.mock.calls[0] as unknown as [string, RequestInit];
    expect(url).toBe("https://api.typesafe.ai/v1/systemone");
    expect(init.method).toBe("POST");
    expect(new Headers(init.headers).get("authorization")).toBe("Bearer ts-test-key");
    expect(JSON.parse(init.body as string)).toEqual({
      state: { notice: "School closed tomorrow" },
      model: JEV_MODEL,
      questions: { answer: { type: "choice", instructions: QUESTION.instructions, criteria: QUESTION.criteria } },
    });
  });

  it("gives every offered option a probability, 0 when JEV left one out", async () => {
    const ask = typesafe({ body: { ...ANSWER, answers: { answer: { ...ANSWER.answers.answer, probabilities: { yes: 1 } } } } });
    const answer = await jevJudge(KEY, ask, noWait)!.choose("text", QUESTION);
    expect(answer.probabilities).toEqual({ yes: 1, no: 0 });
  });

  it("tries once more when JEV is busy or rate-limited, then answers", async () => {
    for (const status of [429, 529, 503]) {
      const ask = typesafe({ status }, { body: ANSWER });
      const answer = await jevJudge(KEY, ask, noWait)!.choose("text", QUESTION);
      expect(answer.choice).toBe("yes");
      expect(ask).toHaveBeenCalledTimes(2);
    }
  });

  it("does not try again after a refusal that another try cannot fix", async () => {
    const ask = typesafe({ status: 401, requestId: "req-1" });
    const err = await jevJudge(KEY, ask, noWait)!.choose("text", QUESTION).catch((e: unknown) => e);
    expect(err).toBeInstanceOf(JevError);
    expect(err).toMatchObject({ status: 401, requestId: "req-1" });
    expect(ask).toHaveBeenCalledTimes(1);
  });

  it("fails, rather than guessing, when the second try is refused too", async () => {
    const ask = typesafe({ status: 529 }, { status: 529 });
    await expect(jevJudge(KEY, ask, noWait)!.choose("text", QUESTION)).rejects.toMatchObject({ status: 529 });
  });

  it("fails when there is no answer at all", async () => {
    const ask = vi.fn(async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    await expect(jevJudge(KEY, ask, noWait)!.choose("text", QUESTION)).rejects.toMatchObject({ name: "JevError", status: null });
  });

  it("fails on an answer it cannot read, or one that picks an option it was not offered", async () => {
    await expect(jevJudge(KEY, typesafe({ body: { model: "jev-1.14.0" } }), noWait)!.choose("text", QUESTION)).rejects.toBeInstanceOf(JevError);
    const stray = { ...ANSWER, answers: { answer: { ...ANSWER.answers.answer, choice: "maybe" } } };
    await expect(jevJudge(KEY, typesafe({ body: stray }), noWait)!.choose("text", QUESTION)).rejects.toThrow("not offered");
  });
});

describe("jevAsker", () => {
  const QUESTIONS: Record<string, Asked> = {
    promise: { type: "noul", instructions: "Does the writer of `note` say they will do something?" },
    weekday: { type: "choice", instructions: "Which day of the week?", criteria: { monday: null, friday: null, none: "No day is named." } },
  };
  const REPLIES = {
    model: "jev-1.14.0",
    answers: {
      promise: { type: "noul", noul: 0.93 },
      weekday: { type: "choice", choice: "friday", probabilities: { friday: 0.9, none: 0.1 }, confidence: 0.7 },
    },
  };

  it("is null without a key, so nothing is sent", () => {
    expect(jevAsker({}, typesafe({ body: REPLIES }))).toBeNull();
  });

  it("asks every question about one state in one request, and reads each answer under its id", async () => {
    const ask = typesafe({ body: { ...REPLIES, usage: { input_tokens: 420, output_tokens: 9 } }, requestId: "req-9" });
    const result = await jevAsker(KEY, ask, noWait)!.ask({ note: "I will call on Friday." }, QUESTIONS);
    expect(result).toEqual({
      model: "jev-1.14.0",
      requestId: "req-9",
      usage: { inputTokens: 420, outputTokens: 9 },
      answers: {
        promise: { type: "noul", noul: 0.93 },
        weekday: { type: "choice", choice: "friday", probabilities: { monday: 0, friday: 0.9, none: 0.1 }, confidence: 0.7 },
      },
    });
    expect(ask).toHaveBeenCalledTimes(1);
    const [, init] = ask.mock.calls[0] as unknown as [string, RequestInit];
    expect(JSON.parse(init.body as string)).toEqual({ state: { note: "I will call on Friday." }, model: JEV_MODEL, questions: QUESTIONS });
  });

  it("fails, rather than reading a gap as no, when a question comes back unanswered or of another type", async () => {
    const missing = { ...REPLIES, answers: { weekday: REPLIES.answers.weekday } };
    await expect(jevAsker(KEY, typesafe({ body: missing }), noWait)!.ask("text", QUESTIONS)).rejects.toThrow("did not answer question promise");
    const wrongType = { ...REPLIES, answers: { ...REPLIES.answers, promise: REPLIES.answers.weekday } };
    await expect(jevAsker(KEY, typesafe({ body: wrongType }), noWait)!.ask("text", QUESTIONS)).rejects.toBeInstanceOf(JevError);
  });

  it("fails on a Choice it was not offered, a probability out of range, or a refusal", async () => {
    const stray = { ...REPLIES, answers: { ...REPLIES.answers, weekday: { ...REPLIES.answers.weekday, choice: "sunday" } } };
    await expect(jevAsker(KEY, typesafe({ body: stray }), noWait)!.ask("text", QUESTIONS)).rejects.toThrow("not offered");
    const odd = { ...REPLIES, answers: { ...REPLIES.answers, promise: { type: "noul", noul: 1.5 } } };
    await expect(jevAsker(KEY, typesafe({ body: odd }), noWait)!.ask("text", QUESTIONS)).rejects.toThrow("could not be read");
    await expect(jevAsker(KEY, typesafe({ status: 401 }), noWait)!.ask("text", QUESTIONS)).rejects.toMatchObject({ status: 401 });
  });

  it("tries once more when JEV is busy", async () => {
    const ask = typesafe({ status: 529 }, { body: REPLIES });
    const result = await jevAsker(KEY, ask, noWait)!.ask("text", QUESTIONS);
    expect(result.answers.promise).toEqual({ type: "noul", noul: 0.93 });
    expect(ask).toHaveBeenCalledTimes(2);
  });
});
