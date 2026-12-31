import { operatingProjection } from "./v1/operating";
import { engineVersion, type Inputs } from "./v1/types";
import { execute } from "./v1/uncertainty";

type Engine=(input:Inputs,checkpoint:(percent:number)=>Promise<void>)=>ReturnType<typeof execute>;
export const engines:ReadonlyMap<string,Engine>=new Map<string,Engine>([
  ["period-ledger/1",(input,checkpoint)=>execute(input,checkpoint,operatingProjection)],
  [engineVersion,execute],
]);
