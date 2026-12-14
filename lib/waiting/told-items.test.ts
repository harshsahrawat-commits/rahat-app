import { describe, expect, it } from "vitest";
import { clearedName, familyLists, possibleKeys } from "@/lib/parent/waiting";
import type { ToldToFamily } from "@/lib/memory/tellings";
import { toldItems, toldKey } from "./told-items";

/** What the school told a family about a note on their child, in the parent's "For your information" (memory's idea B, step 3). */

const uid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const AARAV = { id: uid(1), fullName: "Aarav Mehta", schoolId: uid(50) };
const RIYA = { id: uid(2), fullName: "Riya Mehta", schoolId: uid(50) };
const TODAY = "2026-11-11";

const FROM_RITU: ToldToFamily = {
  id: uid(10),
  studentId: AARAV.id,
  about: "note",
  words: "Aarav is finding fractions hard; we are giving him extra practice in class.",
  fromRahat: false,
  sentByName: "Ritu Sharma",
  sectionLabel: "4-A",
  sentAt: "2026-11-11T04:30:00Z",
};
const FROM_RAHAT: ToldToFamily = {
  id: uid(11),
  studentId: AARAV.id,
  about: "note",
  words: "Aarav will sit in the front row from Monday so he can see the board.",
  fromRahat: true,
  sentByName: null,
  sectionLabel: "4-A",
  sentAt: "2026-11-10T09:00:00Z",
};

describe("a note the school told the family about", () => {
  it("names the teacher who sent their words, with the words beneath, and opens the child's page", () => {
    expect(toldItems(AARAV, [FROM_RITU], TODAY)).toEqual([
      {
        key: toldKey(uid(10)),
        what: "A note about Aarav Mehta from Ritu Sharma",
        detail: "Aarav is finding fractions hard; we are giving him extra practice in class.",
        arrivedAt: "2026-11-11T04:30:00Z",
        href: `/parent/children/${uid(1)}#for-your-information`,
        action: "Open Aarav Mehta's page",
      },
    ]);
  });

  it("tags what Rahat sent on its own From Rahat, for the Section's school team", () => {
    const [item] = toldItems(AARAV, [FROM_RAHAT], TODAY);
    expect(item).toMatchObject({ what: "A note about Aarav Mehta, for 4-A's school team", fromRahat: true });
    expect(toldItems(AARAV, [{ ...FROM_RAHAT, sectionLabel: null }], TODAY)[0]!.what).toBe("A note about Aarav Mehta, for the school team");
  });

  it("Plan check 8: 'Absent on 4 of the last 6 Mondays' reaches Aarav's mother From Rahat, as what the numbers show, and Mrs Sharma's marks line with her name", () => {
    const mondays: ToldToFamily = { ...FROM_RAHAT, id: uid(12), about: "pattern", words: "Absent on 4 of the last 6 Mondays", sectionLabel: "3-A" };
    expect(toldItems(AARAV, [mondays], TODAY)).toEqual([
      {
        key: toldKey(uid(12)),
        what: "What the numbers show for Aarav Mehta, for 3-A's school team",
        detail: "Absent on 4 of the last 6 Mondays",
        arrivedAt: FROM_RAHAT.sentAt,
        href: `/parent/children/${uid(1)}#for-your-information`,
        action: "Open Aarav Mehta's page",
        fromRahat: true,
      },
    ]);
    const english: ToldToFamily = { ...FROM_RITU, id: uid(13), about: "pattern", words: "English fell in each of Aarav's last three tests: 52, 44, 38", sentByName: "Mrs Sharma" };
    expect(toldItems(AARAV, [english], TODAY)[0]).toMatchObject({
      what: "What the numbers show for Aarav Mehta, from Mrs Sharma",
      detail: "English fell in each of Aarav's last three tests: 52, 44, 38",
    });
    expect(toldItems(AARAV, [english], TODAY)[0]).not.toHaveProperty("fromRahat");
    expect(toldItems(AARAV, [{ ...mondays, sectionLabel: null }], TODAY)[0]!.what).toBe("What the numbers show for Aarav Mehta, for the school team");
  });

  it("keeps each 30 days, and only the child's own", () => {
    expect(toldItems(AARAV, [{ ...FROM_RITU, sentAt: "2026-10-13T04:30:00Z" }], TODAY)).toHaveLength(1);
    expect(toldItems(AARAV, [{ ...FROM_RITU, sentAt: "2026-10-12T04:30:00Z" }], TODAY)).toHaveLength(0);
    expect(toldItems(RIYA, [FROM_RITU], TODAY)).toHaveLength(0);
  });
});

describe("in the parent's lists", () => {
  const notes = new Map([[AARAV.id, [FROM_RITU, FROM_RAHAT]]]);

  it("are for their information only, newest first, on the child's page, and asked for in the read of what was cleared", () => {
    const lists = familyLists([AARAV, RIYA], new Map(), new Set(), TODAY, [], new Map(), new Map(), undefined, new Map(), new Map(), [], [], notes);
    expect(lists.waiting).toEqual([]);
    expect(lists.information.map((i) => i.key)).toEqual([toldKey(uid(10)), toldKey(uid(11))]);
    expect(lists.information.every((i) => i.studentId === AARAV.id && i.schoolId === uid(50))).toBe(true);
    expect(possibleKeys([AARAV, RIYA], new Map(), TODAY, [], new Map(), new Map(), [], new Map(), new Map(), [], [], notes)).toEqual([
      { schoolId: uid(50), key: toldKey(uid(10)) },
      { schoolId: uid(50), key: toldKey(uid(11)) },
    ]);
  });

  it("leave once the parent clears them", () => {
    const cleared = new Set([clearedName(uid(50), toldKey(uid(10)))]);
    const lists = familyLists([AARAV], new Map(), cleared, TODAY, [], new Map(), new Map(), undefined, new Map(), new Map(), [], [], notes);
    expect(lists.information.map((i) => i.key)).toEqual([toldKey(uid(11))]);
  });
});
