import type { ModuleEntry } from "@/shared/module";

export const decision = {
  slug: "decisions",
  title: "Risk & Decision Analysis",
  description: "Compare funding options, exposure and trade-offs across scenarios.",
  planned: ["Financing and self-funding","Regret and optimization","Decision evidence"],
} as const satisfies ModuleEntry;
