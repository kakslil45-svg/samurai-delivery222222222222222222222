/* ===== Отзывы и авторизация «Самурай»: свой сервер + демо-режим ===== */
var API = '/api';
var LS_USERS = 'samurai-local-users';
var LS_SESSION = 'samurai-local-session';
var LS_REVIEWS = 'samurai-local-reviews';

var mode = 'checking';           // checking | server | local
var currentUser = null;
var lastReviews = [];
var authMode = 'login';
var selectedRating = 5;

/* ===== DOM ===== */
var reviewsList = document.getElementById('reviews-list');
var reviewFormCard = document.getElementById('review-form-card');
var reviewLoginHint = document.getElementById('review-login-hint');
var reviewForm = document.getElementById('review-form');
var reviewText = document.getElementById('review-text');
var reviewMsg = document.getElementById('review-msg');
var reviewSubmit = document.getElementById('review-submit');
var starInput = document.getElementById('star-input');
var statRating = document.getElementById('stat-rating');
var headerAuthBtn = document.getElementById('auth-open-btn');
var authUserBox = document.getElementById('auth-user');
var authUserName = document.getElementById('auth-user-name');
var logoutBtn = document.getElementById('logout-btn');
var reviewLoginBtn = document.getElementById('review-login-btn');
var authModal = document.getElementById('auth-modal');
var authOverlay = document.getElementById('auth-overlay');
var authModalClose = document.getElementById('auth-modal-close');
var authTitle = document.getElementById('auth-title');
var tabLogin = document.getElementById('tab-login');
var tabRegister = document.getElementById('tab-register');
var authForm = document.getElementById('auth-form');
var authNameGroup = document.getElementById('auth-name-group');
var authName = document.getElementById('auth-name');
var authEmail = document.getElementById('auth-email');
var authPassword = document.getElementById('auth-password');
var authMsg = document.getElementById('auth-msg');
var authSubmit = document.getElementById('auth-submit');

/* ===== Индикатор и уведомления ===== */
var chip = document.createElement('div');
chip.className = 'db-status db-status--checking';
chip.hidden = true;
chip.innerHTML = '<span class="db-status__dot"></span><span class="db-status__text">Проверяем подключение к базе…</span>';
reviewFormCard.parentNode.insertBefore(chip, reviewFormCard);

var toastWrap = document.createElement('div');
toastWrap.className = 'toast-wrap';
document.body.appendChild(toastWrap);

function toast(msg, kind) {
  var t = document.createElement('div');
  t.className = 'toast' + (kind ? ' toast--' + kind : '');
  t.textContent = msg;
  toastWrap.appendChild(t);
  setTimeout(function () {
    t.style.opacity = '0';
    t.style.transform = 'translateY(10px)';
    setTimeout(function () { t.remove(); }, 350);
  }, 4200);
}

function setChip(state) {
  chip.className = 'db-status db-status--' + state;
  // Плашку видно только в демо-режиме: при нормальной работе посетителю она не нужна
  chip.hidden = state !== 'local';
  var text = '', retry = '';
  if (state === 'checking') text = 'Проверяем подключение к базе…';
  if (state === 'cloud') text = 'База данных подключена — отзывы видят все посетители сайта';
  if (state === 'local') {
    text = 'Демо-режим: сервер не запущен, данные сохраняются в этом браузере';
    retry = '<button type="button" class="db-status__retry" id="db-retry">Повторить подключение</button>';
  }
  chip.innerHTML = '<span class="db-status__dot"></span><span class="db-status__text">' + text + '</span>' + retry;
  var rb = document.getElementById('db-retry');
  if (rb) rb.addEventListener('click', retryConnection);
}

/* ===== Утилиты ===== */
function lsGet(k, def) { try { var v = JSON.parse(localStorage.getItem(k)); return v == null ? def : v; } catch (e) { return def; } }
function lsSet(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) {} }
function randHex(n) { var s = '', a = '0123456789abcdef'; for (var i = 0; i < n; i++) s += a[Math.floor(Math.random() * 16)]; return s; }
function netFail(e) {
  if (!e) return false;
  if (e.status) return false;
  var m = String(e.message || '');
  return e instanceof TypeError || e.name === 'AbortError' || /failed to fetch|fetch failed|load failed|network|timeout|abort/i.test(m);
}
async function hashPassword(password, salt) {
  var data = salt + ':' + password;
  try {
    if (window.crypto && crypto.subtle && window.TextEncoder) {
      var buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(data));
      return Array.from(new Uint8Array(buf)).map(function (b) { return b.toString(16).padStart(2, '0'); }).join('');
    }
  } catch (e) {}
  var h = 5381;
  for (var i = 0; i < data.length; i++) h = ((h << 5) + h + data.charCodeAt(i)) >>> 0;
  return 'djb2_' + h.toString(16);
}

