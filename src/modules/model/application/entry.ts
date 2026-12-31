import type { ModuleEntry } from "@/shared/module";

export const model = {
  slug: "modeling",
  title: "Business Modeling",
  description: "Map products, people, inventory and financial commitments.",
  planned: ["Products and services","Resources and capacity","Financial commitments"],
} as const satisfies ModuleEntry;
