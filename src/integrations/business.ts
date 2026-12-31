import type { Kind, Values } from "@/modules/model/domain/catalog";

export interface BusinessSource {
  system: "accounting" | "crm" | "erp" | "sales" | "inventory" | "api" | "database";
  status: "disconnected" | "connected" | "degraded";
  read(orgId: string, cursor?: string): AsyncIterable<{
    kind: Kind; externalKey: string; version: string; fields: Values; cursor: string;
  }>;
}

export type Sheet = { headers: string[]; rows: string[][]; lines: number[] };
export interface FileSource {
  inspect(bytes: Uint8Array, filename: string): Sheet;
}
