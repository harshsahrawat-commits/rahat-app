// The website's phone pages (lib/website-design.ts): shown at the website's own addresses when a phone asks,
// in a frame of their own. The laptop design keeps its layout in app/(marketing).
import PhoneSite from "@/components/marketing/phone/PhoneSite";
import "@/components/marketing/phone/phone.css";

export default function PhoneLayout({ children }: { children: React.ReactNode }) {
  return <PhoneSite>{children}</PhoneSite>;
}
