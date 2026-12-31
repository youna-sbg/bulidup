import type { Metadata } from "next";
import "@fontsource-variable/vazirmatn";
import "./globals.css";
import "./interaction.css";
import "./demo.css";
import { LanguageProvider } from "@/i18n/provider";
import { language } from "@/server/language";

export const metadata: Metadata = {
  title: { default: "LAST PIECE — Business Simulation & Decision Intelligence", template: "%s | LAST PIECE" },
  description: "A workspace for business modeling, simulation and decision intelligence.",
};

export default async function RootLayout({ children }: { children: React.ReactNode }) {
  const preference = await language();
  return <html lang={preference.initial} dir={preference.initial === "fa" ? "rtl" : "ltr"}>
    <body><LanguageProvider {...preference}>{children}</LanguageProvider></body>
  </html>;
}
