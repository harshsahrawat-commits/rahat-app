import { describe, expect, it } from "vitest";
import {
  CODE_LENGTH,
  CODE_TTL_SECONDS,
  RESEND_COOLDOWN_SECONDS,
  SIGN_IN_COPY,
  initialState,
  isCompleteCode,
  answeredAsSent,
  normaliseCode,
  normaliseEmail,
  parsePending,
  reduce,
  displayIdentifier,
  initialChannel,
  normaliseIdentifier,
  resendWaitSeconds,
  resendWaitSentence,
  sendErrorMessage,
  serialisePending,
  verifyErrorMessage,
  type FlowState,
} from "./sign-in-flow";
import { REMEMBER_DAYS } from "@/lib/supabase/session-cookies";

const NOW = 1_800_000_000_000;

describe("normaliseCode", () => {
  it("keeps a leading zero — a code is text, never a number", () => {
    expect(normaliseCode("012345")).toBe("012345");
    expect(normaliseCode("000000")).toBe("000000");
  });

  it("accepts the shapes a code is pasted in", () => {
    expect(normaliseCode("123 456")).toBe("123456");
    expect(normaliseCode("123-456")).toBe("123456");
    expect(normaliseCode(" 123456\n")).toBe("123456");
    expect(normaliseCode("Your code is 123456")).toBe("123456");
  });

  it("caps at six digits instead of relying on the field's maxLength", () => {
    expect(normaliseCode("1234567890")).toBe("123456");
  });

  it("reads digits typed on a Hindi or full-width keyboard", () => {
    expect(normaliseCode("१२३४५६")).toBe("123456");
    expect(normaliseCode("１２３４５６")).toBe("123456");
  });

  it("drops everything that is not a digit", () => {
    expect(normaliseCode("abc")).toBe("");
    expect(normaliseCode("")).toBe("");
  });
});

describe("isCompleteCode", () => {
  it("is true only for exactly six digits", () => {
    expect(CODE_LENGTH).toBe(6);
    expect(isCompleteCode("123456")).toBe(true);
    expect(isCompleteCode("012345")).toBe(true);
    expect(isCompleteCode("12345")).toBe(false);
    expect(isCompleteCode("1234567")).toBe(false);
    expect(isCompleteCode("12345a")).toBe(false);
    expect(isCompleteCode("")).toBe(false);
  });
});

describe("normaliseEmail", () => {
  it("trims and lower-cases once, so asking and verifying use one spelling", () => {
    expect(normaliseEmail("  Priya@School.IN ")).toBe("priya@school.in");
  });

  it("is null for anything that is not an email", () => {
    expect(normaliseEmail("")).toBeNull();
    expect(normaliseEmail("priya")).toBeNull();
    expect(normaliseEmail("98765 43210")).toBeNull();
    expect(normaliseEmail("a b@school.in")).toBeNull();
  });
});

describe("resendWaitSeconds", () => {
  it("counts down from the hosted one-email-a-minute limit to zero", () => {
    expect(RESEND_COOLDOWN_SECONDS).toBe(60);
    expect(resendWaitSeconds(NOW, NOW)).toBe(60);
    expect(resendWaitSeconds(NOW, NOW + 500)).toBe(60);
    expect(resendWaitSeconds(NOW, NOW + 15_000)).toBe(45);
    expect(resendWaitSeconds(NOW, NOW + 59_001)).toBe(1);
    expect(resendWaitSeconds(NOW, NOW + 60_000)).toBe(0);
    expect(resendWaitSeconds(NOW, NOW + 600_000)).toBe(0);
  });
});

describe("resendWaitSentence", () => {
  it("counts in whole seconds and gets the singular right", () => {
    expect(resendWaitSentence(45)).toBe("You can ask for a new code in 45 seconds.");
    expect(resendWaitSentence(1)).toBe("You can ask for a new code in 1 second.");
  });
});

