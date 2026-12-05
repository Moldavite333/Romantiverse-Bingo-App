import React, {useId, useRef, useState} from 'react';
import {readTrayNickname, saveToCheeseTray} from './services/cheeseTray.js';
import './save-game.css';

export default function SaveGame({game, saveCard, suggestedNickname='', disabled=false}) {
 const titleId=useId(), nicknameId=useId();
 const dialog=useRef(null), request=useRef(false);
 const [nickname,setNickname]=useState('');
 const [status,setStatus]=useState('');
 const [error,setError]=useState('');
 const [busy,setBusy]=useState(false);

 function open() {
  setError('');
  if(!saveCard()){
   setStatus('Could not save this card on this device. Keep this page open and try again.');
   return;
  }
  setStatus('Game saved on this device.');
  setNickname(readTrayNickname() || suggestedNickname);
  dialog.current.showModal();
 }

 async function publish(event) {
  event.preventDefault();
  if(request.current)return;
  request.current=true;
  setBusy(true);
  setError('');
  try {
   const result=await saveToCheeseTray({...game,nickname});
   setStatus(`Game saved · ${result.nickname} added to the Cheese Tray.`);
   dialog.current.close();
  } catch(error) {
   setError(error.message);
  } finally {
   request.current=false;
   setBusy(false);
  }
 }

 return <div className="save-game">
  <button type="button" className="primary" disabled={disabled} onClick={open}>Save Results</button>
  <span role="status">{status}</span>
  <dialog ref={dialog} className="save-game-dialog" aria-labelledby={titleId}
   onCancel={event=>{if(request.current)event.preventDefault()}}>
   <form onSubmit={publish}>
    <h2 id={titleId}>Game saved</h2>
    <label htmlFor={nicknameId}>Public Cheese Tray nickname</label>
    <input id={nicknameId} value={nickname} maxLength={24} required autoComplete="off"
     onChange={event=>setNickname(event.target.value)} disabled={busy}/>
    <p>Your nickname and score appear in the public Cheese Tray. Each browser keeps one nickname.</p>
    {error&&<p role="alert">{error}</p>}
    <div className="save-game-actions">
     <button type="button" disabled={busy} onClick={()=>dialog.current.close()}>Keep Private</button>
     <button className="primary" type="submit" disabled={busy}>{busy?'Adding…':'Add to Cheese Tray'}</button>
    </div>
   </form>
  </dialog>
 </div>;
}
