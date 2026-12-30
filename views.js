(function () {
  var COUNTER_ID = '116380407';
  var TOKEN = 'y0__wgBENvTyZUIGMySVyCpnsrAGki9Ai9EavJ0ob2bE9wkRrmBbZAw';
  var TTL = 10 * 60 * 1000;

  function toPath(href) {
    var p = (href || '').replace(/^https?:\/\/[^/]+/, '');
    if (p.charAt(0) !== '/') p = '/' + p;
    return p;
  }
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

    function render(n) { el.innerHTML = eyeSvg() + ' <span>' + fmt(n) + '</span>'; }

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
      request().then(render).catch(function (e) { console.warn('[views] статья:', e); });
    }

    var cached = null;
    try { cached = JSON.parse(localStorage.getItem('pv_' + key) || 'null'); } catch (e) {}
    if (cached) render(cached.n);
    if (!cached || Date.now() - cached.t > TTL) refresh();
    setInterval(refresh, TTL);
    return;
  }

  /* ---------- Главная и остальные страницы ---------- */
  var VALS = {};
  var styleDone = false;

  function addStyle() {
    if (styleDone) return;
    styleDone = true;
    var s = document.createElement('style');
    s.textContent = '.card-views{display:inline-flex;align-items:center;gap:4px;'
      + 'font-size:12px;font-weight:700;color:#777;margin-left:10px;vertical-align:middle}'
      + '.card-views.block{display:flex;margin-left:0;margin-top:8px}'
      + '.card-views svg{flex:none;stroke-width:2.5}';
    document.head.appendChild(s);
  }

  function collectLinks() {
    return Array.prototype.slice.call(document.querySelectorAll('a[href*="news/"]'))
      .filter(function (a) {
        if (a.closest('#ticker-track')) return false; /* бегущая строка без глазиков */
        return /news\/[a-z0-9-]+\.html/i.test(a.getAttribute('href') || '');
      });
  }

  /* Куда вставить глазик для каждой из четырёх зон */
  function hostFor(a) {
    var body = a.closest('.card-body');
    if (body) {
      var meta = body.querySelector('.card-meta');
      return meta ? { box: meta, mode: 'inline' } : { box: body, mode: 'inline' };
    }
    var hero = a.closest('.hero-body');
    if (hero) {
      var hm = hero.querySelector('.hero-meta');
      return hm ? { box: hm.parentElement, mode: 'block', after: hm } : { box: hero, mode: 'block' };
    }
    var t5 = a.closest('.top5-item');
    if (t5) return { box: t5, mode: 'inline' };
    var br = a.closest('.brief-item');
    if (br) return { box: br, mode: 'inline' };
    return null;
  }

  function paint(vals) {
    addStyle();
    var painted = 0;
    collectLinks().forEach(function (a) {
      var p = toPath(a.getAttribute('href'));
      if (vals[p] === undefined) return;
      var host = hostFor(a);
      if (!host) return;
      var box = host.box.querySelector('.card-views');
      if (!box) {
        box = document.createElement(host.mode === 'block' ? 'div' : 'span');
        box.className = 'card-views' + (host.mode === 'block' ? ' block' : '');
        if (host.after && host.after.nextSibling) host.box.insertBefore(box, host.after.nextSibling);
        else host.box.appendChild(box);
      }
      if (box.dataset.v !== String(vals[p])) {
        box.dataset.v = String(vals[p]);
        box.innerHTML = eyeSvg() + ' <span>' + fmt(vals[p]) + '</span>';
        painted++;
      }
    });
    if (painted) console.log('[views] нарисовал глазиков:', painted);
  }

  function loadCardViews() {
    var links = collectLinks();
    if (!links.length) { console.warn('[views] карточек не найдено'); return false; }

    var paths = [], seen = {};
    links.forEach(function (a) {
      var p = toPath(a.getAttribute('href'));
      if (!seen[p]) { seen[p] = 1; paths.push(p); }
    });
    console.log('[views] найдено карточек:', paths.length);

    var now = Date.now(), need = [];
    paths.forEach(function (p) {
      var c = null;
      try { c = JSON.parse(localStorage.getItem('pv_' + keyOf(p)) || 'null'); } catch (e) {}
      if (c) VALS[p] = c.n;
      if (!c || now - c.t > TTL) need.push(p);
    });

    paint(VALS);
    if (!need.length) { console.log('[views] всё из кэша'); return true; }
    console.log('[views] запрашиваю в API:', need.length);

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
          console.log('[views] API вернул строк:', (d.data || []).length);
          (d.data || []).forEach(function (row) {
            var u = (row.dimensions && row.dimensions[0] && row.dimensions[0].name) || '';
            VALS[toPath(u)] = (row.metrics && row.metrics[0]) || 0;
            try {
              localStorage.setItem('pv_' + keyOf(toPath(u)), JSON.stringify({ t: now, n: VALS[toPath(u)] }));
            } catch (e) {}
          });
          paint(VALS);
        })
        .catch(function (e) { console.warn('[views] ошибка API:', e); });
    });
    return true;
  }

  /* Догоняем перерисовки сетки (пагинация, фильтр рубрик, hero) */
  var paintTimer = null;
  var obs = new MutationObserver(function () {
    clearTimeout(paintTimer);
    paintTimer = setTimeout(function () { paint(VALS); }, 150);
  });
  obs.observe(document.body, { childList: true, subtree: true });

  var tries = 0;
  function tryCards() {
    if (collectLinks().length) { loadCardViews(); return; }
    if (++tries < 20) setTimeout(tryCards, 300);
  }
  if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', tryCards);
  } else {
    tryCards();
  }
  setInterval(function () {
    if (document.visibilityState !== 'hidden') loadCardViews();
  }, TTL);
})();
