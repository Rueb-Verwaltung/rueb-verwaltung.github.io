// Erzeugt für jeden Schnellzugriff aus schnell.js: /s/<id>.webmanifest und Symbole (180, 192, 512 px).
// Aufruf: node tools/schnell-bauen.js   (braucht Playwright zum Zeichnen der Symbole)
const fs = require("fs"), path = require("path"), vm = require("vm");
const { chromium } = require("playwright");
const wurzel = path.join(__dirname, ".."), ziel = path.join(wurzel, "s");
const box = { window: {}, location: { search: "", pathname: "/" }, document: {}, history: {} };
vm.runInNewContext(fs.readFileSync(path.join(wurzel, "schnell.js"), "utf8"), box);
const LISTE = box.window.RB_SCHNELL;
const ZEICHEN = {
  einkauf: '<path d="M3 4h2.2l2.3 10.3a1 1 0 0 0 1 .8h8.8a1 1 0 0 0 1-.8L20.2 8H6.1"/><circle cx="9.5" cy="19" r="1.4"/><circle cx="16.5" cy="19" r="1.4"/>',
  aufgaben: '<rect x="3.5" y="3.5" width="17" height="17" rx="4"/><path d="M7.5 12.3l3.2 3.2 6-6.5"/>',
  kalender: '<rect x="3.5" y="5" width="17" height="15.5" rx="2.5"/><path d="M3.5 10h17M8 3v4M16 3v4M8 14h2M14 14h2M8 17h2"/>',
  sprechen: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21M9 21h6"/>',
  post: '<rect x="3" y="5.5" width="18" height="13.5" rx="2.5"/><path d="M3.8 7l8.2 6 8.2-6"/>',
  realcash: '<path d="M17.5 6.3a7 7 0 1 0 0 11.4M4 10.3h9M4 13.7h9"/>',
};
(async () => {
  fs.mkdirSync(ziel, { recursive: true });
  const b = await chromium.launch(), p = await b.newPage();
  for (const s of LISTE) {
    if (!ZEICHEN[s.id]) throw new Error("Kein Zeichen für " + s.id);
    const svg = (g) => `<svg xmlns="http://www.w3.org/2000/svg" width="${g}" height="${g}" viewBox="0 0 24 24"><rect width="24" height="24" fill="${s.farbe}"/>
      <g transform="translate(5.4 5.4) scale(0.55)" fill="none" stroke="#fff" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ZEICHEN[s.id]}</g></svg>`;
    for (const g of [180, 192, 512]) {
      await p.setViewportSize({ width: g, height: g });
      await p.setContent(`<body style="margin:0">${svg(g)}</body>`);
      await p.screenshot({ path: path.join(ziel, `${s.id}-${g}.png`), clip: { x: 0, y: 0, width: g, height: g } });
    }
    fs.writeFileSync(path.join(ziel, `${s.id}.webmanifest`), JSON.stringify({
      id: "/s/" + s.id, name: "Rüb " + s.name, short_name: s.name, description: s.zweck,
      start_url: s.url, scope: s.modul, display: "standalone", background_color: s.farbe, theme_color: "#0b0b0b", lang: "de",
      icons: [{ src: `/s/${s.id}-192.png`, sizes: "192x192", type: "image/png" }, { src: `/s/${s.id}-512.png`, sizes: "512x512", type: "image/png" },
        { src: `/s/${s.id}-512.png`, sizes: "512x512", type: "image/png", purpose: "maskable" }],
    }, null, 2) + "\n");
    console.log("gebaut:", s.id, s.url);
  }
  await b.close();
})();
