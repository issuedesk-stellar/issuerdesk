import type { Metadata, Viewport } from "next";
import type { ReactNode } from "react";

import { Footer, Header } from "@/components/site";
import { IssuerKeyProvider } from "@/lib/issuer-key";
import { WalletProvider } from "@/lib/wallet";

import "./globals.css";

export const metadata: Metadata = {
  title: { default: "IssuerDesk", template: "%s · IssuerDesk" },
  description: "Deploy and manage SEP-57 regulated tokens on Stellar testnet, and see why a transfer would be refused.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1 };

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <a href="#main" className="sr-only focus:not-sr-only focus:absolute focus:left-2 focus:top-2 focus:z-50 focus:rounded focus:bg-white focus:p-2">
          Skip to content
        </a>
        <WalletProvider>
          <IssuerKeyProvider>
          <Header />
          <main id="main" className="mx-auto max-w-6xl px-4 py-6">
            {children}
          </main>
          <Footer />
          </IssuerKeyProvider>
        </WalletProvider>
      </body>
    </html>
  );
}
