import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Ilm AI — Session Demo Edition",
  description:
    "A personal learning materials manager with auth, file upload, billing, and a Telegram reminder bot.",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="en">
      <body className="min-h-screen bg-white text-slate-900 antialiased">
        {children}
      </body>
    </html>
  );
}