describe("answeredAsSent", () => {
  it("hides an address with no account behind the code step (issue #352)", () => {
    // What the local stack answered on 23 October 2026 for an address with no account.
    expect(answeredAsSent({ status: 422, code: "otp_disabled", message: "Signups not allowed for otp" })).toBe(true);
    expect(answeredAsSent({ message: "Signups not allowed for otp" })).toBe(true);
  });

  it("hides an account that exists but was never confirmed the same way (the owner, 23 October 2026)", () => {
    // What Supabase answers for one while public sign-ups are off (issue #59).
    expect(answeredAsSent({ status: 422, code: "signup_disabled", message: "Signups not allowed for this instance" })).toBe(true);
    expect(answeredAsSent({ message: "Signups not allowed for this instance" })).toBe(true);
  });

  it("hides the limits on codes to one account, which only an address with an account can meet (found in review)", () => {
    // Asking twice within a minute: a real address got "Too many requests", an
    // unknown one the code step, so asking twice told which was which.
    expect(answeredAsSent({ status: 429, code: "over_email_send_rate_limit", message: "For security purposes, you can only request this after 52 seconds." })).toBe(true);
    expect(answeredAsSent({ status: 429, code: "over_email_send_rate_limit", message: "Email rate limit exceeded" })).toBe(true);
    expect(answeredAsSent({ status: 429, code: "over_sms_send_rate_limit" })).toBe(true);
    expect(answeredAsSent({ status: 429, message: "For security purposes, you can only request this after 52 seconds." })).toBe(true);
  });

  it("hides nothing else, so a person with an account is never left waiting for a code that is not coming", () => {
    expect(answeredAsSent({ status: 422, code: "validation_failed" })).toBe(false);
    expect(answeredAsSent({ status: 400, code: "captcha_failed" })).toBe(false);
    // One network asking too often: every address meets it alike, so it tells nothing.
    expect(answeredAsSent({ status: 429, code: "over_request_rate_limit", message: "Request rate limit reached" })).toBe(false);
    expect(answeredAsSent({ status: 500, message: "Error sending magic link email" })).toBe(false);
    expect(answeredAsSent({ status: 0, message: "Failed to fetch" })).toBe(false);
    expect(answeredAsSent({})).toBe(false);
  });
});

describe("sendErrorMessage", () => {
  it("asks the person to try again when the robot check fails, or Supabase refuses its token", () => {
    // Supabase's answer to a request with no token, or a spent or forged one.
    expect(sendErrorMessage({ status: 400, code: "captcha_failed" })).toBe(SIGN_IN_COPY.robotCheckFailed);
    expect(SIGN_IN_COPY.robotCheckFailed).toMatch(/try again/i);
  });

  it("asks for patience on a rate limit, and checks that before anything else", () => {
    expect(sendErrorMessage({ status: 429, code: "over_request_rate_limit", message: "Request rate limit reached" })).toBe(SIGN_IN_COPY.sendRateLimited);
    expect(sendErrorMessage({ status: 429 })).toBe(SIGN_IN_COPY.sendRateLimited);
  });

  it("falls back to a calm sentence for anything else, including no network", () => {
    expect(sendErrorMessage({})).toBe(SIGN_IN_COPY.sendFailed);
    expect(sendErrorMessage({ status: 500 })).toBe(SIGN_IN_COPY.sendFailed);
    expect(sendErrorMessage({ status: 0, message: "Failed to fetch" })).toBe(SIGN_IN_COPY.sendFailed);
    // A 422 is no longer read as "no account": only answeredAsSent decides that.
    expect(sendErrorMessage({ status: 422, code: "validation_failed" })).toBe(SIGN_IN_COPY.sendFailed);
  });
});

