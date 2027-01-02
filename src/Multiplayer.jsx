import BoardScreenButton from './BoardScreenButton.jsx';
import SaveGame from './SaveGame.jsx';
import GameFeel from './GameFeel.jsx';
import WinCelebration from './WinCelebration.jsx';
import BoardLabel from './BoardLabel.jsx';
import {displayLabel} from './engine/displayLabel.mjs';
import React,{useEffect,useMemo,useRef,useState} from 'react';
import {roomRequest} from './services/rooms.js';
import {searchCatalog} from './services/catalog.js';
import {searchPublicMovies} from './services/movieSearch.js';
import {mergeMovieListings,matchesMovieQuery} from './engine/movieListings.mjs';
import {approvedMoviePoster} from './engine/posters.mjs';
import {copyRoomInvite,copyInvitationText,shareRoomInvite,roomInviteMessage} from './engine/shareRoomInvite.mjs';
import {normalizeRoomCode,parseRoomInvite,roomInviteUrl} from './engine/roomInvites.mjs';
import TropeIllustration from './TropeIllustration.jsx';
import StoryArtwork from './StoryArtwork.jsx';
import CardArtGuide from './CardArtGuide.jsx';
import {nextPlayerSnapshot,nextRoomState} from './engine/roomState.mjs';
import {winningLines,LINES} from './engine/bingo.mjs';
import {LAUNCH_THEMES,themeLabel,isLaunchMovie,resolveCardTheme} from './engine/launchCollections.mjs';
import {readActiveRoom,roomCredentials,rememberRoom,deactivateRoom} from './engine/roomMemory.mjs';
import {startRoomPolling} from './services/roomPolling.mjs';
import {createRoomMarkQueue} from './services/roomMarkQueue.mjs';
import './room-card-comparison.css';
const THEMES=LAUNCH_THEMES;
function RoomCardComparison({players}){
 const cards=players.filter(player=>player.card?.length===25&&Array.isArray(player.marks));
 if(!cards.length)return null;
 return <section className="room-card-comparison" aria-label="Final Bingo cards">
  <h3>Final Bingo cards</h3>
  <p>✓ Marked <span className="room-winning-key">★ Winning line</span></p>
  <div className="room-final-cards">{cards.map(player=>{
   const marks=new Set(player.marks);
   const lines=winningLines(player.marks,player.free_center);
   const winners=new Set(lines.flat());
   return <article key={player.id} aria-label={player.name+'’s final card'}>
    <h4>{player.name} <small>{lines.length} {lines.length===1?'Bingo':'Bingos'}</small></h4>
    <table><thead><tr>{Array.from('BINGO',letter=><th key={letter} scope="col">{letter}</th>)}</tr></thead>
     <tbody>{Array.from({length:5},(_,row)=><tr key={row}>{player.card.slice(row*5,row*5+5).map((trope,col)=>{
      const index=row*5+col,won=winners.has(index),marked=marks.has(index)||(index===12&&player.free_center);
      return <td key={col} className={won?'room-winning-square':''}>{won?'★ ':marked?'✓ ':''}{index===12&&player.free_center?'Free space':displayLabel(trope.label)}</td>;
     })}</tr>)}</tbody></table>
   </article>;
  })}</div>
 </section>;
}
function MovieDetails({movie,theme,heading='TONIGHT’S MOVIE'}){
 if(!movie)return null;
 const title=movie.movie_title||movie.title;
 const poster=approvedMoviePoster(movie);
 const collection=movie.movie_collection||movie.season||'Unspecified';
 return <div className="room-movie-details" aria-label="Selected multiplayer movie">
  {poster?<img className="room-movie-poster" src={poster.url} alt={title+' movie poster'} referrerPolicy="no-referrer" decoding="async" onError={e=>{e.currentTarget.hidden=true}}/>:<div className="room-movie-placeholder" aria-hidden="true"><StoryArtwork id="free"/></div>}
  <div className="room-movie-copy"><small>{heading}</small><strong>{title}</strong>{Number.isInteger(movie.release_year)&&<span>{movie.release_year}</span>}
   <span>Collection: {collection==='Unspecified'?'Unverified':themeLabel(collection)}</span><span>Bingo theme: {themeLabel(theme||'Romance')}</span>
  </div></div>;
}
export default function Multiplayer(props){
 const [setupVersion,setSetupVersion]=useState(0);
 function backToSetup(){
  // A room link is only an invitation, not an instruction to reopen the old card.
  try{
   const url=new URL(window.location.href);
   if(url.searchParams.has('room')){
    url.searchParams.delete('room');
    window.history.replaceState(window.history.state,'',url.href);
   }
  }catch{}
  setSetupVersion(version=>version+1);
 }
 return <MultiplayerSession key={setupVersion} {...props} startFresh={setupVersion>0} onBackToSetup={backToSetup}/>;
}
function MultiplayerSession({catalog=[],mode='classic',onLeave,startFresh,onBackToSetup}){
const [initial]=useState(()=>startFresh?null:readActiveRoom());
const [session,setSession]=useState(()=>roomCredentials(initial)),[room,setRoom]=useState(initial?.room||null),[card,setCard]=useState(initial?.card||null),[marks,setMarks]=useState(initial?.marked||[]),[revision,setRevision]=useState(initial?.revision||0),[name,setName]=useState(''),[code,setCode]=useState(()=>startFresh?'':parseRoomInvite(window.location.search)||''),[error,setError]=useState(''),[busy,setBusy]=useState(false),[pending,setPending]=useState(false),[connected,setConnected]=useState(false),[memoryError,setMemoryError]=useState('');
const [selected,setSelected]=useState(null),[theme,setTheme]=useState('Romance'),[hostMode,setHostMode]=useState(mode);
const [search,setSearch]=useState(''),[remoteMovies,setRemoteMovies]=useState([]),[searching,setSearching]=useState(false),[preview,setPreview]=useState(null),[notice,setNotice]=useState(''),[manualInvite,setManualInvite]=useState(false);
const inviteInput=useRef(null),inviteTextInput=useRef(null),inviteAction=useRef(false),markQueue=useRef(null);
const [inviteBusy,setInviteBusy]=useState(false);
const [pendingSquares,setPendingSquares]=useState([]);
const isHost=Boolean(session&&room?.host_player_id===session.player_id);
useEffect(()=>{
 if(!startFresh)return;
 const frame=requestAnimationFrame(()=>{
  document.getElementById('play-together-heading')?.focus({preventScroll:true});
  window.scrollTo({top:0,behavior:'instant'});
 });
 return ()=>cancelAnimationFrame(frame);
},[startFresh]);
useEffect(()=>{
 if(!card||room?.status==='lobby')return;
 const frame=requestAnimationFrame(()=>document.querySelector('.live-game-table:not(.board-screen) > .board-actions')?.scrollIntoView({block:'start',behavior:'instant'}));
 return ()=>cancelAnimationFrame(frame);
},[session?.code,Boolean(card),room?.status]);
const chosen=selected?mergeMovieListings([[selected],catalog,remoteMovies])[0]:null;
const choices=useMemo(()=>mergeMovieListings([catalog,remoteMovies]).filter(m=>isLaunchMovie(m)&&matchesMovieQuery(m,search)).slice(0,12),[catalog,remoteMovies,search]);
function selectMovie(m){if(!isLaunchMovie(m)){setError('Horror is reserved for a future standalone game.');return;}setSelected(m);setTheme(resolveCardTheme(m));setSearch(m.title);setError('')}
useEffect(()=>{
 const term=search.trim();
 if(term.length<3){setRemoteMovies([]);setSearching(false);return}
 const ctrl=new AbortController();setSearching(true);
 const timer=setTimeout(()=>Promise.allSettled([searchCatalog(term,{limit:35,signal:ctrl.signal}),searchPublicMovies(term,{signal:ctrl.signal})]).then(results=>{
  if(ctrl.signal.aborted)return;
  setRemoteMovies(mergeMovieListings([results[0].status==='fulfilled'?results[0].value.items:[],results[1].status==='fulfilled'?results[1].value:[]]).filter(isLaunchMovie));
 }).finally(()=>{if(!ctrl.signal.aborted)setSearching(false)}),350);
 return()=>{clearTimeout(timer);ctrl.abort()};
},[search]);
useEffect(()=>{
 if(session){setPreview(null);return}
 const normalized=normalizeRoomCode(code);if(!normalized){setPreview(null);return}
 let alive=true;const timer=setTimeout(()=>roomRequest({action:'preview',code:normalized}).then(data=>{if(alive)setPreview(data.room||null)}).catch(()=>{if(alive)setPreview(null)}),250);
 return()=>{alive=false;clearTimeout(timer)};
},[session?.code,code]);
const latestRoom=useRef(initial?.room||null);
const latestSnapshot=useRef({revision:initial?.revision??-1,marked:initial?.marked||[]});
const incomingRoomCode=startFresh?null:parseRoomInvite(window.location.search);
let inviteLink='';
try{if(session?.code)inviteLink=roomInviteUrl(window.location.href,session.code)}catch{}
const invitationText=inviteLink?roomInviteMessage(inviteLink,room?.movie_title||'Movie Night',room?.movie_collection||'Unspecified',room?.season||''):'';
async function copyInviteLink(){
 if(!inviteLink||inviteAction.current)return;
 inviteAction.current=true;setInviteBusy(true);
 // Android may leave navigator.clipboard.writeText pending while permission UI
 // is open. Expose a selectable invitation immediately, before any await.
 setManualInvite(true);
 setNotice('Copying link… If Android blocks it, long-press the invitation text below or use Share Invite.');
 try{
  const result=await copyRoomInvite(inviteLink,{input:inviteInput.current});
  setNotice(result==='copied'?'Copy attempted. Paste the link to confirm; if it is missing, use Share Invite or the ready-to-send text below.':'Clipboard blocked. Use Share Invite, or long-press the ready-to-send text below.');
 }catch{setNotice('Copy unavailable. Use Share Invite or long-press the invitation text below.')}finally{inviteAction.current=false;setInviteBusy(false)}
}
async function shareInviteLink(){
 if(!inviteLink||inviteAction.current)return;
 inviteAction.current=true;setInviteBusy(true);
 // Android's native share sheet may hang without resolving. Keep the complete
 // invitation selectable immediately, even while the share promise is pending.
 setManualInvite(true);
 setNotice('Opening sharing… If Android stalls, long-press the invitation text below.');
 try{const result=await shareRoomInvite(inviteLink,room?.movie_title||'Movie Night',{input:inviteInput.current,collection:room?.movie_collection||'Unspecified',theme:room?.season||''});
  if(result==='shared')setNotice('Shared to the selected app.');
  if(result==='pending')setNotice('Sharing did not respond. The invitation is available below; copy it or try again after closing the share sheet.');
  if(result==='cancelled')setNotice('Sharing cancelled. Your invitation link remains available below.');
  if(result==='copied'){setManualInvite(true);setNotice('Copy attempted. Paste to confirm, or use the invitation text below.');}
  if(result==='manual'){setManualInvite(true);setNotice('Sharing and copying are unavailable here. Long-press the invitation text below to copy it.');}
 }catch{setNotice('Share unavailable. Long-press the link to copy it.')}finally{inviteAction.current=false;setInviteBusy(false)}
}
async function copyFullInvite(){
 const field=inviteTextInput.current;
 if(!invitationText)return;
 if(!field){setManualInvite(true);setNotice('The ready-to-send invitation is below. Select Copy Invitation Text to copy it.');return}
 // This action stays usable even if native sharing is pending.
 try{const result=await copyInvitationText(invitationText,{input:field});setNotice(result==='copied'?'Invitation copy attempted. Paste to confirm the complete message.':'Clipboard unavailable. Long-press the selected invitation to copy it.')}
 catch{setNotice('Copy unavailable. Long-press the invitation text below.')}
}
const trackedRoom = useRef(null);
useEffect(() => {
 if (!session?.code || !card || room?.status !== 'playing' || trackedRoom.current === session.code) return;
 trackedRoom.current = session.code;
 const key = 'cl-counted-room:' + session.code;
 try {
  if (localStorage.getItem(key)) return;
  localStorage.setItem(key,'1');
 } catch {}
 window.clWebsiteTrack?.('bingo_card_started');
}, [session?.code, card, room?.status]);
const update=(data,credentials=session)=>{if(data.room){latestRoom.current=nextRoomState(latestRoom.current,data.room);setRoom(latestRoom.current);}if(data.card)setCard(data.card);const next=nextPlayerSnapshot(latestSnapshot.current,data);if(next!==latestSnapshot.current){latestSnapshot.current=next;setMarks(next.marked);setRevision(next.revision)}if(credentials){const stored=rememberRoom(credentials,{room:latestRoom.current,card:data.card||card,...next},undefined,{activate:false});setMemoryError(stored?'':'This browser could not save your game on this device. Keep this window open until storage is available.');}setConnected(true)};
async function call(action,payload={}){if(action==='finish'&&!window.confirm('End this shared game for everyone? Your card and marks will stay in saved games.'))return null;setError('');setBusy(true);try{const data=await roomRequest({action,...payload,...(session?{code:session.code,token:session.token}:{})});let credentials=session;if(['create','join'].includes(action)){credentials={code:data.room.code,token:data.token,player_id:data.player_id};latestSnapshot.current={revision:-1,marked:[]};rememberRoom(credentials);setSession(credentials)}update(data,credentials);return data}catch(e){setError(e.message);return null}finally{setBusy(false)}}
useEffect(()=>{if(!session)return;return startRoomPolling({read:signal=>roomRequest({action:'state',code:session.code,token:session.token},{signal}),onData:data=>{update(data);setError('')},onReconnect:()=>setConnected(false),onError:e=>{setConnected(false);setError('Connection interrupted: '+e.message)}})},[session?.code,session?.token]);
useEffect(()=>{
 if(!session)return;let alive=true;
 const queue=createRoomMarkQueue({send:(index,revision)=>roomRequest({action:'mark',code:session.code,token:session.token,index,revision}),getRevision:()=>latestSnapshot.current.revision,onData:data=>{update(data);setError('')},onPending:indices=>{setPending(indices.length>0);setPendingSquares(indices)},onError:async error=>{setConnected(false);setError(error.message+' Queued taps were not confirmed. Reconnect, check your marks, then tap those squares again.');try{const data=await roomRequest({action:'state',code:session.code,token:session.token});if(alive)update(data)}catch{}}});
 markQueue.current=queue;return()=>{alive=false;queue.dispose();markQueue.current=null};
},[session?.code,session?.token]);
function mark(index){if(busy||!connected)return;markQueue.current?.enqueue(index)}

function saveCard(){
 return rememberRoom(session,{room,card,...latestSnapshot.current},undefined,{activate:false});
}

function exitRoom(next){
 if(pending||busy){
  setError('Please wait for the current game action to finish saving, then try again.');return;
 }
 if(card&&!saveCard()){
  setMemoryError('This browser could not save your card. Keep this window open.');return;
 }
 markQueue.current?.dispose();
 deactivateRoom(session);
 next();
}
function leave(){exitRoom(onLeave)}
function leaveToSetup(){exitRoom(onBackToSetup)}
// The backend enforces permissions; the UI also keeps host controls out of the guest flow.
const completedLines=winningLines(marks,true);
const myLines=completedLines.length;
const winningIndices=new Set(completedLines.flat());
const celebrate=room?.mode==='blackout'?marks.length===25:myLines>0;
const roomCardKey=card&&session?.code;
const previousWin=useRef(null);
const [celebrationRoom,setCelebrationRoom]=useState(null);
useEffect(()=>{
 const previous=previousWin.current;
 previousWin.current={key:roomCardKey,won:celebrate};
 if(!celebrate||previous?.key!==roomCardKey)setCelebrationRoom(null);
 else if(roomCardKey&&!previous.won)setCelebrationRoom(roomCardKey);
},[roomCardKey,celebrate]);
const joinForm=<section className="room-join-panel" aria-label="Join a game"><h3>{incomingRoomCode?"You've been invited to play!":'Join a Game'}</h3>
  {preview&&<MovieDetails movie={preview} theme={preview.season} heading="YOU'RE INVITED TO WATCH"/>}
  <label htmlFor="join-nickname">Your nickname</label><input id="join-nickname" maxLength="32" placeholder="Your nickname" value={name} onChange={e=>setName(e.target.value)}/>
  <label htmlFor="join-code">Room code</label><div className="room-join"><input id="join-code" aria-label="Room code" placeholder="Seven-character code" maxLength="7" inputMode="text" autoCapitalize="characters" autoCorrect="off" spellCheck={false} value={code} onChange={e=>setCode(e.target.value.toUpperCase())}/><button className="primary" disabled={!name.trim()||!normalizeRoomCode(code)||busy} onClick={()=>call('join',{name:name.trim(),code:normalizeRoomCode(code)})}>Join Game</button></div>
  <p className="fineprint">Enter a nickname to enable Join Game. Your invitation fills in the code automatically. You do not need to select a movie.</p>
 </section>;
const hostForm=<section className="room-host-panel" aria-label="Host a game"><h3>Host a Game</h3>
  <p>Pick the movie and Bingo theme here. Everyone joining automatically sees the same movie and collection.</p>
  <label htmlFor="host-nickname">Your nickname</label><input id="host-nickname" maxLength="32" placeholder="Your nickname" value={name} onChange={e=>setName(e.target.value)}/>
  <label htmlFor="host-movie-search">Choose your movie by title, network, studio or verified provider listing</label><input id="host-movie-search" placeholder="Search movie, network, studio or listing…" value={search} onChange={e=>{setSearch(e.target.value);setSelected(null)}}/>
  <p className="fineprint">Provider listings do not guarantee current streaming availability.</p>
  {searching&&<p className="fineprint" role="status">Searching more movies…</p>}
  {!selected&&search.trim()&&<div className="room-movie-options" role="group" aria-label="Choose movie">{choices.map(m=><button type="button" key={m.id||m.title+'-'+m.release_year} onClick={()=>selectMovie(m)}><strong>{m.title}</strong><span>{Number.isInteger(m.release_year)?m.release_year+' · ':''}{m.season==='Unspecified'?'Collection unverified':m.season}</span></button>)}
   {!searching&&search.trim().length>=3&&<button type="button" onClick={()=>selectMovie({id:'custom-'+search.trim(),title:search.trim(),season:'Unspecified',kind:'CUSTOM · TITLE UNVERIFIED'})}>Use “{search.trim()}” as an unverified title</button>}
  </div>}
  {chosen&&<><MovieDetails movie={chosen} theme={theme} heading="SELECTED MOVIE"/><button type="button" onClick={()=>{setSelected(null);setSearch('')}}>Change Movie</button></>}
  <label htmlFor="host-theme">Bingo card theme</label><select id="host-theme" value={theme} onChange={e=>setTheme(e.target.value)}>{THEMES.map(t=><option key={t} value={t}>{themeLabel(t)}</option>)}</select>
  <p className="fineprint">The Bingo theme does not change the movie's actual catalog collection. Unverified titles remain labeled unverified.</p>
  <label htmlFor="host-mode">Game mode</label><select id="host-mode" value={hostMode} onChange={e=>setHostMode(e.target.value)}><option value="classic">Classic Bingo</option><option value="chase">Cheese Chase</option><option value="blackout">Blackout</option><option value="marathon">Movie Marathon</option></select>
  <button className="primary room-create-button" disabled={!name.trim()||!chosen?.title||busy} onClick={()=>call('create',{name:name.trim(),movie_title:chosen.title,movie_collection:chosen.season||'Unspecified',poster_url:approvedMoviePoster(chosen)?.url||null,release_year:Number.isInteger(chosen.release_year)?chosen.release_year:null,season:theme,mode:hostMode})}>Create Room</button>
 </section>;
return <section className={'panel multiplayer'+(session?' has-session':'')}><div className="eyebrow">LIVE MOVIE NIGHT</div><h2 id="play-together-heading" tabIndex={-1}>Play Together</h2>
<p className="multiplayer-intro">No accounts or passwords. The host chooses the movie and Bingo theme; guests enter a nickname and receive their own randomized cards.</p>
{session?<>
 {incomingRoomCode&&incomingRoomCode!==session.code&&<p role="status" className="room-error">This device is still in room {session.code}. <button type="button" onClick={leave}>Switch to invited room {incomingRoomCode}</button></p>}
 <MovieDetails movie={room} theme={room?.season} heading="YOUR SHARED MOVIE"/>
 <div className={'live-game-layout '+(room?.status==='playing'?'is-playing':'')}><aside className="room-console"><div className="room-header"><div><small>YOUR ROOM CODE</small><strong>{session.code}</strong></div><div><button onClick={()=>document.getElementById('shared-bingo-card')?.scrollIntoView({block:'start',behavior:'smooth'})}>Back to my card</button><button type="button" onClick={leaveToSetup}>Start or Join Another Game</button><button onClick={leave}>{card?'Back to Saved Games':'Leave This Device'}</button></div></div>
 {inviteLink&&<details className="room-invite" open={room?.status==='lobby'}><summary>Invite friends to this game</summary><label htmlFor="room-invite-url">Invite friends with this unique room link</label>
  <input ref={inviteInput} id="room-invite-url" aria-label="Room invitation link" readOnly value={inviteLink} onFocus={e=>e.target.select()} onClick={e=>e.currentTarget.select()}/>
  <div className="room-invite-controls"><button className="primary" type="button" disabled={inviteBusy} onClick={copyInviteLink}>Copy Invite Link</button><button type="button" disabled={inviteBusy} onClick={shareInviteLink}>Share Invite</button><button type="button" onClick={()=>{setManualInvite(true);setNotice("Use the selectable invitation text below if Samsung blocks copying.");}}>Copy Manually</button></div>
  {manualInvite&&<div className="room-invite-fallback" role="group" aria-label="Manual invitation text"><label htmlFor="room-invite-message">Ready-to-send invitation — long-press to copy</label><textarea ref={inviteTextInput} id="room-invite-message" readOnly rows={4} value={invitationText} onFocus={e=>e.currentTarget.select()} onClick={e=>e.currentTarget.select()}/><button type="button" onClick={()=>{const el=document.getElementById('room-invite-message');el?.focus();el?.select()}}>Select Invitation Text</button><button type="button" onClick={copyFullInvite}>Copy Invitation Text</button></div>}
  <p className="fineprint">On Samsung, Share Invite opens Android sharing when supported. If copying is blocked, the complete invitation text appears above. The URL contains only the room code, never your private session token.</p>
 </details>}
 <p><strong>{room?.movie_title||'Loading movie…'}</strong> · {room?.status||'connecting'}</p>
 <div className="player-list" aria-label="Players in room">{room?.players?.map(p=><div key={p.id}><strong>{p.name}{p.id===session.player_id?' (you)':''}</strong><span>{p.lines} lines · {p.marked} marked</span></div>)}</div>
 {memoryError&&<p className="room-error" role="status">{memoryError}</p>}
 {!connected&&<p className="room-notice" role="status">{card?'Your saved card and marks are here. Reconnecting to the game…':'Reconnecting to your saved game…'}</p>}
 {room?.status==='lobby'&&isHost&&<><p>Wait until everyone has joined before starting the movie.</p><button className="primary" disabled={busy||!connected} onClick={()=>call('start')}>Start Movie (host only)</button></>}
 {room?.status==='lobby'&&!isHost&&<p role="status">Waiting for the host to start the movie.</p>}
 </aside><div className="live-game-table">
 {room?.status==='finished'&&<RoomCardComparison players={room.players||[]}/>}
 {card&&<><div className="table-heading board-actions"><BoardScreenButton key={session.code+':'+(room?.status==='finished'?'finished':'active')} openOnStart={room?.status==='playing'} onBackToSetup={leaveToSetup} chatMovie={{title:room?.movie_title,release_year:room?.release_year}} chatNickname={room?.players?.find(player=>player.id===session.player_id)?.name} chatCardId={'shared:'+session.player_id} chatMarked={marks} chatFree={true} chatCredentials={session}/><WinCelebration won={celebrate&&celebrationRoom===session.code} blackout={room?.mode==='blackout'} lines={myLines} onDismiss={()=>setCelebrationRoom(null)}/></div><GameFeel saveControl={<SaveGame key={session.code+':'+session.player_id} disabled={pending||!room||latestSnapshot.current.revision<0} saveCard={saveCard}
  suggestedNickname={room?.players?.find(player=>player.id===session.player_id)?.name}
  game={{movie:{title:room?.movie_title,release_year:room?.release_year},marked:marks,free:true}}/>} cardKey={session.code+card.map(t=>t.id).join()} marked={marks} free={true} mode={room?.mode} active={room?.status==='playing'}/><p className="room-play-progress" role="status">{pending?('Saving '+pendingSquares.length+' tap'+(pendingSquares.length===1?'':'s')+'…'):(marks.filter(i=>i!==12).length+' of 24 marked · '+myLines+' completed line'+(myLines===1?'':'s'))}{!pending&&room?.status==='playing'&&(' · '+(room.mode==='blackout'?(25-marks.length)+' squares to blackout':Math.min(...LINES.map(line=>line.filter(i=>i!==12&&!marks.includes(i)).length).filter(n=>n>0),5)+' squares to the next line'))}</p>
 <div id="shared-bingo-card" className={"board game-feel-board live-board"+(celebrate?" winner":"")} role="group" aria-label="Multiplayer Bingo card" aria-busy={pending}>{'BINGO'.split('').map((l,i)=><div className="letter" key={'letter-'+i}>{l}</div>)}{card.map((t,i)=>{const marked=i===12||marks.includes(i);return <button key={i} className={'square '+(i===12?'is-free ':'')+(pendingSquares.includes(i)?'saving ':'')+(marked?'marked ':'')+(winningIndices.has(i)?'in-line':'')} aria-label={'BINGO'[i%5]+(Math.floor(i/5)+1)+': '+(i===12?'CHEESE LOUISE POD':displayLabel(t.label))+(i===12?' (free center square)':'')} aria-pressed={marked} aria-busy={pendingSquares.includes(i)} aria-disabled={!connected||room?.status!=='playing'||i===12} disabled={!connected||room?.status!=='playing'||i===12} onClick={()=>mark(i)} title={t.reason||t.label}><TropeIllustration trope={t}/><BoardLabel trope={t}/>{marked&&<b aria-hidden="true">✓</b>}</button>})}</div><CardArtGuide card={card} marked={marks} free={true} disabled={busy||!connected||room?.status!=='playing'} onMark={mark}/><p className="fineprint" aria-live="polite">{myLines} completed lines. Marks are saved on the server and restored after reconnection.</p>{celebrate&&<div className="victory" role="status"><h3>{room?.mode==='blackout'?'Blackout!':'BINGO!'}</h3><p>{myLines} completed {myLines===1?'line':'lines'} on your card.</p></div>}</>}
 {room?.status==='playing'&&isHost&&<button disabled={busy||pending||!connected} onClick={()=>call('finish')}>Finish Movie (host only)</button>}
 {room?.status==='finished'&&<p>Movie night complete. Your card and marks remain in Your saved games on this device.</p>}
</div></div></>:<>
 <button type="button" className="my-games-link" onClick={onLeave}>My Games</button>
 <div className="room-forms">
  {incomingRoomCode?<>{joinForm}{hostForm}</>:<>{hostForm}{joinForm}</>}
 </div>
</>}
{error&&<p role="alert" className="room-error">{error}</p>}{notice&&<p role="status" className="room-notice">{notice}</p>}
<p className="fineprint">Free multiplayer early access · Up to 12 players · Room expires after 12 hours · No chat or automatic scene verification.</p></section>}
