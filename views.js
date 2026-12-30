(function () {
  var COUNTER_ID = '33adc4d5974a489fa2a42179939529ba';   // номер твоего счётчика Метрики
  var TOKEN = 'y0__wgBENvTyZUIGMySVyCpnsrAGki9Ai9EavJ0ob2bE9wkRrmBbZAw';     // OAuth-токен (только для чтения!)
  var TTL = 10 * 60 * 1000;      // обновление раз в 10 минут
  var el = document.getElementById('article-views');
  var key = location.pathname.replace(/[^a-zA-Z0-9]+/g, '-') || 'main';
  var url = location.origin + location.pathname;

  function render(n) {
    if (!el) return;
    el.innerHTML =
      '<svg width="14" height="14" viewBox="0 0 24 24" fill="none" ' +
      'stroke="currentColor" stroke-width="2" stroke-linecap="round" ' +
      'stroke-linejoin="round" aria-hidden="true">' +
      '<path d="M1 12s4-7 11-7 11 7 11 7-4 7-11 7S1 12 1 12z"/>' +
      '<circle cx="12" cy="12" r="3"/></svg>' +
      ' <span>' + (+n).toLocaleString('ru-RU') + '</span>';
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
        try {
          localStorage.setItem('pv_' + key, JSON.stringify({ t: Date.now(), n: n }));
        } catch (e) {}
        return n;
      });
  }

  function refresh() {
    if (document.visibilityState === 'hidden') return; // не тратим квоту впустую
    request().then(render).catch(function () {});
  }

  // мгновенно показать кэш...
  var cached = null;
  try { cached = JSON.parse(localStorage.getItem('pv_' + key) || 'null'); } catch (e) {}
  if (cached) render(cached.n);

  // ...и обновить, если кэшу больше 10 минут
  if (!cached || Date.now() - cached.t > TTL) refresh();
  setInterval(refresh, TTL);
})();