describe("verifyErrorMessage", () => {
  it("has one honest sentence for a wrong code and an expired one — Supabase cannot tell them apart", () => {
    expect(verifyErrorMessage({ status: 403, code: "otp_expired" })).toBe(SIGN_IN_COPY.email.codeRejected);
    expect(SIGN_IN_COPY.email.codeRejected).toMatch(/Check the digits/);
    expect(SIGN_IN_COPY.email.codeRejected).toMatch(/newest email/);
    expect(SIGN_IN_COPY.email.codeRejected).toMatch(/10 minutes/);
  });

  it("tells a Rahat team member whose emailed code is refused exactly what a wrong code gets, so the page gives nothing away (audit F-106)", () => {
    // What Supabase answered on the local stack (9 December 2026) when
    // check_sign_in() refused the team's right code, beside a wrong code.
    const teamCode = { status: 403, code: "unknown", message: "Token has expired or is invalid" };
    const wrongCode = { status: 403, code: "otp_expired", message: "Token has expired or is invalid" };
    expect(verifyErrorMessage(teamCode)).toBe(SIGN_IN_COPY.email.codeRejected);
    expect(verifyErrorMessage(teamCode)).toBe(verifyErrorMessage(wrongCode));
  });

  it("tells a person who has guessed too often to wait and start again", () => {
    expect(verifyErrorMessage({ status: 429 })).toBe(SIGN_IN_COPY.verifyRateLimited);
  });

  it("tells a person who has guessed too often to press the button the code page shows, today 'Resend code'", () => {
    expect(SIGN_IN_COPY.verifyRateLimited).toContain(SIGN_IN_COPY.resend);
  });

  it("does not blame the code when the check never reached Supabase", () => {
    expect(verifyErrorMessage({ status: 0, message: "Failed to fetch" })).toBe(SIGN_IN_COPY.verifyFailed);
    expect(verifyErrorMessage({})).toBe(SIGN_IN_COPY.verifyFailed);
  });
});

describe("the pending code remembered across a reload", () => {
  const pending = { channel: "email" as const, identifier: "priya@school.in", sentAt: NOW, remember: false };

  it("round-trips", () => {
    expect(parsePending(serialisePending(pending), NOW + 1000)).toEqual(pending);
  });

  it("is forgotten once the code it points at has expired", () => {
    const raw = serialisePending(pending);
    expect(parsePending(raw, NOW + CODE_TTL_SECONDS * 1000 - 1)).toEqual(pending);
    expect(parsePending(raw, NOW + CODE_TTL_SECONDS * 1000)).toBeNull();
  });

  it("ignores anything unreadable or tampered with", () => {
    expect(parsePending(null, NOW)).toBeNull();
    expect(parsePending("", NOW)).toBeNull();
    expect(parsePending("not json", NOW)).toBeNull();
    expect(parsePending("null", NOW)).toBeNull();
    expect(parsePending("[]", NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ channel: "email", identifier: "priya", sentAt: NOW }), NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ channel: "email", identifier: "Priya@School.in", sentAt: NOW }), NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ channel: "email", identifier: "priya@school.in", sentAt: "now" }), NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ channel: "email", identifier: "priya@school.in" }), NOW)).toBeNull();
  });

  it("carries the Remember device choice, and reads anything but true as not remembered", () => {
    expect(parsePending(serialisePending({ ...pending, remember: true }), NOW)?.remember).toBe(true);
    expect(parsePending(JSON.stringify({ channel: "email", identifier: "priya@school.in", sentAt: NOW }), NOW)?.remember).toBe(false);
    expect(parsePending(JSON.stringify({ channel: "email", identifier: "priya@school.in", sentAt: NOW, remember: "yes" }), NOW)?.remember).toBe(false);
  });

  it("ignores a time in the future", () => {
    expect(parsePending(serialisePending({ ...pending, sentAt: NOW + 5000 }), NOW)).toBeNull();
  });
});

