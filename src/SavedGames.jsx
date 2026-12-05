import React,{useReducer} from 'react';
import {forgetRoom,rememberedRooms} from './engine/roomMemory.mjs';
import './saved-games.css';

export default function SavedGames({active,readCards,cardId,onSolo,onRoom,onDeleteSolo,onBrowse,onHistory}){
 const [,refresh]=useReducer(count=>count+1,0);
 const rooms=rememberedRooms();
 const cards=readCards();
 const cardRows=active?[active,...cards.filter(card=>cardId(card)!==cardId(active))]:cards;

 function deleteShared(row){
  if(!window.confirm('Remove this shared card from My Games on this device? Other players keep their cards.'))return;
  forgetRoom(row);
  refresh();
 }

 return <section className="panel" aria-label="Saved games">
  <button type="button" onClick={onBrowse}>← Back to Discover</button>
  <h2>My Games</h2>
  <p>Pick up where you left off. Cards and marks are saved automatically in this browser.</p>
  {!cardRows.length&&!rooms.length&&<p>Your cards will appear here after you start a game.</p>}
  {cardRows.length>0&&<section aria-label="Solo cards"><h3>Solo cards</h3>{cardRows.map(card=><article className="history-entry" key={cardId(card)}>
   <div><strong>{card.movie.title}</strong><small>{card.startedAt&&new Date(card.startedAt).toLocaleDateString()+' · '}{Math.max(0,card.marked.length-(card.free?1:0))} marked</small></div>
   <button type="button" onClick={()=>onSolo(card)}>{card.completed?'Review card':'Resume card'}</button>
   <button type="button" onClick={()=>{onDeleteSolo(card);refresh()}} aria-label={'Delete card for '+card.movie.title}>Delete</button>
  </article>)}</section>}
  {rooms.length>0&&<section aria-label="Shared games"><h3>Shared games</h3>{rooms.map(row=><article className="history-entry" key={row.code+row.player_id}>
   <div><strong>{row.room.movie_title}</strong><small>Room {row.code} · {row.marked.filter(i=>i!==12).length} marked</small></div>
   <button type="button" onClick={()=>onRoom(row)}>{row.room.status==='finished'?'Review shared game':'Resume shared game'}</button>
   <button type="button" onClick={()=>deleteShared(row)} aria-label={'Delete shared card for '+row.room.movie_title}>Delete</button>
  </article>)}</section>}
  {onHistory&&<p><button type="button" onClick={onHistory}>View recorded scores</button></p>}
 </section>;
}
