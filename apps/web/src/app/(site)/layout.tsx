import { MarketingFooter, MarketingHeader } from "@/components/marketing";

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="overflow-x-clip">
      <MarketingHeader />
      {children}
      <MarketingFooter />
    </div>
  );
}
