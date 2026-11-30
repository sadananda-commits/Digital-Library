import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: "Little Library",
  description: "A shared family space for reading and discovering books."
};

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  return <html lang="en"><body>{children}</body></html>;
}