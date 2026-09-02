import type { Metadata } from "next";
import type { ReactNode } from "react";
import "./globals.css";
import { ThemeProvider } from "@/lib/theme";

export const metadata: Metadata = {
  title: "TTS Bed Check System",
  description: "Trainee Tracking System — biometric bed check and attendance management",
};

// Runs synchronously before hydration so a previously-chosen theme applies
// before first paint — without this, the page would flash the default
// dark theme for a frame even if the user had picked light mode.
const themeInitScript = `
(function () {
  try {
    var stored = window.localStorage.getItem("tts-theme");
    if (stored === "light" || stored === "dark") {
      document.documentElement.dataset.theme = stored;
    }
  } catch (e) {}
})();
`;

export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" className="h-full antialiased">
      <head>
        <script dangerouslySetInnerHTML={{ __html: themeInitScript }} />
      </head>
      <body className="min-h-full flex flex-col">
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
