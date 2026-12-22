import type { Metadata, Viewport } from "next";
import "./globals.css";
import PuzzleFab from "@/components/PuzzleFab";

export const metadata: Metadata = {
  title: "Little Library",
  description: "A shared family space for reading and discovering books."
};

export const viewport: Viewport = { themeColor: "#4f46e5" };

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}<PuzzleFab /></body></html>;
}