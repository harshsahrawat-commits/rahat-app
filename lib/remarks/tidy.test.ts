import { describe, expect, it } from "vitest";
import { REMARK_TIDY_EFFORT, REMARK_TIDY_MODEL } from "@/lib/ai-models";
import { maskName, tidyRemarkWith, type TidyClaude } from "./tidy";

function claude(answer: (sent: string) => string) {
  const sent: string[] = [];
  const client: TidyClaude = {
    messages: {
      parse: async (body) => {
        const content = (body.messages as { content: string }[])[0]!.content;
        sent.push(content);
        return { parsed_output: { tidied: answer(content.replace(/^<remark>\n|\n<\/remark>$/g, "")) } };
      },
    },
  };
  return { sent, client };
}

describe("the model Tidy runs on", () => {
  it("is Opus 5.5 at low effort, as the owner picked from the test on 22 December 2026", () => {
    expect([REMARK_TIDY_MODEL, REMARK_TIDY_EFFORT]).toEqual(["claude-opus-5-5", "low"]);
  });
});

describe("tidying a remark about Aarav Mehta", () => {
  it("does not send the child's name to the model, and puts it back as the teacher wrote it", async () => {
    const { sent, client } = claude((remark) => remark.replace("do", "does") + ".");
    const result = await tidyRemarkWith("aarav do his homework late, Mehta family knows", ["Aarav Mehta"], { client });
    expect(sent[0]).not.toMatch(/aarav|mehta/i);
    expect(result).toMatchObject({ kind: "tidied", text: "Aarav does his homework late, Mehta family knows." });
  });

  it("offers nothing when the answer says something the teacher did not", async () => {
    const { client } = claude((remark) => `${remark} He is careless.`);
    expect(await tidyRemarkWith("Homework is late.", ["Aarav Mehta"], { client })).toMatchObject({ kind: "refused" });
  });

  it("offers nothing when the model drops the name", async () => {
    const { client } = claude(() => "He reads well.");
    expect(await tidyRemarkWith("Aarav reads well.", ["Aarav Mehta"], { client })).toMatchObject({ kind: "refused" });
  });

  it("says there is nothing to tidy when the words come back unchanged", async () => {
    const { client } = claude((remark) => remark);
    expect(await tidyRemarkWith("Reads well.", ["Aarav"], { client })).toMatchObject({ kind: "unchanged" });
  });

  it("fails when the model gives no answer", async () => {
    const client: TidyClaude = { messages: { parse: async () => ({ parsed_output: null }) } };
    await expect(tidyRemarkWith("Reads well.", ["Aarav"], { client })).rejects.toThrow();
  });

  it("masks only whole words of the name", () => {
    expect(maskName("Ann annotates well. ANN.", ["Ann"]).masked).toBe("[[1]] annotates well. [[2]].");
  });
});
