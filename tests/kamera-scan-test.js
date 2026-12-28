// Büro: Kamera-Scan – Ecken finden, entzerren, Kontrast, Texterkennung (deu), PDF mit Textebene, Regeln greifen.
// Braucht den Testserver auf Port 8780. Das Foto entsteht im Test (scanner-szenen.js: erfundene Rechnung auf Holztisch, schräg, mit Schatten und Rauschen);
// mit TESTFOTO=Pfad geht auch ein echtes Foto eines Rechnungsblatts mit denselben Werten.
const { chromium } = require("playwright");
(async () => {
  const b = await chromium.launch(); const p = await b.newPage({ viewport: { width: 420, height: 900 } });
  const fehler = []; p.on("pageerror", (e) => fehler.push(e.message));
  await p.goto("http://localhost:8780/scan-eingang/");
  await p.waitForFunction(() => window.KAMERA && window.REGELN);
  let foto;
  if (process.env.TESTFOTO) foto = require("fs").readFileSync(process.env.TESTFOTO).toString("base64");
  else { await p.addScriptTag({ path: require("path").join(__dirname, "scanner-szenen.js") }); foto = await p.evaluate(() => SZENEN.foto({ ...SZENEN.LISTE["gerade, Holz"] }).canvas.toDataURL("image/jpeg", 0.92).split(",")[1]); }
  const erg = await p.evaluate(async (b64) => {
    const K = window.KAMERA, t0 = performance.now();
    const bytes = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
    const c = await K.bildLaden(new File([bytes], "foto.jpg", { type: "image/jpeg" }));
    const { ecken, sicher } = K.eckenFinden(c);
    const gerade = K.verbessern(K.entzerren(c, ecken), "dokument");
    const t1 = performance.now();
    const o = await K.ocr(gerade);
    const t2 = performance.now();
    const orig = await K.originalSeite(new File([bytes], "foto.jpg", { type: "image/jpeg" }));
    const blob = await K.pdfBauen([{ jpeg: await K.jpegVon(gerade), w: gerade.width, h: gerade.height, woerter: o.woerter }, orig]);
    const pdfBytes = new Uint8Array(await blob.arrayBuffer()), suche = (h, n) => { outer: for (let i = 0; i < h.length - n.length; i++) { for (let j = 0; j < 64; j++) if (h[i + j] !== n[j]) continue outer; return true; } return false; };
    const pdfjs = await import("./vendor/pdfjs/pdf.min.mjs");
    pdfjs.GlobalWorkerOptions.workerSrc = new URL("vendor/pdfjs/pdf.worker.min.mjs", location.href).href;
    const doc = await pdfjs.getDocument({ data: new Uint8Array(await blob.arrayBuffer()) }).promise;
    const pdfText = (await (await doc.getPage(1)).getTextContent()).items.map((x) => x.str + (x.hasEOL ? "\n" : " ")).join("").replace(/[ \t]+/g, " ");
    const v = REGELN.vorschlag({ id: "k", name: "Kamera.pdf" }, { text: pdfText }, REGELN.lernen({ protokoll: [] }, {}), ["Finanzen/Rechnungen", "Steuer"]);
    const vorschau = document.createElement("canvas"); vorschau.width = gerade.width / 2; vorschau.height = gerade.height / 2;
    vorschau.getContext("2d").drawImage(gerade, 0, 0, vorschau.width, vorschau.height);
    return { ecken: ecken.map((e) => e.map(Math.round)), sicher, groesse: [gerade.width, gerade.height], ms: [Math.round(t1 - t0), Math.round(t2 - t1)],
      ocr: o.text.slice(0, 400), seiten: doc.numPages, originalGleich: orig.jpeg.length === bytes.length && suche(pdfBytes, bytes.subarray(0, 64)), schraeg: gerade.schraeg || 0, pdfKb: Math.round(blob.size / 1024), pdfText: pdfText.slice(0, 200), v, bild: vorschau.toDataURL("image/jpeg", 0.8) };
  }, foto);
  if (process.env.BILDER) require("fs").writeFileSync(require("path").join(process.env.BILDER, "kamera-ergebnis.jpg"), Buffer.from(erg.bild.split(",")[1], "base64")); delete erg.bild;
  console.log(JSON.stringify(erg, null, 1));
  const ok = erg.seiten === 2 && erg.originalGleich && erg.sicher && erg.v && erg.v.typ === "rechnung" && erg.v.todo && erg.v.todo.frist === "2026-12-24" && erg.v.betrag === 1234.56 && !fehler.length;
  console.log(ok ? "KAMERA-SCAN BESTANDEN" : "FEHLER " + fehler.join(" | "));
  await b.close(); process.exit(ok ? 0 : 1);
})().catch((e) => { console.log("FEHLER Abbruch", e.message); process.exit(1); });
