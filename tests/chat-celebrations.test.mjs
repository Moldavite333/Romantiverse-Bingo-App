import test from 'node:test';
import assert from 'node:assert/strict';
import {celebrationSnapshot,advanceCelebrations,celebrationText,createCelebrationLedger,CELEBRATION_MS} from '../src/engine/chatCelebrations.mjs';
const nonce='12345678-1234-1234-1234-123456789012';
const initial={nonce,mask:0,blackout:false};
const row=[0,1,2,3,4],second=[5,6,7,8,9];
const snapshot=marks=>celebrationSnapshot(marks,true);
const memory=()=>{const data=new Map();return {getItem:k=>data.get(k)||null,setItem:(k,v)=>data.set(k,v)}};
test('every distinct line is celebrated, never the same line after undo',()=>{
 const one=advanceCelebrations(initial,snapshot(row),true);
 assert.equal(one.event.count,1);assert.equal(one.event.first,true);
 const two=advanceCelebrations(one.next,snapshot([...row,...second]),true);
 assert.equal(two.event.count,1);assert.equal(two.event.first,false);
 assert.notEqual(one.event.id,two.event.id);
 const undo=advanceCelebrations(two.next,snapshot([]),true);
 assert.equal(undo.event,null);
 assert.equal(advanceCelebrations(undo.next,snapshot([...row,...second]),true).event,null);
});
test('multiple simultaneous lines aggregate into one event; blackout is independently deduplicated',()=>{
 const both=advanceCelebrations(initial,snapshot([...row,...second]),true);
 assert.equal(both.event.count,2);assert.match(celebrationText(both.event),/2 Bingos/);
 const all=Array.from({length:25},(_,i)=>i);
 const black=advanceCelebrations(both.next,snapshot(all),true);
 assert.equal(black.event.count,10);assert.equal(black.event.blackout,true);
 assert.match(celebrationText(black.event),/Cheesy Blackout/);
 assert.equal(advanceCelebrations(black.next,snapshot(all),true).event,null);
 const previouslyAll={...initial,mask:4095};const final=advanceCelebrations(previouslyAll,snapshot(all),true);
 assert.equal(final.event.count,0);assert.equal(final.event.blackout,true);
});
test('free center lines and full card are counted without modifying marks',()=>{
 const diagonal=[0,6,18,24];assert.equal(snapshot(diagonal).mask,1<<10);
 assert.equal(celebrationSnapshot(diagonal,false).mask,0);
 const marks=Array.from({length:25},(_,i)=>i).filter(i=>i!==12);
 assert.equal(snapshot(marks).blackout,true);assert.equal(celebrationSnapshot(marks,false).blackout,false);
});
test('ledger consumes opt-outs and historical wins, persists across reload and separates cards',async()=>{
 const storage=memory(),options={storage,idFactory:()=>nonce,locks:null};
 const a=createCelebrationLedger({...options,cardId:'a'});
 assert.equal(await a.observe(snapshot(row),true),null,'mount does not replay an existing win');
 assert.equal(await a.observe(snapshot([...row,...second]),false),null,'opt out');
 assert.equal(await a.observe(snapshot([]),true),null);
 const reload=createCelebrationLedger({...options,cardId:'a'});
 assert.equal(await reload.observe(snapshot([]),true),null);
 assert.equal(await reload.observe(snapshot([...row,...second]),true),null,'prior line after reload');
 const b=createCelebrationLedger({...options,cardId:'b'});
 await b.observe(snapshot([]),false);
 assert.equal((await b.observe(snapshot(row),true)).count,1);
});
test('rapid queued snapshots preserve every new line and shared storage prevents duplicate reports',async()=>{
 const storage=memory(),opts={storage,idFactory:()=>nonce,cardId:'same',locks:null};
 const a=createCelebrationLedger(opts),b=createCelebrationLedger(opts);
 await Promise.all([a.observe(snapshot([])),b.observe(snapshot([]))]);
 const results=await Promise.all([a.observe(snapshot(row),true),b.observe(snapshot(row),true),a.observe(snapshot([...row,...second]),true)]);
 assert.deepEqual(results.map(e=>e?.count??0),[1,0,1]);
});
test('unavailable persistence fails closed without interrupting play; duration is five seconds',async()=>{
 const ledger=createCelebrationLedger({cardId:'x',storage:{getItem:()=>null,setItem:()=>{throw Error('denied')}},idFactory:()=>nonce,locks:null});
 assert.equal(await ledger.observe(snapshot([]),true),null);
 assert.equal(await ledger.observe(snapshot(row),true),null);
 assert.equal(CELEBRATION_MS,5000);
});
