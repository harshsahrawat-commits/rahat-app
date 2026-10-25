// The website's phone pages (lib/website-design.ts): shown at the website's own addresses when a phone asks,
// in a frame of their own. The laptop design keeps its layout in app/(marketing).
import type { Viewport } from "next";
import PhoneSite from "@/components/marketing/phone/PhoneSite";
import { preloadPaper } from "@/components/marketing/paper";
import { formsRobotCheckSiteKey } from "@/lib/robot-check";
import "@/components/marketing/phone/phone.css";

// An iPhone reports the space under its home indicator (env(safe-area-inset-bottom), which keeps the bottom bar
// clear of it) only to a page that covers the whole screen. Only the phone pages ask for that; the root layout's
// width and scale still apply, since a layout's viewport overrides only the fields it names.
export const viewport: Viewport = { viewportFit: "cover" };

export default function PhoneLayout({ children }: { children: React.ReactNode }) {
  // The paper is asked for at once, as on the laptop design (#362); phones get no first-visit loader, having no
  // drawings to wait for.
  preloadPaper();
  // The waitlist's "I'm not a robot" check (#349), as on the laptop design.
  return <PhoneSite robotCheckSiteKey={formsRobotCheckSiteKey()}>{children}</PhoneSite>;
}
