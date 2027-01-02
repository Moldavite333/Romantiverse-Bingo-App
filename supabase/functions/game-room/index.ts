import {weightedMoments,winterPicks} from '../_shared/commonMoments.mjs';
const BASE=Deno.env.get('SUPABASE_URL')||'';
const SERVICE=Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')||'';
const allowed=['https://bingo.cheeselouisepod.com','https://moldavite333.github.io','http://localhost:5173','http://127.0.0.1:5173'];
const chars='ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const cheese=['First meeting','A misunderstanding','The almost-kiss','An old flame reappears','Career versus love dilemma','A romantic gesture','The entire town gets involved','A relative gives unsolicited love advice','Someone overhears the wrong half of a conversation','A romantic deadline approaches','Two people are forced to spend time together','A romantic realization','An inconvenient romantic rival','A sentimental family heirloom','Someone changes their mind','A surprise visitor','A stranger knows exactly what to say','An emotional reunion','A secret is discovered','Love is confessed in public','An awkward date','A coincidence','A dramatic exit','A surprise announcement','A major change of plans','An interruption','Someone learns the true meaning of life','A big-city person returns home','Someone arrives at the last possible moment','A beloved business must be saved'];
const themes={"Winter":["Hot cocoa fixes everything","A snowstorm changes plans","A magical snowfall","A cozy fireplace moment","An unexpected sleigh ride","Snowball fights","Snow angels","A flannel-clad love interest","Bonfire heart-to-heart","A cozy sweater"],"Romance":["Second chance at love","Unexpected reunion","First dance","A shared meal","A surprise invitation","A meaningful gift","A romantic confession","A heartfelt apology","A secret crush","A chance encounter","An unexpected phone call","A thoughtful surprise","A missed connection","An emotional goodbye","A long-awaited kiss","A change of heart","A difficult choice","A romantic getaway","A special celebration","A meaningful photograph","An awkward introduction","An unexpected date","A moment of honesty","A supportive friend","A chance to start over","An important letter","A shared tradition","A happy ending"],"Christmas":["Hot cocoa","A town Christmas tree lighting","A snowstorm","Mistletoe","Christmas cookies","A holiday fundraiser","Christmas market","Christmas Eve deadline","Tree decorating","Magical snowfall","Holiday parade","A Christmas wish","A Christmas carol","An ugly sweater","A last-minute gift","Cozy fireplace","Holiday baking contest","A Christmas miracle","A sleigh ride","A family tradition","Christmas lights","Tree farm","A festive party","A holiday reunion","A Christmas kiss","A snowball fight","A Christmas ornament","A surprise present"],"Fall":["Pumpkin patch","Apple cider","Hayride","Autumn leaves","Harvest festival","Flannel shirt","Bonfire","Pie contest","Corn maze","Pumpkin carving","Family orchard","Apple picking","Cozy sweater","Fall decorations","Small-town fair","Farm stand","Harvest dance","Autumn sunset","Pumpkin spice","Festival deadline","Scarecrow","Barn party","Leaf-peeping","Unexpected storm","Fall tradition","Apple pie","A fall romance","Crisp autumn morning"],"Horror":["Ignored warning","Unlocked door","Creepy basement","Someone splits up","Flashlight fails","Jump scare","Power outage","Mysterious noise","No cell signal","Ominous reflection","Car will not start","False alarm","Strange symbol","Locked room","Terrifying phone call","Old diary","Runs upstairs","Suspicious stranger","Unexplained footsteps","Sudden scream","Door slams","Eerie photograph","Moving shadow","Probably nothing","Final survivor","An ominous warning","A creepy doll","Abandoned house"],"Spring":["A spring shower brings two people under one umbrella","A cherry-blossom walk","A flower-shop mix-up","A spring festival needs saving","Planting a garden together","An Easter egg hunt brings everyone together","A first picnic of spring","A spring wedding invitation","A rescued duckling changes the day","A bicycle ride turns into a date","The community garden brings rivals together","A rain-soaked arrival","A spring-cleaning discovery","A blossom festival deadline","A bouquet says what words cannot","A kite gets tangled","A puddle splash breaks the tension","A flower-arranging contest","A fresh start in a new home","A spring farmers market encounter","A cherry tree is planted in someone's honor","A garden party changes the mood","A spring storm cancels the plans","A handwritten note arrives with flowers","A kiss beneath the blossoms"],"Summer":["A beach-day meet-cute","An ice-cream mishap","A summer festival brings the town together","A lakeside heart-to-heart","A picnic is interrupted","A boat outing goes off course","A summer wedding brings an old flame back","A road-trip detour","A seaside business needs saving","A sandcastle competition","An outdoor concert sparks romance","A summer storm forces everyone indoors","A berry-picking date","A campfire confession","A barbecue gets unexpectedly competitive","A sunset walk on the pier","A lifeguard comes to the rescue","A summer camp reunion","A boardwalk game becomes a date","A missed ferry changes the plans","A farmers market cooking challenge","Fireworks create the perfect moment","A summer job becomes something more","The last day of vacation approaches","A kiss at the water's edge"]};
// Romance-only public launch. Preserve archived horror card definitions for a future app.
const launchThemes=new Set(['Romance','Christmas','Fall','Spring','Summer','Winter']);
const isLaunchRoom=(season,collection)=>launchThemes.has(season)&&String(collection||'').trim().toLowerCase()!=='horror';
const h=(origin)=>({'Content-Type':'application/json','Access-Control-Allow-Origin':allowed.includes(origin)?origin:allowed[0],'Vary':'Origin','Access-Control-Allow-Headers':'content-type,apikey,authorization','Access-Control-Allow-Methods':'POST,OPTIONS','Cache-Control':'no-store'});
const reply=(data,status=200,origin='')=>new Response(JSON.stringify(data),{status,headers:h(origin)});
const rand=(len)=>{const b=crypto.getRandomValues(new Uint8Array(len));return Array.from(b,x=>chars[x%chars.length]).join('')};
const token=()=>Array.from(crypto.getRandomValues(new Uint8Array(32)),x=>x.toString(16).padStart(2,'0')).join('');
const hash=async(t)=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(t)))).map(x=>x.toString(16).padStart(2,'0')).join('');
const shuffle=(items)=>{const a=[...items];for(let i=a.length-1;i>0;i--){const b=crypto.getRandomValues(new Uint32Array(1))[0]%(i+1);[a[i],a[b]]=[a[b],a[i]]}return a};
// Compare the labels players actually see, not generated IDs or source positions.
const labelKey=(label)=>String(label||'').normalize('NFKC').trim().replace(/\s+/g,' ').toLowerCase();
const cardKey=(squares)=>squares.map(square=>labelKey(square.label)).join('|');
const card=(season,existingCards=[],room=null)=>{
 const picks=season==='Winter'&&room?winterPicks(room.movie_title,room.release_year):null;
 const previous=new Set(existingCards.filter(Array.isArray).map(cardKey));
 for(let attempt=0;attempt<32;attempt++){
  const used=new Set();
  const choose=(source,category,count)=>{
   const labels=[];
   for(const label of weightedMoments(source||[],()=>crypto.getRandomValues(new Uint32Array(1))[0]/4294967296,label=>label)){
    const key=labelKey(label);
    if(!key||used.has(key))continue;
    used.add(key);
    labels.push({id:'room-'+label.toLowerCase().replace(/[^a-z0-9]+/g,'-').replace(/^-|-$/g,''),label,category});
    if(labels.length===count)break;
   }
   if(labels.length!==count)throw Error('Insufficient unique card tropes');
   return labels;
  };
  const source=season==='Winter'?[...themes.Romance.filter(label=>label!=='A happy ending'),...cheese.filter(label=>label!=='A surprise announcement')]:['Romance','Spring','Summer'].includes(season)?themes.Romance:cheese;
  // Romance-only games blend familiar romance moments with the general cheese pool;
  // dealing 24 of only 28 options made separate players' cards nearly identical.
  const general=picks?source.filter(label=>!picks.has(label)):source;
  const other=picks?[...picks]:season==='Romance'?cheese:themes[season];
  const dealt=shuffle([...choose(general,'cheese',16),...choose(other,season==='Romance'?'cheese':'seasonal',8)]);
  dealt.splice(12,0,{id:'free',label:'CHEESE LOUISE POD',category:'free'});
  if(!previous.has(cardKey(dealt)))return dealt;
 }
 // Never knowingly issue the same visible card to two players in a room.
 throw Error('Unable to deal a distinct card');
};
const safePoster=value=>{if(typeof value!=='string')return null;try{const url=new URL(value);if(url.protocol!=='https:'||url.username||url.password||url.port)return null;if(url.hostname==='image.tmdb.org'&&/^\/t\/p\/(?:w\d+|original)\/[A-Za-z0-9_.-]+$/.test(url.pathname))return url.href;if(url.hostname==='upload.wikimedia.org'&&url.pathname.startsWith('/wikipedia/commons/'))return url.href}catch{}return null};
const query=async(table,method='GET',params='',body)=>{const r=await fetch(BASE+'/rest/v1/'+table+params,{method,headers:{apikey:SERVICE,Authorization:'Bearer '+SERVICE,'Content-Type':'application/json',Prefer:'return=representation'},body:body===undefined?undefined:JSON.stringify(body)});if(!r.ok)throw Error('Storage error '+r.status);return r.json()};
const lines=[...Array.from({length:5},(_,r)=>Array.from({length:5},(_,c)=>r*5+c)),...Array.from({length:5},(_,c)=>Array.from({length:5},(_,r)=>r*5+c)),[0,6,12,18,24],[4,8,12,16,20]];
const score=(marks,free)=>{const set=new Set(marks);if(free)set.add(12);const n=lines.filter(l=>l.every(i=>set.has(i))).length;return {lines:n,bingo:n>0,blackout:set.size===25}};
const cleanRoom=(r,players)=>({code:r.code,host_player_id:r.host_player_id,movie_title:r.movie_title,movie_collection:r.movie_collection||'Unspecified',poster_url:r.poster_url||null,release_year:r.release_year||null,season:r.season,mode:r.mode,status:r.status,players:players.map(p=>({id:p.id,name:p.name,lines:score(p.marked,p.free_center).lines,marked:p.marked.length,...(r.status==='finished'?{card:p.card,marks:p.marked,free_center:p.free_center}:{})}))});
Deno.serve(async req=>{
const origin=req.headers.get('origin')||'';
if(req.method==='OPTIONS')return new Response(null,{status:204,headers:h(origin)});
if(req.method!=='POST')return reply({error:'POST required'},405,origin);
if(!BASE||!SERVICE)return reply({error:'Server not configured'},503,origin);
if(Number(req.headers.get('content-length')||0)>4096)return reply({error:'Request too large'},413,origin);
try{
const x=await req.json();const action=String(x.action||'');
if(!['create','preview','join','state','start','mark','finish'].includes(action))return reply({error:'Invalid action'},400,origin);
if(action==='create'){
const name=String(x.name||'').trim().slice(0,32),movie=String(x.movie_title||'').trim().slice(0,200),season=String(x.season||''),mode=String(x.mode||'classic');
const movieCollection=String(x.movie_collection||'Unspecified').trim().slice(0,40)||'Unspecified';
const posterUrl=safePoster(x.poster_url);
const releaseYear=Number.isInteger(x.release_year)&&x.release_year>=1900&&x.release_year<=2100?x.release_year:null;
if(!name||!movie||!isLaunchRoom(season,movieCollection)||!['classic','chase','blackout','marathon'].includes(mode))return reply({error:'Invalid room details'},400,origin);
const secret=token(),digest=await hash(secret),playerId=crypto.randomUUID();
let room;for(let i=0;i<4;i++){try{room=(await query('live_rooms','POST','?select=*',{code:rand(7),movie_title:movie,movie_collection:movieCollection,poster_url:posterUrl,release_year:releaseYear,season,mode,host_player_id:playerId}))[0];break}catch(e){if(i===3)throw e}}
const player=(await query('live_players','POST','?select=*',{id:playerId,room_id:room.id,name,token_hash:digest,card:card(season,[],room),marked:[12],free_center:true}))[0];
return reply({room:cleanRoom(room,[player]),player_id:player.id,token:secret,card:player.card,marked:player.marked,revision:player.revision},200,origin)
}
const code=String(x.code||'').toUpperCase();if(!/^[A-Z2-9]{7}$/.test(code))return reply({error:'Invalid room code'},400,origin);
const rooms=await query('live_rooms','GET','?code=eq.'+encodeURIComponent(code)+'&select=*');const room=rooms[0];
if(!room||new Date(room.expires_at).getTime()<Date.now())return reply({error:'Room not found or expired'},404,origin);
// Do not expose or admit new players to legacy horror rooms; authenticated
// existing players can still finish their games without losing saved state.
if((action==='preview'||action==='join')&&!isLaunchRoom(room.season,room.movie_collection))
  return reply({error:'This game is not available in Romantiverse Bingo'},400,origin);
if(action==='preview')return reply({room:cleanRoom(room,[])},200,origin);
if(action==='join'){
if(room.status!=='lobby')return reply({error:'Game already started'},409,origin);
const name=String(x.name||'').trim().slice(0,32);if(!name)return reply({error:'Nickname required'},400,origin);
const existing=await query('live_players','GET','?room_id=eq.'+room.id+'&select=id,card');if(existing.length>=12)return reply({error:'Room is full'},409,origin);
const secret=token(),player=(await query('live_players','POST','?select=*',{room_id:room.id,name,token_hash:await hash(secret),card:card(room.season,existing.map(p=>p.card),room),marked:[12],free_center:true}))[0];
const players=await query('live_players','GET','?room_id=eq.'+room.id+'&select=*');
return reply({room:cleanRoom(room,players),player_id:player.id,token:secret,card:player.card,marked:player.marked,revision:player.revision},200,origin)
}
const secret=String(x.token||'');if(!/^[0-9a-f]{64}$/.test(secret))return reply({error:'Session token required'},401,origin);
const players=await query('live_players','GET','?room_id=eq.'+room.id+'&select=*');
const digest=await hash(secret);const player=players.find(p=>p.token_hash===digest);
if(!player)return reply({error:'Invalid player session'},401,origin);
const base={room:cleanRoom(room,players),player_id:player.id,card:player.card,marked:player.marked,revision:player.revision,score:score(player.marked,player.free_center)};
if(action==='state')return reply(base,200,origin);
if(action==='start'||action==='finish'){
if(room.host_player_id!==player.id)return reply({error:'Only the host can control the room'},403,origin);
if(action==='start'&&room.status!=='lobby')return reply({error:'Game already started'},409,origin);
if(action==='finish'&&room.status!=='playing')return reply({error:'Game is not active'},409,origin);
const status=action==='start'?'playing':'finished';
// A concurrent host action may already have changed the room after our GET.
// Return success only when this compare-and-swap actually changed one row.
const updated=await query('live_rooms','PATCH','?id=eq.'+room.id+'&status=eq.'+room.status+'&select=*',
  {status,...(status==='playing'?{started_at:new Date().toISOString()}:{})});
if(updated.length!==1)return reply({error:'Room changed; refresh to see the latest status'},409,origin);
return reply({...base,room:cleanRoom(updated[0],players)},200,origin)
}
if(action==='mark'){
if(room.status!=='playing')return reply({error:'Wait for the host to start'},409,origin);
const index=Number(x.index);if(!Number.isInteger(index)||index<0||index>24||index===12)return reply({error:'Invalid square'},400,origin);
const expected=Number(x.revision);if(!Number.isInteger(expected)||expected!==player.revision)return reply({error:'Outdated card revision',current:base},409,origin);
const next=new Set(player.marked);next.has(index)?next.delete(index):next.add(index);const marked=[...next].sort((a,b)=>a-b);
const updated=await query('live_players','PATCH','?id=eq.'+player.id+'&revision=eq.'+expected+'&select=*',{marked,revision:expected+1});
if(!updated.length)return reply({error:'Concurrent update; refresh room'},409,origin);
return reply({...base,marked,revision:expected+1,score:score(marked,true)},200,origin)
}
return reply({error:'Unsupported action'},400,origin)
}catch(e){return reply({error:'Room request could not be completed'},500,origin)}
});
