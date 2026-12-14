import GameFeel from './GameFeel.jsx';
import BoardLabel from './BoardLabel.jsx';
import WinCelebration from './WinCelebration.jsx';
import BoardScreenButton from './BoardScreenButton.jsx';
import {displayLabel} from './engine/displayLabel.mjs';
import './hq-results-link.js';
import React,{useEffect,useMemo,useState} from 'react';
import{createRoot}from'react-dom/client';
import{score,toggle,winningLines}from './engine/bingo.mjs';
import{analyzeMovie,buildCard,replaceSquare,balance,CHEESE}from './engine/intelligence.mjs';
import{LAUNCH_THEMES,themeLabel,resolveCardTheme,isLaunchMovie}from './engine/launchCollections.mjs';
import{refreshUntouchedCard,hasRetiredTrope}from './engine/retiredTropes.mjs';
import TropeIllustration from './TropeIllustration.jsx';
import {resolveIllustration} from './engine/illustrationRegistry.mjs';
import StoryArtwork from './StoryArtwork.jsx';
import CardArtGuide from './CardArtGuide.jsx';
import{approvedMoviePoster}from './engine/posters.mjs';
import{orderMoviesForBrowsing}from './engine/movieOrdering.mjs';
import{encodeInvitation,parseInvitation}from './engine/invitations.mjs';
import{parseRoomInvite}from './engine/roomInvites.mjs';
import{readDiscoverySearch}from './engine/discoverySearch.mjs';
import{mergeMovieListings,movieEvidenceLabel,matchesMovieQuery}from './engine/movieListings.mjs';
import{loadStaticCatalog}from './services/staticCatalog.js';
import Multiplayer from './Multiplayer.jsx';
import SavedGames from './SavedGames.jsx';
import SaveGame from './SaveGame.jsx';
import {initialGameTab,rememberRoom} from './engine/roomMemory.mjs';
import CheeseTray from './CheeseTray.jsx';
import {bestMovieScores} from './engine/movieScores.mjs';
import {validateCheesePackage,buildSharedCheeseSuggestions,applyEditorialToCard} from './engine/sharedCheese.mjs';
import './style.css';
import './cinematic-theme.css';
import './board-labels.css';
import {searchPublicMovies} from './services/movieSearch.js';
import {searchCatalog} from './services/catalog.js';
import {loadPublishedMoviePosters} from './services/publishedPosters.mjs';
import {loadResolvedPosters} from './services/resolvedPosters.mjs';
const BRAND='Brought to you by the Cheese Louise Podcast';
const KEY='romantiverse-v2',HISTORY='romantiverse-history-v2',FAVORITES='romantiverse-favorites-v2';
const read=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback}catch{return fallback}};
const write=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true}catch{return false}};
const SOLO_CARDS='romantiverse-solo-cards-v1';
const validSoloCard=card=>typeof card?.movie?.title==='string'&&Array.isArray(card.card)&&card.card.length===25&&Array.isArray(card.marked);
const soloCardId=card=>card.startedAt||'legacy';
function savedSoloCards(){
 const cards=read(SOLO_CARDS,[]);
 return Array.isArray(cards)?cards.filter(validSoloCard):[];
}

