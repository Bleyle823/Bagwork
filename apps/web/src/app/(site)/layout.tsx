import { MarketingFooter, MarketingHeader } from "@/components/marketing";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      <MarketingHeader />
      {children}
      <MarketingFooter />
    </>
  );
}
