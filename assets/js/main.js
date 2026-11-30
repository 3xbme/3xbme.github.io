/* Tutela · 3xb.me — Navigation, Farbmodus, Akte mit Registerreitern, Formulare. */
(function () {
  'use strict';
  var d = document, root = d.documentElement;
  var $ = function (s, c) { return (c || d).querySelector(s); };
  var $$ = function (s, c) { return Array.prototype.slice.call((c || d).querySelectorAll(s)); };
  var ruhig = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* Menü */
  var burger = $('#burger'), nav = $('#nav');
  if (burger && nav) {
    var zu = function () { nav.classList.remove('offen'); burger.setAttribute('aria-expanded', 'false'); burger.setAttribute('aria-label', 'Menü öffnen'); };
    burger.addEventListener('click', function () {
      var offen = nav.classList.toggle('offen');
      burger.setAttribute('aria-expanded', String(offen));
      burger.setAttribute('aria-label', offen ? 'Menü schließen' : 'Menü öffnen');
    });
    nav.addEventListener('click', function (e) { if (e.target.closest('a')) zu(); });
    d.addEventListener('keydown', function (e) { if (e.key === 'Escape' && nav.classList.contains('offen')) { zu(); burger.focus(); } });
  }

  /* Kopf blendet beim Runterscrollen aus, beim Hochscrollen ein */
  var kopf = $('.kopf');
  if (kopf) {
    var letzte = window.scrollY, weg = false, tick = false;
    window.addEventListener('scroll', function () {
      if (tick) return; tick = true;
      requestAnimationFrame(function () {
        var y = window.scrollY, soll = y > 160 && y > letzte && !(nav && nav.classList.contains('offen'));
        if (soll !== weg) { kopf.classList.toggle('kopf--weg', soll); weg = soll; }
        letzte = y; tick = false;
      });
    }, { passive: true });
    kopf.addEventListener('focusin', function () { if (weg) { kopf.classList.remove('kopf--weg'); weg = false; } });
  }

  /* Farbmodus umschalten */
  var themaKnopf = $('#thema');
  if (themaKnopf) {
    var aktuell = function () {
      var t = root.getAttribute('data-thema');
      if (t === 'hell' || t === 'dunkel') return t;
      return window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dunkel' : 'hell';
    };
    var beschriften = function () {
      var t = aktuell(), soll = t === 'dunkel' ? 'Helle Darstellung einschalten' : 'Dunkle Darstellung einschalten';
      if (themaKnopf.getAttribute('aria-label') !== soll) themaKnopf.setAttribute('aria-label', soll);
    };
    beschriften();
    themaKnopf.addEventListener('click', function () {
      var neu = aktuell() === 'dunkel' ? 'hell' : 'dunkel';
      root.setAttribute('data-thema', neu);
      try { localStorage.setItem('tutela-thema', neu); } catch (e) { /* ohne Speicher nur für diese Seite */ }
      beschriften();
    });
  }

  /* Akte mit Registerreitern (Tabs nach WAI-ARIA) */
  $$('[data-akte]').forEach(function (akte) {
    var reiter = $$('[role="tab"]', akte);
    var waehle = function (r, fokus) {
      reiter.forEach(function (x) {
        var an = x === r, blatt = d.getElementById(x.getAttribute('aria-controls'));
        if (x.getAttribute('aria-selected') !== String(an)) x.setAttribute('aria-selected', String(an));
        x.tabIndex = an ? 0 : -1;
        if (blatt) { blatt.hidden = !an; if (an) { blatt.classList.remove('neu'); void blatt.offsetWidth; blatt.classList.add('neu'); } }
      });
      if (fokus) r.focus();
      if (r.scrollIntoView && fokus) r.scrollIntoView({ block: 'nearest', inline: 'nearest', behavior: ruhig ? 'auto' : 'smooth' });
    };
    reiter.forEach(function (r, i) {
      r.addEventListener('click', function () { waehle(r, false); });
      r.addEventListener('keydown', function (e) {
        var n = null;
        if (e.key === 'ArrowRight') n = reiter[(i + 1) % reiter.length];
        else if (e.key === 'ArrowLeft') n = reiter[(i - 1 + reiter.length) % reiter.length];
        else if (e.key === 'Home') n = reiter[0];
        else if (e.key === 'End') n = reiter[reiter.length - 1];
        if (n) { e.preventDefault(); waehle(n, true); }
      });
    });
  });

  /* Sanftes Einblenden unterhalb des ersten Bildschirms */
  var auf = $$('.auf');
  if (auf.length && 'IntersectionObserver' in window && !ruhig) {
    var io = new IntersectionObserver(function (es) {
      es.forEach(function (e) { if (e.isIntersecting) { e.target.classList.add('drin'); io.unobserve(e.target); } });
    }, { rootMargin: '0px 0px -8% 0px', threshold: .08 });
    auf.forEach(function (el) {
      if (el.getBoundingClientRect().top < window.innerHeight) el.classList.add('drin'); else io.observe(el);
    });
  } else { auf.forEach(function (el) { el.classList.add('drin'); }); }

  /* Newsletter-Anmeldung (Double-Opt-in, Versand an den Newsletter-Dienst) */
  $$('form[data-newsletter]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      var knopf = $('button[type="submit"]', f), gut = $('.meldung--gut', f), fehler = $('.meldung--fehler', f);
      if (gut) gut.hidden = true; if (fehler) fehler.hidden = true;
      if (!f.checkValidity()) { f.reportValidity(); return; }
      if (knopf) knopf.disabled = true;
      fetch(f.action, { method: 'POST', body: new URLSearchParams(new FormData(f)) })
        .then(function (r) { if (!r.ok) throw new Error(String(r.status)); if (gut) { gut.hidden = false; gut.focus(); } f.reset(); })
        .catch(function () { if (fehler) { fehler.hidden = false; fehler.focus(); } })
        .then(function () { if (knopf) knopf.disabled = false; });
    });
  });

  /* Kontaktformular: öffnet das eigene E-Mail-Programm, nichts wird an einen Server geschickt */
  $$('form[data-mailto]').forEach(function (f) {
    f.addEventListener('submit', function (e) {
      e.preventDefault();
      if (!f.checkValidity()) { f.reportValidity(); return; }
      var fd = new FormData(f), wert = function (k) { return String(fd.get(k) || '').trim(); };
      var betreff = 'Tutela: ' + (wert('anliegen') || 'Anfrage');
      var text = ['Name: ' + wert('name'), 'Büro: ' + wert('buero'), 'E-Mail: ' + wert('email'), 'Telefon: ' + wert('telefon'), '', wert('nachricht')].join('\n');
      window.location.href = 'mailto:' + f.getAttribute('data-mailto') + '?subject=' + encodeURIComponent(betreff) + '&body=' + encodeURIComponent(text);
      var hinweis = $('.meldung--gut', f); if (hinweis) hinweis.hidden = false;
    });
  });

  /* Anliegen aus dem Link übernehmen (z. B. /kontakt/?anliegen=test) */
  var anliegen = $('#anliegen');
  if (anliegen && window.URLSearchParams) {
    var a = new URLSearchParams(window.location.search).get('anliegen');
    var map = { test: 'Kostenlosen Test anfragen', vorfuehrung: 'Vorführung anfragen', umstieg: 'Umstieg / Datenübernahme' };
    if (a && map[a] && anliegen.value !== map[a]) anliegen.value = map[a];
  }
})();
