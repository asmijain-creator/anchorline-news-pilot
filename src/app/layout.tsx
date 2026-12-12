import "./globals.css";
import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Anchorline Capital – News-Driven Pilot",
  description: "Autonomous news-driven paper-trading pilot dashboard",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en">
      <body>{children}</body>
    </html>
  );
}
