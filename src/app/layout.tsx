import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CreatorKit — Personal Business Manager for Creators",
  description:
    "Manage brand inquiries, negotiate confidently, track collaborations and stay on top of every deadline — all in one calm workspace.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-[#FAFAF7] text-[#202522] antialiased">
        {children}
      </body>
    </html>
  );
}
