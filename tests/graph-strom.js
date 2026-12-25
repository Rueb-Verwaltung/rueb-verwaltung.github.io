// C208: Ergänzt die nachgestellten OneDrive-Antworten der Tests um den neuen Weg. Jeder Test beschreibt wie bisher nur Adressen
// (@microsoft.graph.downloadUrl, Vorschaubilder); daraus entstehen hier /items/{id}/contentStream und /thumbnails/0/{größe}/content.
//   require('./graph-strom.js')                         im Test, vor chromium.launch()
//   OHNE_ALT=1 node -r ./tests/graph-strom.js <Test>    alte Adressen gibt es gar nicht mehr, so wie nach dem 01.04.2027
// Verlangt eine Seite trotzdem eine alte Adresse, steht das in globalThis.ALTE_ABRUFE und am Ende in der Ausgabe.
const { chromium } = require('playwright'), OHNE = !!process.env.OHNE_ALT, DL = '@microsoft.graph.downloadUrl', CORS = { 'access-control-allow-origin': '*', 'access-control-expose-headers': '*' };
const alt = (globalThis.ALTE_ABRUFE ||= []), gezaehlt = (globalThis.NEUE_ABRUFE ||= []);
if (OHNE) process.on('exit', () => console.log(`HINW neuer Weg: ${gezaehlt.length} Abrufe, alte Adressen: ${alt.length}${alt.length ? ' ' + alt.slice(0, 5).join(' ') : ''}`));
const passt = (m, u) => (typeof m === 'function' ? m(new URL(u)) : m instanceof RegExp ? m.test(u) : new RegExp('^' + m.replace(/[.+^${}()|[\]\\?]/g, '\\$&').replace(/\*\*/g, '§').replace(/\*/g, '[^/]*').replace(/§/g, '.*') + '$').test(u));
const istGraph = (u) => u.startsWith('https://graph.microsoft.com/');
function erweitern(ctx) {
  if (ctx.__strom) return; ctx.__strom = true; const wege = [], adr = new Map(), bilder = new Map(); let nr = 0;
  // Antwort eines Test-Handlers auf eine gedachte Anfrage einsammeln
  const fragen = (h, url, route) => new Promise((ok) => {
    const q = route.request(), req = new Proxy(q, { get: (z, k) => (k === 'url' ? () => url : k === 'method' ? () => 'GET' : k === 'headers' ? () => { const x = { ...q.headers() }; if (!istGraph(url)) delete x.authorization; return x; } : typeof z[k] === 'function' ? z[k].bind(z) : z[k]) });
    const r = { request: () => req, fulfill: async (o) => ok(o), abort: async () => ok(null), continue: async () => ok(null), fallback: async () => ok(null) };
    Promise.resolve(h(r, req)).catch(() => ok(null));
  });
  const merken = (x) => {
    if (!x || typeof x !== 'object') return; if (Array.isArray(x)) return x.forEach(merken);
    if (x[DL]) { x.id ||= 'auto' + ++nr; adr.set(String(x.id), x[DL]); if (OHNE) delete x[DL]; }
    if (x.id && Array.isArray(x.thumbnails)) { const t = x.thumbnails[0] || {}; bilder.set(String(x.id), Object.fromEntries(Object.entries(t).map(([k, v]) => [k, v?.url]))); if (OHNE) for (const v of Object.values(t)) if (v && typeof v === 'object') delete v.url; }
    for (const [k, v] of Object.entries(x)) if (k !== 'thumbnails' && v && typeof v === 'object') merken(v);
  };
  const lesen = (o) => { try { return JSON.parse(o.json !== undefined ? JSON.stringify(o.json) : String(o.body)); } catch { return null; } };
  async function ausliefern(url, route) {
    gezaehlt.push(url); const w = wege.filter((x) => passt(x.m, url)).at(-1);
    if (w) { const o = await fragen(w.h, url, route); return o ? route.fulfill({ ...o, headers: { ...o.headers, ...CORS } }).catch(() => {}) : route.abort().catch(() => {}); }
    if (url.startsWith('data:')) { const r = await fetch(url); return route.fulfill({ status: 200, headers: CORS, contentType: r.headers.get('content-type'), body: Buffer.from(await r.arrayBuffer()) }).catch(() => {}); }
    // Eigener Server des Tests: weiterleiten, damit Tempo, Abbruch und Teilabruf echt bleiben
    return route.fulfill({ status: 302, headers: { ...CORS, location: url } }).catch(() => {});
  }
  const huelle = (h) => async (route, req) => {
    const roh = route.request().url(); if (!istGraph(roh)) { if (/^https?:\/\/(dl\.|test\.sharepoint)/.test(roh)) alt.push(roh); return h(route, req); }
    const u = roh, basis = u.replace(/\/(contentStream|thumbnails\/.*)$/, ''), id = decodeURIComponent((/\/items\/([^/?]+)\//.exec(u) || [])[1] || '');
    if (/\/contentStream$/.test(u)) {
      for (const frage of ['', '?select=id,' + DL]) if (!adr.has(id)) { const o = await fragen(h, basis + frage, route), j = o && (o.status || 200) < 400 && lesen(o); if (j) { if (j[DL]) j.id = id; merken(j); } }
      if (adr.has(id)) return ausliefern(adr.get(id), route);
      const kennt = await fragen(h, u, route); if (kennt && (kennt.status || 200) < 400) { gezaehlt.push(basis); return route.fulfill(kennt); }   // Test beschreibt den neuen Weg selbst
      const o = await fragen(h, basis + '/content', route); if (o) gezaehlt.push(basis); return o ? route.fulfill(o) : route.abort();
    }
    const t = /\/thumbnails\/0\/(\w+)\/content$/.exec(u); if (t) {
      const o = await fragen(h, u.replace(/\/content$/, ''), route), j = o && (o.status || 200) < 400 && lesen(o), url = j?.url || j?.value?.[0]?.[t[1]]?.url || bilder.get(id)?.[t[1]];
      return url ? ausliefern(url, route) : route.fulfill({ status: 404, headers: CORS, contentType: 'application/json', body: '{}' });
    }
    const mitMerken = new Proxy(route, { get: (z, k) => (k === 'fulfill' ? (o = {}) => { const j = lesen(o); if (j && typeof j === 'object') { const vor = JSON.stringify(j); merken(j); if (JSON.stringify(j) !== vor) { const { json, ...rest } = o; o = { ...rest, contentType: 'application/json', body: JSON.stringify(j) }; } } return z.fulfill(o); } : typeof z[k] === 'function' ? z[k].bind(z) : z[k]) });
    return h(mitMerken, req);
  };
  const an = (x) => { const r = x.route.bind(x); x.route = (m, h, o) => { wege.push({ m, h }); return r(m, huelle(h), o); }; return x; };
  an(ctx); const neu = ctx.newPage.bind(ctx); ctx.newPage = async () => an(await neu());
}
const start = chromium.launch.bind(chromium);
if (!chromium.__strom) { chromium.__strom = true; chromium.launch = async (...a) => {
  const b = await start(...a), c = b.newContext.bind(b); b.newContext = async (...x) => { const k = await c(...x); erweitern(k); return k; };
  b.newPage = async (...x) => { const k = await b.newContext(...x), p = await k.newPage(); p.on('close', () => k.close().catch(() => {})); return p; }; return b;
}; }