/* ===== Запросы к своему серверу ===== */
async function apiFetch(path, options) {
  var opts = Object.assign({ credentials: 'include', headers: { 'Content-Type': 'application/json' } }, options || {});
  var res = await fetch(API + path, opts);
  var data = null;
  try { data = await res.json(); } catch (e) {}
  if (!res.ok) {
    var err = new Error((data && data.error) || 'Ошибка сервера (' + res.status + ')');
    err.status = res.status;
    throw err;
  }
  return data;
}
function probeServer() {
  return new Promise(function (resolve) {
    var done = false;
    var timer = setTimeout(function () { if (!done) { done = true; resolve(false); } }, 4000);
    fetch(API + '/health', { cache: 'no-store' }).then(function (res) {
      if (done) return;
      done = true; clearTimeout(timer);
      resolve(res.ok);
    }).catch(function () {
      if (done) return;
      done = true; clearTimeout(timer);
      resolve(false);
    });
  });
}

/* ===== Демо-режим (localStorage) ===== */
async function localSignUp(name, email, password) {
  var users = lsGet(LS_USERS, []);
  email = email.toLowerCase();
  for (var i = 0; i < users.length; i++) if (users[i].email === email) return { error: 'Этот email уже зарегистрирован. Войдите.' };
  var salt = randHex(10);
  var user = { id: 'u' + Date.now().toString(36) + randHex(5), name: name, email: email, salt: salt, hash: await hashPassword(password, salt), created: new Date().toISOString() };
  users.push(user);
  lsSet(LS_USERS, users);
  lsSet(LS_SESSION, user.id);
  return { user: user };
}
async function localSignIn(email, password) {
  var users = lsGet(LS_USERS, []);
  email = email.toLowerCase();
  var user = null;
  for (var i = 0; i < users.length; i++) if (users[i].email === email) { user = users[i]; break; }
  if (!user) return { error: 'Неверный email или пароль.' };
  if (await hashPassword(password, user.salt) !== user.hash) return { error: 'Неверный email или пароль.' };
  lsSet(LS_SESSION, user.id);
  return { user: user };
}
function localSessionUser() {
  var id = lsGet(LS_SESSION, null);
  if (!id) return null;
  var users = lsGet(LS_USERS, []);
  for (var i = 0; i < users.length; i++) if (users[i].id === id) return users[i];
  return null;
}
function enterLocalMode() {
  mode = 'local';
  setChip('local');
  if (!currentUser) {
    var u = localSessionUser();
    if (u) setCurrentUser({ id: u.id, name: u.name, email: u.email });
    else updateAuthUI();
  }
  loadReviews();
}
async function retryConnection() {
  setChip('checking');
  var ok = await probeServer();
  if (ok) {
    mode = 'server';
    setChip('cloud');
    try {
      var me = await apiFetch('/auth/me');
      setCurrentUser(me.user);
    } catch (e) { setCurrentUser(null); }
    loadReviews();
    toast('Сервер подключён! Отзывы снова в общей базе.', 'ok');
  } else {
    setChip('local');
    toast('Сервер не запущен. Откройте сайт через http://localhost:3000', 'warn');
  }
}

/* ===== Пользователь и интерфейс ===== */
function setCurrentUser(u) {
  currentUser = u;
  updateAuthUI();
  renderReviews(lastReviews);
}
function updateAuthUI() {
  var logged = !!currentUser;
  headerAuthBtn.hidden = logged;
  authUserBox.hidden = !logged;
  if (logged) authUserName.textContent = currentUser.name;
  reviewFormCard.hidden = !logged;
  reviewLoginHint.hidden = logged;
}

