import { z } from "zod";
import { metricNames } from "@/modules/bi/domain/report";
import { specSchema } from "@/modules/decision/domain/analysis";
import { economicsSchema } from "@/modules/decision/domain/economics";
import { catalog, type Kind } from "@/modules/model/domain/catalog";
import { drivers, schema as planSchema, type Driver } from "@/modules/sim/domain/v1/types";

const id = z.uuid();
const code = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9._-]{0,63}$/);
const name = z.string().trim().min(1).max(100);
const overrides = z.partialRecord(z.enum(drivers as [Driver, ...Driver[]]), z.string().regex(/^\d{1,15}(\.\d{1,6})?$/))
  .refine(o => Object.keys(o).length > 0 && Object.keys(o).length <= 8);
const decision = {
  spec: specSchema, economics: economicsSchema.optional(), metric: z.enum(["revenue", "operating", "inventory"]).optional(),
  selected: name.optional(), rationale: z.string().trim().min(1).max(1500).optional(),
};
const saved = { id: id.optional(), version: z.number().int().positive().optional() };
const hash = z.string().regex(/^[a-f0-9]{64}$/);
const publicTools = [
  z.strictObject({ tool: z.literal("clarify") }),
  z.strictObject({ tool: z.literal("model"), entity: z.enum(catalog.map(e => e.key) as [Kind, ...Kind[]]).optional(), code: code.optional() }),
  z.strictObject({ tool: z.literal("metric"), metric: z.enum(Object.keys(metricNames) as [keyof typeof metricNames, ...(keyof typeof metricNames)[]]).optional(),
    from: z.iso.date().optional(), to: z.iso.date().optional(), currency: z.string().regex(/^[A-Z]{3}$/).optional(), unit: z.string().min(1).max(320).optional(), cash: code.optional(), displayToman:z.boolean().optional() }),
  z.strictObject({ tool: z.enum(["forecast", "risk", "calendar"]), run: id.optional() }),
  z.strictObject({ tool: z.literal("compare"), baseline: id.optional(), candidate: id.optional() }),
  z.strictObject({ tool: z.literal("whatIf"), revision: id.optional(), name: name.optional(), overrides: overrides.optional(),priceUnit:z.union([z.literal("toman"),z.string().regex(/^[A-Z]{3}$/)]).optional() }),
  z.strictObject({ tool: z.literal("decision"), ...decision, spec: specSchema.optional(), save: z.boolean().optional() }),
  z.strictObject({ tool: z.literal("economics"), inputs: economicsSchema.optional() }),
  z.strictObject({ tool: z.enum(["history", "observed"]), ...saved }),
] as const;

export const plannerIntentSchema = z.discriminatedUnion("tool", publicTools);
export const intentSchema = z.discriminatedUnion("tool", [...publicTools,
  z.strictObject({ tool: z.literal("confirmScenario"), revision: id, snapshotDigest: hash, engine: z.string().min(1).max(80),
    plan: planSchema, job: id, expires:z.number().int().positive(), seal: hash }),
  z.strictObject({ tool: z.literal("confirmDecision"), ...decision, review: hash, id, expires:z.number().int().positive(), seal: hash }),
]);
export type Intent = z.infer<typeof intentSchema>;

export const plannerGuide = `Choose exactly one public tool, with discriminator tool. Omit unresolved fields. Never invent identifiers, dates, amounts, units, alternatives, rationale, or confirmation. Use clarify for unrelated or ambiguous requests. model: entity and code. metric: metric, from, to, currency, optional unit and cash account. forecast, calendar, risk: saved run. compare: baseline and candidate saved runs. whatIf: revision, optional new name, overrides mapping simulation drivers to absolute decimal strings for all periods. decision: spec with explicit baseline-first run alternatives; optional economics, metric, selected and rationale. Request save only on explicit request; evaluate does not approve. economics: complete explicit worksheet inputs. history and observed: exact decision id and version. No raw queries, URLs, code, approvals or external actions.`;
