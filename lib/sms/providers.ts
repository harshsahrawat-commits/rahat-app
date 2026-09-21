import type { SmsToSend } from "./send-sms-hook";

/**
 * Who actually delivers a sign-in code to a phone. Supabase Auth makes the code
 * and hands it to app/api/auth/send-sms; this decides where it goes next, so the
 * provider can change without touching Auth or the sign-in page.
 *
 * There is deliberately no MSG91, WhatsApp or other real adapter yet. The owner
 * has not chosen or paid for one (issue #60), and an integration that has never
 * been run against a real account is a guess that looks like working code. On
 * the day an account exists it is one more entry here, about forty lines.
 */
export type SmsProvider = {
  name: string;
  send: (message: SmsToSend) => Promise<void>;
};

type Env = Record<string, string | undefined>;

// A developer's terminal, never production: a printed code is a leaked code.
const logProvider: SmsProvider = {
  name: "log",
  async send({ phoneE164, code }) {
    console.info(`[sms:log] sign-in code for ${phoneE164}: ${code}`);
  },
};

/** Null means "nothing is configured, send nothing": the honest state until a provider is chosen. */
export function resolveSmsProvider(env: Env = process.env): SmsProvider | null {
  const name = env.SMS_PROVIDER?.trim().toLowerCase();
  if (name === "log") return env.NODE_ENV === "production" ? null : logProvider;
  return null;
}
