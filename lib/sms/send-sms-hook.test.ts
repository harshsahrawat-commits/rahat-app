import { describe, expect, it } from "vitest";
import { parseSendSmsPayload } from "./send-sms-hook";

describe("parseSendSmsPayload", () => {
  it("reads the number and the code, and puts back the plus Auth leaves off", () => {
    expect(parseSendSmsPayload({ user: { id: "u1", phone: "919800000001", email: "" }, sms: { otp: "012345" } })).toEqual({
      phoneE164: "+919800000001",
      code: "012345",
    });
    expect(parseSendSmsPayload({ user: { phone: "+919800000001" }, sms: { otp: "123456" } })?.phoneE164).toBe("+919800000001");
  });

  it("is null for anything that is not that shape", () => {
    for (const body of [
      null,
      "text",
      [],
      {},
      { user: {}, sms: {} },
      { user: { phone: "919800000001" } },
      { sms: { otp: "123456" } },
      { user: { phone: 919800000001 }, sms: { otp: "123456" } },
      { user: { phone: "919800000001" }, sms: { otp: 123456 } },
      { user: { phone: "919800000001" }, sms: { otp: "12345" } },
      { user: { phone: "919800000001" }, sms: { otp: "12345a" } },
      { user: { phone: "" }, sms: { otp: "123456" } },
      { user: { phone: "98000 00001" }, sms: { otp: "123456" } },
      { user: { phone: "0919800000001" }, sms: { otp: "123456" } },
    ]) {
      expect(parseSendSmsPayload(body), JSON.stringify(body)).toBeNull();
    }
  });
});
