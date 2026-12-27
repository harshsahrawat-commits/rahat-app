import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { releaseInputOf, releaseTry, thankInputOf } from "./release";

const school = "5b0a4c1e-2f3d-4e5a-8b6c-7d8e9f0a1b2c";
const key = "9c8b7a6d-5e4f-4a3b-8c2d-1e0f9a8b7c6d";

describe("What the Rahat team types before it releases a new update in Rahat (F-285)", () => {
  it("takes a title, what's new, the version and Everyone by default, each trimmed", () => {
    expect(releaseInputOf({ schoolId: school, title: "  Ask Rahat for a change  ", words: " You can now ask. ", release: "beta", key })).toEqual({
      ok: true,
      value: { schoolId: school, title: "Ask Rahat for a change", words: "You can now ask.", release: "beta", forWhom: "everyone", key },
    });
  });

  it("keeps Staff or Families when the team narrows one update to them", () => {
    const staff = releaseInputOf({ schoolId: school, title: "T", words: "W", release: "full", forWhom: "staff", key });
    const families = releaseInputOf({ schoolId: school, title: "T", words: "W", release: "full", forWhom: "families", key });
    expect(staff.ok && staff.value.forWhom).toBe("staff");
    expect(families.ok && families.value.forWhom).toBe("families");
  });

  it("refuses an empty title or empty words beside the box left empty", () => {
    expect(releaseInputOf({ schoolId: school, title: "  ", words: "W", release: "full", key })).toMatchObject({ ok: false, field: "title" });
    expect(releaseInputOf({ schoolId: school, title: "T", words: "", release: "full", key })).toMatchObject({ ok: false, field: "words" });
  });

  it("refuses a title over 120 characters and words over 2000, as the database does", () => {
    expect(releaseInputOf({ schoolId: school, title: "x".repeat(121), words: "W", release: "full", key })).toMatchObject({ ok: false, field: "title" });
    expect(releaseInputOf({ schoolId: school, title: "x".repeat(120), words: "y".repeat(2000), release: "full", key }).ok).toBe(true);
    expect(releaseInputOf({ schoolId: school, title: "T", words: "y".repeat(2001), release: "full", key })).toMatchObject({ ok: false, field: "words" });
  });

  it("refuses a version other than Full version or Beta, and a reader other than Everyone, Staff or Families", () => {
    expect(releaseInputOf({ schoolId: school, title: "T", words: "W", release: "", key })).toMatchObject({ ok: false, field: "release" });
    expect(releaseInputOf({ schoolId: school, title: "T", words: "W", release: "full", forWhom: "teachers", key })).toMatchObject({ ok: false, field: "forWhom" });
  });

  it("refuses a school or a press that is not an id, with no field", () => {
    expect(releaseInputOf({ schoolId: "nextgen", title: "T", words: "W", release: "full", key })).toEqual({ ok: false, error: "noSchool" });
    expect(releaseInputOf({ schoolId: school, title: "T", words: "W", release: "full", key: "again" })).toEqual({ ok: false, error: "tryAgain" });
  });

  it("Tara presses Release twice after a dropped answer: one update; she corrects a sentence or narrows it to Staff first: an update of its own, never taken for the first", () => {
    const typed = { title: "Attendance in every lesson", words: "Open 4-A's atendance.", release: "full", forWhom: "everyone" };
    const first = releaseTry(null, typed);
    expect(releaseTry(first, { ...typed }).key).toBe(first.key);
    const corrected = releaseTry(first, { ...typed, words: "Open 4-A's attendance." });
    expect(corrected.key).not.toBe(first.key);
    expect(releaseTry(first, { ...typed, forWhom: "staff" }).key).not.toBe(first.key);
    expect(releaseTry(corrected, { ...typed, words: "Open 4-A's attendance." }).key).toBe(corrected.key);
    // The form sends that key with what it was made from, and lets it go once released.
    const form = readFileSync(path.join(process.cwd(), "app/team/[school]/updates/ReleaseForm.tsx"), "utf8");
    expect(form).toMatch(/pressed\.current = releaseTry\(pressed\.current, typed\);\s*const key = pressed\.current\.key;\s*run\(\(\) => releaseRahatUpdate\(\{ \.\.\.typed, key \}\), \{/);
    expect(form).toContain("pressed.current = null;");
  });
});

describe("the team's press of Thank senders on an update (b68)", () => {
  const update = "5a1d0000-0000-4000-8000-000000000001";
  const group = "5a1d0000-0000-4000-8000-000000000002";

  it("takes the update and the group of feedback when both are ids", () => {
    expect(thankInputOf({ updateId: update, groupId: group })).toEqual({ ok: true, value: { updateId: update, groupId: group } });
  });

  it("refuses an update or a group that is not an id", () => {
    expect(thankInputOf({ updateId: "latest", groupId: group })).toEqual({ ok: false });
    expect(thankInputOf({ updateId: update, groupId: 42 })).toEqual({ ok: false });
    expect(thankInputOf({})).toEqual({ ok: false });
  });
});
