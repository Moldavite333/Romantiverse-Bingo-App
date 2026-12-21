import 'jsr:@supabase/functions-js/edge-runtime.d.ts';

// Public, read-only poster projection for the standalone Romantiverse Bingo app.
// The source catalog is public GitHub JSON. No private Cheese Louise HQ data is read.
// The existing Cheese Louise resolve-movie-poster function does all provider matching.
const CATALOG='https://raw.githubusercontent.com/Moldavite333/Romantiverse-Bingo-App/main/public/catalog/movies.json';
const SUPABASE_URL=Deno.env.get('SUPABASE_URL')||'';
const SERVICE_KEY=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const ANON_JWT=Deno.env.get('SUPABASE_ANON_KEY')||'';
const cors={'Access-Control-Allow-Origin':'*','Access-Control-Allow-Methods':'GET, OPTIONS','Access-Control-Allow-Headers':'content-type, apikey, authorization'};
const jsonHeaders={...cors,'Content-Type':'application/json; charset=utf-8','Cache-Control':'public, max-age=60, stale-while-revalidate=120'};
const MAX_CATALOG_MOVIES=3000;
const CACHE_PAGE_SIZE=1000;
// Bound each background refresh; remaining titles are retried shortly afterward.
const MAX_REFRESH_PER_RUN=64;
const now=()=>new Date().toISOString();
const timeout=(ms:number)=>AbortSignal.timeout(ms);
const clean=(v:unknown)=>String(v??'').trim().replace(/\s+/g,' ');
const keyOf=(m:{title:string;release_year:number})=>m.release_year+'|'+m.title;
const verifiedLookupAliases=new Map([
  ['2026|Holiday Ever After: A Disney Wish Come True','Holiday Ever After: A Disney World Wish Come True'],
]);
const seasonOf=(v:unknown)=>['Christmas','Fall','Horror'].includes(String(v))?String(v):'Unspecified';
const lifetimePoster=(value:unknown)=>{
  if(typeof value!=='string')return null;
  try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname==='cropper.watch.aetnd.com'&&/^\/cdn\.watch\.aetnd\.com\/sites\/5\/20\d{2}\/(?:0[1-9]|1[0-2])\/[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(u.pathname)&&!u.hash&&(!u.search||(/^\?w=\d{3,4}$/.test(u.search)&&Number(u.searchParams.get('w'))>=100&&Number(u.searchParams.get('w'))<=3000))?u.href:null;}catch{return null;}
};
const approved=(value:unknown)=>{
  const official=lifetimePoster(value);if(official)return official;
  if(typeof value!=='string')return null;
  try{
    const u=new URL(value);
    return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname==='image.tmdb.org'&&
      /^\/t\/p\/(?:w\d+|original)\/[A-Za-z0-9_.-]+$/.test(u.pathname)?u.href:null;
  }catch{return null;}
};
const serviceHeaders={'apikey':SERVICE_KEY,'Authorization':'Bearer '+SERVICE_KEY,'Content-Type':'application/json'};
async function service(path:string,init:RequestInit={}){
  const response=await fetch(SUPABASE_URL+'/rest/v1/'+path,{...init,headers:{...serviceHeaders,...init.headers},signal:timeout(15000)});
  if(!response.ok)throw Error('Poster cache database returned '+response.status);
  if(response.status===204)return null;
  const text=await response.text();
  return text?JSON.parse(text):null;
}
async function cached(){
  // PostgREST commonly caps a single response at 1,000 rows. An incomplete
  // snapshot must never be treated as authoritative: it could revoke posters.
  const all:any[]=[];
  for(let offset=0;offset<=MAX_CATALOG_MOVIES;offset+=CACHE_PAGE_SIZE){
    const rows=await service('bingo_poster_cache?select=title,release_year,season,poster_url,poster_source,match_score,checked_at&order=title.asc,release_year.asc&limit='+CACHE_PAGE_SIZE+'&offset='+offset);
    if(!Array.isArray(rows))throw Error('Poster cache returned invalid data');
    all.push(...rows);
    if(all.length>MAX_CATALOG_MOVIES)throw Error('Poster cache exceeds supported size');
    if(rows.length<CACHE_PAGE_SIZE)return all;
  }
  throw Error('Poster cache pagination exceeded supported size');
}
async function claim(catalogCount:number|null=null){
  const path=catalogCount===null
    ? 'rpc/claim_bingo_poster_refresh'
    : 'rpc/claim_bingo_poster_refresh_with_catalog';
  const body=catalogCount===null?'{}':JSON.stringify({p_catalog_count:catalogCount});
  return await service(path,{method:'POST',body})===true;
}
async function updateControl(error:string|null,hasBacklog=false){
  await service('bingo_poster_sync_control?id=eq.1',{method:'PATCH',headers:{Prefer:'return=minimal'},body:JSON.stringify({
    next_refresh_at:new Date(Date.now()+(error?30*60*1000:hasBacklog?15*60*1000:24*60*60*1000)).toISOString(),
    ...(error?{last_error:error.slice(0,300)}:{last_error:null,last_success_at:now()})
  })});
}
async function catalogCandidates(){
  const response=await fetch(CATALOG,{headers:{Accept:'application/json'},signal:timeout(20000),cache:'no-store'});
  if(!response.ok)throw Error('Public Bingo catalog returned '+response.status);
  const data=await response.json();
  if(data?.version!==1||!Array.isArray(data.movies)||data.movies.length>MAX_CATALOG_MOVIES)throw Error('Invalid public Bingo catalog');
  const seen=new Set<string>();
  const candidates:{title:string;release_year:number;season:string;official_poster?:string}[]=[];
  for(const item of data.movies){
    const title=clean(item?.title),release_year=item?.release_year;
    if(item?.is_demo===true||!title||title.length>250||!Number.isInteger(release_year)||release_year<1900||release_year>2100)continue;
    const key=release_year+'|'+title.toLowerCase();
    if(seen.has(key))continue;
    const official=item.network==='Lifetime'&&item.poster_source==='catalog_public'&&/^https:\/\/www\.mylifetime\.com\/movies\/[a-z0-9-]+$/.test(String(item.poster_source_url))?lifetimePoster(item.poster_url):null;
    seen.add(key);candidates.push({title,release_year,season:seasonOf(item.season),...(official?{official_poster:official}:{})});
  }
  if(!candidates.length)throw Error('Public Bingo catalog has no eligible titles');
  // Discover also shows current Hallmark premieres from this public schedule.
  // Prioritize them so newly listed films get artwork checks in the next batch.
  try{
    const schedule=await fetch('https://api.tvmaze.com/shows/86160/episodes',{signal:timeout(5000)});
    if(!schedule.ok)throw Error('Hallmark schedule returned '+schedule.status);
    const episodes=await schedule.json();
    if(!Array.isArray(episodes))throw Error('Invalid Hallmark schedule');
    const today=Date.parse(new Intl.DateTimeFormat('sv-SE',{timeZone:'America/New_York',year:'numeric',month:'2-digit',day:'2-digit'}).format(new Date()));
    const premieres:{title:string;release_year:number;season:string;official_poster?:string}[]=[];
    for(const entry of episodes){
      const title=typeof entry?.name==='string'?clean(entry.name):'';
      if(!title||title.length>250||typeof entry.airdate!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(entry.airdate))continue;
      const days=(Date.parse(entry.airdate)-today)/86400000;
      if(!Number.isFinite(days)||days< -60||days>30)continue;
      const release_year=Number(entry.airdate.slice(0,4));
      const key=release_year+'|'+title.toLowerCase();
      if(seen.has(key))continue;
      seen.add(key);premieres.push({title,release_year,season:'Christmas'});
    }
    return [...premieres,...candidates].slice(0,MAX_CATALOG_MOVIES);
  }catch(error){
    console.warn('Poster refresh using bundled catalog:',error);
    return candidates;
  }
}

