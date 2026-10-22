// The phone design of Our Journey, shown at /our-journey when a phone asks (lib/website-design.ts).
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import PhoneJourney from "@/components/marketing/phone/PhoneJourney";

export const metadata: Metadata = WEBSITE_METADATA.journey;

export default function Page() {
  return <PhoneJourney />;
}
