// The phone design of Meet Rahat, shown at /meet-rahat when a phone asks (lib/website-design.ts).
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import PhoneMeet from "@/components/marketing/phone/PhoneMeet";

export const metadata: Metadata = WEBSITE_METADATA.meet;

export default function Page() {
  return <PhoneMeet />;
}
