// Explicitly local-only preview. BroadcastChannel is NOT an auth or security
// boundary and is never used as production chat. No network, credentials,
// game details, storage, or global APIs; disposable messages only.
import {chatNickname,chatBody,validPreviewMessage,mergeChatMessages} from '../engine/chatState.mjs';
import {celebrationText,validCelebration} from '../engine/chatCelebrations.mjs';

export const CHAT_PRESETS=Object.freeze([
 Object.freeze({id:'luck',text:'Good luck, everyone!'}),
 Object.freeze({id:'trope',text:'That’s a trope!'}),
 Object.freeze({id:'cheesy',text:'So cheesy! 🧀'}),
 Object.freeze({id:'congrats',text:'Congratulations!'})
]);
export function createPreviewChat({movieKey,nickname,channelFactory=name=>new BroadcastChannel(name),idFactory=()=>crypto.randomUUID(),now=()=>Date.now()}){
 if(!movieKey)throw Error('Choose a movie with a verified release year.');
 const author=chatNickname(nickname),authorId=idFactory();
 const channel=channelFactory('romantiverse-local-chat-preview-v1:'+movieKey);
 let closed=false,messages=[],listeners=new Set(),sent=[],muted=new Set(),seen=new Map();
 function accept(incoming,history=false){
  if(closed||!Array.isArray(incoming))return;
  const valid=incoming.slice(-100).filter(m=>validPreviewMessage(m,movieKey,now()));
  const cutoff=now()-24*60*60*1000;
  for(const [id,time] of seen)if(time<cutoff)seen.delete(id);
  const fresh=[];
  for(const m of valid)if(!seen.has(m.id)){seen.set(m.id,now());fresh.push(m)}
  // History/backfill and repeated packets never animate. Bound memory independently of the 100-row conversation.
  if(seen.size>4096)for(const id of [...seen.keys()].slice(0,seen.size-4096))seen.delete(id);
  messages=mergeChatMessages(messages,fresh);
  for(const listener of listeners){try{listener(messages,history,history?[]:fresh)}catch{/* A broken view must not interrupt message delivery. */}}
 }
 const onMessage=event=>{
  const packet=event.data;
  if(packet?.type==='hello'){try{channel.postMessage({type:'history',to:packet.from,messages})}catch{/* A history response can fail without disrupting play. */}}
  else if(packet?.type==='history'&&packet.to===authorId)accept(packet.messages,true);
  else if(packet?.type==='message')accept([packet.message]);
 };
 channel.addEventListener('message',onMessage);
 try{channel.postMessage({type:'hello',from:authorId})}catch{channel.removeEventListener('message',onMessage);channel.close();throw Error('Chat could not connect. Try joining again.')}
 function waitMs(){
  const time=now();sent=sent.filter(stamp=>time-stamp<60000);
  const recent=sent.filter(stamp=>time-stamp<10000);
  return Math.max(0,sent.length>=20?sent[0]+60000-time:0,recent.length>=3?recent[0]+10000-time:0);
 }
 function send(value,kind='user',milestone=null){
  if(closed)throw Error('Join chat before sending.');
  const time=now();
  if(kind==='user'&&waitMs()>0)throw Error('Please wait a few seconds before sending more messages.');
  const body=chatBody(value);
  const message={id:milestone?.id||idFactory(),movieKey,authorId,author,kind,body,createdAt:time,...(milestone?{celebration:{count:milestone.count,blackout:milestone.blackout,first:milestone.first}}:{})};
  if(seen.has(message.id))return message;
  try{channel.postMessage({type:'message',message})}catch{throw Error('Message could not be sent. Please try again.')}
  if(kind==='user')sent.push(time);
  accept([message]);
  return message;
 }
 return {
  author,authorId,
  subscribe(listener){listeners.add(listener);listener(messages,true,[]);return()=>listeners.delete(listener)},
  send(value){return send(value)},
  waitMs,
  sendPreset(id){const preset=CHAT_PRESETS.find(item=>item.id===id);if(!preset)throw Error('Choose a prepared message.');return send(preset.text)},
  announce(event){if(!validCelebration(event)||typeof event.id!=='string'||event.id.length>64)throw Error('Invalid Bingo milestone.');return send(celebrationText(event)+' (preview, self-reported)','bingo',event)},
  mute(authorId){muted.add(authorId);return [...muted]},
  // Reports deliberately remain local: this preview is not moderated public chat.
  report(){return 'Report simulated — no report was sent to a moderator.'},
  close(){if(closed)return;closed=true;listeners.clear();channel.removeEventListener('message',onMessage);channel.close()}
 };
}
