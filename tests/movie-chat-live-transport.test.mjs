import test from 'node:test';
import assert from 'node:assert/strict';
import {createLiveChat} from '../src/services/movieChatLive.mjs';
const sleep=()=>new Promise(resolve=>setImmediate(resolve));
test('live transport uses persisted history and realtime wakeups across independent sessions, and retries with same request ID',async()=>{
 const rows=[],channels=new Set(),requests=new Map();
 let failOnce=true,attempts=[];
 function make(name){
  let channel;
  const api={
   auth:{getSession:async()=>({data:{session:{access_token:name}},error:null})},
   channel(){channel={on(event,filter,callback){this.callback=callback;return this},subscribe(callback){channels.add(this);callback('SUBSCRIBED');return this}};return channel},
   removeChannel(c){channels.delete(c)},
   from(){const query={select(){return this},eq(){return this},order(){return this},limit(){return Promise.resolve({data:[...rows].reverse(),error:null})}};return query}
  };
  const fetcher=async(url,opts)=>{
   const x=JSON.parse(opts.body);
   if(x.action==='join')return Response.json({id:name,movieKey:'venice kiss (2027)',nickname:name,shared:false});
   if(x.action==='send'){
    attempts.push(x.requestId);
    if(!requests.has(x.requestId)){
     const row={id:crypto.randomUUID(),movie_key:'venice kiss (2027)',author_id:name,author:name,kind:'user',body:x.body,created_at:new Date().toISOString(),verified:false};
     requests.set(x.requestId,row);rows.push(row);for(const c of channels)c.callback();
    }
    if(failOnce){failOnce=false;throw Error('connection lost after database commit')}
    return Response.json(requests.get(x.requestId));
   }
   return Response.json(true);
  };
  return createLiveChat({movie:{title:'Venice Kiss',release_year:2027},nickname:name,supabase:api,fetcher});
 }
 const a=await make('Nick'),b=await make('Jenny');let received=[];
 try{
  b.subscribe(messages=>received=messages);await sleep();
  await assert.rejects(()=>a.sendPreset('luck'),/retry/i);
  await sleep();assert.equal(received.length,1);
  await a.sendPreset('luck');await sleep();assert.equal(received.length,1);assert.equal(attempts[0],attempts[1]);
  await a.send('That was a trope!');await sleep();assert.equal(received.length,2);
 }finally{a.close();b.close()}
});
