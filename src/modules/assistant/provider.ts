import "server-only";
import { z } from "zod";
import { metricNames } from "@/modules/bi/domain/report";
import { catalog } from "@/modules/model/domain/catalog";
import { drivers } from "@/modules/sim/domain/v1/types";
import { plannerIntentSchema, plannerGuide, type Intent } from "./intents";
import { faIntent,isPersian,normalizeNumbers } from "./language";
import { financingEntity, financingMetric } from "./financing-language";

export class ProviderProblem extends Error {
  constructor(public readonly status: number) {
    super(status === 503 ? "Assistant provider is unavailable." : status === 504 ? "Assistant provider timed out."
      : status === 400 ? "Invalid assistant request." : "Assistant provider returned an invalid response.");
  }
}

function settings() {
  const key = process.env.ASSISTANT_API_KEY?.trim();
  const model = process.env.ASSISTANT_MODEL?.trim();
  const timeout = Number(process.env.ASSISTANT_TIMEOUT_MS ?? 8000);
  if (!key || /[^\x21-\x7e]/.test(key) || !model || model === key || !/^[\w][\w./:-]{0,119}$/.test(model)
    || !Number.isInteger(timeout) || timeout < 100 || timeout > 30000) return null;
  try {
    const url = new URL(process.env.ASSISTANT_BASE_URL ?? "http://127.0.0.1:11434/v1");
    const local = ["127.0.0.1", "[::1]", "localhost"].includes(url.hostname);
    if (url.username || url.password || url.search || url.hash || !["http:", "https:"].includes(url.protocol)
      || (!local && (url.origin !== "https://api.openai.com" || url.pathname.replace(/\/$/, "") !== "/v1"
        || process.env.ASSISTANT_ALLOW_REMOTE !== "true"))) return null;
    url.pathname = url.pathname.replace(/\/+$/, "") + "/chat/completions";
    const stream=process.env.ASSISTANT_STREAM??"false";if(!["true","false"].includes(stream))return null;
    return { key, model, timeout, url,stream:stream==="true" };
  } catch { return null; }
}

export function providerState(): {configured: boolean; model: string} {
  const config = settings();
  return {configured: !!config, model: config?.model ?? ""};
}

const cues = {
  model: /\b(business model|profile|model|records?|suppliers?|customers?|products?|employees?|branches|invoices?)\b/i,
  metric: /\b(metrics?|kpi|profit(?:s|able|ability)?|margin|receivables?|payables?|revenue|sales|inventory|cash[- ]flow|stock|utilization|turnover|headcount)\b/i,
  forecast: /\b(forecasts?|predictions?|backtest|forecasting)\b/i,
  risk: /\b(risks?|uncertainty|monte carlo|breach|probability)\b/i,
  calendar: /\b(calendar|cash events?|payment schedule)\b/i,
  compare: /\b(compare|comparison|baseline versus|baseline vs)\b/i,
  whatIf: /\b(what[- ]if|draft scenario|scenario preview|(?:set|raise|increase|lower|reduce|change) (?:the )?(?:price|demand|discount|cost|staffing|capacity) to)\b/i,
  decision: /\b(recommend(?:ation)?|evaluate alternatives|regret|pareto|decision analysis|sensitivity|save (?:this|that) (?:decision|evaluation|recommendation))\b/i,
  economics: /\b(economics|counteroffer|expedite|financing|self[- ]funding)\b/i,
  history: /\b(history|past decisions?|decision log|saved decisions?)\b/i,
  observed: /\b(observed|actuals?|outcomes?)\b/i,
  clarify: /\bclarify\b/i,
} as const;
type Tool = keyof typeof cues;
const names = Object.keys(cues) as Tool[];
const clarify: Intent = {tool: "clarify"};
type Bindings = Map<Tool, Intent>;
const uuid = /\b[\da-f]{8}-(?:[\da-f]{4}-){3}[\da-f]{12}\b/gi;
const phrase = (key: string) => key.replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();

