/* ===== Панель персонала: блюда, акции, стоп-лист, отзывы ===== */
(function () {
  'use strict';
  var REASONS = ['Закончились ингредиенты', 'Нет заготовки', 'Временно не готовим', 'Снято с продажи'];
  var KIND = { promo: 'Акция', new: 'Новинка', news: 'Новость' };
  var S = { me: null, cats: [], dishes: [], promos: [], stop: {}, reviews: [], tab: 'dishes',
    dQ: '', dC: 'all', dS: 'all', dSort: 'cat', dSel: {},
    pQ: '', pK: 'all', pS: 'all', sQ: '', sC: 'all', sS: 'all',
    rQ: '', rR: 'all', rS: 'new', sel: {}, editDish: null, editPromo: null,
    caps: null, failed: [], dragId: null };

  function $(id) { return document.getElementById(id); }
  function esc(s) { var d = document.createElement('span'); d.textContent = s == null ? '' : String(s); return d.innerHTML; }
  function money(n) { return Number(n).toLocaleString('ru-RU') + ' ₽'; }
  function catIndex(id) { for (var i = 0; i < S.cats.length; i++) if (S.cats[i].id === id) return i; return 999; }
  function catTitle(id) { var c = S.cats.filter(function (x) { return x.id === id; })[0]; return c ? c.title : id; }
  function promoFor(name) { return S.promos.filter(function (p) { return p.active && p.dish_name === name; })[0] || null; }
  function effective(d) {
    var p = promoFor(d.name);
    if (p && p.price != null) { var old = p.old_price != null ? p.old_price : d.price; return { price: p.price, old: old, off: old > 0 ? Math.round((old - p.price) / old * 100) : 0, kind: p.kind }; }
    return { price: d.price, old: null, off: 0, kind: p ? p.kind : null };
  }
  async function api(p, o) {
    var r = await fetch('/api' + p, Object.assign({ credentials: 'include', headers: { 'Content-Type': 'application/json' } }, o || {}));
    var d = null; try { d = await r.json(); } catch (e) {}
    if (!r.ok) { var e = new Error((d && d.error) || ('Ошибка ' + r.status)); e.status = r.status; throw e; }
    return d;
  }
  function fmtDate(iso) { return new Date(iso).toLocaleDateString('ru-RU', { day: 'numeric', month: 'short', year: 'numeric' }); }
  function stars(n) { var s = ''; for (var i = 1; i <= 5; i++) s += '<span class="' + (i <= n ? 'on' : 'off') + '">★</span>'; return s; }

  var tw = document.createElement('div'); tw.className = 'toast-wrap'; document.body.appendChild(tw);
  function toast(msg, kind, action) {
    var t = document.createElement('div'); t.className = 'toast' + (kind ? ' toast--' + kind : '');
    var sp = document.createElement('span'); sp.textContent = msg; t.appendChild(sp);
    if (action) { var b = document.createElement('button'); b.type = 'button'; b.className = 'toast__action'; b.textContent = action.label;
      b.onclick = function () { action.fn(); t.remove(); }; t.appendChild(b); }
    tw.appendChild(t);
    setTimeout(function () { t.style.opacity = '0'; t.style.transform = 'translateY(10px)'; setTimeout(function () { t.remove(); }, 350); }, action ? 8000 : 4000);
  }

  /* ---- Диагностика сервера ---- */
  var banner = document.createElement('div');
  banner.className = 'ad-diag'; banner.hidden = true;
  var main = $('ad-main');
  main.insertBefore(banner, main.firstChild);

  function renderDiag() {
    if (!S.failed.length && S.caps) { banner.hidden = true; return; }
    banner.hidden = false;
    var noServer = !S.caps;
    banner.className = 'ad-diag ' + (noServer ? 'ad-diag--err' : 'ad-diag--warn');
    var missing = S.failed.map(function (f) { return f.name; }).join(', ');
    banner.innerHTML =
      '<div class="ad-diag__body"><b>' + (noServer ? 'Сервер не отвечает' : 'Сервер устарел — часть разделов недоступна') + '</b>' +
      '<span>' + (noServer
        ? 'Запустите zapusk.bat и откройте http://localhost:3000/admin.html'
        : 'Не работают: ' + esc(missing) + '. Замените файл server.js на новый и перезапустите сервер через zapusk.bat — данные появятся автоматически.') + '</span></div>' +
      '<button type="button" class="ad-btn ad-btn--light" id="diag-retry">Проверить снова</button>';
    $('diag-retry').onclick = async function () { await probe(); await loadAll(); };
  }
  async function probe() {
    try { S.caps = await api('/version'); } catch (e) { S.caps = null; }
  }

  /* ---- Загрузка: каждый раздел независимо ---- */
  async function loadAll() {
    S.failed = [];
    var jobs = [
      { name: 'Блюда меню', run: async function () { var c = await api('/admin/dishes'); S.cats = c.categories; S.dishes = c.dishes; } },
      { name: 'Акции и новинки', run: async function () { S.promos = (await api('/admin/promos')).items; } },
      { name: 'Стоп-лист', run: async function () { S.stop = {}; (await api('/stoplist')).items.forEach(function (i) { S.stop[i.name] = i.reason; }); } },
      { name: 'Отзывы', run: async function () { S.reviews = (await api('/reviews?limit=500')).reviews; } }
    ];
    var res = await Promise.allSettled(jobs.map(function (j) { return j.run(); }));
    res.forEach(function (r, i) { if (r.status === 'rejected') S.failed.push({ name: jobs[i].name, error: r.reason }); });
    fillSelects(); renderStats(); renderDishes(); renderPromos(); renderStop(); renderReviews(); renderDiag();
  }

  function fillSelects() {
    var opts = S.cats.map(function (c) { return '<option value="' + esc(c.id) + '">' + esc(c.title) + '</option>'; }).join('');
    ['ds-cat', 'sp-cat'].forEach(function (id) {
      var el = $(id), val = el.value;
      el.innerHTML = '<option value="all">Все категории</option>' + opts;
      el.value = val && (val === 'all' || S.cats.some(function (c) { return c.id === val; })) ? val : 'all';
    });
    $('de-cat').innerHTML = opts || '<option value="">Сначала создай категорию</option>';
    $('pe-cat').innerHTML = '<option value="">Не указана</option>' + opts;
    $('pe-dish').innerHTML = '<option value="">Без привязки</option>' + S.dishes.map(function (d) {
      return '<option value="' + esc(d.name) + '">' + esc(d.name) + ' — ' + esc(catTitle(d.category)) + '</option>'; }).join('');
  }
  function renderStats() {
    var noCat = S.failed.some(function (f) { return f.name === 'Блюда меню'; });
    $('st-dishes').textContent = noCat ? '—' : S.dishes.filter(function (d) { return !d.hidden; }).length;
    $('st-promos').textContent = S.promos.filter(function (p) { return p.active; }).length;
    $('st-stop').textContent = Object.keys(S.stop).length;
    $('st-reviews').textContent = S.reviews.length;
    $('st-avg').textContent = S.reviews.length ? (S.reviews.reduce(function (a, r) { return a + r.rating; }, 0) / S.reviews.length).toFixed(1) : '—';
  }

  /* ---- Массовые действия по блюдам ---- */
  var dishBulk = document.createElement('div');
  dishBulk.className = 'ad-bulk ad-bulk--dishes'; dishBulk.hidden = true;
  $('tab-dishes').insertBefore(dishBulk, $('ds-list'));
  function renderDishBulk() {
    var n = Object.keys(S.dSel).length;
    dishBulk.hidden = n === 0;
    if (!n) return;
    dishBulk.innerHTML = '<span>Выбрано блюд: ' + n + '</span>' +
      '<button type="button" class="ad-btn ad-btn--light" data-b="show">Показать</button>' +
      '<button type="button" class="ad-btn ad-btn--light" data-b="hide">Скрыть</button>' +
      '<button type="button" class="ad-btn ad-btn--danger" data-b="delete">Удалить</button>' +
      '<button type="button" class="ad-btn ad-btn--light" data-b="clear">Снять выделение</button>';
    dishBulk.querySelectorAll('[data-b]').forEach(function (b) {
      b.onclick = function () {
        var a = b.getAttribute('data-b'), ids = Object.keys(S.dSel).map(Number);
        if (a === 'clear') { S.dSel = {}; renderDishes(); return; }
        bulkDishes(ids, a);
      };
    });
  }
  async function bulkDishes(ids, action) {
    if (!ids.length) return;
    if (action === 'delete' && !(await UI.confirm('Удалить блюд: ' + ids.length + '? Действие можно отменить.', { title: 'Удаление блюд', ok: 'Удалить', danger: true }))) return;
    var snapshot = S.dishes.slice();
    if (action === 'delete') S.dishes = S.dishes.filter(function (d) { return ids.indexOf(d.id) === -1; });
    else S.dishes.forEach(function (d) { if (ids.indexOf(d.id) !== -1) d.hidden = action === 'hide' ? 1 : 0; });
    S.dSel = {}; renderStats(); renderDishes(); fillSelects();
    try {
      var r = await api('/admin/dishes/bulk', { method: 'POST', body: JSON.stringify({ ids: ids, action: action }) });
      if (action === 'delete') {
        toast('Удалено блюд: ' + (r.removed || []).length, 'ok', { label: 'Отменить', fn: async function () {
          try { await api('/admin/dishes/restore', { method: 'POST', body: JSON.stringify({ items: r.removed }) }); await loadAll(); toast('Блюда восстановлены', 'ok'); }
          catch (e) { toast('Не удалось восстановить: ' + e.message, 'err'); } } });
      } else toast(action === 'hide' ? 'Скрыто блюд: ' + ids.length : 'Показано блюд: ' + ids.length, action === 'hide' ? 'warn' : 'ok');
    } catch (e) { S.dishes = snapshot; renderStats(); renderDishes(); toast('Ошибка: ' + e.message, 'err'); }
  }

  /* ---- Блюда ---- */
  function dishList() {
    var q = S.dQ.toLowerCase();
    var list = S.dishes.filter(function (d) {
      if (S.dC !== 'all' && d.category !== S.dC) return false;
      var e = effective(d);
      if (S.dS === 'promo' && !e.off) return false;
      if (S.dS === 'new' && e.kind !== 'new') return false;
      if (S.dS === 'stop' && !S.stop[d.name]) return false;
      if (S.dS === 'hidden' && !d.hidden) return false;
      return !q || (d.name + ' ' + d.descr).toLowerCase().indexOf(q) !== -1;
    });
    list.sort(function (a, b) {
      if (S.dSort === 'price-up') return effective(a).price - effective(b).price;
      if (S.dSort === 'price-down') return effective(b).price - effective(a).price;
      if (S.dSort === 'name') return a.name.localeCompare(b.name, 'ru');
      if (S.dSort === 'recent') return new Date(b.created_at) - new Date(a.created_at);
      return (catIndex(a.category) - catIndex(b.category)) || a.sort - b.sort || a.id - b.id;
    });
    return list;
  }
  function renderDishes() {
    var box = $('ds-list'); box.innerHTML = '';
    if (S.failed.some(function (f) { return f.name === 'Блюда меню'; })) {
      box.innerHTML = '<p class="ad-empty">Раздел недоступен: сервер не поддерживает каталог блюд. Обновите server.js и перезапустите сервер.</p>';
      renderDishBulk(); return;
    }
    var list = dishList();
    if (!list.length) {
      box.innerHTML = '<p class="ad-empty">Ничего не найдено. Измените фильтры или добавьте новое блюдо.</p>';
      renderDishBulk(); return;
    }
    var canDrag = S.dSort === 'cat';
    if (canDrag) {
      var hint = document.createElement('p'); hint.className = 'ad-drag-hint';
      hint.textContent = 'Перетаскивайте блюда внутри категории, чтобы изменить порядок в меню.';
      box.appendChild(hint);
    }
    list.forEach(function (d) {
      var e = effective(d), stopped = !!S.stop[d.name];
      var row = document.createElement('div');
      row.className = 'ad-dish' + (d.hidden ? ' ad-dish--off' : '') + (S.dSel[d.id] ? ' ad-dish--sel' : '');
      row.setAttribute('data-id', d.id); row.setAttribute('data-cat', d.category);
      if (canDrag) row.draggable = true;
      var flags = '';
      if (e.off) flags += '<span class="ad-kind ad-kind--promo">−' + e.off + '%</span>';
      if (e.kind === 'new') flags += '<span class="ad-kind ad-kind--new">Новинка</span>';
      if (stopped) flags += '<span class="ad-kind ad-kind--stop">Стоп</span>';
      if (d.hidden) flags += '<span class="ad-off">скрыто</span>';
      row.innerHTML =
        '<label class="ad-check"><input type="checkbox"' + (S.dSel[d.id] ? ' checked' : '') + '></label>' +
        '<div class="ad-dish__thumb">' + (d.image ? '<img src="' + esc(d.image) + '" alt="" onerror="this.remove()">' : '<span class="ad-dish__ph">' + Icons.ui('image') + '</span>') + '</div>' +
        '<div class="ad-dish__body"><div class="ad-dish__head"><b>' + esc(d.name) + '</b>' + flags + '</div>' +
        '<span class="ad-dish__meta">' + esc(catTitle(d.category)) + (d.weight ? ' · ' + esc(d.weight) : '') + ' · ' +
        money(e.price) + (e.old ? ' вместо ' + money(e.old) : '') + '</span>' +
        '<p>' + esc(d.descr) + '</p></div>' +
        '<div class="ad-dish__right">' +
        '<button type="button" class="ad-btn ad-btn--light" data-act="edit">Изменить</button>' +
        '<button type="button" class="ad-btn ad-btn--light" data-act="hide">' + (d.hidden ? 'Показать' : 'Скрыть') + '</button>' +
        '<button type="button" class="ad-btn ad-btn--danger" data-act="del">Удалить</button></div>';
      row.querySelector('input').onchange = function () {
        if (this.checked) S.dSel[d.id] = true; else delete S.dSel[d.id];
        row.classList.toggle('ad-dish--sel', this.checked); renderDishBulk();
      };
      row.querySelector('[data-act="edit"]').onclick = function () { openDish(d); };
      row.querySelector('[data-act="hide"]').onclick = function () { bulkDishes([d.id], d.hidden ? 'show' : 'hide'); };
      row.querySelector('[data-act="del"]').onclick = function () { bulkDishes([d.id], 'delete'); };
      if (canDrag) {
        row.addEventListener('dragstart', function (ev) { S.dragId = d.id; row.classList.add('ad-dish--drag'); ev.dataTransfer.effectAllowed = 'move'; try { ev.dataTransfer.setData('text/plain', String(d.id)); } catch (e) {} });
        row.addEventListener('dragend', function () { S.dragId = null; row.classList.remove('ad-dish--drag'); box.querySelectorAll('.ad-dish--over').forEach(function (n) { n.classList.remove('ad-dish--over'); }); });
        row.addEventListener('dragover', function (ev) {
          var src = S.dishes.filter(function (x) { return x.id === S.dragId; })[0];
          if (!src || src.category !== d.category || src.id === d.id) return;
          ev.preventDefault(); row.classList.add('ad-dish--over');
        });
        row.addEventListener('dragleave', function () { row.classList.remove('ad-dish--over'); });
        row.addEventListener('drop', function (ev) { ev.preventDefault(); row.classList.remove('ad-dish--over'); reorderDish(S.dragId, d.id); });
      }
      box.appendChild(row);
    });
    renderDishBulk();
  }
  async function reorderDish(srcId, targetId) {
    if (!srcId || srcId === targetId) return;
    var src = S.dishes.filter(function (x) { return x.id === srcId; })[0];
    var tgt = S.dishes.filter(function (x) { return x.id === targetId; })[0];
    if (!src || !tgt || src.category !== tgt.category) return;
    var group = S.dishes.filter(function (x) { return x.category === src.category; }).sort(function (a, b) { return a.sort - b.sort || a.id - b.id; });
    var from = group.indexOf(src), to = group.indexOf(tgt);
    group.splice(from, 1); group.splice(to, 0, src);
    group.forEach(function (d, i) { d.sort = i; });
    renderDishes();
    try { await api('/admin/dishes/reorder', { method: 'POST', body: JSON.stringify({ ids: group.map(function (d) { return d.id; }) }) }); toast('Порядок блюд обновлён', 'ok'); }
    catch (e) { toast('Не удалось сохранить порядок: ' + e.message, 'err'); await loadAll(); }
  }

  function openDish(d) {
    if (!S.cats.length) { toast('Сначала создайте хотя бы одну категорию', 'warn'); return; }
    S.editDish = d || null;
    $('de-h').textContent = d ? 'Изменить блюдо' : 'Новое блюдо';
    $('de-name').value = d ? d.name : '';
    $('de-cat').value = d ? d.category : (S.dC !== 'all' ? S.dC : S.cats[0].id);
    $('de-price').value = d ? d.price : '';
    $('de-weight').value = d ? d.weight : '';
    $('de-desc').value = d ? d.descr : '';
    $('de-image').value = d ? d.image : '';
    $('de-file').value = '';
    $('de-hidden').checked = d ? !!d.hidden : false;
    $('de-err').textContent = '';
    preview(); openDrawer('dish-drawer');
    setTimeout(function () { $('de-name').focus(); }, 60);
  }
  function preview() {
    var url = $('de-image').value.trim(), box = $('de-preview');
    box.innerHTML = url ? '<img src="' + esc(url) + '" alt="" onerror="this.parentNode.innerHTML=\'<span>Фото не найдено</span>\'">' : '<span>Фото блюда</span>';
  }
  $('de-image').addEventListener('input', preview);
  /* Фото сжимается в браузере: снимок с телефона весит 3-8 МБ, на сервер уходит JPEG до ~1200 px (обычно 100-300 КБ) */
  function shrinkImage(file) {
    return new Promise(function (resolve, reject) {
      var url = URL.createObjectURL(file), im = new Image();
      im.onload = function () {
        var max = 1200, k = Math.min(1, max / Math.max(im.naturalWidth, im.naturalHeight));
        var c = document.createElement('canvas');
        c.width = Math.max(1, Math.round(im.naturalWidth * k)); c.height = Math.max(1, Math.round(im.naturalHeight * k));
        var g = c.getContext('2d'); g.fillStyle = '#fff'; g.fillRect(0, 0, c.width, c.height); g.drawImage(im, 0, 0, c.width, c.height);
        URL.revokeObjectURL(url);
        resolve(c.toDataURL('image/jpeg', 0.85));
      };
      im.onerror = function () { URL.revokeObjectURL(url); reject(new Error('Не удалось прочитать фото. Подойдут JPG, PNG или WebP (HEIC с iPhone сначала сохраните как JPG).')); };
      im.src = url;
    });
  }
  $('de-file').addEventListener('change', async function () {
    var inp = this, f = inp.files && inp.files[0]; if (!f) return;
    $('de-err').textContent = 'Загружаем фото…';
    try {
      var data = await shrinkImage(f);
      var r = await api('/admin/upload', { method: 'POST', body: JSON.stringify({ filename: $('de-name').value || f.name, data: data }) });
      $('de-image').value = r.path; preview(); $('de-err').textContent = ''; toast('Фото загружено', 'ok');
    } catch (e) { $('de-err').textContent = e.message || 'Не удалось загрузить фото.'; }
    inp.value = '';
  });
  $('de-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var body = { name: $('de-name').value.trim(), category: $('de-cat').value, price: $('de-price').value,
      weight: $('de-weight').value.trim(), descr: $('de-desc').value.trim(), image: $('de-image').value.trim(), hidden: $('de-hidden').checked };
    if (body.name.length < 2) { $('de-err').textContent = 'Название от 2 символов.'; return; }
    var btn = $('de-save'); btn.disabled = true; btn.textContent = 'Сохраняем…';
    try {
      var wasEdit = !!S.editDish;
      if (wasEdit) await api('/admin/dishes/' + S.editDish.id, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/admin/dishes', { method: 'POST', body: JSON.stringify(body) });
      closeDrawers(); await loadAll();
      toast(wasEdit ? 'Блюдо обновлено' : 'Блюдо добавлено в меню', 'ok');
    } catch (err) { $('de-err').textContent = err.message; }
    btn.disabled = false; btn.textContent = 'Сохранить блюдо';
  });

  /* ---- Категории ---- */
  $('ce-icon').innerHTML = Icons.keys.map(function (k) { return '<option value="' + k + '">' + esc(Icons.labels[k] || k) + '</option>'; }).join('');
  function iconPrev() { $('ce-prev').innerHTML = Icons.cat($('ce-icon').value, 'ad-icon-pick__svg'); }
  $('ce-icon').addEventListener('change', iconPrev);
  iconPrev();
  $('ad-login-icon').innerHTML = Icons.ui('lock');
  $('ds-cat-new').addEventListener('click', function () {
    $('ce-title').value = ''; $('ce-id').value = ''; $('ce-icon').value = 'dish'; iconPrev(); $('ce-err').textContent = '';
    openDrawer('cat-drawer'); setTimeout(function () { $('ce-title').focus(); }, 60);
  });
  $('ce-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var btn = e.target.querySelector('button[type="submit"]');
    btn.disabled = true;
    try {
      var r = await api('/admin/categories', { method: 'POST', body: JSON.stringify({ title: $('ce-title').value.trim(), id: $('ce-id').value.trim(), emoji: $('ce-icon').value || 'dish' }) });
      closeDrawers(); await loadAll(); toast('Категория «' + r.item.title + '» создана', 'ok');
    } catch (err) { $('ce-err').textContent = err.message; }
    btn.disabled = false;
  });

  /* ---- Акции ---- */
  function renderPromos() {
    var q = S.pQ.toLowerCase(), box = $('pr-list'); box.innerHTML = '';
    if (S.failed.some(function (f) { return f.name === 'Акции и новинки'; })) { box.innerHTML = '<p class="ad-empty">Раздел недоступен: обновите server.js и перезапустите сервер.</p>'; return; }
    var list = S.promos.filter(function (p) {
      if (S.pK !== 'all' && p.kind !== S.pK) return false;
      if (S.pS === 'on' && !p.active) return false;
      if (S.pS === 'off' && p.active) return false;
      return !q || (p.title + ' ' + p.text).toLowerCase().indexOf(q) !== -1;
    });
    if (!list.length) { box.innerHTML = '<p class="ad-empty">Публикаций нет. Нажмите «Добавить», чтобы объявить акцию или новинку.</p>'; return; }
    list.forEach(function (p) {
      var off = (p.price != null && p.old_price) ? Math.round((p.old_price - p.price) / p.old_price * 100) : 0;
      var meta = [p.dish_name ? 'блюдо: ' + p.dish_name : (p.category ? 'категория: ' + catTitle(p.category) : 'без привязки')];
      if (p.price != null) meta.push(money(p.price) + (p.old_price ? ' вместо ' + money(p.old_price) : '') + (off ? ' (−' + off + '%)' : ''));
      meta.push(fmtDate(p.created_at));
      var row = document.createElement('div'); row.className = 'ad-pr' + (p.active ? '' : ' ad-pr--off');
      row.innerHTML = '<div class="ad-pr__body"><div class="ad-pr__head"><span class="ad-kind ad-kind--' + p.kind + '">' + esc(KIND[p.kind]) + '</span>' +
        '<b>' + esc(p.title) + '</b>' + (p.active ? '<span class="ad-live">на сайте</span>' : '<span class="ad-off">скрыта</span>') + '</div>' +
        '<p>' + esc(p.text) + '</p><span class="ad-pr__meta">' + esc(meta.join(' · ')) + '</span></div>' +
        '<div class="ad-pr__right"><button type="button" class="ad-switch' + (p.active ? ' ad-switch--on' : '') + '"><span></span></button>' +
        '<button type="button" class="ad-btn ad-btn--light" data-a="e">Изменить</button>' +
        '<button type="button" class="ad-btn ad-btn--danger" data-a="d">Удалить</button></div>';
      row.querySelector('.ad-switch').onclick = function () { togglePromo(p); };
      row.querySelector('[data-a="e"]').onclick = function () { openPromo(p); };
      row.querySelector('[data-a="d"]').onclick = function () { deletePromo(p); };
      box.appendChild(row);
    });
  }
  async function togglePromo(p) {
    var was = p.active; p.active = was ? 0 : 1; renderStats(); renderPromos(); renderDishes();
    try { await api('/admin/promos/' + p.id, { method: 'PUT', body: JSON.stringify(Object.assign({}, p, { active: !!p.active })) });
      toast(p.active ? 'Публикация на сайте — цены в меню обновлены' : 'Публикация скрыта — цены восстановлены', p.active ? 'ok' : 'warn');
    } catch (e) { p.active = was; renderStats(); renderPromos(); renderDishes(); toast('Ошибка: ' + e.message, 'err'); }
  }
  async function deletePromo(p) {
    if (!(await UI.confirm('Удалить публикацию «' + p.title + '»?', { title: 'Удаление публикации', ok: 'Удалить', danger: true }))) return;
    S.promos = S.promos.filter(function (x) { return x.id !== p.id; }); renderStats(); renderPromos(); renderDishes();
    try { await api('/admin/promos/' + p.id, { method: 'DELETE' });
      toast('Публикация удалена', 'ok', { label: 'Отменить', fn: async function () {
        try { await api('/admin/promos/restore', { method: 'POST', body: JSON.stringify({ items: [p] }) }); await loadAll(); toast('Публикация восстановлена', 'ok'); }
        catch (e) { toast('Ошибка: ' + e.message, 'err'); } } });
    } catch (e) { S.promos.unshift(p); renderStats(); renderPromos(); toast('Ошибка: ' + e.message, 'err'); }
  }
  function openPromo(p) {
    S.editPromo = p || null;
    $('pe-h').textContent = p ? 'Изменить публикацию' : 'Новая публикация';
    $('pe-kind').value = p ? p.kind : 'promo';
    $('pe-title').value = p ? p.title : '';
    $('pe-text').value = p ? p.text : '';
    $('pe-dish').value = p && p.dish_name ? p.dish_name : '';
    $('pe-cat').value = p && p.category ? p.category : '';
    $('pe-badge').value = p && p.badge ? p.badge : '';
    $('pe-old').value = p && p.old_price != null ? p.old_price : '';
    $('pe-price').value = p && p.price != null ? p.price : '';
    $('pe-active').checked = p ? !!p.active : true;
    $('pe-err').textContent = ''; offHint();
    openDrawer('promo-drawer');
    setTimeout(function () { $('pe-title').focus(); }, 60);
  }
  function offHint() {
    var o = Number($('pe-old').value), n = Number($('pe-price').value);
    $('pe-off').textContent = (o > 0 && n > 0 && n < o) ? 'На карточке появится значок «−' + Math.round((o - n) / o * 100) + '%» и новая цена.' : '';
  }
  $('pe-old').addEventListener('input', offHint);
  $('pe-price').addEventListener('input', offHint);
  $('pe-dish').addEventListener('change', function () {
    var d = S.dishes.filter(function (x) { return x.name === $('pe-dish').value; })[0];
    if (d) { $('pe-cat').value = d.category; if (!$('pe-old').value) $('pe-old').value = d.price; offHint(); }
  });
  $('pe-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var body = { kind: $('pe-kind').value, title: $('pe-title').value.trim(), text: $('pe-text').value.trim(),
      dish_name: $('pe-dish').value, category: $('pe-cat').value, badge: $('pe-badge').value,
      old_price: $('pe-old').value, price: $('pe-price').value, active: $('pe-active').checked };
    if (body.title.length < 3) { $('pe-err').textContent = 'Заголовок от 3 символов.'; return; }
    var btn = $('pe-save'); btn.disabled = true; btn.textContent = 'Сохраняем…';
    try {
      var wasEdit = !!S.editPromo;
      if (wasEdit) await api('/admin/promos/' + S.editPromo.id, { method: 'PUT', body: JSON.stringify(body) });
      else await api('/admin/promos', { method: 'POST', body: JSON.stringify(body) });
      closeDrawers(); await loadAll();
      toast(wasEdit ? 'Публикация обновлена' : 'Публикация создана — меню обновлено', 'ok');
    } catch (err) { $('pe-err').textContent = err.message; }
    btn.disabled = false; btn.textContent = 'Сохранить';
  });

  /* ---- Стоп-лист ---- */
  function renderStop() {
    var q = S.sQ.toLowerCase(), box = $('sp-list'); box.innerHTML = '';
    if (S.failed.some(function (f) { return f.name === 'Стоп-лист'; })) { box.innerHTML = '<p class="ad-empty">Раздел недоступен: обновите server.js.</p>'; return; }
    var list = S.dishes.filter(function (d) {
      if (d.hidden) return false;
      if (S.sC !== 'all' && d.category !== S.sC) return false;
      if (S.sS === 'stop' && !S.stop[d.name]) return false;
      if (S.sS === 'ok' && S.stop[d.name]) return false;
      return !q || d.name.toLowerCase().indexOf(q) !== -1;
    });
    list.sort(function (x, y) {
      return (!!S.stop[y.name] - !!S.stop[x.name]) || (catIndex(x.category) - catIndex(y.category)) || ((x.sort || 0) - (y.sort || 0));
    });
    if (!list.length) { box.innerHTML = '<p class="ad-empty">' + (S.dishes.length ? 'Ничего не найдено.' : 'Каталог пуст. Откройте страницу меню или добавьте блюдо во вкладке «Блюда меню».') + '</p>'; }
    list.forEach(function (d) {
      var stopped = !!S.stop[d.name];
      var row = document.createElement('div'); row.className = 'ad-sp' + (stopped ? ' ad-sp--stop' : '');
      row.innerHTML = '<div class="ad-sp__info"><b>' + esc(d.name) + '</b><span>' + esc(catTitle(d.category)) + ' · ' + money(effective(d).price) + '</span></div><div class="ad-sp__right"></div>';
      var rt = row.querySelector('.ad-sp__right');
      if (stopped) {
        var sel = document.createElement('select'); sel.className = 'ad-reason';
        var opts = REASONS.slice(); if (opts.indexOf(S.stop[d.name]) === -1) opts.unshift(S.stop[d.name]);
        sel.innerHTML = opts.map(function (r) { return '<option' + (r === S.stop[d.name] ? ' selected' : '') + '>' + esc(r) + '</option>'; }).join('');
        sel.onchange = function () { setReason(d.name, this.value); };
        rt.appendChild(sel);
      }
      var sw = document.createElement('button'); sw.type = 'button'; sw.className = 'ad-switch' + (stopped ? ' ad-switch--on' : '');
      sw.innerHTML = '<span></span>'; sw.title = stopped ? 'Вернуть в меню' : 'Поставить в стоп';
      sw.onclick = function () { toggleStop(d.name); };
      rt.appendChild(sw); box.appendChild(row);
    });
    $('sp-clear').disabled = Object.keys(S.stop).length === 0;
  }
  async function toggleStop(name) {
    var was = !!S.stop[name], reason = S.stop[name] || REASONS[0], prev = S.stop[name];
    if (was) delete S.stop[name]; else S.stop[name] = reason;
    renderStats(); renderStop(); renderDishes();
    try { await api('/stoplist/' + encodeURIComponent(name), { method: 'PUT', body: JSON.stringify({ stopped: !was, reason: reason }) });
      toast(was ? '«' + name + '» снова в меню' : '«' + name + '» в стоп-листе', was ? 'ok' : 'warn', { label: 'Отменить', fn: async function () {
        if (prev) S.stop[name] = prev; else delete S.stop[name];
        renderStats(); renderStop(); renderDishes();
        try { await api('/stoplist/' + encodeURIComponent(name), { method: 'PUT', body: JSON.stringify({ stopped: !!prev, reason: prev || reason }) }); } catch (e) {} } });
    } catch (e) { if (prev) S.stop[name] = prev; else delete S.stop[name]; renderStats(); renderStop(); toast('Ошибка: ' + e.message, 'err'); }
  }
  async function setReason(name, reason) {
    S.stop[name] = reason; renderStop();
    try { await api('/stoplist/' + encodeURIComponent(name), { method: 'PUT', body: JSON.stringify({ stopped: true, reason: reason }) }); }
    catch (e) { toast('Ошибка: ' + e.message, 'err'); }
  }
  async function clearStop() {
    var names = Object.keys(S.stop); if (!names.length) return;
    if (!(await UI.confirm('Снять весь стоп-лист (блюд: ' + names.length + ')?', { title: 'Стоп-лист', ok: 'Снять' }))) return;
    var snap = Object.assign({}, S.stop); S.stop = {}; renderStats(); renderStop(); renderDishes();
    try { await api('/stoplist/clear', { method: 'POST' });
      toast('Стоп-лист снят', 'ok', { label: 'Отменить', fn: async function () {
        S.stop = snap; renderStats(); renderStop(); renderDishes();
        try { await api('/stoplist/restore', { method: 'POST', body: JSON.stringify({ items: names.map(function (n) { return { name: n, reason: snap[n] }; }) }) }); } catch (e) {} } });
    } catch (e) { S.stop = snap; renderStats(); renderStop(); toast('Ошибка: ' + e.message, 'err'); }
  }

  /* ---- Отзывы ---- */
  function renderReviews() {
    var box = $('rv-list'); box.innerHTML = '';
    if (S.failed.some(function (f) { return f.name === 'Отзывы'; })) { box.innerHTML = '<p class="ad-empty">Отзывы недоступны: проверьте сервер.</p>'; updateBulk(); return; }
    var q = S.rQ.toLowerCase();
    var list = S.reviews.filter(function (r) {
      if (S.rR !== 'all' && r.rating !== parseInt(S.rR, 10)) return false;
      return !q || (r.author_name + ' ' + r.text).toLowerCase().indexOf(q) !== -1;
    }).sort(function (a, b) {
      if (S.rS === 'old') return new Date(a.created_at) - new Date(b.created_at);
      if (S.rS === 'low') return a.rating - b.rating;
      if (S.rS === 'high') return b.rating - a.rating;
      return new Date(b.created_at) - new Date(a.created_at);
    });
    if (!list.length) { box.innerHTML = '<p class="ad-empty">Отзывов не найдено.</p>'; updateBulk(); return; }
    list.forEach(function (r) {
      var row = document.createElement('div'); row.className = 'ad-rv' + (S.sel[r.id] ? ' ad-rv--sel' : '');
      row.innerHTML = '<label class="ad-check"><input type="checkbox"' + (S.sel[r.id] ? ' checked' : '') + '></label>' +
        '<span class="ad-rv__av">' + esc(r.author_name.charAt(0).toUpperCase()) + '</span>' +
        '<div class="ad-rv__body"><div class="ad-rv__head"><b>' + esc(r.author_name) + '</b><span class="ad-stars">' + stars(r.rating) + '</span>' +
        '<span class="ad-rv__date">' + fmtDate(r.created_at) + '</span></div><p>' + esc(r.text) + '</p></div>' +
        '<button type="button" class="ad-btn ad-btn--danger">Удалить</button>';
      row.querySelector('input').onchange = function () { if (this.checked) S.sel[r.id] = true; else delete S.sel[r.id]; row.classList.toggle('ad-rv--sel', this.checked); updateBulk(); };
      row.querySelector('.ad-btn').onclick = function () { deleteReviews([r.id]); };
      box.appendChild(row);
    });
    updateBulk();
  }
  function updateBulk() { var n = Object.keys(S.sel).length; $('rv-bulk').hidden = n === 0; $('rv-bulk-count').textContent = 'Выбрано: ' + n; }
  async function deleteReviews(ids) {
    if (!ids.length) return;
    if (!(await UI.confirm('Удалить отзывов: ' + ids.length + '?', { title: 'Удаление отзывов', ok: 'Удалить', danger: true }))) return;
    var removed = S.reviews.filter(function (r) { return ids.indexOf(r.id) !== -1; });
    S.reviews = S.reviews.filter(function (r) { return ids.indexOf(r.id) === -1; });
    ids.forEach(function (id) { delete S.sel[id]; });
    renderStats(); renderReviews();
    try { for (var i = 0; i < ids.length; i++) await api('/reviews/' + ids[i], { method: 'DELETE' });
      toast('Удалено отзывов: ' + removed.length, 'ok', { label: 'Отменить', fn: async function () {
        try { await api('/admin/reviews/restore', { method: 'POST', body: JSON.stringify({ items: removed }) }); await loadAll(); toast('Отзывы восстановлены', 'ok'); }
        catch (e) { toast('Ошибка: ' + e.message, 'err'); } } });
    } catch (e) { S.reviews = S.reviews.concat(removed); renderStats(); renderReviews(); toast('Ошибка: ' + e.message, 'err'); }
  }

  /* ---- Общее ---- */
  function openDrawer(id) { $(id).hidden = false; $('ad-scrim').hidden = false; document.body.style.overflow = 'hidden'; }
  function closeDrawers() { ['dish-drawer', 'promo-drawer', 'cat-drawer'].forEach(function (id) { $(id).hidden = true; }); $('ad-scrim').hidden = true; document.body.style.overflow = ''; S.editDish = null; S.editPromo = null; }
  $('ad-scrim').addEventListener('click', closeDrawers);
  document.querySelectorAll('[data-close]').forEach(function (b) { b.addEventListener('click', closeDrawers); });
  document.addEventListener('keydown', function (e) { if (e.key === 'Escape') closeDrawers(); });

  function showPanel() { $('ad-login').hidden = true; $('ad-main').hidden = false; $('ad-user').hidden = false; $('ad-user-name').textContent = S.me.name; }
  function showLogin() { $('ad-login').hidden = false; $('ad-main').hidden = true; $('ad-user').hidden = true; }
  $('ad-login-form').addEventListener('submit', async function (e) {
    e.preventDefault();
    var btn = $('ad-login-btn'), err = $('ad-login-err');
    err.textContent = ''; btn.disabled = true; btn.textContent = 'Подождите…';
    try {
      var r = await api('/auth/login', { method: 'POST', body: JSON.stringify({ email: $('ad-email').value.trim(), password: $('ad-pass').value }) });
      if (r.user.role !== 'admin') { err.textContent = 'У этого аккаунта нет прав персонала.'; await api('/auth/logout', { method: 'POST' }); }
      else { S.me = r.user; showPanel(); await probe(); await loadAll(); toast('Добро пожаловать, ' + r.user.name, 'ok'); }
    } catch (e2) { err.textContent = e2.message; }
    btn.disabled = false; btn.textContent = 'Войти';
  });
  $('ad-logout').addEventListener('click', async function () { try { await api('/auth/logout', { method: 'POST' }); } catch (e) {} S.me = null; showLogin(); });

  document.querySelectorAll('.ad-tab').forEach(function (t) {
    t.addEventListener('click', function () {
      S.tab = t.getAttribute('data-tab');
      document.querySelectorAll('.ad-tab').forEach(function (x) { x.classList.toggle('ad-tab--on', x === t); });
      ['dishes', 'promos', 'stop', 'reviews'].forEach(function (k) { $('tab-' + k).hidden = S.tab !== k; });
    });
  });
  $('ds-search').addEventListener('input', function () { S.dQ = this.value; renderDishes(); });
  $('ds-cat').addEventListener('change', function () { S.dC = this.value; renderDishes(); });
  $('ds-status').addEventListener('change', function () { S.dS = this.value; renderDishes(); });
  $('ds-sort').addEventListener('change', function () { S.dSort = this.value; renderDishes(); });
  $('ds-new').addEventListener('click', function () { openDish(null); });
  $('pr-search').addEventListener('input', function () { S.pQ = this.value; renderPromos(); });
  $('pr-kind').addEventListener('change', function () { S.pK = this.value; renderPromos(); });
  $('pr-status').addEventListener('change', function () { S.pS = this.value; renderPromos(); });
  $('pr-new').addEventListener('click', function () { openPromo(null); });
  $('sp-search').addEventListener('input', function () { S.sQ = this.value; renderStop(); });
  $('sp-cat').addEventListener('change', function () { S.sC = this.value; renderStop(); });
  $('sp-status').addEventListener('change', function () { S.sS = this.value; renderStop(); });
  $('sp-clear').addEventListener('click', clearStop);
  $('rv-search').addEventListener('input', function () { S.rQ = this.value; renderReviews(); });
  $('rv-rating').addEventListener('change', function () { S.rR = this.value; renderReviews(); });
  $('rv-sort').addEventListener('change', function () { S.rS = this.value; renderReviews(); });
  $('rv-bulk-del').addEventListener('click', function () { deleteReviews(Object.keys(S.sel).map(Number)); });
  $('rv-bulk-clear').addEventListener('click', function () { S.sel = {}; renderReviews(); });

  (async function init() {
    await probe();
    try {
      var r = await api('/auth/me');
      if (r.user && r.user.role === 'admin') { S.me = r.user; showPanel(); await loadAll(); }
      else showLogin();
    } catch (e) {
      showLogin();
      $('ad-login-err').textContent = 'Сервер не запущен. Запустите zapusk.bat и откройте http://localhost:3000/admin.html';
    }
  })();
})();