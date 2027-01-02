// Local multiplayer messaging audit. All external traffic is intercepted; never contacts production.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
import aliases from '../src/engine/roomIllustrationAliases.json' with {type:'json'};
import {winningLines} from '../src/engine/bingo.mjs';
const base='/';
const root=resolve('dist-chat-preview');
const mime={'.html':'text/html','.css':'text/css','.js':'text/javascript','.svg':'image/svg+xml','.json':'application/json','.webmanifest':'application/manifest+json','.webp':'image/webp','.png':'image/png'};
const server=createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  if(!pathname.startsWith(base))throw Error('Outside app');
  const file=resolve(root,pathname.slice(base.length)||'index.html');
  if(!file.startsWith(root+sep)&&file!==resolve(root,'index.html'))throw Error('Outside build');
  const bytes=await readFile(file);
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});
  res.end(bytes);
 }catch{res.writeHead(404);res.end('Not found')}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const appUrl='http://127.0.0.1:'+server.address().port+base;
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
const code='AB7K2XY',poster='https://image.tmdb.org/t/p/w780/approved-test.jpg';
const labels=Object.keys(aliases);
const hostCard=Array.from({length:25},(_,i)=>({id:i===12?'free':'cheese-'+i,label:i===12?'FREE SPACE':labels[i],category:i===12?'free':'cheese'}));
const guestCard=Array.from({length:25},(_,i)=>({id:i===12?'free':'seasonal-'+i,label:i===12?'FREE SPACE':labels[i+30],category:i===12?'free':'seasonal'}));
let room={code,host_player_id:'host',movie_title:'Autumn Dreams',movie_collection:'Fall',poster_url:poster,release_year:2015,season:'Fall',mode:'classic',status:'lobby',players:[{id:'host',name:'Nick',lines:0,marked:1}]};
const snapshots={host:{card:hostCard,marked:[12],revision:0},guest:{card:guestCard,marked:[12],revision:0}};
let disconnected=false,creates=0,joins=0;
function playerResponse(id){const snap=snapshots[id];return {room:{...room,players:room.players.map(p=>({...p,marked:snapshots[p.id].marked.length,lines:winningLines(snapshots[p.id].marked,true).length}))},player_id:id,card:snap.card,marked:[...snap.marked],revision:snap.revision}}
function responseFor(body){
 const action=body.action;
 if(action==='create'){
  creates++;
  room={...room,movie_title:body.movie_title,movie_collection:body.movie_collection,poster_url:body.poster_url||poster,season:body.season,mode:body.mode,status:'lobby'};
  snapshots.host={card:hostCard,marked:[12],revision:0};
  return {...playerResponse('host'),token:'a'.repeat(64)};
 }
 if(action==='preview')return {room:{...room,players:[]}};
 if(action==='join'){
  joins++;
  room={...room,players:[...room.players,{id:'guest',name:body.name,lines:0,marked:1}]};
  snapshots.guest={card:guestCard,marked:[12],revision:0};
  return {...playerResponse('guest'),token:'b'.repeat(64)};
 }
 const id=body.token?.startsWith('b')?'guest':'host';
 if(action==='start'){room={...room,status:'playing'};return playerResponse(id)}
 if(action==='finish'){room={...room,status:'finished'};return playerResponse(id)}
 if(action==='mark'){
  const snap=snapshots[id];
  assert.equal(body.revision,snap.revision,'Client must use latest player revision');
  assert.equal(room.status,'playing');
  const marks=new Set(snap.marked);
  marks.has(body.index)?marks.delete(body.index):marks.add(body.index);
  snap.marked=[...marks].sort((a,b)=>a-b);snap.revision++;
  return playerResponse(id);
 }
 return playerResponse(id);
}
const trayClaims=new Map();
async function contextFor(width,mobile){
 const context=await browser.newContext({viewport:{width,height:844},isMobile:mobile,hasTouch:mobile});
 const page=await context.newPage(),errors=[];
 page.on('pageerror',e=>errors.push(e.message));
 await context.route('**/*',r=>r.request().url().startsWith(appUrl)?r.continue():r.abort());
 await context.route('https://*.supabase.co/**',async route=>{
  const url=route.request().url();
  if(url.endsWith('/functions/v1/game-room')){
   const headers={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Headers':'content-type,apikey,authorization','Access-Control-Allow-Methods':'POST,OPTIONS'};
   if(route.request().method()==='OPTIONS')return route.fulfill({status:204,headers,body:''});
   const payload=JSON.parse(route.request().postData()||'{}');
   if(disconnected&&payload.action==='state')return route.abort('internetdisconnected');
   if(payload.action==='mark')await new Promise(resolve=>setTimeout(resolve,150));
   return route.fulfill({status:200,contentType:'application/json',headers,body:JSON.stringify(responseFor(payload))});
  }
  if(url.endsWith('/rpc/cheese_tray_save')){
   const payload=route.request().postDataJSON();
   const key=payload.p_nickname.toLowerCase();
   const owner=trayClaims.get(key);
   if(owner&&owner!==payload.p_device)return route.fulfill({status:400,json:{message:'That nickname is taken. Choose another one.'}});
   trayClaims.set(key,payload.p_device);
   return route.fulfill({json:{nickname:payload.p_nickname}});
  }
  if(url.includes('bingo-public-posters'))return route.fulfill({status:200,contentType:'application/json',body:JSON.stringify({version:1,movies:[{title:'Autumn Dreams',release_year:2015,season:'Fall',poster_url:poster}]})});
  return route.fulfill({status:200,contentType:'application/json',body:'[]'});
 });
 await context.route('https://www.wikidata.org/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"search":[]}'}));
 await context.route('https://image.tmdb.org/**',r=>r.fulfill({status:200,contentType:'image/svg+xml',body:'<svg xmlns="http://www.w3.org/2000/svg" width="200" height="300"><rect width="200" height="300" fill="#633"/></svg>'}));
 await context.route('https://fonts.googleapis.com/**',r=>r.abort());
 await context.route('https://fonts.gstatic.com/**',r=>r.abort());
 await page.addInitScript(()=>{
  const Audio=window.AudioContext;
  window.winSounds=0;
  if(Audio)window.AudioContext=class extends Audio{
   createBufferSource(){
    const voice=super.createBufferSource(),start=voice.start.bind(voice);
    voice.start=(...args)=>{if(Math.abs((voice.buffer?.duration||0)-5.2)<.02)window.winSounds++;return start(...args)};
    return voice;
   }
  };
  Object.defineProperty(navigator,'share',{configurable:true,value:async data=>{window.__shares=(window.__shares||[]).concat([data])}});
  Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('Samsung clipboard denied')}}});
 });
 return {context,page,errors};
}

