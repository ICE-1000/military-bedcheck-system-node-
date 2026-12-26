import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";

export const metadata: Metadata = {
  title: "TTS Bed Check System",
  description: "Technical Training School — trainee bed check and attendance",
};

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en-GB" className="h-full">
      <body className="min-h-full">{children}</body>
    </html>
  );
}
