import { describe, expect, it } from "vitest";
import type { FoundTask } from "./scheduled-read";
import { SCHEDULED_WORDS, shownTask, stoppedNow, waitWords } from "./scheduled-view";

/** What the scheduled tasks view says of a task whose skill came with a line of School rules (scheduled-view.ts). */

const LATE_BUS = "eeeeeeee-0000-4000-8000-000000000003";
const TASK: FoundTask = {
  id: "dddddddd-0000-4000-8000-000000000001",
  title: "Late bus",
  words: "Do the late bus",
  weekdays: [5],
  onDate: null,
  at: "15:00",
  nextRunAt: "2026-11-06T09:30:00.000Z",
  lastRunAt: null,
  lastChatId: null,
  stoppedAt: null,
  createdAt: "2026-10-20T05:00:00.000Z",
  skillId: LATE_BUS,
};
const NONE = new Map<string, string>();
const WAITING = new Set([LATE_BUS]);

describe("a scheduled task whose skill's rule is out of School rules", () => {
  it("waits, with no next run, and says that Rahat runs a weekly task again once the rule is back", () => {
    const shown = shownTask(TASK, NONE, WAITING);
    expect(shown).toMatchObject({ skill: null, skillGone: false, skillWaits: true, nextRun: null, stoppedOn: null });
    expect(waitWords(shown)).toBe("Its rule isn't in School rules for you now. Rahat will run it again once it is.");
  });

  it("promises a task for one date no later run: it runs only if the rule is back by then", () => {
    const shown = shownTask({ ...TASK, weekdays: [], onDate: "2026-11-06" }, NONE, WAITING);
    expect(shown).toMatchObject({ skillWaits: true, oneDate: true, nextRun: null });
    expect(waitWords(shown)).toBe("Its rule isn't in School rules for you now. Rahat will run it only if the rule is back by then.");
  });

  it("waits for nothing once it is stopped, whether it was stopped before or a moment ago", () => {
    const before = shownTask({ ...TASK, stoppedAt: "2026-11-04T05:00:00.000Z", nextRunAt: null }, NONE, WAITING);
    expect(before).toMatchObject({ skillGone: false, skillWaits: false, stoppedOn: "Wednesday, 4 November 2026" });
    expect(waitWords(before)).toBeNull();
    const now = stoppedNow(shownTask(TASK, NONE, WAITING), "2026-11-05");
    expect(now).toMatchObject({ skillWaits: false, nextRun: null, stoppedOn: "Thursday, 5 November 2026" });
    expect(waitWords(now)).toBeNull();
  });

  it("runs as before while the person can use the skill, and is over once the skill is not in use", () => {
    expect(shownTask(TASK, new Map([[LATE_BUS, "Late bus"]]), WAITING)).toMatchObject({ skill: "Late bus", skillGone: false, skillWaits: false, nextRun: "Friday, 6 November 2026 at 3 pm" });
    expect(shownTask(TASK, NONE, new Set())).toMatchObject({ skill: null, skillGone: true, skillWaits: false, nextRun: null });
    expect(SCHEDULED_WORDS.skillGone).toBe("Its skill is no longer in use, so Rahat won't run it again.");
  });
});