const seed=()=>{if(globalThis.crypto?.getRandomValues){const value=new Uint32Array(1);globalThis.crypto.getRandomValues(value);return value[0]}return Math.floor(Math.random()*4294967295)};
const MODES=[{id:'classic',name:'Classic Bingo',description:'First complete line wins'},{id:'chase',name:'Cheese Chase',description:'Collect as many lines as you can'},{id:'blackout',name:'Blackout Challenge',description:'Mark every square before credits'},{id:'marathon',name:'Movie Marathon',description:'Build a running movie-night score'}];
const ICONS={Christmas:'✦',Fall:'❦'};
const premiereSeed=[
 ['The Nights Before Christmas','2026-11-14'],
 ['Our Holiday Playbook','2026-11-20'],
 ['Christmas in Blue Dog Valley','2026-11-21'],
 ['Double Booked for the Holidays','2026-11-22']
].map(([name,airdate])=>({name,airdate}));
const easternDate=()=>new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date());
const premiereCacheKey='rb-hallmark-premieres-v1';
function useHallmarkPremieres(){
 const [schedule,setSchedule]=useState(()=>{
  const cached=read(premiereCacheKey,null);
  return Array.isArray(cached)&&cached.length?cached:premiereSeed;
 });
 const [today,setToday]=useState(easternDate);
 useEffect(()=>{
  const controller=new AbortController();
  let pending=false;
  async function refresh(){
   setToday(easternDate());
   if(pending)return;
   pending=true;
   try{
    const response=await fetch('https://api.tvmaze.com/shows/86160/episodes',{signal:controller.signal});
    if(!response.ok)return;
    const episodes=await response.json();
    if(!Array.isArray(episodes)||controller.signal.aborted)return;
    const valid=episodes.filter(entry=>typeof entry?.name==='string'&&entry.name.trim()&&/^\d{4}-\d{2}-\d{2}$/.test(entry.airdate));
    const titles=new Map([...premiereSeed,...valid].map(entry=>[entry.airdate.slice(0,4)+':'+entry.name.trim().toLowerCase(),entry]));
    const next=[...titles.values()].map(({name,airdate})=>({name,airdate}));
    write(premiereCacheKey,next);
    setSchedule(next);
   }catch{
    // Keep the last usable schedule when the listings service is unavailable.
   }finally{pending=false}
  }
  refresh();
  const timer=setInterval(refresh,30*60*1000);
  window.addEventListener('focus',refresh);
  return()=>{controller.abort();clearInterval(timer);window.removeEventListener('focus',refresh)};
 },[]);
 return {schedule,today};
}
function premiereMovie(entry){
 const title=entry.name.trim();
 const release_year=Number(entry.airdate.slice(0,4));
 const isNights=title===premiereSeed[0].name;
 return {
  id:'hallmark-premiere-'+release_year+'-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-'),
  title,release_year,release_date:entry.airdate,season:'Christmas',network:'Hallmark Channel',is_demo:false,
  verification_status:'metadata_verified',
  source_url:'https://www.tvmaze.com/shows/86160/hallmark-channels-countdown-to-christmas/episodes',
  synopsis:isNights?'A journalist meets a man who keeps reliving Christmas Eve. He remembers every encounter. She starts fresh each time.':'',
  story_facts:{setting:[],relationship:[],conflict:[],event:[]}
 };
}
function CheeseLouisePicks({movies,onPlay,onBrowse}){
 if(!movies.length)return null;
 return <section className="panel" aria-labelledby="cheese-louise-picks">
  <div className="section-heading"><h2 id="cheese-louise-picks">From Cheese Louise</h2>
   <button onClick={onBrowse}>See all picks</button></div>
  <ul>{movies.slice(0,6).map(movie=><li key={movie.id}>{movie.title} <button onClick={()=>onPlay(movie,'Auto')} aria-label={'Play '+movie.title}>Play Bingo</button></li>)}</ul>
 </section>;
}
function matchesDiscoverQuery(movie,query){
 const birdingTitle=/^adventures in love (?:&|and) birding$/i.test(movie.title);
 return matchesMovieQuery(movie,query)||(birdingTitle&&matchesMovieQuery({...movie,title:'Adventures in Love and Birdwatching'},query));
}
// Short public movie links carry only a title slug and optional release year.
const movieSlug=title=>String(title||'').normalize('NFKD').replace(/\p{M}/gu,'').toLowerCase().replace(/[^\p{L}\p{N}]+/gu,'-').replace(/^-+|-+$/g,'');
function readDirectMovieLink(search,hash=''){
 const p=new URLSearchParams(search);
 if(p.has('invite')||/^#(?:invite|card)=/.test(hash)||parseRoomInvite(search))return null;
 const values=p.getAll('play'),years=p.getAll('year');
 if(values.length!==1||years.length>1||!values[0]||values[0].length>200||movieSlug(values[0])!==values[0])return null;
 const year=years.length?Number(years[0]):null;
 if(years.length&&(!/^\d{4}$/.test(years[0])||year<1900||year>2200))return null;
 return {slug:values[0],year};
}
function directMovieUrl(movie){
 const slug=movieSlug(movie.title);
 if(!slug)throw Error('Movie title unavailable');
 const url=new URL('/',location.origin);
 url.searchParams.set('play',slug);
 if(Number.isInteger(movie.release_year)&&movie.release_year>=1900&&movie.release_year<=2200)url.searchParams.set('year',String(movie.release_year));
 return url.href;
}

function CardArtworkExport({game}){
 const [busy,setBusy]=useState(false),[message,setMessage]=useState('');
 async function saveArt(closeup){
  if(busy)return;
  setBusy(true);setMessage('Preparing original card artwork…');
  try{
   if(!Array.isArray(game.card)||game.card.length!==25)throw Error('A complete card is required.');
   const selected=closeup?game.card.filter(t=>t.category!=='free').slice(0,4):game.card;
   const load=src=>new Promise((resolve,reject)=>{
    const img=new Image();
    const timer=setTimeout(()=>reject(Error('Artwork timed out.')),12000);
    img.onload=()=>{clearTimeout(timer);resolve(img)};
    img.onerror=()=>{clearTimeout(timer);reject(Error('Artwork failed to load.'))};
    img.src=src;
   });
   const images=await Promise.all(selected.map(async t=>{
    const art=resolveIllustration(t,{base:import.meta.env.BASE_URL});
    if(!art)throw Error('Missing original artwork for '+t.label);
    if(art.detailSrc){try{return await load(art.detailSrc)}catch{}}
    return load(art.src);
   }));
   const canvas=document.createElement('canvas');canvas.width=1080;canvas.height=1350;
   const g=canvas.getContext('2d');if(!g)throw Error('Image export is unavailable on this device.');
   const green='#193f35',gold='#e7bd75',cream='#fff4db',paper='#f4ead1';
   function rect(x,y,w,h,color){g.fillStyle=color;g.fillRect(x,y,w,h)}
   function text(value,x,y,width,maxSize,maxLines,color,serif=false){
    const words=String(value||'').trim().split(/\s+/u);
    g.textAlign='center';g.textBaseline='middle';g.fillStyle=color;
    for(let size=maxSize;size>=10;size--){
     g.font='bold '+size+'px '+(serif?'Georgia,serif':'Arial,sans-serif');
     if(words.some(w=>g.measureText(w).width>width))continue;
     let line='',lines=[];
     for(const word of words){const next=line?line+' '+word:word;if(line&&g.measureText(next).width>width){lines.push(line);line=word}else line=next}
     if(line)lines.push(line);
     if(lines.length<=maxLines){lines.forEach((l,i)=>g.fillText(l,x,y+(i-(lines.length-1)/2)*size*1.12));return}
    }
    g.font='bold 12px Arial,sans-serif';g.fillText(String(value).slice(0,50),x,y,width);
   }
   rect(0,0,1080,1350,green);
   g.strokeStyle=gold;g.lineWidth=3;g.strokeRect(19,19,1042,1312);
   text('CHEESE LOUISE PRESENTS',540,55,970,26,1,gold);
   text('Romantiverse Bingo',540,110,990,64,1,cream,true);
   text(game.movie.title,540,187,990,48,2,cream,true);
   if(closeup){
    const cell=430,gap=18,left=101,top=240;
    selected.forEach((t,i)=>{
     const x=left+(i%2)*(cell+gap),y=top+Math.floor(i/2)*440;
     rect(x,y,cell,424,paper);
     g.drawImage(images[i],x+30,y+8,370,370);
     text(displayLabel(t.label),x+cell/2,y+400,cell-20,30,2,green);
    });
    text('A closer look at tonight’s illustrated tropes',540,1134,980,28,1,gold);
   }else{
    const cell=192,gap=8,left=44,top=278;
    [...'BINGO'].forEach((l,i)=>text(l,left+i*(cell+gap)+cell/2,250,cell,34,1,gold));
    selected.forEach((t,i)=>{
     const x=left+(i%5)*(cell+gap),y=top+Math.floor(i/5)*170;
     rect(x,y,cell,162,paper);
     g.drawImage(images[i],x+35,y+3,122,122);
     text(t.category==='free'?'FREE SPACE':displayLabel(t.label),x+cell/2,y+142,cell-10,20,2,green);
    });
    text('Example card • Every game can be different',540,1134,980,27,1,gold);
   }
   text('FREE TO PLAY • NO DOWNLOADS',540,1190,980,32,1,cream);
   text('Watch it. Play it. Laugh with us.',540,1240,980,30,1,gold);
   text('bingo.cheeselouisepod.com',540,1285,980,27,1,cream);
   const blob=await new Promise((resolve,reject)=>canvas.toBlob(b=>b?resolve(b):reject(Error('Image export failed.')),'image/png'));
   const url=URL.createObjectURL(blob),a=document.createElement('a');
   a.href=url;a.download=movieSlug(game.movie.title)+(closeup?'-bingo-artwork':'-bingo-card')+'.png';
   document.body.appendChild(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),30000);
   setMessage('Image ready. Share the saved PNG in your social post.');
  }catch(e){setMessage(e.message||'Image export failed. Please try again.')}
  finally{setBusy(false)}
 }
 return <section aria-label="Share original Bingo artwork" style={{margin:'16px 0',padding:'12px',border:'1px solid #d7b79a',borderRadius:8}}>
  <h3>Share the artwork</h3><p>Save the actual illustrations from this movie’s card. No scores, nicknames or marked squares are included.</p>
  <div style={{display:'flex',flexWrap:'wrap',gap:8}}>
   <button type="button" className="primary" disabled={busy} onClick={()=>saveArt(false)}>Save full Bingo card image</button>
   <button type="button" disabled={busy} onClick={()=>saveArt(true)}>Save artwork close-up</button>
  </div><p role="status" className="fineprint">{message}</p>
 </section>
}