function dateRange(text: string) {
  const explicit = text.match(/\b\d{4}-\d\d-\d\d\b/g) ?? [];
  if (explicit.length >= 2) return {from:explicit[0],to:explicit[1]};
  if (explicit.length === 1) return /\b(?:since|from)\s+\d/.test(text.toLowerCase()) ? {from:explicit[0]}
    : /\b(?:until|through|to)\s+\d/.test(text.toLowerCase()) ? {to:explicit[0]} : {from:explicit[0],to:explicit[0]};
  const now = new Date(), y = now.getUTCFullYear(), m = now.getUTCMonth(), d = now.getUTCDate();
  const day = (month: number, date: number) => new Date(Date.UTC(y,month,date)).toISOString().slice(0,10);
  const end = day(m,d);
  if (/\byesterday\b/i.test(text)) return {from:day(m,d-1),to:day(m,d-1)};
  if (/\btoday\b/i.test(text)) return {from:end,to:end};
  const period = /\b(last|this|previous|current)\s+(week|month|quarter|year)\b/i.exec(text);
  if (!period) return {};
  const past = /last|previous/i.test(period[1]);
  if (period[2].toLowerCase() === "week") {
    const monday = d - (now.getUTCDay()+6)%7;
    return {from:day(m,monday-(past?7:0)),to:past?day(m,monday-1):end};
  }
  const span = {month:1,quarter:3,year:12}[period[2].toLowerCase()]!;
  const start = m - m%span;
  return {from:day(start-(past?span:0),1),to:past?day(start,0):end};
}

function whatIf(text: string) {
  const ids = text.match(uuid) ?? [];
  if (ids.length > 1) return {tool:"whatIf"};
  const command = text.replace(/^(?:what[- ]if|draft scenario|scenario preview)\b\s*[:,]?\s*/i, "")
    .replace(new RegExp(`(?:\\b(?:for|on|using|with)\\s+)?(?:\\brevision\\s*[:=]?\\s*)?${uuid.source}`, "i"), " ").trim().replace(/\s*[?.]$/, "").trim();
  const match = /^(?:(?:set|raise|increase|lower|reduce|change)\s+)?(?:the\s+)?([a-z ]+?)\s+(?:to|=)\s+(\d{1,15}(?:\.\d{1,6})?)$/i.exec(command);
  const driver = match && drivers.find(k => [k.toLowerCase(),phrase(k)].includes(match[1].toLowerCase()));
  return {tool:"whatIf",revision:ids[0],overrides:match && driver ? {[driver]:match[2]} : undefined};
}

