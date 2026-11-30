/* ==========================================================================
   Tutela – Demo-Modus (statisch, ohne Backend)
   Alles läuft im Browser mit erfundenen Beispieldaten. Es wird nichts
   gespeichert und nichts gesendet; der Zustand lebt nur im Arbeitsspeicher.

   Abrechnungslogik: 1:1-Übertragung aus dem Tutela-Kern
     - Vergütungssätze  src/Tutela.Core/Billing/FeeTables.cs
         Tabellen A/B/C (27.07.2019–31.12.2025) Zeilen 26–49,
         Stufe 1/2 (ab 01.01.2026)               Zeilen 52–60,
         Spalten-/Zeitstufen-Zuordnung           Zeilen 68–98
     - Betreuungsmonate src/Tutela.Core/Billing/Betreuungsmonat.cs (Zeilen 23–73)
     - Monatsberechnung src/Tutela.Core/Billing/BillingEngine.cs (Zeilen 36–115)
     - Formularzeilen   src/Tutela.Core/Billing/BayernVerguetungsformular.cs (Zeilen 28–73)
     - Pflichtangaben   src/Tutela.Data/Reports/BerichtService.cs (Zeilen 153–200)
   Nicht übertragen: Zuschläge/Einmalbeträge nach altem Recht (die Demo
   bietet keine entsprechenden Tatbestände an).
   ========================================================================== */
