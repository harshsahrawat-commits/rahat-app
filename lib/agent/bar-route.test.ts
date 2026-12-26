// Reading a question from the Rahat bar's request: here, whether a child's name in it counts as typed (#1550).
import { describe, expect, it } from "vitest";
import { questionFrom } from "./bar-route";

const KEY = "0b7d2c1e-4f5a-4b6c-8d7e-9f0a1b2c3d4e";
const asked = async (body: Record<string, unknown>) => {
  const read = await questionFrom(new Request("http://localhost/api/rahat", { method: "POST", body: JSON.stringify({ words: "Mark Mohammad absent", requestKey: KEY, ...body }) }));
  if (!read.ok) throw new Error("not a question");
  return read.question;
};

describe("a question from the Rahat bar, spoken or typed", () => {
  it("counts the question as typed only when the bar says no word of it was spoken, and as spoken otherwise", async () => {
    expect((await asked({ spoken: "no" })).typed).toBe(true);
    expect((await asked({ spoken: "yes" })).typed).toBe(false);
    expect((await asked({})).typed).toBe(false);
    expect((await asked({ spoken: false })).typed).toBe(false);
  });

  it("carries the request Rahat last asked \"Which Section?\" about, and nothing longer than such a request can be (#1583)", async () => {
    expect((await asked({ after: "Rahat, open the register." })).after).toBe("Rahat, open the register.");
    expect((await asked({})).after).toBeNull();
    expect((await asked({ after: "   " })).after).toBeNull();
    expect((await asked({ after: 4 })).after).toBeNull();
    expect((await asked({ after: "open ".repeat(100) })).after).toBeNull();
  });
});
