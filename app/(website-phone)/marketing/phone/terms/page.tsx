// The phone design of Terms, shown at /terms when a phone asks (lib/website-design.ts).
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import PhoneTerms from "@/components/marketing/phone/PhoneTerms";

export const metadata: Metadata = WEBSITE_METADATA.terms;

export default function Page() {
  return <PhoneTerms />;
}
