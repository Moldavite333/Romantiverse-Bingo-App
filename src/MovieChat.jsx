import React,{useEffect,useId,useRef,useState} from 'react';
import {MessageCircle,X,Flag,VolumeX} from 'lucide-react';
import {chatMovieKey,receiveChat,shouldAnnounce} from './engine/chatState.mjs';
import {createPreviewChat} from './services/movieChatPreview.mjs';
import {readTrayNickname} from './services/cheeseTray.js';
import './movie-chat.css';

// Only explicitly flagged builds can render the preview. No backend is configured.
export const movieChatPreviewEnabled=import.meta.env.VITE_MOVIE_CHAT_PREVIEW==='true' &&
 typeof location!=='undefined' && ['localhost','127.0.0.1','[::1]'].includes(location.hostname);
export default function MovieChat({movie,roomNickname='',won=false}){
 if(!movieChatPreviewEnabled)return null;
 const movieKey=chatMovieKey(movie);
 return movieKey?<MovieChatPanel key={movieKey} movieKey={movieKey} title={movie.title} roomNickname={roomNickname} won={won}/>:null;
}
function MovieChatPanel({movieKey,title,roomNickname,won}){
 const id=useId(),dialog=useRef(null),button=useRef(null),list=useRef(null),transport=useRef(null),unsubscribe=useRef(null);
 const [open,setOpen]=useState(false),[joined,setJoined]=useState(false),[nickname,setNickname]=useState(''),[draft,setDraft]=useState(''),[announce,setAnnounce]=useState(false),[error,setError]=useState(''),[muted,setMuted]=useState([]);
 const [chat,setChat]=useState({messages:[],unread:[]});
 const openRef=useRef(false),atBottom=useRef(true),mutedRef=useRef([]),previousWon=useRef(won),announced=useRef(false),readOnNextRender=useRef(false);
 function closePanel(){openRef.current=false;setOpen(false);dialog.current?.close();button.current?.focus({preventScroll:true})}
 function openPanel(){
  if(!joined)setNickname(roomNickname||readTrayNickname()||'');
  setError('');openRef.current=true;atBottom.current=true;setOpen(true);readOnNextRender.current=true;
 }
 useEffect(()=>{
  if(open&&!dialog.current?.open)dialog.current?.showModal();
 },[open]);
 useEffect(()=>{
  if(open&&atBottom.current&&list.current){list.current.scrollTop=list.current.scrollHeight;
   if(readOnNextRender.current){readOnNextRender.current=false;setChat(state=>state.unread.length?{...state,unread:[]}:state)}
  }
 },[open,chat.messages]);
 useEffect(()=>{
  function visibility(){if(document.visibilityState==='visible'&&openRef.current&&atBottom.current)setChat(state=>({...state,unread:[]}))}
  document.addEventListener('visibilitychange',visibility);
  return()=>{document.removeEventListener('visibilitychange',visibility);unsubscribe.current?.();transport.current?.close()}
 },[]);
 function join(event){
  event.preventDefault();setError('');
  try{
   const client=createPreviewChat({movieKey,nickname});
   transport.current=client;previousWon.current=won;announced.current=won;
   unsubscribe.current=client.subscribe((messages,history)=>{
    setChat(state=>{
     const readNow=openRef.current&&atBottom.current&&document.visibilityState==='visible';
     const next=receiveChat(state,messages,{selfId:client.authorId,readNow,muted:mutedRef.current});
     return history&&!readNow?{...next,unread:state.unread.filter(id=>next.messages.some(m=>m.id===id))}:next;
    })
   });
   setJoined(true);
  }catch(e){setError(e.message)}
 }
 function leave(){
  unsubscribe.current?.();transport.current?.close();transport.current=null;
  setJoined(false);setChat({messages:[],unread:[]});setDraft('');setMuted([]);mutedRef.current=[];setAnnounce(false);setError('');
 }
 useEffect(()=>{
  const publish=shouldAnnounce({enabled:joined&&announce,won,previousWon:previousWon.current,alreadyAnnounced:announced.current});
  previousWon.current=won;
  if(publish){announced.current=true;try{transport.current?.announce()}catch{/* Preview chat never affects gameplay. */}}
 },[won,joined,announce]);
 function send(event){
  event.preventDefault();setError('');
  try{transport.current?.send(draft);setDraft('');atBottom.current=true;readOnNextRender.current=true}
  catch(e){setError(e.message)}
 }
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
  <button ref={button} type="button" className="movie-chat-toggle" aria-label={unread?'Movie Chat, '+unread+' unread messages':'Movie Chat'} aria-expanded={open} aria-controls={id} aria-haspopup="dialog" onClick={openPanel} title="Movie Chat — local preview">
   <MessageCircle size={18} aria-hidden="true"/><span>Chat</span>{unread>0&&<b aria-label={unread+' unread messages'}>{unread>99?'99+':unread}</b>}
  </button>
  <dialog ref={dialog} id={id} className="movie-chat-dialog" aria-labelledby={id+'-title'} onCancel={event=>{event.preventDefault();closePanel()}} onClose={()=>{openRef.current=false;setOpen(false)}}>
   <header className="movie-chat-header"><div><h2 id={id+'-title'}>Movie Chat</h2><strong>{title}</strong></div><button type="button" aria-label="Close movie chat" onClick={closePanel}><X size={20}/></button></header>
   <p className="movie-chat-preview-note">Local preview only · same-browser tabs. Not connected to public chat.</p>
   {!joined?<form className="movie-chat-join" onSubmit={join}>
    <p>In the future, movie chat will be public across independent Bingo cards. This preview sends no data to the website or Supabase.</p>
    <label htmlFor={id+'-nickname'}>Nickname</label><input id={id+'-nickname'} value={nickname} onChange={e=>setNickname(e.target.value)} maxLength={32} required autoComplete="off"/>
    <label><input type="checkbox" checked={announce} onChange={e=>setAnnounce(e.target.checked)}/> Announce my Bingo in this preview</label>
    <button type="submit">Join preview chat</button>
   </form>:<>
    <div className="movie-chat-meta"><span>Playing as <strong>{transport.current?.author}</strong></span><button type="button" onClick={leave}>Leave chat</button></div>
    <div ref={list} className="movie-chat-history" role="log" aria-live="polite" aria-label="Movie chat messages" onScroll={trackScroll}>
     {chat.messages.length===0&&<p>No messages yet. Open this same preview in another tab to test a conversation.</p>}
     {chat.messages.filter(m=>!muted.includes(m.authorId)).map(message=><article key={message.id} className={'movie-chat-message '+(message.kind==='bingo'?'movie-chat-win':'')}>
      <div><strong>{message.author}</strong><time dateTime={new Date(message.createdAt).toISOString()}>{new Date(message.createdAt).toLocaleTimeString([], {hour:'numeric',minute:'2-digit'})}</time></div>
      <p>{message.body}</p>
      {message.authorId!==transport.current?.authorId&&<div className="movie-chat-message-actions"><button type="button" onClick={()=>setError(transport.current?.report())} aria-label={'Report message by '+message.author}><Flag size={14}/> Report</button><button type="button" onClick={()=>mute(message)} aria-label={'Mute '+message.author}><VolumeX size={14}/> Mute</button></div>}
     </article>)}
    </div>
    {unread>0&&<button type="button" className="movie-chat-new" onClick={newest}>{unread} new messages · Jump to latest</button>}
    <form className="movie-chat-composer" onSubmit={send}><label className="movie-chat-sr" htmlFor={id+'-message'}>Message</label><input id={id+'-message'} placeholder="Type a message…" value={draft} onChange={e=>setDraft(e.target.value)} maxLength={300} autoComplete="off"/><button type="submit" disabled={!draft.trim()}>Send</button></form>
   </>}
   {error&&<p role="status" className="movie-chat-error">{error}</p>}
  </dialog>
 </div>;
}