try{
 const host=await contextFor(390,true);
 const h=host.page;
 await h.goto(appUrl,{waitUntil:'domcontentloaded'});
 await h.getByRole('button',{name:'Play Together'}).click();
 await h.locator('#host-nickname').fill('Nick');
 await h.locator('#host-movie-search').fill('Autumn Dreams');
 await h.locator('.room-movie-options button').filter({hasText:'Autumn Dreams'}).first().click();
 await h.getByRole('button',{name:'Create Room'}).click();
 const link=h.locator('#room-invite-url');await link.waitFor();
 const invite=await link.inputValue();
 assert.equal(new URL(invite).search,'?room='+code);
 // Confirm a real user click sends the full invitation to the native share API.
 await h.getByRole('button',{name:'Share Invite',exact:true}).click();
 await h.waitForFunction(()=>window.__shares?.length===1);
 const full=await h.locator('#room-invite-message').inputValue();
 assert.equal(await h.evaluate(()=>window.__shares[0].text),full);
 await h.evaluate(()=>{Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async value=>{window.__copied=value}}});document.execCommand=()=>false});
 await h.getByRole('button',{name:'Copy Invitation Text',exact:true}).click();
 assert.equal(await h.evaluate(()=>window.__copied),full);
 // Simulate denial and a stalled share; full-text manual fallback remains available.
 await h.evaluate(()=>{Object.defineProperty(navigator,'share',{configurable:true,value:()=>new Promise(()=>{})});Object.defineProperty(navigator,'clipboard',{configurable:true,value:{writeText:async()=>{throw Error('denied')}}})});
 await h.getByRole('button',{name:'Share Invite',exact:true}).click();
 assert.equal(await h.getByRole('button',{name:'Share Invite',exact:true}).isDisabled(),true);
 await h.getByRole('button',{name:'Copy Invitation Text',exact:true}).click();
 await h.getByText(/Clipboard unavailable. Long-press/).waitFor();
 assert.equal(await h.locator('#room-invite-message').inputValue(),full);
 // Use same browser origin/context for local BroadcastChannel, separate tabs
 // with independent room credentials; clear only the fixture's device fallback.
 await h.evaluate(()=>localStorage.removeItem('romantiverse-room-v1'));
 const g=await host.context.newPage();await g.setViewportSize({width:1280,height:844});
 g.on('pageerror',e=>host.errors.push(e.message));
 await g.goto(invite,{waitUntil:'domcontentloaded'});
 await g.locator('#join-nickname').fill('Jenny');
 await g.getByRole('button',{name:'Join Game',exact:true}).click();
 await g.locator('.live-board').waitFor();
 await h.getByRole('button',{name:'Start Movie (host only)'}).click();
 await h.locator('.live-game-table.board-screen').waitFor();await g.locator('.live-game-table.board-screen').waitFor();
 assert.equal(await h.locator('.live-board .square').count(),25);assert.equal(await g.locator('.live-board .square').count(),25);
 async function join(page,nickname){
  await page.getByRole('button',{name:'Movie Chat',exact:true}).click();
  assert.equal(await page.getByRole('textbox',{name:'Nickname'}).inputValue(),nickname);
  await page.getByRole('button',{name:'Join preview chat'}).click();
  await page.getByRole('textbox',{name:'Message',exact:true}).waitFor();
 }
 await join(h,'Nick');await join(g,'Jenny');
 const draft=h.getByRole('textbox',{name:'Message',exact:true});
 await draft.fill('My unsent draft');
 await h.getByRole('button',{name:'Good luck, everyone!',exact:true}).click();
 await g.getByRole('log').getByText('Good luck, everyone!',{exact:true}).waitFor();
 assert.equal(await draft.inputValue(),'My unsent draft');
 // Transport exception must leave draft intact and not show a phantom.
 await h.evaluate(()=>{window.__originalPost=BroadcastChannel.prototype.postMessage;BroadcastChannel.prototype.postMessage=function(packet){if(packet.type==='message')throw Error('simulated');return window.__originalPost.call(this,packet)}});
 await h.getByRole('button',{name:'Send',exact:true}).click();
 await h.getByText('Message could not be sent. Please try again.',{exact:true}).waitFor();
 assert.equal(await draft.inputValue(),'My unsent draft');
 assert.equal(await h.getByRole('log').getByText('My unsent draft',{exact:true}).count(),0);
 await h.evaluate(()=>{BroadcastChannel.prototype.postMessage=window.__originalPost});
 await h.getByRole('button',{name:'Send',exact:true}).click();
 await g.getByRole('log').getByText('My unsent draft',{exact:true}).waitFor();
 assert.equal(await draft.inputValue(),'');
 await h.getByRole('button',{name:'So cheesy! 🧀',exact:true}).click();
 await g.getByRole('log').getByText('So cheesy! 🧀',{exact:true}).waitFor();
 assert.ok(await h.getByRole('button',{name:'Congratulations!',exact:true}).isDisabled());
 await h.getByText(/Chat cooldown/).waitFor();
 // Continue marking while chat is open/cooling down, with server mock revision.
 await g.locator('.live-board .square').nth(0).click();
 await g.waitForFunction(()=>document.querySelector('.live-board .square').getAttribute('aria-pressed')==='true');
 assert.deepEqual(snapshots.guest.marked,[0,12]);assert.deepEqual(snapshots.host.marked,[12]);
 await h.getByRole('button',{name:'Close movie chat'}).click();
 await g.getByRole('button',{name:'Congratulations!',exact:true}).click();
 await h.getByRole('button',{name:/Movie Chat, 1 unread/}).waitFor();
 await h.getByRole('button',{name:/Movie Chat, 1 unread/}).click();
 await h.getByRole('log').getByText('Congratulations!',{exact:true}).waitFor();
 assert.equal(await h.getByRole('log').getByText('My unsent draft',{exact:true}).count(),1);
 assert.deepEqual(host.errors,[]);
 console.log('Multiplayer messaging audit passed: host and guest, native share, complete prepared invite, denied and stalled sharing, quick send, typed send, draft retention, retry, cooldown, unread and independent marking; zero uncaught page errors.');
}finally{await browser.close();await new Promise(ok=>server.close(ok))}
