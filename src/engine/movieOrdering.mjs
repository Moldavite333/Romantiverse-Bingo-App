// Sort Discover by release year and use exact premiere dates when available.
export function knownReleaseDate(movie){
 const date=movie?.release_date;
 if(typeof date!=='string'||!/^\d{4}-\d{2}-\d{2}$/.test(date))return '';
 const timestamp=Date.parse(date);
 return Number.isFinite(timestamp)&&new Date(timestamp).toISOString().slice(0,10)===date?date:'';
}

export function orderMoviesForBrowsing(items){
 if(!Array.isArray(items))return [];
 return items.map(movie=>{
  const date=knownReleaseDate(movie);
  const year=date?Number(date.slice(0,4)):movie?.release_year;
  return {movie,date,year:Number.isInteger(year)&&year>0?year:0};
 }).sort((a,b)=>b.year-a.year||b.date.localeCompare(a.date))
   .map(({movie})=>movie);
}