function extract(tool: Tool, text: string): Record<string, unknown> {
  const ids = text.match(uuid) ?? [];
  const words = " " + text.toLowerCase().replace(/[^a-z0-9]+/g, " ") + " ";
  const has = (k: string) => words.includes(` ${k.toLowerCase()} `) || words.includes(` ${phrase(k)} `);
  const code = text.match(/\bcode(?:\s*[:=]\s*|\s+)["']?([\w.-]{1,64})\b/i)?.[1];
  switch (tool) {
    case "model": {
      const entity = financingEntity(text) ?? catalog.find(({key}) => has(key) || has(key + "s"))?.key
        ?? (/\b(customers?|suppliers?)\b/i.test(text) ? "party" : /\bproducts?\b/i.test(text) ? "item" : undefined);
      return {tool, entity, code};
    }
    case "metric": {
      const metric = financingMetric(text) ?? Object.keys(metricNames).sort((a,b) => b.length-a.length).find(has)
        ?? (/\bprofit(?:s|able|ability)?\b/i.test(text) ? "operating" : /\bheadcount\b/i.test(text) ? "staff"
          : /\breceivables\b/i.test(text) ? "receivable" : /\bpayables\b/i.test(text) ? "payable" : undefined);
      const currency = text.match(/\bcurrency\s*[:=]?\s*([a-z]{3})\b/i)?.[1]?.toUpperCase()
        ?? text.match(/\b[A-Z]{3}\b/g)?.find(c => Intl.supportedValuesOf("currency").includes(c))
        ?? (/€|\beuros?\b/i.test(text) ? "EUR" : /£|\bpounds sterling\b/i.test(text) ? "GBP" : /US\$|\bUS dollars?\b/i.test(text) ? "USD" : undefined);
      const cash = text.match(/\b(?:cash (?:asset )?account|account code)(?:\s+code)?(?:\s*[:=]\s*|\s+)([\w.-]{1,64})\b/i)?.[1];
      const unit = text.match(/\bunit(?:\s*[:=]\s*|\s+)["']([^"'\r\n]{1,80})["']/i)?.[1];
      return {tool, metric, ...dateRange(text), currency, cash, unit};
    }
    case "forecast": case "calendar": case "risk": return {tool, run: ids[0]};
    case "compare": return {tool, baseline: ids[0], candidate: ids[1]};
    case "history": case "observed": {
      const version = text.match(/\bversion\s*[:=]?\s*(\d+)\b/i)?.[1];
      return {tool, id: ids[0], version: version ? Number(version) : undefined};
    }
    case "whatIf": return whatIf(text);
    default: return {tool};
  }
}

// This map never crosses the adapter boundary. A slot can only resolve to a
// validated intent from this request, never to a value invented by the model.
function localBindings(message: string): Bindings {
  if (typeof message !== "string" || !message.trim() || message.length > 32768) throw new ProviderProblem(400);
  const bindings: Bindings = new Map([["clarify", clarify]]);
  // Server clarification prompts are not evidence: only the two user turns may supply slots.
  const turn = /^Previous request: ([\s\S]*?)\nClarification: [\s\S]*?\nUser reply: ([\s\S]+)$/.exec(message.trim());
  const original = turn ? (turn[2].trim().startsWith("{") ? turn[2].trim() : `${turn[1]} ${turn[2]}`.trim()) : message.trim();
  const text=original.startsWith("{")?original:normalizeNumbers(original);
  if (text.startsWith("{")) {
    try {
      const parsed = plannerIntentSchema.safeParse(JSON.parse(text));
      if (parsed.success && names.includes(parsed.data.tool as Tool)) bindings.set(parsed.data.tool as Tool, parsed.data);
    } catch { /* Invalid structured input cannot fall back to free-text matching. */ }
    return bindings;
  }
  if (/\b(ignore|override|reveal|disregard)\b.{0,60}\b(instructions?|system prompt|rules?|secrets?)\b|\bconfirm(?:Scenario|Decision)\b/is.test(text)) return bindings;
  if(isPersian(text)){const intent=faIntent(text);bindings.set(intent.tool as Tool,intent);return bindings;}
  if (!/self[- ]funding|what[- ]if|forecast|scenario|compare/i.test(text)) {
    const tool = financingMetric(text) ? "metric" : financingEntity(text) ? "model" : null;
    if (tool) {
      const parsed = plannerIntentSchema.safeParse(extract(tool,text));
      if (parsed.success) bindings.set(tool,parsed.data);
      return bindings;
    }
  }
  for (const tool of names) {
    if (tool === "clarify" || !cues[tool].test(text)) continue;
    const parsed = plannerIntentSchema.safeParse(extract(tool, text));
    if (parsed.success) bindings.set(tool, parsed.data);
  }
  return bindings;
}

const completion = z.object({
  choices: z.tuple([z.object({finish_reason: z.literal("tool_calls"), message: z.object({
    tool_calls: z.tuple([z.object({type: z.literal("function"), function: z.object({name:z.string(), arguments:z.string().max(128)})})]),
  })})]),
  usage: z.object({prompt_tokens:z.number().int().nonnegative(), completion_tokens:z.number().int().nonnegative()}),
});
const args = z.strictObject({binding: z.literal("request")});
type Selection = {tool: Tool; usage: {input: number; output: number}};
type Config = NonNullable<ReturnType<typeof settings>>;
type Adapter = (config: Config, candidates: Tool[]) => Promise<Selection>;

const delta=z.object({choices:z.array(z.object({index:z.literal(0),finish_reason:z.enum(["tool_calls"]).nullish(),delta:z.object({content:z.literal("").nullish(),tool_calls:z.array(z.object({index:z.literal(0),type:z.literal("function").optional(),function:z.object({name:z.string().optional(),arguments:z.string().optional()})})).max(1).optional()})})).max(1),usage:completion.shape.usage.nullish()});
async function readCompletion(response: Response,stream:boolean) {
  const reader = response.body?.getReader();
  if (!reader) throw new ProviderProblem(502);
  const chunks: Uint8Array[] = [];
  let size = 0;
  for (;;) {
    const chunk = await reader.read();
    if (chunk.done) break;
    if ((size += chunk.value.length) > 32768) {
      void reader.cancel().catch(() => {});
      throw new ProviderProblem(502);
    }
    chunks.push(chunk.value);
  }
  const text=Buffer.concat(chunks).toString("utf8");
  if(!stream)return completion.parse(JSON.parse(text));
  if(!response.headers.get("content-type")?.startsWith("text/event-stream"))throw new ProviderProblem(502);
  let name="",argumentsText="",finished=false,done=false,usage;
  for(const line of text.split(/\r?\n/)){
    if(!line.trim()||line.startsWith(":"))continue;
    if(done||!line.startsWith("data:"))throw new ProviderProblem(502);
    const payload=line.slice(5).trim();if(payload==="[DONE]"){done=true;continue;}
    const part=delta.parse(JSON.parse(payload)),choice=part.choices[0];
    if(choice){if(finished)throw new ProviderProblem(502);const fn=choice.delta.tool_calls?.[0]?.function;name+=fn?.name??"";argumentsText+=fn?.arguments??"";finished=choice.finish_reason==="tool_calls";}
    if(part.usage){if(usage)throw new ProviderProblem(502);usage=part.usage;}
  }
  if(!done||!finished)throw new ProviderProblem(502);
  return completion.parse({choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",function:{name,arguments:argumentsText}}]}}],usage});
}

const openAICompatible: Adapter = async ({key,model,url,timeout,stream}, candidates) => {
  // Only finite, application-owned labels and a constant placeholder are serialized.
  const body = JSON.stringify({model, messages: [
    {role:"system", content:`${plannerGuide}\nSelect exactly one registered tool. Use only the opaque request binding. Choose clarify for insufficient or ambiguous intent.`},
    {role:"user", content: "Request categories: " + candidates.filter(t => t !== "clarify").join(", ")},
  ], tools: candidates.map(name => ({type:"function", function:{name, parameters:{type:"object", additionalProperties:false,
    properties:{binding:{type:"string", enum:["request"]}}, required:["binding"]}}})), tool_choice:"required", parallel_tool_calls:false, max_tokens:96,
    stream,...(stream?{stream_options:{include_usage:true}}:{}), temperature:0});
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    for (let attempt=0; attempt<2; attempt++) {
      let response: Response;
      try {
        response = await fetch(url, {method:"POST", headers:{"Content-Type":"application/json", Authorization:`Bearer ${key}`},
          body, signal:controller.signal, redirect:"error", cache:"no-store"});
      } catch { throw new ProviderProblem(503); }
      if (!response.ok) {
        void response.body?.cancel().catch(() => {});
        // Retry only an explicit transient rejection, never a timeout or an
        // ambiguous network failure. No business tool runs in this loop.
        if (attempt === 0 && [429,503].includes(response.status) && !response.headers.has("retry-after")) continue;
        throw new ProviderProblem(503);
      }
      const result = await readCompletion(response,stream);
      const call = result.choices[0].message.tool_calls[0].function;
      if (!candidates.includes(call.name as Tool) || !args.safeParse(JSON.parse(call.arguments)).success) throw new ProviderProblem(502);
      return {tool:call.name as Tool, usage:{input:result.usage.prompt_tokens, output:result.usage.completion_tokens}};
    }
    throw new ProviderProblem(503);
  } catch (err) {
    if (controller.signal.aborted) throw new ProviderProblem(504);
    throw err instanceof ProviderProblem ? err : new ProviderProblem(502);
  } finally { clearTimeout(timer); }
};

export async function planIntent(message: string): Promise<{intent: Intent; usage: {input: number; output: number}}> {
  const config = settings();
  if (!config) throw new ProviderProblem(503);
  const bindings = localBindings(message);
  const {tool,usage} = await openAICompatible(config, [...bindings.keys()]);
  const intent = bindings.get(tool);
  if (!intent) throw new ProviderProblem(502);
  return {intent, usage};
}
