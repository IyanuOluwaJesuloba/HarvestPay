import type { Metadata } from "next";
import { WalletContextProvider } from "@/components/WalletContextProvider";
import "./globals.css";

export const metadata: Metadata = {
  title: "HarvestPay | Solana Agricultural Escrow & Verified Sales History",
  description:
    "Escrow payments and verifiable on-chain sales history for Nigerian farmers, on Solana devnet.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="h-full antialiased">
      <body className="min-h-full flex flex-col bg-slate-50 text-slate-900">
        <WalletContextProvider>{children}</WalletContextProvider>
      </body>
    </html>
  );
}
