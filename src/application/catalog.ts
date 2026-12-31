import { model } from "@/modules/model/application/entry";
import { sim } from "@/modules/sim/application/entry";
import { bi } from "@/modules/bi/application/entry";
import { decision } from "@/modules/decision/application/entry";
import { ai } from "@/modules/ai/application/entry";

export const modules = [model, sim, bi, decision, ai] as const;
export type Entry = typeof modules[number];

export function findModule(slug: string) {
  return modules.find(entry => entry.slug === slug);
}
