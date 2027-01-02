import React,{useEffect,useId,useRef,useState} from 'react';
import {MessageCircle,X,Flag,VolumeX} from 'lucide-react';
import {chatMovieKey,receiveChat} from './engine/chatState.mjs';
import {celebrationSnapshot,createCelebrationLedger,CELEBRATION_MS} from './engine/chatCelebrations.mjs';
import {createPreviewChat,CHAT_PRESETS} from './services/movieChatPreview.mjs';
import {readTrayNickname} from './services/cheeseTray.js';
import './movie-chat.css';

// Only explicitly flagged builds can render the preview. No backend is configured.
export const movieChatPreviewEnabled=import.meta.env.VITE_MOVIE_CHAT_PREVIEW==='true' &&
 typeof location!=='undefined' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
export const movieChatLiveEnabled=import.meta.env.VITE_MOVIE_CHAT_LIVE==='true' && Boolean(import.meta.env.VITE_SUPABASE_URL&&import.meta.env.VITE_SUPABASE_PUBLISHABLE_KEY);
export default function MovieChat({movie,roomNickname='',cardId,marked=[],free=true,credentials=null}){
 if(!movieChatPreviewEnabled&&!movieChatLiveEnabled)return null;
 const movieKey=chatMovieKey(movie);
 return movieKey&&cardId?<MovieChatPanel key={movieKey+':'+cardId} movieKey={movieKey} movie={movie} credentials={credentials} title={movie.title} roomNickname={roomNickname} cardId={cardId} marked={marked} free={free}/>:null;
}
function MovieChatPanel({movieKey,movie,credentials,title,roomNickname,cardId,marked,free}){
 const id=useId(),dialog=useRef(null),button=useRef(null),list=useRef(null),transport=useRef(null),unsubscribe=useRef(null),unsubscribeStatus=useRef(null),mounted=useRef(true);
 const [open,setOpen]=useState(false),[joined,setJoined]=useState(false),[nickname,setNickname]=useState(''),[draft,setDraft]=useState(''),[announce,setAnnounce]=useState(false),[error,setError]=useState(''),[muted,setMuted]=useState([]);
 const [connection,setConnection]=useState(''),[cooldown,setCooldown]=useState(0),[sending,setSending]=useState(false),[joining,setJoining]=useState(false);
 const action=useRef(false),joinPending=useRef(false);
 const [chat,setChat]=useState({messages:[],unread:[]});
 const openRef=useRef(false),atBottom=useRef(true),mutedRef=useRef([]),readOnNextRender=useRef(false);
 const ledger=useRef(null),activeTimers=useRef(new Map()),consent=useRef(false);
 const [highlights,setHighlights]=useState({}),[pulse,setPulse]=useState(null);
 if(!ledger.current){let storage;try{storage=globalThis.localStorage}catch{}ledger.current=createCelebrationLedger({cardId,storage})}
 consent.current=joined&&announce;
 function celebrate(messages,client){
  for(const message of messages){
   if(message.kind!=='bingo'||mutedRef.current.includes(message.authorId))continue;
   if(activeTimers.current.has(message.id))continue;
   setHighlights(old=>({...old,[message.id]:true}));
   if(message.authorId!==client.authorId&&!openRef.current)setPulse(message);
   const timer=setTimeout(()=>{activeTimers.current.delete(message.id);setHighlights(old=>{const next={...old};delete next[message.id];return next});setPulse(old=>old?.id===message.id?null:old)},CELEBRATION_MS);
   activeTimers.current.set(message.id,timer);
  }
 }
 function clearCelebrations(){for(const timer of activeTimers.current.values())clearTimeout(timer);activeTimers.current.clear()}
 function closePanel(){openRef.current=false;setOpen(false);dialog.current?.close();button.current?.focus({preventScroll:true})}
 function openPanel(){
  if(!joined)setNickname(roomNickname||readTrayNickname()||'');
  setError('');setPulse(null);openRef.current=true;atBottom.current=true;setOpen(true);readOnNextRender.current=true;
 }
 useEffect(()=>{
  if(!open)return;
  if(!dialog.current?.open)dialog.current?.show();
  const handleEscape=event=>{if(event.key==='Escape'&&dialog.current?.open){event.preventDefault();event.stopImmediatePropagation();closePanel()}};
  document.addEventListener('keydown',handleEscape,true);
  return()=>document.removeEventListener('keydown',handleEscape,true);
 },[open]);
 useEffect(()=>{
  if(open&&atBottom.current&&list.current&&readOnNextRender.current){list.current.scrollTop=list.current.scrollHeight;
   readOnNextRender.current=false;setChat(state=>state.unread.length?{...state,unread:[]}:state)
  }
 },[open,chat.messages]);
 useEffect(()=>{
  function visibility(){if(document.visibilityState==='visible'&&openRef.current&&atBottom.current)setChat(state=>({...state,unread:[]}))}
  mounted.current=true;document.addEventListener('visibilitychange',visibility);
  return()=>{mounted.current=false;document.removeEventListener('visibilitychange',visibility);unsubscribe.current?.();unsubscribeStatus.current?.();transport.current?.close();clearCelebrations()}
 },[]);
 async function join(event){
  event.preventDefault();if(joinPending.current)return;joinPending.current=true;setJoining(true);setError('');
  try{
   const client=movieChatLiveEnabled?await (await import('./services/movieChatLive.mjs')).createLiveChat({movie,nickname,credentials,announce}):createPreviewChat({movieKey,nickname});
   if(!mounted.current){client.close();return}
   transport.current=client;
   unsubscribeStatus.current=client.subscribeStatus?.(setConnection);
   ledger.current.observe(celebrationSnapshot(marked,free),false);
   unsubscribe.current=client.subscribe((messages,history,fresh=[])=>{
    if(!history){celebrate(fresh,client);if(openRef.current&&atBottom.current&&fresh.some(message=>message.kind==='user'))readOnNextRender.current=true;}
    setChat(state=>{
     const readNow=openRef.current&&atBottom.current&&document.visibilityState==='visible'&&!fresh.some(message=>message.kind==='bingo');
     const current=client.live?{...state,messages:state.messages.filter(m=>messages.some(n=>n.id===m.id))}:state;
     const next=receiveChat(current,messages,{selfId:client.authorId,readNow,muted:mutedRef.current});
     return history&&!readNow?{...next,unread:state.unread.filter(id=>next.messages.some(m=>m.id===id))}:next;
    })
   });
   setJoined(true);
  }catch(e){setError(e.message)}finally{joinPending.current=false;setJoining(false)}
 }
 async function leave(){
  if(transport.current?.live){try{await transport.current.leave()}catch(e){setError(e.message);return}}
  unsubscribe.current?.();unsubscribeStatus.current?.();transport.current?.close();transport.current=null;setConnection('');clearCelebrations();setHighlights({});setPulse(null);
  setCooldown(0);setJoined(false);setChat({messages:[],unread:[]});setDraft('');setMuted([]);mutedRef.current=[];setAnnounce(false);setError('');
 }
 useEffect(()=>{
  const client=transport.current;
  const optedIn=joined&&announce;
  // The serialized ledger consumes every distinct line, even while opted out.
  // No game logic waits for chat; do not publish if the user left meanwhile.
  ledger.current.observe(celebrationSnapshot(marked,free),optedIn).then(event=>{
   if(event&&client&&transport.current===client&&consent.current){try{Promise.resolve(client.announce(event)).catch(()=>{})}catch{/* Chat cannot interrupt play. */}}
  });
 },[marked,free,joined,announce]);
 useEffect(()=>{
  if(!joined||cooldown<=0)return;
  const timer=setTimeout(()=>setCooldown(transport.current?.waitMs()||0),Math.min(cooldown,250));
  return()=>clearTimeout(timer);
 },[joined,cooldown]);
 async function sendMessage(presetId=null){
  if(action.current)return;
  const client=transport.current;
  if(!client){setError('Join chat before sending.');return}
  if(client.waitMs()>0){setCooldown(client.waitMs());return}
  setError('');action.current=true;setSending(true);
  try{
   if(presetId)await client.sendPreset(presetId);else{await client.send(draft);setDraft(old=>old===draft?'':old)}
   atBottom.current=true;readOnNextRender.current=true;
  }catch(e){setError(e.message)}
  finally{setCooldown(client.waitMs());action.current=false;setSending(false)}
 }
 function send(event){event.preventDefault();sendMessage()}

 function mute(message){
  const next=transport.current?.mute(message.authorId)||[];mutedRef.current=next;setMuted(next);
  setChat(state=>({...state,unread:state.unread.filter(id=>!state.messages.some(m=>m.id===id&&m.authorId===message.authorId))}));
 }
 function trackScroll(){
  const node=list.current;if(!node)return;
  atBottom.current=node.scrollHeight-node.scrollTop-node.clientHeight<28;
  if(atBottom.current&&document.visibilityState==='visible')setChat(state=>state.unread.length?{...state,unread:[]}:state);
 }
 function newest(){atBottom.current=true;list.current.scrollTop=list.current.scrollHeight;setChat(state=>({...state,unread:[]}))}
 const unread=chat.unread.length;
 return <div className="movie-chat-control">
  <button ref={button} type="button" className="movie-chat-toggle" aria-label={unread?'Movie Chat, '+unread+' unread messages':'Movie Chat'} aria-expanded={open} aria-controls={id} aria-haspopup="dialog" onClick={openPanel} title={movieChatLiveEnabled?'Movie Chat':'Movie Chat — local preview'}>
   {pulse&&!open&&<span key={pulse.id} className={'movie-chat-celebration-pulse'+(pulse.celebration.blackout?' movie-chat-blackout-pulse':'')} aria-hidden="true"/>}
   <MessageCircle size={18} aria-hidden="true"/><span>Chat</span>{unread>0&&<b aria-label={unread+' unread messages'}>{unread>99?'99+':unread}</b>}
  </button>
  <dialog ref={dialog} id={id} className="movie-chat-dialog" aria-labelledby={id+'-title'} onCancel={event=>{event.preventDefault();closePanel()}} onClose={()=>{openRef.current=false;setOpen(false)}}>
   <header className="movie-chat-header"><div><h2 id={id+'-title'}>Movie Chat</h2><strong>{title}</strong></div><button type="button" aria-label="Close movie chat" onClick={closePanel}><X size={20}/></button></header>
   <p className="movie-chat-preview-note">{movieChatLiveEnabled?'Live movie chat · messages are visible to other players watching this movie.':'Local preview only · same-browser tabs. Not connected to public chat.'}</p>
   {!joined?<form className="movie-chat-join" onSubmit={join}>
    <p>{movieChatLiveEnabled?'Chat with other players watching this movie. Keep personal information out of public messages.':'In the future, movie chat will be public across independent Bingo cards. This preview sends no data to the website or Supabase.'}</p>
    <label htmlFor={id+'-nickname'}>Nickname</label><input id={id+'-nickname'} value={nickname} onChange={e=>setNickname(e.target.value)} maxLength={32} readOnly={movieChatLiveEnabled&&!!credentials} required autoComplete="off"/>
    <label><input type="checkbox" checked={announce} onChange={e=>setAnnounce(e.target.checked)}/> {movieChatLiveEnabled?(credentials?'Announce my verified multiplayer Bingos':'Announce my Bingos (self-reported solo)'):'Announce my Bingos in this preview'}</label>
    <button type="submit" disabled={joining}>{joining?'Joining…':movieChatLiveEnabled?'Join movie chat':'Join preview chat'}</button>
   </form>:<>
    <div className="movie-chat-meta"><span>Playing as <strong>{transport.current?.author}</strong>{movieChatLiveEnabled&&connection&&<small role="status"> · {connection}</small>}</span><button type="button" onClick={leave}>Leave chat</button></div>
    <div ref={list} className="movie-chat-history" role="log" aria-live="polite" aria-label="Movie chat messages" onScroll={trackScroll}>
     {chat.messages.length===0&&<p>{movieChatLiveEnabled?'No messages yet. Say hello!':'No messages yet. Open this same preview in another tab to test a conversation.'}</p>}
     {chat.messages.filter(m=>!muted.includes(m.authorId)).map(message=><article key={message.id} className={'movie-chat-message '+(message.kind==='bingo'?'movie-chat-win':'')}>
      <div><strong className={highlights[message.id]?'movie-chat-celebration-name'+(message.celebration?.blackout?' movie-chat-blackout-name':''):undefined}>{message.author}{highlights[message.id]&&<span className="movie-chat-cheese-burst" aria-hidden="true"><span>🧀</span><span>🧀</span><span>🧀</span></span>}</strong><time dateTime={new Date(message.createdAt).toISOString()}>{new Date(message.createdAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</time></div>
      <p>{message.body}{movieChatLiveEnabled&&message.kind==='bingo'&&message.verified&&<small> · Verified shared game</small>}</p>
      {message.authorId!==transport.current?.authorId&&<div className="movie-chat-message-actions"><button type="button" onClick={async()=>{try{setError(await transport.current?.report(message))}catch(e){setError(e.message)}}} aria-label={'Report message by '+message.author}><Flag size={14}/> Report</button><button type="button" onClick={()=>mute(message)} aria-label={'Mute '+message.author}><VolumeX size={14}/> Mute</button></div>}
     </article>)}
    </div>
    {unread>0&&<button type="button" className="movie-chat-new" onClick={newest}>{unread} new messages · Jump to latest</button>}
    <div className="movie-chat-presets" role="group" aria-label="Prepared messages">{CHAT_PRESETS.map(preset=><button type="button" key={preset.id} disabled={sending||cooldown>0} onClick={()=>sendMessage(preset.id)}>{preset.text}</button>)}</div>
    {cooldown>0&&<p className="movie-chat-cooldown" role="status">Chat cooldown · send again in {Math.ceil(cooldown/1000)}s</p>}
    <form className="movie-chat-composer" onSubmit={send}><label className="movie-chat-sr" htmlFor={id+'-message'}>Message</label><input id={id+'-message'} placeholder="Type a message…" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={600} autoComplete="off"/><button type="submit" disabled={sending||!draft.trim()||cooldown>0}>{sending?'Sending…':'Send'}</button></form>
   </>}
   {error&&<p role="status" className="movie-chat-error">{error}</p>}
  </dialog>
 </div>;
}
