import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CreatorKit — Instagram AI Deal & Reply Agent",
  description:
    "Hybrid AI agent that automates Instagram DM qualification and negotiates brand deals & collaborations using your rate card.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en" className="dark">
      <body className="min-h-screen bg-zinc-950 text-zinc-100 antialiased">
        {children}
      </body>
    </html>
  );
}
