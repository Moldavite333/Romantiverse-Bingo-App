import React,{useEffect,useState} from 'react';
import {loadCheeseTray} from './services/cheeseTray.js';
import StoryArtwork from './StoryArtwork.jsx';

export default function CheeseTray() {
 const [rows,setRows]=useState([]),[loading,setLoading]=useState(true),[error,setError]=useState('');
 useEffect(()=>{
  let current=true;
  loadCheeseTray().then(data=>{if(current)setRows(data)})
   .catch(error=>{if(current)setError(error.message)})
   .finally(()=>{if(current)setLoading(false)});
  return ()=>{current=false};
 },[]);
 return <section className="panel cheese-tray" aria-label="Community leaderboard">
  <div className="eyebrow">CHEESE LOUISE COMMUNITY</div><div className="tray-title"><StoryArtwork id="free" className="tray-brand"/><h2>The Cheese Tray</h2></div>
  <p>Save a game with a public nickname to join. Each completed Bingo line earns 100 points, up to 1,200 for a blackout. Your best score per movie counts.</p>
  {loading?<p role="status">Loading leaderboard…</p>:error?<p role="alert" className="room-error">{error}</p>:rows.length?<ol className="tray-ranks">{rows.map(player=><li key={player.rank}><span className="tray-rank">#{player.rank}</span><strong>{player.nickname}</strong><span>{player.points.toLocaleString()} pts · {player.lines} lines · {player.movies} scored movies</span></li>)}</ol>:<p>No public games saved yet.</p>}
 </section>;
}
