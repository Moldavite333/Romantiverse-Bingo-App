// Display catalog-supplied movie poster thumbnails from recognized image hosts.
// Metadata providers do not own underlying poster copyrights. Keep images tied to
// movie identification and reviews; do not use for merchandise or endorsement.
const HOSTS=new Set(['image.tmdb.org','upload.wikimedia.org','cropper.watch.aetnd.com']);
export function approvedLifetimePoster(value){
 try{const u=new URL(value);return u.protocol==='https:'&&!u.username&&!u.password&&!u.port&&u.hostname==='cropper.watch.aetnd.com'&&/^\/cdn\.watch\.aetnd\.com\/sites\/5\/20\d{2}\/(?:0[1-9]|1[0-2])\/[A-Za-z0-9_.-]+\.(?:jpg|jpeg|png|webp)$/i.test(u.pathname)&&!u.hash&&(!u.search||(/^\?w=\d{3,4}$/.test(u.search)&&Number(u.searchParams.get('w'))>=100&&Number(u.searchParams.get('w'))<=3000))?u.href:null;}catch{return null;}
}
export function approvedMoviePoster(movie){
 if(typeof movie?.poster_url!=='string')return null;
 try{
  const url=new URL(movie.poster_url);
  if(url.protocol!=='https:'||url.username||url.password||url.port||!HOSTS.has(url.hostname))return null;
  if(url.hostname==='image.tmdb.org'&&!/^\/t\/p\/(?:w\d+|original)\/[A-Za-z0-9_.-]+$/.test(url.pathname))return null;
  if(url.hostname==='upload.wikimedia.org'&&!url.pathname.startsWith('/wikipedia/commons/'))return null;
  if(url.hostname==='cropper.watch.aetnd.com'&&!approvedLifetimePoster(movie.poster_url))return null;
  const credit=typeof movie.poster_rights?.credit==='string'&&movie.poster_rights.credit.trim()?movie.poster_rights.credit.trim().slice(0,160):url.hostname==='image.tmdb.org'?'Poster via TMDB · Artwork belongs to its respective rights holders':url.hostname==='cropper.watch.aetnd.com'?'Official Lifetime promotional artwork · Artwork belongs to its respective rights holders':'Poster via Wikimedia Commons';
  return {url:url.href,credit};
 }catch{return null}
}

// A static-catalog reference is not a license: store official source and
// attribution, never claim ownership or permission.
export function verifiedCatalogLifetimePoster(movie){
 return movie?.network==='Lifetime'&&movie.verification_status==='metadata_verified'&&
  movie.poster_source==='catalog_public'&&
  /^https:\/\/www\.mylifetime\.com\/movies\/[a-z0-9-]+$/.test(String(movie.poster_source_url))&&
  typeof movie.poster_rights?.credit==='string'&&movie.poster_rights.credit.trim().length>0&&
  !('status' in movie.poster_rights)&&!!approvedLifetimePoster(movie.poster_url);
}