function App(){
const {schedule,today}=useHallmarkPremieres();
const [hqOnly,setHqOnly]=useState(false);
const [sharedPackage,setSharedPackage]=useState(null);
const [shareUrl,setShareUrl]=useState('');
 const [directMovie,setDirectMovie]=useState(()=>readDirectMovieLink(window.location.search,window.location.hash));
const [remoteMovies,setRemoteMovies]=useState([]),[remoteLoading,setRemoteLoading]=useState(false),[remoteError,setRemoteError]=useState('');
const [liveMovies,setLiveMovies]=useState([]),[catalogError,setCatalogError]=useState(''),[catalogLoading,setCatalogLoading]=useState(true);
const [showMovies,setShowMovies]=useState([]);
const [publishedMovies,setPublishedMovies]=useState([]),[resolvedMovies,setResolvedMovies]=useState([]);
const [game,setGame]=useState(()=>refreshUntouchedCard(read(KEY,null))),[history,setHistory]=useState(()=>read(HISTORY,[])),[favorites,setFavorites]=useState(()=>read(FAVORITES,[]));
const [tab,setTab]=useState(()=>new URLSearchParams(location.search).has('invite')||/^#(?:invite|card)=/.test(location.hash)||readDirectMovieLink(location.search,location.hash)?'discover':initialGameTab({roomInvite:parseRoomInvite(window.location.search)})),[query,setQuery]=useState(()=>readDirectMovieLink(window.location.search,window.location.hash)?.slug.replace(/-/g,' ')||readDiscoverySearch(window.location.search)),[season,setSeason]=useState('Auto'),[custom,setCustom]=useState(''),[free,setFree]=useState(true),[mode,setMode]=useState('classic'),[difficulty,setDifficulty]=useState('slightly-harder'),[ratio,setRatio]=useState(67),[notice,setNotice]=useState(''),[editIndex,setEditIndex]=useState(null),[filter,setFilter]=useState('All'),[showClues,setShowClues]=useState(false);
useEffect(()=>{const ctrl=new AbortController();Promise.allSettled([loadStaticCatalog({signal:ctrl.signal}),searchCatalog('',{limit:100,signal:ctrl.signal})]).then(results=>{if(ctrl.signal.aborted)return;const items=mergeMovieListings(results.map(r=>r.status==='fulfilled'?r.value.items:[]));setLiveMovies(items.filter(isLaunchMovie).map(m=>({...m,story_facts:m.story_facts||{setting:[],relationship:[],conflict:[],event:[]},kind:'CATALOG MOVIE · SCENES UNVERIFIED'})));setCatalogError(items.length?'':'Movie catalog temporarily unavailable. You can still play any title.')}).finally(()=>{if(!ctrl.signal.aborted)setCatalogLoading(false)});return()=>ctrl.abort()},[]);
useEffect(()=>{
 // HQ changes propagate automatically on page load, when returning to the tab,
 // and every five minutes without a public connection to private HQ tables.
 let controller=null;
 const refresh=async()=>{
  controller?.abort();const next=new AbortController();controller=next;
  const results=await Promise.allSettled([
   loadPublishedMoviePosters({signal:next.signal}),
   loadPublishedMoviePosters({signal:next.signal,showOnly:true})
  ]);
  if(next.signal.aborted)return;
  const [artwork,show]=results;
  if(artwork.status==='fulfilled')setPublishedMovies(artwork.value);
  if(show.status==='fulfilled')setShowMovies(show.value);
 };
 const onVisible=()=>{if(document.visibilityState==='visible')refresh()};
 refresh();
 const timer=window.setInterval(refresh,300000);
 document.addEventListener('visibilitychange',onVisible);
 return()=>{controller?.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible)};
},[]);
useEffect(()=>{
 // Server-side cache of verified TMDB artwork for the public Bingo catalog.
 // Does not require a login or expose Cheese Louise HQ workspace information.
 let controller=null;
 const refresh=async()=>{
  controller?.abort();const next=new AbortController();controller=next;
  try{const items=await loadResolvedPosters({signal:next.signal});if(!next.signal.aborted)setResolvedMovies(items)}
  catch(error){if(!next.signal.aborted)console.warn('Public poster cache refresh unavailable',error)}
 };
 const onVisible=()=>{if(document.visibilityState==='visible')refresh()};
 refresh();const timer=window.setInterval(refresh,300000);
 document.addEventListener('visibilitychange',onVisible);
 return()=>{controller?.abort();window.clearInterval(timer);document.removeEventListener('visibilitychange',onVisible)};
},[]);
useEffect(()=>{
 const term=query.trim();
 if(term.length<3){setRemoteMovies([]);setRemoteLoading(false);setRemoteError('');return;}
 const ctrl=new AbortController();setRemoteLoading(true);setRemoteError('');
 const timeout=setTimeout(()=>Promise.allSettled([searchCatalog(term,{limit:50,signal:ctrl.signal}),searchPublicMovies(term,{signal:ctrl.signal})]).then(results=>{if(ctrl.signal.aborted)return;const db=results[0].status==='fulfilled'?results[0].value.items:[];const publicResults=results[1].status==='fulfilled'?results[1].value:[];setRemoteMovies([...db.map(m=>({...m,story_facts:m.story_facts||{setting:[],relationship:[],conflict:[],event:[]},kind:'CATALOG MOVIE · SCENES UNVERIFIED'})),...publicResults].filter(isLaunchMovie));setRemoteError(results.every(r=>r.status==='rejected')?'Live search unavailable. You can still play any title.':'')}).finally(()=>{if(!ctrl.signal.aborted)setRemoteLoading(false)}),350);
 return()=>{clearTimeout(timeout);ctrl.abort()};
},[query]);
useEffect(()=>{
 const openInvite=()=>{
  const url=new URL(window.location.href);
  const tokens=url.searchParams.getAll('invite');
  const hash=url.hash;
  if(!tokens.length&&!hash.startsWith('#invite=')&&!hash.startsWith('#card='))return;
  const invite=tokens.length===1?parseInvitation('#invite='+tokens[0]):tokens.length?null:parseInvitation(hash);
  if(!invite){setTab('discover');setNotice('This Bingo invitation is incomplete. Ask for a fresh link or search for the movie.');return}
  try{
   const movie={id:'invite-'+invite.movie.title,title:invite.movie.title,season:invite.movie.season,...(invite.movie.release_year?{release_year:invite.movie.release_year}:{}),story_facts:{setting:[],relationship:[],conflict:[],event:[]}};
   const cardTheme=invite.cardTheme||invite.movie.season;
   if(!isLaunchMovie(movie)||cardTheme==='Horror'){setNotice('Horror Bingo is reserved for a future standalone game.');return;}
   const card=buildCard({...movie,season:cardTheme},{seed:seed(),free:invite.free,difficulty:invite.difficulty,cheeseRatio:invite.ratio/100});
   setShareUrl('');
    setGame({movie,cardTheme,card,marked:invite.free?[12]:[],free:invite.free,mode:invite.mode,difficulty:invite.difficulty,ratio:invite.ratio,startedAt:new Date().toISOString(),completed:false});
    window.clWebsiteTrack?.('bingo_card_started');
   setTab('play');setNotice('Your own randomized Bingo card is ready.');
   url.searchParams.delete('invite');
   window.history.replaceState(window.history.state,'',url.pathname+url.search);
  }catch{setNotice('This game invitation could not be opened.')}
 };
 openInvite();
 window.addEventListener('hashchange',openInvite);
 window.addEventListener('popstate',openInvite);
 return()=>{
  window.removeEventListener('hashchange',openInvite);
  window.removeEventListener('popstate',openInvite);
 };
},[]);
useEffect(()=>{
 // Browsers may restore a stale scroll position on reload, particularly on Android.
 // Keep the card actions in view when entering or resuming a solo game.
 const previous=window.history.scrollRestoration;
 window.history.scrollRestoration='manual';
 const place=()=>{
  if(tab==='play'){
   document.querySelector('.game-table:not(.board-screen) > .board-actions')?.scrollIntoView({block:'start',behavior:'instant'});
  }else if(tab!=='together')window.scrollTo({top:0,behavior:'instant'});
 };
 const frame=requestAnimationFrame(()=>requestAnimationFrame(place));
 return()=>{cancelAnimationFrame(frame);window.history.scrollRestoration=previous};
},[tab,game?.movie?.id]);
useEffect(()=>{
 write(KEY,game);
 if(validSoloCard(game)){
  write(SOLO_CARDS,[game,...savedSoloCards().filter(card=>soloCardId(card)!==soloCardId(game))].slice(0,30));
 }
},[game]);useEffect(()=>{write(HISTORY,history)},[history]);useEffect(()=>{write(FAVORITES,favorites)},[favorites]);
const active=game?.movie||null;const analysis=useMemo(()=>active?analyzeMovie({...active,season:game?.cardTheme||active.season}):null,[active?.title,active?.synopsis,active?.season,game?.cardTheme]);
const scoredHistory=useMemo(()=>bestMovieScores(history),[history]);
const status=game?score(game.marked,game.free):null;
const won=game&&(game.mode==='blackout'?game.marked.length===25:status.bingo);
const lines=game?winningLines(game.marked,game.free):[];
const [celebrationDismissed,setCelebrationDismissed]=useState(false);
useEffect(()=>{if(!won)setCelebrationDismissed(false)},[Boolean(won),game?.startedAt]);
const premiereListings=schedule.filter(entry=>{
 const days=(Date.parse(entry.airdate)-Date.parse(today))/86400000;
 return days>=-60&&days<=30;
}).map(premiereMovie);
const multiplayerCatalog=mergeMovieListings([liveMovies,resolvedMovies,publishedMovies,showMovies,premiereListings]).filter(isLaunchMovie);
const resolveDiscoverMovie=movie=>multiplayerCatalog.find(entry=>
 entry.release_year===movie.release_year&&entry.title.trim().toLowerCase()===movie.title.trim().toLowerCase())||movie;
const hqPicks=orderMoviesForBrowsing(mergeMovieListings([showMovies.map(resolveDiscoverMovie)]).filter(isLaunchMovie));
const available=orderMoviesForBrowsing(mergeMovieListings([
 (sharedPackage?.movies||[]).map(m=>({...m,kind:'CHEESE LOUISE CURATED'})),
 liveMovies.map(m=>({...m,kind:'REAL MOVIE · SCENES UNVERIFIED'})),
 remoteMovies,
 resolvedMovies,
 publishedMovies,
 showMovies,
 premiereListings
 ]).filter(m=>(query.trim()||m.title.trim().toLowerCase()!=='christmas in the rockies')&&isLaunchMovie(m)&&(filter==='All'||m.season===filter)&&matchesDiscoverQuery(m,query)&&(!hqOnly||!hqPicks.length||hqPicks.some(p=>p.id===m.id||p.title===m.title&&p.release_year===m.release_year))));
const activePoster=active?approvedMoviePoster(mergeMovieListings([[active],liveMovies,resolvedMovies,publishedMovies,showMovies])[0]):null;
function create(movie,selectedTheme=season){try{if(selectedTheme==='Horror'||!isLaunchMovie(movie))throw Error('Horror is reserved for a future standalone game.');const unclassified=movie.season==='Unspecified';const cardTheme=resolveCardTheme(movie,selectedTheme);const playable={...movie,season:cardTheme};let card=buildCard(playable,{seed:seed(),free,difficulty,cheeseRatio:ratio/100});
 const editorial=buildSharedCheeseSuggestions(playable,sharedPackage?.traits);
 if(editorial.length&&!['Romance','Spring','Summer'].includes(cardTheme))card=applyEditorialToCard(card,editorial);
setShareUrl('');setGame({movie,cardTheme,card,marked:free?[12]:[],free,mode,difficulty,ratio,startedAt:new Date().toISOString(),completed:false});
    window.clWebsiteTrack?.('bingo_card_started');setTab('play');setEditIndex(null);setNotice(unclassified?'The movie season is unverified. Using the '+themeLabel(cardTheme)+' card theme.':'Your movie night starts here. Card saved on this device.')}catch(e){setNotice(e.message)}}
// Wait for public catalog metadata instead of inventing a movie from a slug.
 useEffect(()=>{
  if(!directMovie||tab!=='discover')return;
  const matches=[...showMovies,...publishedMovies,...liveMovies,...premiereListings,...resolvedMovies,...remoteMovies]
   .filter(m=>isLaunchMovie(m)&&movieSlug(m.title)===directMovie.slug&&(!directMovie.year||m.release_year===directMovie.year));
  if(!matches.length)return;
  const movie=matches.sort((a,b)=>(b.release_year||0)-(a.release_year||0))[0];
  setDirectMovie(null);
  const url=new URL(window.location.href);
  url.searchParams.delete('play');url.searchParams.delete('year');
  window.history.replaceState(window.history.state,'',url.pathname+url.search+url.hash);
  setQuery('');
  create(movie,'Auto');
 },[directMovie,tab,showMovies,publishedMovies,liveMovies,resolvedMovies,remoteMovies,schedule,today]);
 async function copyMovieLink(){
  if(!game)return;
  try{
   const url=directMovieUrl(game.movie);
   setShareUrl(url);
   if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);setNotice('Direct movie link copied!');return}
  }catch{}
  setNotice('Select and copy the direct movie link below.');
 }
 function mark(i){if(!game||game.completed)return;setGame(g=>({...g,marked:toggle(g.marked,i,g.free)}))}
