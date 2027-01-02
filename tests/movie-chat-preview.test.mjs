import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {chatMovieKey,chatNickname,chatBody,mergeChatMessages,receiveChat} from '../src/engine/chatState.mjs';
import {createPreviewChat,CHAT_PRESETS} from '../src/services/movieChatPreview.mjs';
const key=chatMovieKey({title:'Venice Kiss',release_year:2027});
test('movie identity ignores season, game mode, and title casing, but requires a year',()=>{
 assert.equal(key,chatMovieKey({title:'  VENICE   Kiss ',release_year:2027,season:'Winter',mode:'chase'}));
 assert.notEqual(key,chatMovieKey({title:'Venice Kiss',release_year:2026}));
 assert.equal(chatMovieKey({title:'Venice Kiss'}),null);
 assert.equal(chatMovieKey({title:'',release_year:2027}),null);
});
test('nickname and message validation are bounded; reserved names and links rejected',()=>{
 assert.equal(chatNickname(' Movie  Fan '),'Movie Fan');
 for(const invalid of ['<script>','System','Moderator','', 'a'.repeat(33)]) assert.throws(()=>chatNickname(invalid));
 assert.equal(chatBody('  That was cheesy!  '),'That was cheesy!');
 for(const invalid of ['', 'a'.repeat(301),'https://example.com','abc\u0000def','abc\u202Edef'])assert.throws(()=>chatBody(invalid));
 // HTML is plain React text in the component; never insert HTML.
 assert.equal(chatBody('<img onerror=alert(1)>'),'<img onerror=alert(1)>');
});
const msg=(id,authorId,createdAt=1)=>({id,movieKey:key,authorId,author:'Fan',kind:'user',body:id,createdAt});
test('duplicate delivery is idempotent and stable, with bounded history',()=>{
 assert.deepEqual(mergeChatMessages([msg('a','1')],[msg('a','2'),msg('b','2',0)]).map(m=>m.id),['b','a']);
 assert.equal(mergeChatMessages([],Array.from({length:110},(_,i)=>msg(String(i),'1',i))).length,100);
});
test('unread tracks other authors only, ignores duplicate and muted messages, clears when read',()=>{
 const start={messages:[],unread:[]};
 const state=receiveChat(start,[msg('me','1'),msg('other','2'),msg('muted','3')],{selfId:'1',muted:['3']});
 assert.deepEqual(state.unread,['other']);
 assert.deepEqual(receiveChat(state,[msg('other','2')],{selfId:'1'}).unread,['other']);
 assert.deepEqual(receiveChat(state,[],{selfId:'1',readNow:true}).unread,[]);
});
function fakeChannels(){
 const rooms=new Map();
 return name=>{
  let group=rooms.get(name);if(!group){group=new Set();rooms.set(name,group)}
  const handlers=new Set();
  const channel={postMessage(data){for(const other of group)if(other!==channel)queueMicrotask(()=>other.receive(structuredClone(data)))},receive(data){for(const handler of handlers)handler({data})},addEventListener(type,handler){handlers.add(handler)},removeEventListener(type,handler){handlers.delete(handler)},close(){handlers.clear();group.delete(channel)}};
  group.add(channel);return channel;
 }
}
const tick=()=>new Promise(resolve=>setImmediate(resolve));
test('two independent preview clients for one movie exchange messages, another movie does not; close stops delivery',async()=>{
 const channelFactory=fakeChannels();let n=0;const idFactory=()=>String(++n);
 const first=createPreviewChat({movieKey:key,nickname:'Nick',channelFactory,idFactory});
 const second=createPreviewChat({movieKey:key,nickname:'Jenny',channelFactory,idFactory});
 const other=createPreviewChat({movieKey:'other (2027)',nickname:'Other',channelFactory,idFactory});
 let seen=[],unrelated=[];second.subscribe(messages=>seen=messages);other.subscribe(messages=>unrelated=messages);
 first.send('Almost a kiss!');
 await tick();assert.equal(seen[0].body,'Almost a kiss!');assert.equal(seen.length,1);assert.equal(unrelated.length,0);
 const third=createPreviewChat({movieKey:key,nickname:'Third',channelFactory,idFactory});let history=[];third.subscribe(messages=>history=messages);
 await tick();assert.equal(history.length,1);
 first.announce({id:'win-1',count:1,blackout:false,first:true});await tick();assert.equal(seen[1].kind,'bingo');assert.match(seen[1].body,/self-reported/);
 second.close();first.send('Closed');await tick();assert.equal(seen.length,2);
 first.close();third.close();other.close();
});
test('preview send rate limits and simulated reporting do not touch game',()=>{
 const chat=createPreviewChat({movieKey:key,nickname:'Fan',channelFactory:fakeChannels()});
 chat.send('1');chat.send('2');chat.send('3');assert.throws(()=>chat.send('4'),/wait/);
 assert.match(chat.report(),/simulated/);chat.close();assert.throws(()=>chat.send('5'),/Join/);
});
test('preview is explicitly opt-in and integrated only in board controls',()=>{
 const component=readFileSync(new URL('../src/MovieChat.jsx',import.meta.url),'utf8');
 const transport=readFileSync(new URL('../src/services/movieChatPreview.mjs',import.meta.url),'utf8');
 const board=readFileSync(new URL('../src/BoardScreenButton.jsx',import.meta.url),'utf8');
 assert.match(component,/VITE_MOVIE_CHAT_PREVIEW==='true'/);
 assert.match(component,/if\(!movieChatPreviewEnabled&&!movieChatLiveEnabled\)return null/);
 assert.match(component,/Local preview only/);
 assert.doesNotMatch(component,/dangerouslySetInnerHTML/);
 assert.doesNotMatch(transport,/fetch\(|localStorage|sessionStorage/);
 assert.match(board,/<MovieChat movie=\{chatMovie\}/);
});

test('rapid distinct milestones are not throttled by ordinary chat, and repeated event IDs do not reanimate',async()=>{
 const channelFactory=fakeChannels();let n=0;const idFactory=()=>String(++n);
 const first=createPreviewChat({movieKey:key,nickname:'Nick',channelFactory,idFactory});
 const second=createPreviewChat({movieKey:key,nickname:'Jenny',channelFactory,idFactory});
 let live=[];second.subscribe((messages,history,fresh)=>{if(!history)live.push(...fresh)});
 for(let i=0;i<5;i++)first.announce({id:'milestone-'+i,count:1,blackout:false,first:i===0});
 first.announce({id:'milestone-0',count:1,blackout:false,first:true});
 await tick();assert.equal(live.length,5);
 const third=createPreviewChat({movieKey:key,nickname:'Other',channelFactory,idFactory});
 let replay=[];third.subscribe((messages,history,fresh)=>replay.push(...fresh));
 await tick();assert.equal(replay.length,0);
 first.close();second.close();third.close();
});
test('simultaneous wins by different players remain independent and each delivers exactly once',async()=>{
 const channelFactory=fakeChannels();let n=0;const idFactory=()=>String(++n);
 const first=createPreviewChat({movieKey:key,nickname:'Nick',channelFactory,idFactory});
 const second=createPreviewChat({movieKey:key,nickname:'Jenny',channelFactory,idFactory});
 const watcher=createPreviewChat({movieKey:key,nickname:'MovieFan',channelFactory,idFactory});
 let wins=[];watcher.subscribe((messages,history,fresh)=>wins.push(...fresh.filter(m=>m.kind==='bingo')));
 await tick();
 await Promise.all([
  Promise.resolve().then(()=>first.announce({id:'card-one:1',count:1,first:true,blackout:false})),
  Promise.resolve().then(()=>second.announce({id:'card-two:3',count:2,first:true,blackout:false}))
 ]);
 await tick();
 assert.equal(wins.length,2);
 assert.deepEqual(wins.map(m=>[m.author,m.celebration.count]).sort(),[['Jenny',2],['Nick',1]]);
 first.close();second.close();watcher.close();
});

test('prepared and typed messages share a rate limit, NFC text and emoji are preserved',async()=>{
 let time=Date.now();const channelFactory=fakeChannels();
 const a=createPreviewChat({movieKey:key,nickname:'Nick',channelFactory,now:()=>time});
 const b=createPreviewChat({movieKey:key,nickname:'Jenny',channelFactory,now:()=>time});
 let received=[];b.subscribe(messages=>received=messages);
 a.sendPreset('luck');a.send('Family 👨‍👩‍👧‍👦');a.sendPreset('cheesy');
 assert.equal(a.waitMs(),10000);
 assert.throws(()=>a.sendPreset('congrats'),/wait/);
 time+=10000;assert.equal(a.waitMs(),0);
 a.sendPreset('congrats');await tick();
 assert.deepEqual(new Set(received.map(m=>m.body)),new Set([CHAT_PRESETS[0].text,'Family 👨‍👩‍👧‍👦',CHAT_PRESETS[2].text,CHAT_PRESETS[3].text]));
 assert.throws(()=>a.sendPreset('fake'),/prepared/);
 a.close();b.close();
});
test('failed transport never creates a phantom message or consumes a rate slot; retry succeeds',()=>{
 let fail=false;const channel={postMessage(packet){if(fail&&packet.type==='message')throw Error('closed')},addEventListener(){},removeEventListener(){},close(){}};
 const chat=createPreviewChat({movieKey:key,nickname:'Fan',channelFactory:()=>channel});
 let messages=[];chat.subscribe(rows=>messages=rows);
 fail=true;assert.throws(()=>chat.sendPreset('luck'),/try again/);assert.equal(messages.length,0);assert.equal(chat.waitMs(),0);
 fail=false;chat.sendPreset('luck');chat.send('Two');chat.send('Three');assert.equal(messages.length,3);assert.ok(chat.waitMs()>0);
 chat.close();
});
test('failed initial connection closes its channel',()=>{
 let closed=false;
 assert.throws(()=>createPreviewChat({movieKey:key,nickname:'Fan',channelFactory:()=>({postMessage(){throw Error('broken')},addEventListener(){},removeEventListener(){},close(){closed=true}})}),/connect/);
 assert.equal(closed,true);
});
