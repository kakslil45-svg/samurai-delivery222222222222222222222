/* ===== Сервер «Самурай»: сайт + API + SQLite + каталог + акции ===== */
const path = require('path');
const fs = require('fs');
const crypto = require('crypto');
const express = require('express');
const Database = require('better-sqlite3');

const PORT = process.env.PORT || 3000;
/* Папка для загруженных фото. На хостинге укажите постоянный диск, например UPLOAD_DIR=/data/uploads */
const UPLOAD_DIR = process.env.UPLOAD_DIR ? path.resolve(process.env.UPLOAD_DIR) : '';
const VERSION = 4;
const SESSION_DAYS = 7;
const ADMIN_EMAIL = 'admin@samurai.ru';
const ADMIN_PASS = 'admin123';
const NOW = "strftime('%Y-%m-%dT%H:%M:%fZ','now')";
const app = express();
app.set('trust proxy', 1); // за прокси хостинга: верные IP и https
const db = new Database(process.env.DB_PATH || path.join(__dirname, 'samurai.db'));
db.pragma('journal_mode = WAL');

db.exec(`
CREATE TABLE IF NOT EXISTS app_meta (key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS users (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, email TEXT NOT NULL UNIQUE,
  salt TEXT NOT NULL, hash TEXT NOT NULL,
  created_at TEXT NOT NULL DEFAULT (${NOW}));
CREATE TABLE IF NOT EXISTS sessions (
  token TEXT PRIMARY KEY, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  expires_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS reviews (
  id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  author_name TEXT NOT NULL, rating INTEGER NOT NULL CHECK (rating BETWEEN 1 AND 5),
  text TEXT NOT NULL CHECK (length(text) BETWEEN 10 AND 1000),
  created_at TEXT NOT NULL DEFAULT (${NOW}));
CREATE INDEX IF NOT EXISTS reviews_created_idx ON reviews (created_at DESC);
CREATE TABLE IF NOT EXISTS stop_list (
  name TEXT PRIMARY KEY, reason TEXT NOT NULL DEFAULT 'Закончились ингредиенты',
  updated_at TEXT NOT NULL DEFAULT (${NOW}),
  updated_by INTEGER REFERENCES users(id) ON DELETE SET NULL);
CREATE TABLE IF NOT EXISTS promos (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  kind TEXT NOT NULL DEFAULT 'promo' CHECK (kind IN ('promo','new','news')),
  title TEXT NOT NULL, text TEXT NOT NULL DEFAULT '',
  dish_name TEXT, category TEXT, badge TEXT,
  old_price INTEGER, price INTEGER, active INTEGER NOT NULL DEFAULT 1,
  created_at TEXT NOT NULL DEFAULT (${NOW}), updated_at TEXT NOT NULL DEFAULT (${NOW}));
CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY, title TEXT NOT NULL, emoji TEXT NOT NULL DEFAULT 'dish',
  sort INTEGER NOT NULL DEFAULT 0);
CREATE TABLE IF NOT EXISTS dishes (
  id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE,
  category TEXT NOT NULL, price INTEGER NOT NULL DEFAULT 0,
  weight TEXT NOT NULL DEFAULT '', descr TEXT NOT NULL DEFAULT '', image TEXT NOT NULL DEFAULT '',
  sort INTEGER NOT NULL DEFAULT 0, hidden INTEGER NOT NULL DEFAULT 0,
  created_at TEXT NOT NULL DEFAULT (${NOW}), updated_at TEXT NOT NULL DEFAULT (${NOW}));
CREATE INDEX IF NOT EXISTS dishes_cat_idx ON dishes (category, sort);
`);
if (!db.pragma('table_info(users)').map(c => c.name).includes('role')) {
  db.exec("ALTER TABLE users ADD COLUMN role TEXT NOT NULL DEFAULT 'user'");
}
const metaGet = k => (db.prepare('SELECT value FROM app_meta WHERE key=?').get(k) || {}).value;
const metaSet = (k, v) => db.prepare('INSERT INTO app_meta (key,value) VALUES (?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value').run(k, String(v));

