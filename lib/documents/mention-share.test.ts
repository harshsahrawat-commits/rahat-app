import { describe, expect, it } from "vitest";
import { afterMention } from "./mention-share";

/**
 * After a colleague is picked with "@" in a document (audit F-272, decided by
 * Harsh on 5 December 2026, option a): "@ picks the person, then a share step
 * confirms: Ritu cannot open the plan until Mrs Sharma confirms 'Share with
 * Ritu'." Only the owner shares a document (docs/documents.md, section 2,
 * "Versions, sharing and comments"), so a colleague editing it is told who
 * can.
 */

const SHARMA = "u-sharma"; // the lesson plan's owner
const RITU = "u-ritu";
const ARUN = "u-arun";

describe("After Mrs Sharma picks a colleague with @ in her lesson plan", () => {
  it("asks her 'Share with Ritu Sharma?' when Ritu cannot open the plan yet: picking alone shares nothing", () => {
    expect(afterMention({ personId: RITU, ownerId: SHARMA, isOwner: true, sharedWith: [] })).toBe("ask");
  });

  it("asks nothing when Ritu can already open it", () => {
    expect(afterMention({ personId: RITU, ownerId: SHARMA, isOwner: true, sharedWith: [ARUN, RITU] })).toBe("none");
  });
});

describe("After Ritu, who may edit Mrs Sharma's plan, picks a colleague with @", () => {
  it("tells her only Mrs Sharma can share it with Arun, who cannot open it yet", () => {
    expect(afterMention({ personId: ARUN, ownerId: SHARMA, isOwner: false, sharedWith: [RITU] })).toBe("owner_only");
  });

  it("says nothing when she picks Mrs Sharma herself, or a colleague the plan is shared with", () => {
    expect(afterMention({ personId: SHARMA, ownerId: SHARMA, isOwner: false, sharedWith: [RITU] })).toBe("none");
    expect(afterMention({ personId: ARUN, ownerId: SHARMA, isOwner: false, sharedWith: [RITU, ARUN] })).toBe("none");
  });
});
