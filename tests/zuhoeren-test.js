// C117: Sprachbefehl zeigt unübersehbar, ob das Gerät zuhört – und sagt klar, wenn das Mikrofon nicht startet.
// Start: Testserver auf 8780, dann node tests/zuhoeren-test.js
const { chromium } = require('playwright');

(async () => {
  const b = await chromium.launch(); let ok = true;
  const pruef = (n, bed, info) => { console.log((bed ? 'OK   ' : 'FEHL ') + n); if (!bed) { ok = false; if (info !== undefined) console.log('     ', JSON.stringify(info)); } };
  const ctx = await b.newContext({ viewport: { width: 390, height: 844 } });
  await ctx.route('https://graph.microsoft.com/**', (r) => r.fulfill({ status: 404, contentType: 'application/json', body: '{}' }));
  await ctx.addInitScript(() => {
    localStorage.setItem('rb.starthilfeFertig', 'true');
    // Modus über window.__modus: 'normal' (startet, hört, Ergebnis), 'stumm' (Mikrofon startet nie), 'belegt' (Fehler audio-capture)
    const SRmock = class {
      start() {
        const m = window.__modus || 'normal';
        if (m === 'stumm') return;
        if (m === 'belegt') { setTimeout(() => { this.onerror && this.onerror({ error: 'audio-capture' }); this.onend && this.onend(); }, 100); return; }
        setTimeout(() => { this.onstart && this.onstart(); this.onaudiostart && this.onaudiostart(); }, 100);
        setTimeout(() => { this.onspeechstart && this.onspeechstart(); }, 600);
        setTimeout(() => { const r = [[{ transcript: 'Was steht heute an' }]]; r[0].isFinal = true; this.onresult && this.onresult({ results: r }); this.onend && this.onend(); }, 1400);
      }
      abort() {} stop() {}
    };
    for (const n of ['webkitSpeechRecognition', 'SpeechRecognition']) Object.defineProperty(window, n, { configurable: true, writable: true, value: SRmock });
  });
  const p = await ctx.newPage(); const errs = []; p.on('pageerror', (e) => errs.push(e.message));
  await p.goto('http://localhost:8780/'); await p.waitForTimeout(1200);
  const ohr = async () => ({ z: await p.getAttribute('#rb-sprache .rb-ohr', 'data-z'), t: (await p.innerText('#rb-sprache .rb-ohr')).replace(/\s+/g, ' ') });

  await p.click('#rb-mikro'); await p.waitForTimeout(40);
  let o = await ohr();
  pruef('Erst „Mikrofon startet“, noch nicht „höre zu“', o.z === 'start' && /Mikrofon startet/.test(o.t), o);
  await p.waitForTimeout(250); o = await ohr();
  pruef('Läuft das Mikrofon: rot „Ich höre zu – jetzt sprechen“', o.z === 'an' && /Ich höre zu/.test(o.t), o);
  pruef('Mikrofon-Knopf leuchtet mit', await p.evaluate(() => document.getElementById('rb-mikro').classList.contains('rb-an')));
  const farbe = await p.evaluate(() => getComputedStyle(document.querySelector('#rb-sprache .rb-ohr')).backgroundColor);
  pruef('Anzeige farbig hervorgehoben', farbe === 'rgb(229, 72, 77)', farbe);
  if (process.env.SHOT) await p.screenshot({ path: process.env.SHOT });
  await p.waitForTimeout(500); o = await ohr();
  pruef('Beim Sprechen „Höre Sie …“', o.z === 'spricht', o);
  await p.waitForTimeout(900); o = await ohr();
  pruef('Danach eindeutig „Mikrofon aus“', o.z === 'aus' && /Mikrofon aus/.test(o.t), o);
  pruef('Gehörtes steht im Feld', (await p.inputValue('#rb-text')) === 'Was steht heute an');
  pruef('Knopf leuchtet nicht mehr', !(await p.evaluate(() => document.getElementById('rb-mikro').classList.contains('rb-an'))));

  // Mikrofon startet nicht (z. B. Telefonat belegt es)
  await p.evaluate(() => { window.__modus = 'stumm'; }); await p.click('#rb-nochmal'); await p.waitForTimeout(3300); o = await ohr();
  pruef('Startet nicht → nach 3 s klarer Hinweis (Telefonat?)', o.z === 'fehler' && /belegt/.test(o.t) && /Telefonat/.test(o.t), o);
  // Fehler vom Browser
  await p.evaluate(() => { window.__modus = 'belegt'; }); await p.click('#rb-nochmal'); await p.waitForTimeout(400); o = await ohr();
  pruef('Fehler „audio-capture“ wird verständlich gemeldet', o.z === 'fehler' && /Mikrofon belegt/.test(o.t), o);
  // Knopf „Diktieren“ an Textfeldern (alle Module)
  await p.evaluate(() => { window.__modus = 'normal'; }); await p.click('#rb-sprache .rb-diktat'); await p.waitForTimeout(40);
  pruef('Diktieren: erst „Mikrofon startet …“', /Mikrofon startet/.test(await p.innerText('#rb-sprache .rb-diktat')));
  await p.waitForTimeout(300);
  pruef('Diktieren: dann rot „Ich höre zu – sprechen“', /Ich höre zu/.test(await p.innerText('#rb-sprache .rb-diktat')) && await p.evaluate(() => document.querySelector('#rb-sprache .rb-diktat').classList.contains('an')));
  await p.waitForTimeout(1300);
  pruef('Diktieren: danach wieder „Diktieren“', (await p.innerText('#rb-sprache .rb-diktat')).trim() === 'Diktieren');
  await p.evaluate(() => { window.__modus = 'stumm'; }); await p.click('#rb-sprache .rb-diktat'); await p.waitForTimeout(3300);
  pruef('Diktieren: Mikrofon startet nicht → „belegt – Telefonat?“', /belegt/.test(await p.innerText('#rb-sprache .rb-diktat')));
  pruef('Keine Fehler', errs.length === 0, errs);
  await b.close(); console.log(ok ? 'ZUHOEREN: alles OK' : 'ZUHOEREN: FEHLER'); process.exit(ok ? 0 : 1);
})();
