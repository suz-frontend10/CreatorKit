import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "CreatorKit — The Creator's Editorial Studio",
  description:
    "Manage brand inquiries, negotiate confidently, track collaborations and stay on top of every deadline — all in one calm editorial studio.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <head>
        <link rel="preconnect" href="https://fonts.googleapis.com" />
        <link
          rel="preconnect"
          href="https://fonts.gstatic.com"
          crossOrigin="anonymous"
        />
        <link
          href="https://fonts.googleapis.com/css2?family=Fraunces:opsz,wght@9..144,400;9..144,500;9..144,600&family=Inter:wght@400;500;600&display=swap"
          rel="stylesheet"
        />
      </head>
      <body className="min-h-screen bg-[#F7F4ED] text-[#292824] antialiased">
        {children}
      </body>
    </html>
  );
}
