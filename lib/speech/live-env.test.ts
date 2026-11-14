import { describe, expect, it } from "vitest";
import { lastEnvValue } from "./live-env";

describe("loading a key for the trial's paid runs", () => {
  it("takes the last line when a key was added twice, without quotes", () => {
    expect(lastEnvValue("SARVAM_API_KEY=old\nOTHER=x\n\nSARVAM_API_KEY=\"new\"\n", "SARVAM_API_KEY")).toBe("new");
  });

  it("finds nothing for a missing or empty key", () => {
    expect(lastEnvValue("OTHER=x\n", "SARVAM_API_KEY")).toBeNull();
    expect(lastEnvValue("SARVAM_API_KEY=\n", "SARVAM_API_KEY")).toBeNull();
    expect(lastEnvValue("MY_SARVAM_API_KEY=x\n", "SARVAM_API_KEY")).toBeNull();
  });
});
