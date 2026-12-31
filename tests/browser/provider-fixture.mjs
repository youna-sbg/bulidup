// Protocol fixture for isolated browser tests only. It selects a registered tool, never supplies any business result.
import { createServer } from "node:http";

const server=createServer(async(req,res)=>{
  if(req.url!=="/v1/chat/completions" || req.method!=="POST"){res.writeHead(404).end();return;}
  try{
    const chunks=[];for await(const chunk of req)chunks.push(chunk);
    const parsed=JSON.parse(Buffer.concat(chunks).toString());
    const tools=parsed.tools.map(t=>t.function.name);
    const name=["observed","whatIf","decision","economics","compare","forecast","history","metric","model","clarify"].find(t=>tools.includes(t));
    res.writeHead(200,{"content-type":"application/json"}).end(JSON.stringify({choices:[{finish_reason:"tool_calls",message:{tool_calls:[{type:"function",function:{name,arguments:JSON.stringify({binding:"request"})}}]}}],usage:{prompt_tokens:1,completion_tokens:1}}));
  }catch{res.writeHead(400).end();}
});
server.listen(0,"127.0.0.1",()=>process.send?.(server.address().port));
process.on("disconnect",()=>server.close());
