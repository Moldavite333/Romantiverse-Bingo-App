import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {runInNewContext} from 'node:vm';
import {validateStaticMovies} from '../src/services/staticCatalog.js';
import {resolveCardTheme} from '../src/engine/launchCollections.mjs';
import {buildCard,analyzeMovie,WINTER_TROPES} from '../src/engine/intelligence.mjs';
import {resolveIllustration} from '../src/engine/illustrationRegistry.mjs';
import {weightedMoments,winterPicks} from '../supabase/functions/_shared/commonMoments.mjs';

const movies=validateStaticMovies(JSON.parse(readFileSync('public/catalog/movies.json','utf8')));
const movie=movies.find(m=>m.title==='Venice Kiss'&&m.release_year===2027);
const brief={title:'Venice Kiss',release_year:2027,season:'Winter'};

function checkCard(card,free=true) {
 assert.equal(card.length,25);
 assert.equal(new Set(card.map(t=>t.label)).size,25);
 if(free)assert.equal(card[12].category,'free');
 for(const square of card){
  assert.doesNotMatch(square.label,/snow|sleigh|christmas|santa|mistletoe/i);
  assert.ok(resolveIllustration(square),square.label);
 }
}

test('Venice Kiss uses winter Carnival predictions for both catalog and lightweight entries',()=>{
 assert.equal(movie.release_date,'2027-01-02');
 assert.equal(resolveCardTheme(movie),'Winter');
 assert.equal(resolveCardTheme({...brief,season:'Unspecified'}),'Winter');
 assert.equal(resolveCardTheme({...brief,season:'Christmas'}),'Winter');
 assert.equal(resolveCardTheme(brief,'Romance'),'Romance');
 assert.equal(movie.verification_status,'metadata_verified');
 assert.deepEqual(movie.story_facts.relationship,['former_sweethearts','rivals']);
 const picks=winterPicks(movie.title,movie.release_year);
 const seasonal=analyzeMovie(movie).seasonal;
 assert.deepEqual(new Set(seasonal.map(t=>t.label)),picks);
 assert.ok(seasonal.every(t=>resolveIllustration(t)&&!t.verified));
 for(const entry of [movie,brief])for(const free of [true,false])
  for(const difficulty of ['easy','balanced','slightly-harder','hard'])
   for(const cheeseRatio of [0,.67,1]){
    const card=buildCard(entry,{seed:2027,difficulty,cheeseRatio,free});
    checkCard(card,free);
    if(cheeseRatio===.67)assert.equal(card.filter(t=>picks.has(t.label)).length,8);
   }
 assert.equal(winterPicks('Venice Kiss',2026),null);
 assert.equal(analyzeMovie({...brief,season:'Romance'}).seasonal.length,0);
 assert.equal(analyzeMovie({title:'Winter in Vail',release_year:2020,season:'Winter'}).seasonal.length,WINTER_TROPES.length);
});

test('Venice Kiss room hosts and guests get independent, illustrated Carnival cards',()=>{
 const source=readFileSync('supabase/functions/game-room/index.ts','utf8');
 const context={weightedMoments,winterPicks,Deno:{env:{get:()=>''},serve:()=>{}},crypto:globalThis.crypto,URL,Request,Response,TextEncoder,Uint8Array,Uint32Array};
 const deal=runInNewContext(source.replace(/^import .*;\r?\n/,'')+'\ncard',context);
 const room={movie_title:brief.title,release_year:brief.release_year};
 const cards=[];
 for(let i=0;i<12;i++){
  const card=deal('Winter',cards,room);
  checkCard(card);
  assert.equal(card.filter(t=>t.category==='seasonal').length,8);
  cards.push(card);
 }
 assert.equal(new Set(cards.map(c=>c.map(t=>t.label).join('|'))).size,cards.length);
});
