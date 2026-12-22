/* ===== Стоп-лист на странице меню: состояние блюд + защита корзины ===== */
(function () {
  'use strict';
  var stopMap = {};
  var dishes = [];
  document.querySelectorAll('.add-to-cart').forEach(function (btn) {
    var card = btn.closest('.product'), sec = btn.closest('.menu-category');
    if (card && sec) dishes.push({ name: btn.getAttribute('data-name'), cat: sec.getAttribute('data-category'), card: card, btn: btn, img: card.querySelector('.product__image') });
  });

  async function load() {
    try {
      var r = await fetch('/api/stoplist', { cache: 'no-store' });
      if (!r.ok) throw new Error();
      var d = await r.json(); stopMap = {};
      d.items.forEach(function (i) { stopMap[i.name] = i.reason; });
    } catch (e) {
      try { stopMap = JSON.parse(localStorage.getItem('samurai-stoplist') || '{}'); } catch (e2) { stopMap = {}; }
    }
  }
  function apply() {
    dishes.forEach(function (d) {
      var stopped = !!stopMap[d.name];
      d.card.classList.toggle('product--stopped', stopped);
      d.btn.disabled = stopped;
      d.btn.textContent = stopped ? 'Нет в наличии' : 'В корзину';
      d.btn.classList.toggle('btn--stopped', stopped);
      var badge = d.card.querySelector('.stop-badge');
      if (stopped) {
        if (!badge && d.img) { badge = document.createElement('div'); badge.className = 'stop-badge'; d.img.appendChild(badge); }
        if (badge) { badge.innerHTML = '<span class="stop-badge__tag">Стоп-лист</span><span class="stop-badge__reason"></span>'; badge.querySelector('.stop-badge__reason').textContent = stopMap[d.name]; }
      } else if (badge) badge.remove();
    });
    document.querySelectorAll('.menu-nav__btn').forEach(function (b) {
      var cat = b.getAttribute('data-category');
      var n = dishes.filter(function (d) { return d.cat === cat && stopMap[d.name]; }).length;
      var c = b.querySelector('.stop-count');
      if (n) { if (!c) { c = document.createElement('span'); c.className = 'stop-count'; b.appendChild(c); } c.textContent = n; }
      else if (c) c.remove();
    });
    purge();
  }
  function purge() {
    if (typeof cart === 'undefined') return;
    var before = cart.length;
    for (var i = cart.length - 1; i >= 0; i--) if (stopMap[cart[i].name]) cart.splice(i, 1);
    if (before !== cart.length && typeof updateCartUI === 'function') updateCartUI();
  }
  var _add = window.addToCart;
  window.addToCart = function (name, price) { if (stopMap[name]) { alert('«' + name + '» сейчас в стоп-листе и недоступно для заказа.'); return; } _add(name, price); };
  var cb = document.getElementById('checkout-btn');
  if (cb) cb.addEventListener('click', function (e) {
    if (typeof cart !== 'undefined' && cart.some(function (i) { return stopMap[i.name]; })) { e.stopImmediatePropagation(); e.preventDefault(); purge(); alert('Некоторые позиции попали в стоп-лист и удалены из корзины.'); }
  }, true);

  (async function init() {
    await load(); apply();
    try {
      var r = await fetch('/api/auth/me', { credentials: 'include' });
      var d = await r.json();
      if (d.user && d.user.role === 'admin') {
        var a = document.createElement('a');
        a.href = 'admin.html'; a.className = 'ad-menu-link'; a.textContent = '⚙ Панель персонала';
        document.querySelector('.header__inner').appendChild(a);
      }
    } catch (e) {}
    setInterval(async function () { var prev = JSON.stringify(stopMap); await load(); if (JSON.stringify(stopMap) !== prev) apply(); }, 30000);
  })();
})();