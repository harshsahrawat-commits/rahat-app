"use client";

import { useActionState, useState } from "react";
import type { PayWaysAnswer } from "@/app/actions/fees-ways";
import Button from "@/components/ui/Button";
import { TextField, WIDTH } from "@/app/[school]/admin/ui/fields";
import { useRedrawNudge } from "@/app/[school]/admin/ui/useRedrawNudge";
import { readQrPicture } from "@/lib/fees/read-qr";
import { upiPayeeFrom } from "@/lib/fees/upi";
import { FEES_WAYS_WORDS as words } from "@/lib/fees/words";

export type PayWaysValues = {
  upiOn: boolean;
  upiId: string;
  upiName: string;
  merchantCode: string;
  bankOn: boolean;
  holder: string;
  account: string;
  ifsc: string;
  bankName: string;
};

const CHECK =
  "h-4 w-4 shrink-0 accent-primary focus-visible:outline-2 focus-visible:outline-primary focus-visible:outline-offset-2";

/**
 * The two ways to pay, each switched on or off with its details. Picking the
 * school's QR picture fills the UPI ID, name and merchant code from it
 * (lib/fees/read-qr.ts, in the browser; nothing is uploaded), and they stay
 * editable, so a code Rahat can't read is typed instead. One plain form:
 * Save sends everything to saveFeePayWays(), and the page redraws with the
 * change in its Changes list.
 */
