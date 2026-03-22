import type { Metadata } from "next";
import { Outfit } from "next/font/google";
import "./globals.css";

const outfit = Outfit({
  variable: "--font-outfit",
  subsets: ["latin"],
});

export const metadata: Metadata = {
  title: "Softora Queue",
  description: "FiveM Queue Portal",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className={`${outfit.variable} antialiased min-h-screen relative font-sans`}>
        {/* Subtle background glow */}
        <div className="pointer-events-none fixed inset-0 flex justify-center z-[-1]">
          <div className="h-[50rem] w-[50rem] opacity-[0.15] bg-[radial-gradient(circle_at_center,rgba(255,255,255,0.8),transparent_60%)]" />
        </div>
        {children}
      </body>
    </html>
  );
}
