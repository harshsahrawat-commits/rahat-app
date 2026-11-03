import { describe, expect, it } from "vitest";
import { inBell, whenWords } from "./items";
import { myRequestNews, toIssueItem, type MyRequest } from "./issue-request-items";

/**
 * Documents sent to be issued, as Waiting for you and For your information
 * read them: what the issuer is asked to do, and what the sender hears back.
 */

const TODAY = "2026-11-03";

function mine(over: Partial<MyRequest> = {}): MyRequest {
  return {
    id: "r1",
    documentId: "d1",
    title: "Bonafide certificate, Aarav Test",
    sentAt: "2026-11-02T05:00:00Z",
    closedAt: null,
    outcome: null,
    reply: null,
    closedByName: "Anita Rao",
    number: null,
    documentOpen: true,
    ...over,
  };
}

describe("a document waiting for the issuer", () => {
  it("names the document, who sent it and their note, and opens it with Issue open", () => {
    const item = toIssueItem("dev", {
      id: "r1",
      documentId: "d1",
      title: "Bonafide certificate, Aarav Test",
      note: "Needed for the bank by Friday",
      sentByName: "Priya Sharma",
      sentAt: "2026-11-02T05:00:00Z",
    });
    expect(item).toMatchObject({
      key: "issue-request:r1",
      what: "Issue: Bonafide certificate, Aarav Test",
      detail: "Sent by Priya Sharma · “Needed for the bank by Friday”",
      dueOn: null,
      arrivedOn: "2026-11-02",
      arrived: "Sent",
      urgent: false,
      href: "/dev/workspace/d1?issue=1",
      action: "Open and issue",
    });
    expect(inBell(item, TODAY)).toBe(true);
    expect(whenWords(item, TODAY)).toBe("Sent yesterday");
  });

  it("leaves the note out when there is none, and shortens a long one", () => {
    const base = { id: "r1", documentId: "d1", title: "Circular", sentByName: "Priya Sharma", sentAt: "2026-11-03T05:00:00Z" };
    expect(toIssueItem("dev", { ...base, note: null }).detail).toBe("Sent by Priya Sharma");
    const long = toIssueItem("dev", { ...base, note: "x".repeat(400) }).detail!;
    expect(long.length).toBeLessThan(160);
    expect(long.endsWith("…”")).toBe(true);
  });
});

describe("what the sender hears back", () => {
  it("waits on them when it was sent back, with the reply, until 30 days have passed", () => {
    const back = mine({ closedAt: "2026-11-03T06:00:00Z", outcome: "sent_back", reply: "Add the date of birth" });
    const { waiting, information } = myRequestNews("dev", [back], TODAY);
    expect(information).toEqual([]);
    expect(waiting).toHaveLength(1);
    expect(waiting[0]).toMatchObject({
      key: "issue-request:r1:sent-back",
      what: "Sent back: Bonafide certificate, Aarav Test",
      detail: "Anita Rao: “Add the date of birth”",
      arrivedOn: "2026-11-03",
      arrived: "Sent back",
      href: "/dev/workspace/d1",
      action: "Open",
    });
    expect(myRequestNews("dev", [back], "2026-12-10").waiting).toEqual([]);
  });

  it("waits on nothing once the document was sent again, deleted or is no longer theirs to open", () => {
    const back = mine({ closedAt: "2026-11-02T06:00:00Z", outcome: "sent_back", reply: "Add the date of birth" });
    const again = mine({ id: "r2", sentAt: "2026-11-03T04:00:00Z" });
    expect(myRequestNews("dev", [back, again], TODAY).waiting).toEqual([]);
    expect(myRequestNews("dev", [{ ...back, documentOpen: false }], TODAY).waiting).toEqual([]);
  });

  it("tells them, for 30 days, that it was issued, with its number when they may read it", () => {
    const done = mine({ closedAt: "2026-11-03T07:00:00Z", outcome: "issued", number: "DPS/CT/2026-27/0003" });
    const { waiting, information } = myRequestNews("dev", [done], TODAY);
    expect(waiting).toEqual([]);
    expect(information).toEqual([
      {
        key: "issue-request:r1:issued",
        what: "Issued: Bonafide certificate, Aarav Test",
        detail: "As DPS/CT/2026-27/0003, by Anita Rao",
        arrivedAt: "2026-11-03T07:00:00Z",
        href: "/dev/workspace/d1",
        action: "Open the document",
      },
    ]);
    expect(myRequestNews("dev", [{ ...done, number: null }], TODAY).information[0]!.detail).toBe("By Anita Rao");
    expect(myRequestNews("dev", [done], "2026-12-10").information).toEqual([]);
  });

  it("says nothing of one still waiting or taken back", () => {
    expect(myRequestNews("dev", [mine()], TODAY)).toEqual({ waiting: [], information: [] });
    expect(myRequestNews("dev", [mine({ closedAt: "2026-11-03T07:00:00Z", outcome: "taken_back" })], TODAY)).toEqual({ waiting: [], information: [] });
  });
});
