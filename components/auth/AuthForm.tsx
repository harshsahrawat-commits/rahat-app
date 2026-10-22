"use client";

import { useEffect, useReducer, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import RobotCheck, { type RobotCheckHandle } from "./RobotCheck";
import { createClient, rememberNextSignIn } from "@/lib/supabase/client";
import { viaEntry } from "@/lib/redirects";
import {
  PENDING_STORAGE_KEY,
  SIGN_IN_COPY as COPY,
  answeredAsSent,
  displayIdentifier,
  initialChannel,
  initialState,
  isCompleteCode,
  normaliseCode,
  normaliseIdentifier,
  parsePending,
  reduce,
  resendWaitSeconds,
  resendWaitSentence,
  sendErrorMessage,
  serialisePending,
  verifyErrorMessage,
  type Channel,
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
 * Sign in with a six-digit code: ask for it with an email (school staff) or a
 * mobile number (parents, where `phoneSignIn` is on), then type it here. This
 * component talks to Supabase, holds the state, and renders; what happens next
 * and what the screen says are decided in ./sign-in-flow.
 */
export default function AuthForm({
  next,
  initialError,
  phoneSignIn = false,
  robotCheckSiteKey = null,
}: {
  next?: string;
  initialError: string | null;
  /** Offer parents' phone sign-in. Decided on the server (lib/feature-flags.ts). */
  phoneSignIn?: boolean;
  /**
   * The Cloudflare Turnstile site key, from the server (lib/feature-flags.ts).
   * Without one there is no robot check and no token, exactly as before it.
   */
  robotCheckSiteKey?: string | null;
}) {
  const [state, dispatch] = useReducer(reduce, null, () =>
    initialState(initialError, initialChannel(next, phoneSignIn)),
  );
  // Only drives the "ask again in N seconds" countdown. 0 until the first tick.
  const [now, setNow] = useState(0);
  const identifierRef = useRef<HTMLInputElement>(null);
  const codeRef = useRef<HTMLInputElement>(null);
  // The field signs in by itself on the sixth digit and the button does the same
  // on a press. The lock stops the two racing; the last-tried code stops the
  // field re-sending a code Supabase has just refused.
  const verifying = useRef(false);
  const lastAutoTried = useRef("");
  // The robot check shown on the current step; each step has its own.
  const robotCheck = useRef<RobotCheckHandle>(null);

  // Coming back after the phone reloaded the tab: return to the code step. Never
  // when the page was opened with an error to read.
  useEffect(() => {
    if (initialError) return;
    const pending = readPending();
    // A pending phone code is ignored where phone sign-in is not offered.
    if (pending && (pending.channel === "email" || phoneSignIn)) dispatch({ type: "restored", pending });
  }, [initialError, phoneSignIn]);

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
  // sent again), back to the first field when they ask to change it. These run
  // after React has rendered, so the field is there and enabled; a timer set
  // from the handler fired before the render and the focus was lost.
  const previousStep = useRef(state.step);
  useEffect(() => {
    if (state.step === "code") codeRef.current?.focus();
    else if (previousStep.current === "code") identifierRef.current?.focus();
    previousStep.current = state.step;
  }, [state.step, state.sentAt]);

  // An error is read, then answered in the field it is about.
  useEffect(() => {
    if (!state.error) return;
    (state.step === "code" ? codeRef : identifierRef).current?.focus();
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

  async function requestCode(channel: Channel, identifier: string, resend: boolean) {
    dispatch({ type: resend ? "resend_started" : "send_started" });
    // With the robot check on, Supabase refuses a request without a fresh token
    // from it, the first code and every new one alike. Without a site key there
    // is no check and no token, and Supabase must not be asking for one either
    // (docs/operations.md, "The robot check on sign-in", says in what order).
    let captchaToken: string | undefined;
    if (robotCheckSiteKey) {
      try {
        captchaToken = await robotCheck.current?.takeToken();
      } catch {
        dispatch({ type: "failed", message: COPY.robotCheckFailed });
        return;
      }
    }
    const supabase = createClient();
    // An unknown email or number is refused instead of silently signed up — a
    // typo never quietly makes a junk account. Accounts are made by the school.
    const shouldCreateUser = false;
    // No email Rahat sends carries a link any more. A sign-in email sent before
    // the hosted templates were changed still does, and it only keeps working
    // while the destination is sent along.
    const emailRedirectTo = `${window.location.origin}/auth/callback${next ? `?next=${encodeURIComponent(next)}` : ""}`;
    const { error } =
      channel === "sms"
        ? await supabase.auth.signInWithOtp({ phone: identifier, options: { shouldCreateUser, captchaToken } })
        : await supabase.auth.signInWithOtp({
            email: identifier,
            options: { emailRedirectTo, shouldCreateUser, captchaToken },
          });
    // An address with no account, or one never confirmed, is answered as a code
    // sent, so the page never tells a stranger which addresses have one (#352).
    if (error && !answeredAsSent(error)) {
      dispatch({ type: "failed", message: sendErrorMessage(error) });
      return;
    }
    const at = Date.now();
    writePending({ channel, identifier, sentAt: at, remember: state.remember });
    lastAutoTried.current = "";
    dispatch(resend ? { type: "code_resent", at } : { type: "code_sent", identifier, at });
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
    const { error } =
      state.channel === "sms"
        ? await supabase.auth.verifyOtp({ phone: state.identifier, token: code, type: "sms" })
        : await supabase.auth.verifyOtp({ email: state.identifier, token: code, type: "email" });
    if (error) {
      rememberNextSignIn(undefined);
      verifying.current = false;
      dispatch({ type: "failed", message: verifyErrorMessage(error, state.channel) });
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
              writePending({
                channel: state.channel,
                identifier: state.identifier,
                sentAt: state.sentAt,
                remember: e.target.checked,
              });
            }
          }}
          disabled={state.busy !== null}
          aria-describedby="remember-hint"
          className="h-4 w-4 cursor-pointer accent-primary disabled:cursor-not-allowed"
        />
        {COPY.remember}
      </label>
      <p id="remember-hint" className="mt-1 pl-6 text-muted text-[15px]">
        {COPY.rememberHint}
      </p>
    </div>
  );

  const errorLine = state.error ? (
    // The darker wine: the everyday one is below the contrast line for text
    // this size on the pink page (issue #120).
    <p id="auth-error" aria-live="polite" className="mt-3 text-[15px] text-primary-hover">
      {state.error}
    </p>
  ) : null;

  if (state.step === "code") {
    return (
      <div>
        <h2 className="mt-6 font-heading font-semibold text-text text-[26px] leading-[1.2] tracking-tight">
          {COPY.codeHeading}
        </h2>
        <p id="code-help" className="mt-3 text-muted text-[18px] leading-[1.6]">
          {COPY.codeSentIf}{" "}
          {/* One unit: the address moves to the next line whole, and only one longer than a line is split. */}
          <span className="inline-block max-w-full wrap-anywhere text-text">{displayIdentifier(state.channel, state.identifier)}</span>{" "}
          {COPY.codeSentIfAccount} {COPY[state.channel].howLong}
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
              className="text-center tabular-nums text-[26px]! tracking-[0.35em]"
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

        <p className="mt-8 text-muted text-[15px]">{COPY[state.channel].notArrived}</p>
        {robotCheckSiteKey ? <RobotCheck ref={robotCheck} siteKey={robotCheckSiteKey} onDemand /> : null}
        <p className="mt-3 text-muted text-[15px]">
          {wait > 0 ? (
            resendWaitSentence(wait)
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => void requestCode(state.channel, state.identifier, true)}
              className="text-primary-hover underline underline-offset-4 hover:no-underline cursor-pointer disabled:cursor-not-allowed"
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
              dispatch({ type: "different_identifier" });
            }}
            className="text-primary-hover underline underline-offset-4 hover:no-underline cursor-pointer disabled:cursor-not-allowed"
          >
            {COPY[state.channel].different}
          </button>
        </p>
      </div>
    );
  }

  const field = COPY[state.channel];
  const isPhone = state.channel === "sms";

  return (
    <div>
      <p className="text-muted text-[18px] leading-[1.55]">
        {state.channel === "email" && phoneSignIn ? COPY.email.introStaff : field.intro}
      </p>
      <form
        noValidate
        aria-label={COPY.formLabel}
        className="mt-10 w-full"
        onSubmit={(e) => {
          e.preventDefault();
          const identifier = normaliseIdentifier(state.channel, state.identifier);
          if (!identifier) {
            dispatch({ type: "failed", message: field.invalid });
            return;
          }
          void requestCode(state.channel, identifier, false);
        }}
      >
        {phoneSignIn ? (
          // Staff sign in with an email, parents with a mobile number. Shown only
          // where phone sign-in is switched on; otherwise staff and parents both
          // sign in by email, and the page does not mention a capability it does
          // not have.
          <fieldset className="mb-6" disabled={busy}>
            <legend className="text-[15px] font-medium text-text">{COPY.whoLabel}</legend>
            <div className="mt-2 grid grid-cols-2 gap-2">
              {(
                [
                  ["email", COPY.whoStaff],
                  ["sms", COPY.whoParent],
                ] as const
              ).map(([value, label]) => (
                <label
                  key={value}
                  className={`flex items-center justify-center min-h-[44px] rounded-md border px-3 text-[15px] font-medium cursor-pointer select-none transition-colors has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-primary has-[:focus-visible]:outline-offset-2 ${
                    state.channel === value
                      ? "border-primary bg-surface text-text"
                      : "border-border text-muted hover:border-edge"
                  }`}
                >
                  <input
                    type="radio"
                    name="who"
                    value={value}
                    checked={state.channel === value}
                    onChange={() => dispatch({ type: "channel_changed", value })}
                    className="sr-only"
                  />
                  {label}
                </label>
              ))}
            </div>
          </fieldset>
        ) : null}

        <div className="flex flex-col gap-2">
          <label htmlFor={isPhone ? "phone" : "email"} className="text-[15px] font-medium text-text">
            {field.label}
          </label>
          <Input
            // A new field, not the old one with new attributes: the browser's
            // autofill and the phone's keyboard are chosen when a field appears.
            key={state.channel}
            ref={identifierRef}
            id={isPhone ? "phone" : "email"}
            name={isPhone ? "phone" : "email"}
            type={isPhone ? "tel" : "email"}
            inputMode={isPhone ? "tel" : "email"}
            autoComplete={isPhone ? "tel-national" : "email"}
            placeholder={field.placeholder}
            value={state.identifier}
            onChange={(e) => dispatch({ type: "identifier_changed", value: e.target.value })}
            disabled={busy}
            invalid={state.error !== null}
            aria-invalid={state.error !== null}
            aria-describedby={state.error ? "auth-error" : undefined}
            required
          />
        </div>

        {errorLine}
        {rememberBox}
        {robotCheckSiteKey ? <RobotCheck ref={robotCheck} siteKey={robotCheckSiteKey} /> : null}

        <Button type="submit" fullWidth size="large" disabled={busy} className="mt-6">
          <span className="transition-opacity duration-150">
            {state.busy === "sending" ? COPY.sending : COPY.send}
          </span>
        </Button>
      </form>
    </div>
  );
}