/* ===== Отзывы ===== */
function renderReviews(items) {
  reviewsList.innerHTML = '';
  if (!items.length) {
    var empty = document.createElement('p');
    empty.className = 'reviews__empty';
    empty.textContent = 'Отзывов пока нет. Будьте первым!';
    reviewsList.appendChild(empty);
    return;
  }
  items.forEach(function (r, idx) {
    var card = document.createElement('article');
    card.className = 'review';
    card.style.animationDelay = Math.min(idx * 60, 360) + 'ms';

    var head = document.createElement('div');
    head.className = 'review__head';
    var avatar = document.createElement('span');
    avatar.className = 'review__avatar';
    avatar.textContent = (r.author_name || '?').charAt(0).toUpperCase();
    var info = document.createElement('div');
    var name = document.createElement('span');
    name.className = 'review__name';
    name.textContent = r.author_name;
    var stars = document.createElement('span');
    stars.className = 'review__stars';
    stars.setAttribute('aria-label', 'Оценка ' + r.rating + ' из 5');
    for (var i = 1; i <= 5; i++) {
      var s = document.createElement('span');
      s.textContent = '★';
      if (i > r.rating) s.className = 'star--off';
      stars.appendChild(s);
    }
    var date = document.createElement('span');
    date.className = 'review__date';
    date.textContent = new Date(r.created_at).toLocaleDateString('ru-RU', { day: 'numeric', month: 'long', year: 'numeric' });
    info.appendChild(name); info.appendChild(stars); info.appendChild(date);
    head.appendChild(avatar); head.appendChild(info);

    var text = document.createElement('p');
    text.className = 'review__text';
    text.textContent = r.text;

    card.appendChild(head);
    card.appendChild(text);

    if (currentUser && String(r.user_id) === String(currentUser.id)) {
      var del = document.createElement('button');
      del.type = 'button';
      del.className = 'review__delete';
      del.textContent = 'Удалить мой отзыв';
      del.addEventListener('click', function () { deleteReview(r.id); });
      card.appendChild(del);
    }
    reviewsList.appendChild(card);
  });
}
function updateAverage(items) {
  if (items.length && statRating) {
    var sum = 0;
    items.forEach(function (r) { sum += r.rating; });
    statRating.textContent = (sum / items.length).toFixed(1);
  }
}
async function loadReviews() {
  if (mode === 'server') {
    try {
      var data = await apiFetch('/reviews');
      lastReviews = data.reviews;
      renderReviews(lastReviews);
      updateAverage(lastReviews);
      return;
    } catch (e) {
      if (netFail(e)) { enterLocalMode(); return; }
      reviewsList.innerHTML = '<p class="reviews__empty">Не удалось загрузить отзывы: ' + e.message + '</p>';
      return;
    }
  }
  lastReviews = lsGet(LS_REVIEWS, []);
  renderReviews(lastReviews);
  updateAverage(lastReviews);
}
async function deleteReview(id) {
  var yes = await UI.confirm('Удалить ваш отзыв?', { title: 'Удаление отзыва', ok: 'Удалить', danger: true });
  if (!yes) return;
  if (mode === 'server') {
    try {
      await apiFetch('/reviews/' + id, { method: 'DELETE' });
      loadReviews();
      return;
    } catch (e) {
      if (netFail(e)) { enterLocalMode(); toast('Сервер недоступен — включён демо-режим', 'warn'); return; }
      toast('Не удалось удалить: ' + e.message, 'err');
      return;
    }
  }
  lsSet(LS_REVIEWS, lsGet(LS_REVIEWS, []).filter(function (r) { return r.id !== id; }));
  loadReviews();
}

/* ===== Звёзды ===== */
function paintStars(value) {
  var stars = starInput.querySelectorAll('.star-input__star');
  for (var i = 0; i < stars.length; i++) stars[i].classList.toggle('star-input__star--on', i < value);
}
starInput.addEventListener('click', function (e) {
  var btn = e.target.closest('.star-input__star');
  if (!btn) return;
  selectedRating = parseInt(btn.getAttribute('data-value'), 10);
  paintStars(selectedRating);
});
starInput.addEventListener('mouseover', function (e) {
  var btn = e.target.closest('.star-input__star');
  if (btn) paintStars(parseInt(btn.getAttribute('data-value'), 10));
});
starInput.addEventListener('mouseleave', function () { paintStars(selectedRating); });

/* ===== Отправка отзыва ===== */
reviewForm.addEventListener('submit', async function (e) {
  e.preventDefault();
  if (!currentUser) { openAuth('login'); return; }
  if (mode === 'checking') { reviewMsg.textContent = 'Подождите, проверяем подключение…'; return; }
  var text = reviewText.value.trim();
  reviewMsg.className = 'form-msg form-msg--error';
  if (text.length < 10) { reviewMsg.textContent = 'Отзыв должен быть не короче 10 символов.'; return; }

  reviewSubmit.disabled = true;
  var demo = false;

  if (mode === 'server') {
    try {
      await apiFetch('/reviews', {
        method: 'POST',
        body: JSON.stringify({ rating: selectedRating, text: text })
      });
    } catch (err) {
      if (netFail(err)) { enterLocalMode(); demo = true; }
      else { reviewSubmit.disabled = false; reviewMsg.textContent = 'Ошибка: ' + err.message; return; }
    }
  }
  if (mode === 'local') {
    var arr = lsGet(LS_REVIEWS, []);
    arr.unshift({
      id: 'r' + Date.now().toString(36) + randHex(5),
      user_id: currentUser.id,
      author_name: currentUser.name,
      rating: selectedRating,
      text: text,
      created_at: new Date().toISOString()
    });
    lsSet(LS_REVIEWS, arr);
    demo = true;
  }

  reviewSubmit.disabled = false;
  reviewMsg.className = 'form-msg form-msg--ok';
  reviewMsg.textContent = 'Спасибо! Ваш отзыв опубликован.';
  if (demo) toast('Демо-режим: отзыв сохранён в этом браузере', 'warn');
  reviewText.value = '';
  selectedRating = 5;
  paintStars(5);
  loadReviews();
});

