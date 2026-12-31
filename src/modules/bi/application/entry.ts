import type { ModuleEntry } from "@/shared/module";

export const bi = {
  slug: "bi",
  title: "Business Intelligence",
  description: "Track performance and compare forecasts with actual outcomes.",
  planned: ["Outcome evaluation"],
} as const satisfies ModuleEntry;
