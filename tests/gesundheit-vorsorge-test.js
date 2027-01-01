// Routinen (C253), Vorsorge und Rauchfrei als Reiter im Modul Gesundheit, alte Adressen in Familie leiten um. Daten erfunden. Testserver auf 8780, dann: node tests/gesundheit-vorsorge-test.js
const { chromium, devices } = require('playwright');
(async () => { const b = await chromium.launch(); let gut = true;
 const fam = { version: 1, listen: [], routinen: [{ id: 'r', text: 'Spaziergang', wann: 'taeglich', zeit: 'morgen', person: 'Peter' }], vertraege: [], darlehen: [], zaehler: [], fristen: [], tagebuch: [], maengel: [], wiki: [], karten: [], angebote: [], gesundheit: [{ id: 'g', titel: 'Hautkrebs-Screening', art: 'Vorsorge', person: 'Peter', datum: '2026-01-10', naechste: '2027-01-20' }], rauchfrei: [] };
 const c = await b.newContext({ ...devices['Pixel 7'], locale: 'de-DE' });
 await c.route('https://graph.microsoft.com/**', (r) => { const u = decodeURIComponent(r.request().url()), j = (o, s = 200) => r.fulfill({ status: s, contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(o) }); if (r.request().method() === 'PUT') return j({ id: 'x', eTag: 'f' }); if (u.includes('familie-daten.json')) return u.includes('/content') ? j(fam) : j({ id: 'd', eTag: 'e', '@microsoft.graph.downloadUrl': 'https://dl.test/d' }); return j({ value: [] }, u.includes('children') ? 200 : 404); });
 await c.route('https://dl.test/d', (r) => r.fulfill({ contentType: 'application/json', headers: { 'access-control-allow-origin': '*' }, body: JSON.stringify(fam) }));
 await c.addInitScript(() => { for (const k of ['fa', 'rb']) localStorage.setItem(k + '.token', JSON.stringify({ access: 'x', refresh: 'y', ablauf: Date.now() + 3600e3 })); localStorage.setItem('rb.person', '"Peter"'); });
 const p = await c.newPage(); p.on('pageerror', (e) => { if (!/ViewTransition|localStorage/.test(e.message)) { gut = false; console.log('FEHLER', e.message); } }); const B = 'http://localhost:8780/';
 const ok = (n, x) => { console.log(x ? 'OK  ' : 'FEHL', n, x ? '' : p.url()); if (!x) gut = false; };
 const nav = () => p.evaluate(() => [...document.querySelectorAll('.nav a')].map((a) => { const r = a.getBoundingClientRect(); return [a.innerText.trim(), Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height), a.getAttribute('aria-current') === 'page']; }));
 await p.goto(B + 'gesundheit/'); await p.waitForTimeout(700); const n1 = await nav();
 await p.click('.nav a:nth-child(4)'); await p.waitForURL('**/gesundheit/vorsorge/'); await p.waitForTimeout(1200); const n2 = await nav();
 ok('Reiter an gleicher Stelle', JSON.stringify(n1.map((x) => x.slice(0, 5))) === JSON.stringify(n2.map((x) => x.slice(0, 5)))); ok('Vorsorge aktiv, Eintrag da', n2[3][5] && (await p.innerText('main')).includes('Hautkrebs'));
 await p.click('.plus'); ok('Neuer Eintrag', (await p.innerText('#dlg')).includes('Neu: Gesundheit')); await p.click('#dlg [data-zu]'); await p.waitForTimeout(300);
 await p.click('.nav a:nth-child(5)'); await p.waitForTimeout(500); ok('Rauchfrei', p.url().endsWith('#rauchfrei') && (await p.innerText('main')).includes('Rauchfrei-Begleiter'));
 await p.click('.nav a:nth-child(1)'); await p.waitForTimeout(500); ok('Routinen: Reiter aktiv, Eintrag da, offene gezählt', (await nav())[0][5] && (await p.innerText('main')).includes('Spaziergang') && (await p.innerText('#stand')).includes('1 Routinen offen'));
 await p.click('[data-routine="r"]'); await p.waitForTimeout(500); ok('Routine abgehakt', (await p.innerText('main')).includes('1 von 1 erledigt'));
 await p.click('.plus'); ok('Neue Routine', (await p.innerText('#dlg')).includes('Neue Routine')); await p.click('#dlg [data-zu]'); await p.waitForTimeout(300);
 ok('Kraft heißt Training', (await p.innerText('.nav')).includes('Training') && !(await p.innerText('.nav')).includes('Kraft'));
 await p.click('.nav a:nth-child(3)'); await p.waitForURL('**/gesundheit/#laufen'); await p.waitForTimeout(500); ok('Reiter Laufen', (await nav())[2][5]);
 await p.goBack(); await p.waitForTimeout(1500); ok('Zurück führt ins Hauptmenü, nicht noch einmal zur Vorsorge', new URL(p.url()).pathname === '/');
 for (const [h, z] of [['#gesundheit', '/gesundheit/vorsorge/'], ['#gesundheit/rauchfrei', '/gesundheit/vorsorge/#rauchfrei'], ['#routinen', '/gesundheit/vorsorge/#routinen']]) { await p.goto('about:blank'); await p.goto(B + 'familie/' + h); await p.waitForTimeout(900); ok('Alter Link ' + h, p.url().endsWith(z)); }
 await p.goto(B + 'familie/'); await p.waitForTimeout(1000); ok('Familie ohne Gesundheit, Routinen und Haus', !/Gesundheit|Routinen|Haus/.test(await p.innerText('.nav')) && (await nav()).length === 3);
 await p.goto('about:blank'); await p.goto(B + 'familie/#haus'); await p.waitForTimeout(900); ok('Alter Link Haus zeigt Wiki, ohne Briefe an Mieter (C254)', (await p.innerText('#titel')) === 'Wiki' && !(await p.innerText('main')).includes('Briefe an Mieter'));
 if (process.env.BILDER) await p.screenshot({ path: process.env.BILDER + '/wiki.png' });
 await p.goto(B + 'familie/'); await p.waitForTimeout(900);
 await p.evaluate(() => { location.hash = '#gesundheit/rauchfrei'; }); await p.waitForTimeout(900); ok('Wechsel in offener Familie', p.url().endsWith('/vorsorge/#rauchfrei'));
 await p.goto(B + 'familie/'); await p.waitForTimeout(800); await p.evaluate(() => { location.hash = '#routinen'; }); await p.waitForTimeout(900); ok('Routinen aus offener Familie', p.url().endsWith('/vorsorge/#routinen'));
 if (process.env.BILDER) { await p.screenshot({ path: process.env.BILDER + '/routinen.png' }); await p.goto(B + 'familie/'); await p.waitForTimeout(900); await p.screenshot({ path: process.env.BILDER + '/familie.png' }); }
 await b.close(); console.log(gut ? 'ALLES OK' : 'FEHLER'); process.exit(gut ? 0 : 1); })();
