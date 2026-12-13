/* PDF verkleinern – Rechenwerk (3xb.me).
   Läuft vollständig im Browser: im Worker mit OffscreenCanvas, sonst im Fenster.
   Verfahren: Bild-Objekte der PDF werden neu komprimiert (JPEG) und bei Bedarf auf die
   gewählte Auflösung verkleinert. Text, Schriften, Formularfelder, Links und Seitenaufbau
   bleiben unverändert. Was sich nicht verlustfrei sicher lesen lässt (CMYK, Indexfarben,
   1-Bit-Scans, JBIG2/CCITT/JPEG 2000, Masken, Decode-Arrays), bleibt byte-gleich.
   Nichts wird gesendet oder gespeichert. */
(function (g) {
  'use strict';
  var L = g.PDFLib;
  var N = function (s) { return L.PDFName.of(s); };
  var MAX_PIXEL = 60e6;      // Schutz vor Speicherüberlauf je Bild
  var MIN_PIXEL = 40000;     // kleine Bilder (Logos, Icons) lohnen nicht
  var MAX_ZIEL = 16e6;       // Leinwand-Grenze älterer iPhones/iPads (4096 x 4096)

  function Fehler(code) { var e = new Error(code); e.code = code; return e; }

  function leinwand(w, h) {
    if (typeof OffscreenCanvas !== 'undefined') return new OffscreenCanvas(w, h);
    var c = document.createElement('canvas'); c.width = w; c.height = h; return c;
  }
  function alsJpeg(c, q) {
    if (c.convertToBlob) return c.convertToBlob({ type: 'image/jpeg', quality: q });
    return new Promise(function (ok, nein) { c.toBlob(function (b) { b ? ok(b) : nein(Fehler('jpeg')); }, 'image/jpeg', q); });
  }
  function freigeben(c) { if (c) { c.width = 1; c.height = 1; } }

  function zahl(o) { return o instanceof L.PDFNumber ? o.asNumber() : null; }

  function filterListe(d) {
    var f = d.lookup(N('Filter'));
    if (!f) return [];
    if (f instanceof L.PDFName) return [f.asString().replace(/^\//, '')];
    if (f instanceof L.PDFArray) return f.asArray().map(function (x) { x = d.context.lookup(x); return x instanceof L.PDFName ? x.asString().replace(/^\//, '') : '?'; });
    return ['?'];
  }

  // Anzahl Farbkomponenten, nur für Farbräume, die sich ohne Verfälschung als RGB/Grau darstellen lassen
  function farbanteile(cs, ctx) {
    cs = ctx.lookup(cs);
    if (cs instanceof L.PDFName) {
      var n = cs.asString();
      return n === '/DeviceGray' ? 1 : n === '/DeviceRGB' ? 3 : null;
    }
    if (cs instanceof L.PDFArray && cs.size() >= 1) {
      var art = ctx.lookup(cs.get(0));
      if (!(art instanceof L.PDFName)) return null;
      art = art.asString();
      if (art === '/CalRGB') return 3;
      if (art === '/CalGray') return 1;
      if (art === '/ICCBased' && cs.size() >= 2) {
        var s = ctx.lookup(cs.get(1));
        var k = s && s.dict ? zahl(s.dict.lookup(N('N'))) : null;
        return k === 1 || k === 3 ? k : null;
      }
    }
    return null;
  }

  // JPEG prüfen (8 Bit, Komponenten) und EXIF entfernen: PDF-Programme ignorieren die
  // EXIF-Drehung, der Browser würde sie anwenden.
  function jpegLesen(b) {
    if (b.length < 4 || b[0] !== 0xFF || b[1] !== 0xD8) return null;
    var i = 2, teile = [b.subarray(0, 2)], komp = 0, praez = 0, laenge = 0;
    while (i + 3 < b.length) {
      if (b[i] !== 0xFF) return null;
      var m = b[i + 1];
      if (m === 0xFF) { i++; continue; }
      if (m === 0x01 || (m >= 0xD0 && m <= 0xD7)) { teile.push(b.subarray(i, i + 2)); i += 2; continue; }
      if (m === 0xDA) { teile.push(b.subarray(i)); break; }
      var len = (b[i + 2] << 8) | b[i + 3];
      if (m >= 0xC0 && m <= 0xCF && m !== 0xC4 && m !== 0xC8 && m !== 0xCC) { praez = b[i + 4]; komp = b[i + 9]; }
      if (m !== 0xE1) teile.push(b.subarray(i, i + 2 + len));
      i += 2 + len;
    }
    if (!komp || praez !== 8) return null;
    teile.forEach(function (t) { laenge += t.length; });
    var aus = new Uint8Array(laenge), p = 0;
    teile.forEach(function (t) { aus.set(t, p); p += t.length; });
    return { komp: komp, bytes: aus };
  }

  // PNG-Prädiktoren (Predictor >= 10) rückgängig machen, 8 Bit je Komponente
  function pngZurueck(daten, breite, farben) {
    var zeile = breite * farben, schritt = zeile + 1, zeilen = Math.floor(daten.length / schritt);
    var aus = new Uint8Array(zeilen * zeile), bpp = farben;
    for (var r = 0; r < zeilen; r++) {
      var typ = daten[r * schritt], q = r * schritt + 1, o = r * zeile, v = o - zeile;
      for (var i = 0; i < zeile; i++) {
        var x = daten[q + i], a = i >= bpp ? aus[o + i - bpp] : 0, b = r > 0 ? aus[v + i] : 0;
        var c = r > 0 && i >= bpp ? aus[v + i - bpp] : 0, wert;
        switch (typ) {
          case 0: wert = x; break;
          case 1: wert = x + a; break;
          case 2: wert = x + b; break;
          case 3: wert = x + ((a + b) >> 1); break;
          case 4: var pa = Math.abs(b - c), pb = Math.abs(a - c), pc = Math.abs(a + b - 2 * c);
            wert = x + (pa <= pb && pa <= pc ? a : pb <= pc ? b : c); break;
          default: return null;
        }
        aus[o + i] = wert & 255;
      }
    }
    return aus;
  }

  // Rohpixel (Grau oder RGB, 8 Bit) einer Flate-/unkomprimierten Bildquelle
  function rohpixel(strom, filter, w, h, k) {
    var daten = filter.length ? L.decodePDFRawStream(strom).decode() : strom.contents;
    var parms = strom.dict.lookup(N('DecodeParms'));
    if (parms instanceof L.PDFArray) parms = parms.size() ? strom.dict.context.lookup(parms.get(0)) : null;
    if (parms instanceof L.PDFDict) {
      var pr = zahl(parms.lookup(N('Predictor'))) || 1;
      if (pr >= 10) {
        var farben = zahl(parms.lookup(N('Colors'))) || 1, bpc = zahl(parms.lookup(N('BitsPerComponent'))) || 8;
        var spalten = zahl(parms.lookup(N('Columns'))) || 1;
        if (farben !== k || bpc !== 8 || spalten !== w) return null;
        daten = pngZurueck(daten, w, k);
        if (!daten) return null;
      } else if (pr !== 1) return null;
    }
    if (daten.length < w * h * k) return null;
    return daten;
  }

  function abbild(pixel, w, h, k) {
    var z = new Uint8ClampedArray(w * h * 4), n = w * h;
    if (k === 3) {
      for (var i = 0, j = 0, p = 0; i < n; i++, j += 3, p += 4) { z[p] = pixel[j]; z[p + 1] = pixel[j + 1]; z[p + 2] = pixel[j + 2]; z[p + 3] = 255; }
    } else {
      for (var a = 0, q = 0; a < n; a++, q += 4) { var g1 = pixel[a]; z[q] = g1; z[q + 1] = g1; z[q + 2] = g1; z[q + 3] = 255; }
    }
    return createImageBitmap(new ImageData(z, w, h), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
  }

  async function neuKodieren(quelle, w, h, nw, nh, q) {
    var c = leinwand(nw, nh), cx = c.getContext('2d');
    cx.fillStyle = '#fff'; cx.fillRect(0, 0, nw, nh);
    cx.imageSmoothingEnabled = true; cx.imageSmoothingQuality = 'high';
    cx.drawImage(quelle, 0, 0, w, h, 0, 0, nw, nh);
    // Gegenprobe: eine Leinwand, die der Browser nicht anlegen konnte, ist durchsichtig
    var mitte = cx.getImageData(nw >> 1, nh >> 1, 1, 1).data, ecke = cx.getImageData(0, 0, 1, 1).data;
    if (mitte[3] !== 255 || ecke[3] !== 255) { freigeben(c); return null; }
    var blob = await alsJpeg(c, q);
    if (!blob || !blob.size) { freigeben(c); return null; }
    freigeben(c);
    return new Uint8Array(await blob.arrayBuffer());
  }

  // Objekte, die von Katalog/Info aus nicht mehr erreichbar sind (Reste alter Speicherstände), entfernen
  function aufraeumen(ctx) {
    var erreicht = new Set(), offen = [];
    function sieh(o) {
      if (!o) return;
      if (o instanceof L.PDFRef) {
        if (erreicht.has(o.tag)) return;
        erreicht.add(o.tag); offen.push(ctx.lookup(o)); return;
      }
      if (o instanceof L.PDFDict) o.entries().forEach(function (e) { sieh(e[1]); });
      else if (o instanceof L.PDFArray) o.asArray().forEach(sieh);
      else if (o instanceof L.PDFStream) sieh(o.dict);
    }
    sieh(ctx.trailerInfo.Root); sieh(ctx.trailerInfo.Info);
    while (offen.length) sieh(offen.pop());
    var weg = 0;
    ctx.enumerateIndirectObjects().forEach(function (p) {
      if (!erreicht.has(p[0].tag)) { ctx.delete(p[0]); weg++; }
    });
    return weg;
  }

  // Echte Signaturen: Signaturfeld mit Wert oder Zertifizierung (DocMDP). Reine Reader-Rechte (UR3) zählen nicht.
  function istSigniert(doc) {
    var ctx = doc.context, gesehen = new Set();
    var perms = doc.catalog.lookup(N('Perms'));
    if (perms instanceof L.PDFDict && perms.has(N('DocMDP'))) return true;
    var acro = doc.catalog.lookup(N('AcroForm'));
    if (!(acro instanceof L.PDFDict)) return false;
    function pruefe(liste, tiefe) {
      liste = ctx.lookup(liste);
      if (!(liste instanceof L.PDFArray) || tiefe > 30) return false;
      for (var i = 0; i < liste.size(); i++) {
        var roh = liste.get(i), f = ctx.lookup(roh);
        if (roh instanceof L.PDFRef) { if (gesehen.has(roh.tag)) continue; gesehen.add(roh.tag); }
        if (!(f instanceof L.PDFDict)) continue;
        if (f.lookup(N('FT')) === N('Sig') && f.lookup(N('V'))) return true;
        if (pruefe(f.get(N('Kids')), tiefe + 1)) return true;
      }
      return false;
    }
    return pruefe(acro.get(N('Fields')), 0);
  }

  /* bytes: Uint8Array; opt: { dpi, q }; melde(text, anteil 0..1) */
  async function verkleinern(bytes, opt, melde) {
    melde = melde || function () {};
    var doc;
    try {
      doc = await L.PDFDocument.load(bytes, { updateMetadata: false, throwOnInvalidObject: false });
    } catch (e) {
      throw Fehler(/encrypt/i.test(String(e && e.message)) ? 'verschluesselt' : 'unlesbar');
    }
    var ctx = doc.context, seiten = doc.getPages();
    if (!seiten.length) throw Fehler('unlesbar');
    var zoll = 0;
    seiten.forEach(function (s) { var g2 = s.getSize(); zoll = Math.max(zoll, g2.width / 72, g2.height / 72); });
    if (!(zoll > 0)) zoll = 11.7;
    var maxLang = Math.max(64, Math.round(opt.dpi * zoll));

    // Masken (SMask/Mask) dürfen nicht nach RGB-JPEG umgewandelt werden
    var masken = new Set(), bilder = [];
    ctx.enumerateIndirectObjects().forEach(function (p) {
      var o = p[1];
      if (o instanceof L.PDFRawStream && o.dict.get(N('Subtype')) === N('Image')) {
        bilder.push(p);
        [o.dict.get(N('SMask')), o.dict.get(N('Mask'))].forEach(function (m) { if (m instanceof L.PDFRef) masken.add(m.tag); });
      }
    });

    var bericht = { bilder: bilder.length, neu: 0, verkleinert: 0, ausgelassen: 0 };
    for (var i = 0; i < bilder.length; i++) {
      melde('Bild ' + (i + 1) + ' von ' + bilder.length, 0.05 + 0.85 * i / Math.max(1, bilder.length));
      var ref = bilder[i][0], strom = bilder[i][1], d = strom.dict;
      try {
        if (masken.has(ref.tag)) continue;
        var w = zahl(d.lookup(N('Width'))), h = zahl(d.lookup(N('Height'))), bpc = zahl(d.lookup(N('BitsPerComponent')));
        if (!w || !h || w * h < MIN_PIXEL) continue;
        if (w * h > MAX_PIXEL) { bericht.ausgelassen++; continue; }
        if (d.lookup(N('ImageMask')) === L.PDFBool.True || d.has(N('Decode')) || d.has(N('SMaskInData'))) { bericht.ausgelassen++; continue; }
        if (d.lookup(N('Mask')) instanceof L.PDFArray) { bericht.ausgelassen++; continue; }
        var k = farbanteile(d.get(N('ColorSpace')), ctx), filter = filterListe(d);
        if (!k || bpc !== 8) { bericht.ausgelassen++; continue; }

        var s = Math.min(1, maxLang / Math.max(w, h));
        if (w * h * s * s > MAX_ZIEL) s = Math.sqrt(MAX_ZIEL / (w * h));
        var nw = Math.max(1, Math.round(w * s)), nh = Math.max(1, Math.round(h * s));
        var alt = strom.contents.length, neu = null, quelle = null;

        if (filter.length === 1 && filter[0] === 'DCTDecode') {
          var j = jpegLesen(strom.contents);
          if (!j || j.komp !== k) { bericht.ausgelassen++; continue; }
          quelle = await createImageBitmap(new Blob([j.bytes], { type: 'image/jpeg' }), { colorSpaceConversion: 'none', premultiplyAlpha: 'none' });
          if (quelle.width !== w || quelle.height !== h) { quelle.close(); bericht.ausgelassen++; continue; }
          neu = await neuKodieren(quelle, w, h, nw, nh, opt.q);
          quelle.close();
          // JPEG ohne Verkleinerung nur ersetzen, wenn es sich deutlich lohnt
          if (neu && neu.length > alt * (s < 1 ? 0.97 : 0.85)) neu = null;
        } else if (filter.length === 0 || (filter.length === 1 && filter[0] === 'FlateDecode')) {
          var px = rohpixel(strom, filter, w, h, k);
          if (!px) { bericht.ausgelassen++; continue; }
          quelle = await abbild(px, w, h, k);
          px = null;
          neu = await neuKodieren(quelle, w, h, nw, nh, opt.q);
          quelle.close();
          // verlustfrei gespeicherte Grafiken (Text, Linien) nur umwandeln, wenn es wirklich Fotos sind
          if (neu && neu.length > alt * 0.5) neu = null;
        } else { bericht.ausgelassen++; continue; }

        if (!neu) continue;
        var nd = d.clone(ctx);
        ['Filter', 'DecodeParms', 'Length', 'Width', 'Height', 'BitsPerComponent'].forEach(function (x) { nd.delete(N(x)); });
        nd.set(N('Width'), L.PDFNumber.of(nw)); nd.set(N('Height'), L.PDFNumber.of(nh));
        // Farbprofil (ICC/CalRGB) bei Farbbildern behalten: die Pixelwerte werden nicht umgerechnet.
        // Graubilder werden vom Browser als RGB-JPEG gespeichert, daher dort DeviceRGB.
        if (k === 1) nd.set(N('ColorSpace'), N('DeviceRGB'));
        nd.set(N('BitsPerComponent'), L.PDFNumber.of(8));
        nd.set(N('Filter'), N('DCTDecode'));
        ctx.assign(ref, L.PDFRawStream.of(nd, neu));
        bericht.neu++; if (s < 1) bericht.verkleinert++;
      } catch (e) { bericht.ausgelassen++; }
    }

    melde('Aufräumen', 0.92);
    seiten.forEach(function (sx) { sx.node.delete(N('Thumb')); });
    // unkomprimierte Datenströme (außer Bildern und XMP-Metadaten) packen
    ctx.enumerateIndirectObjects().forEach(function (p) {
      var o = p[1];
      if (!(o instanceof L.PDFRawStream) || o.dict.has(N('Filter')) || o.contents.length < 512) return;
      var typ = o.dict.get(N('Type'));
      if (o.dict.get(N('Subtype')) === N('Image') || typ === N('Metadata') || typ === N('XRef') || typ === N('ObjStm')) return;
      var z = ctx.flateStream(o.contents, {});
      if (z.contents.length >= o.contents.length * 0.9) return;
      o.dict.entries().forEach(function (e) { if (e[0] !== N('Length') && e[0] !== N('Filter')) z.dict.set(e[0], e[1]); });
      ctx.assign(p[0], z);
    });
    bericht.entfernt = aufraeumen(ctx);

    melde('Speichern', 0.95);
    var aus = await doc.save({ useObjectStreams: true, addDefaultPage: false, updateFieldAppearances: false });
    // Gegenprobe: Ergebnis muss sich wieder öffnen lassen und gleich viele Seiten haben
    var probe = await L.PDFDocument.load(aus, { updateMetadata: false });
    if (probe.getPageCount() !== seiten.length) throw Fehler('pruefung');
    bericht.seiten = seiten.length;
    bericht.signiert = istSigniert(doc);
    return { bytes: aus, bericht: bericht };
  }

  function kannLeinwand() {
    try {
      if (typeof OffscreenCanvas === 'undefined') return typeof document !== 'undefined';
      var c = new OffscreenCanvas(1, 1);
      return !!(c.getContext('2d') && c.convertToBlob);
    } catch (e) { return false; }
  }

  g.PdfKern = { verkleinern: verkleinern, kannLeinwand: kannLeinwand };
})(typeof self !== 'undefined' ? self : this);
