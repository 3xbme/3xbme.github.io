/* PDF verkleinern – Worker (3xb.me). Lädt nur lokale Dateien, sendet nichts. */
/* global PdfKern */
importScripts('../vendor/pdf-lib.min.js?v=202612132', 'pdf-kern.js?v=202612132');
var bereit = PdfKern.kannLeinwand() && typeof createImageBitmap === 'function';
self.postMessage({ art: 'bereit', ok: bereit });
self.onmessage = function (e) {
  var m = e.data;
  PdfKern.verkleinern(new Uint8Array(m.bytes), m.opt, function (text, anteil) {
    self.postMessage({ art: 'stand', id: m.id, text: text, anteil: anteil });
  }).then(function (r) {
    self.postMessage({ art: 'fertig', id: m.id, bytes: r.bytes.buffer, bericht: r.bericht }, [r.bytes.buffer]);
  }, function (f) {
    self.postMessage({ art: 'fehler', id: m.id, code: (f && f.code) || 'unlesbar' });
  });
};
