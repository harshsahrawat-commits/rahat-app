// The phone design of Privacy, shown at /privacy when a phone asks (lib/website-design.ts).
import type { Metadata } from "next";
import { WEBSITE_METADATA } from "@/components/marketing/page-metadata";
import PhonePrivacy from "@/components/marketing/phone/PhonePrivacy";

export const metadata: Metadata = WEBSITE_METADATA.privacy;

export default function Page() {
  return <PhonePrivacy />;
}
