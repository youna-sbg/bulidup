import type { ModuleEntry } from "@/shared/module";

export const sim = {
  slug: "simulation",
  title: "Simulation Engine",
  description: "Explore how changes in demand, cost and timing affect operations.",
  planned: ["Scenario versions","Probabilistic simulation","Sensitivity analysis"],
} as const satisfies ModuleEntry;
