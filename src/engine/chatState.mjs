import {validCelebration} from './chatCelebrations.mjs';
// Chat state is independent of game state. No card or game-room credentials.
export const CHAT_LIMIT=100;
export function chatMovieKey(movie){
 const title=String(movie?.title??'').normalize('NFKC').trim().replace(/\s+/gu,' ').toLocaleLowerCase('en');
 const year=Number(movie?.release_year);
 return title&&title.length<=200&&Number.isInteger(year)&&year>=1900&&year<=2100?title+' ('+year+')':null;
}
export function chatNickname(value){
 const name=String(value??'').normalize('NFKC').trim().replace(/ +/g,' ');
 if(!/^[A-Za-z0-9][A-Za-z0-9 _.-]{1,31}$/.test(name))throw Error('Use 2–32 letters, numbers, spaces, periods, underscores or hyphens.');
 if(/^(admin|moderator|system|cheese louise|nick and jenny)$/i.test(name))throw Error('Choose a different nickname.');
 return name;
}
export function chatBody(value){
 const body=String(value??'').normalize('NFC').replace(/[\r\n\t]+/g,' ').trim();
 if(!body||Array.from(body).length>300||/[\p{Cc}\p{Cf}]/u.test(body.replace(/[\u200c\u200d]/g,''))||/(?:https?:\/\/|www\.)/i.test(body))throw Error('Use 1–300 plain-text characters, without links or control characters.');
 return body;
}
export function validPreviewMessage(message,movieKey,now=Date.now()){
 if(!message||message.movieKey!==movieKey||typeof message.id!=='string'||!message.id.length||message.id.length>64||typeof message.authorId!=='string'||!message.authorId.length||message.authorId.length>64||
 !Number.isFinite(message.createdAt)||Math.abs(message.createdAt-now)>24*60*60*1000||
 !['user','bingo'].includes(message.kind)||(message.kind==='bingo'&&!validCelebration(message.celebration)))return false;
 try{return chatNickname(message.author)===message.author&&chatBody(message.body)===message.body}catch{return false}
}
export function mergeChatMessages(existing,incoming,limit=CHAT_LIMIT){
 const byId=new Map(existing.map(message=>[message.id,message]));
 for(const message of incoming)if(!byId.has(message.id))byId.set(message.id,message);
 return [...byId.values()].sort((a,b)=>a.createdAt-b.createdAt||a.id.localeCompare(b.id)).slice(-limit);
}
export function receiveChat(state,incoming,{selfId,readNow=false,muted=[]}={}){
 const oldIds=new Set(state.messages.map(m=>m.id));
 const messages=mergeChatMessages(state.messages,incoming);
 const allowed=new Set(messages.map(m=>m.id));
 const unread=readNow?[]:[...new Set([...state.unread,...messages.filter(m=>!oldIds.has(m.id)&&m.authorId!==selfId&&!muted.includes(m.authorId)).map(m=>m.id)])].filter(id=>allowed.has(id));
 return {messages,unread};
}
