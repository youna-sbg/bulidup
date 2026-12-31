import { columns, definition, type Kind, type Values } from "@/modules/model/domain/catalog";
import { shift } from "@/modules/sim/domain/v1/calendar";

export const seed = 11025;
export const dataset = "harbor/1/"+seed;
export const start = "2025-01-01";
export const end = "2025-12-31";
export const asOf = "2026-01-01";
export const reportFilters = {from:start,to:end,currency:"USD",cash:"CASH",grain:"month"};
const products = [
  "Beacon trail pack","Cove day bag","Jetty dry bag","Cairn trekking poles","Harbor lantern",
  "Summit flask","Traverse mat","Delta stove","Marsh camp chair","Grove tent",
];
const services = ["Pack fitting","Gear repair","Group delivery"];
const costs = [64,37,14,42,24,12,22,46,39,108];
const prices = [120,78,36,85,52,29,49,95,84,219];
const pad=(n:number)=>String(n).padStart(2,"0");
const item=(i:number)=>"D"+pad(i+1);
const site=(i:number)=>i%2?"RIDGE":"PORT";
const usd={currency:"USD"};
type Fields=Record<string,string|number>;

// Whole USD prices and integral units keep the synthetic ledger exact. Only
// application services compute reports, projections, and decision evidence.
export function businessYear(){
  const groups=new Map<Kind,Values[]>();
  let state=seed;
  const draw=(max:number)=>((state=(Math.imul(1664525,state)+1013904223)>>>0)%max);
  function add(kind:Kind,code:string,name:string,fields:Fields){
    const rows=groups.get(kind)??[];
    rows.push({code,name,basis:"fact",...Object.fromEntries(Object.entries(fields).map(([k,v])=>[k,String(v)]))});
    groups.set(kind,rows);
  }
  add("profile","HARBOR","Harbor & Pine • Synthetic",{
    ...usd,industry:"Outdoor gear distribution",country:"US",timezone:"America/Los_Angeles",fiscal_month:1,
    operating_days:"Monday–Saturday",website:"https://harbor.example.test"
  });
  for(const code of ["PORT","RIDGE"]){
    const address=code==="PORT"?"Pier 7, Example Bay":"12 Demo Ridge";
    add("branch",code,code==="PORT"?"Harbor wholesale":"Ridge retail",{address,country:"US",timezone:"America/Los_Angeles"});
    add("unit",code,code+" operations",{branch:code,department:"Distribution"});
    add("location",code,code+" warehouse",{branch:code,address});
  }
  for(let m=1;m<=12;m++){
    const starts=shift(start,m-1,true);
    add("period","M"+pad(m),starts.slice(0,7),{starts,ends:shift(shift(starts,1,true),-1),state:"closed"});
  }
  add("period","NEXT","2026 open period",{starts:asOf,ends:"2026-12-31",state:"open"});
  add("category","GEAR","Trail essentials",{});
  add("category","CARE","Field services",{});
  products.forEach((name,i)=>{
    const code=item(i);
    add("item",code,name,{...usd,category:"GEAR",kind:"product",unit_of_measure:"ea",unit_cost:costs[i]+(i?2:8)});
    for(const variant of ["BLUE","SAND"]){
      add("variant",code+"-"+variant,name+" · "+variant,{item:code,attributes:"Color: "+variant});
      add("price",code+"-"+variant,name+" list "+variant,{...usd,item:code,variant:code+"-"+variant,amount:prices[i],starts:start});
    }
  });
  services.forEach((name,i)=>{
    const code="SV"+i;
    add("item",code,name,{...usd,category:"CARE",kind:"service",unit_of_measure:"visit",unit_cost:0});
    add("price",code,name+" list",{...usd,item:code,amount:30+10*i,starts:start});
  });
  for(let i=1;i<=29;i++){
    const supplier=i<=5,code=supplier?"S"+i:"C"+pad(i-5);
    add("party",code,supplier?["North Loom","Inlet Supply","Arrow Textiles","Cliff Works","Pine Metals"][i-1]:
      ["Trail Club","Outfitters","Campus Store","Rental Co."][i%4]+" · "+code,
      {kind:supplier?"supplier":"customer",email:code.toLowerCase()+"@harbor.example.test",payment_days:supplier?14:10});
  }
  for(let i=0;i<8;i++)add("employee","E"+i,"Crew "+pad(i+1),{...usd,business_unit:site(i),
    job_title:["Picker","Buyer","Sales associate","Technician"][i%4],hire_date:"2024-12-01",hourly_cost:18+i%4});
  add("resource","PACK","Packing line",{kind:"machine",business_unit:"PORT",capacity_unit:"cases"});
  for(const [code,kind] of Object.entries({CASH:"asset",AR:"asset",STOCK:"asset",AP:"liability",DEBT:"liability",
    CAPITAL:"equity",SALES:"revenue",COGS:"expense",OPEX:"expense",FINCOST:"expense"}))
    add("account",code,code+" · USD",{...usd,kind});
  let cash=0;
  function post(code:string,posted:string,debit:string,credit:string,amount:number,link:Fields={}){
    const period=posted>=asOf?"NEXT":"M"+posted.slice(5,7);
    add("entry",code,debit+" / "+credit+" · "+code,{...usd,debit,credit,amount,posted,period,...link});
    if(posted<asOf)cash+=debit==="CASH"?amount:credit==="CASH"?-amount:0;
  }
  post("EQUITY",start,"CASH","CAPITAL",85000);
  add("commitment","LEASE","Warehouse rent",{...usd,direction:"outflow",frequency:"monthly",starts:"2025-01-05",ends:end,amount:3200});
  const stock=products.map(()=>0);
  const lastCost=[...costs];
  for(let m=1;m<=12;m++){
    const period="M"+pad(m),first=shift(start,m-1,true),date=(d:number)=>first.slice(0,8)+pad(d);
    const last=shift(shift(first,1,true),-1);
    add("capacity",period,"Packing · "+period,{resource:"PACK",starts:first,ends:last,available:1800,reserved:950+draw(550)});
    let cogs=0;
    const lines=products.map((_,i)=>{
      const requested=(i?52:140)+m*3+draw(21)+(m===11?25:0);
      const shortage=i===0 && m===8;
      const sold=shortage?requested-60:requested;
      const closing=shortage?0:i===0?36:10+draw(16);
      const bought=sold+closing-stock[i];
      const cost=costs[i]+(m>=7?(i?2:8):0);
      // FIFO: every month's sales exhaust the opening layer.
      cogs+=stock[i]*lastCost[i]+(sold-stock[i])*cost;
      lastCost[i]=cost;
      stock[i]=closing;
      const ref={item:item(i),variant:item(i)+(i%2?"-SAND":"-BLUE")};
      const code=period+"-"+ref.item;
      add("stock",code,"Count "+code,{...ref,as_of:last,location:site(i),quantity:closing,reorder_level:i?15:30});
      return {ref,location:site(i),bought,sold,cost,price:prices[i]};
    });
    // Two inbound loads and four wholesale customer orders per month.
    for(let n=0;n<6;n++){
      const sale=n>=2, direction=sale?"sale":"purchase";
      const party=sale?"C"+pad(((m-1)*4+n-2)%24+1):"S"+((m-1+n)%5+1);
      const code=period+(sale?"-SO":"-PO")+n;
      const late=!sale && n===0 && (m===8 || m===11);
      const issued=date(sale?14+n:late?15:4+n);
      add("order",code,(late?"Late inbound · promised day 4 · ":"")+code,{...usd,direction,party,ordered:date(sale?10:1),delivery:issued,state:"fulfilled"});
      let total=0;
      function line(id:string,ref:Fields,quantity:number,price:number){
        add("line",id,"Line "+id,{...ref,order_ref:code,quantity,unit_price:price});
        total+=quantity*price;
      }
      lines.forEach(({ref,location,bought,sold,cost,price},i)=>{
        if(sale?i%4!==n-2:i%2!==n)return;
        const id=code+"-"+ref.item;
        const quantity=sale?sold:bought;
        line(id,ref,quantity,sale?price:cost);
        add("movement",id,"Stock "+id,{...ref,kind:sale?"issue":"receipt",occurred:issued,
          [sale?"origin":"destination"]:location,quantity});
      });
      if(n===5)line(code+"-CARE",{item:"SV"+m%3},4+m,30+10*(m%3));
      add("invoice",code,"Invoice "+code,{...usd,direction,party,order_ref:code,period,issued,
        due:shift(issued,sale?10:14),amount:total,state:"issued"});
      post("BILL-"+code,issued,sale?"AR":"STOCK",sale?"SALES":"AP",total);
      const open=(m===12 && [0,1,2,4].includes(n)) || (m===11 && [0,3].includes(n));
      const partial=open && (m===11 || n%2===0 && n!==4);
      if(!open || partial){
        const amount=partial?Math.floor(total/2):total;
        const paid=shift(issued,sale?6:9);
        add("payment",code,"Settlement "+code,{...usd,invoice:code,amount,paid,reference:"DEMO-"+code});
        post("PAY-"+code,paid,sale?"CASH":"AP",sale?"AR":"CASH",amount,{payment:code});
      }
    }
    function expense(label:string,kind:string,amount:number,incurred:string){
      const code=period+"-"+label;
      add("expense",code,label+" · "+period,{...usd,period,kind,amount,incurred});
      post(code,incurred,kind==="direct"?"COGS":"OPEX",kind==="direct"?"STOCK":"CASH",amount,{expense:code});
    }
    expense("FIFO","direct",cogs,last);
    expense("Rent","fixed",3200,date(5));
    expense("Payroll","fixed",156*120,date(27));
    expense("Freight","variable",lines.reduce((s,l)=>s+2*l.sold,0),date(24));
  }
  for(const [facility,drawn,count,amount] of [["TERM","2025-07-01",12,2000],["BRIDGE",asOf,6,3000]] as const){
    const due=(i:number)=>shift(shift(drawn,i,true),-1);
    add("facility",facility,facility+" · inventory credit",{...usd,principal:amount*count,starts:drawn,drawn,
      maturity:due(count),rate_type:"fixed",annual_rate:12,frequency:"monthly",state:"active"});
    post(facility,drawn,"CASH","DEBT",amount*count);
    for(let i=1;i<=count;i++){
      const code=facility+"-"+pad(i);
      const parts={principal:amount,interest:amount*(count-i+1)/100,fee:10};
      add("installment",code,"Due "+code,{facility,due:due(i),...parts});
      if(due(i)<=end){
        add("repayment",code,"Paid "+code,{installment:code,paid:due(i),...parts});
        post("PR-"+code,due(i),"DEBT","CASH",amount);
        post("COST-"+code,due(i),"FINCOST","CASH",parts.interest+parts.fee);
      }
    }
  }
  return {groups,cash};
}

export function csvBatch(kind:Kind, rows:Values[]){
  const fields=columns(definition(kind)!).map(f=>f.id);
  const mapping=Object.fromEntries(fields.map((field,i)=>[field,i]));
  const quote=(s:string)=>'"'+s.replaceAll('"','""')+'"';
  const csv=[fields.join(","),...rows.map(row=>fields.map(field=>quote(row[field]??"")).join(","))].join("\r\n");
  return {csv,mapping};
}