export default function PayWaysForm({
  action,
  values,
}: {
  action: (before: PayWaysAnswer, form: FormData) => Promise<PayWaysAnswer>;
  values: PayWaysValues;
}) {
  // The save answers, then the page redraws with the change in the list
  // below; that redraw can stick in Next.js 15.5 (#252), so it is nudged
  // once the save has answered (useRedrawNudge; review of #1555).
  const [answered, setAnswered] = useState(false);
  const [answer, save, saving] = useActionState(async (before: PayWaysAnswer, form: FormData) => {
    setAnswered(false);
    const next = await action(before, form);
    setAnswered(true);
    return next;
  }, { error: null, saved: false });
  useRedrawNudge(saving, answered);
  const [upiOn, setUpiOn] = useState(values.upiOn);
  const [bankOn, setBankOn] = useState(values.bankOn);
  const [upiId, setUpiId] = useState(values.upiId);
  const [upiName, setUpiName] = useState(values.upiName);
  const [merchantCode, setMerchantCode] = useState(values.merchantCode);
  // Every field is held here, so a refused Save leaves what was typed in place.
  const [holder, setHolder] = useState(values.holder);
  const [account, setAccount] = useState(values.account);
  const [ifsc, setIfsc] = useState(values.ifsc);
  const [bankName, setBankName] = useState(values.bankName);
  const [reading, setReading] = useState<"idle" | "reading" | "read" | "unreadable" | "not_upi">("idle");

  async function readPicture(file: File | undefined) {
    if (!file) return;
    setReading("reading");
    const found = await readQrPicture(file).catch(() => null);
    if (!found) return setReading("unreadable");
    const payee = upiPayeeFrom(found);
    if (!payee) return setReading("not_upi");
    setUpiId(payee.upiId);
    if (payee.name) setUpiName(payee.name);
    setMerchantCode(payee.merchantCode ?? "");
    setUpiOn(true);
    setReading("read");
  }

  const readWords =
    reading === "reading" ? words.reading : reading === "read" ? words.read : reading === "unreadable" ? words.unreadable : reading === "not_upi" ? words.notUpi : "";

  return (
    <form action={save} className="mt-8 flex max-w-[860px] flex-col gap-8">
      <fieldset className="rounded-xl border border-border bg-surface px-6 py-6">
        <legend className="px-2 font-heading font-semibold text-text text-[22px]">{words.upi}</legend>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[16px] text-text">
          <input type="checkbox" name="upi_on" checked={upiOn} onChange={(e) => setUpiOn(e.target.checked)} className={CHECK} />
          {words.upiOn}
        </label>
        <div className="mt-4 flex flex-col gap-1.5">
          <label htmlFor="upi-qr" className="text-[15px] font-medium text-text">
            {words.qr}
          </label>
          <p id="upi-qr-hint" className="text-[15px] leading-[1.5] text-muted">
            {words.qrHint}
          </p>
          <input
            id="upi-qr"
            type="file"
            accept="image/*"
            aria-describedby="upi-qr-hint upi-qr-read"
            onChange={(e) => void readPicture(e.target.files?.[0])}
            className="text-[15px] text-text file:mr-4 file:min-h-[44px] file:cursor-pointer file:rounded-md file:border file:border-edge file:bg-bg file:px-4 file:py-2 file:text-[15px] file:font-medium file:text-text"
          />
          <p id="upi-qr-read" role="status" className={`text-[15px] ${reading === "unreadable" || reading === "not_upi" ? "text-error" : "text-muted"}`}>
            {readWords}
          </p>
        </div>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-4">
          <TextField id="upi-id" name="upi_id" label={words.upiId} hint={words.upiIdHint} value={upiId} onChange={(e) => setUpiId(e.target.value)} maxLength={330} autoComplete="off" width={WIDTH.name} />
          <TextField id="upi-name" name="upi_name" label={words.upiName} hint={words.upiNameHint} value={upiName} onChange={(e) => setUpiName(e.target.value)} maxLength={100} autoComplete="off" width={WIDTH.name} />
          <TextField
            id="upi-code"
            name="upi_merchant_code"
            label={words.merchantCode}
            hint={words.merchantCodeHint}
            optional={words.optional}
            value={merchantCode}
            onChange={(e) => setMerchantCode(e.target.value)}
            maxLength={4}
            inputMode="numeric"
            autoComplete="off"
            width={WIDTH.short}
          />
        </div>
      </fieldset>

      <fieldset className="rounded-xl border border-border bg-surface px-6 py-6">
        <legend className="px-2 font-heading font-semibold text-text text-[22px]">{words.bank}</legend>
        <label className="flex min-h-[44px] cursor-pointer items-center gap-3 text-[16px] text-text">
          <input type="checkbox" name="bank_on" checked={bankOn} onChange={(e) => setBankOn(e.target.checked)} className={CHECK} />
          {words.bankOn}
        </label>
        <div className="mt-4 flex flex-wrap gap-x-6 gap-y-4">
          <TextField id="bank-holder" name="bank_holder" label={words.holder} value={holder} onChange={(e) => setHolder(e.target.value)} maxLength={100} autoComplete="off" width={WIDTH.name} />
          {/* Room for the spaces a pasted number carries ("5010 0123 4567 8901"): the database drops them and checks 9 to 18 digits. */}
          <TextField id="bank-account" name="bank_account" label={words.account} value={account} onChange={(e) => setAccount(e.target.value)} maxLength={40} inputMode="numeric" autoComplete="off" width={WIDTH.name} />
          <TextField id="bank-ifsc" name="bank_ifsc" label={words.ifsc} value={ifsc} onChange={(e) => setIfsc(e.target.value)} maxLength={11} autoComplete="off" width={WIDTH.short} />
          <TextField id="bank-name" name="bank_name" label={words.bankName} optional={words.optional} value={bankName} onChange={(e) => setBankName(e.target.value)} maxLength={100} autoComplete="off" width={WIDTH.name} />
        </div>
      </fieldset>

      <div className="flex flex-col gap-3">
        {answer.error ? (
          <p role="alert" className="text-[16px] text-error">
            {answer.error}
          </p>
        ) : null}
        <p role="status" className={answer.saved && !saving ? "text-[16px] text-text" : "sr-only"}>
          {answer.saved && !saving ? words.saved : ""}
        </p>
        <div>
          <Button type="submit" busy={saving}>
            {words.save}
          </Button>
        </div>
      </div>
    </form>
  );
}
