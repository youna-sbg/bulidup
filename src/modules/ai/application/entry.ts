import type { ModuleEntry } from "@/shared/module";

export const ai = {
  slug: "assistant",
  title: "AI Decision Assistant",
  description: "Ask business questions and trace answers to verified calculations.",
  planned: ["Authorized tools","Evidence references","Guided comparisons"],
} as const satisfies ModuleEntry;
