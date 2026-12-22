/* ===== Каталог меню из базы: блюда, акции, новинки, стоп-лист ===== */
(function () {
  'use strict';
  var content = document.querySelector('.menu-content');
  var nav = document.getElementById('menu-nav');
  if (!content || !nav) return;

  var CATS = [], DISHES = [], PROMOS = [], STOP = {};
  var live = false, lastSig = '';
  var money = function (n) { return Number(n).toLocaleString('ru-RU') + ' ₽'; };
  function esc(s) { var d = document.createElement('span'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }

  /* Снимок статической разметки — используется один раз для переноса в базу */
  function snapshot() {
    var cats = [], dishes = [];
    document.querySelectorAll('.menu-category').forEach(function (sec, i) {
      var id = sec.getAttribute('data-category');
      var title = (sec.querySelector('.menu-category__title') || {}).textContent || id;
      cats.push({ id: id, title: title.trim(), emoji: id, sort: i });
      sec.querySelectorAll('.add-to-cart').forEach(function (b, j) {
        var card = b.closest('.product');
        var img = card.querySelector('.product__image img');
        dishes.push({
          name: b.getAttribute('data-name'), category: id,
          price: parseInt(b.getAttribute('data-price'), 10) || 0,
          weight: ((card.querySelector('.product__weight') || {}).textContent || '').trim(),
          desc: ((card.querySelector('.product__desc') || {}).textContent || '').trim(),
          image: img ? img.getAttribute('src') : '', sort: j
        });
      });
    });
    return { categories: cats, dishes: dishes };
  }

  async function api(p, o) {
    var r = await fetch('/api' + p, Object.assign({ credentials: 'include', cache: 'no-store' }, o || {}));
    if (!r.ok) throw new Error('HTTP ' + r.status);
    return r.json();
  }

  async function load() {
    var c = await api('/catalog');
    if (!c.dishes.length) {
      var snap = snapshot();
      if (snap.dishes.length) {
        await fetch('/api/dishes/seed', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snap) });
        c = await api('/catalog');
      }
    }
    CATS = c.categories; DISHES = c.dishes;
    PROMOS = (await api('/promos')).items || [];
    STOP = {}; ((await api('/stoplist')).items || []).forEach(function (i) { STOP[i.name] = i.reason; });
    live = true;
  }

  function promoFor(name) {
    for (var i = 0; i < PROMOS.length; i++) if (PROMOS[i].dish_name === name) return PROMOS[i];
    return null;
  }

  function cardHTML(d) {
    var p = promoFor(d.name), stopped = !!STOP[d.name];
    var base = d.price, price = base, old = null, off = 0;
    if (p && p.price != null && p.price < (p.old_price != null ? p.old_price : base)) {
      old = p.old_price != null ? p.old_price : base;
      price = p.price;
      off = old > 0 ? Math.round((old - price) / old * 100) : 0;
    }
    var badges = '';
    if (off > 0) badges += '<span class="dish-badge dish-badge--off">−' + off + '%</span>';
    var label = p ? (p.badge || (p.kind === 'new' ? 'Новинка' : p.kind === 'promo' ? 'Акция' : '')) : '';
    if (label) badges += '<span class="dish-badge dish-badge--' + (p.kind === 'new' ? 'new' : 'promo') + '">' + esc(label) + '</span>';

    var img = d.image
      ? '<img src="' + esc(d.image) + '" alt="' + esc(d.name) + '" loading="lazy" onerror="this.classList.add(\'img--error\')">'
      : '';
    var stop = stopped
      ? '<div class="stop-badge"><span class="stop-badge__tag">Стоп-лист</span><span class="stop-badge__reason">' + esc(STOP[d.name]) + '</span></div>'
      : '';
    var priceHTML = old != null
      ? money(price) + ' <s>' + money(old) + '</s>'
      : money(price);

    return '<article class="product' + (stopped ? ' product--stopped' : '') + '" data-dish="' + esc(d.name) + '">' +
      '<div class="product__image">' + img +
        (badges ? '<div class="dish-badges">' + badges + '</div>' : '') + stop + '</div>' +
      '<div class="product__info">' +
        '<h3 class="product__title">' + esc(d.name) + '</h3>' +
        (d.weight ? '<span class="product__weight">' + esc(d.weight) + '</span>' : '') +
        '<p class="product__desc">' + esc(d.descr) + '</p>' +
        '<div class="product__bottom">' +
          '<span class="product__price' + (old != null ? ' product__price--promo' : '') + '">' + priceHTML + '</span>' +
          '<button class="btn btn--small add-to-cart' + (stopped ? ' btn--stopped' : '') + '" data-name="' + esc(d.name) +
            '" data-price="' + price + '"' + (stopped ? ' disabled' : '') + '>' + (stopped ? 'Нет в наличии' : 'В корзину') + '</button>' +
        '</div></div></article>';
  }

  function render() {
    var active = (document.querySelector('.menu-category--active') || {}).getAttribute
      ? document.querySelector('.menu-category--active').getAttribute('data-category') : null;
    if (!active) active = (location.hash || '').replace('#', '');

    var used = CATS.filter(function (c) { return DISHES.some(function (d) { return d.category === c.id; }); });
    if (!used.length) return;
    if (!used.some(function (c) { return c.id === active; })) active = used[0].id;

    content.innerHTML = used.map(function (c) {
      var list = DISHES.filter(function (d) { return d.category === c.id; });
      return '<section class="menu-category' + (c.id === active ? ' menu-category--active' : '') +
        '" data-category="' + esc(c.id) + '">' +
        '<h2 class="menu-category__title">' + esc(c.title) + '</h2>' +
        '<div class="products">' + list.map(cardHTML).join('') + '</div></section>';
    }).join('');

    nav.innerHTML = used.map(function (c) {
      var list = DISHES.filter(function (d) { return d.category === c.id; });
      var stopped = list.filter(function (d) { return STOP[d.name]; }).length;
      var fresh = list.filter(function (d) { var p = promoFor(d.name); return p && (p.kind === 'new' || p.price != null); }).length;
      return '<button class="menu-nav__btn' + (c.id === active ? ' menu-nav__btn--active' : '') +
        '" data-category="' + esc(c.id) + '">' + Icons.cat(c.emoji || c.id) +
        '<span class="menu-nav__label">' + esc(c.title) + '</span>' +
        '<span class="menu-nav__tail">' +
        (fresh ? '<span class="nav-flag nav-flag--promo" title="Акции и новинки">' + fresh + '</span>' : '') +
        (stopped ? '<span class="stop-count" title="В стоп-листе">' + stopped + '</span>' : '') +
        '<span class="menu-nav__count">' + list.length + '</span></span></button>';
    }).join('');

    if (typeof cart !== 'undefined') {
      var before = cart.length;
      for (var i = cart.length - 1; i >= 0; i--) {
        var d = DISHES.filter(function (x) { return x.name === cart[i].name; })[0];
        if (!d || STOP[cart[i].name]) { cart.splice(i, 1); continue; }
        var p = promoFor(d.name);
        cart[i].price = (p && p.price != null) ? p.price : d.price;
      }
      if (typeof updateCartUI === 'function') updateCartUI();
      if (before !== cart.length) toast('Часть позиций недоступна и удалена из корзины', 'warn');
    }
  }

  /* Переключение категорий с учётом живого каталога */
  window.switchCategory = function (cat, noScroll) {
    var btns = nav.querySelectorAll('.menu-nav__btn');
    for (var i = 0; i < btns.length; i++) btns[i].classList.toggle('menu-nav__btn--active', btns[i].getAttribute('data-category') === cat);
    var secs = content.querySelectorAll('.menu-category');
    for (var j = 0; j < secs.length; j++) secs[j].classList.toggle('menu-category--active', secs[j].getAttribute('data-category') === cat);
    try { history.replaceState(null, '', '#' + cat); } catch (e) {}
    if (!noScroll && window.innerWidth < 992) window.scrollTo({ top: content.offsetTop - 110, behavior: 'smooth' });
  };
  nav.addEventListener('click', function (e) {
    var b = e.target.closest('.menu-nav__btn');
    if (b) window.switchCategory(b.getAttribute('data-category'));
  });

  /* Добавление в корзину по делегированию */
  content.addEventListener('click', function (e) {
    var b = e.target.closest('.add-to-cart');
    if (!b || b.disabled) return;
    var name = b.getAttribute('data-name');
    if (STOP[name]) { toast('«' + name + '» сейчас в стоп-листе', 'warn'); return; }
    if (typeof addToCart === 'function') addToCart(name, parseInt(b.getAttribute('data-price'), 10));
  });

  var checkoutBtn = document.getElementById('checkout-btn');
  if (checkoutBtn) checkoutBtn.addEventListener('click', function (e) {
    if (typeof cart === 'undefined') return;
    var bad = cart.some(function (i) { return STOP[i.name] || !DISHES.some(function (d) { return d.name === i.name; }); });
    if (bad) { e.stopImmediatePropagation(); e.preventDefault(); render(); }
  }, true);

  /* Уведомления */
  var tw = document.createElement('div'); tw.className = 'toast-wrap'; document.body.appendChild(tw);
  function toast(msg, kind) {
    var t = document.createElement('div'); t.className = 'toast' + (kind ? ' toast--' + kind : '');
    t.textContent = msg; tw.appendChild(t);
    setTimeout(function () { t.style.opacity = '0'; t.style.transform = 'translateY(10px)'; setTimeout(function () { t.remove(); }, 350); }, 3800);
  }

  /* Плашка действующих предложений */
  function ribbon() {
    var old = document.getElementById('promo-bar'); if (old) old.remove();
    var act = PROMOS.filter(function (p) { return p.dish_name || p.category; });
    if (!act.length) return;
    var bar = document.createElement('div');
    bar.className = 'promo-bar'; bar.id = 'promo-bar';
    bar.innerHTML = '<span class="promo-bar__label">Сейчас действует</span>' + act.map(function (p, i) {
      var off = (p.price != null && p.old_price) ? Math.round((p.old_price - p.price) / p.old_price * 100) : 0;
      return '<button type="button" class="promo-chip promo-chip--' + p.kind + '" data-i="' + i + '"><b>' +
        (p.kind === 'new' ? 'Новинка' : p.kind === 'promo' ? (off ? '−' + off + '%' : 'Акция') : 'Новость') +
        '</b>' + esc(p.title) + '</button>';
    }).join('');
    var slot = document.getElementById('promo-slot');
    if (slot) slot.appendChild(bar); else content.parentNode.insertBefore(bar, content);
    bar.addEventListener('click', function (e) {
      var chip = e.target.closest('.promo-chip'); if (!chip) return;
      var p = act[parseInt(chip.getAttribute('data-i'), 10)];
      var d = DISHES.filter(function (x) { return x.name === p.dish_name; })[0];
      var cat = (d && d.category) || p.category;
      if (cat) window.switchCategory(cat);
      if (!d) return;
      setTimeout(function () {
        var card = content.querySelector('.product[data-dish="' + CSS.escape(d.name) + '"]');
        if (!card) return;
        card.scrollIntoView({ behavior: 'smooth', block: 'center' });
        card.classList.add('product--flash');
        setTimeout(function () { card.classList.remove('product--flash'); }, 2200);
      }, 140);
    });
  }

  function signature() { return JSON.stringify([CATS, DISHES, PROMOS, STOP]); }

  async function refresh(first) {
    try {
      await load();
      var sig = signature();
      if (!first && sig === lastSig) return;
      lastSig = sig;
      render(); ribbon();
      var wanted = new URLSearchParams(location.search).get('dish');
      if (first && wanted) {
        var d = DISHES.filter(function (x) { return x.name === wanted; })[0];
        if (d) { window.switchCategory(d.category, true);
          setTimeout(function () {
            var card = content.querySelector('.product[data-dish="' + CSS.escape(d.name) + '"]');
            if (card) { card.scrollIntoView({ behavior: 'smooth', block: 'center' }); card.classList.add('product--flash'); setTimeout(function () { card.classList.remove('product--flash'); }, 2200); }
          }, 200); }
      }
    } catch (e) {
      if (first) { live = false; }
    }
  }

  refresh(true);
  setInterval(function () { refresh(!live); }, 30000);
})();