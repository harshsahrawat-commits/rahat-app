"use client";

import Link from "next/link";
import { useRef, useState } from "react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { createClient } from "@/lib/supabase/client";
import { EMAIL_REGEX } from "@/lib/contact";

type Mode = "sign-in" | "sign-up";
type Status = "idle" | "sending" | "sent" | "error";

const COPY: Record<
  Mode,
  {
    ariaLabel: string;
    submit: string;
    sentLink: string;
    rateLimit: string;
    switchPrompt: string;
    switchAction: string;
    switchPath: string;
  }
> = {
  "sign-in": {
    ariaLabel: "Sign in",
    submit: "Send sign-in link",
    sentLink: "sign-in link",
    rateLimit: "Too many sign-in requests right now. Try again in a minute.",
    switchPrompt: "New to Rahat?",
    switchAction: "Create an account",
    switchPath: "/sign-up",
  },
  "sign-up": {
    ariaLabel: "Sign up",
    submit: "Send sign-up link",
    sentLink: "link",
    rateLimit: "Too many sign-up requests right now. Try again in a minute.",
    switchPrompt: "Already have an account?",
    switchAction: "Sign in",
    switchPath: "/sign-in",
  },
};

export default function AuthForm({
  mode,
  next,
  initialError,
}: {
  mode: Mode;
  next?: string;
  initialError: string | null;
}) {
  const copy = COPY[mode];
  const [email, setEmail] = useState("");
  const [status, setStatus] = useState<Status>("idle");
  const [error, setError] = useState<string | null>(initialError);
  const inputRef = useRef<HTMLInputElement>(null);

  const switchHref = next
    ? `${copy.switchPath}?next=${encodeURIComponent(next)}`
    : copy.switchPath;

  if (status === "sent") {
    return (
      <div role="status" aria-live="polite">
        <h2 className="font-heading font-semibold text-text text-[24px] leading-[1.2] tracking-tight">
          Check your email.
        </h2>
        <p className="mt-3 text-muted text-[17px] leading-[1.6]">
          We sent a {copy.sentLink} to{" "}
          <span className="text-text">{email}</span>. Click it on this device.
          The link expires in an hour.
        </p>
        <p className="mt-6 text-muted text-[15px]">
          Didn&rsquo;t arrive?{" "}
          <button
            type="button"
            onClick={() => {
              setStatus("idle");
              setError(null);
              setTimeout(() => inputRef.current?.focus(), 0);
            }}
            className="text-primary underline underline-offset-4 hover:no-underline cursor-pointer"
          >
            Try again
          </button>
          .
        </p>
      </div>
    );
  }

  const submitting = status === "sending";

  return (
    <div>
      <form
        noValidate
        aria-label={copy.ariaLabel}
        className="w-full"
        onSubmit={async (e) => {
          e.preventDefault();
          const trimmed = email.trim();
          if (!EMAIL_REGEX.test(trimmed)) {
            setError("That doesn't look like an email. Try again?");
            setStatus("error");
            inputRef.current?.focus();
            return;
          }

          setStatus("sending");
          setError(null);

          const supabase = createClient();
          const redirectTo = `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`;
          const { error: signInError } = await supabase.auth.signInWithOtp({
            email: trimmed,
            options: {
              emailRedirectTo: redirectTo,
              // Sign-up creates the account; sign-in does not. With this false,
              // an unknown email on sign-in errors out instead of silently
              // signing someone up — a typo never quietly makes a junk account.
              shouldCreateUser: mode === "sign-up",
            },
          });

          if (signInError) {
            // Supabase returns 429 on the per-user email throttle: a link can
            // be requested only once every 60 seconds. (Custom SMTP via Resend
            // retired the old built-in cap; the project limit is now 100/hour.)
            // Detect via status code first; fall back to a string match for
            // forward-compat with future supabase-js error shapes.
            const isRateLimit =
              signInError.status === 429 ||
              /rate limit/i.test(signInError.message);

            // With shouldCreateUser:false, an email with no account comes back
            // as an error. Steer that teacher to sign-up rather than showing a
            // generic "couldn't send" — the link below the form is the way out.
            const isUnknownAccount =
              mode === "sign-in" &&
              !isRateLimit &&
              (signInError.status === 422 ||
                signInError.code === "otp_disabled" ||
                /signups? not allowed|not found/i.test(signInError.message));

            setError(
              isRateLimit
                ? copy.rateLimit
                : isUnknownAccount
                  ? "Couldn't find an account for that email."
                  : "Couldn't send the link. Try again in a moment.",
            );
            setStatus("error");
            inputRef.current?.focus();
            return;
          }

          setStatus("sent");
        }}
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className="text-[15px] font-medium text-text">
            Email
          </label>
          <Input
            ref={inputRef}
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="email"
            placeholder="you@school.in"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={submitting}
            invalid={status === "error"}
            aria-invalid={status === "error"}
            aria-describedby={error ? "auth-error" : undefined}
            required
          />
        </div>

        {error ? (
          <p
            id="auth-error"
            aria-live="polite"
            className="mt-3 text-[15px] text-primary"
          >
            {error}
          </p>
        ) : null}

        <Button
          type="submit"
          fullWidth
          size="large"
          disabled={submitting}
          className="mt-6"
        >
          <span className="transition-opacity duration-150">
            {submitting ? "Sending…" : copy.submit}
          </span>
        </Button>
      </form>

      <p className="mt-8 text-muted text-[15px]">
        {copy.switchPrompt}{" "}
        <Link
          href={switchHref}
          className="text-primary underline underline-offset-4 hover:no-underline"
        >
          {copy.switchAction}
        </Link>
      </p>
    </div>
  );
}