describe("reduce", () => {
  const onCodeStep: FlowState = {
    ...initialState(null),
    step: "code",
    identifier: "priya@school.in",
    sentAt: NOW,
  };

  it("starts on the email step, carrying any error the page was opened with", () => {
    expect(initialState(null)).toMatchObject({ step: "identify", channel: "email", identifier: "", code: "", busy: null, error: null });
    expect(initialState("That link has expired.").error).toBe("That link has expired.");
  });

  it("moves to the code step when a code is sent, holding the address it went to", () => {
    const sending = reduce({ ...initialState("old error"), identifier: " Priya@School.in " }, { type: "send_started" });
    expect(sending).toMatchObject({ busy: "sending", error: null });
    const sent = reduce(sending, { type: "code_sent", identifier: "priya@school.in", at: NOW });
    expect(sent).toMatchObject({ step: "code", identifier: "priya@school.in", code: "", busy: null, error: null, sentAt: NOW });
  });

  it("stays on the email step with the sentence when asking fails", () => {
    const failed = reduce(reduce(initialState(null), { type: "send_started" }), {
      type: "failed",
      message: SIGN_IN_COPY.sendFailed,
    });
    expect(failed).toMatchObject({ step: "identify", busy: null, error: SIGN_IN_COPY.sendFailed });
  });

  it("normalises the code as it is typed and clears the last error", () => {
    const typed = reduce({ ...onCodeStep, error: SIGN_IN_COPY.email.codeRejected }, { type: "code_changed", value: "123 45" });
    expect(typed).toMatchObject({ code: "12345", error: null });
  });

  it("keeps the person on the code step, with what they typed, when the code is refused", () => {
    const refused = reduce(reduce({ ...onCodeStep, code: "123456" }, { type: "verify_started" }), {
      type: "failed",
      message: SIGN_IN_COPY.email.codeRejected,
    });
    expect(refused).toMatchObject({ step: "code", code: "123456", busy: null, error: SIGN_IN_COPY.email.codeRejected });
  });

  it("empties the field on a new code, because the older code is dead", () => {
    const resent = reduce(reduce({ ...onCodeStep, code: "123456" }, { type: "resend_started" }), {
      type: "code_resent",
      at: NOW + 70_000,
    });
    expect(resent).toMatchObject({ step: "code", code: "", busy: null, notice: SIGN_IN_COPY.resent, sentAt: NOW + 70_000 });
  });

  it("goes back to the email step with the address still there to correct", () => {
    const back = reduce({ ...onCodeStep, code: "12", error: "x" }, { type: "different_identifier" });
    expect(back).toEqual({ ...initialState(null), identifier: "priya@school.in" });
  });

  it("starts with Remember device unticked, and keeps the choice through every step", () => {
    expect(initialState(null).remember).toBe(false);
    const ticked = reduce(initialState(null), { type: "remember_changed", value: true });
    expect(ticked.remember).toBe(true);
    const sent = reduce(ticked, { type: "code_sent", identifier: "priya@school.in", at: NOW });
    expect(sent.remember).toBe(true);
    expect(reduce(sent, { type: "code_resent", at: NOW + 70_000 }).remember).toBe(true);
    expect(reduce(sent, { type: "failed", message: SIGN_IN_COPY.email.codeRejected }).remember).toBe(true);
    expect(reduce(sent, { type: "different_identifier" }).remember).toBe(true);
    expect(reduce(sent, { type: "remember_changed", value: false }).remember).toBe(false);
  });

  it("restores a pending code after a reload", () => {
    const restored = reduce(initialState(null), {
      type: "restored",
      pending: { channel: "email", identifier: "priya@school.in", sentAt: NOW, remember: true },
    });
    expect(restored).toMatchObject({ step: "code", identifier: "priya@school.in", sentAt: NOW, code: "", remember: true });
  });

  it("never restores over an error the page was opened with, or over typing", () => {
    const pending = { channel: "email" as const, identifier: "priya@school.in", sentAt: NOW, remember: false };
    const withError = initialState("That link has expired.");
    expect(reduce(withError, { type: "restored", pending })).toBe(withError);
    const typing = { ...initialState(null), identifier: "t" };
    expect(reduce(typing, { type: "restored", pending })).toBe(typing);
    expect(reduce(onCodeStep, { type: "restored", pending })).toBe(onCodeStep);
  });
});

