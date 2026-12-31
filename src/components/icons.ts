import { Boxes, ChartNoAxesCombined, Layers3, Scale, Sparkles } from "lucide-react";
import type { Entry } from "@/application/catalog";

export const icons = {
  modeling: Boxes,
  simulation: Layers3,
  bi: ChartNoAxesCombined,
  decisions: Scale,
  assistant: Sparkles,
} satisfies Record<Entry["slug"], typeof Boxes>;
