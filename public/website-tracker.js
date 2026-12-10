(() => {
  const host = {'cheeselouisepod.com':'website','www.cheeselouisepod.com':'website','bingo.cheeselouisepod.com':'bingo'}[location.hostname];
  if (!host) return;
  const endpoint = 'https://wgvsnmukiaobcbyqhkkt.supabase.co/rest/v1/rpc/';
  async function send(path, body) {
    const response = await fetch(endpoint + path, {
      method:'POST', credentials:'omit', keepalive:true,
      headers:{apikey:'sb_publishable_3xcqfNu-mJPuDWivmlBXug_3Tw60QoM','Content-Type':'application/json'},
      body:JSON.stringify(body)
    });
    if (!response.ok) throw new Error('Request failed');
  }

  window.clSubmitTrope = (trope, movie) => send('submit_website_trope', {p_trope:trope,p_movie:movie});
  // A host can opt this browser out across both public subdomains.
  // Keep submissions working, even when analytics are disabled.
  const trackingParams = new URLSearchParams(location.search);
  const requestedTracking = trackingParams.get('cl_tracking');
  const trackingKey = 'cl_internal_traffic';
  function trackingCookie() {
    return document.cookie.split('; ').some(row => row === trackingKey + '=1');
  }
  function trackingLocal() {
    try { return localStorage.getItem(trackingKey) === '1'; } catch { return false; }
  }
  if (requestedTracking === 'internal' || requestedTracking === 'public') {
    const exclude = requestedTracking === 'internal';
    document.cookie = trackingKey + '=' + (exclude ? '1' : '') +
      '; Domain=cheeselouisepod.com; Path=/; Secure; SameSite=Lax; Max-Age=' + (exclude ? 365 * 86400 : 0);
    try {
      if (exclude && !trackingCookie()) localStorage.setItem(trackingKey, '1');
      else localStorage.removeItem(trackingKey);
    } catch {}
    const url = new URL(location.href);
    url.searchParams.delete('cl_tracking');
    history.replaceState(history.state, '', url.pathname + url.search + url.hash);
    const status = document.createElement('p');
    status.setAttribute('role', 'status');
    status.style.cssText = 'position:fixed;bottom:12px;left:12px;right:12px;z-index:2147483647;padding:12px;background:#193f35;color:white;border-radius:8px;font:14px system-ui;box-shadow:0 2px 8px #0004';
    const excluded = trackingCookie() || trackingLocal();
    status.textContent = excluded
      ? 'Internal mode: this browser is excluded from Cheese Louise analytics.'
      : exclude ? 'Could not save internal mode. Check browser storage settings.' : 'Internal mode is off for this site.';
    const close = document.createElement('button');
    close.type = 'button'; close.textContent = 'Dismiss';
    close.style.cssText = 'margin-left:12px;color:#193f35;background:white;border:0;padding:6px;border-radius:4px';
    close.addEventListener('click', () => status.remove());
    status.append(' ', close);
    document.body.append(status);
  }
  if (trackingCookie() || trackingLocal()) return;
  // Ignore obvious declared crawlers; this is not comprehensive bot detection.
  if (/bot\b|crawler|spider|slurp|facebookexternalhit|preview/i.test(navigator.userAgent || '')) return;

  if (navigator.globalPrivacyControl || navigator.doNotTrack === '1') return;

  function cookie(name) {
    return document.cookie.split('; ').find(row => row.startsWith(name + '='))?.slice(name.length + 1);
  }
  function save(name, value, age) {
    document.cookie = name + '=' + value + '; Domain=cheeselouisepod.com; Path=/; Secure; SameSite=Lax; Max-Age=' + age;
  }
  const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i;
  const visitor = uuid.test(cookie('cl_visit')) ? cookie('cl_visit') : crypto.randomUUID();
  const params = new URLSearchParams(location.search);
  const clean = (value, limit) => (value || '').trim().replace(/[^a-zA-Z0-9_. -]/g,'').slice(0, limit);
  let referrer = '';
  try {referrer = new URL(document.referrer).hostname;} catch {}
  if (referrer === 'cheeselouisepod.com' || referrer.endsWith('.cheeselouisepod.com')) referrer = '';
  const source = clean(params.get('utm_source'),80) || referrer.slice(0,80) || 'direct';
  const campaign = clean(params.get('utm_campaign'),100);
  let session = uuid.test(cookie('cl_session')) ? cookie('cl_session') : crypto.randomUUID();
  let lastEvent = Date.now();
  save('cl_visit', visitor, 90*86400);
  function track(event) {
    if (Date.now() - lastEvent >= 1800000) session = uuid.test(cookie('cl_session')) ? cookie('cl_session') : crypto.randomUUID();
    lastEvent = Date.now();
    save('cl_session', session, 1800);
    send('record_website_event', {
      p_id:crypto.randomUUID(),p_visitor:visitor,p_session:session,p_host:host,
      p_event:event,p_source:source,p_campaign:campaign
    }).catch(() => {});
  }
  window.clWebsiteTrack = track;
  track('page_view');
  for (const type of ['click','auxclick']) document.addEventListener(type, event => {
    if ((type==='click'||event.button===1) && event.target.closest?.('a[data-episode-link]')) track('episode_link_clicked');
  });
})();
