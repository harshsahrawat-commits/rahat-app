import { describe, expect, it, vi } from "vitest";
import { resolveSmsProvider } from "./providers";

describe("resolveSmsProvider", () => {
  it("sends nothing until a provider is configured — the honest state today", () => {
    expect(resolveSmsProvider({})).toBeNull();
    expect(resolveSmsProvider({ SMS_PROVIDER: "" })).toBeNull();
    expect(resolveSmsProvider({ SMS_PROVIDER: "none" })).toBeNull();
  });

  it("has no real provider yet, so a name that sounds like one is still nothing", () => {
    for (const name of ["msg91", "twilio", "whatsapp"]) {
      expect(resolveSmsProvider({ SMS_PROVIDER: name }), name).toBeNull();
    }
  });

  it("prints the code to a developer's terminal, and only there", async () => {
    const info = vi.spyOn(console, "info").mockImplementation(() => {});
    const provider = resolveSmsProvider({ SMS_PROVIDER: " LOG ", NODE_ENV: "development" });
    expect(provider?.name).toBe("log");
    await provider?.send({ phoneE164: "+919800000001", code: "123456" });
    expect(info).toHaveBeenCalledWith(expect.stringContaining("123456"));
    info.mockRestore();
  });

  it("refuses to print codes in production, where a printed code is a leaked code", () => {
    expect(resolveSmsProvider({ SMS_PROVIDER: "log", NODE_ENV: "production" })).toBeNull();
  });
});
