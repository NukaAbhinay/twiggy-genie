import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "./globals.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: "Twiggy Genie",
  description: "Order food by chatting with Genie. Diet, allergens and safety checks are enforced in code.",
};

export const viewport: Viewport = { width: "device-width", initialScale: 1, themeColor: "#FC8019" };

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" className={`${inter.variable} h-full antialiased`}>
      <body className="h-full bg-stone-50 text-stone-900">{children}</body>
    </html>
  );
}
