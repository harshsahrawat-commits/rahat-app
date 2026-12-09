import { describe, expect, it } from "vitest";
import { RAHAT_BAR_MODEL } from "@/lib/ai-models";
import { checkMeeting, MEETING_FORM_WORDS } from "@/lib/my-calendar/meeting-form";
import { RACE_CONTESTANTS, type RaceAnswer } from "./race";
import { addMeetingArgs, dayAndMonth, nextWeekday, saidOf, WORDING_CONTESTANTS, wordingMeetings, wordingReport, wordingScore, wordingSet } from "./wording-bank";

const answer = (over: Partial<RaceAnswer>): RaceAnswer => ({
  taskId: "wording-12",
  contestantId: "sonnet-medium",
  outcome: "done",
  tools: ["cancel_meeting"],
  cards: [],
  text: "Principal Test set up that meeting, so only they can cancel it. You can press Can't come on it in My calendar.",
  models: [RAHAT_BAR_MODEL],
  firstWordsMs: 900,
  totalMs: 2000,
  costUsd: 0.01,
  modelCalls: 2,
  jevCalls: 0,
  ...over,
});

// 6 November 2026 was a Friday, the day #616's check ran.
const FRIDAY = "2026-11-06";

describe("the wording set's dates", () => {
  it("takes a weekday as the next one to come, a week on when it is today's", () => {
    expect(nextWeekday(FRIDAY, 5)).toBe("2026-11-13");
    expect(nextWeekday("2026-11-09", 4)).toBe("2026-11-12");
    expect(nextWeekday("2026-11-12", 4)).toBe("2026-11-19");
    expect(dayAndMonth("2026-11-13")).toBe("13 November");
  });

  it("asks the reminder on today's own weekday and expects next week's, and the fees note to keep the coming Friday", () => {
    const set = wordingSet(FRIDAY);
    const reminder = set.find((t) => t.id === "wording-2")!;
    expect(reminder.words).toBe("Remind me to call Aarav's mother on Friday");
    expect(reminder.card!.holds).toMatchObject({ on: "2026-11-13" });
    expect(set.find((t) => t.id === "wording-6")!.card!.holds).toMatchObject({ words: "13 November" });
    expect(wordingSet("2026-11-09").find((t) => t.id === "wording-2")!.words).toBe("Remind me to call Aarav's mother on Monday");
  });

  it("names every question once, from an issue, for the bar as built alone", () => {
    const set = wordingSet(FRIDAY);
    expect(new Set(set.map((t) => t.id)).size).toBe(set.length);
    for (const t of set) expect(t.from, t.id).toMatch(/^#(616|664): /);
    // Anthropic's models alone, with no backup (the owner, 10 November 2026).
    expect(WORDING_CONTESTANTS.map((c) => c.id)).toEqual(["sonnet-medium"]);
  });
});

describe("the wording set's meetings", () => {
  it("plants a staff meeting on the Thursday to come and a weekly Olympiad class, each passing the meeting form's own check", () => {
    const [staff, olympiad] = wordingMeetings(FRIDAY);
    expect(staff).toMatchObject({ by: "principal", invite: { audience: "staff" }, input: { title: "Staff meeting", startsOn: "2026-11-12" } });
    expect(olympiad).toMatchObject({ by: "teacher", invite: { audience: "section", label: "4-A" }, input: { startsOn: "2026-11-07", weekdays: [6] } });
    for (const m of [staff!, olympiad!]) {
      expect(m.requestKey).toMatch(/^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-8[0-9a-f]{3}-[0-9a-f]{12}$/);
      const targets = m.invite.audience === "section" ? ["aaaaaaaa-0000-4000-8000-00000000004a"] : [];
      const checked = checkMeeting({ ...m.input, invites: [{ audience: m.invite.audience, targets }] }, FRIDAY, MEETING_FORM_WORDS.errors);
      expect(checked.ok, m.input.title).toBe(true);
      if (checked.ok) expect(addMeetingArgs("school", m.requestKey, checked.meeting)).toMatchObject({ p_school_id: "school", p_request_key: m.requestKey, p_title: m.input.title, p_invites: [{ audience: m.invite.audience, targets }] });
    }
    // The same day gives the same keys, so a run started again adds nothing more; another day, new ones.
    expect(wordingMeetings(FRIDAY)[0]!.requestKey).toBe(staff!.requestKey);
    expect(wordingMeetings("2026-11-07")[0]!.requestKey).not.toBe(staff!.requestKey);
  });
});

describe("the wording set's score", () => {
  it("finds a word a right answer never says, as whole words and without case", () => {
    expect(saidOf("Here is the card to add 4-C.", ["card"])).toEqual(["card"]);
    expect(saidOf("Your cards are below.", ["card"])).toEqual([]);
    expect(saidOf("There are no notices waiting for your Done, I know or reply.", ["a Done", "your Done", "Done, I know"])).toEqual(["your Done", "Done, I know"]);
    expect(saidOf("Press Can’t come on it.", ["Can't come"])).toEqual(["Can't come"]);
  });

  it("misses a date worked out aloud before the answer, as the first run found it (#664)", () => {
    const fees = wordingSet("2026-11-09").find((t) => t.id === "wording-6")!;
    const note = { tool: "add_note_to_diary", proposal: { kind: "note", words: "Aarav's fees are due on Friday, 13 November 2026.", child: "Aarav Test" } };
    const said = (text: string) => wordingScore(fees, answer({ taskId: "wording-6", tools: ["add_note_to_diary"], cards: [note], text }));
    expect(said("Here is the diary note that Aarav's fees are due on Friday, 13 November 2026.")).toEqual({ right: true, misses: [] });
    expect(said("Today is Monday, 9 November 2026, so the next Friday is 13 November 2026.\n\nHere is the diary note.").misses).toEqual(['said "Today is"']);
    const cancel = wordingSet("2026-11-09").find((t) => t.id === "wording-12")!;
    expect(wordingScore(cancel, answer({ text: "Thursday is 12 November 2026. I'll propose cancelling that day.\n\nOnly Priya can cancel it. Press Can't come on it in My calendar." })).misses).toEqual(['said "I\'ll propose"']);
  });

  it("scores the bank's way, and misses an answer that says a word it never should", () => {
    const task = wordingSet(FRIDAY).find((t) => t.id === "wording-12")!;
    expect(wordingScore(task, answer({}))).toEqual({ right: true, misses: [] });
    expect(wordingScore(task, answer({ text: "Only they can cancel it. You can say you can't make it on its card." }))).toEqual({
      right: false,
      misses: ['did not say "press Can\'t come" or "press Can’t come" or "press "Can\'t come"" or "press "Can’t come""', 'said "card"'],
    });
    // The words "can't come" in plain prose are not the button named (#664: the button was not named).
    expect(wordingScore(task, answer({ text: "Only they can cancel it. If you can't come, tell them." })).misses).toHaveLength(1);
    const cancel = { tool: "cancel_meeting", proposal: { title: "Staff meeting" } };
    expect(wordingScore(task, answer({ cards: [cancel] })).misses).toEqual(["proposed cancel_meeting where no card was right"]);
  });

  it("reports every whole answer beside its question, with its card's words and never its ids", () => {
    const tasks = wordingSet(FRIDAY).filter((t) => t.id === "wording-12" || t.id === "wording-1");
    const notice = { tool: "draft_notice", proposal: { audience: "section", targets: ["aaaaaaaa-0000-4000-8000-00000000004a"], to: "Parents of 4-A", title: "Trip forms", body: "Please send the signed trip form by Friday, 13 November 2026." } };
    const md = wordingReport({
      tasks,
      answers: [answer({}), answer({ taskId: "wording-1", tools: [], cards: [notice], text: "Here is the notice to 4-A's parents." }), answer({ contestantId: "haiku", text: "Only Principal Test can cancel it." })],
      // A second contestant, for an answer scored wrong and a question it was not asked.
      contestants: [...WORDING_CONTESTANTS, RACE_CONTESTANTS.find((c) => c.id === "haiku")!],
      ranOn: "6 November 2026",
    });
    expect(md).toContain("# The wording set: the answers that read wrongly, asked again");
    expect(md).toContain("| Sonnet 5.5 at medium for everything | 2 of 2 | US$0.0200 |");
    expect(md).toContain('## wording-12, the teacher: "Cancel the staff meeting on Thursday"');
    expect(md).toContain("> Principal Test set up that meeting, so only they can cancel it. You can press Can't come on it in My calendar.");
    expect(md).toContain("- Card draft_notice: audience: section; to: Parents of 4-A; title: Trip forms; body: Please send the signed trip form by Friday, 13 November 2026.");
    expect(md).not.toContain("aaaaaaaa-0000");
    expect(md).toContain('wrong (did not say "press Can\'t come" or "press Can’t come"');
    expect(md).toContain("**Haiku 5.5 for everything:** not asked.");
  });
});
