import type { RecordView } from "@/modules/model/domain/catalog";
import type { Plan, Result, Summary } from "../domain/v1/types";

export type Version = {
  id:string; scenario:string; number:number; snapshot:string; baseline:string|null; parent:string|null;
  operation:string; plan:Plan; actor:string; created:string; archived:boolean; current:boolean;
};
export type Job = {
  id:string; revision:string; replay:string|null; engine:string; runtime:string; digest:string; actor:string;
  created:string; started:string|null; finished:string|null; progress:number; status:string;
  error:string|null; summary:Summary|null; recoverable:boolean;
};
export type Library = {versions:Version[]; jobs:Job[]; editable:boolean; facts:RecordView[]};
export type Evidence = {facts:RecordView[]; captured:string; snapshotDigest:string; plan:Plan; result:Result|null};
export function live(status:string) {return status==="queued"||status==="running";}
