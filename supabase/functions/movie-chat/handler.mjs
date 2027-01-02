// Every mutation requires a validated Auth session. The service key stays on
// the server, and the RPC independently enforces membership, rate and identity.
const origins=new Set(['https://bingo.cheeselouisepod.com','https://moldavite333.github.io','http://localhost:5173','http://127.0.0.1:5173']);
const uuid=/^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const hash=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
export function createMovieChatHandler({base,service,fetcher=fetch}){
 return async req=>{
  const origin=req.headers.get('origin')||'';
  const headers={'Content-Type':'application/json','Cache-Control':'no-store','Vary':'Origin','Access-Control-Allow-Headers':'authorization,apikey,content-type','Access-Control-Allow-Methods':'POST,OPTIONS'};
  if(origins.has(origin))headers['Access-Control-Allow-Origin']=origin;
  const reply=(value,status=200)=>new Response(JSON.stringify(value),{status,headers});
  if(origin&&!origins.has(origin))return reply({error:'Origin not allowed'},403);
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers});
  if(req.method!=='POST')return reply({error:'POST required'},405);
  if(!base||!service)return reply({error:'Chat unavailable'},503);
  const auth=req.headers.get('authorization')||'';
  if(!/^Bearer [A-Za-z0-9._-]+$/.test(auth))return reply({error:'Join chat first'},401);
  try{
   if(Number(req.headers.get('content-length')||0)>4096)return reply({error:'Request too large'},413);
   const raw=await req.text();if(raw.length>4096)return reply({error:'Request too large'},413);
   let x;try{x=JSON.parse(raw)}catch{return reply({error:'Invalid request'},400)}
   if(!x||typeof x!=='object'||Array.isArray(x))return reply({error:'Invalid request'},400);
   const userRes=await fetcher(base+'/auth/v1/user',{headers:{apikey:service,Authorization:auth}});
   if(!userRes.ok)return reply({error:'Your chat session expired. Rejoin chat.'},401);
   const user=await userRes.json();if(!uuid.test(user.id||''))return reply({error:'Invalid session'},401);
   let rpc,params={p_user:user.id};
   if(x.action==='join'){
    const shared=typeof x.code==='string'&&x.code!=='';
    if(shared&&(!/^[A-Z2-9]{7}$/.test(x.code)||!/^[0-9a-f]{64}$/.test(x.token||'')))return reply({error:'Invalid player session'},401);
    if(!shared&&(typeof x.title!=='string'||x.title.length>200||!Number.isInteger(x.year)||typeof x.nickname!=='string'||x.nickname.length>32))return reply({error:'Invalid movie or nickname'},400);
    rpc='movie_chat_join';Object.assign(params,{p_title:shared?null:x.title,p_year:shared?null:x.year,p_name:shared?null:x.nickname,p_code:shared?x.code:null,p_token_hash:shared?await hash(x.token):null,p_announce:x.announce===true});
   }else{
    if(!uuid.test(x.memberId||''))return reply({error:'Join chat first'},401);
    params.p_member=x.memberId;
    if(x.action==='send'){
     if(!uuid.test(x.requestId||'')||typeof x.body!=='string')return reply({error:'Invalid message'},400);
     const body=x.body.normalize('NFC').replace(/[\r\n\t]+/g,' ').trim();
     if(!body||Array.from(body).length>300||/[\p{Cc}\p{Cf}]/u.test(body.replace(/[\u200c\u200d]/g,''))||/(https?:\/\/|www\.)/i.test(body))return reply({error:'Use 1–300 plain text characters without links'},400);
     rpc='movie_chat_send';Object.assign(params,{p_request:x.requestId,p_body:body});
    }else if(x.action==='report'&&uuid.test(x.messageId||'')){rpc='movie_chat_report';params.p_message=x.messageId}
    else if(x.action==='solo-win'&&uuid.test(x.cardNonce||'')&&Number.isInteger(x.mask)&&x.mask>=0&&x.mask<=4095&&typeof x.blackout==='boolean'){rpc='movie_chat_solo_win';Object.assign(params,{p_card:x.cardNonce,p_mask:x.mask,p_blackout:x.blackout})}
    else if(x.action==='leave')rpc='movie_chat_leave';
    else return reply({error:'Invalid action'},400);
   }
   const result=await fetcher(base+'/rest/v1/rpc/'+rpc,{method:'POST',headers:{apikey:service,Authorization:'Bearer '+service,'Content-Type':'application/json'},body:JSON.stringify(params)});
   if(!result.ok){
    const error=await result.json().catch(()=>({}));const msg=String(error.message||'');
    if(msg==='Chat cooldown')return reply({error:'Chat cooldown. Try again shortly.'},429);
    if(['Chat is in private testing','Invalid player session','Room not found or expired','Invalid movie or nickname','Join chat first','Message unavailable','Too many active movie chats','Use 1–300 plain text characters without links'].includes(msg))return reply({error:msg},400);
    return reply({error:'Chat could not complete that action. Try again.'},503);
   }
   return reply(await result.json());
  }catch{return reply({error:'Chat is temporarily unavailable. Your game is unaffected.'},503)}
 };
}