const hashPassword = (p, s) => crypto.scryptSync(p, s, 64).toString('hex');
function verifyPassword(p, s, h) {
  const a = Buffer.from(hashPassword(p, s), 'hex'), b = Buffer.from(h, 'hex');
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}
function getCookie(req, name) {
  for (const part of (req.headers.cookie || '').split(';')) {
    const i = part.indexOf('=');
    if (i > -1 && part.slice(0, i).trim() === name) return decodeURIComponent(part.slice(i + 1).trim());
  }
  return null;
}
function currentUser(req) {
  const t = getCookie(req, 'samurai_sid'); if (!t) return null;
  const s = db.prepare('SELECT user_id, expires_at FROM sessions WHERE token=?').get(t);
  if (!s) return null;
  if (s.expires_at < Date.now()) { db.prepare('DELETE FROM sessions WHERE token=?').run(t); return null; }
  return db.prepare('SELECT id,name,email,role FROM users WHERE id=?').get(s.user_id) || null;
}
function startSession(res, id) {
  const t = crypto.randomBytes(32).toString('hex');
  db.prepare('INSERT INTO sessions (token,user_id,expires_at) VALUES (?,?,?)').run(t, id, Date.now() + SESSION_DAYS * 864e5);
  res.setHeader('Set-Cookie', 'samurai_sid=' + t + '; Path=/; HttpOnly; SameSite=Lax; Max-Age=' + SESSION_DAYS * 86400 + (res.req && res.req.secure ? '; Secure' : ''));
}
function endSession(req, res) {
  const t = getCookie(req, 'samurai_sid');
  if (t) db.prepare('DELETE FROM sessions WHERE token=?').run(t);
  res.setHeader('Set-Cookie', 'samurai_sid=; Path=/; HttpOnly; SameSite=Lax; Max-Age=0');
}
function requireAdmin(req, res, next) {
  const u = currentUser(req);
  if (!u) return res.status(401).json({ error: 'Войдите в аккаунт персонала.' });
  if (u.role !== 'admin') return res.status(403).json({ error: 'Нужны права персонала.' });
  req.user = u; next();
}
const emailOk = v => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v);
const attempts = new Map();
function throttle(req, res, next) {
  const ip = req.ip || 'local', now = Date.now();
  const r = attempts.get(ip) || { count: 0, reset: now + 6e5 };
  if (now > r.reset) { r.count = 0; r.reset = now + 6e5; }
  r.count++; attempts.set(ip, r);
  if (r.count > 60) return res.status(429).json({ error: 'Слишком много попыток. Подождите.' });
  next();
}

/* ===== Персонал ===== */
(function ensureAdmin() {
  const salt = crypto.randomBytes(16).toString('hex'), hash = hashPassword(ADMIN_PASS, salt);
  const ex = db.prepare('SELECT id FROM users WHERE email=?').get(ADMIN_EMAIL);
  if (ex) db.prepare('UPDATE users SET role=?,salt=?,hash=?,name=? WHERE id=?').run('admin', salt, hash, 'Персонал «Самурай»', ex.id);
  else db.prepare('INSERT INTO users (name,email,salt,hash,role) VALUES (?,?,?,?,?)').run('Персонал «Самурай»', ADMIN_EMAIL, salt, hash, 'admin');
})();

/* ===== Стартовые отзывы (один раз) ===== */
if (!metaGet('seed_reviews') && db.prepare('SELECT COUNT(*) c FROM reviews').get().c === 0) {
  const iu = db.prepare('INSERT INTO users (name,email,salt,hash) VALUES (?,?,?,?)');
  const ir = db.prepare('INSERT INTO reviews (user_id,author_name,rating,text,created_at) VALUES (?,?,?,?,?)');
  const seed = [
    ['Анна Петрова', 'anna.petrova@example.com', 5, 'Заказываю роллы каждую пятницу. Всегда быстро, свежо и вкусно. Курьеры вежливые, приезжают вовремя.', 3],
    ['Иван Сергеев', 'ivan.sergeev@example.com', 5, 'Отличная пицца, недорого. Удобно, что можно оплатить картой прямо на сайте. Рекомендую.', 7],
    ['Мария Иванова', 'maria.ivanova@example.com', 4, 'Вкусно, но один раз опоздали на 15 минут. В остальном всё отлично, буду заказывать ещё.', 12]];
  db.transaction(() => {
    for (const [n, e, r, t, d] of seed) {
      const s = crypto.randomBytes(16).toString('hex');
      const u = iu.run(n, e, s, hashPassword(crypto.randomBytes(12).toString('hex'), s));
      ir.run(u.lastInsertRowid, n, r, t, new Date(Date.now() - d * 864e5).toISOString());
    }
  })();
  metaSet('seed_reviews', 1);
}

/* ===== Стартовые акции (один раз) ===== */
if (!metaGet('seed_promos') && db.prepare('SELECT COUNT(*) c FROM promos').get().c === 0) {
  const ip = db.prepare('INSERT INTO promos (kind,title,text,dish_name,category,badge,old_price,price,active) VALUES (?,?,?,?,?,?,?,?,1)');
  ip.run('promo', 'Классический сет — выгода 20%', 'Филадельфия, Калифорния, запечённые роллы и маки в одном наборе. Специальная цена действует до конца недели.', 'Классический сет', 'sets', 'Акция', 2660, 2128);
  ip.run('new', 'Новинка: поке с креветками', 'Рис, тигровые креветки, огурец, дайкон, черри и вакаме. Свежая позиция в корейской кухне.', 'Поке с креветками', 'korean', 'Новинка', null, null);
  ip.run('promo', 'Пепперони по специальной цене', 'Классическая пицца с пикантными колбасками и моцареллой — дешевле обычной цены.', 'Пицца Пепперони', 'pizza', 'Акция', 739, 599);
  ip.run('news', 'Бесплатная доставка от 1500 ₽', 'При сумме заказа от 1500 рублей доставим по Якутску бесплатно в любое время суток.', null, null, null, null, null);
  metaSet('seed_promos', 1);
}

