// Clipboard permissions vary across Samsung Internet, Chrome and Android WebViews.
// Keep both a selectable URL and a ready-to-send text invitation as fallbacks.
// Never report a copy as successful unless a supported copy method reports success.
export function roomInviteMessage(url,movieTitle='Movie Night',collection='Unspecified',theme=''){
 const link=new URL(String(url||''));
 if(!['https:','http:'].includes(link.protocol))throw Error('Invalid invitation link');
 const title=String(movieTitle||'Movie Night').trim().slice(0,200);
 const kind=String(collection||'Unspecified').trim().slice(0,40);
 const collectionText=kind&&kind!=='Unspecified'?' ('+kind+' collection)':'';
 // The theme is the host's actual room setting, not a guess about the film.
 const themeText=['Romance','Christmas','Fall','Spring','Summer','Winter','Horror'].includes(theme)?' Bingo theme: '+(theme==='Romance'?'No Season':theme)+'.':'';
 return 'Join me for Romantiverse Bingo: '+title+collectionText+'!'+themeText+' Enter your nickname and join my game: '+link.href+'\nBrought to you by the Cheese Louise Podcast';
}
function selectText(input,doc){
 if(!input||!doc)return false;
 try{
  try{input.focus({preventScroll:true})}catch{input.focus()}
  input.select();
  input.setSelectionRange?.(0,String(input.value||'').length);
  return true;
 }catch{return false}
}
export async function copyRoomInvite(url,{nav=globalThis.navigator,doc=globalThis.document,input=null,timeoutMs=1500}={}){
 const value=new URL(String(url||''));
 if(!['https:','http:'].includes(value.protocol))throw Error('Invalid invitation link');
 return copyInvitationText(value.href,{nav,doc,input,timeoutMs});
}
export async function copyInvitationText(text,{nav=globalThis.navigator,doc=globalThis.document,input=null,timeoutMs=1500}={}){
 const value=String(text||'');
 if(!value)throw Error('Invitation is empty');
 // Start BOTH methods during the original click activation. Some Samsung
 // browsers report execCommand('copy') success without updating the clipboard;
 // trying the modern API too avoids trusting that legacy result alone.
 // Never await one method before starting the other: Android may revoke the
 // transient user gesture while the first permission promise is pending.
 let modern=null;
 if(typeof nav?.clipboard?.writeText==='function'){
  try{modern=Promise.resolve(nav.clipboard.writeText(value)).then(()=>true,()=>false)}
  catch{modern=Promise.resolve(false)}
 }
 let legacy=false;
 if(input?.value===value&&selectText(input,doc)){
  try{legacy=doc.execCommand?.('copy')===true}catch{}
 }
 // A pending Android permission request must never hold the copy action open forever.
 // The UI already exposes manual copy immediately; this deadline also settles
 // the button's status and makes legacy/manual fallback deterministic.
 if(modern){
  let timer;
  try{
   const deadline=Math.max(1,Math.min(5000,Number(timeoutMs)||1500));
   const copied=await Promise.race([modern,new Promise(resolve=>{timer=setTimeout(()=>resolve(false),deadline)})]);
   if(copied)return 'copied';
  }finally{clearTimeout(timer)}
 }
 if(legacy)return 'copied';
 if(input?.value===value)selectText(input,doc);
 return 'manual';
}
export async function shareRoomInvite(url,movieTitle,{nav=globalThis.navigator,doc=globalThis.document,input=null,collection='Unspecified',theme='',shareTimeoutMs=15000}={}){
 const message=roomInviteMessage(url,movieTitle,collection,theme);
 const title='Romantiverse Bingo — '+String(movieTitle||'Movie Night').slice(0,200);
 if(typeof nav?.share==='function'){
  try{
   // Text includes the link because some Android share targets omit the url field.
   let timer;
   try{
    return await Promise.race([Promise.resolve(nav.share({title,text:message,url:new URL(url).href})).then(()=> 'shared'),new Promise(resolve=>{timer=setTimeout(()=>resolve('pending'),Math.max(1,Math.min(60000,shareTimeoutMs)))})]);
   }finally{clearTimeout(timer)}
  }catch(error){if(error?.name==='AbortError')return 'cancelled'}
 }
 return copyRoomInvite(url,{nav,doc,input});
}
