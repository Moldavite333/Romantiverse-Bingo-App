import React,{useEffect,useRef,useState,useSyncExternalStore} from 'react';
import {gameAudio} from './engine/gameAudio.mjs';
import {feedbackCue,gameProgress} from './engine/gameFeel.mjs';
import './game-feel.css';

export default function GameFeel({cardKey,marked,free=true,mode='classic',active=true,saveControl}){
 const anchor=useRef(null),previous=useRef(null),timer=useRef(null),audioReady=useRef(null);
 const enabled=useSyncExternalStore(gameAudio.subscribe,()=>gameAudio.enabled,()=>false);
 const volume=useSyncExternalStore(gameAudio.subscribe,()=>gameAudio.volume,()=>50);
 const [audioNotice,setAudioNotice]=useState('');
 const progress=gameProgress(marked,free);
 function reveal(audible=false){
  const table=anchor.current?.closest('.game-table,.live-game-table'),board=table?.querySelector('.board');if(!board)return;
  clearTimeout(timer.current);board.classList.remove('reel-reveal');void board.offsetWidth;board.classList.add('reel-reveal');
  timer.current=setTimeout(()=>board.classList.remove('reel-reveal'),1100);
  if(audible)gameAudio.unlock().then(ok=>{if(ok)gameAudio.play('deal')});
 }
 useEffect(()=>{
  const table=anchor.current?.closest('.game-table,.live-game-table'),board=table?.querySelector('.board');
  const gesture=e=>{if(e.target.closest('.square,.card-art-guide-square'))audioReady.current=gameAudio.unlock()};
  const hidden=()=>{if(document.hidden)gameAudio.hush()};
  table?.addEventListener('click',gesture,true);document.addEventListener('visibilitychange',hidden);
  return()=>{clearTimeout(timer.current);board?.classList.remove('reel-reveal');table?.removeEventListener('click',gesture,true);document.removeEventListener('visibilitychange',hidden);gameAudio.hush()};
 },[]);
 useEffect(()=>{
  const old=previous.current;previous.current={key:cardKey,marked:[...marked]};
  if(!old||old.key!==cardKey){reveal();return;}
  const cue=feedbackCue(old.marked,marked,{free,mode});
  if(!cue||!gameAudio.enabled)return;
  if(!active&&cue!=='win'&&cue!=='blackout')return;
  // Every cue must wait for the audio unlock started by the actual board gesture.
  // This avoids losing the first tap on browsers with asynchronous AudioContext resume.
  const ready=audioReady.current;
  if(ready)void ready.then(ok=>{
   if(ok&&anchor.current&&previous.current?.key===cardKey&&gameAudio.enabled)void gameAudio.play(cue);
  });
  else void gameAudio.play(cue);
 },[cardKey,marked,free,mode,active]);
 async function toggleSound(){
  const on=gameAudio.setEnabled(!enabled);setAudioNotice('');
  if(on){const ready=await gameAudio.unlock();if(ready)gameAudio.play('mark');else{gameAudio.setEnabled(false);setAudioNotice('Sound is unavailable in this browser right now.');}}
 }
 const message=progress.blackout?'Every square. A perfect ending.':mode==='blackout'?`${25-new Set(marked).size} squares to blackout`:progress.lines?`${progress.lines} ${progress.lines===1?'line':'lines'} — take a bow!`:progress.remaining===1?'One square from Bingo!':`${progress.remaining} squares from your closest line`;
 return <div className="game-feel" ref={anchor}>
  <div className="game-feel-progress"><span className="game-feel-lights" aria-hidden="true">✦ · ✦ · ✦</span><span role="status" className={progress.remaining===1&&!progress.lines?'one-away':''}>{message}</span></div>
  <div className="game-feel-controls">{saveControl}<button type="button" className="sound-toggle" disabled={!gameAudio.supported()} aria-pressed={enabled} onClick={toggleSound}>{gameAudio.supported()?(enabled?'Sound on':'Sound off'):'Sound unavailable'}</button><label className="game-feel-volume">Volume <input type="range" min="0" max="100" step="1" aria-label="Sound effects volume" disabled={!gameAudio.supported()} value={volume} onChange={e=>gameAudio.setVolume(Number(e.target.value))}/><output>{volume}%</output></label><button type="button" onClick={()=>reveal(true)}>Replay reveal</button></div>
  {audioNotice&&<small role="status">{audioNotice}</small>}
 </div>;
}
