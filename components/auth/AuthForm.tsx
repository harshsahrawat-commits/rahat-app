"use client";

import Link from "next/link";
import { useEffect, useReducer, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { createClient, rememberNextSignIn } from "@/lib/supabase/client";
import { viaEntry } from "@/lib/redirects";
import {
  PENDING_STORAGE_KEY,
  SIGN_IN_COPY as COPY,
  initialState,
  isCompleteCode,
  normaliseCode,
  normaliseEmail,
  parsePending,
  reduce,
  resendWaitSeconds,
  resendWaitSentence,
  sendErrorMessage,
  serialisePending,
  verifyErrorMessage,
  type Pending,
} from "./sign-in-flow";

// A private tab, or a browser told to block site data, throws on any touch of
// sessionStorage. Remembering the pending code is a convenience, so every
// failure here is swallowed and sign-in carries on without it.
function readPending(): Pending | null {
  try {
    return parsePending(window.sessionStorage.getItem(PENDING_STORAGE_KEY), Date.now());
  } catch {
    return null;
  }
}

function writePending(pending: Pending | null) {
  try {
    if (pending) window.sessionStorage.setItem(PENDING_STORAGE_KEY, serialisePending(pending));
    else window.sessionStorage.removeItem(PENDING_STORAGE_KEY);
  } catch {
    // See above.
  }
}

/**
 * Sign in with a six-digit code: ask for it with an email, then type it here.
 * This component talks to Supabase, holds the state, and renders; what happens
 * next and what the screen says are decided in ./sign-in-flow.
 */
export default function AuthForm({
  next,
  initialError,
}: {
  next?: string;
  initialError: string | null;
}) {
  const [state, dispatch] = useReducer(reduce, initialError, initialState);
  // Only drives the "ask again in N seconds" countdown. 0 until the first tick.
  const [now, setNow] = useState(0);
  const emailRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  // The field signs in by itself on the sixth digit and the button does the same
  // on a press. The lock stops the two racing; the last-tried code stops the
  // field re-sending a code Supabase has just refused.
  const verifying = useRef(false);
  const lastAutoTried = useRef("");

  // Coming back after the phone reloaded the tab: return to the code step. Never
  // when the page was opened with an error to read.
  useEffect(() => {
    if (initialError) return;
    const pending = readPending();
    if (pending) dispatch({ type: "restored", pending });
  }, [initialError]);

  // "Back" after signing in can show this page from the browser's page cache,
  // frozen on "Signing in…". Reload, and the middleware moves a signed-in person on.
  useEffect(() => {
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) window.location.reload();
    };
    window.addEventListener("pageshow", onPageShow);
    return () => window.removeEventListener("pageshow", onPageShow);
  }, []);

  // Focus follows the person: to the code field when a code has been sent (or
  // sent again), back to the email field when they ask to change it. These run
  // after React has rendered, so the field is there and enabled; a timer set
  // from the handler fired before the render and the focus was lost.
  const previousStep = useRef(state.step);
  useEffect(() => {
    if (state.step === "code") codeRef.current?.focus();
    else if (previousStep.current === "code") emailRef.current?.focus();
    previousStep.current = state.step;
  }, [state.step, state.sentAt]);

  // An error is read, then answered in the field it is about.
  useEffect(() => {
    if (!state.error) return;
    (state.step === "code" ? codeRef : emailRef).current?.focus();
  }, [state.error, state.step]);

  useEffect(() => {
    if (state.step !== "code") return;
    const tick = () => setNow(Date.now());
    const first = window.setTimeout(tick, 0);
    const timer = window.setInterval(tick, 1000);
    return () => {
      window.clearTimeout(first);
      window.clearInterval(timer);
    };
  }, [state.step, state.sentAt]);

  const busy = state.busy !== null;
  const wait = state.sentAt === null ? 0 : resendWaitSeconds(state.sentAt, now || state.sentAt);

  async function requestCode(email: string, resend: boolean) {
    dispatch({ type: resend ? "resend_started" : "send_started" });
    const supabase = createClient();
    // No email Rahat sends carries a link any more, so this is unused once the
    // hosted templates are updated. Until then a hosted email is still a link,
    // and it only keeps working while the destination is sent along.
    const emailRedirectTo = `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`;
    const { error } = await supabase.auth.signInWithOtp({
      email,
      options: {
        emailRedirectTo,
        // An unknown email is refused instead of silently signed up — a typo
        // never quietly makes a junk account. Accounts are made by the school.
        shouldCreateUser: false,
      },
    });
    if (error) {
      dispatch({ type: "failed", message: sendErrorMessage(error) });
      return;
    }
    const at = Date.now();
    writePending({ email, sentAt: at, remember: state.remember });
    lastAutoTried.current = "";
    dispatch(resend ? { type: "code_resent", at } : { type: "code_sent", email, at });
  }

  async function verifyCode(code: string) {
    if (verifying.current) return;
    if (!isCompleteCode(code)) {
      dispatch({ type: "failed", message: COPY.codeIncomplete });
      return;
    }
    verifying.current = true;
    dispatch({ type: "verify_started" });
    const supabase = createClient();
    // The session cookies are written inside verifyOtp, by the client's cookie
    // writer, so it has to know the choice before the call, not after.
    rememberNextSignIn(state.remember);
    const { error } = await supabase.auth.verifyOtp({
      email: state.email,
      token: code,
      type: "email",
    });
    if (error) {
      rememberNextSignIn(undefined);
      verifying.current = false;
      dispatch({ type: "failed", message: verifyErrorMessage(error) });
      return;
    }
    writePending(null);
    // A full navigation, so the server reads the session cookies just written.
    // The screen stays on "Signing in…" until it happens.
    window.location.assign(viaEntry(next));
  }

  // The same box on both steps: ticked while asking, or remembered at the last
  // moment before the code is typed. Below the field on the code step, because
  // the sixth digit signs in by itself.
  const rememberBox = (
    <div className="mt-5">
      <label className="inline-flex items-center gap-2 text-text text-[15px] cursor-pointer select-none">
        <input
          type="checkbox"
          name="remember"
          checked={state.remember}
          onChange={(e) => {
            dispatch({ type: "remember_changed", value: e.target.checked });
            if (state.step === "code" && state.sentAt !== null) {
              writePending({ email: state.email, sentAt: state.sentAt, remember: e.target.checked });
            }
          }}
          disabled={state.busy !== null}
          aria-describedby="remember-hint"
          className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed"
        />
        {COPY.remember}
      </label>
      <p id="remember-hint" className="mt-1 pl-6 text-muted text-[14px]">
        {COPY.rememberHint}
      </p>
    </div>
  );

  const errorLine = state.error ? (
    <p id="auth-error" aria-live="polite" className="mt-3 text-[15px] text-primary">
      {state.error}
    </p>
  ) : null;

  if (state.step === "code") {
    return (
      <div>
        <h2 className="mt-6 font-heading font-semibold text-text text-[24px] leading-[1.2] tracking-tight">
          {COPY.codeHeading}
        </h2>
        <p id="code-help" className="mt-3 text-muted text-[17px] leading-[1.6]">
          {COPY.codeSentTo} <span className="text-text break-all">{state.email}</span>.{" "}
          {COPY.codeHowLong}
        </p>

        <form
          noValidate
          aria-label={COPY.codeFormLabel}
          className="mt-8 w-full"
          onSubmit={(e) => {
            e.preventDefault();
            void verifyCode(state.code);
          }}
        >
          <div className="flex flex-col gap-2">
            <label htmlFor="code" className="text-[15px] font-medium text-text">
              {COPY.codeLabel}
            </label>
            <Input
              ref={codeRef}
              id="code"
              name="code"
              type="text"
              inputMode="numeric"
              pattern="[0-9]*"
              autoComplete="one-time-code"
              autoCapitalize="off"
              autoCorrect="off"
              spellCheck={false}
              enterKeyHint="done"
              value={state.code}
              onChange={(e) => {
                const code = normaliseCode(e.target.value);
                dispatch({ type: "code_changed", value: code });
                if (isCompleteCode(code) && code !== lastAutoTried.current) {
                  lastAutoTried.current = code;
                  void verifyCode(code);
                }
              }}
              readOnly={state.busy === "verifying"}
              invalid={state.error !== null}
              aria-invalid={state.error !== null}
              aria-describedby={state.error ? "auth-error code-help" : "code-help"}
              className="text-center font-mono text-[24px]! tracking-[0.35em]"
              required
            />
          </div>

          {errorLine}
          {rememberBox}
          {state.notice ? (
            <p role="status" aria-live="polite" className="mt-3 text-[15px] text-muted">
              {state.notice}
            </p>
          ) : null}

          <Button type="submit" fullWidth size="large" disabled={busy} className="mt-6">
            <span className="transition-opacity duration-150">
              {state.busy === "verifying" ? COPY.verifying : COPY.verify}
            </span>
          </Button>
        </form>

        <p className="mt-8 text-muted text-[15px]">
          {COPY.notArrived}{" "}
          {wait > 0 ? (
            resendWaitSentence(wait)
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void requestCode(state.email, true)}
              className="text-primary underline underline-offset-4 hover:no-underline cursor-pointer disabled:cursor-not-allowed"
            >
              {state.busy === "resending" ? COPY.resending : COPY.resend}
            </button>
          )}
        </p>
        <p className="mt-3 text-muted text-[15px]">
          <button
            type="button"
            disabled={busy}
            onClick={() => {
              writePending(null);
              dispatch({ type: "different_email" });
            }}
            className="text-primary underline underline-offset-4 hover:no-underline cursor-pointer disabled:cursor-not-allowed"
          >
            {COPY.differentEmail}
          </button>
        </p>
      </div>
    );
  }

  const switchHref = next ? `/sign-up?next=${encodeURIComponent(next)}` : "/sign-up";

  return (
    <div>
      <p className="text-muted text-[17px] leading-[1.55]">{COPY.intro}</p>
      <form
        noValidate
        aria-label={COPY.formLabel}
        className="mt-10 w-full"
        onSubmit={(e) => {
          e.preventDefault();
          const email = normaliseEmail(state.email);
          if (!email) {
            dispatch({ type: "failed", message: COPY.emailInvalid });
            return;
          }
          void requestCode(email, false);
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
            autoComplete="email"
            placeholder={COPY.emailPlaceholder}
            value={state.email}
            onChange={(e) => dispatch({ type: "email_changed", value: e.target.value })}
            disabled={busy}
            invalid={state.error !== null}
            aria-invalid={state.error !== null}
            aria-describedby={state.error ? "auth-error" : undefined}
            required
          />
        </div>

        {errorLine}
        {rememberBox}

        <Button type="submit" fullWidth size="large" disabled={busy} className="mt-6">
          <span className="transition-opacity duration-150">
            {state.busy === "sending" ? COPY.sending : COPY.send}
          </span>
        </Button>
      </form>

      <p className="mt-8 text-muted text-[15px]">
        {COPY.newHere}{" "}
        <Link
          href={switchHref}
          className="text-primary underline underline-offset-4 hover:no-underline"
        >
          {COPY.newHereAction}
        </Link>
      </p>
    </div>
  );
}
