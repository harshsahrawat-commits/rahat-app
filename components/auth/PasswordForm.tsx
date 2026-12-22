"use client";

// The Rahat team's sign-in with a password (app/sign-in/team/password). It
// talks to Supabase and renders; what it sends and what it says are decided in
// ./password-sign-in. The six-digit emailed code (AuthForm) is everyone
// else's way in. After the password comes the team's second step, the code
// from an authenticator app (TEAM_CODE_SIGN_IN, #1003).

import { useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import RobotCheck, { type RobotCheckHandle } from "./RobotCheck";
import { createClient, rememberNextSignIn } from "@/lib/supabase/client";
import { TEAM_CODE_SIGN_IN } from "@/lib/feature-flags";
import { PASSWORD_SIGN_IN_COPY as COPY, passwordFormProblem, passwordSignInErrorMessage, teamSignInHref } from "./password-sign-in";

export default function PasswordForm({
  next,
  robotCheckSiteKey = null,
}: {
  next?: string;
  /**
   * The Cloudflare Turnstile site key, from the server (lib/feature-flags.ts).
   * Supabase refuses a password sign-in without the check's token wherever its
   * CAPTCHA protection is on, as it refuses a request for a code.
   */
  robotCheckSiteKey?: string | null;
}) {
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  // Unticked by default, as on the code sign-in (owner's decision, 21 Sept 2026).
  const [remember, setRemember] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  // Which field the error is about, so focus goes back to it.
  const [errorField, setErrorField] = useState<"email" | "password">("email");
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);
  const robotCheck = useRef<RobotCheckHandle>(null);

  // "Back" after signing in can show this page from the browser's page cache,
  // frozen on "Signing in…". Reload, and the middleware moves a signed-in person on.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  // An error is read, then answered in the field it is about.
  useEffect(() => {
    if (!error) return;
    (errorField === "password" ? passwordRef : emailRef).current?.focus();
  }, [error, errorField]);

  function fail(message: string, field: "email" | "password") {
    setErrorField(field);
    setError(message);
    setBusy(false);
  }

  async function signIn() {
    if (busy) return;
    const checked = passwordFormProblem(email, password);
    if ("problem" in checked) {
      fail(checked.problem, checked.problem === COPY.passwordMissing ? "password" : "email");
      return;
    }
    setBusy(true);
    setError(null);
    let captchaToken: string | undefined;
    if (robotCheckSiteKey) {
      try {
        captchaToken = await robotCheck.current?.takeToken();
      } catch {
        fail(COPY.robotCheckFailed, "email");
        return;
      }
    }
    const supabase = createClient();
    // The session cookies are written inside signInWithPassword, by the
    // client's cookie writer, so it has to know the choice before the call.
    rememberNextSignIn(remember);
    const { error: refused } = await supabase.auth.signInWithPassword({
      email: checked.email,
      password: checked.password,
      options: { captchaToken },
    });
    if (refused) {
      rememberNextSignIn(undefined);
      // A refused password is typed again; everything else is retried as it is.
      const message = passwordSignInErrorMessage(refused);
      if (message === COPY.wrong) setPassword("");
      fail(message, message === COPY.wrong ? "password" : "email");
      return;
    }
    // On to the second step, the authenticator app's code (#1003), in a full
    // navigation so the server reads the session cookies just written. The
    // screen stays on "Signing in…" until it happens.
    window.location.assign(teamSignInHref(TEAM_CODE_SIGN_IN, next));
  }

  return (
    <div>
      <p className="text-muted text-[18px] leading-[1.55]">{COPY.intro}</p>
      <form
        noValidate
        aria-label={COPY.formLabel}
        className="mt-10 w-full"
        onSubmit={(e) => {
          e.preventDefault();
          void signIn();
        }}
      >
        <div className="flex flex-col gap-2">
          <label htmlFor="email" className="text-[15px] font-medium text-text">
            {COPY.emailLabel}
          </label>
          <Input
            ref={emailRef}
            id="email"
            name="email"
            type="email"
            inputMode="email"
            autoComplete="username"
            placeholder={COPY.emailPlaceholder}
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            disabled={busy}
            invalid={error !== null && errorField === "email"}
            aria-invalid={error !== null && errorField === "email"}
            aria-describedby={error && errorField === "email" ? "auth-error" : undefined}
            required
          />
        </div>

        <div className="mt-5 flex flex-col gap-2">
          <label htmlFor="password" className="text-[15px] font-medium text-text">
            {COPY.passwordLabel}
          </label>
          <Input
            ref={passwordRef}
            id="password"
            name="password"
            type="password"
            autoComplete="current-password"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            disabled={busy}
            invalid={error !== null && errorField === "password"}
            aria-invalid={error !== null && errorField === "password"}
            aria-describedby={error && errorField === "password" ? "auth-error" : undefined}
            required
          />
        </div>

        {error ? (
          // The darker wine, as on the code sign-in (issue #120).
          <p id="auth-error" aria-live="polite" className="mt-3 text-[15px] text-primary-hover">
            {error}
          </p>
        ) : null}

        <div className="mt-5">
          <label className="inline-flex items-center gap-2 text-text text-[15px] cursor-pointer select-none">
            <input
              type="checkbox"
              name="remember"
              checked={remember}
              onChange={(e) => setRemember(e.target.checked)}
              disabled={busy}
              aria-describedby="remember-hint"
              className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed"
            />
            {COPY.remember}
          </label>
          <p id="remember-hint" className="mt-1 pl-6 text-muted text-[15px]">
            {COPY.rememberHint}
          </p>
        </div>

        {robotCheckSiteKey ? <RobotCheck ref={robotCheck} siteKey={robotCheckSiteKey} /> : null}

        <Button type="submit" fullWidth size="large" disabled={busy} className="mt-6">
          <span className="transition-opacity duration-150">{busy ? COPY.signingIn : COPY.signIn}</span>
        </Button>
      </form>
    </div>
  );
}
