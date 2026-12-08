import type { Metadata } from "next";
import { Geist, Geist_Mono } from "next/font/google";
import "./globals.css";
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
    <html lang="en" className={`${geistSans.variable} ${geistMono.variable} h-full overflow-x-clip antialiased`}>
      <body className="min-h-full bg-[#1a1a1a] text-[#f5f5f6]">
        <WalletProviders>{children}</WalletProviders>
      </body>
    </html>
  );
}
