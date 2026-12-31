import { POST } from "@/app/api/demo/route";
import { setupDemo } from "@/modules/demo/service";

jest.mock("@/server/auth",()=>({authOrigin:()=>"http://127.0.0.1:3000"}));
jest.mock("@/server/auth/access",()=>({selection:"last-piece-org"}));
jest.mock("@/modules/demo/service",()=>({setupDemo:jest.fn()}));

const target="6f990bd0-d93b-4b00-a693-e47918149c84";
test.each([{NODE_ENV:"production"},{LAST_PIECE_DEMO:"false"},{DATABASE_URL:"postgres://db/demo"}] as const)(
  "does not expose demo operations with %j",async patch=>{
    const previous=process.env;
    const origin="http://127.0.0.1:3000";
    process.env={...previous,NODE_ENV:"development",LAST_PIECE_DEMO:"true",DATABASE_URL:"postgres://localhost/demo",BETTER_AUTH_URL:origin,...patch};
    try{
      for(const body of [{action:"open"},{action:"reset",target,confirm:"RESET "+target}]){
        const response=await POST(new Request(origin+"/api/demo",{method:"POST",body:JSON.stringify(body),
          headers:{host:"127.0.0.1:3000",origin,"content-type":"application/json"}}));
        expect(response.status).toBe(404);
      }
      expect(setupDemo).not.toHaveBeenCalled();
    }finally{process.env=previous;}
  }
);
