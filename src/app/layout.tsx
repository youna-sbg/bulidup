import type { Metadata } from "next";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "LAST PIECE — Business Simulation & Decision Intelligence", template: "%s | LAST PIECE" },
  description: "A workspace for business modeling, simulation and decision intelligence.",
};

export default function RootLayout({ children }: { children: React.ReactNode }) {
  return <html lang="en"><body>{children}</body></html>;
}
