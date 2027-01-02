// Explicitly local-only preview. BroadcastChannel is NOT an auth or security
// boundary and is never used as production chat. No network, credentials,
// game details, storage, or global APIs; disposable messages only.
import {chatNickname,chatBody,validPreviewMessage,mergeChatMessages} from '../engine/chatState.mjs';
import {celebrationText,validCelebration} from '../engine/chatCelebrations.mjs';

export function createPreviewChat({movieKey,nickname,channelFactory=name=>new BroadcastChannel(name),idFactory=()=>crypto.randomUUID(),now=()=>Date.now()}){
 if(!movieKey)throw Error('Choose a movie with a verified release year.');
 const author=chatNickname(nickname),authorId=idFactory();
 const channel=channelFactory('romantiverse-local-chat-preview-v1:'+movieKey);
 let closed=false,messages=[],listeners=new Set(),sent=[],muted=new Set(),seen=new Map();
 function accept(incoming,history=false){
  if(closed||!Array.isArray(incoming))return;
  const valid=incoming.slice(-100).filter(m=>validPreviewMessage(m,movieKey));
  const cutoff=now()-24*60*60*1000;
  for(const [id,time] of seen)if(time<cutoff)seen.delete(id);
  const fresh=[];
  for(const m of valid)if(!seen.has(m.id)){seen.set(m.id,now());fresh.push(m)}
  // History/backfill and repeated packets never animate. Bound memory independently of the 100-row conversation.
  if(seen.size>4096)for(const id of [...seen.keys()].slice(0,seen.size-4096))seen.delete(id);
  messages=mergeChatMessages(messages,fresh);
  for(const listener of listeners)listener(messages,history,history?[]:fresh);
 }
 const onMessage=event=>{
  const packet=event.data;
  if(packet?.type==='hello')channel.postMessage({type:'history',to:packet.from,messages});
  else if(packet?.type==='history'&&packet.to===authorId)accept(packet.messages,true);
  else if(packet?.type==='message')accept([packet.message]);
 };
 channel.addEventListener('message',onMessage);
 channel.postMessage({type:'hello',from:authorId});
 function send(value,kind='user',milestone=null){
  if(closed)throw Error('Join chat before sending.');
  const time=now();
  sent=sent.filter(stamp=>time-stamp<60000);
  if(kind==='user'&&(sent.length>=20||sent.filter(stamp=>time-stamp<10000).length>=3))throw Error('Please wait a few seconds before sending more messages.');
  const body=chatBody(value);
  if(kind==='user')sent.push(time);
  const message={id:milestone?.id||idFactory(),movieKey,authorId,author,kind,body,createdAt:time,...(milestone?{celebration:{count:milestone.count,blackout:milestone.blackout,first:milestone.first}}:{})};
  if(seen.has(message.id))return message;
  accept([message]);
  channel.postMessage({type:'message',message});
  return message;
 }
 return {
  author,authorId,
  subscribe(listener){listeners.add(listener);listener(messages,true,[]);return()=>listeners.delete(listener)},
  send(value){return send(value)},
  announce(event){if(!validCelebration(event)||typeof event.id!=='string'||event.id.length>64)throw Error('Invalid Bingo milestone.');return send(celebrationText(event)+' (preview, self-reported)','bingo',event)},
  mute(authorId){muted.add(authorId);return [...muted]},
  // Reports deliberately remain local: this preview is not moderated public chat.
  report(){return 'Report simulated — no report was sent to a moderator.'},
  close(){if(closed)return;closed=true;listeners.clear();channel.removeEventListener('message',onMessage);channel.close()}
 };
}
