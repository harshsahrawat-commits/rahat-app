// Load the public canvas on the marketing routes. Its typefaces, Newsreader for
// headlines and Lexend for everything else, are loaded for every route by the
// root layout (app/fonts.ts), because the product uses them too.
import InkLoader from "@/components/marketing/InkLoader";
import MarketingSite from "@/components/marketing/MarketingSite";
import { formsRobotCheckSiteKey } from "@/lib/robot-check";
import "@/components/marketing/marketing.css";

export default function MarketingLayout({ children }: { children: React.ReactNode }) {
  // The waitlist's "I'm not a robot" check (#349). These pages are built ahead,
  // so a new key reaches them with the next deployment, as every variable does.
  // The first-visit loader comes first, so its script runs before anything else on the page is shown (#362).
  return <>
    <InkLoader />
    <MarketingSite robotCheckSiteKey={formsRobotCheckSiteKey()}>{children}</MarketingSite>
  </>;
}