(function (root) {
  'use strict';

  /* ---------------------------------------------------------------------
     1) Datum (UTC-Tageszahlen, keine Zeitzonen-Effekte)
     --------------------------------------------------------------------- */
  var TAG = 86400000;
  function dn(y, m, d) { return Math.round(Date.UTC(y, m - 1, d) / TAG); }
  function ymd(n) { var x = new Date(n * TAG); return { y: x.getUTCFullYear(), m: x.getUTCMonth() + 1, d: x.getUTCDate() }; }
  function tageImMonat(y, m) { return new Date(Date.UTC(y, m, 0)).getUTCDate(); }
  function z2(v) { return (v < 10 ? '0' : '') + v; }
  function fmt(n) { var a = ymd(n); return z2(a.d) + '.' + z2(a.m) + '.' + a.y; }
  function iso(n) { var a = ymd(n); return a.y + '-' + z2(a.m) + '-' + z2(a.d); }
  function ausIso(s) {
    var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s || '');
    if (!m) return null;
    var y = +m[1], mo = +m[2], d = +m[3];
    if (mo < 1 || mo > 12 || d < 1 || d > tageImMonat(y, mo)) return null;
    return dn(y, mo, d);
  }

  /* ---------------------------------------------------------------------
     2) Betreuungsmonate (§ 187 Abs. 1, § 188 Abs. 2/3 BGB, Anker ohne Drift)
     --------------------------------------------------------------------- */
  function plusMonateAnker(anker, monate) {
    var a = ymd(anker);
    var gesamt = a.y * 12 + (a.m - 1) + monate;
    var y = Math.floor(gesamt / 12), m = gesamt % 12 + 1;
    return dn(y, m, Math.min(a.d, tageImMonat(y, m)));
  }
  function monatsEnde(beginn, k) { return plusMonateAnker(beginn, k); }
  function monatsStart(beginn, k) { return k === 1 ? beginn + 1 : monatsEnde(beginn, k - 1) + 1; }
  function monatsNummer(beginn, datum) {
    if (datum <= beginn) return 0;
    var b = ymd(beginn), d = ymd(datum);
    var k = (d.y - b.y) * 12 + d.m - b.m;
    if (k < 1) k = 1;
    while (monatsStart(beginn, k) > datum) k--;
    while (monatsEnde(beginn, k) < datum) k++;
    return k;
  }

  /* ---------------------------------------------------------------------
     3) Vergütungstabellen (Beträge in Euro, exakt wie FeeTables.cs)
        Spalten: stationär·mittellos, stationär·bemittelt, andere·mittellos, andere·bemittelt
     --------------------------------------------------------------------- */
  var TABELLE_A = [[194, 200, 208, 298], [129, 158, 170, 208], [124, 140, 151, 192], [87, 91, 122, 158], [62, 78, 105, 130]];
  var TABELLE_B = [[241, 249, 258, 370], [158, 196, 211, 258], [154, 174, 188, 238], [107, 113, 151, 196], [78, 96, 130, 161]];
  var TABELLE_C = [[317, 327, 339, 486], [208, 257, 277, 339], [202, 229, 246, 312], [141, 149, 198, 257], [102, 127, 171, 211]];
  var STUFE_1 = [[208, 233, 247, 325], [98, 115, 144, 192]];
  var STUFE_2 = [[275, 305, 324, 427], [130, 155, 190, 250]];
  var REGIME_2026 = dn(2026, 1, 1);

  function regimeFuer(monatsbeginn) { return monatsbeginn >= REGIME_2026 ? 'B' : 'A'; }
  function spalte(aufenthalt, vermoegen) {
    return (aufenthalt === 'stationaer' ? 0 : 2) + (vermoegen === 'mittellos' ? 0 : 1);
  }
  function zeitstufeZeile(regime, nr) {
    if (regime === 'B') return nr <= 12 ? 0 : 1;
    return nr <= 3 ? 0 : nr <= 6 ? 1 : nr <= 12 ? 2 : nr <= 24 ? 3 : 4;
  }
  function satzTabelle(regime, qual) {
    if (regime === 'A') return qual === 'keine' ? TABELLE_A : qual === 'lehre' ? TABELLE_B : TABELLE_C;
    return qual === 'hochschule' ? STUFE_2 : STUFE_1;
  }
  function monatssatz(regime, qual, nr, aufenthalt, vermoegen) {
    return satzTabelle(regime, qual)[zeitstufeZeile(regime, nr)][spalte(aufenthalt, vermoegen)];
  }
  function stufenText(regime, qual) {
    if (regime === 'A') return qual === 'keine' ? 'Tabelle A' : qual === 'lehre' ? 'Tabelle B' : 'Tabelle C';
    return qual === 'hochschule' ? 'Stufe 2' : 'Stufe 1';
  }
  function zeitstufenText(regime, nr) {
    if (regime === 'B') return nr <= 12 ? '1.–12. Monat' : 'ab 13. Monat';
    return nr <= 3 ? '1.–3. Monat' : nr <= 6 ? '4.–6. Monat' : nr <= 12 ? '7.–12. Monat' : nr <= 24 ? '13.–24. Monat' : 'ab 25. Monat';
  }

  /* ---------------------------------------------------------------------
     4) Zeitachsen + Fall aus Tatbeständen (wie BillingCaseFactory)
     --------------------------------------------------------------------- */
  function zeitachse(anfang) {
    var abschnitte = [{ ab: -Infinity, wert: anfang }];
    return {
      wechsel: function (ab, wert) { abschnitte.push({ ab: ab, wert: wert }); abschnitte.sort(function (x, y) { return x.ab - y.ab; }); },
      am: function (datum) {
        var w = abschnitte[0].wert;
        for (var i = 0; i < abschnitte.length; i++) { if (abschnitte[i].ab <= datum) w = abschnitte[i].wert; else break; }
        return w;
      }
    };
  }

  function fallAus(grund, tatbestaende, beginn) {
    var qual = zeitachse(grund.qual), auf = zeitachse(grund.aufenthalt), verm = zeitachse(grund.vermoegen);
    var ende = null, dauerAnker = null;
    tatbestaende.slice().sort(function (a, b) { return a.datum - b.datum || a.nr - b.nr; }).forEach(function (t) {
      switch (t.typ) {
        case 'stationaer': auf.wechsel(t.datum, 'stationaer'); break;
        case 'andere': auf.wechsel(t.datum, 'andere'); break;
        case 'mittellos': verm.wechsel(t.datum, 'mittellos'); break;
        case 'bemittelt': verm.wechsel(t.datum, 'bemittelt'); break;
        case 'keine': case 'lehre': case 'hochschule': qual.wechsel(t.datum, t.typ); break;
        case 'fiktiv': dauerAnker = t.datum; break;
        case 'ende': if (ende === null) ende = t.datum; break;
      }
    });
    return { beginn: beginn, dauerAnker: dauerAnker === null ? beginn : dauerAnker, qual: qual, aufenthalt: auf, vermoegen: verm, ende: ende };
  }

  /* ---------------------------------------------------------------------
     5) Abrechnung je Betreuungsmonat (Beträge in Cent, kaufmännisch gerundet)
     --------------------------------------------------------------------- */
  function teiler(modus, monatTage) {
    if (modus === 'fest30') return 30;
    if (modus === 'max30') return Math.min(monatTage, 30);
    return monatTage; // tatsächliche Länge
  }
  function anteilCent(satzEuro, tage, div) {
    var zaehler = satzEuro * 100 * tage;          // exakt ganzzahlig
    var q = Math.floor(zaehler / div), rest = zaehler - q * div;
    return 2 * rest >= div ? q + 1 : q;           // MidpointRounding.AwayFromZero (positiv)
  }

  function monatAbrechnen(fall, k, modus) {
    var start = monatsStart(fall.beginn, k), ende = monatsEnde(fall.beginn, k);
    var effEnde = ende;
    if (fall.ende !== null) {
      if (fall.ende < start) return null;
      if (fall.ende < ende) effEnde = fall.ende;
    }
    var regime = regimeFuer(start);
    var gebMonat = monatsNummer(fall.dauerAnker, ende);
    if (gebMonat < 1) gebMonat = k;
    var qual = fall.qual.am(effEnde), auf = fall.aufenthalt.am(effEnde), verm = fall.vermoegen.am(effEnde);
    var satz = monatssatz(regime, qual, gebMonat, auf, verm);
    var monatTage = ende - start + 1, tage = effEnde - start + 1;
    var cent = tage >= monatTage ? satz * 100 : anteilCent(satz, tage, teiler(modus, monatTage));
    return {
      nr: k, start: start, ende: effEnde, regime: regime,
      stufe: stufenText(regime, qual), zeitstufe: zeitstufenText(regime, gebMonat),
      aufenthalt: auf, vermoegen: verm, satz: satz, tage: tage, monatTage: monatTage,
      anteilig: tage < monatTage, cent: cent
    };
  }

  function zeitraumAbrechnen(fall, ersterMonat, anzahl, modus) {
    var zeilen = [];
    for (var i = 0; i < anzahl; i++) {
      var z = monatAbrechnen(fall, ersterMonat + i, modus);
      if (!z) break;
      zeilen.push(z);
    }
    var summe = zeilen.reduce(function (s, z) { return s + z.cent; }, 0);
    return { zeilen: zeilen, summeCent: summe };
  }

  /* ---------------------------------------------------------------------
     6) Amtlicher Vergütungsantrag Bayern – Formularzeilen
     --------------------------------------------------------------------- */
  var MAX_ZEILEN = 15;
  function abMonat13(z) { return z.zeitstufe.indexOf('ab 13') === 0; }

  function antragsZeilen(ergebnis) {
    var fehler = [], zeilen = [], gruppe = [];
    var m = ergebnis.zeilen;
    if (m.length === 0) fehler.push('Keine Abrechnungsmonate berechnet.');
    if (m.some(function (l) { return l.regime !== 'B' || l.start < REGIME_2026; }))
      fehler.push('Der Zeitraum liegt ganz oder teilweise vor dem 01.01.2026. Dafür gilt das Formular nicht (§ 16 Abs. 2 BayFGV) – bitte den allgemeinen Vergütungsantrag verwenden.');

    function abschliessen() {
      if (!gruppe.length) return;
      var a = gruppe[0];
      zeilen.push({
        von: a.start, bis: gruppe[gruppe.length - 1].ende, vermoegen: a.vermoegen, aufenthalt: a.aufenthalt,
        abMonat13: abMonat13(a), satz: a.satz,
        cent: gruppe.reduce(function (s, g) { return s + g.cent; }, 0),
        monate: gruppe.length, anteilig: gruppe.some(function (g) { return g.anteilig; })
      });
      gruppe = [];
    }
    m.forEach(function (l) {
      if (gruppe.length) {
        var v = gruppe[gruppe.length - 1];
        var trennen = gruppe.length >= 3 || l.anteilig || v.anteilig ||
          Math.floor((l.nr - 1) / 3) !== Math.floor((gruppe[0].nr - 1) / 3) ||
          l.start !== v.ende + 1 || l.vermoegen !== v.vermoegen || l.aufenthalt !== v.aufenthalt ||
          abMonat13(l) !== abMonat13(v) || l.satz !== v.satz;
        if (trennen) abschliessen();
      }
      gruppe.push(l);
    });
    abschliessen();
    if (zeilen.length > MAX_ZEILEN)
      fehler.push('Der Zeitraum ergibt ' + zeilen.length + ' Zeilen, das Formular hat höchstens ' + MAX_ZEILEN + '. Bitte den Zeitraum aufteilen (z. B. quartalsweise abrechnen).');
    return { zeilen: zeilen, fehler: fehler, summeCent: zeilen.reduce(function (s, z) { return s + z.cent; }, 0) };
  }

  /* ---------------------------------------------------------------------
     7) Bericht – fehlende Pflichtangaben (Jahresbericht, § 1863 BGB)
     --------------------------------------------------------------------- */
  function offen(text) {
    return !text || !String(text).trim() || /\[(?:[^\]]*\s[^\]]*|…|\?|\.\.\.)\]/.test(text);
  }
  function fehlendePflichtangaben(b) {
    var f = [];
    function pflicht(fehlt, text) { if (fehlt) f.push(text); }
    pflicht(offen(b.kontakte), 'Art, Umfang und Anlass der persönlichen Kontakte und persönlicher Eindruck (§ 1863 Abs. 3 S. 3 Nr. 1 BGB)');
    pflicht(offen(b.ziele), 'Umsetzung der Betreuungsziele, durchgeführte und beabsichtigte Maßnahmen (§ 1863 Abs. 3 S. 3 Nr. 2 BGB)');
    pflicht(offen(b.gegenWillen), 'Maßnahmen gegen den Willen des Betreuten – auch „keine“ angeben (§ 1863 Abs. 3 S. 3 Nr. 2 BGB)');
    pflicht(offen(b.erforderlichGruende), 'Gründe für die weitere Erforderlichkeit der Betreuung und ihren Umfang (§ 1863 Abs. 3 S. 3 Nr. 3 BGB)');
    pflicht(offen(b.einwilligung), 'Einwilligungsvorbehalt: Erforderlichkeit und Umfang bzw. „nicht angeordnet“ (§ 1863 Abs. 3 S. 3 Nr. 3 BGB)');
    pflicht(b.ehrenamt === '', 'Mitteilung, ob die Betreuung künftig ehrenamtlich geführt werden kann (§ 1863 Abs. 3 S. 3 Nr. 4 BGB)');
    pflicht(offen(b.sichtweise), 'Sichtweise des Betreuten zu den Nummern 1 bis 4 (§ 1863 Abs. 3 S. 3 Nr. 5 BGB)');
    pflicht(b.besprochen === '' || (b.besprochen === 'nein' && offen(b.nichtBesprochenGrund)),
      'Besprechung des Berichts mit dem Betreuten bzw. Grund, warum nicht (§ 1863 Abs. 3 S. 2 BGB)');
    if (!b.amtsgericht || !b.amtsgericht.trim()) f.push('Amtsgericht (Empfänger)');
    if (!b.aktenzeichen || !b.aktenzeichen.trim()) f.push('Aktenzeichen');
    if (!b.von || !b.bis) f.push('Berichtszeitraum');
    return f;
  }

  var Engine = {
    dn: dn, fmt: fmt, iso: iso, ausIso: ausIso, monatsStart: monatsStart, monatsEnde: monatsEnde, monatsNummer: monatsNummer,
    monatssatz: monatssatz, fallAus: fallAus, monatAbrechnen: monatAbrechnen, zeitraumAbrechnen: zeitraumAbrechnen,
    antragsZeilen: antragsZeilen, fehlendePflichtangaben: fehlendePflichtangaben, offen: offen
  };
  root.TutelaDemoEngine = Engine;
  if (typeof document === 'undefined') return;

  /* =====================================================================
     OBERFLÄCHE
     ===================================================================== */

  /* ---------- Hilfen ---------- */
  var EURO = new Intl.NumberFormat('de-DE', { style: 'currency', currency: 'EUR' });
  var ZAHL = new Intl.NumberFormat('de-DE', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  function euro(cent) { return EURO.format(cent / 100); }
  function zahl(cent) { return ZAHL.format(cent / 100); }

  function h(tag, props) {
    var el = document.createElement(tag);
    if (props) {
      for (var k in props) {
        if (!Object.prototype.hasOwnProperty.call(props, k)) continue;
        var v = props[k];
        if (v === null || v === undefined || v === false) continue;
        if (k === 'class') el.className = v;
        else if (k === 'text') el.textContent = v;
        else if (k === 'value') el.value = v;
        else if (k === 'checked') el.checked = !!v;
        else if (k.slice(0, 2) === 'on' && typeof v === 'function') el.addEventListener(k.slice(2), v);
        else el.setAttribute(k, v === true ? '' : v);
      }
    }
    for (var i = 2; i < arguments.length; i++) anhaengen(el, arguments[i]);
    return el;
  }
  function anhaengen(el, kind) {
    if (kind === null || kind === undefined || kind === false) return;
    if (Array.isArray(kind)) { kind.forEach(function (c) { anhaengen(el, c); }); return; }
    el.appendChild(typeof kind === 'object' ? kind : document.createTextNode(String(kind)));
  }
  function leeren(el) { while (el.firstChild) el.removeChild(el.firstChild); }
  var idZaehler = 0;
  function neueId(p) { idZaehler += 1; return (p || 'f') + '-' + idZaehler; }

  /* Formularfeld mit echtem <label> */
  function feld(text, control, extraClass) {
    var id = control.id || neueId('fld');
    control.id = id;
    return h('div', { class: 'fld' + (extraClass ? ' ' + extraClass : '') }, h('label', { for: id, text: text }), control);
  }
  function auswahl(optionen, wert, props) {
    var sel = h('select', props || null);
    optionen.forEach(function (o) {
      var opt = h('option', { value: o[0], text: o[1] });
      if (o[2]) opt.disabled = true;
      sel.appendChild(opt);
    });
    sel.value = wert;
    return sel;
  }
  /* Tabelle; mobil als Karten (data-label) oder als Scroll-Container */
  function uiTabelle(kopf, zeilen, opts) {
    opts = opts || {};
    var thead = h('thead', null, h('tr', null, kopf.map(function (k) {
      return h('th', { class: k.num ? 'num' : null, scope: 'col', text: k.t });
    })));
    var tbody = h('tbody');
    zeilen.forEach(function (z) { tbody.appendChild(z); });
    var t = h('table', { class: 'tt-table' + (opts.karten || opts.mobilKarten ? ' tt-karten' : '') }, opts.caption ? h('caption', { class: 'sr-only', text: opts.caption }) : null, thead, tbody, opts.tfoot || null);
    if (opts.karten) return t;
    var wrap = h('div', { class: 'tt-scroll', tabindex: '0', role: 'region', 'aria-label': (opts.caption || 'Tabelle') + ' (seitlich scrollbar)' }, t);
    var box = h('div', { class: 'tt-scrollbox' }, h('p', { class: 'tt-wischhinweis', 'aria-hidden': 'true', text: 'Tabelle seitlich wischen →' }), wrap);
    return box;
  }
  function zelle(label, inhalt, cls) { return h('td', { 'data-label': label, class: cls || null }, inhalt); }

  function badgeAufenthalt(a) { return h('span', { class: 'badge ' + (a === 'stationaer' ? 'badge-stat' : 'badge-amb'), text: a === 'stationaer' ? 'stationär' : 'andere' }); }

  /* ---------- Beispieldaten (frei erfunden) ---------- */
  var HEUTE = dn(2026, 11, 30); // Stichtag der Beispieldaten
  var BETREUER = { name: 'Josef Betreuer', vorname: 'Josef', nachname: 'Betreuer', strasse: 'Musterweg 1', plz: '12345', ort: 'Musterstadt', tel: '01234 567890', iban: 'DE00 0000 0000 0000 0000 00' };
  var QUAL_TEXT = { keine: 'Stufe 1 – keine bes. Kenntnisse', lehre: 'Stufe 1 – Lehre/vergleichbar', hochschule: 'Stufe 2 – Hochschule/vergleichbar' };
  var TB_TEXT = {
    stationaer: 'Aufenthalt: stationäre Einrichtung', andere: 'Aufenthalt: andere Wohnform',
    mittellos: 'Vermögen: mittellos', bemittelt: 'Vermögen: nicht mittellos (bemittelt)',
    keine: 'Vergütungsstufe 1 – keine bes. Kenntnisse', lehre: 'Vergütungsstufe 1 – Lehre/vergleichbar',
    hochschule: 'Vergütungsstufe 2 – Hochschule/vergleichbar', ende: 'Ende der Betreuung', fiktiv: 'Fiktiver Betreuungsbeginn'
  };
  var tbNr = 0;
  function tb(datum, typ, notiz) { tbNr += 1; return { nr: tbNr, datum: datum, typ: typ, notiz: notiz || '' }; }
  var bNr = 0;
  function bu(datum, art, kategorie, vorgang, cent) { bNr += 1; return { nr: bNr, datum: datum, art: art, kategorie: kategorie, vorgang: vorgang, cent: cent }; }

  var PERSONEN = [
    {
      id: 1, nachname: 'Mustermann', vorname: 'Max', geboren: dn(1956, 4, 12),
      gericht: 'Amtsgericht Musterstadt', az: 'XVII 815/25', beginn: dn(2025, 1, 14), aufnahme: dn(2025, 1, 14),
      grund: { qual: 'hochschule', aufenthalt: 'andere', vermoegen: 'mittellos' },
      einrichtung: 'Seniorenheim Am Beispielpark', einrichtungAb: dn(2026, 3, 20),
      tatbestaende: [tb(dn(2025, 1, 14), 'mittellos', 'Grundeinstellung'), tb(dn(2025, 1, 14), 'hochschule', 'Grundeinstellung'),
        tb(dn(2025, 1, 14), 'andere', 'Grundeinstellung'), tb(dn(2026, 3, 20), 'stationaer', 'Umzug ins Seniorenheim')],
      abrechnungBis: dn(2026, 1, 14), vorschlagMonat: 13, vorschlagAnzahl: 3,
      berichtFaellig: dn(2026, 12, 20), letzterBericht: dn(2025, 12, 20),
      aufgabenkreise: [['Vermögenssorge', true, false], ['Gesundheitssorge', false, false], ['Aufenthaltsbestimmung', false, false], ['Vertretung gegenüber Behörden', false, false]],
      beschluss: { datum: dn(2025, 1, 10), wirksam: dn(2025, 1, 14), inhalt: 'Bestellung zum Berufsbetreuer, Überprüfung spätestens 01/2032' },
      situation: {
        verhaeltnisse: 'Verwitwet, ein Sohn lebt in der Nähe und besucht ihn regelmäßig.',
        wohnen: 'Seit 20.03.2026 im Seniorenheim Am Beispielpark, vorher eigene Mietwohnung.',
        gesundheit: 'Eingeschränkte Mobilität nach Sturz, hausärztlich gut angebunden.'
      },
      konten: [
        { id: 11, bereich: 'Girokonto', name: 'Girokonto Musterbank', nr: '12 345678', geprueft: dn(2026, 11, 20), buchungen: [
          bu(dn(2026, 9, 1), 'Einnahme', 'Anfangsbestand', 'Übertrag Kontostand', 241250),
          bu(dn(2026, 9, 29), 'Einnahme', 'Rente', 'Altersrente September', 128740),
          bu(dn(2026, 10, 1), 'Ausgabe', 'Heimkosten', 'Eigenanteil Seniorenheim', 98000),
          bu(dn(2026, 10, 2), 'Ausgabe', 'Barbetrag / Taschengeld', 'Barbetrag Oktober', 15210),
          bu(dn(2026, 10, 30), 'Einnahme', 'Rente', 'Altersrente Oktober', 128740),
          bu(dn(2026, 11, 2), 'Ausgabe', 'Heimkosten', 'Eigenanteil Seniorenheim', 98000),
          bu(dn(2026, 11, 3), 'Ausgabe', 'Versicherungen', 'Haftpflichtversicherung', 6480)] },
        { id: 12, bereich: 'Bargeld', name: 'Barkasse', nr: '', geprueft: dn(2026, 10, 12), buchungen: [
          bu(dn(2026, 9, 1), 'Einnahme', 'Anfangsbestand', 'Übertrag Kontostand', 4520),
          bu(dn(2026, 10, 2), 'Einnahme', 'Sonstige Einnahmen', 'Barbetrag vom Girokonto', 15210),
          bu(dn(2026, 10, 15), 'Ausgabe', 'Kleidung', 'Winterschuhe', 7990)] }
      ]
    },
    {
      id: 2, nachname: 'Beispiel', vorname: 'Erika', geboren: dn(1971, 9, 3),
      gericht: 'Amtsgericht Musterstadt', az: 'XVII 1207/26', beginn: dn(2026, 6, 1), aufnahme: dn(2026, 6, 1),
      grund: { qual: 'lehre', aufenthalt: 'andere', vermoegen: 'bemittelt' },
      einrichtung: null,
      tatbestaende: [tb(dn(2026, 6, 1), 'bemittelt', 'Grundeinstellung'), tb(dn(2026, 6, 1), 'lehre', 'Grundeinstellung'),
        tb(dn(2026, 6, 1), 'andere', 'Grundeinstellung')],
      abrechnungBis: dn(2026, 9, 1), vorschlagMonat: 4, vorschlagAnzahl: 3,
      berichtFaellig: dn(2027, 9, 1), letzterBericht: dn(2026, 9, 1),
      aufgabenkreise: [['Vermögenssorge', true, false], ['Wohnungsangelegenheiten', false, false], ['Vertretung gegenüber Behörden', false, false]],
      beschluss: { datum: dn(2026, 5, 27), wirksam: dn(2026, 6, 1), inhalt: 'Bestellung zur Betreuerin, Überprüfung spätestens 05/2033' },
      situation: {
        verhaeltnisse: 'Ledig, lebt allein, Kontakt zu einer Schwester.',
        wohnen: 'Eigene Mietwohnung, ambulante Unterstützung zweimal wöchentlich.',
        gesundheit: 'Psychische Erkrankung, regelmäßige fachärztliche Behandlung.'
      },
      konten: [
        { id: 21, bereich: 'Girokonto', name: 'Girokonto Beispielbank', nr: '98 765432', geprueft: dn(2026, 11, 25), buchungen: [
          bu(dn(2026, 9, 1), 'Einnahme', 'Anfangsbestand', 'Übertrag Kontostand', 312000),
          bu(dn(2026, 9, 30), 'Einnahme', 'Arbeitseinkommen', 'Lohn September', 164320),
          bu(dn(2026, 10, 1), 'Ausgabe', 'Miete / Wohnkosten', 'Miete Oktober', 61500),
          bu(dn(2026, 10, 5), 'Ausgabe', 'Strom / Gas / Heizung', 'Abschlag Strom', 6800),
          bu(dn(2026, 10, 30), 'Einnahme', 'Arbeitseinkommen', 'Lohn Oktober', 164320),
          bu(dn(2026, 11, 2), 'Ausgabe', 'Miete / Wohnkosten', 'Miete November', 61500),
          bu(dn(2026, 11, 5), 'Ausgabe', 'Strom / Gas / Heizung', 'Abschlag Strom', 6800)] },
        { id: 22, bereich: 'Sparvermoegen', name: 'Tagesgeld Beispielbank', nr: '98 765499', geprueft: dn(2026, 11, 25), buchungen: [
          bu(dn(2026, 9, 1), 'Einnahme', 'Anfangsbestand', 'Übertrag Kontostand', 1850000),
          bu(dn(2026, 9, 30), 'Einnahme', 'Zinsen / Kapitalerträge', 'Zinsgutschrift Q3', 4212)] }
      ]
    },
    {
      id: 3, nachname: 'Beispielmann', vorname: 'Kurt', geboren: dn(1984, 2, 22),
      gericht: 'Amtsgericht Beispielfeld', az: '3 XVII 44/26', beginn: dn(2026, 1, 31), aufnahme: dn(2026, 1, 31),
      grund: { qual: 'hochschule', aufenthalt: 'andere', vermoegen: 'mittellos' },
      einrichtung: null,
      tatbestaende: [tb(dn(2026, 1, 31), 'mittellos', 'Grundeinstellung'), tb(dn(2026, 1, 31), 'hochschule', 'Grundeinstellung'),
        tb(dn(2026, 1, 31), 'andere', 'Grundeinstellung')],
      abrechnungBis: null, vorschlagMonat: 7, vorschlagAnzahl: 3,
      berichtFaellig: dn(2026, 4, 30), letzterBericht: null, berichtArt: 'Anfangsbericht',
      aufgabenkreise: [['Vermögenssorge', true, true], ['Vertretung gegenüber Behörden', false, false], ['Postangelegenheiten', false, false]],
      beschluss: { datum: dn(2026, 1, 28), wirksam: dn(2026, 1, 31), inhalt: 'Bestellung, Einwilligungsvorbehalt für die Vermögenssorge' },
      situation: {
        verhaeltnisse: 'Getrennt lebend, Schulden aus früherer Selbstständigkeit.',
        wohnen: 'Kleine Mietwohnung, Mietrückstand inzwischen ausgeglichen.',
        gesundheit: 'Suchterkrankung, Anbindung an eine Beratungsstelle.'
      },
      konten: [
        { id: 31, bereich: 'Girokonto', name: 'Basiskonto Musterkasse', nr: '55 001122', geprueft: dn(2026, 9, 30), buchungen: [
          bu(dn(2026, 9, 1), 'Einnahme', 'Anfangsbestand', 'Übertrag Kontostand', 985000),
          bu(dn(2026, 9, 30), 'Einnahme', 'Bürgergeld', 'Leistung Oktober', 56300),
          bu(dn(2026, 10, 1), 'Ausgabe', 'Miete / Wohnkosten', 'Miete Oktober', 42000),
          bu(dn(2026, 10, 30), 'Einnahme', 'Bürgergeld', 'Leistung November', 56300),
          bu(dn(2026, 11, 3), 'Ausgabe', 'Miete / Wohnkosten', 'Miete November', 42000),
          bu(dn(2026, 11, 10), 'Ausgabe', 'Schuldentilgung', 'Rate Vergleich', 10000)] }
      ]
    },
    {
      id: 4, nachname: 'Probe', vorname: 'Hans', geboren: dn(1939, 7, 8),
      gericht: 'Amtsgericht Beispielfeld', az: '3 XVII 102/23', beginn: dn(2023, 3, 10), aufnahme: dn(2023, 3, 10),
      grund: { qual: 'keine', aufenthalt: 'stationaer', vermoegen: 'mittellos' },
      einrichtung: 'Pflegeheim Lindenhof (Beispiel)', einrichtungAb: dn(2023, 3, 10), betreuungsende: dn(2026, 10, 22),
      tatbestaende: [tb(dn(2023, 3, 10), 'mittellos', 'Grundeinstellung'), tb(dn(2023, 3, 10), 'keine', 'Grundeinstellung'),
        tb(dn(2023, 3, 10), 'stationaer', 'Grundeinstellung'), tb(dn(2026, 10, 22), 'ende', 'Aufhebung der Betreuung')],
      abrechnungBis: dn(2026, 9, 10), vorschlagMonat: 43, vorschlagAnzahl: 3,
      berichtFaellig: null, letzterBericht: dn(2026, 3, 10),
      aufgabenkreise: [['Vermögenssorge', true, false], ['Gesundheitssorge', false, false]],
      beschluss: { datum: dn(2026, 10, 20), wirksam: dn(2026, 10, 22), inhalt: 'Aufhebung der Betreuung' },
      situation: { verhaeltnisse: '', wohnen: '', gesundheit: '' },
      konten: [
        { id: 41, bereich: 'Girokonto', name: 'Girokonto Musterbank', nr: '12 909090', geprueft: dn(2026, 10, 22), buchungen: [
          bu(dn(2026, 9, 1), 'Einnahme', 'Anfangsbestand', 'Übertrag Kontostand', 87420),
          bu(dn(2026, 9, 29), 'Einnahme', 'Rente', 'Altersrente September', 94100),
          bu(dn(2026, 10, 1), 'Ausgabe', 'Heimkosten', 'Eigenanteil Pflegeheim', 94100)] }
      ]
    }
  ];

  var KATEGORIEN = {
    Einnahme: ['Rente', 'Grundsicherung / Sozialhilfe', 'Bürgergeld', 'Pflegegeld', 'Wohngeld', 'Kindergeld', 'Arbeitseinkommen', 'Zinsen / Kapitalerträge', 'Erstattungen', 'Sonstige Einnahmen'],
    Ausgabe: ['Miete / Wohnkosten', 'Heimkosten', 'Barbetrag / Taschengeld', 'Lebensunterhalt', 'Strom / Gas / Heizung', 'Telefon / Internet / Rundfunk', 'Versicherungen', 'Krankheits- und Pflegekosten', 'Kleidung', 'Betreuervergütung', 'Gerichtskosten / Gebühren', 'Kontoführung / Bankgebühren', 'Schuldentilgung', 'Sonstige Ausgaben']
  };
  var SCHONBETRAG_CENT = 1000000; // Standard-Schonbetrag der Kostenprüfung in Tutela (10.000 €)

  function person(id) { for (var i = 0; i < PERSONEN.length; i++) if (PERSONEN[i].id === id) return PERSONEN[i]; return null; }
  function anzeigeName(p) { return p.nachname + ', ' + p.vorname; }
  function istBeendet(p) { return !!(p.betreuungsende && p.betreuungsende < HEUTE); }
  function kontostand(k) { return k.buchungen.reduce(function (s, b) { return s + (b.art === 'Einnahme' ? b.cent : -b.cent); }, 0); }
  function vermoegenSumme(p) { return p.konten.reduce(function (s, k) { return s + kontostand(k); }, 0); }
  function aktuellerWert(p, art) {
    var f = fallAus(p.grund, p.tatbestaende, p.beginn);
    return f[art].am(HEUTE);
  }
  function personenOptionen() { return PERSONEN.map(function (p) { return [String(p.id), anzeigeName(p)]; }); }

  /* Monate zwischen zwei Tagen (ganze Kalendermonate, wie Prüflogik der App) */
  function monateZwischen(a, b) {
    var x = ymd(a), y = ymd(b);
    var m = (y.y - x.y) * 12 + (y.m - x.m);
    if (y.d < x.d) m -= 1;
    return m;
  }

  function pruefungen() {
    var aktiv = PERSONEN.filter(function (p) { return !istBeendet(p); });
    var monatStart = dn(ymd(HEUTE).y, ymd(HEUTE).m, 1);
    return {
      nichtAbgerechnet: aktiv.filter(function (p) {
        if (p.abrechnungBis === null) return monateZwischen(p.beginn, HEUTE) >= 3;
        return p.abrechnungBis < HEUTE && monateZwischen(p.abrechnungBis, HEUTE) >= 3;
      }),
      kostenpruefung: aktiv.filter(function (p) {
        var s = vermoegenSumme(p), st = aktuellerWert(p, 'vermoegen');
        return (st === 'mittellos' && s > SCHONBETRAG_CENT) || (st === 'bemittelt' && s <= SCHONBETRAG_CENT);
      }),
      ohneEingang: aktiv.filter(function (p) {
        return p.konten.length > 0 && !p.konten.some(function (k) {
          return k.buchungen.some(function (b) { return b.art === 'Einnahme' && b.kategorie !== 'Anfangsbestand' && b.datum >= monatStart && b.datum <= HEUTE; });
        });
      }),
      konten: aktiv.reduce(function (n, p) { return n + p.konten.filter(function (k) { return HEUTE - k.geprueft > 31; }).length; }, 0),
      berichte: aktiv.filter(function (p) { return p.berichtFaellig !== null && p.berichtFaellig <= HEUTE + 30; })
    };
  }

  /* ---------- Zustand (nur im Speicher) ---------- */
  var S = {
    abr: { pid: 1, beginn: null, erster: 13, anzahl: 3, rumpf: 'fest30', ergebnis: null, antrag: null, antragOffen: false,
      form: { rechnungsnr: '', datum: iso(HEUTE), weg: '', eingr: '', dauer: false, gezeichnet: BETREUER.name } },
    ber: { pid: 1, bericht: null },
    verm: { pid: 1, konto: 11, meldung: '', neu: null },
    akte: 1
  };

  /* ---------- Navigation ---------- */
  var MENUE = [
    ['Akten', [['betreute', '👤', 'Betreute'], ['fallakte', '🗂', 'Fallakte'], ['', '📎', 'Dokumente'], ['', '🗒', 'Notizen'], ['', '📅', 'Termine'], ['', '☑', 'Aufgaben'], ['', '✓', 'Checklisten'], ['', '🧭', 'Betreuungsplan'], ['', '📚', 'Altakten']]],
    ['Abrechnung', [['abrechnung', '€', 'Pauschale Abrechnung'], ['', '⇶', 'Alle abrechnen'], ['', '🧮', 'Musterberechnung'], ['', '⏱', 'Tätigkeiten / Spitzabrechnung'], ['', '⏲', 'Stoppuhr'], ['', '🧾', 'Rechnungen']]],
    ['Vermögen', [['vermoegen', '💰', 'Vermögensverwaltung'], ['', '🏦', 'Konten aktualisieren'], ['', '📄', 'Rechnungslegung'], ['', '🗃', 'Kategorien'], ['', '📊', 'Auswertung Kategorien'], ['', '🎯', 'Budget'], ['', '⇪', 'DATEV-Export']]],
    ['Gericht & Post', [['berichte', '📋', 'Berichte ans Gericht'], ['', '🖹', 'Formulare'], ['', '✉', 'Briefe'], ['', '📨', 'Serienbrief'], ['', '📝', 'Vorlagen'], ['', '📥', 'Posteingang'], ['', '📬', 'Postbuch'], ['', '📤', 'Postausgang'], ['', '🏷', 'Etiketten']]],
    ['Stammdaten', [['', '⚖', 'Betreuer:innen'], ['', '🏛', 'Amtsgerichte'], ['', '🏥', 'Einrichtungen'], ['', '🏥', 'Pflegeeinrichtungen'], ['', '🩺', 'Ärzteverzeichnis'], ['', '📇', 'Kontaktadressen'], ['', '🚗', 'Fahrtenbuch'], ['', '📮', 'Postleitzahlen']]],
    ['Fachmodule', [['', '💳', 'Schulden / Insolvenz'], ['', '🧮', 'Pfändungsrechner'], ['', '🧩', 'Sucht-KDS']]],
    ['Listen & Statistik', [['', '🎂', 'Geburtstage'], ['', '📇', 'Adressliste'], ['', '🖨', 'Ausgabeliste'], ['', '📆', 'Rechnungszeiträume'], ['', '📑', 'Rechnungslegungszeiträume'], ['', '🔎', 'Abfrage Spezial'], ['', '↘', 'Abgang prüfen'], ['', '📊', 'Statistik Betreute'], ['', '📈', 'Statistik Pauschalen'], ['', '⏱', 'Statistik Tätigkeiten'], ['', '⚖', 'Statistik Betreuer']]],
    ['Administration', [['', '👥', 'Benutzer & Zugänge'], ['', '🛡', 'Sicherheit'], ['', '💾', 'Datensicherung / Umzug'], ['', '⇩', 'Datenimport'], ['', '⚙', 'Abrechnungs-Optionen'], ['', '📮', 'Deutsche Post'], ['', '📧', 'E-Mail (SMTP)'], ['', '🔧', 'Reparatur']]]
  ];

  var nav = document.getElementById('tt-nav');
  var ansicht = document.getElementById('tt-ansicht');
  var seitenleiste = document.getElementById('tt-seitenleiste');
  var menueAuf = document.getElementById('tt-menue-auf');
  var menueZu = document.getElementById('tt-menue-zu');
  var schleier = document.getElementById('tt-schleier');
  var toastBox = document.getElementById('tt-toast');
  var mobilMq = window.matchMedia('(max-width: 960px)');
  var statusBox = document.getElementById('tt-status');
  var ansageTimer = null;
  function ansage(text) {
    statusBox.textContent = '';
    clearTimeout(ansageTimer);
    ansageTimer = setTimeout(function () { statusBox.textContent = text; }, 60);
  }

  function navAufbauen() {
    leeren(nav);
    nav.appendChild(h('a', { class: 'tt-nav-item tt-nav-start', href: '#/uebersicht', 'data-view': 'uebersicht' },
      h('span', { class: 'tt-ic', 'aria-hidden': 'true', text: '⌂' }), ' Übersicht', h('span', { class: 'tt-live', 'aria-hidden': 'true' })));
    MENUE.forEach(function (g) {
      var det = h('details', { class: 'tt-nav-gruppe', 'data-gruppe': g[0] }, h('summary', { text: g[0] }));
      g[1].forEach(function (e) {
        var inhalt = [h('span', { class: 'tt-ic', 'aria-hidden': 'true', text: e[1] }), ' ' + e[2]];
        if (e[0]) {
          det.appendChild(h('a', { class: 'tt-nav-item', href: '#/' + e[0], 'data-view': e[0] }, inhalt, h('span', { class: 'tt-live', 'aria-hidden': 'true' })));
        } else {
          det.appendChild(h('button', { type: 'button', class: 'tt-nav-item tt-nav-aus', 'aria-describedby': 'tt-nav-legende', onclick: function () { nichtEnthalten(e[2]); } }, inhalt));
        }
      });
      nav.appendChild(det);
    });
  }

  function navMarkieren(view) {
    var aktivView = view === 'fallakte' ? 'fallakte' : view;
    Array.prototype.forEach.call(nav.querySelectorAll('a.tt-nav-item'), function (a) {
      var an = a.getAttribute('data-view') === aktivView;
      a.classList.toggle('active', an);
      if (an) {
        a.setAttribute('aria-current', 'page');
        var d = a.closest('details');
        if (d) d.open = true;
      } else a.removeAttribute('aria-current');
    });
  }

  /* ---------- Hinweis „nicht enthalten“ ---------- */
  var toastTimer = null;
  function toast(text, mitLink) {
    leeren(toastBox);
    var inhalt = h('div', { class: 'tt-toast-inhalt' }, h('p', { text: text }),
      mitLink ? h('a', { class: 'btn btn-sm btn-primary', href: '../preise/', text: 'Kostenlos testen' }) : null,
      h('button', { type: 'button', class: 'tt-toast-zu', 'aria-label': 'Hinweis schließen', onclick: toastZu, text: '✕' }));
    toastBox.appendChild(inhalt);
    toastBox.classList.add('sichtbar');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(toastZu, 6500);
  }
  function toastZu() { toastBox.classList.remove('sichtbar'); clearTimeout(toastTimer); }
  function nichtEnthalten(was) {
    toast('„' + was + '“ ist in der Demo nicht enthalten – im kostenlosen Test verfügbar.', true);
  }

  /* ---------- Off-Canvas-Menü (mobil) ---------- */
  function menueSetzen(offen) {
    document.documentElement.classList.toggle('tt-menue-offen', offen);
    menueAuf.setAttribute('aria-expanded', offen ? 'true' : 'false');
    if (mobilMq.matches) {
      seitenleiste.toggleAttribute('inert', !offen);
      seitenleiste.setAttribute('aria-hidden', offen ? 'false' : 'true');
    }
    if (offen) { var erstes = seitenleiste.querySelector('.tt-menue-zu'); if (erstes) erstes.focus(); }
  }
  function mobilAnpassen() {
    if (mobilMq.matches) {
      var offen = document.documentElement.classList.contains('tt-menue-offen');
      seitenleiste.toggleAttribute('inert', !offen);
      seitenleiste.setAttribute('aria-hidden', offen ? 'false' : 'true');
    } else {
      document.documentElement.classList.remove('tt-menue-offen');
      seitenleiste.removeAttribute('inert');
      seitenleiste.removeAttribute('aria-hidden');
      menueAuf.setAttribute('aria-expanded', 'false');
    }
  }
  menueAuf.addEventListener('click', function () { menueSetzen(true); });
  menueZu.addEventListener('click', function () { menueSetzen(false); menueAuf.focus(); });
  schleier.addEventListener('click', function () { menueSetzen(false); menueAuf.focus(); });
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape') {
      if (document.documentElement.classList.contains('tt-menue-offen')) { menueSetzen(false); menueAuf.focus(); }
      toastZu();
    }
  });
  if (mobilMq.addEventListener) mobilMq.addEventListener('change', mobilAnpassen); else mobilMq.addListener(mobilAnpassen);
  nav.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a.tt-nav-item');
    if (a && mobilMq.matches) menueSetzen(false);
  });

  /* ---------- Seitenkopf ---------- */
  function seitenkopf(titel, unter, rechts) {
    return h('div', { class: 'page-head' },
      h('div', null, h('h2', { class: 'tt-seitentitel', tabindex: '-1', text: titel }), unter ? h('p', { class: 'muted', text: unter }) : null),
      rechts || null);
  }
  function karte() { var k = h('section', { class: 'tt-card' }); for (var i = 0; i < arguments.length; i++) anhaengen(k, arguments[i]); return k; }

  /* =====================================================================
     ANSICHT: Übersicht
     ===================================================================== */
  function farbe(n, nurHinweis) { return n === 0 ? 'ok' : nurHinweis ? 'warn' : 'err'; }
  function kachel(n, titel, unter, ziel, nurHinweis) {
    var inhalt = [h('div', { class: 'num num-' + farbe(n, nurHinweis), text: String(n) }),
      h('div', { class: 'lbl' }, titel, h('br'), h('span', { class: 'muted', text: unter }))];
    if (ziel && ziel.charAt(0) === '#') return h('a', { class: 'tt-tile', href: ziel }, inhalt);
    return h('button', { type: 'button', class: 'tt-tile', onclick: function () { nichtEnthalten(ziel); } }, inhalt);
  }

  function ansichtUebersicht() {
    var p = pruefungen();
    var aktiv = PERSONEN.filter(function (x) { return !istBeendet(x); });
    var gerichte = {}, einrichtungen = {};
    PERSONEN.forEach(function (x) { gerichte[x.gericht] = 1; if (x.einrichtung) einrichtungen[x.einrichtung] = 1; });
    var summe = p.nichtAbgerechnet.length + p.kostenpruefung.length + p.ohneEingang.length + p.konten + p.berichte.length;

    var module = [['💰', 'Vermögensverwaltung', '#/vermoegen'], ['📄', 'Rechnungslegung'], ['⏱️', 'Tätigkeiten'], ['🗂️', 'Fallakte', '#/fallakte'],
      ['📅', 'Termine'], ['🗒️', 'Notizen'], ['📬', 'Post / Postbuch'], ['📎', 'Dokumente'], ['📨', 'Serienbrief'], ['📊', 'DATEV-Export'],
      ['💳', 'Schulden / Insolvenz'], ['🧩', 'Sucht-KDS'], ['📚', 'Altakten']];

    return [
      seitenkopf('Willkommen bei Tutela', 'Stammdaten, pauschalierte Betreuervergütung nach VBVG, Vermögensverwaltung, Rechnungslegung, Fallakte und Fachmodule.'),
      karte(
        h('div', { class: 'tt-kopfzeile' }, h('h3', { class: 'tt-h2', text: '⚠️ Prüfungen' })),
        h('p', { class: 'muted', text: 'Automatische Prüfungen über den gesamten Bestand – Stichtag ' + fmt(HEUTE) + ' (Stand der Beispieldaten).' }),
        h('div', { class: 'tt-tiles' },
          kachel(p.nichtAbgerechnet.length, 'Noch nicht abgerechnet', 'seit > 3 Monaten / nie', '#/abrechnung/' + (p.nichtAbgerechnet[0] ? p.nichtAbgerechnet[0].id : 1)),
          kachel(p.kostenpruefung.length, 'Kostenprüfung Vermögen', 'Über-/Unterschreitung Schonbetrag', '#/vermoegen/' + (p.kostenpruefung[0] ? p.kostenpruefung[0].id : 1)),
          kachel(0, 'Vergütung nicht bezahlt', 'offen > 6 Wochen', 'Rechnungen', true),
          kachel(p.ohneEingang.length, 'Kein Zahlungseingang', 'auf Konten im laufenden Monat', '#/vermoegen/' + (p.ohneEingang[0] ? p.ohneEingang[0].id : 1), true),
          kachel(p.konten, 'Konten aktualisieren', 'Stand > 31 Tage nicht geprüft', 'Konten aktualisieren', true),
          kachel(p.berichte.length, 'Berichte fällig', 'überfällig / in 30 Tagen', '#/berichte', true)),
        summe === 0 ? h('p', { class: 'note', text: 'Keine offenen Warnungen – alle geprüften Fälle sind unauffällig.' }) : null),
      h('div', { class: 'tt-tiles' },
        h('div', { class: 'tt-tile' }, h('div', { class: 'num', text: String(aktiv.length) }), h('div', { class: 'lbl', text: 'Betreute' })),
        h('div', { class: 'tt-tile' }, h('div', { class: 'num', text: '1' }), h('div', { class: 'lbl', text: 'Betreuer' })),
        h('div', { class: 'tt-tile' }, h('div', { class: 'num', text: String(Object.keys(gerichte).length) }), h('div', { class: 'lbl', text: 'Amtsgerichte' })),
        h('div', { class: 'tt-tile' }, h('div', { class: 'num', text: String(Object.keys(einrichtungen).length) }), h('div', { class: 'lbl', text: 'Einrichtungen' })),
        h('div', { class: 'tt-tile' }, h('div', { class: 'num', text: '0' }), h('div', { class: 'lbl', text: 'Rechnungen' }))),
      karte(
        h('h3', { class: 'tt-h2', text: 'Schnellzugriff' }),
        h('div', { class: 'toolbar' },
          h('a', { class: 'btn btn-primary', href: '#/abrechnung', text: '€ Pauschale Abrechnung' }),
          h('a', { class: 'btn btn-ghost', href: '#/betreute', text: 'Betreute verwalten' }),
          h('a', { class: 'btn btn-ghost', href: '#/berichte', text: 'Bericht ans Gericht' }),
          h('a', { class: 'btn btn-ghost', href: '#/vermoegen', text: 'Vermögen' }))),
      karte(
        h('h3', { class: 'tt-h2', text: 'Module' }),
        h('p', { class: 'muted', text: 'Tutela umfasst über die pauschale Abrechnung hinaus die komplette Fallverwaltung:' }),
        h('div', { class: 'tt-tiles tt-module' }, module.map(function (m) {
          var inhalt = [h('div', { class: 'num', 'aria-hidden': 'true', text: m[0] }), h('div', { class: 'lbl', text: m[1] })];
          return m[2] ? h('a', { class: 'tt-tile', href: m[2] }, inhalt)
            : h('button', { type: 'button', class: 'tt-tile', onclick: function () { nichtEnthalten(m[1]); } }, inhalt);
        }))),
      karte(
        h('h3', { class: 'tt-h2', text: 'Rechtsstand' }),
        h('p', { class: 'muted' }, 'Vergütungssätze nach der Anlage zu § 8 Abs. 1 VBVG. Aktuell gültig: ', h('strong', { text: 'ab 01.01.2026' }),
          ' (KostBRÄG 2025, BGBl. 2025 I Nr. 109) – Stufen 1/2, Zeitstufen „erste 12 Monate“ und „ab dem 13. Monat“. Historische Zeiträume (27.07.2019–31.12.2025, Tabellen A/B/C) werden für Nachberechnungen automatisch berücksichtigt.'))
    ];
  }

  /* =====================================================================
     ANSICHT: Betreute
     ===================================================================== */
  function ansichtBetreute() {
    var zustand = { q: '', alt: false, gericht: '' };
    var tabBox = h('div');
    var anzahl = h('p', { class: 'muted', 'aria-live': 'polite' });
    function neu() {
      var q = zustand.q.trim().toLowerCase();
      var liste = PERSONEN.filter(function (p) { return zustand.alt ? istBeendet(p) : !istBeendet(p); })
        .filter(function (p) { return !zustand.gericht || p.gericht === zustand.gericht; })
        .filter(function (p) { return !q || (p.nachname + ' ' + p.vorname).toLowerCase().indexOf(q) >= 0; })
        .sort(function (a, b) { return a.nachname.localeCompare(b.nachname, 'de'); });
      var zeilen = liste.map(function (p) {
        return h('tr', null,
          zelle('Name', h('a', { class: 'tt-zeilenlink', href: '#/fallakte/' + p.id }, h('strong', { text: p.nachname }))),
          zelle('Vorname', p.vorname), zelle('geb.', fmt(p.geboren)), zelle('Amtsgericht', p.gericht),
          zelle('Betreuer', 'Betreuer (JB)'), zelle('Aufnahme', fmt(p.aufnahme)),
          zelle('', h('a', { href: '#/fallakte/' + p.id, 'aria-label': 'Akte öffnen: ' + anzeigeName(p), text: 'Akte öffnen →' }), 'tt-aktion'));
      });
      if (!zeilen.length) zeilen = [h('tr', null, h('td', { colspan: '7', class: 'muted tt-leer', text: 'Keine Betreuten (mit diesen Filtern).' }))];
      leeren(tabBox);
      tabBox.appendChild(uiTabelle([{ t: 'Name' }, { t: 'Vorname' }, { t: 'geb.' }, { t: 'Amtsgericht' }, { t: 'Betreuer' }, { t: 'Aufnahme' }, { t: '' }], zeilen, { karten: true, caption: 'Betreute' }));
      anzahl.textContent = liste.length + (liste.length === 1 ? ' Eintrag' : ' Einträge');
    }
    var suche = h('input', { type: 'search', placeholder: 'Suchen…', 'aria-label': 'Betreute suchen', class: 'tt-suche', oninput: function (e) { zustand.q = e.target.value; neu(); } });
    var alt = h('input', { type: 'checkbox', id: neueId('alt'), onchange: function (e) { zustand.alt = e.target.checked; neu(); } });
    neu();
    return [
      seitenkopf('Betreute', null, h('div', { class: 'toolbar' }, suche,
        h('button', { type: 'button', class: 'btn btn-primary', onclick: function () { nichtEnthalten('Neue Betreute anlegen'); }, text: '+ Neu' }))),
      karte(h('div', { class: 'form-grid' },
        feld('Amtsgericht', auswahl([['', 'alle']].concat(PERSONEN.map(function (p) { return p.gericht; }).filter(function (g, i, a) { return a.indexOf(g) === i; }).sort().map(function (g) { return [g, g]; })), '',
          { onchange: function (e) { zustand.gericht = e.target.value; neu(); } })),
        h('div', { class: 'fld' }, h('span', { class: 'fld-platz', 'aria-hidden': 'true' }), h('label', { class: 'tt-check', for: alt.id }, alt, ' nur Altfälle')))),
      h('section', { class: 'tt-card tt-card-flach' }, tabBox),
      anzahl
    ];
  }

  /* =====================================================================
     ANSICHT: Fallakte (kurze Akte)
     ===================================================================== */
  function ansichtFallakte(id) {
    if (id && person(id)) S.akte = id;
    var p = person(S.akte);
    var sel = auswahl(personenOptionen(), String(p.id), { onchange: function (e) { location.hash = '#/fallakte/' + e.target.value; } });
    var auf = aktuellerWert(p, 'aufenthalt'), verm = aktuellerWert(p, 'vermoegen'), qual = aktuellerWert(p, 'qual');
    function eintrag(dt, dd) { return h('div', { class: 'tt-dl-zeile' }, h('dt', { text: dt }), h('dd', null, dd)); }
    var ak = p.aufgabenkreise.map(function (a) {
      return h('tr', null, zelle('Aufgabenkreis', h('strong', { text: a[0] })), zelle('Vermögenssorge', a[1] ? '✔' : '–'),
        zelle('Einw.-vorbehalt', a[2] ? '✔' : '–'), zelle('Von', fmt(p.beginn)), zelle('Bis', p.betreuungsende ? fmt(p.betreuungsende) : '–'));
    });
    return [
      seitenkopf('Fallakte'),
      karte(feld('Betreute:r', sel)),
      karte(
        h('div', { class: 'tt-kopfzeile' }, h('h3', { class: 'tt-h2', text: p.vorname + ' ' + p.nachname }),
          istBeendet(p) ? h('span', { class: 'badge badge-warn', text: 'Betreuung beendet ' + fmt(p.betreuungsende) }) : h('span', { class: 'badge badge-stat', text: 'laufend' })),
        h('dl', { class: 'tt-dl' },
          eintrag('Geboren', fmt(p.geboren)),
          eintrag('Amtsgericht', p.gericht),
          eintrag('Aktenzeichen', h('span', { class: 'mono', text: p.az })),
          eintrag('Betreuer:in', BETREUER.name),
          eintrag('Betreuung seit (Wirksamwerden)', fmt(p.beginn)),
          eintrag('Wohnform', [badgeAufenthalt(auf), ' ', auf === 'stationaer' && p.einrichtung ? p.einrichtung : 'eigene Wohnung']),
          eintrag('Vermögensstatus', h('span', { class: 'badge ' + (verm === 'mittellos' ? '' : 'badge-warn'), text: verm === 'mittellos' ? 'mittellos' : 'nicht mittellos (bemittelt)' })),
          eintrag('Vermögen (Summe Konten)', h('span', { class: 'mono', text: euro(vermoegenSumme(p)) })),
          eintrag('Vergütungsstufe', QUAL_TEXT[qual]),
          eintrag('Nächster Bericht', p.berichtFaellig ? fmt(p.berichtFaellig) + (p.berichtArt ? ' (' + p.berichtArt + ')' : ' (Jahresbericht)') : '–')),
        h('div', { class: 'toolbar' },
          h('a', { class: 'btn btn-primary', href: '#/abrechnung/' + p.id, text: '€ Abrechnen' }),
          h('a', { class: 'btn btn-ghost', href: '#/vermoegen/' + p.id, text: 'Vermögen' }),
          istBeendet(p) ? null : h('a', { class: 'btn btn-ghost', href: '#/berichte/' + p.id, text: 'Bericht schreiben' }))),
      karte(h('h3', { class: 'tt-h2', text: 'Aufgabenkreise' }),
        uiTabelle([{ t: 'Aufgabenkreis' }, { t: 'Vermögenssorge' }, { t: 'Einw.-vorbehalt' }, { t: 'Von' }, { t: 'Bis' }], ak, { karten: true, caption: 'Aufgabenkreise' })),
      karte(h('h3', { class: 'tt-h2', text: 'Gerichtliche Beschlüsse' }),
        uiTabelle([{ t: 'Datum' }, { t: 'Aktenzeichen' }, { t: 'Gericht' }, { t: 'Wirksam am' }, { t: 'Inhalt' }],
          [h('tr', null, zelle('Datum', fmt(p.beschluss.datum)), zelle('Aktenzeichen', p.az), zelle('Gericht', p.gericht),
            zelle('Wirksam am', fmt(p.beschluss.wirksam)), zelle('Inhalt', p.beschluss.inhalt))], { karten: true, caption: 'Gerichtliche Beschlüsse' }),
        h('p', { class: 'muted tt-klein', text: 'Im vollen Tutela gehören zur Akte außerdem Angehörige, Beteiligte, Dokumente, Notizen, Termine und Aufgaben.' }))
    ];
  }

  /* =====================================================================
     ANSICHT: Pauschale Abrechnung + amtlicher Antrag Bayern
     ===================================================================== */
  function abrPersonSetzen(id) {
    var p = person(id) || PERSONEN[0];
    S.abr.pid = p.id; S.abr.beginn = p.beginn; S.abr.erster = p.vorschlagMonat; S.abr.anzahl = p.vorschlagAnzahl;
    S.abr.ergebnis = null; S.abr.antrag = null; S.abr.antragOffen = false;
    S.abr.form.weg = ''; S.abr.form.eingr = ''; S.abr.form.rechnungsnr = ''; S.abr.form.dauer = false;
  }

  function ansichtAbrechnung(id) {
    if (id && person(id) && id !== S.abr.pid) abrPersonSetzen(id);
    if (S.abr.beginn === null) abrPersonSetzen(S.abr.pid);
    var A = S.abr, p = person(A.pid);
    var ergebnisBox = h('div');
    var tbBox = h('div');
    var zeitraumHinweis = h('p', { class: 'muted tt-klein', id: 'abr-zeitraum', 'aria-live': 'polite' });
    var fehlerBox = h('div', { 'aria-live': 'polite' });

    var sel = auswahl(personenOptionen(), String(A.pid), { onchange: function (e) { abrPersonSetzen(+e.target.value); location.hash = '#/abrechnung/' + e.target.value; } });
    var beginn = h('input', { type: 'date', value: iso(A.beginn), required: true, oninput: function (e) { var d = ausIso(e.target.value); if (d !== null) { A.beginn = d; zeitraumZeigen(); } verwerfen(); } });
    var erster = h('input', { type: 'number', min: '1', max: '600', inputmode: 'numeric', value: String(A.erster), oninput: function (e) { A.erster = Math.max(1, parseInt(e.target.value, 10) || 1); zeitraumZeigen(); verwerfen(); } });
    var anzahl = h('input', { type: 'number', min: '1', max: '60', inputmode: 'numeric', value: String(A.anzahl), oninput: function (e) { A.anzahl = Math.min(60, Math.max(1, parseInt(e.target.value, 10) || 1)); zeitraumZeigen(); verwerfen(); } });
    var rumpf = auswahl([['fest30', '30 Tage (Standard, wie amtliches Formular)'], ['tatsaechlich', 'tatsächliche Monatslänge'], ['max30', 'höchstens 30 Tage']], A.rumpf,
      { onchange: function (e) { A.rumpf = e.target.value; verwerfen(); } });
    beginn.setAttribute('aria-describedby', 'abr-zeitraum'); erster.setAttribute('aria-describedby', 'abr-zeitraum'); anzahl.setAttribute('aria-describedby', 'abr-zeitraum');

    function zeitraumZeigen() {
      var bis = A.erster + A.anzahl - 1;
      zeitraumHinweis.textContent = 'Betreuungsmonat ' + A.erster + (A.anzahl > 1 ? '–' + bis : '') + ' = ' +
        fmt(monatsStart(A.beginn, A.erster)) + ' – ' + fmt(monatsEnde(A.beginn, bis)) + ' (ein Betreuungsmonat ist kein Kalendermonat).';
    }
    function verwerfen() {
      if (A.ergebnis) { A.ergebnis = null; A.antrag = null; A.antragOffen = false; leeren(ergebnisBox); }
    }
    function berechnen() {
      leeren(fehlerBox);
      if (!beginn.value || ausIso(beginn.value) === null) {
        fehlerBox.appendChild(h('p', { class: 'note-err', text: 'Bitte ein gültiges Datum bei „Betreuung seit“ eintragen.' }));
        beginn.focus();
        return;
      }
      var fall = fallAus(p.grund, p.tatbestaende, A.beginn);
      A.ergebnis = zeitraumAbrechnen(fall, A.erster, A.anzahl, A.rumpf);
      A.antrag = antragsZeilen(A.ergebnis);
      A.antragOffen = false;
      A.form.weg = A.ergebnis.zeilen.length && A.ergebnis.zeilen[A.ergebnis.zeilen.length - 1].vermoegen === 'mittellos' ? 'verwaltung' : 'betreute';
      A.form.eingr = '';
      ergebnisZeigen(true);
      ansage(A.ergebnis.zeilen.length ? 'Berechnet: ' + A.ergebnis.zeilen.length + (A.ergebnis.zeilen.length === 1 ? ' Betreuungsmonat' : ' Betreuungsmonate') + ', Summe ' + euro(A.ergebnis.summeCent) + '.'
        : 'Für diesen Zeitraum ergibt sich kein abrechenbarer Monat.');
    }

    function tatbestaendeZeigen() {
      leeren(tbBox);
      var zeilen = p.tatbestaende.slice().sort(function (a, b) { return a.datum - b.datum || a.nr - b.nr; }).map(function (t) {
        return h('tr', null, zelle('Datum', fmt(t.datum)), zelle('Tatbestand', TB_TEXT[t.typ]), zelle('Notiz', h('span', { class: 'muted', text: t.notiz })),
          zelle('', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-label': 'Tatbestand löschen: ' + TB_TEXT[t.typ] + ' ab ' + fmt(t.datum), text: '✕',
            onclick: function () { p.tatbestaende = p.tatbestaende.filter(function (x) { return x !== t; }); verwerfen(); tatbestaendeZeigen(); } }), 'tt-aktion'));
      });
      if (!zeilen.length) zeilen = [h('tr', null, h('td', { colspan: '4', class: 'muted tt-leer', text: 'Keine Tatbestände.' }))];
      tbBox.appendChild(uiTabelle([{ t: 'Datum' }, { t: 'Tatbestand' }, { t: 'Notiz' }, { t: '' }], zeilen, { karten: true, caption: 'Abrechnungsrelevante Tatbestände' }));
    }

    var tbDatum = h('input', { type: 'date' });
    var tbTyp = auswahl(Object.keys(TB_TEXT).map(function (k) { return [k, TB_TEXT[k]]; }), 'stationaer');
    var tbNotiz = h('input', { type: 'text', maxlength: '120' });
    var tbMeldung = h('div', { 'aria-live': 'polite' });
    function tbHinzu() {
      leeren(tbMeldung);
      var d = ausIso(tbDatum.value);
      if (d === null) { tbMeldung.appendChild(h('p', { class: 'note-err', text: 'Bitte ein Wirkungsdatum angeben.' })); tbDatum.focus(); return; }
      tbNr += 1;
      p.tatbestaende.push({ nr: tbNr, datum: d, typ: tbTyp.value, notiz: tbNotiz.value.trim() });
      tbNotiz.value = '';
      verwerfen(); tatbestaendeZeigen();
      tbMeldung.appendChild(h('p', { class: 'note-ok', text: 'Tatbestand hinzugefügt – bitte neu berechnen.' }));
    }

    function ergebnisZeigen(fokus) {
      leeren(ergebnisBox);
      var r = A.ergebnis;
      if (!r) return;
      if (!r.zeilen.length) {
        ergebnisBox.appendChild(h('p', { class: 'note', text: 'Für diesen Zeitraum ergibt sich kein abrechenbarer Monat (die Betreuung endete vorher).' }));
        return;
      }
      var zeilen = r.zeilen.map(function (l) {
        return h('tr', null, zelle('Monat', l.nr + '.'), zelle('Zeitraum', fmt(l.start) + ' – ' + fmt(l.ende), 'tt-zeitraum'), zelle('Stufe', l.stufe), zelle('Zeitstufe', l.zeitstufe),
          zelle('Aufenthalt', badgeAufenthalt(l.aufenthalt)), zelle('Vermögen', l.vermoegen === 'mittellos' ? 'mittellos' : 'bemittelt'),
          zelle('Satz', euro(l.satz * 100), 'num'), zelle('Tage', l.anteilig ? l.tage + '/' + l.monatTage : 'voll', 'num'),
          zelle('Betrag', h('strong', { text: euro(l.cent) }), 'num'));
      });
      var titel = h('h3', { class: 'tt-h2', tabindex: '-1', text: 'Berechnung' });
      ergebnisBox.appendChild(karte(titel,
        uiTabelle([{ t: 'Monat' }, { t: 'Zeitraum' }, { t: 'Stufe' }, { t: 'Zeitstufe' }, { t: 'Aufenthalt' }, { t: 'Vermögen' }, { t: 'Satz', num: 1 }, { t: 'Tage', num: 1 }, { t: 'Betrag', num: 1 }],
          zeilen, { caption: 'Berechnung je Betreuungsmonat', mobilKarten: true }),
        h('div', { class: 'tt-summe' },
          h('span', { class: 'muted', text: 'Zeitraum ' + fmt(r.zeilen[0].start) + ' – ' + fmt(r.zeilen[r.zeilen.length - 1].ende) + ' · Rechtsgrundlage §§ 7–10 VBVG' }),
          h('span', { class: 'total-line', text: 'Summe: ' + euro(r.summeCent) })),
        h('p', { class: 'note' }, h('strong', { text: 'Bayern: ' }),
          'Pauschalvergütungsanträge für Zeiträume ab 2026 müssen ab 01.01.2027 auf dem amtlichen Formular elektronisch (eBO/Mein Justizpostfach) eingereicht werden – bitte dafür den ',
          h('a', { href: '#bayern', onclick: function (e) { e.preventDefault(); var b = document.getElementById('bayern'); if (b) { b.scrollIntoView({ block: 'start' }); var t = b.querySelector('h3'); if (t) t.focus({ preventScroll: true }); } }, text: 'amtlichen Antrag unten' }),
          ' verwenden.')));
      ergebnisBox.appendChild(bayernKarte());
      tabellenHinweise(ergebnisBox);
      if (fokus) { titel.focus({ preventScroll: true }); titel.scrollIntoView({ block: 'start', behavior: bewegung() ? 'smooth' : 'auto' }); }
    }

    function bayernKarte() {
      var B = A.antrag, F = A.form;
      var k = h('section', { class: 'tt-card tt-amtlich', id: 'bayern' },
        h('div', { class: 'tt-eyebrow', text: 'Pflicht ab 01.01.2027 · § 16 BayFGV' }),
        h('h3', { class: 'tt-h2', tabindex: '-1', text: 'Amtlicher Vergütungsantrag (Bayern)' }),
        h('p', { class: 'muted', text: 'Tutela trägt die Abrechnung in das amtliche Formular der Anlage 2 BayFGV ein. Je Zeile höchstens ein Quartal; Wechsel von Vermögen, Aufenthalt oder Zeitstufe beginnen eine neue Zeile.' }));
      B.fehler.forEach(function (f) { k.appendChild(h('p', { class: 'note-err', text: f })); });
      if (B.fehler.length) return k;
      k.appendChild(uiTabelle([{ t: 'Datum von' }, { t: 'Datum bis' }, { t: 'Vermögensstatus' }, { t: 'Aufenthaltsort' }, { t: 'Dauer' }, { t: 'mtl. Pauschale', num: 1 }, { t: 'Betrag', num: 1 }],
        B.zeilen.map(antragsZeileTr), { caption: 'Formularzeilen des amtlichen Antrags', mobilKarten: true }));

      var nr = h('input', { type: 'text', maxlength: '40', value: F.rechnungsnr, oninput: function (e) { F.rechnungsnr = e.target.value; vorschauVerwerfen(); } });
      var datum = h('input', { type: 'date', value: F.datum, oninput: function (e) { F.datum = e.target.value; vorschauVerwerfen(); } });
      var weg = auswahl([['verwaltung', 'Auszahlung im Verwaltungsweg (Staatskasse, mittellos)'], ['staatskasse', 'Förmliche Festsetzung gegen die Staatskasse (mittellos)'], ['betreute', 'Förmliche Festsetzung gegen Betreute/Dritte (Vermögen)']], F.weg,
        { onchange: function (e) { F.weg = e.target.value; vorschauVerwerfen(); } });
      var eingr = auswahl([['', '– bitte wählen –'], ['keiner', 'Ein Antrag auf Eingruppierung wurde nicht gestellt'], ['bescheid', 'Eingruppierung durch Bescheid (Gericht/Datum aus den Betreuer-Stammdaten)']], F.eingr,
        { onchange: function (e) { F.eingr = e.target.value; eingrPruefen(); vorschauVerwerfen(); } });
      var dauer = h('input', { type: 'checkbox', id: neueId('dauer'), checked: F.dauer, onchange: function (e) { F.dauer = e.target.checked; vorschauVerwerfen(); } });
      var gez = h('input', { type: 'text', maxlength: '80', value: F.gezeichnet, oninput: function (e) { F.gezeichnet = e.target.value; vorschauVerwerfen(); } });
      var eingrMeldung = h('div', { 'aria-live': 'polite' });
      var knopf = h('button', { type: 'button', class: 'btn btn-primary', text: '📄 Amtlichen Antrag erzeugen (Vorschau)', onclick: vorschauErzeugen });
      var vorschau = h('div', { class: 'tt-vorschau-box' });

      function eingrFehler() {
        if (F.eingr === '') return 'Bitte bei „Eingruppierung“ ausdrücklich auswählen, ob ein Eingruppierungsantrag gestellt wurde.';
        if (F.eingr === 'bescheid') return 'Für „Eingruppierung durch Bescheid“ bitte Amtsgericht und Datum des Bescheids bei der Betreuerin/dem Betreuer eintragen (Stammdaten → Betreuer:innen).';
        return null;
      }
      function eingrPruefen() {
        leeren(eingrMeldung);
        var f = eingrFehler();
        if (f) eingrMeldung.appendChild(h('p', { class: 'note', text: f }));
        knopf.disabled = !!f;
      }
      function vorschauVerwerfen() { if (A.antragOffen) { A.antragOffen = false; leeren(vorschau); } }
      function vorschauErzeugen() {
        if (eingrFehler()) return;
        A.antragOffen = true;
        leeren(vorschau);
        var dok = antragsVorschau();
        vorschau.appendChild(dok);
        tabellenHinweise(vorschau);
        var t = dok.querySelector('.tt-dok-titel');
        if (t) { t.focus({ preventScroll: true }); }
        ansage('Antragsvorschau erzeugt: ' + A.antrag.zeilen.length + (A.antrag.zeilen.length === 1 ? ' Formularzeile' : ' Formularzeilen') + ', Gesamtbetrag ' + euro(A.antrag.summeCent) + '.');
        dok.scrollIntoView({ block: 'start', behavior: bewegung() ? 'smooth' : 'auto' });
      }

      k.appendChild(h('div', { class: 'form-grid tt-unten' },
        feld('Rechnungsnummer (optional)', nr), feld('Datum des Antrags', datum), feld('Ich bitte um', weg),
        feld('Eingruppierung (§ 8 Abs. 3 VBVG)', eingr),
        h('div', { class: 'fld' }, h('span', { class: 'fld-platz', 'aria-hidden': 'true' }), h('label', { class: 'tt-check', for: dauer.id }, dauer, ' zusätzlich Dauervergütungsfestsetzung')),
        feld('Elektronisch gezeichnet von', gez)));
      k.appendChild(h('p', { class: 'muted', text: 'Maßgeblich für den Festsetzungsweg ist der Vermögensstatus bei Antragstellung. Eingereicht wird über eBO bzw. Mein Justizpostfach – E-Mail und Fax sind dafür nicht zulässig. Die gezeichnete Person muss Inhaber:in des Postfachs sein.' }));
      k.appendChild(eingrMeldung);
      k.appendChild(h('div', { class: 'toolbar' }, knopf));
      k.appendChild(vorschau);
      eingrPruefen();
      if (A.antragOffen && !eingrFehler()) vorschau.appendChild(antragsVorschau());
      return k;
    }

    function antragsZeileTr(z) {
      return h('tr', null, zelle('Datum von', fmt(z.von)), zelle('Datum bis', fmt(z.bis)),
        zelle('Vermögensstatus', z.vermoegen === 'mittellos' ? 'mittellos' : 'nicht mittellos'),
        zelle('Aufenthaltsort', z.aufenthalt === 'stationaer' ? 'stationäre Einrichtung' : 'andere Wohnform'),
        zelle('Dauer', (z.abMonat13 ? 'ab 13. Monat' : '1. – 12. Monat') + (z.anteilig ? ' (anteilig)' : '')),
        zelle('mtl. Pauschale', euro(z.satz * 100), 'num'), zelle('Betrag', h('strong', { text: euro(z.cent) }), 'num'));
    }

    function antragsVorschau() {
      var B = A.antrag, F = A.form, r = A.ergebnis;
      var letzte = r.zeilen[r.zeilen.length - 1];
      var datum = ausIso(F.datum);
      function zeile(l, w) { return h('div', { class: 'tt-dok-feld' }, h('span', { class: 'tt-dok-l', text: l }), h('span', { class: 'tt-dok-w', text: w || '—' })); }
      function haken(an, text) { return h('li', { class: an ? 'an' : '' }, h('span', { class: 'tt-haken', 'aria-hidden': 'true', text: an ? '☒' : '☐' }), h('span', { class: 'sr-only', text: an ? 'angekreuzt: ' : 'nicht angekreuzt: ' }), text); }
      return h('article', { class: 'tt-dok', 'aria-label': 'Vorschau des amtlichen Vergütungsantrags' },
        h('p', { class: 'tt-dok-kopf', text: 'Anlage 2 BayFGV · Vorschau der Formulardaten' }),
        h('h4', { class: 'tt-dok-titel', tabindex: '-1', text: 'Antrag auf Vergütung – Berufsbetreuung' }),
        h('div', { class: 'tt-dok-raster' },
          zeile('Name/Betreuungsverein', BETREUER.nachname), zeile('Vorname', BETREUER.vorname), zeile('Telefonnummer', BETREUER.tel),
          zeile('Straße, Hausnummer', BETREUER.strasse), zeile('Postleitzahl, Ort', BETREUER.plz + ' ' + BETREUER.ort),
          zeile('An das', p.gericht + ' – Betreuungsgericht –'), zeile('Aktenzeichen', p.az), zeile('evtl. Rechnungsnummer', F.rechnungsnr.trim()),
          zeile('Datum', datum !== null ? fmt(datum) : ''), zeile('Name betreute Person', p.vorname + ' ' + p.nachname),
          zeile('Abrechnungszeitraum', fmt(B.zeilen[0].von) + ' – ' + fmt(B.zeilen[B.zeilen.length - 1].bis)),
          zeile('Vergütungsstufe', letzte.stufe.indexOf('2') >= 0 ? '2' : '1'),
          zeile('Eingruppierung', F.eingr === 'keiner' ? 'Ein Antrag auf Eingruppierung wurde nicht gestellt' : '')),
        uiTabelle([{ t: 'Datum von' }, { t: 'Datum bis' }, { t: 'Vermögensstatus' }, { t: 'Aufenthaltsort' }, { t: 'Dauer' }, { t: 'mtl. Pauschale', num: 1 }, { t: 'Betrag', num: 1 }],
          B.zeilen.map(antragsZeileTr), { caption: 'Zeilen im Formular', mobilKarten: true }),
        h('p', { class: 'tt-dok-gesamt' }, 'Gesamtbetrag ', h('strong', { text: euro(B.summeCent) })),
        h('ul', { class: 'tt-dok-haken' },
          haken(F.weg === 'verwaltung', 'Auszahlung im Verwaltungsweg'),
          haken(F.weg === 'staatskasse', 'Förmliche Festsetzung gegen die Staatskasse'),
          haken(F.weg === 'betreute', 'Förmliche Festsetzung gegen Betreute/Dritte'),
          haken(F.dauer, 'Dauervergütungsantrag')),
        h('div', { class: 'tt-dok-raster' },
          zeile('Kontoinhaber', BETREUER.name), zeile('IBAN', BETREUER.iban + ' (Platzhalter)'),
          zeile('Elektronisch gezeichnet', (F.gezeichnet.trim() || BETREUER.name))),
        h('p', { class: 'note tt-dok-fuss', text: 'Im echten Tutela entsteht daraus das amtliche PDF (statisch, ohne Skript) und wird in der Akte unter „Dokumente“ abgelegt. Eingereicht wird über eBO bzw. Mein Justizpostfach.' }));
    }

    var inhalt = [
      seitenkopf('Pauschalierte Vergütungsabrechnung'),
      karte(
        h('div', { class: 'form-grid' },
          feld('Betreute:r', sel, 'fld-voll'),
          feld('Betreuung seit (Wirksamwerden)', beginn), feld('ab Betreuungsmonat', erster), feld('Anzahl Monate', anzahl), feld('Rumpfmonat-Teiler', rumpf)),
        zeitraumHinweis,
        h('div', { class: 'toolbar' }, h('button', { type: 'button', class: 'btn btn-primary', text: 'Berechnen', onclick: berechnen })),
        fehlerBox),
      karte(
        h('h3', { class: 'tt-h2', text: 'Abrechnungsrelevante Tatbestände' }),
        h('p', { class: 'muted' }, 'Chronologische Liste. Bei echten Änderungen bitte einen ', h('em', { text: 'neuen' }), ' Tatbestand ab dem Wirkungsdatum anlegen (nicht den alten ändern).'),
        tbBox,
        h('div', { class: 'form-grid tt-unten' },
          feld('Datum (Wirkung)', tbDatum), feld('Tatbestand', tbTyp, 'fld-2'), feld('Notiz (optional)', tbNotiz),
          h('div', { class: 'fld' }, h('span', { class: 'fld-platz', 'aria-hidden': 'true' }), h('button', { type: 'button', class: 'btn btn-primary', text: '+ Hinzufügen', onclick: tbHinzu }))),
        tbMeldung),
      ergebnisBox
    ];
    zeitraumZeigen();
    tatbestaendeZeigen();
    if (A.ergebnis) ergebnisZeigen(false);
    return inhalt;
  }

  /* =====================================================================
     ANSICHT: Berichte ans Gericht (Jahresbericht)
     ===================================================================== */
  var BEISPIEL = {
    kontakte: 'Monatliche Hausbesuche (insgesamt 11), dazu Telefonate nach Bedarf. Persönlicher Eindruck: zugewandt, im Alltag zunehmend sicher.',
    ziele: 'Umzug in eine passende Wohnform ist umgesetzt; Renten- und Kostenfragen sind geklärt. Beabsichtigt: Antrag auf Pflegegrad-Überprüfung.',
    gegenWillen: 'Keine.',
    erforderlichGruende: 'Die Betreuung ist im bisherigen Umfang weiter erforderlich, weil Behörden- und Vermögensangelegenheiten nicht selbstständig erledigt werden können.',
    einwilligung: 'Nicht angeordnet.',
    sichtweise: 'Der Betreute ist mit der Betreuung einverstanden und wünscht, dass sie in dieser Form fortgeführt wird.'
  };

  function berichtNeu(p) {
    return {
      pid: p.id, amtsgericht: p.gericht, aktenzeichen: p.az,
      von: p.letzterBericht !== null ? iso(p.letzterBericht) : iso(p.beginn), bis: iso(p.berichtFaellig || HEUTE), erstellt: iso(HEUTE),
      aufgabenkreise: p.aufgabenkreise.map(function (a) { return a[0]; }).join(', '),
      kontakte: '', ziele: '', gegenWillen: '', entwicklung: '',
      verhaeltnisse: p.situation.verhaeltnisse, wohnen: p.situation.wohnen, gesundheit: p.situation.gesundheit,
      erforderlich: 'ja', erforderlichGruende: '', vorschlag: '', einwilligung: '', ehrenamt: '', ehrenamtGrund: '',
      sichtweise: '', besprochen: '', nichtBesprochenGrund: '', wuensche: '', sonstiges: ''
    };
  }

  function ansichtBerichte(id) {
    if (id && person(id) && !istBeendet(person(id))) { S.ber.pid = id; if (S.ber.bericht && S.ber.bericht.pid !== id) S.ber.bericht = null; }
    var editorBox = h('div');

    var faellig = PERSONEN.filter(function (p) { return !istBeendet(p) && p.berichtFaellig !== null; })
      .sort(function (a, b) { return a.berichtFaellig - b.berichtFaellig; })
      .map(function (p) {
        var tage = p.berichtFaellig - HEUTE;
        var badge = tage < 0 ? h('span', { class: 'badge badge-err', text: 'überfällig (' + (-tage) + ' T)' })
          : tage <= 30 ? h('span', { class: 'badge badge-warn', text: 'fällig in ' + tage + ' T' }) : h('span', { class: 'badge', text: 'in ' + tage + ' T' });
        return h('tr', null, zelle('Betreute:r', anzeigeName(p)), zelle('Berichtsart', p.berichtArt || 'Jahresbericht'), zelle('Fällig am', fmt(p.berichtFaellig)), zelle('Status', badge));
      });

    var sel = auswahl(personenOptionen().filter(function (o) { return !istBeendet(person(+o[0])); }), String(S.ber.pid), { onchange: function (e) { location.hash = '#/berichte/' + e.target.value; } });
    var art = auswahl([['jahr', 'Jahresbericht'], ['anfang', 'Anfangsbericht (im Test verfügbar)', true], ['schluss', 'Schlussbericht (im Test verfügbar)', true]], 'jahr');

    function entwurf() {
      S.ber.bericht = berichtNeu(person(S.ber.pid));
      editorZeigen(true);
    }

    function editorZeigen(fokus) {
      leeren(editorBox);
      var b = S.ber.bericht;
      if (!b) return;
      var p = person(b.pid);
      var pflichtBox = h('div', { class: 'tt-pflicht' });
      var letzteFehlend = null;
      var vorschau = h('div', { class: 'tt-bericht-vorschau' });
      var felder = {};

      function aktualisieren() {
        var fehlend = fehlendePflichtangaben(b);
        grund.hidden = b.besprochen !== 'nein';
        vorschauZeichnen(fehlend.length > 0);
        var schluessel = fehlend.join('|');
        if (schluessel === letzteFehlend) return;
        var ersterLauf = letzteFehlend === null;
        letzteFehlend = schluessel;
        if (!ersterLauf) ansage(fehlend.length ? 'Noch ' + fehlend.length + (fehlend.length === 1 ? ' Pflichtangabe' : ' Pflichtangaben') + ' offen.' : 'Alle Pflichtangaben vollständig – der Entwurf-Stempel ist entfernt.');
        leeren(pflichtBox);
        if (fehlend.length) {
          pflichtBox.className = 'tt-pflicht note note-pflicht';
          pflichtBox.appendChild(h('strong', { text: 'Noch offen – gesetzliche Pflichtangaben (§ 1863 BGB): ' + fehlend.length }));
          pflichtBox.appendChild(h('ul', null, fehlend.map(function (x) { return h('li', { text: x }); })));
          pflichtBox.appendChild(h('span', { class: 'muted', text: 'Bis alles ausgefüllt ist, wird das PDF als „Entwurf“ gekennzeichnet und kann nicht abgelegt oder versandt werden. Platzhalter in eckigen Klammern [ … ] gelten als nicht ausgefüllt.' }));
        } else {
          pflichtBox.className = 'tt-pflicht note note-voll';
          pflichtBox.appendChild(h('span', { class: 'badge badge-stat', text: 'vollständig' }));
          pflichtBox.appendChild(document.createTextNode(' Alle gesetzlichen Pflichtangaben nach § 1863 BGB sind enthalten.'));
        }
      }

      function text(name, label, zeilen, hinweis) {
        var ta = h('textarea', { rows: String(zeilen || 3), value: b[name], oninput: function (e) { b[name] = e.target.value; aktualisieren(); } });
        felder[name] = ta;
        var f = feld(label, ta);
        if (hinweis) { ta.setAttribute('placeholder', hinweis); }
        return f;
      }
      function eingabe(name, label, typ) {
        var inp = h('input', { type: typ || 'text', value: b[name], oninput: function (e) { b[name] = e.target.value; aktualisieren(); } });
        felder[name] = inp;
        return feld(label, inp);
      }
      function wahl(name, label, opts) {
        var s = auswahl(opts, b[name], { onchange: function (e) { b[name] = e.target.value; aktualisieren(); } });
        felder[name] = s;
        return feld(label, s);
      }
      function zwischen(t, norm) { return h('h4', { class: 'tt-zwischen' }, t + ' ', h('span', { class: 'muted', text: norm })); }

      var grund = h('div', null, text('nichtBesprochenGrund', 'Grund (erhebliche gesundheitliche Nachteile zu besorgen bzw. offensichtlich nicht in der Lage, den Inhalt zur Kenntnis zu nehmen)', 2));

      function vorschauZeichnen(entwurfAn) {
        leeren(vorschau);
        function abschnitt(titel, wert, pflicht) {
          var leer = pflicht ? offen(wert) : !(wert && wert.trim());
          return h('section', { class: 'tt-dok-abschnitt' }, h('h5', { text: titel }),
            h('p', { class: leer && pflicht ? 'tt-dok-offen' : null, text: leer ? (pflicht ? '[noch offen]' : '—') : wert }));
        }
        var von = ausIso(b.von), bis = ausIso(b.bis), erst = ausIso(b.erstellt);
        var ehrenamtText = b.ehrenamt === '' ? '' : (b.ehrenamt === 'ja' ? 'Ja' : 'Nein') + (b.ehrenamtGrund.trim() ? ' – ' + b.ehrenamtGrund.trim() : '');
        var bespr = b.besprochen === '' ? '' : b.besprochen === 'ja' ? 'Der Bericht wurde mit dem Betreuten besprochen.' : 'Nicht besprochen. Grund: ' + (b.nichtBesprochenGrund.trim() || '[noch offen]');
        var dok = h('article', { class: 'tt-dok tt-dok-bericht' + (entwurfAn ? ' ist-entwurf' : ''), 'aria-label': 'Vorschau des Berichts' + (entwurfAn ? ' (Entwurf)' : '') },
          entwurfAn ? h('div', { class: 'tt-stempel', 'aria-hidden': 'true', text: 'ENTWURF' }) : null,
          entwurfAn ? h('p', { class: 'sr-only', text: 'Status: Entwurf, Pflichtangaben fehlen.' }) : h('p', { class: 'sr-only', text: 'Status: vollständig.' }),
          h('p', { class: 'tt-dok-kopf', text: 'An das ' + (b.amtsgericht.trim() || '[Amtsgericht]') + ' – Betreuungsgericht –' }),
          h('p', { class: 'tt-dok-meta', text: 'Az. ' + (b.aktenzeichen.trim() || '[Aktenzeichen]') + ' · erstellt ' + (erst !== null ? fmt(erst) : '—') }),
          h('h4', { class: 'tt-dok-titel', text: 'Jahresbericht (§\u00a01863 Abs. 3 BGB)' }),
          h('p', { class: 'tt-dok-meta', text: 'Betreute Person: ' + p.vorname + ' ' + p.nachname + ' · Berichtszeitraum ' + (von !== null && bis !== null ? fmt(von) + ' – ' + fmt(bis) : '[offen]') }),
          abschnitt('1. Persönliche Kontakte und persönlicher Eindruck', b.kontakte, true),
          abschnitt('2. Umsetzung der Betreuungsziele und Maßnahmen', b.ziele, true),
          abschnitt('Maßnahmen gegen den Willen des Betreuten', b.gegenWillen, true),
          abschnitt('3. Weitere Erforderlichkeit', (b.erforderlich === 'ja' ? 'Weiterhin erforderlich. ' : 'Nicht mehr (in vollem Umfang) erforderlich. ') + (offen(b.erforderlichGruende) ? '' : b.erforderlichGruende), true),
          abschnitt('Einwilligungsvorbehalt', b.einwilligung, true),
          abschnitt('4. Künftig ehrenamtliche Führung möglich?', ehrenamtText, true),
          abschnitt('5. Sichtweise des Betreuten', b.sichtweise, true),
          abschnitt('Besprechung mit dem Betreuten', bespr, true),
          b.sonstiges.trim() ? abschnitt('Sonstiges', b.sonstiges, false) : null,
          h('p', { class: 'tt-dok-unterschrift', text: BETREUER.name + ', Berufsbetreuer' }));
        // Abschnitt 3: Gründe fehlen → als offen markieren
        if (offen(b.erforderlichGruende)) {
          var p3 = dok.querySelectorAll('.tt-dok-abschnitt')[3].querySelector('p');
          p3.className = 'tt-dok-offen';
          p3.textContent = (b.erforderlich === 'ja' ? 'Weiterhin erforderlich. ' : 'Nicht mehr (in vollem Umfang) erforderlich. ') + '[Gründe noch offen]';
        }
        vorschau.appendChild(dok);
      }

      function beispiel() {
        Object.keys(BEISPIEL).forEach(function (k) { b[k] = BEISPIEL[k]; if (felder[k]) felder[k].value = BEISPIEL[k]; });
        b.ehrenamt = 'nein'; felder.ehrenamt.value = 'nein';
        b.besprochen = 'ja'; felder.besprochen.value = 'ja';
        aktualisieren();
      }

      var titel = h('h3', { class: 'tt-h2', tabindex: '-1', text: 'Jahresbericht (§\u00a01863 Abs. 3 BGB) · ' + anzeigeName(p) });
      var form = h('div', { class: 'tt-bericht-form' },
        h('div', { class: 'form-grid' },
          eingabe('amtsgericht', 'Amtsgericht'), eingabe('aktenzeichen', 'Aktenzeichen'),
          eingabe('von', 'Zeitraum von', 'date'), eingabe('bis', 'Zeitraum bis', 'date'),
          eingabe('erstellt', 'Erstelldatum', 'date'), eingabe('aufgabenkreise', 'Aufgabenkreise')),
        pflichtBox,
        h('div', { class: 'toolbar' }, h('button', { type: 'button', class: 'btn btn-ghost', text: '✎ Beispieltexte einsetzen', onclick: beispiel })),
        zwischen('1. Persönliche Kontakte und persönlicher Eindruck', '(§ 1863 Abs. 3 S. 3 Nr. 1)'),
        text('kontakte', 'Art, Umfang und Anlass der Kontakte (z. B. Hausbesuche, Telefonate, Anzahl) und Ihr persönlicher Eindruck', 3),
        zwischen('2. Umsetzung der Betreuungsziele und Maßnahmen', '(Nr. 2)'),
        text('ziele', 'Umsetzung der bisherigen Ziele, durchgeführte und beabsichtigte Maßnahmen', 4),
        text('gegenWillen', 'Maßnahmen gegen den Willen des Betreuten (ausdrücklich angeben, auch „Keine.“)', 2),
        text('entwicklung', 'Entwicklung im Berichtszeitraum (optional)', 2),
        h('details', { class: 'tt-aufklapp' }, h('summary', { text: 'Persönliche Situation (aus der Akte vorbelegt – bitte prüfen, wird mitgedruckt)' }),
          text('verhaeltnisse', 'Persönliche Verhältnisse', 2), text('wohnen', 'Wohnsituation', 2), text('gesundheit', 'Gesundheitliche Situation', 2)),
        zwischen('3. Weitere Erforderlichkeit der Betreuung und des Einwilligungsvorbehalts', '(Nr. 3)'),
        h('div', { class: 'form-grid' }, wahl('erforderlich', 'Betreuung', [['ja', 'weiterhin erforderlich'], ['nein', 'nicht mehr (in vollem Umfang) erforderlich']])),
        text('erforderlichGruende', 'Gründe – auch hinsichtlich des Umfangs', 3),
        text('vorschlag', 'Vorschlag zur Änderung der Aufgabenkreise (optional)', 2),
        text('einwilligung', 'Einwilligungsvorbehalt (Erforderlichkeit und Umfang bzw. „nicht angeordnet“)', 2),
        zwischen('4. Künftig ehrenamtliche Führung möglich?', '(Nr. 4)'),
        h('div', { class: 'form-grid' }, wahl('ehrenamt', 'Kann die Betreuung künftig ehrenamtlich geführt werden?', [['', '– bitte angeben –'], ['nein', 'nein'], ['ja', 'ja']])),
        text('ehrenamtGrund', 'Begründung (empfohlen)', 2),
        zwischen('5. Sichtweise des Betreuten', '(Nr. 5 – zu den Punkten 1 bis 4)'),
        text('sichtweise', 'Sichtweise des Betreuten', 3),
        h('div', { class: 'form-grid' }, wahl('besprochen', 'Bericht mit dem Betreuten besprochen? (§ 1863 Abs. 3 S. 2)', [['', '– bitte angeben –'], ['ja', 'ja'], ['nein', 'nein']])),
        grund,
        text('sonstiges', 'Sonstiges (optional)', 2),
        h('div', { class: 'toolbar' },
          h('button', { type: 'button', class: 'btn btn-primary', text: '💾 Speichern', onclick: function () { toast('In der Demo wird nichts gespeichert – im kostenlosen Test landet der Bericht in der Akte.', true); } }),
          h('button', { type: 'button', class: 'btn btn-accent', text: '📄 PDF erzeugen', onclick: function () { nichtEnthalten('PDF erzeugen'); } })),
        h('p', { class: 'muted', text: 'Einreichung beim Gericht: unterschrieben per Post oder elektronisch über einen sicheren Übermittlungsweg (eBO, Mein Justizpostfach). Eine einfache E-Mail ist dafür nicht zulässig.' }));

      editorBox.appendChild(h('section', { class: 'tt-card' }, titel,
        h('div', { class: 'tt-bericht-raster' }, form,
          h('div', { class: 'tt-bericht-seite' }, h('p', { class: 'tt-eyebrow', text: 'Vorschau' }), vorschau))));
      aktualisieren();
      if (fokus) { titel.focus({ preventScroll: true }); titel.scrollIntoView({ block: 'start', behavior: bewegung() ? 'smooth' : 'auto' }); }
    }

    var inhalt = [
      seitenkopf('Berichte an das Betreuungsgericht'),
      h('div', { class: 'note tt-abstand', text: 'Anfangs-, Jahres- und Schlussbericht nach § 1863 BGB. Vorausgefülltes Formular → amtliches PDF, ablegbar und per Post/E-Mail versendbar.' }),
      karte(h('h3', { class: 'tt-h2', text: '⏰ Fälligkeiten' }),
        uiTabelle([{ t: 'Betreute:r' }, { t: 'Berichtsart' }, { t: 'Fällig am' }, { t: 'Status' }], faellig, { karten: true, caption: 'Fälligkeiten' })),
      karte(h('h3', { class: 'tt-h2', text: 'Neuer Bericht' }),
        h('div', { class: 'form-grid' }, feld('Betreute:r', sel), feld('Berichtsart', art),
          h('div', { class: 'fld' }, h('span', { class: 'fld-platz', 'aria-hidden': 'true' }), h('button', { type: 'button', class: 'btn btn-accent', text: 'Entwurf erzeugen', onclick: entwurf })))),
      editorBox
    ];
    if (S.ber.bericht) editorZeigen(false);
    return inhalt;
  }

  /* =====================================================================
     ANSICHT: Vermögensverwaltung
     ===================================================================== */
  var BEREICH_TEXT = { Girokonto: 'Girokonto', Bargeld: 'Bargeld', Sparvermoegen: 'Sparvermögen' };

  function ansichtVermoegen(id) {
    var V = S.verm;
    if (id && person(id) && id !== V.pid) { V.pid = id; V.konto = person(id).konten[0].id; V.meldung = ''; V.neu = null; }
    var p = person(V.pid);
    var kontenBox = h('div'), buchBox = h('div');
    var meldung = h('div', { class: 'tt-meldung' });

    var sel = auswahl(personenOptionen(), String(p.id), { onchange: function (e) { location.hash = '#/vermoegen/' + e.target.value; } });

    function konto() { for (var i = 0; i < p.konten.length; i++) if (p.konten[i].id === V.konto) return p.konten[i]; return p.konten[0]; }

    function kontenZeigen() {
      leeren(kontenBox);
      var zeilen = p.konten.map(function (k) {
        var aktiv = k.id === konto().id;
        return h('tr', { class: aktiv ? 'ist-gewaehlt' : null },
          zelle('Bereich', BEREICH_TEXT[k.bereich] || k.bereich), zelle('Konto', h('strong', { text: k.name })), zelle('IBAN/Nr.', k.nr || '–'),
          zelle('Kontostand', euro(kontostand(k)), 'num'),
          zelle('', h('button', { type: 'button', class: 'btn btn-ghost btn-sm', 'aria-pressed': aktiv ? 'true' : 'false', text: 'Buchungen →',
            onclick: function () { V.konto = k.id; V.meldung = ''; V.neu = null; kontenZeigen(); buchungenZeigen(); var t = buchBox.querySelector('h3'); if (t) { t.focus({ preventScroll: true }); t.scrollIntoView({ block: 'start', behavior: bewegung() ? 'smooth' : 'auto' }); } } }), 'tt-aktion'));
      });
      var tfoot = h('tfoot', null, h('tr', null, h('td', { colspan: '3', class: 'tt-rechts' }, h('strong', { text: 'Reinvermögen' })),
        h('td', { class: 'num', 'data-label': 'Reinvermögen' }, h('strong', { text: euro(vermoegenSumme(p)) })), h('td')));
      kontenBox.appendChild(uiTabelle([{ t: 'Bereich' }, { t: 'Konto' }, { t: 'IBAN/Nr.' }, { t: 'Kontostand', num: 1 }, { t: '' }], zeilen, { karten: true, caption: 'Konten', tfoot: tfoot }));
    }

    function buchungenZeigen() {
      leeren(buchBox);
      var k = konto();
      var lauf = 0;
      var liste = k.buchungen.slice().sort(function (a, b) { return a.datum - b.datum || a.nr - b.nr; });
      var zeilen = liste.map(function (b) {
        lauf += b.art === 'Einnahme' ? b.cent : -b.cent;
        return h('tr', { class: V.neu === b.nr ? 'ist-neu' : null },
          zelle('Datum', fmt(b.datum)), zelle('Vorgang', b.vorgang || '–', 'tt-umbruch'), zelle('Art', b.art), zelle('Kategorie', b.kategorie),
          zelle('Betrag', (b.art === 'Einnahme' ? '+' : '−') + zahl(b.cent) + ' €', 'num ' + (b.art === 'Einnahme' ? 'tt-plus' : 'tt-minus')),
          zelle('Saldo', zahl(lauf) + ' €', 'num'));
      });

      var datum = h('input', { type: 'date', value: iso(HEUTE), required: true });
      var art = auswahl([['Einnahme', 'Einnahme'], ['Ausgabe', 'Ausgabe']], 'Ausgabe');
      var kat = h('select');
      function katFuellen() {
        leeren(kat);
        kat.appendChild(h('option', { value: '', text: '– ohne Kategorie –' }));
        KATEGORIEN[art.value].forEach(function (c) { kat.appendChild(h('option', { value: c, text: c })); });
      }
      art.addEventListener('change', katFuellen);
      katFuellen();
      var vorgang = h('input', { type: 'text', maxlength: '80', placeholder: 'z. B. Miete Dezember' });
      var betrag = h('input', { type: 'text', inputmode: 'decimal', placeholder: '0,00', autocomplete: 'off' });
      var fehler = h('div', { 'aria-live': 'polite' });

      function buchen() {
        leeren(fehler);
        var d = ausIso(datum.value);
        var roh = betrag.value.trim().replace(/\s/g, '').replace(/€/g, '');
        if (/^\d{1,3}(\.\d{3})+(,\d{1,2})?$/.test(roh)) roh = roh.replace(/\./g, '');
        roh = roh.replace(',', '.');
        var wert = /^\d+(\.\d{1,2})?$/.test(roh) ? Math.round(parseFloat(roh) * 100) : NaN;
        var probleme = [];
        if (d === null) probleme.push('Bitte ein gültiges Datum angeben.');
        if (!(wert > 0)) probleme.push('Bitte einen Betrag größer als 0 angeben (z. B. 125,50).');
        else if (wert > 100000000) probleme.push('Der Betrag ist für die Demo zu groß.');
        if (probleme.length) {
          probleme.forEach(function (t) { fehler.appendChild(h('p', { class: 'note-err', text: t })); });
          (d === null ? datum : betrag).focus();
          return;
        }
        bNr += 1;
        k.buchungen.push({ nr: bNr, datum: d, art: art.value, kategorie: kat.value || '–', vorgang: vorgang.value.trim(), cent: wert });
        V.neu = bNr;
        V.meldung = 'Buchung erfasst: ' + (art.value === 'Einnahme' ? '+' : '−') + zahl(wert) + ' €. Neuer Kontostand „' + k.name + '“: ' + euro(kontostand(k)) + '.';
        kontenZeigen(); buchungenZeigen();
        ansage(V.meldung);
      }

      buchBox.appendChild(h('section', { class: 'tt-card' },
        h('h3', { class: 'tt-h2', tabindex: '-1', text: 'Buchungen: ' + k.name }),
        uiTabelle([{ t: 'Datum' }, { t: 'Vorgang' }, { t: 'Art' }, { t: 'Kategorie' }, { t: 'Betrag', num: 1 }, { t: 'Saldo', num: 1 }], zeilen, { karten: true, caption: 'Buchungen ' + k.name }),
        h('h4', { class: 'tt-zwischen', text: 'Buchung erfassen' }),
        h('div', { class: 'form-grid tt-unten' },
          feld('Datum', datum), feld('Art', art), feld('Kategorie (freiwillig)', kat), feld('Vorgang', vorgang), feld('Betrag €', betrag),
          h('div', { class: 'fld' }, h('span', { class: 'fld-platz', 'aria-hidden': 'true' }), h('button', { type: 'button', class: 'btn btn-primary', text: '+ Buchen', onclick: buchen }))),
        fehler));
      leeren(meldung);
      if (V.meldung) meldung.appendChild(h('p', { class: 'note-ok', text: V.meldung }));
      buchBox.firstChild.appendChild(meldung);
      [vorgang, betrag].forEach(function (inp) { inp.addEventListener('keydown', function (e) { if (e.key === 'Enter') { e.preventDefault(); buchen(); } }); });
    }

    kontenZeigen();
    buchungenZeigen();
    return [
      seitenkopf('Vermögensverwaltung'),
      karte(feld('Betreute:r', sel)),
      h('section', { class: 'tt-card tt-card-flach' }, kontenBox),
      buchBox,
      h('p', { class: 'muted tt-klein', text: 'Im vollen Tutela folgen daraus Rechnungslegung, Vermögensverzeichnis, Kategorien-Auswertung, Budget und DATEV-Export.' })
    ];
  }

  /* =====================================================================
     Router
     ===================================================================== */
  function bewegung() { return !window.matchMedia('(prefers-reduced-motion: reduce)').matches; }

  var ANSICHTEN = {
    uebersicht: ansichtUebersicht, betreute: ansichtBetreute, fallakte: ansichtFallakte,
    abrechnung: ansichtAbrechnung, berichte: ansichtBerichte, vermoegen: ansichtVermoegen
  };
  var erstesRendern = true;

  function route() {
    var m = /^#\/([a-z]+)(?:\/(\d+))?$/.exec(location.hash || '');
    var view = m && ANSICHTEN[m[1]] ? m[1] : 'uebersicht';
    var id = m && m[2] ? parseInt(m[2], 10) : null;
    return { view: view, id: id };
  }

  function render() {
    var r = route();
    leeren(ansicht);
    anhaengen(ansicht, ANSICHTEN[r.view](r.id));
    tabellenHinweise(ansicht);
    navMarkieren(r.view);
    document.title = 'Tutela Demo – Betreuungssoftware ausprobieren | 3xb.me';
    if (!erstesRendern) {
      var t = ansicht.querySelector('.tt-seitentitel');
      var app = document.getElementById('tt-app');
      var oben = app.getBoundingClientRect().top;
      if (oben < 0 || oben > window.innerHeight * 0.6) app.scrollIntoView({ block: 'start' });
      if (t) t.focus({ preventScroll: true });
    }
    erstesRendern = false;
  }

  /* Wischhinweis nur zeigen, wenn eine Tabelle wirklich breiter ist als ihr Container */
  function tabellenHinweise(bereich) {
    Array.prototype.forEach.call(bereich.querySelectorAll('.tt-scrollbox'), function (box) {
      var s = box.querySelector('.tt-scroll');
      box.classList.toggle('ist-breit', s.scrollWidth > s.clientWidth + 1);
    });
  }
  var resizeTimer = null;
  window.addEventListener('resize', function () { clearTimeout(resizeTimer); resizeTimer = setTimeout(function () { tabellenHinweise(ansicht); }, 120); });

  window.addEventListener('hashchange', function () {
    var hsh = location.hash || '';
    if (hsh === '' || hsh.indexOf('#/') === 0) render();
  });
  navAufbauen();
  mobilAnpassen();
  render();
})(typeof window !== 'undefined' ? window : globalThis);
