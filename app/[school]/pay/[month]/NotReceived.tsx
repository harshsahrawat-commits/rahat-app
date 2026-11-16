"use client";

/**
 * "I have not received it", under the person's own payslip for a month
 * (docs/pay.md, "I have not received it"; the owner's decision 4a of 15
 * November 2026). Pressing it asks whom it would reach (whomToAskAboutPay,
 * app/actions/pay-ask.ts) and shows that name before anything is sent, with
 * room to add a line; Send hands it to sayPayNotReceived, which sends it to
 * that person as something to do in Messages. On success the conversation
 * opens by a plain page load (a router.push could stall, #252), saying whom
 * it went to (?sent=1), as the New message form does.
 *
 * The request key is made once per person it goes to and kept while the page
 * is open (through Cancel too), so a second press, or a retry after an answer
 * that never came, sends one request. When whoever looks after salaries
 * changed after the name was shown, nothing is sent: the new name takes its
 * place, with a new key, and Send goes again.
 */

import { useRef, useState, useTransition } from "react";
import Button from "@/components/ui/Button";
import { FormMessage, TextAreaField } from "@/app/[school]/admin/ui/fields";
import { sayPayNotReceived, whomToAskAboutPay, type PayContact } from "@/app/actions/pay-ask";
import { PROSE } from "@/lib/page-frame";
import { PAY_WORDS } from "@/lib/pay/words";

const words = PAY_WORDS.notReceived;

type Step = { at: "closed" } | { at: "nobody" } | { at: "ready"; contact: PayContact };

export default function NotReceived({ school, month }: { school: string; month: string }) {
  const [step, setStep] = useState<Step>({ at: "closed" });
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [pending, startTransition] = useTransition();
  // The key for the person it goes to; a different person is a different request.
  const key = useRef<{ staffId: string; key: string } | null>(null);
  const keyFor = (staffId: string) => {
    if (key.current?.staffId !== staffId) key.current = { staffId, key: crypto.randomUUID() };
    return key.current.key;
  };

  function open() {
    setError(null);
    startTransition(async () => {
      try {
        const found = await whomToAskAboutPay(school, month);
        if (!found.ok) {
          setError(found.error);
          return;
        }
        setStep(found.contact ? { at: "ready", contact: found.contact } : { at: "nobody" });
      } catch {
        setError(words.loadFailed);
      }
    });
  }

  function send(contact: PayContact) {
    setError(null);
    const requestKey = keyFor(contact.staffId);
    startTransition(async () => {
      try {
        const result = await sayPayNotReceived(school, month, requestKey, contact.staffId, note);
        if (result.ok) {
          window.location.assign(`/${school}/messages/${encodeURIComponent(result.requestId)}?sent=1`);
          return;
        }
        // Someone else looks after salaries now: their name, and Send again.
        if (result.contact) setStep({ at: "ready", contact: result.contact });
        setError(result.error);
      } catch {
        // The answer never came: the same key on the next press sends at most one request.
        setError(words.tryAgain);
      }
    });
  }

  const close = () => {
    setStep({ at: "closed" });
    setError(null);
  };

  return (
    <section aria-labelledby="not-received" className="mt-10 border-t border-border pt-8">
      <h2 id="not-received" className="text-[22px] font-semibold leading-[1.25] text-text">
        {words.heading}
      </h2>
      <p className={`mt-2 text-[15px] leading-[1.55] text-muted ${PROSE}`}>{words.hint}</p>

      {step.at === "closed" ? (
        <div className="mt-4">
          <Button type="button" variant="secondary" busy={pending} onClick={open}>
            {pending ? words.finding : words.button}
          </Button>
        </div>
      ) : step.at === "nobody" ? (
        <div className="mt-4 flex flex-col items-start gap-4">
          <p role="status" className={`text-[18px] leading-[1.55] text-text ${PROSE}`}>
            {words.nobody}
          </p>
          <Button type="button" variant="secondary" onClick={close}>
            {words.close}
          </Button>
        </div>
      ) : (
        <form
          className="mt-4 flex flex-col gap-5"
          onSubmit={(e) => {
            e.preventDefault();
            send(step.contact);
          }}
        >
          <p className={`text-[18px] leading-[1.55] text-text ${PROSE}`}>{words.goesTo(step.contact.name)}</p>
          <TextAreaField
            id="not-received-note"
            label={words.noteLabel}
            hint={words.noteHint}
            rows={3}
            maxLength={1500}
            value={note}
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="flex flex-wrap items-center gap-3">
            <Button type="submit" busy={pending}>
              {pending ? words.sending : words.send}
            </Button>
            {/* Not while sending: a request already on its way can't be called back. */}
            <Button type="button" variant="secondary" disabled={pending} onClick={close}>
              {words.cancel}
            </Button>
          </div>
        </form>
      )}
      <div className="mt-3">
        <FormMessage error={error} />
      </div>
    </section>
  );
}
