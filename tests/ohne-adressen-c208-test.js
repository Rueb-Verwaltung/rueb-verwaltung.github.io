// C208: Jedes Modul muss ganz ohne die alten Download-Adressen von OneDrive auskommen (so wie nach dem 01.04.2027).
// Startet vorhandene Tests mit graph-strom.js und OHNE_ALT=1: Die nachgestellten Antworten enthalten keine solche Adresse mehr,
// geladen werden kann nur noch über /items/{id}/contentStream und /thumbnails/…/content. Ein Abruf einer alten Adresse ist ein Fehler.
// Nicht dabei sind Tests, die gerade die alten Adressen prüfen (Ablauf, Link statt Laden): medien, pause-c202, musik-cover-c202, original-c205, aufgabe-ergaenzen-c204 (alte App-Fassung).
// Vorladen (C203) ohne alte Adressen prüft laden-c208-test.js mit echtem Service Worker, vorladen-c203 rechnet mit den Adressen.
// Start: Testserver auf 8780, dann node tests/ohne-adressen-c208-test.js (ALLE=1: alle übrigen Tests, dauert)
const { execFile } = require('child_process'), fs = require('fs'), path = require('path'), hier = __dirname;
const JE_MODUL = { Startseite: 'ausbau-aktuell-c197', Chat: 'chat-c96', 'Chat, Medien': 'chat-medien-c168', Musik: 'musik', Medien: 'medien-module', Erinnerungen: 'erinnerungen', Familie: 'familie-c23', 'Passwörter': 'passwoerter-c172', Kalender: 'kalender-c21', 'Kalender, Unterlagen': 'unterlagen-c207', 'Kalender, Excel': 'excel-rueckweg', 'Büro': 'buero-anzeige-c148', 'Büro, Regeln': 'regeln', 'Real Cash': 'realcash-c45', Sprachbefehl: 'sprache-befehle', 'Excel-Register': 'excel-inhalt' };
const liste = process.env.ALLE ? Object.fromEntries(fs.readdirSync(hier).filter((f) => /-test\.js$/.test(f) && !/c208|^medien-test|pause-c202|musik-cover|original-c205|vorladen|aufgabe-ergaenzen/.test(f)).map((f) => [f, f.replace('-test.js', '')])) : JE_MODUL;
(async () => {
  let ok = true; const offen = Object.entries(liste);
  const einer = async () => { for (let e; (e = offen.shift());) await new Promise((f) => execFile(process.execPath, ['-r', path.join(hier, 'graph-strom.js'), path.join(hier, e[1] + '-test.js')], { env: { ...process.env, OHNE_ALT: '1' }, timeout: 240000, maxBuffer: 1e8 }, (fehler, aus) => {
    const z = /HINW neuer Weg: (\d+) Abrufe, alte Adressen: (\d+)/.exec(aus) || [], gut = !fehler && !/^FEHL/m.test(aus) && z[2] === '0' && (process.env.ALLE || +z[1] > 0);
    console.log(`${gut ? 'OK   ' : 'FEHL '}${e[0]}: ohne alte Adressen, ${z[1] ?? '?'} Abrufe auf dem neuen Weg`); if (!gut) { ok = false; console.log('     ', z[0], (aus.match(/^FEHL.*$/gm) || [aus.slice(-300)]).slice(0, 5).join(' | ')); } f(); })); };
  await Promise.all([einer(), einer(), einer()]);
  console.log(ok ? 'OHNE ALTE ADRESSEN: BESTANDEN' : 'OHNE ALTE ADRESSEN: FEHLER'); process.exit(ok ? 0 : 1);
})();
