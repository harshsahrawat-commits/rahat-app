import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { TRANSPORT_WORDS as words } from "@/lib/transport/words";

// Bus changes (docs/transport.md, part 3): the day's list behind "See
// changes" in the staff's "For your information". vitest here cannot render a
// page, so this reads the code, as the Transport pages' test does; what the
// list holds is tested beside it (lib/transport/ride-news.test.ts).

const here = path.dirname(fileURLToPath(import.meta.url));
const read = (...file: string[]) => readFileSync(path.join(here, ...file), "utf8").replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
const page = read("page.tsx");

describe("Bus changes: the children whose bus, stop or time was changed on one day", () => {
  it("opens for the school's staff on a real day, today or past, and is not found otherwise", () => {
    expect(page).toMatch(/const actor = await staffForPage\(school\);/);
    expect(page).toMatch(/if \(!actor \|\| !isIsoDay\(on\) \|\| on > today\) notFound\(\);/);
    expect(page).not.toMatch(/createAdminClient|service_role/);
  });

  it("check 10: is not found at a school without the transport module", () => {
    expect(page).toMatch(/if \(readData\(await actor\.supabase\.rpc\("transport_on", \{ s: actor\.schoolId \}\)\) !== true\) notFound\(\);/);
  });

  it("holds the whole of the day in India and no other", () => {
    expect(page).toContain("readRideChangesForStaff(actor, `${on}T00:00:00+05:30`, `${addDays(on, 1)}T00:00:00+05:30`)");
  });

  it("each child opens the School bus part of the child's page, which carries the name the link asks for", () => {
    expect(page).toContain("href={`/${school}/students/${c.id}#bus`}");
    expect(read("..", "students", "[studentId]", "page.tsx")).toContain('<section id="bus" aria-labelledby="bus-heading"');
    expect(read("..", "..", "parent", "BusSection.tsx")).toContain('<section id="bus" aria-labelledby="bus-heading"');
  });

  it("the family's page comes to the bus once it has arrived, because it arrives after the page does", () => {
    expect(read("..", "..", "parent", "BusSection.tsx")).toMatch(/window\.location\.hash === "#bus"[\s\S]*scrollIntoView/);
  });

  it("says the day in words", () => {
    expect(words.busChangesOn("2027-01-08")).toBe("Saved on 8 January 2027. Each family reads its own child's change in Rahat too.");
    expect(words.noBusChanges("2027-01-08")).toBe("No change to the bus of a child you look after was saved on 8 January 2027.");
  });
});
