import { describe, expect, it } from "vitest";
import { changedFiles } from "./rules";

// Mrs Rao has the change form open while Mr Khan, who also teaches the class, may add a worksheet to the same piece.
describe("The worksheets a change of homework sends", () => {
  it("correcting only the words sends none, so a worksheet Mr Khan added meanwhile stays", () => {
    expect(changedFiles([], [])).toBeNull();
    expect(changedFiles(["page-12", "map"], ["page-12", "map"])).toBeNull();
  });

  it("adding or taking off a worksheet sends what the form now holds, and taking off the last sends an empty list", () => {
    expect(changedFiles(["page-12"], ["page-12", "map"])).toEqual(["page-12", "map"]);
    expect(changedFiles(["page-12", "map"], ["map"])).toEqual(["map"]);
    expect(changedFiles(["page-12"], [])).toEqual([]);
  });

  it("another in place of the one there is a change", () => {
    expect(changedFiles(["page-12"], ["page-21"])).toEqual(["page-21"]);
  });
});
