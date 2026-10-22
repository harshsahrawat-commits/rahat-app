// The phone design of Why Rahat, shown at / when a phone asks (lib/website-design.ts).
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import PhoneHome from "@/components/marketing/phone/PhoneHome";

export const metadata: Metadata = WEBSITE_METADATA.home;

export default function Page() {
  return <PhoneHome />;
}