function edit(i,item){try{setGame(g=>({...g,card:replaceSquare(g.card,i,item)}));setEditIndex(null);setNotice('Square updated.')}catch(e){setNotice(e.message)}}
function openSoloCard(card){
 setGame(card);
 setShareUrl('');
 setEditIndex(null);
 setTab('play');
}
function deleteSoloCard(card){
 if(!window.confirm('Delete this card from My Games? Any recorded score stays in the Cheese Tray.'))return;
 const id=soloCardId(card);
 write(SOLO_CARDS,savedSoloCards().filter(saved=>soloCardId(saved)!==id));
 if(game&&soloCardId(game)===id){
  write(KEY,null);
  setGame(null);
  setShareUrl('');
  setEditIndex(null);
 }
 setNotice('Card deleted from My Games.');
}
function finish(){if(!game)return;const entry={id:Date.now(),title:game.movie.title,release_year:game.movie.release_year,season:game.movie.season,mode:game.mode,lines:lines.length,marked:game.marked.length-(game.free?1:0),won:Boolean(won),date:new Date().toISOString(),card:game.card.map(t=>t.label)};setHistory(h=>[entry,...h].slice(0,250));setGame(g=>({...g,completed:true}));setTab('results')}
function restart(){if(!game)return;if(window.confirm('Start a new card for this movie? Your current card will stay in My Games.'))create(game.movie,game.cardTheme||season)}
async function share(){
 if(!game)return;
 let url;
 try{
  // Keep a selectable link visible even if the native share sheet or clipboard is unavailable.
  const invitation=new URL(location.pathname,location.origin);
  const token=encodeInvitation(game);
  invitation.searchParams.set('invite',token);
  invitation.hash='invite='+token;
  url=invitation.href;
  setShareUrl(url);
 }catch{setNotice('Could not create a secure invitation link.');return}
 const text='Play Romantiverse Bingo with me for '+game.movie.title+'! You get a fresh randomized card.';
 try{
  if(navigator.share){await navigator.share({title:'Romantiverse Bingo — '+game.movie.title,text,url});return}
  if(navigator.clipboard?.writeText){await navigator.clipboard.writeText(url);setNotice('Game invitation link copied!');return}
 }catch{}
 setNotice('Select and copy your invitation link below.');
}
async function copyShareLink(){
 if(!shareUrl)return;
 try{
  if(!navigator.clipboard?.writeText)throw Error('Clipboard unavailable');
  await navigator.clipboard.writeText(shareUrl);
  setNotice('Game invitation link copied!');
 }catch{setNotice('Select and copy your invitation link below.')}
}
async function importCheesePackage(file){if(!file)return;try{if(file.size>3000000)throw Error('File too large');const parsed=validateCheesePackage(JSON.parse(await file.text()));setSharedPackage(parsed);setNotice('Imported '+parsed.movies.length+' Cheese Louise movies and '+parsed.traits.length+' original tropes for this session.');}catch(e){setNotice('Import failed: '+e.message)}}
function toggleFav(id){setFavorites(f=>f.includes(id)?f.filter(x=>x!==id):[...f,id])}
return <div className={'app view-'+tab}>
<header className="masthead"><div className="masthead-brand"><StoryArtwork id="free" className="brand-portrait" loading="eager"/><div><div className="eyebrow">THE CHEESE LOUISE MOVIE-NIGHT CLUB</div><h1>Romantiverse <em>Bingo</em></h1><p className="brand">{BRAND}</p></div></div><div className="masthead-note"><span>A familiar plot.</span><em>A whole new tradition.</em><small>A CHEESE LOUISE MOVIE-NIGHT TRADITION</small></div></header>
<nav className="nav" aria-label="Main navigation">{[['discover','Discover'],['play','My Card'],['workshop','Workshop'],['together','Play Together'],['history','Cheese Tray'],['rules','How to Play']].map(([id,label])=><button key={id} className={tab===id?'active':''} aria-pressed={tab===id} disabled={['play','workshop'].includes(id)&&!game} onClick={()=>setTab(id)}>{label}</button>)}<span className="nav-note">FREE TO PLAY · NO LOGIN</span></nav>
<main className={'main-content view-'+tab}>
{tab==='discover'&&<><button type="button" className="primary my-games-link" onClick={()=>setTab('saved')}>My Games <span>· Previous cards &amp; saved games</span></button>{!query.trim()&&<><CheeseLouisePicks movies={hqPicks} onPlay={create} onBrowse={()=>{setFilter('All');setHqOnly(true);document.getElementById('movie-search')?.focus()}}/></>}<section className="hero welcome-hero"><div className="hero-copy"><div className="hero-kicker">A LITTLE ROMANCE. A LOT OF BINGO.</div><h2>Every love story has its clichés.<br/><em>Make a game of them.</em></h2><p>Grab a drink. Pick a movie. Prepare for an unreasonable number of misunderstandings.</p><button className="primary" onClick={()=>document.getElementById('movie-search')?.focus()}>Find tonight's movie <span aria-hidden="true">↗</span></button><p className="hero-footnote">Your movie. Your card. Your delightfully predictable plot.</p></div><div className="hero-art" aria-hidden="true"><figure><StoryArtwork id="meet-cute" loading="eager"/><figcaption>01 · The meet-cute</figcaption></figure><figure><StoryArtwork id="almost-kiss" loading="eager"/><figcaption>02 · The almost-kiss</figcaption></figure><figure><StoryArtwork id="grand-gesture" loading="eager"/><figcaption>03 · The grand gesture</figcaption></figure></div></section>
<section className="panel movie-library"><div className="section-heading"><div><div className="eyebrow">THE FEATURE PRESENTATION</div><h2>Choose Your Movie</h2></div><span className="fineprint">{catalogLoading?'Loading bundled catalog…':liveMovies.length+' catalog movies'}</span></div><label className="search-field" htmlFor="movie-search"><span>Find your feature</span><input id="movie-search" aria-label="Search movies by title, year, verified network, studio or provider listing" placeholder="Search title, year, network or provider…" value={query} onChange={e=>setQuery(e.target.value)}/></label><p className="fineprint">Movie listings and trope suggestions are updated automatically when scheduled catalog checks succeed. Verified provider listings are searchable but do not guarantee current streaming availability. No account or manual import is required to play.</p><div className="catalog-theme"><label className="fineprint" htmlFor="unclassified-theme">Card theme: </label><select id="unclassified-theme" aria-label="Card theme for movies with no verified season" value={season} onChange={e=>setSeason(e.target.value)}><option value="Auto">Auto — match movie, otherwise No Season</option>{LAUNCH_THEMES.map(s=><option key={s} value={s}>{themeLabel(s)}</option>)}</select><p className="fineprint">Choose Spring, Summer, Fall, Christmas or No Season for any movie. Auto uses its catalog season when available. No Season uses everyday romance tropes without holiday or weather-specific squares.</p></div>{query.trim().length>=3&&<p className="fineprint" role="status">{remoteLoading?'Searching public movie titles…':remoteError||('Found '+available.length+' matching titles.')}</p>}<div className="filters">{hqPicks.length>0&&<button aria-pressed={hqOnly} onClick={()=>setHqOnly(value=>!value)}>Cheese Louise Picks</button>}{['All',...LAUNCH_THEMES.filter(t=>t!=='Romance')].map(f=><button key={f} className={filter===f?'selected':''} aria-pressed={filter===f} onClick={()=>setFilter(f)}>{themeLabel(f)}</button>)}</div>{catalogError&&<p role="status" className="fineprint">{catalogError}</p>}<div className="movie-grid">{available.map(m=>{const poster=approvedMoviePoster(m);return <article className={'movie-card '+m.season.toLowerCase()} key={m.id}><div className={'movie-art '+(poster?'has-poster':'')}><StoryArtwork id="free" className="movie-placeholder"/><small aria-hidden="true">{m.season==='Unspecified'?'SEASON UNVERIFIED':themeLabel(m.season)+' FEATURE'}</small>{poster&&<><img className="movie-poster" onLoad={e=>{e.currentTarget.dataset.loaded="true"}} src={poster.url} alt={m.title+' movie poster'} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/><small className="poster-credit">{poster.credit}</small></>}</div><div className="movie-info"><div className="movie-tags"><span>{themeLabel(m.season)}</span>{Number.isInteger(m.release_year)&&<span>{m.release_year}</span>}<span>{movieEvidenceLabel(m)}</span></div><h3>{m.title}</h3><p>{m.synopsis||'Movie-specific Bingo suggestions are generated from story facts and original tropes. Scene details are unverified.'}</p><div className="movie-actions"><button className="primary" onClick={()=>create(m)}>Play This Movie</button><button className="heart" aria-label={(favorites.includes(m.id)?'Remove ':'Add ')+m.title+(favorites.includes(m.id)?' from favorites':' to favorites')} aria-pressed={favorites.includes(m.id)} onClick={()=>toggleFav(m.id)}>{favorites.includes(m.id)?'♥':'♡'}</button></div></div></article>})}</div>{query.trim().length>=3&&!remoteLoading&&!available.length&&<div className="panel" role="status"><h3>Can't find “{query.trim()}”?</h3><p>Public movie databases don't list every Hallmark or Lifetime title. You can still create a Bingo card for this exact movie right now.</p><button className="primary" onClick={()=>create({id:'custom-'+query.trim().toLowerCase().replace(/[^a-z0-9]+/g,'-'),title:query.trim(),season:'Unspecified',synopsis:'',kind:'CUSTOM · TITLE UNVERIFIED'})}>Play “{query.trim()}”</button></div>}</section>
<section className="panel custom-movie"><div className="eyebrow">NOT IN THE CATALOG?</div><h2>Play Any Movie</h2><p>Use any movie title with a card theme you choose. Its actual season and scenes remain unverified.</p><div className="custom-row"><input aria-label="Custom movie title" value={custom} onChange={e=>setCustom(e.target.value)} placeholder="Enter a movie title"/><select aria-label="Card theme for custom movie" value={season} onChange={e=>setSeason(e.target.value)}><option value="Auto">Auto — match movie, otherwise No Season</option>{LAUNCH_THEMES.map(s=><option key={s} value={s}>{themeLabel(s)}</option>)}</select><button className="primary" disabled={!custom.trim()} onClick={()=>create({id:'custom',title:custom.trim(),season:'Unspecified',synopsis:'',kind:'CUSTOM · TITLE UNVERIFIED'})}>Create Card</button></div></section>
<section className="panel game-setup"><div className="eyebrow">YOUR MOVIE NIGHT, YOUR TROPES</div><h2>Game Setup</h2><div className="mode-grid">{MODES.map(m=><button key={m.id} className={'mode '+(mode===m.id?'chosen':'')} aria-pressed={mode===m.id} onClick={()=>setMode(m.id)}><strong>{m.name}</strong><span>{m.description}</span></button>)}</div><div className="settings"><label>Difficulty <select value={difficulty} onChange={e=>setDifficulty(e.target.value)}><option value="easy">Easy — familiar clichés</option><option value="balanced">Balanced — best for movie night</option><option value="slightly-harder">A little trickier — still very winnable</option><option value="hard">Hard — rarer moments</option></select></label><label className="check"><input type="checkbox" checked={free} onChange={e=>setFree(e.target.checked)}/> Free center square</label></div><p className="fineprint">Seasonal cards mix familiar story moments and seasonal tropes. No Season uses everyday romance moments only. Difficulty changes the predicted likelihood of squares; movie scenes are never guaranteed.</p></section></>}
{tab==='play'&&game&&<><section className="play-heading">{activePoster&&<img className="playing-poster" src={activePoster.url} alt={game.movie.title+' movie poster'} loading="lazy" decoding="async" referrerPolicy="no-referrer" onError={e=>{e.currentTarget.hidden=true}}/>}<div className="eyebrow">NOW SHOWING · {themeLabel(game.cardTheme||game.movie.season).toUpperCase()} CARD{game.movie.season==='Unspecified'?' · MOVIE SEASON UNVERIFIED':''}</div><h2>{game.movie.title}</h2><p>{game.mode==='blackout'?'Every square counts.':game.mode==='chase'?'How many lines can you collect?':'Spot the moments. Complete a line. Call BINGO!'}</p></section>{hasRetiredTrope(game)&&<p className="panel fineprint" role="status">This saved card contains a retired trope. Choose New Card to replace it; your existing marks will not be changed automatically.</p>}<div className="game-layout"><section className="game-table" aria-label="Your illustrated card"><div className="table-heading board-actions"><SaveGame key={game.startedAt} game={game} saveCard={()=>write(KEY,game)}/><BoardScreenButton key={game.startedAt} openOnStart={!game.completed}/><WinCelebration onDismiss={()=>setCelebrationDismissed(true)} won={Boolean(won)&&!celebrationDismissed} blackout={game.mode==='blackout'} lines={lines.length}/></div><GameFeel cardKey={game.startedAt+game.card.map(t=>t.id).join()} marked={game.marked} free={game.free} mode={game.mode} active={!game.completed}/><div className="score-strip"><span>{Math.max(0,status.marked-(game.free?1:0))} MARKED</span><strong aria-live="polite">{won?(game.mode==='blackout'?'A Perfectly Cheesy Blackout!':'Happily Ever After!'):lines.length?lines.length+' LINES':'THE PLOT THICKENS…'}</strong><span>{lines.length} LINES</span></div><div className={'board game-feel-board '+(won?'winner':'')} role="group" aria-label="Your Bingo card">{'BINGO'.split('').map((l,i)=><div className="letter" key={'l'+i}>{l}</div>)}{game.card.map((t,i)=><button key={i} aria-label={'BINGO'[i%5]+(Math.floor(i/5)+1)+': '+(t.category==='free'?'CHEESE LOUISE POD':displayLabel(t.label))+(t.category==='free'?' (free center square)':'')} aria-pressed={game.marked.includes(i)} disabled={game.completed||t.category==='free'} title={t.reason||t.label} className={'square '+(t.category==='free'?'is-free ':'')+(game.marked.includes(i)?'marked ':'')+(lines.some(line=>line.includes(i))?'in-line':'')} onClick={()=>mark(i)}><TropeIllustration trope={t}/><BoardLabel trope={t}/>{game.marked.includes(i)&&<b aria-hidden="true">✓</b>}</button>)}</div><div className="card-caption"><span>Spot the moment. Stamp the square.</span><span>ROMANTIVERSE · CHEESE LOUISE</span></div><CardArtGuide card={game.card} marked={game.marked} free={game.free} disabled={game.completed} onMark={mark}/></section><aside className="game-companion" aria-label="Movie-night companion"><section className="night-note"><div className="eyebrow">YOUR MOVIE NIGHT</div><h3>A little plot.<br/><em>A lot to look for.</em></h3><dl className="night-facts"><div><dt>Card theme</dt><dd>{themeLabel(game.cardTheme||game.movie.season)}</dd></div><div><dt>Game mode</dt><dd>{MODES.find(m=>m.id===game.mode)?.name||'Classic Bingo'}</dd></div></dl><ol><li>Watch for an illustrated moment.</li><li>Tap its square when it happens.</li><li>Make a line and call Bingo.</li></ol><div className="mark-legend"><span><i aria-hidden="true"/>Unmarked</span><span><i className="legend-marked" aria-hidden="true"/>Spotted</span><span><i className="legend-win" aria-hidden="true"/>Bingo</span></div></section><div className="panel intelligence-panel"><button className="explain-toggle" aria-expanded={showClues} onClick={()=>setShowClues(x=>!x)}>{showClues?'▾ Hide':'▸ Show'} why these tropes were selected</button>{showClues&&<><p>Your card contains {game.card.filter(t=>t.category!=='free').length} tropes. Predictions describe plausible movie moments—not confirmed scenes.</p><p className="fineprint">Offline Cheese Intelligence · no AI subscription, account, or paid service. Predictions are based on movie metadata and curated tropes.</p><div className="explain-list">{game.card.filter(t=>t.category!=='free').map(t=><div key={t.id}><strong>{displayLabel(t.label)}</strong><span>Trope · {t.evidence==='synopsis'?'Story fact or title clue':'Genre prediction'} · {t.reason}</span></div>)}</div></>}</div><div className="play-actions"><button onClick={()=>setTab('workshop')}>✎ Edit Card</button><button onClick={copyMovieLink}>↗ Copy Movie Link</button><button onClick={share}>↗ Share Card</button><button onClick={restart}>↻ New Card</button></div>{shareUrl&&<div className="room-invite" role="group" aria-label="Direct game invitation"><label htmlFor="game-invite-url">Your direct invitation link</label><div className="room-invite-controls"><input id="game-invite-url" aria-label="Direct game invitation link" readOnly value={shareUrl} onFocus={e=>e.target.select()} onClick={e=>e.target.select()}/><button type="button" onClick={copyShareLink}>Copy Link</button></div><p className="fineprint">Select and copy this link if sharing is blocked. Every guest gets a fresh randomized card; your marks and private session stay on this device.</p></div>}{won&&<div className="victory"><div className="ornament">✦ ✧ ✦</div><h2>{game.mode==='blackout'?'A Perfectly Cheesy Blackout!':'Happily Ever After!'}</h2><p>You earned {lines.length} completed {lines.length===1?'line':'lines'}. Your movie night deserves a little celebration.</p></div>}<div className="panel"><h3>Movie-night results</h3><p>Finish the game at the credits to add it to your private history.</p><button className="primary" disabled={game.completed} onClick={finish}>Finish & Save Results</button></div><p className="fineprint">Tap marked squares to undo. Marks are based on what you observe—not automatically verified by AI. Your card autosaves locally.</p><CardArtworkExport key={game.startedAt} game={game}/></aside></div></>}
{tab==='workshop'&&game&&<><section className="section-heading"><div><div className="eyebrow">MAKE IT YOURS</div><h2>The Card Workshop</h2></div><button onClick={()=>setTab('play')}>← Back to Card</button></section><div className="panel"><p>Choose any square to swap its trope. The engine blocks duplicate squares and protects the free center.</p><div className="balance"><span>{game.card.filter(t=>t.category!=='free').length} tropes on your card</span></div><div className="workshop-grid">{game.card.map((t,i)=><button key={i} disabled={t.category==='free'||game.completed} className={'workshop-tile '+(editIndex===i?'selected':'')} aria-pressed={editIndex===i} onClick={()=>setEditIndex(i)}><TropeIllustration trope={t}/><small>{i+1} · {t.category==='free'?'Free center':'Trope'}</small><strong>{t.category==='free'?'CHEESE LOUISE POD':displayLabel(t.label)}</strong></button>)}</div></div>{editIndex!==null&&<div className="panel"><h3>Replace square {editIndex+1}</h3><p>Suggested choices are predictions, not guaranteed movie events.</p><div className="suggestions">{[...analysis.cheese,...analysis.seasonal].filter(t=>!game.card.some((c,i)=>i!==editIndex&&c.id===t.id)).slice(0,50).map(t=><button key={t.id} onClick={()=>edit(editIndex,t)}><TropeIllustration trope={t}/><span><strong>{t.label}</strong><small>Trope · {Math.round(t.confidence*100)}% relative prediction · {t.reason}</small></span></button>)}</div><button onClick={()=>setEditIndex(null)}>Cancel</button></div>}<div className="panel"><button className="primary" onClick={()=>setTab('play')}>Done Editing →</button></div></>}
{tab==='together'&&<Multiplayer catalog={multiplayerCatalog} mode={mode} onLeave={()=>setTab('saved')}/>}
{tab==='history'&&<><CheeseTray/><section className="section-heading"><div><div className="eyebrow">EVERY MOVIE HAS A STORY</div><h2>The Cheese Tray</h2></div></section><div className="stats-grid"><div><strong>{scoredHistory.length}</strong><span>Movies Scored</span></div><div><strong>{scoredHistory.filter(x=>x.won).length}</strong><span>Bingo Wins</span></div><div><strong>{scoredHistory.reduce((n,x)=>n+x.lines,0)}</strong><span>Completed Lines</span></div></div>{scoredHistory.length?scoredHistory.map(h=><article className="history-entry" key={h.id}><div><strong>{h.title}</strong><small>{new Date(h.date).toLocaleDateString()} · {h.mode}</small></div><span>{h.won?'✦ WIN':'NO BINGO'} · {h.lines} lines</span></article>):<div className="panel"><h3>Your Cheese Tray is empty</h3><p>Finish a game to start collecting movie-night memories.</p><button className="primary" onClick={()=>setTab('discover')}>Pick a Movie</button></div>}<p className="fineprint">Your movie-night log stays in this browser. When you save, you can choose to share your nickname and score. Each movie counts once at its highest score.</p></>}
{tab==='results'&&game&&<section className="results-card"><div className="ornament">✧ ✦ ✧</div><div className="eyebrow">YOUR MOVIE NIGHT RECAP</div><h2>{won?'Certified Cheese!':'The Credits Rolled'}</h2><h3>{game.movie.title}</h3><div className="stats-grid"><div><strong>{lines.length}</strong><span>Bingo Lines</span></div><div><strong>{Math.max(0,status.marked-(game.free?1:0))}</strong><span>Marked Tropes</span></div></div><p>{BRAND}</p><SaveGame game={game} saveCard={()=>write(KEY,game)}/><button className="primary" onClick={()=>setTab('history')}>See the Cheese Tray</button><button onClick={()=>setTab('discover')}>Play Another</button></section>}
{tab==='rules'&&<><section className="hero"><div className="eyebrow">HOW TO PLAY ROMANTIVERSE BINGO</div><h2>Predictable romance.<br/><em>Unpredictable Bingo.</em></h2><p>Choose a movie, get a balanced card, and mark a square whenever you genuinely observe that moment on screen. Five in a row—across, down, or diagonal—is Bingo.</p></section><div className="panel"><h3>What is a trope?</h3><p>A trope is a recurring story moment: an impossible coincidence, an avoidable misunderstanding, an almost-kiss, a grand gesture, or a holiday tradition. Every Bingo square is simply a trope to watch for.</p><h3>Can we play with friends?</h3><p>Share a game invitation link. It opens directly to that movie with a fresh randomized Bingo card for each player.</p><h3>Can I change a square?</h3><p>Yes. Open the Card Workshop and replace any non-free square. Your changes are saved with your card.</p></div></>}
{tab==='saved'&&<SavedGames active={validSoloCard(game)?game:null} readCards={savedSoloCards} cardId={soloCardId} onDeleteSolo={deleteSoloCard} onSolo={openSoloCard}
 onBrowse={()=>setTab('discover')} onHistory={history.length?()=>setTab('history'):null}
 onRoom={row=>{rememberRoom(row,row);setTab('together')}}/>}
</main><footer><div className="ornament">✧ ✦ ✧</div><strong>{BRAND}</strong><small>Romantiverse Bingo · Independent movie-night game · Early access</small><small className="poster-attribution">This product uses the TMDB API but is not endorsed or certified by TMDB. <a href="https://www.themoviedb.org/">The Movie Database</a>.</small></footer>{notice&&<div className="toast" role="status"><span>{notice}</span><button aria-label="Dismiss notice" onClick={()=>setNotice('')}>×</button></div>}</div>}
createRoot(document.getElementById('root')).render(<App/>);

if('serviceWorker' in navigator){window.addEventListener('load',()=>navigator.serviceWorker.register('/sw.js',{updateViaCache:'none'}).catch(()=>{}));}

import './illustrations.css';

