import { columns, type Entity, type RecordView, type Values } from "./catalog";

type Source = { source: "prior"; version: number } | { source: "manual" | "default"; transform: string; input: string | null } |
  { source: "file"; transform: string; adapter: string; digest: string; batch: string; row: number; column: number; input: string };
export type FieldSources = Record<string, Source>;
export type FileOrigin = { adapter: string; digest: string; mapping: Record<string,number> };

export function fieldSources(entity: Entity, row: RecordView, raw: Values, old?: RecordView, file?: FileOrigin): FieldSources {
  return Object.fromEntries(columns(entity).map(({id, type}) => {
    if (old && Object.hasOwn(old.values,id) && old.values[id] === row.values[id]) return [id,{source:"prior",version:old.version}];
    const transform = entity.key==="line" && id==="line_number" && !raw[id]?.trim() && row.values[id]!=="?"
      ? "order-next-line/v1" : `model-normalize/v1:${type}`;
    if (file && Object.hasOwn(file.mapping,id)) return [id,{source:"file",transform,adapter:file.adapter,
      digest:file.digest,batch:row.batch!,row:row.sourceRow!,column:file.mapping[id]+1,input:raw[id]}];
    return [id,{source:Object.hasOwn(raw,id)?"manual":"default",transform,input:raw[id]??null}];
  }));
}
