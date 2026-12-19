// Whole-product visual QA: window sizes, navigation, selection and game states.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve('dist'),out='artifacts/design';
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp'};
const server=createServer(async(req,res)=>{try{
 const path=resolve(root,decodeURIComponent(new URL(req.url,'http://local').pathname).replace(/^\//,'')||'index.html');
 if(!path.startsWith(root+sep))throw Error('Outside build');
 const data=await readFile(path);res.writeHead(200,{'Content-Type':mime[extname(path)]||'application/octet-stream'});res.end(data);
}catch{res.writeHead(404);res.end()}});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin=process.argv.find(x=>x.startsWith('https://'))?.replace(/\/$/,'')||'http://127.0.0.1:'+server.address().port;
const browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{})});
await mkdir(out,{recursive:true});const results=[];
try{
 for(const [width,height] of [[320,844],[390,844],[900,1000],[1280,720],[1366,768],[1440,1000],[1920,1080]]){
  const context=await browser.newContext({viewport:{width,height},serviceWorkers:'block',reducedMotion:'reduce'}),page=await context.newPage(),errors=[];
  page.on('pageerror',error=>errors.push(error.message));
  page.on('response',r=>{if(r.url().startsWith(origin)&&r.status()>=400)errors.push(r.status()+' '+r.url())});
  await page.route('https://*.supabase.co/**',r=>r.fulfill({status:200,contentType:'application/json',body:'[]'}));
  await page.route('https://fonts.googleapis.com/**',r=>r.abort());await page.route('https://fonts.gstatic.com/**',r=>r.abort());
  await page.route('https://www.wikidata.org/**',r=>r.fulfill({status:200,contentType:'application/json',body:'{"search":[]}'}));
  async function check(name,full=false){
   await page.evaluate(()=>Promise.all([...document.images].filter(i=>i.loading!=='lazy'||i.getBoundingClientRect().top<innerHeight).map(i=>i.decode().catch(()=>{}))));
   const geometry=await page.evaluate(()=>({scroll:document.documentElement.scrollWidth,width:innerWidth}));
   assert.ok(geometry.scroll<=geometry.width+2,`${name} overflow at ${width}: ${JSON.stringify(geometry)}`);
   await page.screenshot({path:`${out}/${name}-${width}.png`,fullPage:full,animations:'disabled'});
  }
  async function contrast(selector){
   const ratio=await page.locator(selector).first().evaluate(el=>{
    const style=getComputedStyle(el),parse=s=>s.match(/[\d.]+/g).slice(0,3).map(Number);
    const luminance=s=>{const c=parse(s).map(v=>v/255).map(v=>v<=.04045?v/12.92:((v+.055)/1.055)**2.4);return .2126*c[0]+.7152*c[1]+.0722*c[2]};
    const a=luminance(style.color),b=luminance(style.backgroundColor);return(Math.max(a,b)+.05)/(Math.min(a,b)+.05);
   });assert.ok(ratio>=4.5,`${selector} contrast ${ratio}`);return Number(ratio.toFixed(2));
  }
  await page.goto(origin,{waitUntil:'domcontentloaded'});await page.locator('.movie-card').first().waitFor();await check('discover');
  const primaryContrast=await contrast('.hero .primary');
  await page.getByRole('textbox',{name:'Search movies by title'}).fill('A Biltmore Christmas');
  await page.getByRole('heading',{name:'A Biltmore Christmas',exact:true}).waitFor();
  await page.locator('.movie-library').screenshot({path:`${out}/movie-selection-${width}.png`,animations:'disabled'});
  await page.locator('.game-setup').screenshot({path:`${out}/setup-${width}.png`,animations:'disabled'});
  const modeContrast=await contrast('.mode.chosen');
  await page.getByRole('button',{name:'Play This Movie'}).first().click();
  await page.locator('.game-table.board-screen').waitFor();
  const fullscreenSave=page.locator('.board-screen').getByRole('button',{name:'Save Results',exact:true});
  const saveIsOnScreen=el=>{
   const rect=el.getBoundingClientRect();
   const hit=document.elementFromPoint(rect.x+rect.width/2,rect.y+rect.height/2);
   return rect.top>=0&&rect.top<100&&rect.bottom<=innerHeight&&rect.height>=44&&el.contains(hit);
  };
  assert.equal(await fullscreenSave.isVisible(),false);
  const options=page.getByRole('button',{name:'Options',exact:true});
  await options.click();
  assert.ok(await fullscreenSave.evaluate(saveIsOnScreen),'Fullscreen Options exposes Save Results');
  if(width===390){
   const square=page.locator('.board-screen .square').first();
   await square.click();
   await options.click();
   await fullscreenSave.click();
   await page.getByRole('dialog',{name:'Game saved'}).waitFor();
   await page.getByRole('button',{name:'Keep Private'}).click();
   assert.equal(await square.getAttribute('aria-pressed'),'true');
   assert.equal(await page.evaluate(()=>JSON.parse(localStorage.getItem('romantiverse-v2')).marked.includes(0)),true);
   await square.click();
  }
  const exitScreen=async()=>{const exit=page.getByRole('button',{name:'Exit Full Screen',exact:true});if(await exit.count())await exit.click()};
  await exitScreen();
  const save=page.locator('.game-table .game-feel-controls').getByRole('button',{name:'Save Results',exact:true});
  assert.ok(await save.isVisible(),'Save Results is available after leaving fullscreen');

  if(await page.locator('.toast button').count())await page.locator('.toast button').click();
  await page.waitForFunction(()=>{const images=[...document.querySelectorAll('.board .square-art')];return images.length===25&&images.every(i=>i.complete&&i.naturalWidth===384)});
  // New boards open fullscreen. Exit to inspect the normal page layout.
  await check('game',true);
  const squareContrast=await contrast('.square:not(.marked)');
  const layout=await page.locator('.game-layout').evaluate(el=>getComputedStyle(el).gridTemplateColumns.split(' ').length);
  assert.equal(layout,1,'The card has the full play area at every width');
  const placement=await page.evaluate(()=>{const a=document.querySelector('.game-table').getBoundingClientRect(),b=document.querySelector('.game-companion').getBoundingClientRect(),im=document.querySelector('.board .square-art').getBoundingClientRect(),sq=document.querySelector('.board .square').getBoundingClientRect();return {below:b.top>=a.bottom,artFraction:im.width/sq.width}});
  assert.ok(placement.below,'Supporting panels sit below the card');
  assert.ok(placement.artFraction>.75,'Artwork fills the square rather than leaving wide blank margins');
  if(width<900)assert.equal(layout,1,'Mobile stacks card and companion');
  if(width>=900){
   const prior=await page.locator('.board .square').evaluateAll(xs=>xs.map(x=>x.getAttribute('aria-pressed')));
   await page.getByRole('button',{name:'Full Screen Board',exact:true}).click();
   await page.locator('.board-screen').waitFor();
   const fit=await page.locator('.board-screen .square').evaluateAll(xs=>xs.every(x=>{const r=x.getBoundingClientRect(),label=x.querySelector('.square-label');return r.height>0&&r.left>=0&&r.right<=innerWidth&&label.scrollHeight<=label.clientHeight+1}));
   assert.ok(fit,'All 25 tiles and labels fit the fullscreen board width');
   await page.locator('.board-screen .square').last().scrollIntoViewIfNeeded();
   assert.ok(await page.getByRole('button',{name:'Exit Full Screen',exact:true}).evaluate(saveIsOnScreen),'Exit stays visible while scrolling');
   if(width===1280){
    await page.waitForFunction(()=>document.fullscreenElement?.matches('.game-table'));
    await options.click();
    await fullscreenSave.click();
    await page.getByRole('dialog',{name:'Game saved'}).waitFor();
    await page.getByRole('button',{name:'Keep Private'}).click();
    assert.equal(await page.evaluate(()=>document.fullscreenElement?.matches('.game-table')),true);
   }
   await page.screenshot({path:out+'/full-screen-'+width+'.png',animations:'disabled'});
   await page.locator('.board .square').first().click();
   assert.equal(await page.locator('.board .square').first().getAttribute('aria-pressed'),'true');
   await page.locator('.board .square').first().click();
   await page.getByRole('button',{name:'Exit Full Screen',exact:true}).click();
   await page.waitForFunction(()=>!document.querySelector('.board-screen'));
   assert.deepEqual(await page.locator('.board .square').evaluateAll(xs=>xs.map(x=>x.getAttribute('aria-pressed'))),prior);
   if(width===1280)await page.evaluate(()=>{document.querySelector('.game-table').requestFullscreen=()=>Promise.reject(new Error('Fullscreen unavailable'))});
   await page.getByRole('button',{name:'Full Screen Board',exact:true}).click();
   await page.locator('.board-screen').waitFor();await page.keyboard.press('Escape');
   await page.waitForFunction(()=>!document.querySelector('.board-screen'));
  }else assert.equal(await page.getByRole('button',{name:'Full Screen Board',exact:true}).isVisible(),true,'Mobile fullscreen control is available');
  await page.locator('.board .square').first().click();
  await page.locator('.game-table').screenshot({path:`${out}/selected-${width}.png`,animations:'disabled'});
  const markedContrast=await contrast('.square.marked:not(.is-free)');
  for(const i of [1,2,3,4])await page.locator('.board .square').nth(i).click();
  assert.equal(await page.locator('.square.in-line').count(),5);
  await page.locator('.game-layout').screenshot({path:`${out}/bingo-${width}.png`,animations:'disabled'});
  const winContrast=await contrast('.square.in-line');
  const unobscured=await page.locator('.square.in-line .square-art').first().evaluate(im=>({filter:getComputedStyle(im).filter,opacity:getComputedStyle(im).opacity}));
  assert.deepEqual(unobscured,{filter:'none',opacity:'1'});
  assert.equal(await page.getByRole('dialog',{name:'Happily Ever After!',exact:true}).isVisible(),true,'Win celebration appears over the board');
  await page.getByRole('button',{name:'Keep Playing',exact:true}).click();
  await page.getByRole('button',{name:'Workshop',exact:true}).click();
  await page.locator('.workshop-tile').first().click();assert.equal(await page.locator('.workshop-tile').first().getAttribute('aria-pressed'),'true');
  await check('workshop',true);assert.equal(await page.locator('.workshop-grid .square-art').count(),25);
  await page.getByRole('button',{name:'Play Together',exact:true}).click();await check('together',true);
  await page.getByRole('button',{name:'How to Play',exact:true}).click();await check('rules',true);
  await page.getByRole('button',{name:'Cheese Tray',exact:true}).click();await check('history',true);
  await page.getByRole('button',{name:'My Card',exact:true}).click();await exitScreen();await page.getByRole('button',{name:'Finish & Save Results',exact:true}).click();
  await check('results',true);
  if(width===390){
   await page.getByRole('button',{name:'Discover',exact:true}).click();
   assert.equal(await page.getByRole('region',{name:'Saved games'}).count(),0,'Discover keeps cards behind My Games');
   for(const title of ['First unsaved movie','Second unsaved movie']){
    await page.getByRole('textbox',{name:'Custom movie title'}).fill(title);
    await page.getByRole('button',{name:'Create Card',exact:true}).click();
    await page.locator('.game-table.board-screen').waitFor();
    if(title==='First unsaved movie')await page.locator('.board-screen .square').first().click();
    await exitScreen();
    await page.getByRole('button',{name:'Discover',exact:true}).click();
   }
   await page.reload({waitUntil:'domcontentloaded'});
   await page.getByRole('button',{name:/^My Games/}).click();
   const previous=page.getByRole('article').filter({hasText:'First unsaved movie'});
   await previous.getByRole('button',{name:'Resume card',exact:true}).click();
   assert.equal(await page.locator('.game-table .square').first().getAttribute('aria-pressed'),'true');
  }
  assert.deepEqual(errors,[]);
  results.push({width,height,checked:['discovery','selection','setup','game','marked','bingo','workshop','multiplayer-setup','rules','history','results'],contrast:{primary:primaryContrast,mode:modeContrast,square:squareContrast,marked:markedContrast,win:winContrast},browserErrors:0});
  console.log(`Whole-game visual and interaction QA passed at ${width}×${height}.`);await context.close();
 }
 await writeFile(`${out}/results.json`,JSON.stringify(results,null,2));
}finally{await browser.close();await new Promise(ok=>server.close(ok))}