/* ===== Перенос каталога из menu.html в базу (один раз, на сервере) ===== */
/* Поле categories.emoji хранит ключ значка (см. icons.js), а не эмодзи */
const ICON_KEYS = ['salads', 'ufo', 'korean', 'noodles', 'pizza', 'hot-rolls', 'rolls', 'sets', 'baked-rolls', 'fried', 'pizza-rolls', 'snacks', 'hot', 'pies', 'buuzy', 'burgers', 'drinks', 'dessert', 'dish'];
const iconFor = (id, want) => (ICON_KEYS.includes(want) ? want : ICON_KEYS.includes(id) ? id : 'dish');
function decode(s) {
  return String(s || '').replace(/<[^>]*>/g, '')
    .replace(/&laquo;/g, '«').replace(/&raquo;/g, '»').replace(/&nbsp;/g, ' ')
    .replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ').trim();
}
function parseMenu(html) {
  const cats = [], dishes = [];
  const secRe = /<section([^>]*class="[^"]*menu-category[^"]*"[^>]*)>([\s\S]*?)<\/section>/g;
  let m, ci = 0;
  while ((m = secRe.exec(html))) {
    const attrs = m[1], body = m[2];
    const id = (attrs.match(/data-category="([^"]+)"/) || [])[1];
    if (!id) continue;
    const title = decode((body.match(/<h2[^>]*menu-category__title[^>]*>([\s\S]*?)<\/h2>/) || [])[1]) || id;
    cats.push({ id, title, emoji: iconFor(id), sort: ci++ });
    const artRe = /<article([^>]*class="[^"]*product[^"]*"[^>]*)>([\s\S]*?)<\/article>/g;
    let a, di = 0;
    while ((a = artRe.exec(body))) {
      const b = a[2];
      const name = decode((b.match(/data-name="([^"]*)"/) || [])[1]);
      const price = parseInt((b.match(/data-price="(\d+)"/) || [])[1], 10);
      if (!name) continue;
      dishes.push({
        name, category: id, price: isNaN(price) ? 0 : price,
        weight: decode((b.match(/<span[^>]*product__weight[^>]*>([\s\S]*?)<\/span>/) || [])[1]),
        descr: decode((b.match(/<p[^>]*product__desc[^>]*>([\s\S]*?)<\/p>/) || [])[1]),
        image: (b.match(/<img[^>]*src="([^"]*)"/) || [])[1] || '',
        sort: di++
      });
    }
  }
  return { categories: cats, dishes };
}
function importCatalog(data) {
  const ic = db.prepare('INSERT INTO categories (id,title,emoji,sort) VALUES (?,?,?,?) ON CONFLICT(id) DO UPDATE SET title=excluded.title, emoji=excluded.emoji, sort=excluded.sort');
  const icNew = db.prepare('INSERT OR IGNORE INTO categories (id,title,emoji,sort) VALUES (?,?,?,?)');
  const idn = db.prepare('INSERT OR IGNORE INTO dishes (name,category,price,weight,descr,image,sort) VALUES (?,?,?,?,?,?,?)');
  let n = 0;
  db.transaction(() => {
    (data.categories || []).forEach((c, i) => { if (c.id) ic.run(c.id, c.title || c.id, iconFor(c.id, c.emoji), i); });
    (data.dishes || []).forEach((d, i) => {
      if (!d.name || !d.category) return;
      icNew.run(d.category, d.category, iconFor(d.category), 99);
      n += idn.run(d.name, d.category, Math.max(0, parseInt(d.price, 10) || 0), d.weight || '', d.descr || d.desc || '', d.image || '', i).changes;
    });
  })();
  return n;
}
/* Починка базы: прежняя версия импорта затирала названия и порядок категорий (title = id, sort = 99) */
function repairCategories() {
  try {
    const parsed = parseMenu(fs.readFileSync(path.join(__dirname, 'menu.html'), 'utf8'));
    const fix = db.prepare('UPDATE categories SET title=?, sort=? WHERE id=?');
    const get = db.prepare('SELECT title, sort FROM categories WHERE id=?');
    let fixed = 0;
    db.transaction(() => {
      parsed.categories.forEach((c, i) => {
        const cur = get.get(c.id);
        if (cur && (cur.title === c.id || cur.sort === 99)) { fix.run(c.title, i, c.id); fixed++; }
      });
      const extra = db.prepare("SELECT MAX(sort) m FROM categories WHERE sort < 99").get().m || 0;
      db.prepare('UPDATE categories SET sort=? WHERE sort=99').run(extra + 1);
      for (const c of db.prepare('SELECT id, emoji FROM categories').all()) {
        const k = iconFor(c.id, c.emoji);
        if (k !== c.emoji) db.prepare('UPDATE categories SET emoji=? WHERE id=?').run(k, c.id);
      }
    })();
    if (fixed) console.log('  Названия и порядок категорий восстановлены: ' + fixed);
  } catch (e) { console.log('  Починка категорий пропущена: ' + e.message); }
}
if (db.prepare('SELECT COUNT(*) c FROM dishes').get().c === 0) {
  try {
    const html = fs.readFileSync(path.join(__dirname, 'menu.html'), 'utf8');
    const parsed = parseMenu(html);
    if (parsed.dishes.length) { importCatalog(parsed); metaSet('seed_catalog', 1); console.log('  Каталог перенесён в базу: ' + parsed.dishes.length + ' позиций, ' + parsed.categories.length + ' категорий.'); }
    else console.log('  ВНИМАНИЕ: в menu.html не найдены карточки блюд. Открой страницу меню — каталог перенесётся из браузера.');
  } catch (e) { console.log('  menu.html не прочитан: ' + e.message); }
}

repairCategories();

/* Версия меню в menu.html. Если меню в базе старее — один раз заменяем каталог на актуальный (отзывы, акции и пользователи не трогаем). */
const MENU_VERSION = '2026-12-25';
function syncMenuVersion() {
  try {
    if (metaGet('menu_version') === MENU_VERSION) return;
    const parsed = parseMenu(fs.readFileSync(path.join(__dirname, 'menu.html'), 'utf8'));
    if (!parsed.dishes.length) return;
    db.transaction(() => { db.prepare('DELETE FROM dishes').run(); db.prepare('DELETE FROM categories').run(); })();
    importCatalog(parsed);
    db.transaction(() => {
      const names = new Set(parsed.dishes.map(d => d.name));
      for (const r of db.prepare('SELECT name FROM stop_list').all()) if (!names.has(r.name)) db.prepare('DELETE FROM stop_list WHERE name=?').run(r.name);
      /* акция, привязанная к удалённому набору, переводится на набор из нового меню */
      db.prepare("UPDATE promos SET title=?, text=?, dish_name=?, category='sets', old_price=?, price=? WHERE dish_name='Классический сет'")
        .run('Набор Автодорожный — выгода 20%', 'Две пиццы, два УФО бургера, картофель фри и кола 2 л. Специальная цена действует до конца недели.', 'Набор Автодорожный', 3610, 2890);
      metaSet('menu_version', MENU_VERSION);
    })();
    console.log('  Меню обновлено до версии ' + MENU_VERSION + ': ' + parsed.dishes.length + ' позиций, ' + parsed.categories.length + ' категорий.');
  } catch (e) { console.log('  Обновление меню пропущено: ' + e.message); }
}
syncMenuVersion();

app.use(express.json({ limit: '12mb' }));
app.get('/api/version', (q, s) => s.json({
  app: 'samurai', version: VERSION,
  capabilities: ['auth', 'reviews', 'stoplist', 'promos', 'catalog', 'categories', 'upload', 'reorder', 'bulk'],
  dishes: db.prepare('SELECT COUNT(*) c FROM dishes').get().c,
  categories: db.prepare('SELECT COUNT(*) c FROM categories').get().c
}));
app.get('/api/health', (q, s) => s.json({ ok: true, version: VERSION }));
app.get('/api/auth/me', (q, s) => s.json({ user: currentUser(q) }));

app.post('/api/auth/register', throttle, (q, s) => {
  const name = String(q.body.name || '').trim(), email = String(q.body.email || '').trim().toLowerCase(), pass = String(q.body.password || '');
  if (name.length < 2 || name.length > 40) return s.status(400).json({ error: 'Имя от 2 до 40 символов.' });
  if (!emailOk(email)) return s.status(400).json({ error: 'Некорректный email.' });
  if (pass.length < 6 || pass.length > 72) return s.status(400).json({ error: 'Пароль от 6 до 72 символов.' });
  if (email === ADMIN_EMAIL) return s.status(400).json({ error: 'Email зарезервирован для персонала.' });
  if (db.prepare('SELECT id FROM users WHERE email=?').get(email)) return s.status(400).json({ error: 'Email уже зарегистрирован.' });
  const salt = crypto.randomBytes(16).toString('hex');
  const r = db.prepare('INSERT INTO users (name,email,salt,hash,role) VALUES (?,?,?,?,?)').run(name, email, salt, hashPassword(pass, salt), 'user');
  startSession(s, r.lastInsertRowid);
  s.json({ user: { id: r.lastInsertRowid, name, email, role: 'user' } });
});
app.post('/api/auth/login', throttle, (q, s) => {
  const email = String(q.body.email || '').trim().toLowerCase(), pass = String(q.body.password || '');
  const u = db.prepare('SELECT * FROM users WHERE email=?').get(email);
  if (!u || !verifyPassword(pass, u.salt, u.hash)) return s.status(400).json({ error: 'Неверный email или пароль.' });
  startSession(s, u.id);
  s.json({ user: { id: u.id, name: u.name, email: u.email, role: u.role } });
});
app.post('/api/auth/logout', (q, s) => { endSession(q, s); s.json({ ok: true }); });

/* ===== Отзывы ===== */
app.get('/api/reviews', (q, s) => {
  const limit = Math.min(parseInt(q.query.limit, 10) || 60, 500);
  s.json({ reviews: db.prepare('SELECT id,user_id,author_name,rating,text,created_at FROM reviews ORDER BY created_at DESC LIMIT ?').all(limit) });
});
app.post('/api/reviews', (q, s) => {
  const u = currentUser(q); if (!u) return s.status(401).json({ error: 'Войдите, чтобы оставить отзыв.' });
  const rating = parseInt(q.body.rating, 10), text = String(q.body.text || '').trim();
  if (!(rating >= 1 && rating <= 5)) return s.status(400).json({ error: 'Оценка 1–5.' });
  if (text.length < 10 || text.length > 1000) return s.status(400).json({ error: 'Отзыв 10–1000 символов.' });
  const r = db.prepare('INSERT INTO reviews (user_id,author_name,rating,text) VALUES (?,?,?,?)').run(u.id, u.name, rating, text);
  s.json({ review: db.prepare('SELECT id,user_id,author_name,rating,text,created_at FROM reviews WHERE id=?').get(r.lastInsertRowid) });
});
app.delete('/api/reviews/:id', (q, s) => {
  const u = currentUser(q); if (!u) return s.status(401).json({ error: 'Войдите в аккаунт.' });
  const rev = db.prepare('SELECT * FROM reviews WHERE id=?').get(parseInt(q.params.id, 10));
  if (!rev) return s.status(404).json({ error: 'Отзыв не найден.' });
  if (rev.user_id !== u.id && u.role !== 'admin') return s.status(403).json({ error: 'Можно удалить только свой отзыв.' });
  db.prepare('DELETE FROM reviews WHERE id=?').run(rev.id);
  s.json({ ok: true, removed: rev });
});
app.post('/api/admin/reviews/restore', requireAdmin, (q, s) => {
  const items = Array.isArray(q.body.items) ? q.body.items.slice(0, 200) : [];
  const st = db.prepare('INSERT INTO reviews (user_id,author_name,rating,text,created_at) VALUES (?,?,?,?,?)');
  db.transaction(() => { for (const it of items) { if (!it || !it.user_id) continue;
    st.run(it.user_id, String(it.author_name).slice(0, 60), Math.min(5, Math.max(1, parseInt(it.rating, 10) || 5)), String(it.text).slice(0, 1000), it.created_at || new Date().toISOString()); } })();
  s.json({ ok: true });
});

/* ===== Стоп-лист ===== */
app.get('/api/stoplist', (q, s) => s.json({ items: db.prepare('SELECT name,reason,updated_at FROM stop_list ORDER BY updated_at DESC').all() }));
app.put('/api/stoplist/:name', requireAdmin, (q, s) => {
  const name = String(q.params.name || '').trim(), stopped = !!q.body.stopped;
  const reason = String(q.body.reason || 'Закончились ингредиенты').trim().slice(0, 120);
  if (!name || name.length > 120) return s.status(400).json({ error: 'Некорректное название.' });
  if (stopped) db.prepare(`INSERT INTO stop_list (name,reason,updated_by) VALUES (?,?,?)
      ON CONFLICT(name) DO UPDATE SET reason=excluded.reason,updated_by=excluded.updated_by,updated_at=${NOW}`).run(name, reason, q.user.id);
  else db.prepare('DELETE FROM stop_list WHERE name=?').run(name);
  s.json({ ok: true });
});
app.post('/api/stoplist/clear', requireAdmin, (q, s) => {
  const items = db.prepare('SELECT name,reason FROM stop_list').all();
  db.prepare('DELETE FROM stop_list').run(); s.json({ ok: true, removed: items });
});
app.post('/api/stoplist/restore', requireAdmin, (q, s) => {
  const items = Array.isArray(q.body.items) ? q.body.items.slice(0, 300) : [];
  const st = db.prepare(`INSERT INTO stop_list (name,reason,updated_by) VALUES (?,?,?)
    ON CONFLICT(name) DO UPDATE SET reason=excluded.reason,updated_by=excluded.updated_by`);
  db.transaction(() => { for (const it of items) { const n = String(it.name || '').trim().slice(0, 120); if (n) st.run(n, String(it.reason || '').slice(0, 120), q.user.id); } })();
  s.json({ ok: true });
});

/* ===== Акции ===== */
const PROMO_COLS = 'id,kind,title,text,dish_name,category,badge,old_price,price,active,created_at,updated_at';
function readPromo(b) {
  const kind = ['promo', 'new', 'news'].includes(b.kind) ? b.kind : 'promo';
  const title = String(b.title || '').trim(), text = String(b.text || '').trim();
  const num = v => (v === '' || v == null ? null : Math.max(0, parseInt(v, 10) || 0));
  if (title.length < 3 || title.length > 90) return { error: 'Заголовок от 3 до 90 символов.' };
  if (text.length > 600) return { error: 'Описание не длиннее 600 символов.' };
  const price = num(b.price), old = num(b.old_price);
  if (price != null && old != null && price > old) return { error: 'Цена по акции не может превышать обычную.' };
  return { row: { kind, title, text,
    dish_name: String(b.dish_name || '').trim().slice(0, 120) || null,
    category: String(b.category || '').trim().slice(0, 40) || null,
    badge: String(b.badge || '').trim().slice(0, 20) || null,
    old_price: old, price, active: b.active ? 1 : 0 } };
}
app.get('/api/promos', (q, s) => s.json({ items: db.prepare(`SELECT ${PROMO_COLS} FROM promos WHERE active=1 ORDER BY created_at DESC`).all() }));
app.get('/api/admin/promos', requireAdmin, (q, s) => s.json({ items: db.prepare(`SELECT ${PROMO_COLS} FROM promos ORDER BY created_at DESC`).all() }));
app.post('/api/admin/promos', requireAdmin, (q, s) => {
  const p = readPromo(q.body); if (p.error) return s.status(400).json({ error: p.error });
  const r = p.row;
  const res = db.prepare('INSERT INTO promos (kind,title,text,dish_name,category,badge,old_price,price,active) VALUES (?,?,?,?,?,?,?,?,?)')
    .run(r.kind, r.title, r.text, r.dish_name, r.category, r.badge, r.old_price, r.price, r.active);
  s.json({ item: db.prepare(`SELECT ${PROMO_COLS} FROM promos WHERE id=?`).get(res.lastInsertRowid) });
});
app.put('/api/admin/promos/:id', requireAdmin, (q, s) => {
  const id = parseInt(q.params.id, 10);
  if (!db.prepare('SELECT id FROM promos WHERE id=?').get(id)) return s.status(404).json({ error: 'Публикация не найдена.' });
  const p = readPromo(q.body); if (p.error) return s.status(400).json({ error: p.error });
  const r = p.row;
  db.prepare(`UPDATE promos SET kind=?,title=?,text=?,dish_name=?,category=?,badge=?,old_price=?,price=?,active=?,updated_at=${NOW} WHERE id=?`)
    .run(r.kind, r.title, r.text, r.dish_name, r.category, r.badge, r.old_price, r.price, r.active, id);
  s.json({ item: db.prepare(`SELECT ${PROMO_COLS} FROM promos WHERE id=?`).get(id) });
});
app.delete('/api/admin/promos/:id', requireAdmin, (q, s) => {
  const row = db.prepare(`SELECT ${PROMO_COLS} FROM promos WHERE id=?`).get(parseInt(q.params.id, 10));
  if (!row) return s.status(404).json({ error: 'Публикация не найдена.' });
  db.prepare('DELETE FROM promos WHERE id=?').run(row.id);
  s.json({ ok: true, removed: row });
});
app.post('/api/admin/promos/restore', requireAdmin, (q, s) => {
  const items = Array.isArray(q.body.items) ? q.body.items.slice(0, 100) : [];
  const st = db.prepare('INSERT INTO promos (kind,title,text,dish_name,category,badge,old_price,price,active,created_at) VALUES (?,?,?,?,?,?,?,?,?,?)');
  db.transaction(() => { for (const r of items) { if (!r || !r.title) continue;
    st.run(r.kind || 'promo', String(r.title).slice(0, 90), String(r.text || '').slice(0, 600), r.dish_name || null, r.category || null, r.badge || null, r.old_price ?? null, r.price ?? null, r.active ? 1 : 0, r.created_at || new Date().toISOString()); } })();
  s.json({ ok: true });
});

/* ===== Каталог ===== */
const DISH_COLS = 'id,name,category,price,weight,descr,image,sort,hidden,created_at,updated_at';
function readDish(b) {
  const name = String(b.name || '').trim(), category = String(b.category || '').trim(), price = parseInt(b.price, 10);
  if (name.length < 2 || name.length > 120) return { error: 'Название от 2 до 120 символов.' };
  if (!db.prepare('SELECT id FROM categories WHERE id=?').get(category)) return { error: 'Выберите существующую категорию.' };
  if (!(price >= 0 && price <= 1000000)) return { error: 'Цена должна быть от 0 до 1 000 000 ₽.' };
  return { row: { name, category, price,
    weight: String(b.weight || '').trim().slice(0, 40),
    descr: String(b.descr || b.desc || '').trim().slice(0, 600),
    image: String(b.image || '').trim().slice(0, 300), hidden: b.hidden ? 1 : 0 } };
}
app.get('/api/catalog', (q, s) => s.json({
  categories: db.prepare('SELECT id,title,emoji,sort FROM categories ORDER BY sort, title').all(),
  dishes: db.prepare(`SELECT ${DISH_COLS} FROM dishes WHERE hidden=0 ORDER BY sort, id`).all()
}));
app.get('/api/admin/dishes', requireAdmin, (q, s) => s.json({
  categories: db.prepare('SELECT id,title,emoji,sort FROM categories ORDER BY sort, title').all(),
  dishes: db.prepare(`SELECT ${DISH_COLS} FROM dishes ORDER BY category, sort, id`).all()
}));
app.post('/api/dishes/seed', (q, s) => {
  if (db.prepare('SELECT COUNT(*) c FROM dishes').get().c > 0) return s.json({ ok: true, skipped: true });
  const n = importCatalog({ categories: q.body.categories, dishes: q.body.dishes });
  if (!n) return s.status(400).json({ error: 'Пустой каталог.' });
  metaSet('seed_catalog', 1);
  s.json({ ok: true, count: n });
});
app.post('/api/admin/catalog/reimport', requireAdmin, (q, s) => {
  try {
    const parsed = parseMenu(fs.readFileSync(path.join(__dirname, 'menu.html'), 'utf8'));
    const n = importCatalog(parsed);
    s.json({ ok: true, added: n, total: db.prepare('SELECT COUNT(*) c FROM dishes').get().c });
  } catch (e) { s.status(500).json({ error: 'Не удалось прочитать menu.html: ' + e.message }); }
});
app.post('/api/admin/categories', requireAdmin, (q, s) => {
  const title = String(q.body.title || '').trim();
  let id = String(q.body.id || '').trim().toLowerCase().replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40);
  if (title.length < 2 || title.length > 60) return s.status(400).json({ error: 'Название категории от 2 до 60 символов.' });
  if (!id) id = 'cat-' + Date.now().toString(36);
  if (db.prepare('SELECT id FROM categories WHERE id=?').get(id)) return s.status(400).json({ error: 'Категория с кодом «' + id + '» уже есть.' });
  const sort = db.prepare('SELECT COALESCE(MAX(sort),0)+1 s FROM categories').get().s;
  db.prepare('INSERT INTO categories (id,title,emoji,sort) VALUES (?,?,?,?)').run(id, title, iconFor(id, String(q.body.emoji || '')), sort);
  s.json({ item: db.prepare('SELECT id,title,emoji,sort FROM categories WHERE id=?').get(id) });
});
app.post('/api/admin/dishes', requireAdmin, (q, s) => {
  const d = readDish(q.body); if (d.error) return s.status(400).json({ error: d.error });
  const r = d.row;
  if (db.prepare('SELECT id FROM dishes WHERE name=?').get(r.name)) return s.status(400).json({ error: 'Блюдо с таким названием уже есть.' });
  const sort = db.prepare('SELECT COALESCE(MAX(sort),0)+1 s FROM dishes WHERE category=?').get(r.category).s;
  const res = db.prepare('INSERT INTO dishes (name,category,price,weight,descr,image,sort,hidden) VALUES (?,?,?,?,?,?,?,?)')
    .run(r.name, r.category, r.price, r.weight, r.descr, r.image, sort, r.hidden);
  s.json({ item: db.prepare(`SELECT ${DISH_COLS} FROM dishes WHERE id=?`).get(res.lastInsertRowid) });
});
app.post('/api/admin/dishes/reorder', requireAdmin, (q, s) => {
  const ids = Array.isArray(q.body.ids) ? q.body.ids.map(Number).filter(Boolean).slice(0, 600) : [];
  const st = db.prepare('UPDATE dishes SET sort=? WHERE id=?');
  db.transaction(() => { ids.forEach((id, i) => st.run(i, id)); })();
  s.json({ ok: true });
});
app.post('/api/admin/dishes/bulk', requireAdmin, (q, s) => {
  const ids = Array.isArray(q.body.ids) ? q.body.ids.map(Number).filter(Boolean).slice(0, 600) : [];
  const action = q.body.action;
  if (!ids.length) return s.status(400).json({ error: 'Не выбраны блюда.' });
  if (action === 'hide' || action === 'show') {
    const st = db.prepare(`UPDATE dishes SET hidden=?, updated_at=${NOW} WHERE id=?`);
    db.transaction(() => { ids.forEach(id => st.run(action === 'hide' ? 1 : 0, id)); })();
    return s.json({ ok: true, changed: ids.length });
  }
  if (action === 'delete') {
    const rows = ids.map(id => db.prepare(`SELECT ${DISH_COLS} FROM dishes WHERE id=?`).get(id)).filter(Boolean);
    db.transaction(() => { rows.forEach(r => { db.prepare('DELETE FROM dishes WHERE id=?').run(r.id); db.prepare('DELETE FROM stop_list WHERE name=?').run(r.name); }); })();
    return s.json({ ok: true, removed: rows });
  }
  s.status(400).json({ error: 'Неизвестное действие.' });
});
app.put('/api/admin/dishes/:id', requireAdmin, (q, s) => {
  const id = parseInt(q.params.id, 10);
  const old = db.prepare('SELECT * FROM dishes WHERE id=?').get(id);
  if (!old) return s.status(404).json({ error: 'Блюдо не найдено.' });
  const d = readDish(q.body); if (d.error) return s.status(400).json({ error: d.error });
  const r = d.row;
  if (db.prepare('SELECT id FROM dishes WHERE name=? AND id<>?').get(r.name, id)) return s.status(400).json({ error: 'Блюдо с таким названием уже есть.' });
  db.transaction(() => {
    db.prepare(`UPDATE dishes SET name=?,category=?,price=?,weight=?,descr=?,image=?,hidden=?,updated_at=${NOW} WHERE id=?`)
      .run(r.name, r.category, r.price, r.weight, r.descr, r.image, r.hidden, id);
    if (old.name !== r.name) {
      db.prepare('UPDATE stop_list SET name=? WHERE name=?').run(r.name, old.name);
      db.prepare('UPDATE promos SET dish_name=? WHERE dish_name=?').run(r.name, old.name);
    }
  })();
  s.json({ item: db.prepare(`SELECT ${DISH_COLS} FROM dishes WHERE id=?`).get(id) });
});
app.delete('/api/admin/dishes/:id', requireAdmin, (q, s) => {
  const row = db.prepare(`SELECT ${DISH_COLS} FROM dishes WHERE id=?`).get(parseInt(q.params.id, 10));
  if (!row) return s.status(404).json({ error: 'Блюдо не найдено.' });
  db.transaction(() => { db.prepare('DELETE FROM dishes WHERE id=?').run(row.id); db.prepare('DELETE FROM stop_list WHERE name=?').run(row.name); })();
  s.json({ ok: true, removed: row });
});
app.post('/api/admin/dishes/restore', requireAdmin, (q, s) => {
  const items = Array.isArray(q.body.items) ? q.body.items.slice(0, 300) : [];
  const ic = db.prepare('INSERT OR IGNORE INTO categories (id,title,emoji,sort) VALUES (?,?,?,?)');
  const st = db.prepare('INSERT OR IGNORE INTO dishes (name,category,price,weight,descr,image,sort,hidden) VALUES (?,?,?,?,?,?,?,?)');
  db.transaction(() => { for (const r of items) { if (!r || !r.name) continue;
    ic.run(r.category, r.category, iconFor(r.category), 99);
    st.run(String(r.name).slice(0, 120), r.category, Math.max(0, parseInt(r.price, 10) || 0), String(r.weight || '').slice(0, 40), String(r.descr || '').slice(0, 600), String(r.image || '').slice(0, 300), parseInt(r.sort, 10) || 0, r.hidden ? 1 : 0); } })();
  s.json({ ok: true });
});
app.post('/api/admin/upload', requireAdmin, (q, s) => {
  const m = /^data:image\/(jpeg|jpg|png|webp);base64,(.+)$/.exec(String(q.body.data || ''));
  if (!m) return s.status(400).json({ error: 'Поддерживаются JPG, PNG и WebP.' });
  const buf = Buffer.from(m[2], 'base64');
  if (buf.length > 8 * 1024 * 1024) return s.status(400).json({ error: 'Файл больше 8 МБ.' });
  const ext = m[1] === 'jpeg' ? 'jpg' : m[1];
  const base = String(q.body.filename || 'dish').toLowerCase().replace(/\.[a-z0-9]+$/, '').replace(/[^a-z0-9-]/g, '-').replace(/-+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'dish';
  const dir = UPLOAD_DIR || path.join(__dirname, 'images', 'menu');
  fs.mkdirSync(dir, { recursive: true });
  const file = base + '-' + Date.now().toString(36) + '.' + ext;
  fs.writeFileSync(path.join(dir, file), buf);
  s.json({ path: (UPLOAD_DIR ? 'uploads/' : 'images/menu/') + file });
});

/* Неизвестный API-адрес — понятный JSON, а не HTML */
app.use('/api', (q, s) => s.status(404).json({ error: 'На сервере нет обработчика ' + q.method + ' /api' + q.path + '. Запущен устаревший server.js — замени файл и перезапусти сервер.' }));

/* Служебные файлы не отдаём. Сравнение без учёта регистра: на Windows /SAMURAI.DB открыл бы ту же базу */
const privateFiles = ['/samurai.db', '/samurai.db-wal', '/samurai.db-shm', '/server.js', '/package.json', '/package-lock.json', '/zapusk.bat', '/render.yaml', '/readme.md'];
app.use((q, s, n) => {
  let p = q.path;
  try { p = decodeURIComponent(p); } catch (e) { return s.status(400).end(); }
  p = p.toLowerCase().replace(/\\/g, '/').replace(/\/+$/, '');
  const hidden = privateFiles.includes(p) || p.startsWith('/node_modules') || /\/\./.test(p) || /\.(db|bat|pdf)(-wal|-shm)?$/.test(p);
  return hidden ? s.status(404).end() : n();
});
if (UPLOAD_DIR) app.use('/uploads', express.static(UPLOAD_DIR));
app.use(express.static(__dirname));

const server = app.listen(PORT, () => {
  console.log('==============================================');
  console.log('  САМУРАЙ · сервер версии ' + VERSION);
  console.log('  Сайт:   http://localhost:' + PORT);
  console.log('  Панель: http://localhost:' + PORT + '/admin.html');
  console.log('  Вход:   ' + ADMIN_EMAIL + ' / ' + ADMIN_PASS);
  console.log('  Блюда: ' + db.prepare('SELECT COUNT(*) c FROM dishes').get().c + ' · категорий: ' + db.prepare('SELECT COUNT(*) c FROM categories').get().c +
    ' · отзывов: ' + db.prepare('SELECT COUNT(*) c FROM reviews').get().c + ' · акций: ' + db.prepare('SELECT COUNT(*) c FROM promos').get().c);
  console.log('==============================================');
});
server.on('error', (err) => {
  if (err.code === 'EADDRINUSE') console.log('Порт ' + PORT + ' занят старым сервером. Запусти zapusk.bat двойным кликом.');
  else console.error('Ошибка сервера:', err.message);
  process.exit(1);
});