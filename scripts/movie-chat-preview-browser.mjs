// Run only against a dedicated local preview build. All external requests are
// blocked or mocked, so this cannot create live game rooms or write scores.
import assert from 'node:assert/strict';
import {createServer} from 'node:http';
import {readFile,mkdir,writeFile} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {chromium} from 'playwright';
const root=resolve(process.env.CHAT_PREVIEW_DIST||'dist-chat-preview');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.json':'application/json','.svg':'image/svg+xml','.webp':'image/webp','.png':'image/png','.jpg':'image/jpeg'};
const server=createServer(async(req,res)=>{
 try{
  const pathname=decodeURIComponent(new URL(req.url,'http://localhost').pathname);
  const file=resolve(root,pathname.slice(1)||'index.html');
  if(!file.startsWith(root+sep))throw Error('Outside build');
  const bytes=await readFile(file);
  res.writeHead(200,{'Content-Type':mime[extname(file)]||'application/octet-stream'});res.end(bytes);
 }catch{res.writeHead(404);res.end('Not found')}
});
await new Promise(ok=>server.listen(0,'127.0.0.1',ok));
const origin='http://127.0.0.1:'+server.address().port;
let browser;
try{
 browser=await chromium.launch({headless:true,...(process.env.PLAYWRIGHT_EXECUTABLE_PATH?{executablePath:process.env.PLAYWRIGHT_EXECUTABLE_PATH}:{}),args:['--no-sandbox']});
 const context=await browser.newContext({viewport:{width:390,height:844},serviceWorkers:'block'});
 // Every remote request is intercepted; no production writes (including tracker).
 await context.route('**/*',route=>{
  const url=route.request().url();
  if(url.startsWith(origin+'/'))return route.continue();
  if(url.includes('supabase.co')&&route.request().method()==='GET')return route.fulfill({status:200,contentType:'application/json',body:'[]'});
  return route.abort();
 });
 const errors=[],localArt=new Set();
 async function play(title,width){
  const page=await context.newPage();await page.setViewportSize({width,height:844});
  page.on('pageerror',error=>errors.push(error.message));
  page.on('request',req=>{const u=new URL(req.url());if(u.origin===origin&&/\.(webp|png|jpg|svg)$/.test(u.pathname))localArt.add(u.pathname.slice(1))});
  // Deterministic, different cards for repeatable visual comparisons.
  await page.addInitScript(seed=>{const get=crypto.getRandomValues.bind(crypto);crypto.getRandomValues=array=>{if(array instanceof Uint32Array&&array.length===1){array[0]=seed;return array}return get(array)}},width===390?123456:654321);
  await page.goto(origin+'/?search='+encodeURIComponent(title),{waitUntil:'domcontentloaded'});
  const card=page.locator('.movie-card').filter({has:page.getByRole('heading',{name:title,exact:true})}).first();
  await card.getByRole('button',{name:'Play This Movie'}).click();
  await page.locator('.game-table.board-screen').waitFor();
  assert.equal(await page.locator('.board .square').count(),25);
  await page.getByRole('button',{name:'Movie Chat',exact:true}).waitFor();
  return page;
 }
 async function join(page,nickname,announce=false){
  await page.getByRole('button',{name:'Movie Chat',exact:true}).click();
  await page.getByRole('textbox',{name:'Nickname'}).fill(nickname);
  if(announce)await page.getByRole('checkbox',{name:'Announce my Bingos in this preview'}).check();
  await page.getByRole('button',{name:'Join preview chat'}).click();
  await page.getByRole('textbox',{name:'Message',exact:true}).waitFor();
 }
 const mobile=await play('Venice Kiss',390),desktop=await play('Venice Kiss',1280);
 await mkdir('artifacts',{recursive:true});
 await mobile.screenshot({path:'artifacts/movie-chat-preview-collapsed.png'});
 await join(mobile,'Jenny',true);await join(desktop,'Nick');
 await mobile.getByRole('button',{name:'Close movie chat'}).click();
 await desktop.getByRole('textbox',{name:'Message',exact:true}).fill('Almost a kiss!');
 await desktop.getByRole('button',{name:'Send',exact:true}).click();
 await mobile.getByRole('button',{name:/Movie Chat, 1 unread message/}).waitFor();
 await mobile.getByRole('button',{name:/Movie Chat, 1 unread message/}).click();
 await mobile.getByRole('log').getByText('Almost a kiss!',{exact:true}).waitFor();
 await mkdir('artifacts',{recursive:true});
 await mobile.screenshot({path:'artifacts/movie-chat-preview-mobile.png'});
 await desktop.screenshot({path:'artifacts/movie-chat-preview-desktop.png'});
 // Closing chat must not exit full screen or alter square marks.
 await mobile.keyboard.press('Escape');
 assert.equal(await mobile.locator('.movie-chat-dialog').evaluate(d=>d.open),false);
 assert.equal(await mobile.locator('.game-table.board-screen').count(),1);
 const squares=mobile.locator('.board .square');
 // First win: observer has chat open, sender never receives blocking popup.
 for(let i=0;i<5;i++)if(await squares.nth(i).isEnabled())await squares.nth(i).click();
 const log=desktop.getByRole('log');
 await log.getByText('Just got BINGO! (preview, self-reported)',{exact:true}).waitFor();
 await desktop.locator('.movie-chat-celebration-name').waitFor();
 assert.equal(await mobile.locator('.win-celebration[open]').count(),0);
 // A non-modal open chat still permits marking an unobscured board square.
 await desktop.locator('.board .square').nth(1).click();
 assert.equal(await desktop.locator('.board .square').nth(1).getAttribute('aria-pressed'),'true');
 await desktop.screenshot({path:'artifacts/movie-chat-celebration-desktop.png'});
 await desktop.getByRole('button',{name:'Close movie chat'}).click();
 // Re-mark the same line, then score an additional new line without stopping.
 await squares.nth(0).click();await squares.nth(0).click();
 for(let i=5;i<10;i++)await squares.nth(i).click();
 await desktop.locator('.movie-chat-celebration-pulse').waitFor();
 assert.equal(await desktop.locator('.movie-chat-dialog[open]').count(),0);
 await desktop.locator('.board .square').nth(0).click();
 assert.equal(await desktop.locator('.board .square').nth(0).getAttribute('aria-pressed'),'true');
 await desktop.getByRole('button',{name:/Movie Chat, .* unread messages/}).click();
 await log.getByText('Just got another BINGO! (preview, self-reported)',{exact:true}).waitFor();
 assert.equal(await log.getByText('Just got BINGO! (preview, self-reported)',{exact:true}).count(),1);
 // Reduced motion disables animations but preserves golden highlight.
 await desktop.emulateMedia({reducedMotion:'reduce'});
 const highlight=desktop.locator('.movie-chat-celebration-name').last();
 assert.equal(await highlight.evaluate(el=>getComputedStyle(el).animationName),'none');
 assert.equal(await highlight.locator('.movie-chat-cheese-burst').evaluate(el=>getComputedStyle(el).display),'none');
 // Additional lines, then final square completes multiple lines and blackout.
 for(let i=10;i<25;i++)if(await squares.nth(i).isEnabled())await squares.nth(i).click();
 await log.getByText(/Achieved a Cheesy Blackout!/).waitFor();
 assert.equal(await log.getByText(/Achieved a Cheesy Blackout!/).count(),1);
 await desktop.getByRole('button',{name:'Close movie chat'}).click();
 await mobile.waitForFunction(()=>JSON.parse(localStorage.getItem('romantiverse-v2')||'{}').marked?.length===25);
 const originalCard=await mobile.evaluate(()=>localStorage.getItem('romantiverse-v2'));
 // A newly opened history session must not animate historical messages.
 const historyPage=await play('Venice Kiss',900);
 await join(historyPage,'MovieFan');
 await historyPage.getByRole('log').getByText(/Achieved a Cheesy Blackout!/).waitFor();
 assert.equal(await historyPage.locator('.movie-chat-celebration-name').count(),0);
 assert.equal(await historyPage.locator('.movie-chat-celebration-pulse').count(),0);
 // Refresh and rejoin the sender; old lines must not be announced again.
 await mobile.evaluate(card=>localStorage.setItem('romantiverse-v2',card),originalCard);
 await mobile.goto(origin+'/',{waitUntil:'domcontentloaded'});
 const myCard=mobile.getByRole('button',{name:'My Card',exact:true});
 if(await myCard.isVisible()&&await myCard.isEnabled())await myCard.click();
 await mobile.locator('.game-table').waitFor();
 await join(mobile,'Jenny',true);
 await mobile.getByRole('button',{name:'Close movie chat'}).click();
 await mobile.locator('.board .square').nth(0).click();await mobile.locator('.board .square').nth(0).click();
 await desktop.locator('.movie-chat-toggle').click();
 await mobile.waitForTimeout(500);
 assert.equal(await log.getByText(/Achieved a Cheesy Blackout!/).count(),1);
 assert.equal(await squares.count(),25);
 assert.deepEqual(errors,[]);
 await writeFile('artifacts/movie-chat-preview-asset-paths.json',JSON.stringify([...localArt],null,2));
 console.log('Movie Chat preview: mobile, desktop, same-movie messages, unread, repeated lines, blackout, reduced motion, reload and non-blocking marking passed.');
}finally{await browser?.close();await new Promise(ok=>server.close(ok))}
