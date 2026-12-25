/* Passwörter – Tresor: verschlüsselte Datei im KeePass-Format (KDBX 4, AES-256, Argon2id) im eigenen OneDrive.
   Verschlüsselt wird nur auf dem Gerät. OneDrive bekommt ausschließlich die verschlüsselte Datei.
   Hauptpasswort und entschlüsselte Daten liegen nur im Arbeitsspeicher, nie im Gerätespeicher, nie im Protokoll.
   Keine eigene Kryptografie: Format aus kdbxweb, Argon2 aus hash-wasm (lib/LIESMICH.md). */
"use strict";
window.TRESOR = (function () {
  const K = window.kdbxweb;
  const ORDNERPFAD = "Rüb-Verwaltung App/Passwörter", DATEI = ORDNERPFAD + "/Familie.kdbx", SICHERUNG = ORDNERPFAD + "/Sicherung";
  const CLIENT = "d6c8954f-e242-407e-a7d3-45919bc259c7", TENANT = "6340eda6-50c9-41ee-97fc-6651dae5e2a6";
  const LAUFWERK = "https://graph.microsoft.com/v1.0/me/drive";
  // Argon2id: 64 MB Speicher, 4 Durchläufe, 2 Bahnen (über der OWASP-Mindestempfehlung, läuft auch auf älteren Handys)
  const ARGON = { M: 64 * 1024 * 1024, I: 4, P: 2 };
  const BEREICHE = ["Banken", "Behörden", "Einkauf", "Haus und Vermietung", "Technik"];
  const VERLAUF = 50;   // so viele frühere Fassungen je Eintrag
  const fehler = (text, art) => Object.assign(new Error(text), { art });

  // Zeitlimit wie ein Netzfehler behandeln, damit nichts endlos hängt
  async function netz(adresse, opt = {}) {
    const ab = new AbortController(), uhr = setTimeout(() => ab.abort(), 30000);
    try { return await fetch(adresse, { ...opt, signal: ab.signal }); }
    catch { throw new TypeError("Keine Verbindung."); }
    finally { clearTimeout(uhr); }
  }

  let geraetFehler = false;   // Argon2 selbst gescheitert (z. B. zu wenig Speicher): Die Datei ist dann nicht schuld
  K.CryptoEngine.setArgon2Impl(async (passwort, salz, speicherKiB, durchlaeufe, laenge, bahnen, typ, version) => {
    if (version !== 0x13) throw fehler("Diese Argon2-Fassung wird nicht unterstützt.");
    const f = typ === K.CryptoEngine.Argon2TypeArgon2id ? hashwasm.argon2id : hashwasm.argon2d;
    let erg;
    try { erg = await f({ password: new Uint8Array(passwort), salt: new Uint8Array(salz), memorySize: speicherKiB, iterations: durchlaeufe, hashLength: laenge, parallelism: bahnen, outputType: "binary" }); }
    catch (e) { geraetFehler = true; throw e; }
    return erg.buffer.slice(erg.byteOffset, erg.byteOffset + erg.byteLength);
  });

  /* ---------- Anmeldung: nutzt die vorhandene Anmeldung der Rüb-App, Zugriffstoken nur im Arbeitsspeicher ---------- */
  let TOKEN = null;
  function anmeldungen() {
    return ["rb.", "ka.", "se.", "fa.", "rc."].map((p) => { try { return JSON.parse(localStorage.getItem(p + "token")); } catch { return null; } })
      .filter((t) => t && t.refresh).sort((a, b) => (b.ablauf || 0) - (a.ablauf || 0)).map((t) => t.refresh);
  }
  async function token() {
    if (TOKEN && Date.now() < TOKEN.ablauf) return TOKEN.access;
    for (const refresh of [...new Set(anmeldungen())]) {
      const res = await netz(`https://login.microsoftonline.com/${TENANT}/oauth2/v2.0/token`, { method: "POST", headers: { "Content-Type": "application/x-www-form-urlencoded" },
        body: new URLSearchParams({ client_id: CLIENT, scope: "openid profile offline_access Files.ReadWrite", grant_type: "refresh_token", refresh_token: refresh }) });
      const j = await res.json().catch(() => ({}));
      if (res.ok && j.access_token) { TOKEN = { access: j.access_token, ablauf: Date.now() + (j.expires_in - 60) * 1000 }; return TOKEN.access; }
      if (res.status >= 500 || res.status === 429) throw new TypeError("Microsoft antwortet gerade nicht.");
    }
    throw fehler("Bitte zuerst auf der Startseite anmelden.", "anmelden");
  }

  /* ---------- OneDrive ---------- */
  const url = (p) => `${LAUFWERK}/root:/${ORDNER.pfad(p).split("/").filter(Boolean).map(encodeURIComponent).join("/")}`;
  async function ruf(adresse, { method = "GET", body, headers = {} } = {}) {
    const res = await netz(adresse, { method, body, cache: "no-store", headers: { Authorization: "Bearer " + await token(), ...headers } });
    if (res.status === 404) return null;
    if (res.status === 401) { TOKEN = null; throw fehler("Bitte zuerst auf der Startseite anmelden.", "anmelden"); }
    if (res.status === 412) throw fehler("Inzwischen geändert.", "konflikt");
    if (res.status === 409) throw fehler("Gibt es schon.", "vorhanden");
    if (!res.ok) throw fehler(`OneDrive-Fehler (${res.status})`, res.status >= 500 ? "server" : "");
    return res.json();
  }
  // Der App-Ordner muss sicher gefunden sein; sonst entstünde bei einer Störung ein zweiter, leerer Tresor
  async function ortKlar() {
    await ORDNER.klaeren(await token());
    if (!ORDNER.stand().neu) throw fehler("Der App-Ordner im OneDrive wurde nicht gefunden. Es wurde nichts geändert.");
  }
  async function ordnerSicher(p) {
    if (await ruf(`${url(p)}?$select=id`)) return;
    const teile = p.split("/"), name = teile.pop(), eltern = teile.join("/");
    if (eltern !== "Rüb-Verwaltung App") await ordnerSicher(eltern);
    try { await ruf(`${url(eltern)}:/children`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name, folder: {}, "@microsoft.graph.conflictBehavior": "fail" }) }); }
    catch (e) { if (e.art !== "vorhanden") throw e; }
  }
  async function holen() {
    await ortKlar();
    const m = await ruf(`${url(DATEI)}?select=id,eTag,@microsoft.graph.downloadUrl`);
    if (!m) return null;
    // laden.js (C208): mit dem Token dieser Seite, das nur im Arbeitsspeicher liegt
    const res = await window.RB_LADEN.datei(m, { netz, token: (abgelehnt) => { if (abgelehnt) TOKEN = null; return token(); } });
    if (!res.ok) throw fehler(`Der Tresor konnte nicht geladen werden (${res.status}).`);
    return { bytes: await res.arrayBuffer(), etag: m.eTag };
  }
  const BIN = { "Content-Type": "application/octet-stream" };
  // Vor dem ersten Speichern des Tages den bisherigen (verschlüsselten) Stand kopieren
  let gesichert = "";
  async function sichern(bytes) {
    const tag = new Date().toLocaleDateString("sv");
    if (gesichert === tag) return;
    await ordnerSicher(SICHERUNG);
    try { await ruf(`${url(`${SICHERUNG}/Familie-${tag}.kdbx`)}:/content?@microsoft.graph.conflictBehavior=fail`, { method: "PUT", body: bytes, headers: BIN }); }
    catch (e) { if (e.art !== "vorhanden" && e.art !== "konflikt") throw e; }
    gesichert = tag;
  }

  /* ---------- Tresor ---------- */
  let db = null, bytes = null, etag = null, schluessel = null;   // schluessel: Hauptpasswort, im Speicher verschleiert (ProtectedValue)
  const zugang = (pv) => new K.Credentials(pv);
  async function entschluesseln(b, pv) {
    geraetFehler = false;
    try { return await K.Kdbx.load(b, zugang(pv)); }
    catch (e) {
      const C = K.Consts.ErrorCodes;
      if (e.code === C.InvalidKey) throw fehler("Das Hauptpasswort stimmt nicht.", "passwort");
      if (!geraetFehler && [C.FileCorrupt, C.BadSignature, C.InvalidVersion].includes(e.code)) throw fehler("Die Tresor-Datei ist beschädigt oder kein KeePass-Format. Bitte im OneDrive eine frühere Version oder die Sicherung wiederherstellen.", "defekt");
      throw fehler("Der Tresor lässt sich auf diesem Gerät gerade nicht öffnen, die Datei ist davon nicht betroffen. Bitte die App ganz schließen und neu starten.", "geraet");
    }
  }
  function verschluesselungSetzen(d) {
    d.setKdf(K.Consts.KdfId.Argon2id);
    const p = d.header.kdfParameters, V = K.VarDictionary.ValueType;
    p.set("M", V.UInt64, K.Int64.from(ARGON.M)); p.set("I", V.UInt64, K.Int64.from(ARGON.I)); p.set("P", V.UInt32, ARGON.P);
  }
  // Vollständiger Inhalt aller Einträge zum Vergleichen (bleibt im Arbeitsspeicher)
  const abdruck = (d) => JSON.stringify([...d.getDefaultGroup().allEntries()].map((e) => [e.uuid.id, e.parentGroup?.uuid.id, e.history.length, [...e.fields].map(([k, v]) => [k, text(v)]).sort((x, y) => (x[0] < y[0] ? -1 : 1))]).sort((x, y) => (x[0] < y[0] ? -1 : 1)));
  // Verschlüsseln und vor dem Hochladen gegenprüfen: Die neue Fassung muss sich öffnen lassen und denselben Inhalt haben
  async function packen(d, pv) {
    if (d.meta.historyMaxItems !== -1 && (d.meta.historyMaxItems || 0) < VERLAUF) d.meta.historyMaxItems = VERLAUF;
    d.cleanup({ historyRules: true });
    const b = await d.save();
    if (abdruck(await entschluesseln(b, pv)) !== abdruck(d)) throw fehler("Die Gegenprüfung ist fehlgeschlagen. Es wurde nichts gespeichert.");
    return b;
  }
  const gleich = (a, b) => { const x = new Uint8Array(a), y = new Uint8Array(b); return x.length === y.length && x.every((v, i) => v === y[i]); };
  // Hochladen. Geht die Antwort verloren, nachsehen, ob die Datei trotzdem angekommen ist. Ergebnis: neuer eTag
  async function hochladen(b, kopf, zusatz = "") {
    try {
      const m = await ruf(`${url(DATEI)}:/content${zusatz}`, { method: "PUT", body: b, headers: { ...BIN, ...kopf } });
      if (!m) throw fehler("Der Tresor wurde im OneDrive nicht gefunden. Es wurde nichts gespeichert.");
      return m.eTag;
    } catch (e) {
      if (!(e instanceof TypeError) && e.art !== "server") throw e;
      let f;
      try { f = await holen(); } catch { throw fehler("Unklar, ob gespeichert wurde: Die Verbindung ist abgebrochen. Bitte mit Netz noch einmal speichern.", "unklar"); }
      if (f && gleich(f.bytes, b)) return f.etag;
      throw fehler("Keine Verbindung. Es wurde nichts gespeichert.", "netz");
    }
  }

  async function anlegen(passwort) {
    await ortKlar();
    if ((await lage()) !== "neu") throw fehler("Es gibt schon einen Tresor oder eine Sicherung. Bitte neu laden.", "vorhanden");
    const pv = K.ProtectedValue.fromString(passwort);
    const d = K.Kdbx.create(zugang(pv), "Familie");
    d.setVersion(4); verschluesselungSetzen(d);
    d.getDefaultGroup().name = "Allgemein";
    for (const n of BEREICHE) d.createGroup(d.getDefaultGroup(), n);
    d.createRecycleBin(); d.getGroup(d.meta.recycleBinUuid).name = "Papierkorb";
    const b = await packen(d, pv);
    await ordnerSicher(ORDNERPFAD);
    const neu = await hochladen(b, {}, "?@microsoft.graph.conflictBehavior=fail");
    db = d; bytes = b; etag = neu; schluessel = pv;
    await sichern(b).catch(() => {});   // auch als Merker: Es gab hier schon einen Tresor
  }
  // "da", "neu" (noch nie angelegt) oder "fehlt" (Datei weg, aber Sicherungen vorhanden: nie still neu anfangen)
  async function lage() {
    if (await ruf(`${url(DATEI)}?$select=id`)) return "da";
    const s = await ruf(`${url(SICHERUNG)}:/children?$select=name&$top=1`);
    return s?.value?.length ? "fehlt" : "neu";
  }
  async function oeffnen(passwort) {
    const f = await holen();
    if (!f) throw fehler("Es gibt noch keinen Tresor. Bitte neu laden.");
    const pv = K.ProtectedValue.fromString(passwort);
    db = await entschluesseln(f.bytes, pv); bytes = f.bytes; etag = f.etag; schluessel = pv;
  }

  let kette = Promise.resolve();
  // Ändern und speichern, immer nacheinander. Hat das andere Gerät inzwischen gespeichert, wird dessen Stand geladen
  // und die eigene Änderung darauf neu angewendet (kein Zusammenmischen ganzer Einträge).
  function aendern(mutator) {
    const lauf = kette.then(() => aendernJetzt(mutator));
    kette = lauf.catch(() => {});
    return lauf;
  }
  async function aendernJetzt(mutator) {
    if (!db) throw fehler("Der Tresor ist gesperrt.");
    try {
      for (let versuch = 0; versuch < 4; versuch++) {
        const erg = mutator(db), b = await packen(db, schluessel);
        await sichern(bytes);
        try { etag = await hochladen(b, { "If-Match": etag }); bytes = b; return erg; }
        catch (e) {
          if (e.art !== "konflikt") throw e;
          const f = await holen();
          if (!f) throw fehler("Der Tresor wurde im OneDrive nicht gefunden. Es wurde nichts gespeichert.");
          let fern;
          try { fern = await entschluesseln(f.bytes, schluessel); }
          catch (x) { throw x.art === "passwort" ? fehler("Das Hauptpasswort wurde auf einem anderen Gerät geändert. Bitte sperren und neu öffnen.") : x; }
          db = fern; bytes = f.bytes; etag = f.etag;
        }
      }
      throw fehler("Speichern nicht möglich, bitte noch einmal versuchen.");
    } catch (e) {
      // Nichts Halbes behalten: zurück auf den letzten bekannten Stand aus dem OneDrive
      try { db = await entschluesseln(bytes, schluessel); } catch { db = null; }
      if (e instanceof TypeError) throw fehler("Keine Verbindung. Es wurde nichts gespeichert.", "netz");
      throw e;
    }
  }
  function hauptpasswortAendern(alt, neu) {
    const lauf = kette.then(async () => {
      const f = await holen();
      if (!f) throw fehler("Der Tresor wurde im OneDrive nicht gefunden.");
      const d = await entschluesseln(f.bytes, K.ProtectedValue.fromString(alt)), pv = K.ProtectedValue.fromString(neu);
      await d.credentials.setPassword(pv);
      d.meta.keyChanged = new Date(); verschluesselungSetzen(d);
      const b = await packen(d, pv);
      await sichern(f.bytes);
      let neuerStand;
      try { neuerStand = await hochladen(b, { "If-Match": f.etag }); }
      catch (e) {
        if (e.art === "konflikt") throw fehler("Gerade hat ein anderes Gerät gespeichert. Bitte noch einmal versuchen.");
        if (e.art === "unklar") throw fehler("Unklar, ob geändert wurde: Die Verbindung ist abgebrochen. Bitte beide Hauptpasswörter aufbewahren, sperren und prüfen, welches öffnet.", "unklar");
        throw e;
      }
      db = d; bytes = b; etag = neuerStand; schluessel = pv;
    });
    kette = lauf.catch(() => {});
    return lauf;
  }

  /* ---------- Einträge ---------- */
  const text = (v) => (v instanceof K.ProtectedValue ? v.getText() : v || "");
  const korb = () => (db.meta.recycleBinUuid && !db.meta.recycleBinUuid.empty ? db.getGroup(db.meta.recycleBinUuid) : undefined);
  function imKorb(e) { const k = korb(); for (let g = e.parentGroup; g; g = g.parentGroup) if (g === k) return true; return false; }
  function finden(id) { for (const e of db.getDefaultGroup().allEntries()) if (e.uuid.id === id) return e; throw fehler("Der Eintrag wurde inzwischen gelöscht."); }
  const alsObjekt = (e) => ({ id: e.uuid.id, titel: text(e.fields.get("Title")), nutzer: text(e.fields.get("UserName")), url: text(e.fields.get("URL")), notiz: text(e.fields.get("Notes")),
    bereich: e.parentGroup?.name || "", bereichId: e.parentGroup?.uuid.id || "", geloescht: imKorb(e), geaendert: e.times.lastModTime || null });
  // Liste ohne Passwörter; das Passwort wird erst beim Ansehen oder Kopieren geholt
  const liste = () => [...db.getDefaultGroup().allEntries()].map(alsObjekt).sort((a, b) => a.titel.localeCompare(b.titel, "de"));
  const passwort = (id) => text(finden(id).fields.get("Password"));
  const verlauf = (id) => finden(id).history.map((h) => ({ zeit: h.times.lastModTime, passwort: text(h.fields.get("Password")) })).reverse()
    .filter((h, i, a) => h.passwort && h.passwort !== passwort(id) && a.findIndex((x) => x.passwort === h.passwort) === i);
  function bereiche() { const k = korb(); return [...db.getDefaultGroup().allGroups()].filter((g) => { for (let x = g; x; x = x.parentGroup) if (x === k) return false; return true; }).map((g) => ({ id: g.uuid.id, name: g.name || "Allgemein" })); }
  // Tabulator und Steuerzeichen gingen im KeePass-Format sonst still verloren; Passwörter sind davon nicht betroffen
  const sauber = (t) => String(t || "").replace(/\r\n?/g, "\n").replace(/\t/g, " ").replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\uFFFE\uFFFF]/g, "");
  const FELDER = { titel: ["Title", "Name"], nutzer: ["UserName", "Benutzer"], url: ["URL", "Webseite"], notiz: ["Notes", "Notiz"], passwort: ["Password", "Passwort"] };
  function setzen(e, w) {   // nur die übergebenen Felder
    for (const [k, [feld]] of Object.entries(FELDER)) if (k in w) e.fields.set(feld, k === "passwort" ? K.ProtectedValue.fromString(w[k]) : sauber(w[k]));
    const vorher = +e.times.lastModTime || 0;
    e.times.update();
    if (+e.times.lastModTime <= vorher) e.times.lastModTime = new Date(vorher + 1000);   // Uhr eines Geräts ging vor
  }
  const suchen = (id) => { try { return finden(id); } catch { return null; } };
  const neueId = () => K.KdbxUuid.random().id;
  // neu: Die Kennung steht vorher fest, damit ein zweiter Versuch keinen doppelten Eintrag anlegt
  const anlegenEintrag = (id, w) => aendern((d) => {
    let e = suchen(id);
    if (!e) { e = d.createEntry(d.getGroup(w.bereichId) || d.getDefaultGroup()); e.uuid = new K.KdbxUuid(id); }
    setzen(e, w);
  });
  // w: nur geänderte Felder, alt: Stand beim Öffnen des Formulars. Hat inzwischen jemand dasselbe Feld geändert, wird angehalten.
  const aendernEintrag = (id, w, alt) => aendern((d) => {
    const e = finden(id);
    if (imKorb(e)) throw fehler("Der Eintrag wurde inzwischen gelöscht. Es wurde nichts gespeichert. Er liegt unter „Mehr“ im Papierkorb.");
    for (const [k, [feld, name]] of Object.entries(FELDER)) if (k in w) {
      const jetzt = text(e.fields.get(feld));
      if (jetzt !== alt[k] && jetzt !== (k === "passwort" ? w[k] : sauber(w[k]))) throw fehler(`„${name}“ wurde inzwischen auf einem anderen Gerät geändert. Es wurde nichts gespeichert. Bitte die eigene Eingabe merken, abbrechen und den Eintrag neu öffnen.`, "beide");
    }
    e.pushHistory(); setzen(e, w);
    const g = w.bereichId && d.getGroup(w.bereichId);
    if (g && e.parentGroup !== g) d.move(e, g);
  });
  const loeschen = (id) => aendern((d) => { d.remove(finden(id)); });
  const zurueckholen = (id) => aendern((d) => {
    const e = finden(id), v = e.previousParentGroup && d.getGroup(e.previousParentGroup);
    d.move(e, v && v !== korb() ? v : d.getDefaultGroup());
  });
  // Übernahme aus einer Tabelle. Übersprungen wird nur, was in allen Feldern gleich ist; die Namen kommen zurück.
  const uebernehmen = (neue) => aendern((d) => {
    const schl = (w, b) => JSON.stringify([w.titel, w.nutzer, w.url, w.notiz].map(sauber).concat(w.passwort, b.toLowerCase()));
    const allgemein = d.getDefaultGroup().name || "Allgemein";
    const da = new Set(liste().filter((x) => !x.geloescht).map((x) => schl({ ...x, passwort: passwort(x.id) }, x.bereich)));
    const doppelt = []; let dazu = 0;
    for (const w of neue) {
      const name = sauber(w.bereich).trim() || allgemein, s = schl(w, name);
      if (da.has(s)) { doppelt.push(w.titel); continue; }
      da.add(s);
      const g = bereiche().find((b) => b.name.toLowerCase() === name.toLowerCase());
      setzen(d.createEntry(g ? d.getGroup(g.id) : d.createGroup(d.getDefaultGroup(), name)), w); dazu++;
    }
    return { dazu, doppelt };
  });
  // Schwachstellen: mehrfach benutzt oder kurz. Reine PINs (bis 8 Ziffern) sind keine frei gewählten Passwörter.
  function pruefen() {
    const alle = liste().filter((e) => !e.geloescht), nach = new Map(), funde = new Map();
    for (const e of alle) {
      const p = passwort(e.id);
      if (!p || /^\d{1,8}$/.test(p)) continue;
      if (!nach.has(p)) nach.set(p, []);
      nach.get(p).push(e.id);
      if (p.length < 10) funde.set(e.id, ["kurz"]);
    }
    for (const ids of nach.values()) if (ids.length > 1) for (const id of ids) funde.set(id, [...(funde.get(id) || []), `${ids.length}-mal benutzt`]);
    return funde;
  }

  /* ---------- Passwörter erzeugen (Zufall des Geräts, ohne Verzerrung) ---------- */
  function zufall(n) { const max = Math.floor(2 ** 32 / n) * n, a = new Uint32Array(1); do crypto.getRandomValues(a); while (a[0] >= max); return a[0] % n; }
  function erzeugen(laenge = 20, sonder = true) {
    const arten = ["abcdefghijkmnpqrstuvwxyz", "ABCDEFGHJKLMNPQRSTUVWXYZ", "23456789", ...(sonder ? ["!#%+-=?_.:"] : [])], alle = arten.join("");
    for (;;) { const p = Array.from({ length: laenge }, () => alle[zufall(alle.length)]).join(""); if (arten.every((a) => [...p].some((c) => a.includes(c)))) return p; }
  }
  // Hauptpasswort: 4 × 4 gut lesbare Zeichen, rund 79 Bit, von Hand abschreibbar
  function hauptpasswortVorschlag() { const z = "abcdefghjkmnpqrstuvwxyz23456789"; return Array.from({ length: 4 }, () => Array.from({ length: 4 }, () => z[zufall(z.length)]).join("")).join("-"); }

  return { lage: async () => { await ortKlar(); return lage(); }, fertig: () => kette, neueId, anlegen, oeffnen, hauptpasswortAendern, offen: () => !!db,
    liste, passwort, verlauf, bereiche, anlegenEintrag, aendernEintrag, loeschen, zurueckholen, uebernehmen, pruefen, erzeugen, hauptpasswortVorschlag, ort: () => ORDNER.pfad(DATEI) };
})();