describe("the second channel — a parent's mobile number", () => {
  it("turns what a parent types into the form Supabase needs, and refuses anything else", () => {
    expect(normaliseIdentifier("sms", " 98000 00001 ")).toBe("+919800000001");
    expect(normaliseIdentifier("sms", "+91-98000-00001")).toBe("+919800000001");
    expect(normaliseIdentifier("sms", "९८०००००००१")).toBe("+919800000001");
    expect(normaliseIdentifier("sms", "98000")).toBeNull();
    expect(normaliseIdentifier("sms", "priya@school.in")).toBeNull();
    expect(normaliseIdentifier("email", "9800000001")).toBeNull();
  });

  it("shows the number the way a person reads it", () => {
    expect(displayIdentifier("sms", "+919800000001")).toBe("+91 98000 00001");
    expect(displayIdentifier("email", "priya@school.in")).toBe("priya@school.in");
  });

  it("opens on the parent's channel only when phone sign-in is on AND they were heading for the parent pages", () => {
    expect(initialChannel("/parent", true)).toBe("sms");
    expect(initialChannel("/parent/children/abc", true)).toBe("sms");
    expect(initialChannel("/parent?x=1", true)).toBe("sms");
    expect(initialChannel("/parent", false)).toBe("email");
    expect(initialChannel("/parents-evening", true)).toBe("email");
    expect(initialChannel("/dev-school/students", true)).toBe("email");
    expect(initialChannel(undefined, true)).toBe("email");
  });

  it("has its own sentences for a code that never came and a refused code", () => {
    expect(SIGN_IN_COPY.sms.notArrived).toMatch(/Check the number, or ask your school's office/);
    expect(verifyErrorMessage({ status: 403, code: "otp_expired" }, "sms")).toBe(SIGN_IN_COPY.sms.codeRejected);
    expect(SIGN_IN_COPY.sms.codeRejected).toMatch(/newest message/);
    // The shared ones do not depend on the channel.
    expect(verifyErrorMessage({}, "sms")).toBe(SIGN_IN_COPY.verifyFailed);
  });

  it("does not promise how many minutes a texted code lasts — that is the provider's setting", () => {
    expect(SIGN_IN_COPY.sms.howLong).not.toMatch(/\d/);
  });

  it("remembers a pending phone code across a reload, and only a well-formed number", () => {
    const pending = { channel: "sms" as const, identifier: "+919800000001", sentAt: NOW, remember: true };
    expect(parsePending(serialisePending(pending), NOW + 1000)).toEqual(pending);
    expect(parsePending(JSON.stringify({ ...pending, identifier: "9800000001" }), NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ ...pending, channel: "whatsapp" }), NOW)).toBeNull();
    expect(parsePending(JSON.stringify({ ...pending, channel: "email" }), NOW)).toBeNull();
  });

  it("starts the first field again when the person switches between staff and parent", () => {
    const typed = { ...initialState("x"), identifier: "priya@school.in", remember: true };
    const switched = reduce(typed, { type: "channel_changed", value: "sms" });
    expect(switched).toMatchObject({ channel: "sms", identifier: "", error: null, remember: true });
    expect(reduce(switched, { type: "channel_changed", value: "sms" })).toBe(switched);
  });

  it("gives the number back the way it was typed when the parent wants to correct it", () => {
    const onCode = { ...initialState(null, "sms"), step: "code" as const, identifier: "+919800000001", sentAt: NOW };
    expect(reduce(onCode, { type: "different_identifier" })).toMatchObject({
      step: "identify",
      channel: "sms",
      identifier: "98000 00001",
    });
  });
});

