import test from 'node:test';
import assert from 'node:assert/strict';
import {createMovieChatHandler} from '../supabase/functions/movie-chat/handler.mjs';
const user='11111111-1111-4111-8111-111111111111',member='22222222-2222-4222-8222-222222222222';
const request=(body,auth='Bearer token')=>new Request('https://test.invalid',{method:'POST',headers:{authorization:auth,origin:'https://bingo.cheeselouisepod.com','content-type':'application/json'},body:JSON.stringify(body)});
test('edge validates JWT with Auth and uses server identity, not caller identity',async()=>{
 let params;
 const handler=createMovieChatHandler({base:'https://test.invalid',service:'server-only',fetcher:async(url,opts)=>{
  if(url.endsWith('/auth/v1/user'))return Response.json({id:user});
  assert.equal(opts.headers.Authorization,'Bearer server-only');params=JSON.parse(opts.body);return Response.json({id:member});
 }});
 const res=await handler(request({action:'join',code:'AB7K2XY',token:'a'.repeat(64),nickname:'Fake',userId:member}));
 assert.equal(res.status,200);assert.equal(params.p_user,user);assert.equal(params.p_name,null);assert.notEqual(params.p_token_hash,'a'.repeat(64));assert.match(params.p_token_hash,/^[0-9a-f]{64}$/);
});
test('edge rejects failed auth, malformed body, links, forged event actions without DB requests',async()=>{
 let rpc=0;
 const handler=createMovieChatHandler({base:'https://test.invalid',service:'server-only',fetcher:async(url,opts)=>{if(url.endsWith('/auth/v1/user'))return opts.headers.Authorization==='Bearer bad'?Response.json({}, {status:401}):Response.json({id:user});rpc++;return Response.json({})}});
 assert.equal((await handler(request({action:'send'},'Bearer bad'))).status,401);
 assert.equal((await handler(request({action:'send',memberId:member,requestId:member,body:'https://bad.invalid'}))).status,400);
 assert.equal((await handler(request({action:'announce',memberId:member}))).status,400);
 assert.equal(rpc,0);
});
