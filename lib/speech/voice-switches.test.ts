// The two screens that save what they hear, each behind a switch of its own (the coordinator, 26 December 2026, for
// the fresh voice test): Speak marks on a test's marks sheet saves each mark at once, and Speak on the class
// attendance page saves each status at once and tells the family. Sarvam's key alone used to switch on both, so the
// test could not switch on one and leave the other off. SOURCE SCANS, as app/[school]/surviving-screens.test.ts
// explains: vitest here has no DOM.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const code = (file: string) =>
  readFileSync(join(process.cwd(), file), "utf8")
    .replace(/\{\/\*[\s\S]*?\*\/\}/g, "")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/\/\/[^\n]*/g, "");

const MARKS_PAGE = "app/[school]/marks/tests/[testId]/page.tsx";
const MARKS_SHEET = "app/[school]/marks/tests/[testId]/TestSheet.tsx";
const ATTENDANCE_PAGE = "app/[school]/sections/[sectionId]/attendance/page.tsx";

describe("voice on the two screens that save what they hear", () => {
  it("a test's marks sheet shows Speak marks only when SPEAK_MARKS is on, not on Sarvam's key alone", () => {
    const page = code(MARKS_PAGE);
    expect(page).toMatch(/speakMarks=\{speakMarksEnabled\(\)\}/);
    expect(page).not.toMatch(/speakAttendanceEnabled/);
    const sheet = code(MARKS_SHEET);
    expect(sheet.match(/<SpeakMarks\b/g)).toHaveLength(1);
    expect(sheet).toMatch(/\{speakMarks && editable && rows\.length > 0 \? \(\s*<SpeakMarks\b/);
  });

  it("a mark's note box keeps its microphone on Sarvam's key alone, as a remark's box does: it writes words, it saves no mark", () => {
    expect(code(MARKS_PAGE)).toMatch(/voiceOn=\{speechIsOn\(\)\}/);
    expect(code(MARKS_SHEET)).toMatch(/const noteVoice = useMemo\(\(\) => \(voiceOn \?/);
  });

  it("the class attendance page shows Speak only when SPEAK_ATTENDANCE is on, not on Sarvam's key alone", () => {
    const page = code(ATTENDANCE_PAGE);
    expect(page).toMatch(/voiceSchoolId=\{speakAttendanceEnabled\(\) \? actor\.schoolId : null\}/);
    expect(page).not.toMatch(/speechIsOn/);
    expect(page).not.toMatch(/speakMarksEnabled/);
  });

  it("the settings list names both switches, empty, so a copy of it switches neither on", () => {
    const example = readFileSync(join(process.cwd(), ".env.example"), "utf8");
    expect(example).toMatch(/^SPEAK_MARKS=$/m);
    expect(example).toMatch(/^SPEAK_ATTENDANCE=$/m);
  });
});
