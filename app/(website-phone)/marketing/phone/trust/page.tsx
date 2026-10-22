// The phone design of Trust & data, shown at /trust when a phone asks (lib/website-design.ts).
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import PhoneTrust from "@/components/marketing/phone/PhoneTrust";

export const metadata: Metadata = WEBSITE_METADATA.trust;

export default function Page() {
  return <PhoneTrust />;
}
