"use client";

// The Rahat team's second step after its password (app/sign-in/team/code;
// #1003, Harsh, 21 December 2026): the six-digit code from an authenticator
// app. It talks to Supabase and renders; what it asks for and what it says are
// decided in ./team-code. The first time, it adds the app (a QR code to scan
// once); every time after, it checks the code, which moves the sign-in to the
// second level (aal2).

import { useEffect, useRef, useState } from "react";
import Button from "@/components/ui/Button";
import Input from "@/components/ui/Input";
import { createClient } from "@/lib/supabase/client";
import { viaEntry } from "@/lib/redirects";
import { codeErrorMessage, codeProblem, stepFor, TEAM_CODE_COPY as COPY } from "./team-code";

type Ready = { step: "code"; factorId: string } | { step: "set_up"; factorId: string; qr: string; key: string };

export default function TeamCodeForm({ next }: { next?: string }) {
  const [ready, setReady] = useState<Ready | null>(null);
  const [setUpFailed, setSetUpFailed] = useState(false);
  const [code, setCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const codeRef = useRef<HTMLInputElement>(null);

  // Find out what to ask for: the code, or the QR code to set the app up.
  useEffect(() => {
    let gone = false;
    (async () => {
      const supabase = createClient();
      const level = await supabase.auth.mfa.getAuthenticatorAssuranceLevel();
      // Already past this step (a reload after signing in): on to Rahat.
      if (level.data?.currentLevel === "aal2") {
        window.location.assign(viaEntry(next));
        return;
      }
      const listed = await supabase.auth.mfa.listFactors();
      if (listed.error) {
        if (!gone) setSetUpFailed(true);
        return;
      }
      const step = stepFor(listed.data.all);
      if (step.step === "code") {
        if (!gone) setReady(step);
        return;
      }
      // A set-up left half done is started again: Supabase allows removing an
      // app that never had a code typed, and refuses a second one by the same name.
      for (const id of step.unfinished) await supabase.auth.mfa.unenroll({ factorId: id });
      const added = await supabase.auth.mfa.enroll({ factorType: "totp", friendlyName: "Rahat" });
      if (gone) return;
      if (added.error) {
        setSetUpFailed(true);
        return;
      }
      setReady({ step: "set_up", factorId: added.data.id, qr: added.data.totp.qr_code, key: added.data.totp.secret });
    })();
    return () => {
      gone = true;
    };
  }, [next]);

  // An error is read, then answered in the field.
  useEffect(() => {
    if (error) codeRef.current?.focus();
  }, [error]);

  async function check() {
    if (busy || !ready) return;
    const checked = codeProblem(code);
    if ("problem" in checked) {
      setError(checked.problem);
      return;
    }
    setBusy(true);
    setError(null);
    const { error: refused } = await createClient().auth.mfa.challengeAndVerify({
      factorId: ready.factorId,
      code: checked.code,
    });
    if (refused) {
      setCode("");
      setError(codeErrorMessage(refused));
      setBusy(false);
      return;
    }
    // A full navigation, so the server reads the second-level session cookies.
    window.location.assign(viaEntry(next));
  }

  if (setUpFailed) {
    return <p className="text-[15px] text-primary-hover">{COPY.setUpFailed}</p>;
  }
  if (!ready) {
    return <p className="text-muted text-[18px] leading-[1.55]">{COPY.preparing}</p>;
  }

  return (
    <div>
      <p className="text-muted text-[18px] leading-[1.55]">{ready.step === "code" ? COPY.codeIntro : COPY.setUpIntro}</p>
      {ready.step === "set_up" ? (
        <div className="mt-6">
          {/* Supabase gives the QR code as an SVG data address: a plain img shows it. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={ready.qr} alt={COPY.qrAlt} width={200} height={200} className="rounded-lg bg-white p-2" />
          <p className="mt-4 text-muted text-[15px]">{COPY.setUpKeyLead}</p>
          <p className="mt-1 font-mono text-text text-[15px] break-all select-all">{ready.key}</p>
        </div>
      ) : null}
      <form
        noValidate
        aria-label={COPY.formLabel}
        className="mt-8 w-full"
        onSubmit={(e) => {
          e.preventDefault();
          void check();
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
            inputMode="numeric"
            autoComplete="one-time-code"
            autoFocus
            value={code}
            onChange={(e) => setCode(e.target.value)}
            disabled={busy}
            invalid={error !== null}
            aria-invalid={error !== null}
            aria-describedby={error ? "auth-error" : undefined}
            required
          />
        </div>
        {error ? (
          <p id="auth-error" aria-live="polite" className="mt-3 text-[15px] text-primary-hover">
            {error}
          </p>
        ) : null}
        <Button type="submit" fullWidth size="large" disabled={busy} className="mt-6">
          <span className="transition-opacity duration-150">{busy ? COPY.signingIn : COPY.signIn}</span>
        </Button>
      </form>
    </div>
  );
}
