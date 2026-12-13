/* PDF verkleinern – Bedienung (3xb.me). Dateien bleiben im Browser; nichts wird gesendet. */
(function () {
  'use strict';
  var d = document, box = d.getElementById('pv');
  if (!box) return;
  var $ = function (s, c) { return (c || d).querySelector(s); };
  var STUFEN = { leicht: { dpi: 300, q: 0.85 }, ausgewogen: { dpi: 200, q: 0.75 }, stark: { dpi: 150, q: 0.6 } };
  var MAX_BYTES = 300 * 1024 * 1024;
  var eingabe = $('#pv-datei'), zone = $('.pv-zone', box), liste = $('.pv-liste', box), leeren = $('#pv-leeren');
  var hinweisAlt = $('#pv-alt', box);
  var arbeiter = null, warteschlange = [], laeuft = null, naechsteId = 1, eintraege = [];
  var arbeiterBereit = null;

  function groesse(b) {
    if (b < 1024 * 1024) return Math.max(1, Math.round(b / 1024)) + ' KB';
    return (b / 1024 / 1024).toFixed(b < 10 * 1024 * 1024 ? 1 : 0).replace('.', ',') + ' MB';
  }
  function stufe() { var r = $('input[name="pv-stufe"]:checked', box); return STUFEN[r ? r.value : 'ausgewogen'] || STUFEN.ausgewogen; }
  function el(tag, cls, text) { var e = d.createElement(tag); if (cls) e.className = cls; if (text != null) e.textContent = text; return e; }

  var FEHLER = {
    verschluesselt: 'Die PDF ist mit einem Kennwort oder Rechteschutz gesichert. Bitte zuerst eine ungeschützte Fassung speichern (z. B. „Drucken als PDF“) und diese verkleinern.',
    unlesbar: 'Diese Datei lässt sich nicht als PDF lesen. Ist sie beschädigt oder gar keine PDF?',
    pruefung: 'Das Ergebnis hat die Gegenprobe nicht bestanden. Zur Sicherheit wird es nicht angeboten; bitte das Original verwenden.',
    gross: 'Die Datei ist größer als 300 MB. So große Dateien kann der Browser nicht zuverlässig verarbeiten.',
    keinpdf: 'Das ist keine PDF-Datei.',
    speicher: 'Dem Browser ist dabei der Arbeitsspeicher ausgegangen. Bitte andere Tabs schließen oder die Datei an einem Computer verkleinern.'
  };

  /* Rechenwerk: bevorzugt im Worker, sonst im Fenster (ältere Browser ohne OffscreenCanvas) */
  function fensterWerk() {
    if (fensterWerk.p) return fensterWerk.p;
    fensterWerk.p = new Promise(function (ok, nein) {
      var n = 0, quellen = [box.getAttribute('data-lib'), box.getAttribute('data-kern')];
      quellen.forEach(function (src, i) {
        var s = d.createElement('script'); s.src = src; s.async = false;
        s.onload = function () { if (++n === quellen.length) ok(); };
        s.onerror = nein; d.head.appendChild(s);
      });
    });
    return fensterWerk.p;
  }
  function starteArbeiter() {
    if (arbeiterBereit) return arbeiterBereit;
    arbeiterBereit = new Promise(function (ok) {
      if (typeof Worker === 'undefined') { ok(false); return; }
      try { arbeiter = new Worker(box.getAttribute('data-arbeiter')); } catch (e) { ok(false); return; }
      var zeit = setTimeout(function () { ok(false); }, 15000);
      arbeiter.onerror = function () { clearTimeout(zeit); ok(false); };
      arbeiter.onmessage = function (e) {
        var m = e.data;
        if (m.art === 'bereit') { clearTimeout(zeit); if (!m.ok) { arbeiter.terminate(); arbeiter = null; } ok(!!m.ok); return; }
        if (!laeuft || m.id !== laeuft.id) return;
        if (m.art === 'stand') zeigeStand(laeuft, m.text, m.anteil);
        else if (m.art === 'fertig') fertig(laeuft, new Uint8Array(m.bytes), m.bericht);
        else if (m.art === 'fehler') fehler(laeuft, m.code);
      };
    });
    return arbeiterBereit;
  }

  function weiter() {
    if (laeuft || !warteschlange.length) return;
    laeuft = warteschlange.shift();
    var e = laeuft;
    zeigeStand(e, 'Wird gelesen', 0.02);
    starteArbeiter().then(function (imWorker) {
      if (e.weg) { laeuft = null; weiter(); return; }
      var opt = stufe();
      e.stufe = opt;
      if (imWorker) {
        var kopie = e.original.slice(0);
        arbeiter.onerror = function () { if (laeuft === e) fehler(e, 'speicher'); arbeiter = null; arbeiterBereit = null; };
        arbeiter.postMessage({ id: e.id, bytes: kopie.buffer, opt: opt }, [kopie.buffer]);
      } else {
        fensterWerk().then(function () {
          return window.PdfKern.verkleinern(e.original.slice(0), opt, function (t, a) { zeigeStand(e, t, a); });
        }).then(function (r) { fertig(e, r.bytes, r.bericht); }, function (f) { fehler(e, (f && f.code) || 'unlesbar'); });
      }
    });
  }

  function zeile(datei) {
    var li = el('li', 'pv-eintrag');
    var kopf = el('div', 'pv-kopf');
    kopf.appendChild(el('span', 'pv-name', datei.name));
    kopf.appendChild(el('span', 'pv-groesse', groesse(datei.size)));
    li.appendChild(kopf);
    var stand = el('div', 'pv-stand');
    var balken = el('div', 'pv-balken'); var fuell = el('span');
    balken.appendChild(fuell); stand.appendChild(balken);
    var text = el('p', 'pv-text', 'Wartet');
    text.setAttribute('role', 'status');
    stand.appendChild(text);
    li.appendChild(stand);
    var aktionen = el('div', 'pv-aktionen');
    li.appendChild(aktionen);
    liste.appendChild(li);
    return { li: li, fuell: fuell, text: text, aktionen: aktionen, balken: balken };
  }

  function zeigeStand(e, t, anteil) {
    e.ui.li.classList.add('pv-eintrag--arbeit');
    e.ui.fuell.style.transform = 'scaleX(' + Math.max(0.02, Math.min(1, anteil)) + ')';
    if (e.ui.text.textContent !== t) e.ui.text.textContent = t;
  }

  function aufraeumenUrl(e) { if (e.url) { URL.revokeObjectURL(e.url); e.url = null; } }

  function fertig(e, bytes, bericht) {
    laeuft = null;
    if (e.weg) { weiter(); return; }
    // Stufe wurde während der Arbeit gewechselt: mit der neuen Stufe noch einmal
    if (e.stufe !== stufe()) { warteschlange.push(e); weiter(); return; }
    e.ui.li.classList.remove('pv-eintrag--arbeit');
    e.ui.aktionen.replaceChildren();
    aufraeumenUrl(e);
    var vorher = e.original.length, nachher = bytes.length;
    var notizen = [];
    if (bericht.signiert && nachher < vorher * 0.9) notizen.push('Die PDF enthält eine digitale Signatur. Die verkleinerte Fassung ist nicht mehr gültig signiert; wo die Signatur zählt, das Original verwenden.');
    var lohnt = nachher < vorher * 0.9;
    // Nur erklären, warum nichts zu holen war, wenn es auch wirklich nichts gab
    if (!lohnt && bericht.ausgelassen) notizen.push(bericht.ausgelassen === 1 ? 'Das Bild in der Datei ist schon platzsparend gespeichert oder lässt sich nicht ohne Farbveränderung umrechnen (z. B. Druckfarben CMYK). Es bleibt unverändert.' : 'Die ' + bericht.ausgelassen + ' Bilder in der Datei sind schon platzsparend gespeichert oder lassen sich nicht ohne Farbveränderung umrechnen (z. B. Druckfarben CMYK). Sie bleiben unverändert.');
    if (!lohnt) {
      e.ui.li.classList.add('pv-eintrag--gleich');
      e.ui.text.textContent = 'Kaum kleiner zu bekommen. Die Datei ist schon gut komprimiert, oder sie besteht fast nur aus Text. Das Original kann so bleiben.';
      e.ui.fuell.style.transform = 'scaleX(1)';
    } else {
      e.ui.li.classList.add('pv-eintrag--gut');
      var prozent = Math.round((1 - nachher / vorher) * 100);
      e.ui.text.textContent = groesse(vorher) + ' → ' + groesse(nachher) + ' · ' + prozent + ' % kleiner · ' + bericht.seiten + (bericht.seiten === 1 ? ' Seite' : ' Seiten');
      e.ui.fuell.style.transform = 'scaleX(' + Math.max(0.03, nachher / vorher) + ')';
      e.url = URL.createObjectURL(new Blob([bytes], { type: 'application/pdf' }));
      var a = el('a', 'knopf knopf--voll knopf--klein', 'Herunterladen');
      a.href = e.url;
      a.download = e.name.replace(/\.pdf$/i, '') + '-klein.pdf';
      a.setAttribute('aria-label', 'Verkleinerte Fassung von ' + e.name + ' herunterladen');
      e.ui.aktionen.appendChild(a);
    }
    notizen.forEach(function (n) { e.ui.aktionen.appendChild(el('p', 'pv-notiz', n)); });
    var x = el('button', 'pv-weg', 'Entfernen'); x.type = 'button';
    x.setAttribute('aria-label', e.name + ' aus der Liste entfernen');
    x.addEventListener('click', function () { entfernen(e); });
    e.ui.aktionen.appendChild(x);
    weiter();
  }

  function fehler(e, code) {
    if (laeuft === e) laeuft = null;
    if (e.weg) { weiter(); return; }
    e.ui.li.classList.remove('pv-eintrag--arbeit');
    e.ui.li.classList.add('pv-eintrag--fehler');
    e.ui.text.textContent = FEHLER[code] || FEHLER.unlesbar;
    e.ui.aktionen.replaceChildren();
    var x = el('button', 'pv-weg', 'Entfernen'); x.type = 'button';
    x.addEventListener('click', function () { entfernen(e); });
    e.ui.aktionen.appendChild(x);
    e.original = new Uint8Array(0);
    weiter();
  }

  function entfernen(e) {
    e.weg = true; aufraeumenUrl(e); e.original = null;
    e.ui.li.remove();
    eintraege = eintraege.filter(function (x) { return x !== e; });
    warteschlange = warteschlange.filter(function (x) { return x !== e; });
    leeren.hidden = !eintraege.length;
  }

  function aufnehmen(dateien) {
    Array.prototype.forEach.call(dateien, function (f) {
      var e = { id: naechsteId++, name: f.name || 'dokument.pdf' };
      e.ui = zeile(f);
      eintraege.push(e);
      leeren.hidden = false;
      if (f.size > MAX_BYTES) { fehler(e, 'gross'); return; }
      f.arrayBuffer().then(function (buf) {
        var b = new Uint8Array(buf);
        // PDF-Kennung im ersten Kilobyte
        var kopf = String.fromCharCode.apply(null, b.subarray(0, Math.min(1024, b.length)));
        if (kopf.indexOf('%PDF-') < 0) { fehler(e, 'keinpdf'); return; }
        e.original = b;
        warteschlange.push(e);
        weiter();
      }, function () { fehler(e, 'speicher'); });
    });
  }

  eingabe.addEventListener('change', function () { if (eingabe.files.length) aufnehmen(eingabe.files); eingabe.value = ''; });
  ['dragenter', 'dragover'].forEach(function (t) {
    zone.addEventListener(t, function (ev) { ev.preventDefault(); zone.classList.add('pv-zone--ueber'); });
  });
  ['dragleave', 'drop'].forEach(function (t) {
    zone.addEventListener(t, function (ev) { ev.preventDefault(); zone.classList.remove('pv-zone--ueber'); });
  });
  zone.addEventListener('drop', function (ev) { if (ev.dataTransfer && ev.dataTransfer.files.length) aufnehmen(ev.dataTransfer.files); });
  // Datei versehentlich neben die Ablage gezogen: Browser soll sie nicht öffnen
  window.addEventListener('dragover', function (ev) { ev.preventDefault(); });
  window.addEventListener('drop', function (ev) { ev.preventDefault(); });

  // Stufe gewechselt: fertige Dateien mit der neuen Stufe neu berechnen
  box.addEventListener('change', function (ev) {
    if (ev.target.name !== 'pv-stufe') return;
    eintraege.forEach(function (e) {
      if (e.weg || !e.original || !e.original.length || laeuft === e || warteschlange.indexOf(e) >= 0) return;
      ['pv-eintrag--gut', 'pv-eintrag--gleich'].forEach(function (k) { e.ui.li.classList.remove(k); });
      aufraeumenUrl(e); e.ui.aktionen.replaceChildren();
      zeigeStand(e, 'Wartet', 0.02);
      warteschlange.push(e);
    });
    weiter();
  });

  leeren.addEventListener('click', function () { eintraege.slice().forEach(entfernen); });

  if (typeof Blob === 'undefined' || typeof createImageBitmap !== 'function' || !('download' in d.createElement('a'))) {
    hinweisAlt.hidden = false;
  }
  // Rechenwerk sofort laden: danach funktioniert das Werkzeug auch ohne Internetverbindung
  starteArbeiter().then(function (ok) { if (!ok) fensterWerk().catch(function () {}); });
})();
