import type { RecordView, Revision, Values } from "@/modules/model/domain/catalog";

export type Result = {
  saved?: RecordView; history?: Revision[]; sample?: string[][]; headers?: string[]; count?: number;
  replay?:boolean; imported?:number; valid?:number; preview?:Values[]; confirmation?:string; errors?:string[];
};
export async function send(org:string,command:object,file?:File):Promise<Result> {
  const body = new FormData();
  body.append("command",JSON.stringify(command));
  if (file) body.append("file",file);
  const response = await fetch("/api/model",{ method:"POST",headers:{"x-workspace":org},body });
  const result = await response.json();
  if (!response.ok) throw new Error(result.error);
  return result;
}
export function message(error:unknown) {
  return error instanceof Error ? error.message : "Request failed";
}
