import { financingLedger } from "../v2/financing";
import { operatingProjection } from "./operating";
import type { Inputs } from "./types";

export const project=(input:Inputs)=>operatingProjection(input,financingLedger);