// ── Who the page speaks to (issues #93 and #132) ─────────────────────────────
describe("the first step's words", () => {
  it("speaks to staff and parents alike while everyone signs in by email", () => {
    expect(SIGN_IN_COPY.email.intro).toBe(
      "Enter the email your school has for you and we'll send you a six-digit code. School staff and parents both sign in with email.",
    );
    // A parent has no school email, and phone sign-in is not promised.
    expect(SIGN_IN_COPY.email.intro).not.toMatch(/school email/);
    expect(SIGN_IN_COPY.email.intro).not.toMatch(/mobile|phone|number/i);
  });

  it("keeps a staff-only line for when parents have their own tab", () => {
    expect(SIGN_IN_COPY.email.introStaff).toMatch(/school email/);
  });

  it("shows an example address that is nobody's school", () => {
    expect(SIGN_IN_COPY.email.placeholder).toBe("name@example.com");
  });

  it("says where to ask when a code never comes, without saying whether the address has an account (issue #352)", () => {
    expect(SIGN_IN_COPY.email.notArrived).toBe(
      "Didn't get it in two minutes? Check the spelling, or ask your school's office.",
    );
  });

  it("offers no way to make an account, because nobody can make their own", () => {
    const all = JSON.stringify(SIGN_IN_COPY);
    expect(all).not.toMatch(/create an account|new to rahat|sign up/i);
  });
});

// ── The same answer for every address (issue #352) ───────────────────────────
describe("an address with no account", () => {
  const all = JSON.stringify(SIGN_IN_COPY);

  it("is never named as one: no sentence tells a stranger which addresses have an account", () => {
    expect(all).not.toMatch(/couldn't find|no account|not found|doesn't exist|isn't registered|isn't ready/i);
  });

  it("gets the code step like any other, which promises a code only if the account exists", () => {
    expect(`${SIGN_IN_COPY.codeSentIf} priya@school.in ${SIGN_IN_COPY.codeSentIfAccount}`).toBe(
      "If priya@school.in has a Rahat account, a six-digit code is on its way.",
    );
    expect(SIGN_IN_COPY.resent).toMatch(/^If there's a Rahat account/);
    expect(all).not.toMatch(/We sent/);
  });
});

// ── Voice, as an acceptance criterion rather than a review note ──────────────
describe("the microcopy", () => {
  const strings = Object.values(SIGN_IN_COPY).flatMap(function collect(value: unknown): string[] {
    if (typeof value === "string") return [value];
    if (typeof value === "object" && value !== null) return Object.values(value).flatMap(collect);
    return [];
  });

  it("covers the whole screen", () => {
    expect(strings.length).toBeGreaterThan(35);
  });

  it("carries no exclamation marks and no emoji", () => {
    expect(strings.filter((s) => s.includes("!"))).toEqual([]);
    expect(strings.filter((s) => /\p{Extended_Pictographic}/u.test(s))).toEqual([]);
  });

  it("uses plain apostrophes", () => {
    expect(strings.filter((s) => /[‘’“”]/.test(s))).toEqual([]);
  });

  it("never mentions a link — Rahat sends a code, and only a code", () => {
    expect(strings.filter((s) => /\blinks?\b/i.test(s))).toEqual([]);
  });

  it("promises exactly as long as a device is really remembered, and warns about shared computers", () => {
    expect(SIGN_IN_COPY.remember).toBe("Remember device");
    expect(SIGN_IN_COPY.rememberHint).toContain(`${REMEMBER_DAYS} days`);
    expect(SIGN_IN_COPY.rememberHint).toMatch(/shared computer/);
  });

  it("states the code's real lifetime", () => {
    const minutes = `${CODE_TTL_SECONDS / 60} minutes`;
    expect(SIGN_IN_COPY.email.howLong).toContain(minutes);
    expect(SIGN_IN_COPY.email.codeRejected).toContain(minutes);
  });
});
