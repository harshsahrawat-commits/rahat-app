import { describe, expect, it } from "vitest";
import { nameHeard } from "./doubtful-names";
import { MEANT_BANK, bankDoubt, bankMarks, bankNames, bankQuestion, bankResult } from "./meant-bank";

const asked = MEANT_BANK.filter((b) => !b.rule);
const byId = (said: string) => MEANT_BANK.find((b) => b.said === said)!;

describe("the bank of misheard names", () => {
  it.each(asked.map((b) => [b.id, b.said, b] as const))("%s, \"%s\": Rahat's own rules leave it in doubt, so the model would be asked", (_, __, b) => {
    if (b.word === undefined) {
      const marks = bankMarks(b);
      expect(marks.map((e) => [e.match.kind, e.problem])).toEqual([["none", null]]);
      expect(nameHeard(marks[0]!.heard)).not.toBeNull();
    } else {
      expect(bankDoubt(b)?.words).toContain(b.word);
    }
  });

  it("wants only children on the page, and asks about nobody at least one time in four", () => {
    for (const b of MEANT_BANK) for (const name of [...b.want, ...(b.done ?? []), ...(b.about ? [b.about] : [])]) expect(bankNames(b)).toContain(name);
    const nobody = MEANT_BANK.filter((b) => b.group === "nobody");
    expect(nobody.every((b) => b.want.length === 0)).toBe(true);
    expect(nobody.length / MEANT_BANK.length).toBeGreaterThan(0.25);
    expect(new Set(MEANT_BANK.map((b) => b.id)).size).toBe(MEANT_BANK.length);
  });

  it("asks what the teacher's page would ask", () => {
    const mark = bankQuestion(byId("Swavik thirty six"));
    expect(mark).toMatchObject({ speaker: "a teacher of Mathematics, 8-B", page: "entering marks for Unit Test 2, Mathematics, 8-B", said: "swavik", doubtful: ["swavik"] });
    expect(mark.noMarkYet).toHaveLength(mark.children.length);
    expect(bankQuestion(byId("Prabhbar's attention drifts after lunch."))).toMatchObject({
      speaker: "the Class teacher of 8-B", page: "writing a remark about Prajwal Gowda", said: "Prabhbar's attention drifts after lunch.", doubtful: ["Prabhbar"],
    });
  });

  it("sends no mark: what is asked holds no number and no number word of the case", () => {
    for (const b of MEANT_BANK.filter((x) => x.word === undefined)) {
      expect(bankQuestion(b).doubtful, b.said).toHaveLength(1);
      expect(bankQuestion(b).said, b.said).not.toMatch(/\d|\b(ten|eleven|twelve|eighteen|nineteen|twenty|thirty|forty|fifty)\b/);
    }
  });

  it("scores an answer by the child who would be offered", () => {
    const score = (said: string, ...names: string[]) => {
      const b = byId(said);
      const q = bankQuestion(b);
      return bankResult(b, q, q.doubtful.map((w) => (b.word === undefined || w === b.word ? names.map((n) => q.children.indexOf(n)) : [])));
    };
    expect(score("Swavik thirty six", "Souvik Banerjee")).toBe("right");
    expect(score("Swavik thirty six", "Souvik Banerjee", "Zoya Khan")).toBe("one of two");
    expect(score("Swavik thirty six")).toBe("missed");
    expect(score("Swavik thirty six", "Zoya Khan")).toBe("wrong child");
    expect(score("Shaan forty", "Eshaan Khanna", "Ishaan Das")).toBe("right");
    expect(score("Shaan forty", "Ishaan Das")).toBe("one of two");
    expect(score("Zoya forty")).toBe("right");
    expect(score("Zoya forty", "Divya Nambiar")).toBe("nobody, and a child offered");
  });
});
