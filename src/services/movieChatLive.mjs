// Separate live transport. The preview remains available and the live flag stays
// off until a real isolated Supabase project validates Auth + Realtime end-to-end.
import {createClient} from '@supabase/supabase-js';
import {chatBody} from '../engine/chatState.mjs';
import {CHAT_PRESETS} from './movieChatPreview.mjs';
const url=import.meta.env?.VITE_SUPABASE_URL||'https://yxpamyibhclilgdhgsjd.supabase.co';
const key=import.meta.env?.VITE_SUPABASE_PUBLISHABLE_KEY||'sb_publishable_VuLwAjFpSDCXpz7IfZtJjA_o5_-NzOa';
let sharedClient;
const client=()=>sharedClient||=createClient(url,key,{auth:{storageKey:'romantiverse-chat-auth-v1',persistSession:true,autoRefreshToken:true,detectSessionInUrl:false}});
const toMessage=row=>({id:row.id,movieKey:row.movie_key,authorId:row.author_id,author:row.author,kind:row.kind,body:row.body,createdAt:Date.parse(row.created_at),celebration:row.celebration,verified:row.verified});
export async function createLiveChat({movie,nickname,credentials,announce=false,supabase=client(),fetcher=fetch,now=()=>Date.now()}){
 async function call(payload){
  const {data,error}=await supabase.auth.getSession();
  if(error||!data?.session?.access_token)throw Error('Your chat session expired. Rejoin chat.');
  const ctrl=new AbortController(),timer=setTimeout(()=>ctrl.abort(),10000);
  try{
   const res=await fetcher(url+'/functions/v1/movie-chat',{method:'POST',headers:{apikey:key,Authorization:'Bearer '+data.session.access_token,'Content-Type':'application/json'},body:JSON.stringify(payload),signal:ctrl.signal});
   const result=await res.json();
   if(!res.ok){const e=Error(result.error||'Chat unavailable. Try again.');e.status=res.status;throw e}
   return result;
  }catch(e){if(e.status)throw e;throw Error('Message service did not respond. Please retry.')}finally{clearTimeout(timer)}
 }
 const auth=await supabase.auth.getSession();
 if(auth.error)throw Error('Chat authentication unavailable. Try again.');
 if(!auth.data?.session){const signed=await supabase.auth.signInAnonymously();if(signed.error)throw Error('Chat sign-in unavailable. Try again.')}
 const member=await call({action:'join',title:movie.title,year:movie.release_year,nickname,announce,...(credentials?{code:credentials.code,token:credentials.token}:{})});
 let closed=false,loading=false,dirty=false,initial=true,messages=[],seen=new Set(),listeners=new Set(),pending=new Map(),sent=[],serverWait=0,muted=new Set(),statusListeners=new Set(),status='Connecting',socketReady=false;
 function setStatus(next){if(status===next)return;status=next;for(const listener of statusListeners){try{listener(next)}catch{}}}
 function notify(history,fresh){for(const listener of listeners){try{listener(messages,history,fresh)}catch{}}}
 async function refresh(){
  if(closed)return;if(loading){dirty=true;return}
  loading=true;
  try{
   const {data,error}=await supabase.from('movie_chat_messages').select('id,movie_key,author_id,author,kind,body,celebration,verified,created_at').eq('movie_key',member.movieKey).order('created_at',{ascending:false}).order('id',{ascending:false}).limit(100);
   if(closed)return;if(error){setStatus('Reconnecting');return}
   messages=(data||[]).map(toMessage).reverse();
   const fresh=messages.filter(m=>!seen.has(m.id)&&now()-m.createdAt<10000);
   for(const m of messages)seen.add(m.id);
   if(seen.size>4096)seen=new Set([...seen].slice(-4096));
   notify(initial,initial?[]:fresh);initial=false;setStatus(socketReady?'Live':'Updating · reconnecting');
  }catch{setStatus('Reconnecting');/* Recovery remains independent of gameplay. */}
  finally{loading=false;if(dirty&&!closed){dirty=false;queueMicrotask(refresh)}}
 }
 const channel=supabase.channel('movie-chat:'+member.id).on('postgres_changes',{event:'*',schema:'public',table:'movie_chat_messages',filter:'movie_key=eq.'+member.movieKey},()=>refresh()).subscribe(next=>{socketReady=next==='SUBSCRIBED';if(socketReady){initial=true;refresh()}else setStatus('Reconnecting')});
 const timer=setInterval(refresh,5000);
 globalThis.addEventListener?.('online',refresh);
 globalThis.document?.addEventListener('visibilitychange',refresh);
 refresh();
 function waitMs(){const t=now();sent=sent.filter(stamp=>t-stamp<60000);const recent=sent.filter(stamp=>t-stamp<10000);return Math.max(0,serverWait-t,sent.length>=20?sent[0]+60000-t:0,recent.length>=3?recent[0]+10000-t:0)}
 async function send(value){
  if(closed)throw Error('Join chat before sending.');
  if(waitMs())throw Error('Chat cooldown. Try again shortly.');
  const body=chatBody(value),requestId=pending.get(body)||crypto.randomUUID();
  if(pending.size>=20&&!pending.has(body))throw Error('Retry a pending message before sending another.');
  pending.set(body,requestId);
  try{const result=await call({action:'send',memberId:member.id,requestId,body});pending.delete(body);sent.push(now());await refresh();return toMessage(result)}
  catch(e){if(e.status===429)serverWait=now()+10000;else if(e.status&&e.status<500)pending.delete(body);throw e}
 }
 return {author:member.nickname,authorId:member.id,shared:member.shared,live:true,
  subscribeStatus(listener){statusListeners.add(listener);listener(status);return()=>statusListeners.delete(listener)},
  subscribe(listener){listeners.add(listener);listener(messages,true,[]);return()=>listeners.delete(listener)},
  send,sendPreset(id){const preset=CHAT_PRESETS.find(p=>p.id===id);if(!preset)throw Error('Choose a prepared message.');return send(preset.text)},
  waitMs,async announce(event){if(member.shared)return;const parts=event.id.split(':');const mask=Number.parseInt(parts[1],16);await call({action:'solo-win',memberId:member.id,cardNonce:parts[0],mask,blackout:event.blackout});await refresh()},
  mute(id){muted.add(id);return [...muted]},
  async report(message){await call({action:'report',memberId:member.id,messageId:message.id});return 'Message reported.'},
  async leave(){await call({action:'leave',memberId:member.id})},
  close(){if(closed)return;closed=true;clearInterval(timer);listeners.clear();statusListeners.clear();globalThis.removeEventListener?.('online',refresh);globalThis.document?.removeEventListener('visibilitychange',refresh);void supabase.removeChannel(channel)}
 };
}
