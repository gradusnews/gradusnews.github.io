(function () {
  var COUNTER_ID = '116380407';
  var TOKEN = 'y0__wgBENvTyZUIGMySVyCpnsrAGki9Ai9EavJ0ob2bE9wkRrmBbZAw';
  var TTL = 10 * 60 * 1000;

  function keyOf(path) { return path.replace(/[^a-zA-Z0-9]+/g, '-') || 'main'; }
  function fmt(n) { return (+n || 0).toLocaleString('ru-RU'); }

  function eyeSvg() {
    return '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" '
      + 'stroke="currentColor" stroke-width="2" stroke-linecap="round" '
      + 'stroke-linejoin="round" aria-hidden="true">'
      + '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/>'
      + '<circle cx="12" cy="12" r="3"/></svg>';
  }

  /* ---------- Страница статьи ---------- */
  var el = document.getElementById('article-views');
  if (el) {
    var key = keyOf(location.pathname);
    var url = location.origin + location.pathname;

    function render(n) {
      el.innerHTML = eyeSvg() + ' <span>' + fmt(n) + '</span>';
    }

    function request() {
      var api = 'https://api-metrika.yandex.net/stat/v1/data'
        + '?id=' + COUNTER_ID
        + '&metrics=ym:pv:pageviews'
        + '&date1=2015-01-01&date2=today'
        + '&filters=' + encodeURIComponent("ym:pv:URL=='" + url + "'");
      return fetch(api, { headers: { 'Authorization': 'OAuth ' + TOKEN } })
        .then(function (r) {
          if (!r.ok) throw new Error('API ' + r.status);
          return r.json();
        })
        .then(function (d) {
          var n = (d.totals && d.totals[0]) || 0;
          try { localStorage.setItem('pv_' + key, JSON.stringify({ t: Date.now(), n: n })); } catch (e) {}
          return n;
        });
    }

    function refresh() {
      if (document.visibilityState === 'hidden') return;
      request().then(render).catch(function () {});
    }

    var cached = null;
    try { cached = JSON.parse(localStorage.getItem('pv_' + key) || 'null'); } catch (e) {}
    if (cached) render(cached.n);
    if (!cached || Date.now() - cached.t > TTL) refresh();
    setInterval(refresh, TTL);
    return;
  }

  /* ---------- Главная и прочие страницы: глазики на карточках ---------- */
  var styleDone = false;

  function addStyle() {
    if (styleDone) return;
    styleDone = true;
    var s = document.createElement('style');
    s.textContent = '.card-views{display:inline-flex;align-items:center;gap:4px;'
      + 'font-size:12px;font-weight:700;color:#777;margin-top:6px}'
      + '.card-views svg{flex:none;stroke-width:2.5}';
    document.head.appendChild(s);
  }

  function collectLinks() {
    return Array.prototype.slice.call(document.querySelectorAll('a[href*="news/"]'))
      .filter(function (a) {
        return /news\/[a-z0-9-]+\.html/i.test(a.getAttribute('href') || '');
      });
  }

  function paint(vals) {
    addStyle();
    collectLinks().forEach(function (a) {
      var p = (a.getAttribute('href') || '').replace(/^https?:\/\/[^/]+/, '');
      var n = vals[p];
      if (n === undefined) return;
      var box = a.querySelector('.card-views');
      if (!box) {
        box = document.createElement('span');
        box.className = 'card-views';
        a.appendChild(box);
      }
      box.innerHTML = eyeSvg() + ' <span>' + fmt(n) + '</span>';
    });
  }

  function loadCardViews() {
    var links = collectLinks();
    if (!links.length) return false;

    var paths = [], seen = {};
    links.forEach(function (a) {
      var p = (a.getAttribute('href') || '').replace(/^https?:\/\/[^/]+/, '');
      if (!seen[p]) { seen[p] = 1; paths.push(p); }
    });

    var now = Date.now();
    var vals = {}, need = [];
    paths.forEach(function (p) {
      var c = null;
      try { c = JSON.parse(localStorage.getItem('pv_' + keyOf(p)) || 'null'); } catch (e) {}
      if (c) vals[p] = c.n;
      if (!c || now - c.t > TTL) need.push(p);
    });

    if (Object.keys(vals).length) paint(vals);
    if (!need.length) return true;

    var chunks = [];
    for (var i = 0; i < need.length; i += 20) chunks.push(need.slice(i, i + 20));

    chunks.forEach(function (chunk) {
      var filter = chunk.map(function (p) {
        return "ym:pv:URL=='" + location.origin + p + "'";
      }).join(' OR ');
      var api = 'https://api-metrika.yandex.net/stat/v1/data'
        + '?id=' + COUNTER_ID
        + '&metrics=ym:pv:pageviews'
        + '&dimensions=ym:pv:URL'
        + '&date1=2015-01-01&date2=today'
        + '&limit=' + chunk.length
        + '&filters=' + encodeURIComponent(filter);
      fetch(api, { headers: { 'Authorization': 'OAuth ' + TOKEN } })
        .then(function (r) {
          if (!r.ok) throw new Error('API ' + r.status);
          return r.json();
        })
        .then(function (d) {
          (d.data || []).forEach(function (row) {
            var u = (row.dimensions && row.dimensions[0] && row.dimensions[0].name) || '';
            var p = u.replace(/^https?:\/\/[^/]+/, '');
            var n = (row.metrics && row.metrics[0]) || 0;
            vals[p] = n;
            try { localStorage.setItem('pv_' + keyOf(p), JSON.stringify({ t: now, n: n })); } catch (e) {}
          });
          paint(vals);
        })
        .catch(function () {});
    });
    return true;
  }

  /* Карточки рисуются скриптом из data.js — пробуем сразу и догоняем с повторами */
  var tries = 0;
  function tryCards() {
    var found = loadCardViews();
    if (found && tries > 0) return;
    if (++tries < 40) setTimeout(tryCards, 500);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tryCards);
  } else {
    tryCards();
  }
  window.addEventListener('load', function () { tries = 0; tryCards(); });
  setInterval(function () {
    if (document.visibilityState !== 'hidden') loadCardViews();
  }, TTL);
})();
