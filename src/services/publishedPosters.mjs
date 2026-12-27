// Read-only public Bingo projections from HQ. Private workspace tables stay protected.
import {approvedMoviePoster} from '../engine/posters.mjs';
import {seasonalThemeFromTitle} from '../engine/seasonalTitle.mjs';
const URL='https://wgvsnmukiaobcbyqhkkt.supabase.co/rest/v1/rpc/';
const KEY='sb_publishable_3xcqfNu-mJPuDWivmlBXug_3Tw60QoM';
export function normalizePublishedPosters(rows){
 if(!Array.isArray(rows))throw Error('Invalid public HQ artwork response');
 const out=[];
 // Keep the public feed bounded, but do not silently discard posters after 100 titles.
 for(const row of rows.slice(0,3000)){
  if(!row||typeof row.title!=='string')continue;
  const title=row.title.trim().slice(0,250);
  if(!title)continue;
  const release_year=Number.isInteger(row.release_year)&&row.release_year>=1900&&row.release_year<=2200?row.release_year:null;
  const rawSeason=String(row.season||'').trim();
  const season=rawSeason==='Winter'&&/\bchristmas\b/i.test(title)?'Christmas':
   ['Christmas','Fall','Spring','Summer','Winter','Romance'].includes(rawSeason)?rawSeason:
   seasonalThemeFromTitle(title)||'Unspecified';
  const poster_url=approvedMoviePoster({poster_url:row.poster_url})?.url||null;
  out.push({
   id:'hq-published-'+(release_year||'unknown')+'-'+title.toLowerCase().replace(/[^a-z0-9]+/g,'-'),
   title,release_year,season,poster_url,
   poster_locked:row.poster_locked===true,poster_source:'hq_published',
   is_demo:false,verification_status:'metadata_verified',
   kind:'CHEESE LOUISE PUBLISHED · SCENES UNVERIFIED',
   story_facts:{setting:[],relationship:[],conflict:[],event:[]}
  });
 }
 return out;
}
export async function loadPublishedMoviePosters({signal,fetcher=fetch,showOnly=false}={}){
 const path=showOnly?'show_bingo_movies':'published_movie_posters';
 const response=await fetcher(URL+path,{headers:{apikey:KEY,Accept:'application/json'},signal,cache:'no-store'});
 if(!response.ok)throw Error('Published HQ movie artwork unavailable ('+response.status+')');
 return normalizePublishedPosters(await response.json());
}
