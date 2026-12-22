/* ===== Акции и новинки на главной странице ===== */
(function () {
  'use strict';
  if (!document.getElementById('about')) return;
  var KIND = { promo: 'Акция', new: 'Новинка', news: 'Новость' };
  var items = [];
  var money = function (n) { return Number(n).toLocaleString('ru-RU') + ' ₽'; };
  function esc(s) { var d = document.createElement('span'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }

  async function load() {
    try {
      var r = await fetch('/api/promos', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      items = (await r.json()).items || [];
    } catch (e) { items = []; }
  }

  function render() {
    var old = document.getElementById('promos'); if (old) old.remove();
    var link = document.querySelector('.nav a[href="#promos"]'); if (link) link.remove();
    if (!items.length) return;

    var sec = document.createElement('section');
    sec.className = 'section promo-section'; sec.id = 'promos';
    sec.innerHTML = '<div class="container"><span class="section__label">Свежее в «Самурае»</span>' +
      '<h2 class="section__title">Акции и новинки</h2><div class="promo-grid">' +
      items.map(function (p) {
        var off = (p.price != null && p.old_price) ? Math.round((p.old_price - p.price) / p.old_price * 100) : 0;
        var price = p.price != null
          ? '<div class="promo-card__prices"><span class="promo-card__now">' + money(p.price) + '</span>' +
            (p.old_price != null ? '<span class="promo-card__was">' + money(p.old_price) + '</span>' : '') +
            (off ? '<span class="promo-card__off">−' + off + '%</span>' : '') + '</div>' : '';
        var href = 'menu.html' + (p.dish_name ? '?dish=' + encodeURIComponent(p.dish_name) : '') + (p.category ? '#' + p.category : '');
        var cta = (p.dish_name || p.category) ? '<a class="promo-card__cta" href="' + href + '">Смотреть в меню <svg class="link-arrow" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M5 12h14m-5-5 5 5-5 5"/></svg></a>' : '';
        return '<article class="promo-card promo-card--' + p.kind + '">' +
          '<span class="promo-card__kind">' + esc(KIND[p.kind] || 'Новость') + '</span>' +
          '<h3 class="promo-card__title">' + esc(p.title) + '</h3>' +
          '<p class="promo-card__text">' + esc(p.text) + '</p>' + price + cta + '</article>';
      }).join('') + '</div></div>';

    var about = document.getElementById('about');
    about.parentNode.insertBefore(sec, about);
    var nav = document.querySelector('.nav');
    if (nav) {
      var a = document.createElement('a');
      a.className = 'nav__link'; a.href = '#promos'; a.textContent = 'Акции';
      nav.insertBefore(a, nav.querySelector('a[href="#reviews"]') || null);
    }
  }

  (async function init() {
    await load(); render();
    setInterval(async function () {
      var prev = JSON.stringify(items);
      await load();
      if (JSON.stringify(items) !== prev) render();
    }, 60000);
  })();
})();