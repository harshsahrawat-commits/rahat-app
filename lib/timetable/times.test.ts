import { describe, expect, it } from "vitest";
import { checkTime, clockInIndia, clockInWords, endsAfter, lengthInMinutes, momentInIndia, overlapping, shortTime } from "./times";

describe("bell times", () => {
  it("reads a time from a form or the database", () => {
    expect(checkTime("8:05")).toEqual({ ok: true, time: "08:05" });
    expect(checkTime("08:05")).toEqual({ ok: true, time: "08:05" });
    expect(checkTime(" 13:40:00 ")).toEqual({ ok: true, time: "13:40" });
    for (const bad of ["", "8", "24:00", "12:60", "8.05", "08:05:61", "noon", null, 805]) {
      expect(checkTime(bad)).toEqual({ ok: false });
    }
  });

  it("shows a time the way a school says it", () => {
    expect(shortTime("08:00:00")).toBe("08:00");
    expect(clockInWords("08:00")).toBe("8:00 am");
    expect(clockInWords("12:10:00")).toBe("12:10 pm");
    expect(clockInWords("00:05")).toBe("12:05 am");
    expect(clockInWords("23:59")).toBe("11:59 pm");
  });

  it("measures a period and checks it ends after it starts", () => {
    expect(lengthInMinutes("08:00:00", "08:40")).toBe(40);
    expect(endsAfter("08:00", "08:40")).toBe(true);
    expect(endsAfter("08:40", "08:40")).toBe(false);
    expect(endsAfter("09:00", "08:40")).toBe(false);
  });

  it("finds a period that shares a minute with another, as the database's guard does", () => {
    const day = [
      { id: "p1", startsAt: "08:00:00", endsAt: "08:40:00" },
      { id: "p2", startsAt: "08:40:00", endsAt: "09:20:00" },
    ];
    expect(overlapping({ startsAt: "09:20", endsAt: "10:00" }, day)).toBeNull();
    expect(overlapping({ startsAt: "07:20", endsAt: "08:00" }, day)).toBeNull();
    expect(overlapping({ startsAt: "08:30", endsAt: "08:50" }, day)?.id).toBe("p1");
    expect(overlapping({ startsAt: "07:00", endsAt: "10:00" }, day)?.id).toBe("p1");
    // A period never overlaps itself while it is being changed.
    expect(overlapping({ id: "p2", startsAt: "08:45", endsAt: "09:25" }, day)).toBeNull();
  });
});

describe("clockInIndia", () => {
  it("reads the time of day in India, five and a half hours ahead of UTC, on a 24-hour clock", () => {
    expect(clockInIndia(new Date("2026-11-17T02:45:00Z"))).toBe("08:15");
    expect(clockInIndia(new Date("2026-11-17T18:40:00Z"))).toBe("00:10");
    expect(clockInIndia(new Date("2026-11-17T07:30:00Z"))).toBe("13:00");
  });
});

describe("momentInIndia", () => {
  it("writes a moment from the database as the day and time in India, to the microsecond", () => {
    expect(momentInIndia("2026-11-16T04:35:12.345678+00:00")).toBe("2026-11-16T10:05:12.345678");
    expect(momentInIndia("2026-11-16T03:30:40+00:00")).toBe("2026-11-16T09:00:40.000000");
    expect(momentInIndia("2026-11-16T19:00:00.5Z")).toBe("2026-11-17T00:30:00.500000");
    expect(momentInIndia("2026-11-16T10:05:00+05:30")).toBe("2026-11-16T10:05:00.000000");
  });

  it("gives nothing for a value that is not a moment", () => {
    expect(momentInIndia("not a time")).toBeNull();
  });
});
