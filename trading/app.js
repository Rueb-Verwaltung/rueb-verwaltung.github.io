/* Trading – Oberfläche (C247). Zeigt genau eine Anweisung und führt das Tagebuch. Handelt nie selbst. */
"use strict";
(function () {
  const KURSE = "https://rueb-kurse.rueb-verwaltung.workers.dev/ndx";
  const $ = (id) => document.getElementById(id), esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[c]));
  const euro = (x) => x.toLocaleString("de-DE", { style: "currency", currency: "EUR" }), pkt = (x) => Math.round(x).toLocaleString("de-DE"), tagText = (d) => new Date(d + "T12:00").toLocaleDateString("de-DE", { day: "2-digit", month: "2-digit", year: "numeric" });
  const heute = () => new Date().toLocaleDateString("sv"), zahl = (id) => { const s = $(id).value.trim().replace(/\s/g, ""); return s === "" ? NaN : Number(s.includes(",") || /^\d{1,3}(\.\d{3})+$/.test(s) ? s.replace(/\./g, "").replace(",", ".") : s); };
  let D = null, L = null, kursFehler = "", arbeitet = false;
  function melden(t, f) { const m = $("meldung"); m.textContent = t; m.className = "meldung an" + (f ? " fehler" : ""); clearTimeout(melden.uhr); melden.uhr = setTimeout(() => { m.className = "meldung"; }, f ? 7000 : 2500); }

  async function kurse() {
    try {
      const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 20000);
      const r = await fetch(KURSE, { cache: "no-store", signal: ab.signal }).finally(() => clearTimeout(uhr));
      if (!r.ok) throw 0;
      const t = (await r.json()).tage; L = REGEL.lage(t); kursFehler = L ? "" : "Zu wenige Kurse erhalten.";
    } catch { L = null; kursFehler = "Kurse konnten nicht geladen werden."; }
  }
  const alt = () => !L || REGEL.zuAlt(L.tag, heute());

  function zeichnen() {
    const k = REGEL.konto(D), a = REGEL.anweisung(D, L, alt()), o = k.offen, erloesZeile = (t) => { const e = REGEL.ergebnis(t); return `<span class="${e > 0 ? "plus-zahl" : "minus-zahl"}">${e > 0 ? "+" : ""}${euro(e)}</span>`; };
    $("stand").textContent = D.echt ? "Echtes Geld" : "Probe";
    $("inhalt").innerHTML = `
    <section class="signal ${a.was}" aria-live="polite"><h2>${a.titel}</h2><p>${esc(a.grund)}</p>
      ${a.was === "kaufen" ? `<p class="gross">Einsatz ${euro(k.einsatz)}</p><p>Knock-out Call auf den Nasdaq 100, Hebel etwa ${D.hebel}. Kauf nach 16 Uhr, nur einmal.</p>${k.einsatz < 40 ? `<p>Achtung: ${euro(2 * REGEL.GEBUEHR)} Gebühren sind bei diesem Einsatz ${Math.round(200 * REGEL.GEBUEHR / Math.max(1, k.einsatz))} %.</p>` : ""}` : ""}
      ${kursFehler ? `<p>${esc(kursFehler)}</p>` : L ? `<p class="hinweis">Schluss ${tagText(L.tag)}: ${pkt(L.schluss)}. ${o ? `Verkaufen, wenn der nächste Schluss unter ${pkt(L.verkaufUnter)} liegt.` : a.was === "kaufen" ? "" : L.kaufAb ? `Kaufsignal, wenn der nächste Schluss über ${pkt(L.kaufAb)} liegt.` : "Am nächsten Handelstag ist kein Kaufsignal möglich."}</p>` : ""}
    </section>
    ${o ? `<div class="karte offen"><p><b>Offener Trade</b> seit ${tagText(o.auf)}, Einsatz ${euro(o.einsatz)}, Hebel ${esc(o.hebel)}</p></div>` : ""}
    <div class="zahlen"><div><b>${euro(k.kapital)}</b><span>Risikokapital</span></div><div><b>${euro(k.entnommen)}</b><span>Entnommen</span></div><div><b>${k.zu.length}${D.echt ? "" : " / " + REGEL.PROBE_ZIEL}</b><span>${D.echt ? "Trades" : "Probetrades"}</span></div><div><b>${k.zu.length ? Math.round(100 * k.gewinner / k.zu.length) + " %" : "–"}</b><span>Treffer</span></div></div>
    ${k.serie >= 3 ? `<p class="warnung">${k.serie} Verluste in Folge. Im Rückblick kamen bis zu 16 vor. Einsatz nicht erhöhen.</p>` : ""}
    <h3 class="gruppen-titel">Tagebuch</h3>
    ${k.zu.length ? `<ul class="liste karte">${[...k.zu].reverse().map((t) => `<li class="zeile"><span class="zeile-haupt"><span class="zeile-titel">${tagText(t.auf)} bis ${tagText(t.zu)}</span><span class="zeile-sub">Einsatz ${euro(t.einsatz)}, ${t.erloes > 0 ? "verkauft" : "Knock-out"}${t.entnahme ? `, ${euro(t.entnahme)} entnommen` : ""}</span></span>${erloesZeile(t)}</li>`).join("")}</ul>` : `<p class="leise">Noch keine abgeschlossenen Trades.</p>`}
    <details><summary>Die Regel und was sie im Rückblick brachte</summary><ol class="schritte">
      <li>Einmal am Tag nachsehen, nach US-Börsenschluss oder am nächsten Morgen.</li><li>Nur kaufen, wenn hier „Kaufen“ steht. Nur steigende Kurse, nie short.</li><li>Einsatz ${esc(D.einsatz)} % des Risikokapitals, nie mehr.</li><li>Halten, bis hier „Verkaufen“ steht oder der Knock-out kommt.</li><li>Von jedem Gewinn ${esc(D.entnahme)} % entnehmen und nicht mehr riskieren.</li><li>Bei ${esc(D.stopp)} % des Startkapitals ist Schluss.</li></ol>
      <p>Nur etwa jeder sechste Trade gewann (18 %), dafür deutlich mehr als der Einsatz. Bis zu 16 Verluste kamen in Folge.</p>
      <p>Rückrechnung mit Hebel 100 und 5 % Einsatz: In 29 von 48 Zwei-Jahres-Zeiträumen seit 2001 blieb ein Plus, in 19 ein Minus. Aus 1.000 € wurden im Mittel 1.102 €, im schlechtesten Fall 454 €, im besten 3.651 €. Mit 10 % Einsatz war das Konto über 26 Jahre praktisch leer.</p>
      <p>Nächtliche Knock-outs sind darin nicht enthalten. 2025 und 2026 rund um die Uhr gerechnet: 19 von 24 Trades ausgeknockt, am Ende 1.330 €, fast nur durch einen einzigen Gewinner. Das Signal ist eine feste Regel, keine verlässliche Gewinnvorhersage. Steuern sind nicht enthalten.</p></details>
    <button type="button" class="knopf" id="einst">Einstellungen</button>`;
    $("unten").hidden = false;
    $("unten").innerHTML = `<div class="knopf-reihe unten-reihe">${o ? `<button type="button" class="knopf gefahr" id="ko">Knock-out</button><button type="button" class="knopf primaer" id="zu">Verkauft</button>` : `<button type="button" class="knopf primaer" id="auf" ${a.was === "kaufen" ? "" : "disabled"}>Gekauft</button>`}</div>`;
    $("einst").onclick = einstellungen;
    if (o) { $("zu").onclick = () => schliessen(o, false); $("ko").onclick = () => schliessen(o, true); } else $("auf").onclick = () => kaufen(k);
  }

  function blatt(titel, felder, ok, tun) {
    const d = $("dlg");
    d.innerHTML = `<form class="blatt-form" novalidate><div class="blatt-titel"><h2 id="dlg-titel">${titel}</h2></div><div class="blatt-inhalt">${felder}<p class="grund" id="grund" role="alert"></p></div><div class="blatt-leiste"><button type="button" class="knopf" id="ab">Abbrechen</button><button type="submit" class="knopf primaer">${ok}</button></div></form>`;
    $("ab").onclick = () => d.close();
    d.querySelector("form").onsubmit = async (e) => {
      e.preventDefault(); if (arbeitet) return;
      let m; try { m = tun(); } catch (x) { $("grund").textContent = x.message; return; }
      arbeitet = true; const b = d.querySelector("[type=submit]"); b.disabled = true;
      try { D = await SPEICHER.aendern(m); d.close(); zeichnen(); melden("Gespeichert"); }
      catch (x) { $("grund").textContent = x.message; } finally { arbeitet = false; b.disabled = false; }
    };
    d.showModal();
  }
  const feld = (id, name, wert, art = 'type="text" inputmode="decimal"') => `<div class="feld"><label for="${id}">${name}</label><input id="${id}" ${art} value="${esc(wert)}" autocomplete="off"></div>`;
  const pruefe = (x, von, bis, name) => { if (!(x >= von && x <= bis)) throw new Error(`${name}: bitte eine Zahl von ${von.toLocaleString("de-DE")} bis ${bis.toLocaleString("de-DE")} eingeben.`); return x; };

  function kaufen(k) {
    const art = k.art, signal = L.tag;
    blatt("Gekauft", `<div class="feldgruppe">${feld("f-einsatz", "Einsatz in €", k.einsatz)}${feld("f-hebel", "Hebel", D.hebel)}</div><p class="hinweis">Höchstens ${euro(k.einsatz)} (${esc(D.einsatz)} % von ${euro(k.kapital)}).</p>`, "Speichern", () => {
      const einsatz = pruefe(zahl("f-einsatz"), 1, Math.max(1, k.einsatz), "Einsatz"), hebel = pruefe(zahl("f-hebel"), 1, 200, "Hebel"), id = crypto.randomUUID();
      return (d) => { if (d.trades.some((t) => t.id === id)) return; if (d.trades.some((t) => t.art === art && !t.zu)) throw new Error("Es ist schon ein Trade offen (anderes Gerät). Bitte neu laden."); d.trades.push({ id, art, auf: heute(), signal, einsatz, hebel, zu: null, erloes: null, entnahme: 0 }); };
    });
  }
  function schliessen(o, ko) {
    blatt(ko ? "Knock-out" : "Verkauft", ko ? `<p>Der Einsatz von ${euro(o.einsatz)} ist verloren. So eintragen?</p>` : `<div class="feldgruppe">${feld("f-erloes", "Erlös in €", "")}</div><p class="hinweis">Betrag aus der Abrechnung, vor Abzug der 1 € Gebühr. ${esc(D.entnahme)} % eines Gewinns werden als Entnahme gebucht.</p>`, "Speichern", () => {
      const erloes = ko ? 0 : pruefe(zahl("f-erloes"), 0.01, o.einsatz * 200, "Erlös");
      return (d) => { const t = d.trades.find((x) => x.id === o.id); if (!t) throw new Error("Der Trade wurde nicht gefunden. Bitte neu laden."); if (t.zu) throw new Error("Der Trade ist schon abgeschlossen (anderes Gerät). Bitte neu laden."); t.zu = heute(); t.erloes = erloes; t.entnahme = REGEL.entnahme(d, REGEL.ergebnis(t)); };
    });
  }
  function einstellungen() {
    if (REGEL.konto(D).offen) return melden("Erst den offenen Trade abschließen.", true);
    blatt("Einstellungen", `<div class="feldgruppe">${feld("f-start", "Startkapital in €", D.start)}${feld("f-proz", "Einsatz je Trade in %", D.einsatz)}${feld("f-hebel", "Hebel", D.hebel)}${feld("f-ent", "Entnahme je Gewinn in %", D.entnahme)}<div class="feld"><label for="f-echt">Echtes Geld statt Probe</label><input type="checkbox" id="f-echt" ${D.echt ? "checked" : ""}></div></div><p class="hinweis">Über 5 % Einsatz wächst das Risiko stark: Mit 10 % war das Konto im Rückblick praktisch leer. Probe und echtes Geld werden getrennt gezählt.</p>`, "Speichern", () => {
      const w = { start: pruefe(zahl("f-start"), 100, 1e6, "Startkapital"), einsatz: pruefe(zahl("f-proz"), 1, 10, "Einsatz"), hebel: pruefe(zahl("f-hebel"), 1, 200, "Hebel"), entnahme: pruefe(zahl("f-ent"), 0, 100, "Entnahme"), echt: $("f-echt").checked };
      return (d) => { Object.assign(d, w); };
    });
  }

  async function start() {
    try { const [s] = await Promise.all([SPEICHER.laden(), kurse()]); D = s.daten; zeichnen(); }
    catch (e) { D = null; $("unten").hidden = true; $("inhalt").innerHTML = `<div class="leer"><h2>Nicht geladen</h2><p>${esc(e.message)}</p>${e.art === "anmelden" ? '<a class="knopf primaer" href="/">Zur Startseite</a>' : '<button type="button" class="knopf primaer" id="nochmal">Noch einmal versuchen</button>'}</div>`; if ($("nochmal")) $("nochmal").onclick = start; }
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && !$("dlg").open && !arbeitet) start(); });
  start();
})();
