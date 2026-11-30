/* Farbmodus vor dem ersten Zeichnen setzen (kein Aufblitzen). Nur gespeicherte Wahl, sonst Systemeinstellung. */
(function () {
  try {
    var t = localStorage.getItem('tutela-thema');
    if ((t === 'hell' || t === 'dunkel') && document.documentElement.getAttribute('data-thema') !== t) {
      document.documentElement.setAttribute('data-thema', t);
    }
  } catch (e) { /* Speicher gesperrt: Systemeinstellung gilt */ }
  if (!document.documentElement.classList.contains('js')) document.documentElement.classList.add('js');
})();
