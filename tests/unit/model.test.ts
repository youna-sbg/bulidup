import { definition, type RecordView, type Kind, type Values } from "@/modules/model/domain/catalog";
import { quality, relationships, remaining, validate } from "@/modules/model/domain/validation";
import { fileSource } from "@/modules/model/infrastructure/files";
import { zipSync,strToU8 } from "fflate";

function row(kind:Kind, values:Values):RecordView {
  return { kind,values:{code:"A",name:"Test",basis:"fact",...values},version:1,archived:false,created:"",updated:"",sourceRow:null,batch:null };
}

test("money is exact and missing, unknown and zero stay distinct",()=>{
  const item=definition("item")!;
  const input={code:"a",name:"Test",kind:"product",unit_of_measure:"kg",currency:"usd"};
  for(const cost of ["","?","0","999999999999999999.000001"]) {
    const result=validate(item,{...input,unit_cost:cost});
    expect(result.errors).toEqual([]);
    expect(result.values.unit_cost).toBe(cost);
  }
  expect(validate(item,{...input,unit_cost:"0.0000001"}).errors.length).toBeGreaterThan(0);
  expect(validate(item,{...input,name:""}).errors.length).toBeGreaterThan(0);
});

test("period and capacity checks reject incompatible values",()=>{
  expect(validate(definition("period")!,{code:"p",name:"Month",state:"open",starts:"2026-02-29",ends:"2026-02-01"}).errors.length).toBeGreaterThan(0);
  expect(validate(definition("capacity")!,{code:"r",name:"Day",resource:"R",starts:"2026-01-01",ends:"2026-01-02",available:"2",reserved:"3"}).errors).toContain("Reserved capacity exceeds available capacity");
});

test("payments reconcile only against matching facts and cannot exceed invoice",()=>{
  const invoice=row("invoice",{state:"issued",amount:"0.3",currency:"USD",issued:"2026-01-01"});
  const payment=row("payment",{invoice:"A",amount:"0.1",currency:"USD",paid:"2026-01-02"});
  expect(remaining(invoice.values,[payment,row("payment",{...payment.values,basis:"forecast"})])).toBe("0.2");
  expect(relationships(definition("payment")!,{...payment.values,code:"B",amount:"0.21"},[invoice,payment])).toContain("Payment exceeds outstanding balance");
});

test("quality flags missing costs, contacts and duplicate names",()=>{
  const issues=quality([row("item",{kind:"product",unit_of_measure:"kg"}),row("party",{kind:"customer"}),row("party",{code:"B",kind:"customer"})]).issues;
  expect(issues.map(i=>i.message)).toEqual(expect.arrayContaining(["Missing unit cost","No contact information","Possible duplicate name or contact"]));
});

test("quoted CSV and Excel shared strings, sparse cells and dates",()=>{
  expect(fileSource.inspect(strToU8('code,name\nA,"Smith, Alex"'),"a.csv").rows[0][1]).toBe("Smith, Alex");
  const bytes=zipSync({"xl/sharedStrings.xml":strToU8("<sst><si><t>001</t></si></sst>"),
    "xl/styles.xml":strToU8('<styleSheet><cellXfs><xf numFmtId="14"/></cellXfs></styleSheet>'),
    "xl/worksheets/sheet1.xml":strToU8('<worksheet><sheetData><row><c r="A1"><v>code</v></c><c r="C1"><v>date</v></c></row><row r="4"><c r="A4" t="s"><v>0</v></c><c r="C4" s="0"><v>45292</v></c></row></sheetData></worksheet>')});
  expect(fileSource.inspect(bytes,"sample.xlsx").rows).toEqual([["001","","2024-01-01"]]);
});
