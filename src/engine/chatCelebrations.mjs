// Movie Chat preview ledger. Independent of game scoring and room state.
// Card identifiers remain local; only a random nonce + milestone mask is sent.
import {LINES} from './bingo.mjs';
export const CELEBRATION_MS=5000;
const ALL_LINES=(1<<LINES.length)-1;
export function celebrationSnapshot(marked,free=true){
 const marks=new Set(Array.isArray(marked)?marked.filter(i=>Number.isInteger(i)&&i>=0&&i<25):[]);
 if(free)marks.add(12);
 return {mask:LINES.reduce((mask,line,i)=>line.every(index=>marks.has(index))?mask|(1<<i):mask,0),blackout:marks.size===25};
}
const countBits=mask=>{let n=0;for(;mask;mask>>>=1)n+=mask&1;return n};
export function advanceCelebrations(previous,snapshot,enabled){
 const mask=(previous.mask|snapshot.mask)&ALL_LINES;
 const fresh=(snapshot.mask&~previous.mask)&ALL_LINES;
 const blackout=Boolean(snapshot.blackout&&!previous.blackout);
 const next={...previous,mask,blackout:Boolean(previous.blackout||snapshot.blackout)};
 const event=enabled&&(fresh||blackout)?{
  id:previous.nonce+':'+fresh.toString(16)+(blackout?':b':''),
  count:countBits(fresh),blackout,first:previous.mask===0
 }:null;
 return {next,event};
}
export function validCelebration(event){
 return !!event&&Number.isInteger(event.count)&&event.count>=0&&event.count<=12&&typeof event.blackout==='boolean'&&
  typeof event.first==='boolean'&&(event.count>0||event.blackout);
}
export function celebrationText(event){
 if(!validCelebration(event))throw Error('Invalid Bingo milestone.');
 const count=event.count;
 if(event.blackout)return 'Achieved a Cheesy Blackout!'+(count?' ('+count+' new Bingo'+(count===1?'':'s')+')':'');
 if(count>1)return 'Just scored '+count+(event.first?'':' more')+' Bingos!';
 return event.first?'Just got BINGO!':'Just got another BINGO!';
}
// Serialize same-card observations across tabs when Web Locks is available.
// Storage failures fail closed for announcements, rather than risk replaying old wins.
export function createCelebrationLedger({cardId,storage,idFactory=()=>crypto.randomUUID(),locks=globalThis.navigator?.locks}){
 const key='romantiverse-chat-celebrations-v1:'+encodeURIComponent(cardId);
 let queue=Promise.resolve(),initialized=false;
 function step(snapshot,enabled){
  try{
   if(!storage)return null;
   const raw=storage.getItem(key);
   let record=raw?JSON.parse(raw):null;
   if(!record||typeof record.nonce!=='string'||!/^[a-f0-9-]{36}$/i.test(record.nonce)||!Number.isInteger(record.mask)||record.mask<0||record.mask>ALL_LINES||typeof record.blackout!=='boolean')
    record={nonce:idFactory(),mask:0,blackout:false};
   // A newly-mounted card never broadcasts the wins already visible at mount.
   const {next,event}=advanceCelebrations(record,snapshot,initialized&&enabled);
   storage.setItem(key,JSON.stringify(next));
   initialized=true;
   return event;
  }catch{return null}
 }
 return {observe(snapshot,enabled=false){
  const run=()=>locks?.request?locks.request(key,()=>step(snapshot,enabled)):step(snapshot,enabled);
  const result=queue.then(run).catch(()=>null);
  queue=result;return result;
 }};
}
