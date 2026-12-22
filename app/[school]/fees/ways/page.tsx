import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { saveFeePayWays } from "@/app/actions/fees-ways";
import { PAGE_GUTTER, PROSE } from "@/lib/page-frame";
import { feesForPage } from "@/lib/fees/reads";
import { FEES_WAYS_WORDS as words } from "@/lib/fees/words";
import PayWaysForm, { type PayWaysValues } from "./PayWaysForm";

// Online payments (docs/fees.md, part 7): whoever keeps fees sets whether
// families may pay the school directly from Rahat, by UPI (the UPI ID and
// name read from the school's own QR picture) or by bank transfer (the
// account), through fees_set_pay_ways(). With neither on, families see no
// "Pay" (check 8). Only for whoever keeps fees, and the admin
// (feesForPage()); the rest find it not there.
export const metadata: Metadata = { title: `${words.title} — Rahat` };

export default async function FeeWaysPage({ params }: { params: Promise<{ school: string }> }) {
  const { school } = await params;
  const actor = await feesForPage(school);
  if (!actor) notFound();
  const { data, error: readError } = await actor.supabase.rpc("fees_pay_ways", { s: actor.schoolId });
  if (readError) throw new Error(`Couldn't read the ways to pay: ${readError.message}`);
  const row = data?.[0];
  const values: PayWaysValues = {
    upiOn: row?.upi_on ?? false,
    upiId: row?.upi_id ?? "",
    upiName: row?.upi_name ?? "",
    merchantCode: row?.upi_merchant_code ?? "",
    bankOn: row?.bank_on ?? false,
    holder: row?.bank_holder ?? "",
    account: row?.bank_account ?? "",
    ifsc: row?.bank_ifsc ?? "",
    bankName: row?.bank_name ?? "",
  };

  return (
    <div className={`${PAGE_GUTTER} py-8 sm:py-12`}>
      <p>
        <a href={`/${school}/fees`} className="text-[15px] text-muted underline underline-offset-4 decoration-muted/40 hover:text-text">
          ← {words.back}
        </a>
      </p>
      <h1 className="mt-3 font-heading font-semibold text-text text-[32px] leading-[1.15]">{words.title}</h1>
      <p className={`mt-3 text-muted text-[18px] leading-[1.55] ${PROSE}`}>{words.intro}</p>
      <PayWaysForm action={saveFeePayWays.bind(null, school)} values={values} />
    </div>
  );
}