/* ===== Авторизация ===== */
function setAuthMode(m) {
  authMode = m;
  var reg = m === 'register';
  tabLogin.classList.toggle('auth-tab--active', !reg);
  tabRegister.classList.toggle('auth-tab--active', reg);
  authNameGroup.hidden = !reg;
  authName.required = reg;
  authTitle.textContent = reg ? 'Регистрация' : 'Вход';
  authSubmit.textContent = reg ? 'Создать аккаунт' : 'Войти';
  authMsg.textContent = '';
}
function openAuth(m) {
  setAuthMode(m || 'login');
  authModal.classList.add('modal--open');
  document.body.style.overflow = 'hidden';
}
function closeAuth() {
  authModal.classList.remove('modal--open');
  document.body.style.overflow = '';
}

authForm.addEventListener('submit', async function (e) {
  e.preventDefault();
  if (mode === 'checking') { authMsg.textContent = 'Подождите, проверяем подключение…'; return; }
  var email = authEmail.value.trim();
  var password = authPassword.value;
  var name = authName.value.trim();
  authMsg.className = 'form-msg form-msg--error';
  authMsg.textContent = '';
  if (authMode === 'register' && name.length < 2) { authMsg.textContent = 'Введите имя (минимум 2 символа).'; return; }
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { authMsg.textContent = 'Введите корректный email.'; return; }
  if (password.length < 6) { authMsg.textContent = 'Пароль должен быть не короче 6 символов.'; return; }

  authSubmit.disabled = true;
  authSubmit.textContent = 'Подождите…';
  var demo = false;

  try {
    if (authMode === 'register') {
      if (mode === 'server') {
        try {
          var reg = await apiFetch('/auth/register', { method: 'POST', body: JSON.stringify({ name: name, email: email, password: password }) });
          setCurrentUser(reg.user);
        } catch (err) {
          if (netFail(err)) { enterLocalMode(); demo = true; }
          else { authMsg.textContent = err.message; return; }
        }
      }
      if (mode === 'local') {
        var lr = await localSignUp(name, email, password);
        if (lr.error) { authMsg.textContent = lr.error; return; }
        setCurrentUser({ id: lr.user.id, name: lr.user.name, email: lr.user.email });
        demo = true;
      }
    } else {
      if (mode === 'server') {
        try {
          var login = await apiFetch('/auth/login', { method: 'POST', body: JSON.stringify({ email: email, password: password }) });
          setCurrentUser(login.user);
        } catch (err) {
          if (netFail(err)) { enterLocalMode(); demo = true; }
          else { authMsg.textContent = err.message; return; }
        }
      }
      if (mode === 'local') {
        var ls = await localSignIn(email, password);
        if (ls.error) { authMsg.textContent = ls.error; return; }
        setCurrentUser({ id: ls.user.id, name: ls.user.name, email: ls.user.email });
        demo = true;
      }
    }
    closeAuth();
    authForm.reset();
    loadReviews();
    if (demo) toast('Демо-режим: аккаунт сохранён в этом браузере', 'warn');
    else toast(authMode === 'register' ? 'Аккаунт создан!' : 'Вы вошли!', 'ok');
  } finally {
    authSubmit.disabled = false;
    authSubmit.textContent = authMode === 'register' ? 'Создать аккаунт' : 'Войти';
  }
});

headerAuthBtn.addEventListener('click', function () { openAuth('login'); });
reviewLoginBtn.addEventListener('click', function () { openAuth('register'); });
tabLogin.addEventListener('click', function () { setAuthMode('login'); });
tabRegister.addEventListener('click', function () { setAuthMode('register'); });
authModalClose.addEventListener('click', closeAuth);
authOverlay.addEventListener('click', closeAuth);
document.addEventListener('keydown', function (e) {
  if (e.key === 'Escape' && authModal.classList.contains('modal--open')) closeAuth();
});
logoutBtn.addEventListener('click', async function () {
  if (mode === 'server') { try { await apiFetch('/auth/logout', { method: 'POST' }); } catch (e) {} }
  lsSet(LS_SESSION, null);
  setCurrentUser(null);
  toast('Вы вышли из аккаунта', 'ok');
});

/* ===== Старт ===== */
(async function init() {
  updateAuthUI();
  paintStars(5);
  var ok = await probeServer();
  if (ok) {
    mode = 'server';
    setChip('cloud');
    try {
      var me = await apiFetch('/auth/me');
      setCurrentUser(me.user);
    } catch (e) { setCurrentUser(null); }
    loadReviews();
  } else {
    enterLocalMode();
  }
})();