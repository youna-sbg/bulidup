import { parse } from "csv-parse/sync";
import { strFromU8, unzipSync } from "fflate";
import { XMLParser, XMLValidator } from "fast-xml-parser";
import type { FileSource, Sheet } from "@/integrations/business";

const list = <T>(value: T | T[] | undefined): T[] => value == null ? [] : Array.isArray(value) ? value : [value];
type Rich = { t?: string; r?: { t: string }[] };
function content(node?: Rich) {
  return String(node?.t ?? list(node?.r).map(part => part.t).join(""));
}

function workbook(bytes: Uint8Array) {
  let total = 0;
  const files = unzipSync(bytes, { filter(entry) {
    if (!/^xl\/(worksheets\/sheet1|sharedStrings|styles|workbook)\.xml$/.test(entry.name)) return false;
    total += entry.originalSize;
    if (total > 4000000) throw new Error("Workbook expands beyond 4 MB");
    return true;
  }});
  const parser = new XMLParser({ ignoreAttributes:false, attributeNamePrefix:"_", parseTagValue:false,
    trimValues:false, removeNSPrefix:true, processEntities:true });
  function read(path: string) {
    const file = files["xl/" + path + ".xml"];
    if (!file) return {};
    const xml = strFromU8(file);
    if (/<!DOCTYPE|<!ENTITY/i.test(xml) || XMLValidator.validate(xml) !== true) throw new Error("Invalid worksheet XML");
    return parser.parse(xml);
  }
  const strings = list<Rich>(read("sharedStrings").sst?.si).map(content);
  const styles = read("styles").styleSheet;
  const formats = list<{_numFmtId:string}>(styles?.cellXfs?.xf);
  const dates = new Set([14,15,16,17,22]);
  for (const fmt of list<{_formatCode:string; _numFmtId:string}>(styles?.numFmts?.numFmt))
    if (/[dy]/i.test(fmt._formatCode)) dates.add(+fmt._numFmtId);
  const old = ["true","1"].includes(read("workbook").workbook?.workbookPr?._date1904);
  const sheet = read("worksheets/sheet1").worksheet;
  type Cell = { _r:string; _t:string; _s:string; v?:string; is?:Rich; f?:unknown };
  return list<{_r:string;c:Cell[]}>(sheet?.sheetData?.row).map((row, i) => {
    const cells: string[] = [];
    for (const cell of list(row.c)) {
      const col = cell._r?.match(/^[A-Z]+/)?.[0];
      const index = col ? [...col].reduce((n,c) => n*26+c.charCodeAt(0)-64,0)-1 : cells.length;
      if (index >= 64) throw new Error("Maximum 64 columns");
      let value = String(cell.v ?? "");
      if (cell.f !== undefined || cell._t === "e") throw new Error("Export formulas and errors as plain values first");
      if (cell._t === "s") value = strings[+value] ?? "";
      else if (cell._t === "inlineStr") value = content(cell.is);
      else if (value && dates.has(+formats[+cell._s]?._numFmtId)) {
        const serial = Math.floor(Number(value));
        if (!old && serial === 60) throw new Error("Invalid Excel leap day");
        value = new Date((serial - (old ? 24107 : serial < 60 ? 25568 : 25569))*86400000).toISOString().slice(0,10);
      }
      cells[index] = value;
    }
    return { cells, line: +row._r || i+1 };
  });
}

export const fileSource: FileSource = {
  inspect(bytes, filename): Sheet {
    if (bytes.length > 1000000) throw new Error("Maximum file size is 1 MB");
    if (!/\.(xlsx|csv)$/i.test(filename)) throw new Error("Select a CSV or XLSX file");
    const table = /xlsx$/i.test(filename) ? workbook(bytes) :
      (parse(new TextDecoder("utf-8",{fatal:true}).decode(bytes), {
        bom:true, relax_column_count:true, max_record_size:32000, to: 502,
      }) as string[][]).map((cells,i) => ({ cells, line:i+1 }));
    if (table.length > 501) throw new Error("Maximum 500 data rows");
    const used = table.filter(r => r.cells.some(v => v.trim()));
    const first = used.shift();
    if (!first || !used.length) throw new Error("Include a header and at least one data row in sheet1");
    const width = first.cells.length;
    if (width > 64 || used.some(r => r.cells.length > width)) throw new Error("Use up to 64 columns with matching headers");
    const headers = Array.from({length:width}, (_,i) => first.cells[i]?.trim() || "Column " + (i+1));
    return { headers, lines:used.map(r => r.line),
      rows:used.map(r => headers.map((_,i) => r.cells[i] ?? "")) };
  },
};
