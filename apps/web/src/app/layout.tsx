import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import Script from "next/script";
import "./globals.css";
import { ThemeProvider } from "@/components/theme";
import { WalletProviders } from "@/components/trade/wallet-providers";

const geistSans = Geist({
  variable: "--font-geist-sans",
  subsets: ["latin"],
});

const geistMono = Geist_Mono({
  variable: "--font-geist-mono",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Bagwork — prediction markets on Solana",
  description: "Trade what happens next. Single markets and combos, settled by Bagwork programs on Solana.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning className={`${geistSans.variable} ${geistMono.variable} h-full overflow-x-clip antialiased`}>
      <body className="min-h-full bg-bg text-ink">
        <Script
          id="bagwork-theme"
          strategy="beforeInteractive"
          dangerouslySetInnerHTML={{
            __html: `(function(){try{if(localStorage.getItem("bagwork-theme")==="dark")document.documentElement.classList.add("dark")}catch(e){}})();`,
          }}
        />
        <ThemeProvider>
          <WalletProviders>{children}</WalletProviders>
        </ThemeProvider>
      </body>
    </html>
  );
}
