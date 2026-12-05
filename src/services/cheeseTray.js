import {supabaseRpc} from './catalog.js';
import {movieScoreKey} from '../engine/movieScores.mjs';

const NICKNAME_KEY='cheese-tray-nickname-v1';
const DEVICE_KEY='cheese-tray-device-v1';

export function readTrayNickname() {
 try {return localStorage.getItem(NICKNAME_KEY) || ''} catch {return ''}
}

export function loadCheeseTray(period='all') {
 return supabaseRpc('cheese_tray_top',{p_period:period,p_limit:10});
}

export async function saveToCheeseTray({nickname,movie,marked,free}) {
 const cleaned=nickname.trim().replace(/ +/g,' ');
 if(!/^[a-zA-Z0-9][a-zA-Z0-9 _.-]{1,23}$/.test(cleaned)){
  throw Error('Use 2–24 characters. Start with a letter or number and use only letters, numbers, spaces, or . _ -');
 }

 let playerId;
 try {
  playerId=localStorage.getItem(DEVICE_KEY);
  if(!playerId){
   playerId=crypto.randomUUID();
   localStorage.setItem(DEVICE_KEY,playerId);
  }
 } catch {
  throw Error('This browser could not remember your nickname. Try again with browser storage enabled.');
 }
 const result=await supabaseRpc('cheese_tray_save',{
  p_device:playerId,p_nickname:cleaned,p_movie_key:movieScoreKey(movie),
  p_movie_title:movie.title,p_marked:marked,p_free:free
 });
 try {localStorage.setItem(NICKNAME_KEY,result.nickname)} catch {}
 return result;
}
