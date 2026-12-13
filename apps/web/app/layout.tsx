
import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: {
    default: "Gaming Hub | عالمك للألعاب والمجتمع",
    template: "%s | Gaming Hub",
  },
  description:
    "منصة ألعاب ومجتمع تفاعلي. العب مع أصدقائك، انضم إلى الغرف، وشارك التحديات.",
  applicationName: "Gaming Hub",
};

export default function RootLayout({
  children,
}: Readonly<{
  children: React.ReactNode;
}>) {
  return (
    <html lang="ar" dir="rtl">
      <body>{children}</body>
    </html>
  );
}
