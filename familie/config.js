// Familie: Listen, Routinen, Verträge, Haus, Wiki. Dieselbe App-Registrierung wie die anderen Module.
// In Entra muss zusätzlich die Umleitungs-URI https://rueb-verwaltung.github.io/familie/ stehen.
window.FAM_CONFIG = {
  clientId: "d6c8954f-e242-407e-a7d3-45919bc259c7",
  tenantId: "6340eda6-50c9-41ee-97fc-6651dae5e2a6",
  datei: "Familie App/familie-daten.json",   // alle Daten des Moduls
  fotos: "Familie App/Fotos",                // Fotos (Zähler, Bautagebuch, Mängel)
  eingang: "Familie App/Eingang",            // Vorschläge von Claude (rueb-vorschlag), Übernahme nur per Knopf
  kalenderEingang: "Kalender App/Eingang",   // Übergabe an den Kalender
  cockpit: "Rüb Cockpit/familie.json",       // Übergabe an die Tagesansicht
};
