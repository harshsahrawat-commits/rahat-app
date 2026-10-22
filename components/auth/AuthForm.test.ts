// SOURCE SCAN, deliberately — see app/sign-up/page.test.ts. Vitest here has no
// DOM, so the form cannot be rendered; what it says and decides is tested in
// sign-in-flow.test.ts. What is left in the component is a handful of attributes
// and two Supabase calls, each of which has broken sign-in somewhere before, and
// each of which is a property of the source.

import { describe, expect, it } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));

function stripComments(src: string): string {
  return src.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/[^\n]*/g, "");
}

const code = stripComments(readFileSync(path.join(here, "AuthForm.tsx"), "utf8"));
const codeField = code.slice(code.indexOf('id="code"'), code.indexOf("{errorLine}"));

describe("the code field", () => {
  it("is found", () => {
    expect(codeField.length).toBeGreaterThan(100);
  });

  it("lets the phone's keyboard offer the code, on a number pad", () => {
    expect(codeField).toMatch(/autoComplete="one-time-code"/);
    expect(codeField).toMatch(/inputMode="numeric"/);
  });

  it("is text, never a number — a number field drops a leading zero", () => {
    expect(codeField).toMatch(/type="text"/);
    expect(code).not.toMatch(/type="number"/);
  });

  it("has no maxLength — the browser would cut a pasted '123 456' before it is cleaned", () => {
    expect(code).not.toMatch(/maxLength/);
  });
});

describe("the two Supabase calls", () => {
  it("never sign a stranger up, by email or by phone", () => {
    expect(code).toMatch(/const shouldCreateUser = false;/);
    expect(code.match(/signInWithOtp\(\{[^)]*shouldCreateUser/g)).toHaveLength(2);
    expect(code).not.toMatch(/shouldCreateUser:\s*\w/);
  });

  it("check the typed code against the channel it was sent by", () => {
    expect(code).toMatch(/verifyOtp\(\{ email: state\.identifier, token: code, type: "email" \}\)/);
    expect(code).toMatch(/verifyOtp\(\{ phone: state\.identifier, token: code, type: "sms" \}\)/);
  });

  it("still say where a link should land, for emails sent before the hosted templates change", () => {
    expect(code).toMatch(/emailRedirectTo/);
    expect(code).toMatch(/\/auth\/callback/);
  });

  it("hand the person to /app with a full navigation, so the server sees the new session", () => {
    expect(code).toMatch(/window\.location\.assign\(viaEntry\(next\)\)/);
  });
});

describe("the robot check (issue #352)", () => {
  it("sends its token with every request for a code, the first and every new one", () => {
    expect(code.match(/signInWithOtp\(\{[^)]*captchaToken \}/g)).toHaveLength(2);
    expect(code).toMatch(/captchaToken = await robotCheck\.current\?\.takeToken\(\)/);
  });

  it("is on both steps, and only where the server gave a site key", () => {
    expect(code).toMatch(/robotCheckSiteKey = null/);
    expect(code.match(/\{robotCheckSiteKey \? <RobotCheck ref=\{robotCheck\} siteKey=\{robotCheckSiteKey\}( onDemand)? \/> : null\}/g)).toHaveLength(2);
    // On the code step it waits for "Send a new code", so no box appears under "Sign in".
    expect(code.match(/<RobotCheck [^>]*onDemand/g)).toHaveLength(1);
    expect(code).toMatch(/if \(robotCheckSiteKey\) \{\s*try \{\s*captchaToken = /);
  });

  it("answers an address with no account exactly as one that was sent a code", () => {
    expect(code).toMatch(/if \(error && !answeredAsSent\(error\)\) \{/);
  });
});

describe("Remember this device", () => {
  it("tells the cookie writer the choice BEFORE the code is checked — the session is written inside that call", () => {
    const told = code.indexOf("rememberNextSignIn(state.remember)");
    const checked = code.indexOf("verifyOtp(");
    expect(told).toBeGreaterThan(-1);
    expect(told).toBeLessThan(checked);
  });

  it("withdraws the choice when the code is refused, so nothing later can use it", () => {
    expect(code).toMatch(/if \(error\) \{\s*rememberNextSignIn\(undefined\)/);
  });

  it("is one tick box, shown on both steps, described by its warning", () => {
    expect(code.match(/\{rememberBox\}/g)).toHaveLength(2);
    expect(code).toMatch(/type="checkbox"[\s\S]*aria-describedby="remember-hint"/);
  });
});

describe("parents' phone sign-in", () => {
  it("is offered only where the server says it is switched on, and is off unless told", () => {
    expect(code).toMatch(/phoneSignIn = false/);
    expect(code).toMatch(/\{phoneSignIn \? \(/);
  });

  it("asks for a mobile number with the right keyboard and autofill", () => {
    expect(code).toMatch(/type=\{isPhone \? "tel" : "email"\}/);
    expect(code).toMatch(/autoComplete=\{isPhone \? "tel-national" : "email"\}/);
  });

  it("uses the staff-only email line only where parents have their own tab (issue #93)", () => {
    expect(code).toMatch(/state\.channel === "email" && phoneSignIn \? COPY\.email\.introStaff : field\.intro/);
  });

  it("never restores a pending phone code where phone sign-in is not offered", () => {
    expect(code).toMatch(/pending\.channel === "email" \|\| phoneSignIn/);
  });
});

describe("what is gone", () => {
  it("has no link to the closed sign-up page (issue #132)", () => {
    expect(code).not.toMatch(/\/sign-up/);
    expect(code).not.toMatch(/<Link\b/);
  });


  it("has no sign-up mode — accounts are made by the school", () => {
    expect(code).not.toMatch(/"sign-up"/);
    expect(code).not.toMatch(/\bmode\b/);
  });

  it("keeps its sentences in sign-in-flow.ts, where a test can read them", () => {
    expect(code).not.toMatch(/sign-in link|Send sign-in link|Check your email/i);
  });
});
