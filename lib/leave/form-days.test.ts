import { describe, expect, it } from "vitest";
import { absenceFormDays, emergencyCanRunLonger, leaveFormDays } from "./form-days";

// The days the staff forms let a person choose (#1124). Monday 30 November
// 2026. Mrs Gupta is serving her notice and her last day is Wednesday
// 2 December; Mr Verma has no last day set. The school keeps leave, so her
// own day ahead on "I can't come today" is leave.

const MON = "2026-11-30";
const WED = "2026-12-02";

describe("Her own absence and leave stop at her last day", () => {
  it("on Monday 30 November, Mrs Gupta, whose last day is Wednesday 2 December, can start her own absence or leave by 2 December and run it to 2 December at most", () => {
    const cantCome = absenceFormDays(MON, WED, true);
    expect([cantCome.fromMin, cantCome.fromMax]).toEqual([MON, WED]);
    expect(cantCome.toMax(MON)).toBe(WED);
    expect(cantCome.toMax("2026-12-01")).toBe(WED);
    const apply = leaveFormDays(MON, false, WED);
    expect([apply.opensOn, apply.fromMin, apply.fromMax]).toEqual(["2026-12-01", MON, WED]);
    expect(apply.toMax("2026-12-01")).toBe(WED);
  });

  it("on her last day, Mrs Gupta's own Apply for leave opens on that day, a day she may choose, not on the next day", () => {
    const apply = leaveFormDays(WED, false, WED);
    expect(apply.opensOn).toBe(WED);
    expect(apply.opensOn >= apply.fromMin && apply.opensOn <= apply.fromMax).toBe(true);
    expect(apply.toMax(apply.opensOn)).toBe(WED);
  });

  it("Mr Verma, with no last day set, keeps the forms' own limits: an absence starts within 14 days and lasts 31 at most, a leave lasts a year at most", () => {
    const cantCome = absenceFormDays(MON, null, true);
    expect(cantCome.fromMax).toBe("2026-12-14");
    expect(cantCome.toMax(MON)).toBe("2026-12-30");
    expect(cantCome.toMax("2026-12-01")).toBe("2027-12-01");
    const noLeaveKept = absenceFormDays(MON, null, false);
    expect(noLeaveKept.toMax("2026-12-01")).toBe("2026-12-31");
    const apply = leaveFormDays(MON, false, null);
    expect([apply.opensOn, apply.fromMax]).toEqual(["2026-12-01", "2027-12-01"]);
    expect(apply.toMax(MON)).toBe("2026-12-30");
    expect(apply.toMax("2026-12-01")).toBe("2027-12-01");
  });

  it("Record leave for someone opens on today, reaches a month back, and stops at the chosen person's last day", () => {
    const record = leaveFormDays(MON, true, WED);
    expect([record.opensOn, record.fromMin]).toEqual([MON, "2026-10-30"]);
    expect(record.toMax(MON)).toBe(WED);
    expect(leaveFormDays(MON, true, null).toMax(MON)).toBe("2027-11-30");
  });

  it("Mark a teacher absent stops at the chosen colleague's last day, and never treats a colleague's day ahead as leave", () => {
    const mark = absenceFormDays(MON, WED, false);
    expect(mark.toMax("2026-12-01")).toBe(WED);
    expect(absenceFormDays(MON, null, false).toMax("2026-12-01")).toBe("2026-12-31");
  });
});

describe("On her last day, Apply for leave does not tell her to apply for the rest from tomorrow (#1128)", () => {
  it("on Wednesday 2 December, her last day, Mrs Gupta's emergency cannot run longer, so the form leaves out \"For longer, apply for the rest from tomorrow\"", () => {
    expect(emergencyCanRunLonger(WED, WED)).toBe(false);
  });

  it("on Monday 30 November, with her last day on Wednesday 2 December, her emergency stops at her last day, so the line is left out too", () => {
    expect(emergencyCanRunLonger(MON, WED)).toBe(false);
    // Her last day exactly 31 days on, on Wednesday 30 December: the 31 days and her last day end together.
    expect(emergencyCanRunLonger(MON, "2026-12-30")).toBe(false);
  });

  it("Mr Verma, with no last day, and Mrs Rao, whose last day is Friday 15 January, are still told they can apply for the rest from tomorrow", () => {
    expect(emergencyCanRunLonger(MON, null)).toBe(true);
    expect(emergencyCanRunLonger(MON, "2027-01-15")).toBe(true);
    expect(emergencyCanRunLonger(MON, "2026-12-31")).toBe(true);
  });
});
