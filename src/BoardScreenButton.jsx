import React,{useEffect,useLayoutEffect,useId,useRef,useState} from 'react';
import './board-screen.css';
export default function BoardScreenButton({openOnStart=false,backTargetId}){
 const optionsId=useId();
 const optionsButton=useRef(null);
 const [optionsOpen,setOptionsOpen]=useState(false);
 const button=useRef(null),[active,setActive]=useState(openOnStart),scroll=useRef(0);
 useEffect(()=>{if(openOnStart)setActive(true)},[openOnStart]);
 useLayoutEffect(()=>{
  const table=button.current?.closest('.game-table,.live-game-table');
  if(!active||!table)return;
  scroll.current=window.scrollY;
  table.classList.add('board-screen');
  const oldOverflow=document.body.style.overflow;document.body.style.overflow='hidden';
  const close=()=>{setActive(false);if(document.fullscreenElement===table)document.exitFullscreen().catch(()=>{});};
  let enteredNative=document.fullscreenElement===table;
  const change=()=>{
   if(document.fullscreenElement===table)enteredNative=true;
   else if(enteredNative)setActive(false);
  };
  const key=e=>{
   if(table.querySelector('dialog[open]'))return;
   if(e.key==='Escape'){
    e.preventDefault();
    if(table.classList.contains('board-options-open')){
     setOptionsOpen(false);
     optionsButton.current?.focus();
    }else close();
   }
   if(e.key==='Tab'){
    const items=[...table.querySelectorAll('button:not(:disabled), input:not(:disabled)')].filter(x=>x.getClientRects().length),first=items[0],last=items.at(-1);
    if(e.shiftKey&&document.activeElement===first){e.preventDefault();last?.focus()}
    else if(!e.shiftKey&&document.activeElement===last){e.preventDefault();first?.focus()}
   }
  };
  document.addEventListener('keydown',key);document.addEventListener('fullscreenchange',change);
  button.current?.focus({preventScroll:true});
  return()=>{table.classList.remove('board-screen');document.body.style.overflow=oldOverflow;document.removeEventListener('keydown',key);document.removeEventListener('fullscreenchange',change);if(document.fullscreenElement===table)document.exitFullscreen().catch(()=>{});window.scrollTo({top:scroll.current,behavior:'instant'});button.current?.focus()};
 },[active]);
 useLayoutEffect(()=>{
  const table=button.current?.closest('.game-table,.live-game-table');
  const panel=table?.querySelector('.game-feel-controls');
  if(!panel||!active)return;
  panel.id=optionsId;
  table.classList.toggle('board-options-open',optionsOpen);
  const dismiss=event=>{
   if(event.target instanceof Element&&!event.target.closest('.game-feel-controls,.board-options-toggle')){
    if(panel.contains(document.activeElement)&&!panel.querySelector('dialog[open]'))optionsButton.current?.focus();
    setOptionsOpen(false);
   }
  };
  if(optionsOpen)table.addEventListener('pointerdown',dismiss);
  return()=>{
   table.removeEventListener('pointerdown',dismiss);
   table.classList.remove('board-options-open');
   panel.removeAttribute('id');
  };
 },[active,optionsOpen,optionsId]);
 useEffect(()=>{if(!active)setOptionsOpen(false)},[active]);
 function toggle(){
  const table=button.current.closest('.game-table,.live-game-table');
  if(active){setActive(false);return}
  setActive(true);
  // Mobile browser fullscreen adds system overlays over the last row.
  // Use the same edge-to-edge in-page view on phones without those overlays.
  if(window.matchMedia('(min-width:900px)').matches)table.requestFullscreen?.().catch(()=>{});
 }
 function backToRoom(){
  const table=button.current?.closest('.live-game-table');
  setOptionsOpen(false);
  setActive(false);
  const leaving=document.fullscreenElement===table&&table?document.exitFullscreen().catch(()=>{}):Promise.resolve();
  // Restore navigation after the fullscreen cleanup has restored its old scroll position.
  leaving.then(()=>requestAnimationFrame(()=>requestAnimationFrame(()=>{
   document.getElementById(backTargetId)?.focus({preventScroll:true});
   window.scrollTo({top:0,behavior:'instant'});
  })));
 }
 return <div className={'board-screen-buttons'+(backTargetId?' has-room-return':'')}>
  {backTargetId&&<button type="button" className="board-room-return" onClick={backToRoom}>← Back to Play Together</button>}
  {active&&<button ref={optionsButton} type="button" className="board-options-toggle" aria-expanded={optionsOpen} aria-controls={optionsId} onClick={()=>setOptionsOpen(open=>!open)}>Options</button>}
  <button ref={button} type="button" className="board-screen-toggle" aria-pressed={active} onClick={toggle}>{active?'Exit Full Screen':'Full Screen Board'}</button>
 </div>;
}