async function refresh(){
  try{
    const candidates=await catalogCandidates();
    const previous=await cached();
    const byKey=new Map(previous.map((row:any)=>[keyOf(row),row]));
    // Update season metadata from the public catalog even when a poster is still fresh.
    const seasonChanges=candidates.filter(movie=>{
      const row:any=byKey.get(keyOf(movie));return row&&row.season!==movie.season;
    }).map(movie=>({...byKey.get(keyOf(movie)),season:movie.season}));
    if(seasonChanges.length)await service('bingo_poster_cache?on_conflict=title,release_year',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(seasonChanges)});
    // Official Lifetime key art verified by the catalog editor is a fallback
    // to provider matching, without changing existing valid TMDB artwork.
    const officialRows=candidates.filter(movie=>{
      const row:any=byKey.get(keyOf(movie));
      return movie.official_poster&&(!approved(row?.poster_url)||
        (lifetimePoster(row?.poster_url)&&(row.poster_url!==movie.official_poster||!row.checked_at||Date.now()-Date.parse(row.checked_at)>7*86400000)));
    }).map(movie=>({title:movie.title,release_year:movie.release_year,season:movie.season,poster_url:movie.official_poster,poster_source:null,match_score:100,checked_at:now()}));
    if(officialRows.length){
      await service('bingo_poster_cache?on_conflict=title,release_year',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(officialRows)});
      for(const row of officialRows)byKey.set(keyOf(row),row);
    }
    const due=candidates.filter(movie=>{
      const row:any=byKey.get(keyOf(movie));
      if(!row?.checked_at)return true;
      const age=Date.now()-new Date(row.checked_at).getTime();
      return !Number.isFinite(age)||age>(approved(row.poster_url)?7*86400000:86400000);
    });
    let matched=0;
    const batchDue=due.slice(0,MAX_REFRESH_PER_RUN);
    for(let i=0;i<batchDue.length;i+=8){
      const batch=batchDue.slice(i,i+8);
      const body={movies:batch.map(m=>({key:keyOf(m),title:verifiedLookupAliases.get(keyOf(m))??m.title,year:m.release_year}))};
      const response=await fetch(SUPABASE_URL+'/functions/v1/resolve-movie-poster',{
        method:'POST',headers:{apikey:ANON_JWT,Authorization:'Bearer '+ANON_JWT,'Content-Type':'application/json'},
        body:JSON.stringify(body),signal:timeout(100000)
      });
      if(!response.ok)throw Error('Existing poster resolver returned '+response.status);
      const resolved=await response.json();
      if(!Array.isArray(resolved?.results))throw Error('Existing poster resolver returned invalid results');
      const byResolved=new Map(resolved.results.map((r:any)=>[String(r?.key),r]));
      const rows=batch.map(movie=>{
        const r:any=byResolved.get(keyOf(movie));
        const resolvedPoster=r?.verified===true&&Number(r?.matched_year)===movie.release_year?approved(r.poster_url):null;
        const poster=resolvedPoster||movie.official_poster||null;
        if(poster)matched++;
        return {title:movie.title,release_year:movie.release_year,season:movie.season,poster_url:poster,
          poster_source:resolvedPoster&&!lifetimePoster(resolvedPoster)&&r?.poster_source==='tmdb'?'tmdb':null,
          match_score:poster&&lifetimePoster(poster)?100:Number.isInteger(r?.match_score)?Math.min(100,Math.max(0,r.match_score)):null,checked_at:now()};
      });
      await service('bingo_poster_cache?on_conflict=title,release_year',{method:'POST',headers:{Prefer:'resolution=merge-duplicates,return=minimal'},body:JSON.stringify(rows)});
    }
    const hasBacklog=due.length>batchDue.length;
    await updateControl(null,hasBacklog);
    console.log('Bingo poster refresh: '+candidates.length+' public titles; '+batchDue.length+' checked; '+matched+' new matches; '+(due.length-batchDue.length)+' pending.');
  }catch(error){
    const message=error instanceof Error?error.message:String(error);
    console.error('Bingo poster refresh failed:',message);
    try{await updateControl(message)}catch(e){console.error('Could not record Bingo poster refresh error',e)}
  }
}
Deno.serve(async req=>{
  if(req.method==='OPTIONS')return new Response(null,{status:204,headers:cors});
  if(req.method!=='GET')return new Response(JSON.stringify({error:'GET only'}),{status:405,headers:jsonHeaders});
  if(!SUPABASE_URL||!SERVICE_KEY||!ANON_JWT)return new Response(JSON.stringify({error:'Poster cache not configured'}),{status:503,headers:jsonHeaders});
  try{
    const audit=new URL(req.url).searchParams.get('catalog_check')==='1';
    // The catalog-check endpoint is public-only and intended for the GitHub
    // warmer. Ordinary Android requests remain fast and use the cached feed.
    const candidates=audit?await catalogCandidates():null;
    const catalogCount=candidates?.length??null;
    const rows=await cached();
    // Atomic SQL claim enforces the normal daily refresh or a 15-minute
    // growth-triggered refresh. The caller never receives a service key.
    if(await claim(catalogCount))EdgeRuntime.waitUntil(refresh());
    const movies=rows.filter((r:any)=>approved(r.poster_url)).map((r:any)=>({
      title:r.title,release_year:r.release_year,season:seasonOf(r.season),poster_url:approved(r.poster_url),
      poster_source:lifetimePoster(r.poster_url)?'lifetime_official':r.poster_source,match_score:r.match_score
    }));
    const response:any={version:1,movies};
    if(audit){
      // Checked-but-unmatched titles are not fake posters. Expose only public
      // title/year, checked timestamp and match status, never HQ records.
      response.catalog_count=catalogCount;
      response.candidates=candidates?.map(({title,release_year})=>({title,release_year}));
      response.checks=rows.map((r:any)=>({
        title:r.title,release_year:r.release_year,checked_at:r.checked_at,
        has_poster:approved(r.poster_url)!==null
      }));
    }
    return new Response(JSON.stringify(response),{status:200,headers:audit?{...jsonHeaders,'Cache-Control':'no-store'}:jsonHeaders});
  }catch(error){
    console.error('Public Bingo poster cache unavailable',error);
    return new Response(JSON.stringify({error:'Poster feed temporarily unavailable'}),{status:503,headers:{...jsonHeaders,'Cache-Control':'no-store'}});
  }
});
