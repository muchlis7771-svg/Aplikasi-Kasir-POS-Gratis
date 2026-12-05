/**
 * J-DATA POS — Cloudflare Worker (single file)
 * Multi-toko, trial 14 hari, dashboard Head Admin, kasir, stok & resep,
 * laporan, bot Telegram, PWA (siap dijadikan APK lewat PWABuilder).
 *
 * Binding wajib : D1 database -> nama variabel  DB  (jdata_db)
 * Secret opsional: TELEGRAM_BOT_TOKEN, HEADADMIN_PASSWORD, RESET_KEY
 * Variabel opsional: TELEGRAM_BOT_USERNAME (default warkop_rafli_bot)
 * Cron opsional  : "0 13 * * *"  (= 21:00 WITA) untuk laporan harian
 */

const TRIAL_DAYS = 14;
const TZ_OFFSET_MS = 8 * 3600 * 1000; // WITA
const DEFAULT_ADMIN_USER = 'headadmin';
const DEFAULT_ADMIN_PASS = null; // isi lewat secret HEADADMIN_PASSWORD; kalau kosong dibuat acak (lihat /reset-headadmin)
const SESSION_DAYS = 30;
const DAY = 86400000;

// ---------------------------------------------------------------- schema
const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS jd_stores (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, owner_name TEXT, phone TEXT, address TEXT, status TEXT NOT NULL DEFAULT 'active', trial_end TEXT, paid_until TEXT, tg_chat_id TEXT, tg_link_code TEXT, receipt_note TEXT, created_at TEXT, is_demo INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS jd_users (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER, username TEXT NOT NULL UNIQUE COLLATE NOCASE, name TEXT, pass_hash TEXT NOT NULL, role TEXT NOT NULL, active INTEGER NOT NULL DEFAULT 1, must_change INTEGER NOT NULL DEFAULT 0, created_at TEXT, last_login TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_sessions (token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, expires_at TEXT NOT NULL)`,
  `CREATE TABLE IF NOT EXISTS jd_menu (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER NOT NULL, name TEXT NOT NULL, category TEXT, price INTEGER NOT NULL DEFAULT 0, hpp INTEGER NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_stock (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER NOT NULL, name TEXT NOT NULL, unit TEXT, qty REAL NOT NULL DEFAULT 0, min_qty REAL NOT NULL DEFAULT 0, cost_per_unit REAL NOT NULL DEFAULT 0, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_recipes (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER NOT NULL, menu_id INTEGER NOT NULL, stock_id INTEGER NOT NULL, qty REAL NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS jd_promos (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER NOT NULL, name TEXT NOT NULL, type TEXT NOT NULL DEFAULT 'percent', value REAL NOT NULL DEFAULT 0, active INTEGER NOT NULL DEFAULT 1)`,
  `CREATE TABLE IF NOT EXISTS jd_transactions (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER NOT NULL, user_id INTEGER, cashier TEXT, code TEXT, subtotal INTEGER NOT NULL DEFAULT 0, discount INTEGER NOT NULL DEFAULT 0, total INTEGER NOT NULL DEFAULT 0, hpp_total INTEGER NOT NULL DEFAULT 0, pay_method TEXT, paid INTEGER NOT NULL DEFAULT 0, change_amt INTEGER NOT NULL DEFAULT 0, note TEXT, created_at TEXT, local_date TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_transaction_items (id INTEGER PRIMARY KEY AUTOINCREMENT, trx_id INTEGER NOT NULL, store_id INTEGER NOT NULL, menu_id INTEGER, name TEXT, qty INTEGER NOT NULL DEFAULT 1, price INTEGER NOT NULL DEFAULT 0, hpp INTEGER NOT NULL DEFAULT 0, subtotal INTEGER NOT NULL DEFAULT 0)`,
  `CREATE TABLE IF NOT EXISTS jd_settings (key TEXT PRIMARY KEY, value TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_role_perms (store_id INTEGER NOT NULL, role TEXT NOT NULL, perms TEXT NOT NULL, PRIMARY KEY (store_id, role))`,
  `CREATE TABLE IF NOT EXISTS jd_tables (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER NOT NULL, name TEXT NOT NULL, token TEXT NOT NULL UNIQUE, active INTEGER NOT NULL DEFAULT 1, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_orders (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER NOT NULL, table_id INTEGER, table_name TEXT, customer TEXT, note TEXT, items TEXT, total INTEGER NOT NULL DEFAULT 0, status TEXT NOT NULL DEFAULT 'baru', trx_id INTEGER, created_at TEXT, updated_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_support (id INTEGER PRIMARY KEY AUTOINCREMENT, store_id INTEGER, user_id INTEGER, store_name TEXT, user_name TEXT, category TEXT, message TEXT, is_read INTEGER NOT NULL DEFAULT 0, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_licenses (id INTEGER PRIMARY KEY AUTOINCREMENT, code TEXT NOT NULL UNIQUE, days INTEGER NOT NULL DEFAULT 90, batch TEXT, status TEXT NOT NULL DEFAULT 'baru', buyer_name TEXT, buyer_email TEXT, buyer_phone TEXT, order_ref TEXT, sold_at TEXT, store_id INTEGER, store_name TEXT, used_by TEXT, used_at TEXT, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_lynk_orders (ref TEXT PRIMARY KEY, created_at TEXT)`,
  `CREATE TABLE IF NOT EXISTS jd_lynk_log (id INTEGER PRIMARY KEY AUTOINCREMENT, ref TEXT, event TEXT, result TEXT, payload TEXT, created_at TEXT)`,
  `CREATE INDEX IF NOT EXISTS ix_orders_store ON jd_orders(store_id, status)`,
  `CREATE INDEX IF NOT EXISTS ix_lic_status ON jd_licenses(status, days)`,
  `CREATE INDEX IF NOT EXISTS ix_lic_email ON jd_licenses(buyer_email)`,
  `CREATE INDEX IF NOT EXISTS ix_lic_store ON jd_licenses(store_id)`,
  `CREATE INDEX IF NOT EXISTS ix_tables_store ON jd_tables(store_id)`,
  `CREATE INDEX IF NOT EXISTS ix_trx_store_date ON jd_transactions(store_id, local_date)`,
  `CREATE INDEX IF NOT EXISTS ix_items_trx ON jd_transaction_items(trx_id)`,
  `CREATE INDEX IF NOT EXISTS ix_items_store ON jd_transaction_items(store_id)`,
  `CREATE INDEX IF NOT EXISTS ix_menu_store ON jd_menu(store_id)`,
  `CREATE INDEX IF NOT EXISTS ix_stock_store ON jd_stock(store_id)`,
  `CREATE INDEX IF NOT EXISTS ix_recipes_menu ON jd_recipes(menu_id)`,
  `CREATE INDEX IF NOT EXISTS ix_users_store ON jd_users(store_id)`,
  `CREATE INDEX IF NOT EXISTS ix_sessions_user ON jd_sessions(user_id)`,
];

let schemaReady = false;
async function ensureSchema(env) {
  if (schemaReady) return;
  await env.DB.batch(SCHEMA.filter((s) => s.startsWith('CREATE TABLE')).map((s) => env.DB.prepare(s)));
  const cols = (await env.DB.prepare(`PRAGMA table_info(jd_stores)`).all()).results.map((c) => c.name);
  if (!cols.includes('is_demo')) await env.DB.prepare(`ALTER TABLE jd_stores ADD COLUMN is_demo INTEGER NOT NULL DEFAULT 0`).run();
  if (!cols.includes('qr_key')) await env.DB.prepare(`ALTER TABLE jd_stores ADD COLUMN qr_key TEXT`).run();
  await env.DB.batch(SCHEMA.filter((s) => s.startsWith('CREATE INDEX')).map((s) => env.DB.prepare(s)));
  const admin = await env.DB.prepare(`SELECT id FROM jd_users WHERE role='headadmin' LIMIT 1`).first();
  if (!admin) {
    const pw = env.HEADADMIN_PASSWORD || DEFAULT_ADMIN_PASS || 'Jd-' + randCode(12);
    await env.DB.prepare(
      `INSERT INTO jd_users (store_id, username, name, pass_hash, role, active, must_change, created_at) VALUES (NULL, ?, 'Head Admin', ?, 'headadmin', 1, 1, ?)`
    ).bind(DEFAULT_ADMIN_USER, await hashPw(pw), nowIso()).run();
  }
  schemaReady = true;
}

// ---------------------------------------------------------------- utils
const nowIso = () => new Date().toISOString();
const localDate = (d = new Date()) => new Date(d.getTime() + TZ_OFFSET_MS).toISOString().slice(0, 10);
const addDays = (iso, n) => new Date(Date.parse(iso) + n * DAY).toISOString();
const int = (v, d = 0) => { const n = Math.round(Number(v)); return Number.isFinite(n) ? n : d; };
const num = (v, d = 0) => { const n = Number(v); return Number.isFinite(n) ? n : d; };
const str = (v, max = 200) => String(v ?? '').trim().slice(0, max);
const rp = (n) => 'Rp ' + Math.round(Number(n) || 0).toLocaleString('id-ID');
const escHtml = (s) => String(s ?? '').replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c]));

function json(data, status = 200, headers = {}) {
  return new Response(JSON.stringify(data), { status, headers: { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers } });
}
function html(body, status = 200, headers = {}) {
  return new Response(body, { status, headers: { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store', ...headers } });
}
function redirect(to, headers = {}) { return new Response(null, { status: 302, headers: { location: to, ...headers } }); }
class HttpError extends Error { constructor(status, msg) { super(msg); this.status = status; } }
const fail = (status, msg) => { throw new HttpError(status, msg); };

function b64e(bytes) { let s = ''; for (const b of bytes) s += String.fromCharCode(b); return btoa(s); }
function b64d(s) { return Uint8Array.from(atob(s), (c) => c.charCodeAt(0)); }
function randToken(n = 32) { return b64e(crypto.getRandomValues(new Uint8Array(n))).replace(/[+/=]/g, '').slice(0, n); }
function randCode(n = 6) { const a = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'; const r = crypto.getRandomValues(new Uint8Array(n)); return Array.from(r, (x) => a[x % a.length]).join(''); }
async function sha256hex(s) { const h = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)); return Array.from(new Uint8Array(h), (b) => b.toString(16).padStart(2, '0')).join(''); }

async function hashPw(pw, saltB64) {
  const salt = saltB64 ? b64d(saltB64) : crypto.getRandomValues(new Uint8Array(16));
  const key = await crypto.subtle.importKey('raw', new TextEncoder().encode(pw), 'PBKDF2', false, ['deriveBits']);
  const bits = await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt, iterations: 100000 }, key, 256);
  return `pbkdf2$100000$${b64e(salt)}$${b64e(new Uint8Array(bits))}`;
}
async function verifyPw(pw, stored) {
  if (!stored || !stored.startsWith('pbkdf2$')) return false;
  const calc = await hashPw(pw, stored.split('$')[2]);
  if (calc.length !== stored.length) return false;
  let diff = 0; for (let i = 0; i < calc.length; i++) diff |= calc.charCodeAt(i) ^ stored.charCodeAt(i);
  return diff === 0;
}
function getCookie(req, name) {
  const c = req.headers.get('cookie') || '';
  const m = c.match(new RegExp('(?:^|;\\s*)' + name + '=([^;]+)'));
  return m ? decodeURIComponent(m[1]) : null;
}
function sessionCookie(token, maxAge) {
  return `jd_sess=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${maxAge}`;
}
async function body(req) { try { return await req.json(); } catch { return {}; } }

// ---------------------------------------------------------------- access / trial
function storeAccess(store) {
  if (!store) return { ok: true, label: 'admin' };
  if (store.is_demo) { const end = Date.parse(store.trial_end); return { ok: Date.now() < end, label: Date.now() < end ? 'demo' : 'expired', end, daysLeft: 1, demo: true }; }
  const ends = [store.trial_end, store.paid_until].filter(Boolean).map((d) => Date.parse(d));
  const end = ends.length ? Math.max(...ends) : 0;
  const daysLeft = Math.ceil((end - Date.now()) / DAY);
  const paid = store.paid_until && Date.parse(store.paid_until) > Date.now();
  if (store.status === 'blocked') return { ok: false, label: 'diblokir', end, daysLeft };
  if (Date.now() > end) return { ok: false, label: 'expired', end, daysLeft };
  return { ok: true, label: paid ? 'aktif' : 'trial', end, daysLeft };
}

async function getAuth(req, env) {
  const token = getCookie(req, 'jd_sess');
  if (!token) return null;
  const row = await env.DB.prepare(
    `SELECT u.id, u.username, u.name, u.role, u.store_id, u.active, u.must_change, s.expires_at
     FROM jd_sessions s JOIN jd_users u ON u.id = s.user_id WHERE s.token = ?`
  ).bind(token).first();
  if (!row || !row.active || Date.parse(row.expires_at) < Date.now()) return null;
  const store = row.store_id ? await env.DB.prepare(`SELECT * FROM jd_stores WHERE id = ?`).bind(row.store_id).first() : null;
  const perms = store ? await permsFor(env, store, row.role) : [];
  return { user: row, store, token, access: storeAccess(store), perms };
}
const STORE_ROLES = ['owner', 'om', 'admin', 'spv', 'kasir'];
const LIMITED_PERMS = ['kasir', 'pesanan'];
function requireStore(auth) {
  if (!auth) fail(401, 'Silakan login');
  if (!STORE_ROLES.includes(auth.user.role) || !auth.store) fail(403, 'Akses ditolak');
  if (!auth.access.ok) {
    // trial/langganan habis: tetap bisa transaksi saja, fitur lain dikunci
    if (auth.access.label === 'expired' && !auth.store.is_demo) { auth.limited = true; auth.perms = auth.perms.filter((p) => LIMITED_PERMS.includes(p)); }
    else fail(402, auth.access.label === 'diblokir' ? 'Toko diblokir' : 'Masa demo habis');
  }
  return auth;
}
function requireAdmin(auth) {
  if (!auth) fail(401, 'Silakan login');
  if (auth.user.role !== 'headadmin') fail(403, 'Khusus Head Admin');
  return auth;
}
async function getSetting(env, key, def = null) { const r = await env.DB.prepare(`SELECT value FROM jd_settings WHERE key = ?`).bind(key).first(); return r ? r.value : def; }
async function setSetting(env, key, value) { await env.DB.prepare(`INSERT INTO jd_settings (key, value) VALUES (?, ?) ON CONFLICT(key) DO UPDATE SET value = excluded.value`).bind(key, value == null ? null : String(value)).run(); }

// ---------------------------------------------------------------- telegram
// Token bot: dari secret TELEGRAM_BOT_TOKEN, atau disimpan Head Admin lewat dashboard (tabel jd_settings)
let tokenCache = { v: null, t: 0 };
async function botToken(env) {
  if (env.TELEGRAM_BOT_TOKEN) return env.TELEGRAM_BOT_TOKEN;
  if (Date.now() - tokenCache.t < 60000) return tokenCache.v;
  tokenCache = { v: await getSetting(env, 'tg_token'), t: Date.now() };
  return tokenCache.v;
}
let TG_BASE = 'https://api.telegram.org';
async function tgRaw(token, method, payload) {
  try {
    const isForm = payload instanceof FormData;
    const r = await fetch(`${TG_BASE}/bot${token}/${method}`, isForm ? { method: 'POST', body: payload } : { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(payload) });
    return await r.json();
  } catch (e) { return { ok: false, description: e.message }; }
}
async function tg(env, method, payload) {
  const token = await botToken(env);
  if (!token) return { ok: false, description: 'Token bot belum diisi' };
  return tgRaw(token, method, payload);
}
function sendTG(env, chatId, text) { if (!chatId) return Promise.resolve(null); return tg(env, 'sendMessage', { chat_id: chatId, text, parse_mode: 'HTML', disable_web_page_preview: true }); }
async function notifyAdmin(env, text) { const chat = await getSetting(env, 'admin_chat_id'); if (chat) await sendTG(env, chat, text); }
async function webhookSecret(env, token) { return (await sha256hex('jdata:' + (token || (await botToken(env)) || ''))).slice(0, 40); }
async function botUsername(env) { return env.TELEGRAM_BOT_USERNAME || (await getSetting(env, 'bot_username')) || 'warkop_rafli_bot'; }
async function setupWebhook(env, origin, token) {
  const r = await tgRaw(token, 'setWebhook', { url: origin + '/telegram/webhook', secret_token: await webhookSecret(env, token), allowed_updates: ['message'], drop_pending_updates: true });
  if (!r.ok) fail(400, 'Telegram: ' + (r.description || 'gagal pasang webhook'));
  await tgRaw(token, 'setMyCommands', { commands: [
    { command: 'omzet', description: 'Omzet hari ini (/omzet bulan)' }, { command: 'laris', description: 'Menu terlaris bulan ini' },
    { command: 'stok', description: 'Stok menipis' }, { command: 'transaksi', description: '5 transaksi terakhir' },
    { command: 'toko', description: 'Admin: daftar toko' }, { command: 'statistik', description: 'Admin: statistik' }, { command: 'bantuan', description: 'Bantuan' },
  ] });
  await setSetting(env, 'tg_webhook', origin + '/telegram/webhook');
}

async function storeSummary(env, storeId, from, to) {
  const s = await env.DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) omzet, COALESCE(SUM(hpp_total),0) hpp, COALESCE(SUM(discount),0) disc FROM jd_transactions WHERE store_id = ? AND local_date BETWEEN ? AND ?`).bind(storeId, from, to).first();
  const top = await env.DB.prepare(`SELECT i.name, SUM(i.qty) qty, SUM(i.subtotal) total FROM jd_transaction_items i JOIN jd_transactions t ON t.id = i.trx_id WHERE t.store_id = ? AND t.local_date BETWEEN ? AND ? GROUP BY i.name ORDER BY qty DESC LIMIT 5`).bind(storeId, from, to).all();
  return { ...s, top: top.results };
}
function fmtSummary(title, s) {
  let t = `<b>${escHtml(title)}</b>\n🧾 Transaksi: <b>${s.n}</b>\n💰 Omzet: <b>${rp(s.omzet)}</b>\n📦 HPP: ${rp(s.hpp)}\n📈 Laba kotor: <b>${rp(s.omzet - s.hpp)}</b>`;
  if (s.top?.length) t += `\n\n🔥 <b>Terlaris</b>\n` + s.top.map((r, i) => `${i + 1}. ${escHtml(r.name)} — ${r.qty}x`).join('\n');
  return t;
}
async function lowStockText(env, storeId) {
  const r = await env.DB.prepare(`SELECT name, qty, min_qty, unit FROM jd_stock WHERE store_id = ? AND qty <= min_qty ORDER BY name`).bind(storeId).all();
  if (!r.results.length) return '✅ Semua stok aman.';
  return '⚠️ <b>Stok menipis</b>\n' + r.results.map((s) => `• ${escHtml(s.name)}: <b>${+s.qty.toFixed(2)}</b> ${escHtml(s.unit || '')} (min ${s.min_qty})`).join('\n');
}

async function handleTelegram(req, env) {
  if (req.headers.get('x-telegram-bot-api-secret-token') !== (await webhookSecret(env))) return new Response('forbidden', { status: 403 });
  await ensureSchema(env);
  const upd = await body(req);
  const msg = upd.message || upd.edited_message;
  if (!msg || !msg.text) return new Response('ok');
  const chatId = String(msg.chat.id);
  const [cmdRaw, ...args] = msg.text.trim().split(/\s+/);
  const cmd = cmdRaw.split('@')[0].toLowerCase();
  const reply = (t) => sendTG(env, chatId, t);
  const adminChat = await getSetting(env, 'admin_chat_id');
  const isAdmin = adminChat === chatId;
  const store = await env.DB.prepare(`SELECT * FROM jd_stores WHERE tg_chat_id = ? LIMIT 1`).bind(chatId).first();
  const today = localDate();
  const monthStart = today.slice(0, 8) + '01';

  if (cmd === '/start' && args[0]) {
    const code = args[0].toUpperCase();
    const adminCode = await getSetting(env, 'admin_link_code');
    if (adminCode && code === adminCode) {
      await setSetting(env, 'admin_chat_id', chatId);
      await reply('✅ Chat ini sekarang terhubung sebagai <b>Head Admin J-DATA</b>.\nKetik /bantuan untuk daftar perintah.');
      return new Response('ok');
    }
    const s = await env.DB.prepare(`SELECT * FROM jd_stores WHERE tg_link_code = ?`).bind(code).first();
    if (!s) { await reply('❌ Kode tidak dikenal. Ambil kode baru di menu Pengaturan aplikasi.'); return new Response('ok'); }
    await env.DB.prepare(`UPDATE jd_stores SET tg_chat_id = ?, tg_link_code = NULL WHERE id = ?`).bind(chatId, s.id).run();
    await reply(`✅ Terhubung ke toko <b>${escHtml(s.name)}</b>.\nNotifikasi transaksi & laporan harian akan dikirim ke sini.\nKetik /bantuan untuk daftar perintah.`);
    return new Response('ok');
  }
  if (cmd === '/start' || cmd === '/bantuan' || cmd === '/help') {
    let t = '🤖 <b>Bot J-DATA POS</b>\n\n';
    if (store) t += `Toko: <b>${escHtml(store.name)}</b>\n/omzet — omzet hari ini\n/omzet bulan — omzet bulan ini\n/laris — menu terlaris bulan ini\n/stok — stok menipis\n/transaksi — 5 transaksi terakhir\n`;
    if (isAdmin) t += `\n<b>Head Admin</b>\n/toko — daftar toko & status\n/statistik — statistik platform\n`;
    if (!store && !isAdmin) t += 'Chat ini belum terhubung. Buka aplikasi → Pengaturan → Hubungkan Telegram.';
    await reply(t); return new Response('ok');
  }
  if (store && cmd === '/omzet') {
    const month = (args[0] || '').toLowerCase().startsWith('bulan');
    const s = await storeSummary(env, store.id, month ? monthStart : today, today);
    await reply(fmtSummary(`${store.name} — ${month ? 'Bulan ini' : 'Hari ini (' + today + ')'}`, s)); return new Response('ok');
  }
  if (store && cmd === '/laris') {
    const s = await storeSummary(env, store.id, monthStart, today);
    await reply(s.top.length ? '🔥 <b>Terlaris bulan ini</b>\n' + s.top.map((r, i) => `${i + 1}. ${escHtml(r.name)} — ${r.qty}x (${rp(r.total)})`).join('\n') : 'Belum ada penjualan bulan ini.');
    return new Response('ok');
  }
  if (store && cmd === '/stok') { await reply(await lowStockText(env, store.id)); return new Response('ok'); }
  if (store && cmd === '/transaksi') {
    const r = await env.DB.prepare(`SELECT code, total, pay_method, cashier, created_at FROM jd_transactions WHERE store_id = ? ORDER BY id DESC LIMIT 5`).bind(store.id).all();
    await reply(r.results.length ? '🧾 <b>5 transaksi terakhir</b>\n' + r.results.map((x) => `• ${x.code} — <b>${rp(x.total)}</b> (${escHtml(x.pay_method)}, ${escHtml(x.cashier || '-')})`).join('\n') : 'Belum ada transaksi.');
    return new Response('ok');
  }
  if (isAdmin && cmd === '/toko') {
    const r = await env.DB.prepare(`SELECT * FROM jd_stores WHERE is_demo = 0 ORDER BY id DESC LIMIT 30`).all();
    await reply(r.results.length ? '🏪 <b>Daftar toko</b>\n' + r.results.map((s) => { const a = storeAccess(s); return `• <b>${escHtml(s.name)}</b> — ${a.label}${a.ok ? ` (${a.daysLeft} hari)` : ''}`; }).join('\n') : 'Belum ada toko.');
    return new Response('ok');
  }
  if (isAdmin && cmd === '/statistik') {
    const st = await adminStats(env);
    await reply(`📊 <b>Statistik J-DATA</b>\n🏪 Toko: ${st.stores} (trial ${st.trial}, aktif ${st.active}, expired ${st.expired}, blokir ${st.blocked})\n👥 User: ${st.users}\n🆕 Toko baru 7 hari: ${st.new7}\n🧾 Transaksi hari ini: ${st.trxToday}\n💰 Omzet semua toko hari ini: ${rp(st.omzetToday)}`);
    return new Response('ok');
  }
  await reply('Perintah tidak dikenal. Ketik /bantuan');
  return new Response('ok');
}

// ---------------------------------------------------------------- cron: laporan harian
let dailyChecked = 0;
async function maybeDaily(env) {
  if (Date.now() - dailyChecked < 300000) return;
  dailyChecked = Date.now();
  const hourWita = new Date(Date.now() + TZ_OFFSET_MS).getUTCHours();
  if (hourWita < 21) return;
  if ((await getSetting(env, 'last_daily')) === localDate()) return;
  await runDaily(env);
}
async function runDaily(env) {
  await ensureSchema(env);
  const today = localDate();
  await setSetting(env, 'last_daily', today);
  const stores = (await env.DB.prepare(`SELECT * FROM jd_stores WHERE is_demo = 0`).all()).results;
  const expiring = [];
  for (const s of stores) {
    const a = storeAccess(s);
    if (a.ok && s.tg_chat_id) {
      const sum = await storeSummary(env, s.id, today, today);
      await sendTG(env, s.tg_chat_id, fmtSummary(`📅 Laporan harian ${s.name} — ${today}`, sum) + '\n\n' + (await lowStockText(env, s.id)));
    }
    if (a.ok && a.daysLeft <= 3) {
      expiring.push(`• ${escHtml(s.name)} — ${a.label}, sisa ${a.daysLeft} hari (${escHtml(s.phone || '-')})`);
      if (s.tg_chat_id) await sendTG(env, s.tg_chat_id, `⏳ Masa ${a.label} toko <b>${escHtml(s.name)}</b> tersisa <b>${a.daysLeft} hari</b>. Hubungi admin untuk perpanjang.`);
    }
  }
  const st = await adminStats(env);
  await notifyAdmin(env, `📊 <b>Ringkasan J-DATA ${today}</b>\n🏪 Toko: ${st.stores} (trial ${st.trial}, aktif ${st.active}, expired ${st.expired})\n🧾 Transaksi hari ini: ${st.trxToday}\n💰 Omzet: ${rp(st.omzetToday)}` + (expiring.length ? `\n\n⏳ <b>Akan habis ≤3 hari</b>\n${expiring.join('\n')}` : ''));
}

// ---------------------------------------------------------------- admin
async function adminStats(env) {
  const stores = (await env.DB.prepare(`SELECT * FROM jd_stores WHERE is_demo = 0`).all()).results;
  const c = { trial: 0, aktif: 0, expired: 0, diblokir: 0 };
  for (const s of stores) c[storeAccess(s).label]++;
  const users = await env.DB.prepare(`SELECT COUNT(*) n FROM jd_users WHERE role != 'headadmin' AND (store_id IS NULL OR store_id NOT IN (SELECT id FROM jd_stores WHERE is_demo = 1))`).first();
  const t = await env.DB.prepare(`SELECT COUNT(*) n, COALESCE(SUM(total),0) omzet FROM jd_transactions WHERE local_date = ? AND store_id NOT IN (SELECT id FROM jd_stores WHERE is_demo = 1)`).bind(localDate()).first();
  const new7 = stores.filter((s) => Date.parse(s.created_at) > Date.now() - 7 * DAY).length;
  return { stores: stores.length, trial: c.trial, active: c.aktif, expired: c.expired, blocked: c.diblokir, users: users.n, trxToday: t.n, omzetToday: t.omzet, new7 };
}

async function adminApi(req, env, auth, path, method) {
  requireAdmin(auth);
  if (path === '/api/admin/stats' && method === 'GET') {
    const st = await adminStats(env);
    const daily = await env.DB.prepare(`SELECT local_date d, COUNT(*) n, SUM(total) omzet FROM jd_transactions WHERE local_date >= ? AND store_id NOT IN (SELECT id FROM jd_stores WHERE is_demo = 1) GROUP BY local_date ORDER BY local_date`).bind(localDate(new Date(Date.now() - 13 * DAY))).all();
    return json({ ...st, daily: daily.results });
  }
  if (path === '/api/admin/stores' && method === 'GET') {
    const since = localDate(new Date(Date.now() - 29 * DAY));
    const r = await env.DB.prepare(
      `SELECT s.*,
        (SELECT COUNT(*) FROM jd_users u WHERE u.store_id = s.id) users,
        (SELECT username FROM jd_users u WHERE u.store_id = s.id AND u.role='owner' ORDER BY u.id LIMIT 1) owner_username,
        (SELECT COUNT(*) FROM jd_transactions t WHERE t.store_id = s.id) trx_all,
        (SELECT COALESCE(SUM(total),0) FROM jd_transactions t WHERE t.store_id = s.id AND t.local_date >= ?) omzet30,
        (SELECT MAX(created_at) FROM jd_transactions t WHERE t.store_id = s.id) last_trx,
        (SELECT MAX(last_login) FROM jd_users u WHERE u.store_id = s.id) last_login
       FROM jd_stores s WHERE s.is_demo = 0 ORDER BY s.id DESC`
    ).bind(since).all();
    return json({ stores: r.results.map((s) => { const a = storeAccess(s); return { ...s, tg_link_code: undefined, status_label: a.label, days_left: a.daysLeft, end: a.end ? new Date(a.end).toISOString() : null }; }) });
  }
  let m = path.match(/^\/api\/admin\/stores\/(\d+)$/);
  if (m && method === 'PUT') {
    const id = int(m[1]); const b = await body(req);
    const s = await env.DB.prepare(`SELECT * FROM jd_stores WHERE id = ?`).bind(id).first();
    if (!s) fail(404, 'Toko tidak ditemukan');
    const base = (d) => new Date(Math.max(Date.now(), d ? Date.parse(d) : 0)).toISOString();
    let note = '';
    if (b.action === 'extend_trial') { await env.DB.prepare(`UPDATE jd_stores SET trial_end = ? WHERE id = ?`).bind(addDays(base(s.trial_end), int(b.days, 14)), id).run(); note = `Trial diperpanjang ${int(b.days, 14)} hari`; }
    else if (b.action === 'extend_paid') { await env.DB.prepare(`UPDATE jd_stores SET paid_until = ?, status='active' WHERE id = ?`).bind(addDays(base(s.paid_until), int(b.days, 30)), id).run(); note = `Langganan aktif +${int(b.days, 30)} hari`; }
    else if (b.action === 'block') { await env.DB.prepare(`UPDATE jd_stores SET status='blocked' WHERE id = ?`).bind(id).run(); note = 'Toko diblokir'; }
    else if (b.action === 'unblock') { await env.DB.prepare(`UPDATE jd_stores SET status='active' WHERE id = ?`).bind(id).run(); note = 'Blokir dibuka'; }
    else if (b.action === 'end_now') { await env.DB.prepare(`UPDATE jd_stores SET trial_end = ?, paid_until = NULL WHERE id = ?`).bind(nowIso(), id).run(); note = 'Masa aktif dihentikan'; }
    else fail(400, 'Aksi tidak dikenal');
    if (s.tg_chat_id && b.action !== 'block') await sendTG(env, s.tg_chat_id, `ℹ️ Info dari admin J-DATA: ${note}.`);
    return json({ ok: true, note });
  }
  if (m && method === 'DELETE') {
    const id = int(m[1]); const b = await body(req);
    const s = await env.DB.prepare(`SELECT name FROM jd_stores WHERE id = ?`).bind(id).first();
    if (!s) fail(404, 'Toko tidak ditemukan');
    if (str(b.confirm) !== s.name) fail(400, 'Nama toko konfirmasi tidak cocok');
    await env.DB.batch([
      env.DB.prepare(`DELETE FROM jd_sessions WHERE user_id IN (SELECT id FROM jd_users WHERE store_id = ?)`).bind(id),
      ...['jd_users', 'jd_menu', 'jd_stock', 'jd_recipes', 'jd_promos', 'jd_transaction_items', 'jd_transactions', 'jd_tables', 'jd_orders', 'jd_role_perms'].map((t) => env.DB.prepare(`DELETE FROM ${t} WHERE store_id = ?`).bind(id)),
      env.DB.prepare(`DELETE FROM jd_stores WHERE id = ?`).bind(id),
    ]);
    return json({ ok: true });
  }
  m = path.match(/^\/api\/admin\/stores\/(\d+)\/reset-owner$/);
  if (m && method === 'POST') {
    const owner = await env.DB.prepare(`SELECT id, username FROM jd_users WHERE store_id = ? AND role='owner' ORDER BY id LIMIT 1`).bind(int(m[1])).first();
    if (!owner) fail(404, 'Owner tidak ditemukan');
    const pw = 'jd' + randCode(6).toLowerCase();
    await env.DB.batch([
      env.DB.prepare(`UPDATE jd_users SET pass_hash = ?, must_change = 1, active = 1 WHERE id = ?`).bind(await hashPw(pw), owner.id),
      env.DB.prepare(`DELETE FROM jd_sessions WHERE user_id = ?`).bind(owner.id),
    ]);
    return json({ ok: true, username: owner.username, password: pw });
  }
  if (path === '/api/admin/settings' && method === 'GET') {
    let code = await getSetting(env, 'admin_link_code');
    if (!code) { code = 'ADM-' + randCode(8); await setSetting(env, 'admin_link_code', code); }
    return json({
      admin_wa: (await getSetting(env, 'admin_wa', '')) || DEFAULT_ADMIN_WA, apk: await apkInfo(env), price_text: await getSetting(env, 'price_text', ''),
      tg_token_set: !!(await botToken(env)), tg_token_from_secret: !!env.TELEGRAM_BOT_TOKEN, tg_admin_linked: !!(await getSetting(env, 'admin_chat_id')),
      tg_webhook: await getSetting(env, 'tg_webhook', ''), admin_link_code: code, bot_username: await botUsername(env),
      last_daily: await getSetting(env, 'last_daily', ''),
      cron_hint: 'Laporan harian otomatis terkirim mulai jam 21:00 WITA. (Opsional: Cron Trigger "0 13 * * *" agar selalu tepat waktu.)',
    });
  }
  if (path === '/api/admin/settings' && method === 'PUT') {
    const b = await body(req);
    if ('admin_wa' in b) await setSetting(env, 'admin_wa', str(b.admin_wa, 30).replace(/[^0-9]/g, ''));
    if ('price_text' in b) await setSetting(env, 'price_text', str(b.price_text, 300));
    if ('apk_version' in b) await setSetting(env, 'apk_version', String(int(b.apk_version) || ''));
    if ('apk_url' in b) await setSetting(env, 'apk_url', str(b.apk_url, 300));
    if ('apk_notes' in b) await setSetting(env, 'apk_notes', str(b.apk_notes, 300));
    return json({ ok: true });
  }
  if (path === '/api/admin/telegram/token' && method === 'POST') {
    const b = await body(req); const token = str(b.token, 100);
    if (!/^\d{6,12}:[A-Za-z0-9_-]{30,}$/.test(token)) fail(400, 'Format token tidak valid. Contoh: 123456789:AAH...');
    const meR = await tgRaw(token, 'getMe', {});
    if (!meR.ok) fail(400, 'Token ditolak Telegram: ' + (meR.description || 'tidak valid'));
    await setupWebhook(env, new URL(req.url).origin, token);
    await setSetting(env, 'tg_token', token); await setSetting(env, 'bot_username', meR.result.username);
    tokenCache = { v: token, t: Date.now() };
    return json({ ok: true, bot_username: meR.result.username });
  }
  if (path === '/api/admin/telegram/setup' && method === 'POST') {
    const token = await botToken(env);
    if (!token) fail(400, 'Isi token bot dulu');
    await setupWebhook(env, new URL(req.url).origin, token);
    return json({ ok: true });
  }
  if (path === '/api/admin/telegram/test' && method === 'POST') {
    const chat = await getSetting(env, 'admin_chat_id');
    if (!chat) fail(400, 'Chat admin belum terhubung');
    const r = await sendTG(env, chat, '✅ Tes notifikasi J-DATA berhasil.');
    if (!r?.ok) fail(400, 'Gagal kirim: ' + (r?.description || ''));
    return json({ ok: true });
  }
  if (path === '/api/admin/run-daily' && method === 'POST') { await runDaily(env); return json({ ok: true }); }
  const ext = (await licenseAdmin(req, env, path, method)) || (await adminExtra(req, env, path, method));
  if (ext) return ext;
  fail(404, 'Endpoint tidak ditemukan');
}

// ---------------------------------------------------------------- store API
async function storeApi(req, env, ctx, auth, path, method) {
  const isOwner = auth.user.role === 'owner';
  const has = (...p) => p.some((x) => auth.perms.includes(x));
  const need = (...p) => { if (!has(...p)) fail(auth.limited ? 423 : 403, auth.limited ? 'Fitur terkunci — masa trial habis. Perpanjang untuk membuka semua fitur.' : 'Kamu tidak punya akses ke fitur ini'); };
  const featured = await featureApi(req, env, ctx, auth, path, method, need, has);
  if (featured) return featured;
  const sid = auth.store.id;
  const DB = env.DB;
  let m;

  // ---- menu
  if (path === '/api/menu' && method === 'GET') {
    need('kasir', 'menu', 'pesanan', 'laporan');
    const menu = (await DB.prepare(`SELECT * FROM jd_menu WHERE store_id = ? ORDER BY category, name`).bind(sid).all()).results;
    const rec = (await DB.prepare(`SELECT r.menu_id, r.stock_id, r.qty, s.cost_per_unit, s.name stock_name, s.unit FROM jd_recipes r JOIN jd_stock s ON s.id = r.stock_id WHERE r.store_id = ?`).bind(sid).all()).results;
    for (const mm of menu) { mm.recipe = rec.filter((r) => r.menu_id === mm.id); mm.recipe_cost = Math.round(mm.recipe.reduce((a, r) => a + r.qty * r.cost_per_unit, 0)); }
    return json({ menu });
  }
  if (path === '/api/menu' && method === 'POST') {
    need('menu'); const b = await body(req);
    if (!str(b.name)) fail(400, 'Nama menu wajib diisi');
    await validRecipe(DB, sid, b.recipe);
    const r = await DB.prepare(`INSERT INTO jd_menu (store_id, name, category, price, hpp, active, created_at) VALUES (?, ?, ?, ?, ?, ?, ?) RETURNING id`).bind(sid, str(b.name, 80), str(b.category, 40) || 'Lainnya', Math.max(0, int(b.price)), Math.max(0, int(b.hpp)), b.active === false ? 0 : 1, nowIso()).first();
    if (Array.isArray(b.recipe)) await saveRecipe(DB, sid, r.id, b.recipe);
    return json({ ok: true, id: r.id });
  }
  if ((m = path.match(/^\/api\/menu\/(\d+)$/))) {
    need('menu'); const id = int(m[1]);
    if (method === 'PUT') {
      const b = await body(req);
      if (!str(b.name)) fail(400, 'Nama menu wajib diisi');
      await validRecipe(DB, sid, b.recipe);
      await DB.prepare(`UPDATE jd_menu SET name = ?, category = ?, price = ?, hpp = ?, active = ? WHERE id = ? AND store_id = ?`).bind(str(b.name, 80), str(b.category, 40) || 'Lainnya', Math.max(0, int(b.price)), Math.max(0, int(b.hpp)), b.active === false ? 0 : 1, id, sid).run();
      if (Array.isArray(b.recipe)) await saveRecipe(DB, sid, id, b.recipe);
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await DB.batch([DB.prepare(`DELETE FROM jd_recipes WHERE menu_id = ? AND store_id = ?`).bind(id, sid), DB.prepare(`DELETE FROM jd_menu WHERE id = ? AND store_id = ?`).bind(id, sid)]);
      return json({ ok: true });
    }
  }
  // ---- stock
  if (path === '/api/stock' && method === 'GET') need('stok', 'stok_adjust', 'menu');
  if (path === '/api/stock' && method === 'GET') return json({ stock: (await DB.prepare(`SELECT * FROM jd_stock WHERE store_id = ? ORDER BY name`).bind(sid).all()).results });
  if (path === '/api/stock' && method === 'POST') {
    need('stok'); const b = await body(req);
    if (!str(b.name)) fail(400, 'Nama bahan wajib diisi');
    await DB.prepare(`INSERT INTO jd_stock (store_id, name, unit, qty, min_qty, cost_per_unit, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?)`).bind(sid, str(b.name, 80), str(b.unit, 20), num(b.qty), num(b.min_qty), Math.max(0, num(b.cost_per_unit)), nowIso()).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/stock\/(\d+)$/))) {
    need('stok'); const id = int(m[1]);
    if (method === 'PUT') {
      const b = await body(req);
      await DB.prepare(`UPDATE jd_stock SET name = ?, unit = ?, qty = ?, min_qty = ?, cost_per_unit = ?, updated_at = ? WHERE id = ? AND store_id = ?`).bind(str(b.name, 80), str(b.unit, 20), num(b.qty), num(b.min_qty), Math.max(0, num(b.cost_per_unit)), nowIso(), id, sid).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') {
      await DB.batch([DB.prepare(`DELETE FROM jd_recipes WHERE stock_id = ? AND store_id = ?`).bind(id, sid), DB.prepare(`DELETE FROM jd_stock WHERE id = ? AND store_id = ?`).bind(id, sid)]);
      return json({ ok: true });
    }
  }
  if ((m = path.match(/^\/api\/stock\/(\d+)\/adjust$/)) && method === 'POST') {
    need('stok','stok_adjust'); const b = await body(req);
    await DB.prepare(`UPDATE jd_stock SET qty = qty + ?, updated_at = ? WHERE id = ? AND store_id = ?`).bind(num(b.delta), nowIso(), int(m[1]), sid).run();
    return json({ ok: true });
  }
  // ---- promos
  if (path === '/api/promos' && method === 'GET') return json({ promos: (await DB.prepare(`SELECT * FROM jd_promos WHERE store_id = ? ORDER BY active DESC, name`).bind(sid).all()).results });
  if (path === '/api/promos' && method === 'POST') {
    need('promo'); const b = await body(req);
    if (!str(b.name)) fail(400, 'Nama promo wajib diisi');
    await DB.prepare(`INSERT INTO jd_promos (store_id, name, type, value, active) VALUES (?, ?, ?, ?, ?)`).bind(sid, str(b.name, 60), b.type === 'nominal' ? 'nominal' : 'percent', Math.max(0, num(b.value)), b.active === false ? 0 : 1).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/promos\/(\d+)$/))) {
    need('promo'); const id = int(m[1]);
    if (method === 'PUT') { const b = await body(req); await DB.prepare(`UPDATE jd_promos SET name = ?, type = ?, value = ?, active = ? WHERE id = ? AND store_id = ?`).bind(str(b.name, 60), b.type === 'nominal' ? 'nominal' : 'percent', Math.max(0, num(b.value)), b.active === false ? 0 : 1, id, sid).run(); return json({ ok: true }); }
    if (method === 'DELETE') { await DB.prepare(`DELETE FROM jd_promos WHERE id = ? AND store_id = ?`).bind(id, sid).run(); return json({ ok: true }); }
  }
  // ---- transactions
  if (path === '/api/transactions' && method === 'POST') { need('kasir'); return checkout(req, env, ctx, auth); }
  if (path === '/api/transactions' && method === 'GET') {
    const u = new URL(req.url); const from = u.searchParams.get('from') || localDate(); const to = u.searchParams.get('to') || from;
    const trx = (await DB.prepare(`SELECT * FROM jd_transactions WHERE store_id = ? AND local_date BETWEEN ? AND ? ${has('trx_all') ? '' : 'AND user_id = ' + int(auth.user.id)} ORDER BY id DESC LIMIT 1000`).bind(sid, from, to).all()).results;
    const items = trx.length ? (await DB.prepare(`SELECT i.* FROM jd_transaction_items i JOIN jd_transactions t ON t.id = i.trx_id WHERE t.store_id = ? AND t.local_date BETWEEN ? AND ?`).bind(sid, from, to).all()).results : [];
    const byTrx = {}; for (const it of items) (byTrx[it.trx_id] ||= []).push(it);
    for (const t of trx) t.items = byTrx[t.id] || [];
    return json({ transactions: trx });
  }
  if ((m = path.match(/^\/api\/transactions\/(\d+)$/)) && method === 'DELETE') {
    need('trx_void'); const id = int(m[1]);
    const t = await DB.prepare(`SELECT * FROM jd_transactions WHERE id = ? AND store_id = ?`).bind(id, sid).first();
    if (!t) fail(404, 'Transaksi tidak ditemukan');
    const items = (await DB.prepare(`SELECT * FROM jd_transaction_items WHERE trx_id = ?`).bind(id).all()).results;
    const stmts = [];
    for (const it of items) {
      if (!it.menu_id) continue;
      const rec = (await DB.prepare(`SELECT stock_id, qty FROM jd_recipes WHERE menu_id = ? AND store_id = ?`).bind(it.menu_id, sid).all()).results;
      for (const r of rec) stmts.push(DB.prepare(`UPDATE jd_stock SET qty = qty + ? WHERE id = ? AND store_id = ?`).bind(r.qty * it.qty, r.stock_id, sid));
    }
    stmts.push(DB.prepare(`DELETE FROM jd_transaction_items WHERE trx_id = ?`).bind(id), DB.prepare(`DELETE FROM jd_transactions WHERE id = ?`).bind(id));
    await DB.batch(stmts);
    return json({ ok: true });
  }
  // ---- report
  if (path === '/api/report' && method === 'GET') {
    need('laporan');
    const u = new URL(req.url); const from = u.searchParams.get('from') || localDate(); const to = u.searchParams.get('to') || from;
    const q = (sql) => DB.prepare(sql).bind(sid, from, to);
    const [sum, daily, top, methods, hours, cashiers] = await DB.batch([
      q(`SELECT COUNT(*) n, COALESCE(SUM(total),0) omzet, COALESCE(SUM(hpp_total),0) hpp, COALESCE(SUM(discount),0) disc, COALESCE(SUM(subtotal),0) gross FROM jd_transactions WHERE store_id = ? AND local_date BETWEEN ? AND ?`),
      q(`SELECT local_date d, COUNT(*) n, SUM(total) omzet, SUM(hpp_total) hpp FROM jd_transactions WHERE store_id = ? AND local_date BETWEEN ? AND ? GROUP BY local_date ORDER BY local_date`),
      q(`SELECT i.name, SUM(i.qty) qty, SUM(i.subtotal) omzet, SUM(i.hpp * i.qty) hpp FROM jd_transaction_items i JOIN jd_transactions t ON t.id = i.trx_id WHERE t.store_id = ? AND t.local_date BETWEEN ? AND ? GROUP BY i.name ORDER BY qty DESC`),
      q(`SELECT pay_method m, COUNT(*) n, SUM(total) omzet FROM jd_transactions WHERE store_id = ? AND local_date BETWEEN ? AND ? GROUP BY pay_method`),
      q(`SELECT CAST(strftime('%H', datetime(created_at, '+8 hours')) AS INTEGER) h, COUNT(*) n, SUM(total) omzet FROM jd_transactions WHERE store_id = ? AND local_date BETWEEN ? AND ? GROUP BY h ORDER BY h`),
      q(`SELECT COALESCE(cashier,'-') c, COUNT(*) n, SUM(total) omzet FROM jd_transactions WHERE store_id = ? AND local_date BETWEEN ? AND ? GROUP BY cashier`),
    ]);
    return json({ from, to, summary: sum.results[0], daily: daily.results, top: top.results, methods: methods.results, hours: hours.results, cashiers: cashiers.results });
  }
  if (path === '/api/report/telegram' && method === 'POST') {
    need('laporan');
    if (!auth.store.tg_chat_id) fail(400, 'Hubungkan Telegram dulu di menu Lainnya → Bot Telegram');
    const b = await body(req); const from = str(b.from, 10) || localDate(); const to = str(b.to, 10) || from;
    const rows = (await DB.prepare(`SELECT t.created_at, t.code, t.cashier, t.pay_method, i.name, i.qty, i.price, i.subtotal, i.hpp * i.qty hpp, t.discount, t.total FROM jd_transaction_items i JOIN jd_transactions t ON t.id = i.trx_id WHERE t.store_id = ? AND t.local_date BETWEEN ? AND ? ORDER BY t.id`).bind(sid, from, to).all()).results;
    const sum = await storeSummary(env, sid, from, to);
    const cell = (v) => { const x = String(v ?? ''); return /[;"\n]/.test(x) ? '"' + x.replace(/"/g, '""') + '"' : x; };
    const lines = ['sep=;', `Laporan;${cell(auth.store.name)}`, `Periode;${from} s/d ${to}`, `Omzet;${sum.omzet}`, `HPP;${sum.hpp}`, `Laba kotor;${sum.omzet - sum.hpp}`, `Transaksi;${sum.n}`, '',
      'Tanggal;Kode;Kasir;Metode;Menu;Qty;Harga;Subtotal;HPP;Diskon Trx;Total Trx',
      ...rows.map((r) => [new Date(Date.parse(r.created_at) + TZ_OFFSET_MS).toISOString().slice(0, 16).replace('T', ' '), r.code, r.cashier, r.pay_method, r.name, r.qty, r.price, r.subtotal, r.hpp, r.discount, r.total].map(cell).join(';'))];
    const fd = new FormData();
    fd.append('chat_id', auth.store.tg_chat_id);
    fd.append('caption', `📊 Laporan ${auth.store.name} ${from} s/d ${to}\nOmzet ${rp(sum.omzet)} • Laba ${rp(sum.omzet - sum.hpp)} • ${sum.n} trx`);
    fd.append('document', new File(['\ufeff' + lines.join('\r\n')], `Laporan_${from}_${to}.csv`, { type: 'text/csv' }));
    const r = await tg(env, 'sendDocument', fd);
    if (!r.ok) fail(400, 'Gagal kirim ke Telegram: ' + (r.description || ''));
    return json({ ok: true });
  }
  // ---- users (kasir)
  if (path === '/api/users' && method === 'GET') { need('users'); return json({ users: (await DB.prepare(`SELECT id, username, name, role, active, created_at, last_login FROM jd_users WHERE store_id = ? ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'om' THEN 1 WHEN 'admin' THEN 2 WHEN 'spv' THEN 3 ELSE 4 END, id`).bind(sid).all()).results }); }
  if (path === '/api/users' && method === 'POST') {
    need('users'); if (auth.store.is_demo) fail(400, 'Tidak tersedia di mode demo. Daftar gratis untuk menambah kasir.'); const b = await body(req);
    const username = str(b.username, 30).toLowerCase();
    const role = ROLES.some((r) => r[0] === b.role) ? b.role : 'kasir';
    if (role === 'om' && !isOwner) fail(403, 'Hanya owner yang bisa membuat Operational Manager');
    if (!/^[a-z0-9_.]{3,30}$/.test(username)) fail(400, 'Username 3-30 karakter: huruf kecil, angka, titik, garis bawah');
    if (str(b.password).length < 6) fail(400, 'Password minimal 6 karakter');
    if (await DB.prepare(`SELECT id FROM jd_users WHERE username = ?`).bind(username).first()) fail(400, 'Username sudah dipakai');
    await DB.prepare(`INSERT INTO jd_users (store_id, username, name, pass_hash, role, active, created_at) VALUES (?, ?, ?, ?, ?, 1, ?)`).bind(sid, username, str(b.name, 60) || username, await hashPw(str(b.password, 100)), role, nowIso()).run();
    return json({ ok: true });
  }
  if ((m = path.match(/^\/api\/users\/(\d+)$/))) {
    need('users'); const id = int(m[1]);
    const u = await DB.prepare(`SELECT * FROM jd_users WHERE id = ? AND store_id = ?`).bind(id, sid).first();
    if (!u) fail(404, 'User tidak ditemukan');
    if (u.role === 'owner' && method === 'DELETE') fail(400, 'Owner tidak bisa dihapus');
    if (!isOwner && (u.role === 'owner' || u.role === 'om')) fail(403, 'Hanya owner yang bisa mengubah akun ini');
    if (method === 'PUT') {
      const b = await body(req);
      if (b.password) { if (str(b.password).length < 6) fail(400, 'Password minimal 6 karakter'); await DB.prepare(`UPDATE jd_users SET pass_hash = ? WHERE id = ?`).bind(await hashPw(str(b.password, 100)), id).run(); }
      if ('active' in b && u.role !== 'owner') { await DB.prepare(`UPDATE jd_users SET active = ? WHERE id = ?`).bind(b.active ? 1 : 0, id).run(); if (!b.active) await DB.prepare(`DELETE FROM jd_sessions WHERE user_id = ?`).bind(id).run(); }
      if (b.name) await DB.prepare(`UPDATE jd_users SET name = ? WHERE id = ?`).bind(str(b.name, 60), id).run();
      if (b.role && u.role !== 'owner' && ROLES.some((r) => r[0] === b.role)) { if (b.role === 'om' && !isOwner) fail(403, 'Hanya owner yang bisa menjadikan Operational Manager'); await DB.prepare(`UPDATE jd_users SET role = ? WHERE id = ?`).bind(b.role, id).run(); }
      return json({ ok: true });
    }
    if (method === 'DELETE') { await DB.batch([DB.prepare(`DELETE FROM jd_sessions WHERE user_id = ?`).bind(id), DB.prepare(`DELETE FROM jd_users WHERE id = ?`).bind(id)]); return json({ ok: true }); }
  }
  // ---- store settings
  if (path === '/api/store' && method === 'PUT') {
    need('toko'); const b = await body(req);
    if (!str(b.name)) fail(400, 'Nama toko wajib diisi');
    await DB.prepare(`UPDATE jd_stores SET name = ?, owner_name = ?, phone = ?, address = ?, receipt_note = ? WHERE id = ?`).bind(str(b.name, 80), str(b.owner_name, 60), str(b.phone, 30), str(b.address, 200), str(b.receipt_note, 200), sid).run();
    return json({ ok: true });
  }
  if (path === '/api/store/telegram' && method === 'POST') {
    need('telegram'); if (auth.store.is_demo) fail(400, 'Bot Telegram tidak tersedia di mode demo. Daftar gratis untuk memakainya.'); const code = 'T' + randCode(7);
    await DB.prepare(`UPDATE jd_stores SET tg_link_code = ? WHERE id = ?`).bind(code, sid).run();
    const bot = await botUsername(env);
    return json({ code, bot, link: `https://t.me/${bot}?start=${code}` });
  }
  if (path === '/api/store/telegram' && method === 'DELETE') { need('telegram'); await DB.prepare(`UPDATE jd_stores SET tg_chat_id = NULL, tg_link_code = NULL WHERE id = ?`).bind(sid).run(); return json({ ok: true }); }
  if (path === '/api/store/telegram/test' && method === 'POST') {
    if (!auth.store.tg_chat_id) fail(400, 'Telegram belum terhubung');
    const r = await sendTG(env, auth.store.tg_chat_id, `✅ Tes notifikasi dari <b>${escHtml(auth.store.name)}</b> berhasil.`);
    if (!r?.ok) fail(400, 'Gagal kirim: ' + (r?.description || ''));
    return json({ ok: true });
  }
  fail(404, 'Endpoint tidak ditemukan');
}

async function validRecipe(DB, sid, recipe) {
  const valid = (await DB.prepare(`SELECT id FROM jd_stock WHERE store_id = ?`).bind(sid).all()).results.map((r) => r.id);
  const rows = (Array.isArray(recipe) ? recipe : []).filter((r) => valid.includes(int(r.stock_id)) && num(r.qty) > 0);
  if (!rows.length) fail(400, valid.length ? 'Resep belum diisi. Tambahkan minimal 1 bahan beserta takarannya sebelum menyimpan menu.' : 'Belum ada bahan di Stok. Tambahkan bahan dulu di menu Stok, lalu isi resep menu ini.');
  return rows;
}
async function saveRecipe(DB, sid, menuId, recipe) {
  const valid = (await DB.prepare(`SELECT id FROM jd_stock WHERE store_id = ?`).bind(sid).all()).results.map((r) => r.id);
  const stmts = [DB.prepare(`DELETE FROM jd_recipes WHERE menu_id = ? AND store_id = ?`).bind(menuId, sid)];
  for (const r of recipe.slice(0, 30)) {
    const stockId = int(r.stock_id); const qty = num(r.qty);
    if (valid.includes(stockId) && qty > 0) stmts.push(DB.prepare(`INSERT INTO jd_recipes (store_id, menu_id, stock_id, qty) VALUES (?, ?, ?, ?)`).bind(sid, menuId, stockId, qty));
  }
  await DB.batch(stmts);
}

async function checkout(req, env, ctx, auth) {
  const DB = env.DB; const sid = auth.store.id; const b = await body(req);
  const lines = (Array.isArray(b.items) ? b.items : []).map((x) => ({ menu_id: int(x.menu_id), qty: int(x.qty) })).filter((x) => x.qty > 0);
  if (!lines.length) fail(400, 'Keranjang kosong');
  const ids = [...new Set(lines.map((l) => l.menu_id))];
  const menus = (await DB.prepare(`SELECT * FROM jd_menu WHERE store_id = ? AND id IN (${ids.map(() => '?').join(',')})`).bind(sid, ...ids).all()).results;
  const rec = (await DB.prepare(`SELECT r.menu_id, r.stock_id, r.qty, s.cost_per_unit FROM jd_recipes r JOIN jd_stock s ON s.id = r.stock_id WHERE r.store_id = ? AND r.menu_id IN (${ids.map(() => '?').join(',')})`).bind(sid, ...ids).all()).results;
  const items = []; let subtotal = 0; let hppTotal = 0; const stockUse = {};
  for (const l of lines) {
    const mm = menus.find((x) => x.id === l.menu_id);
    if (!mm) fail(400, 'Menu tidak ditemukan / sudah dihapus');
    const r = rec.filter((x) => x.menu_id === mm.id);
    const hpp = r.length ? Math.round(r.reduce((a, x) => a + x.qty * x.cost_per_unit, 0)) : mm.hpp;
    for (const x of r) stockUse[x.stock_id] = (stockUse[x.stock_id] || 0) + x.qty * l.qty;
    const st = mm.price * l.qty; subtotal += st; hppTotal += hpp * l.qty;
    items.push({ menu_id: mm.id, name: mm.name, qty: l.qty, price: mm.price, hpp, subtotal: st });
  }
  let discount = 0;
  if (b.promo_id) {
    const p = await DB.prepare(`SELECT * FROM jd_promos WHERE id = ? AND store_id = ? AND active = 1`).bind(int(b.promo_id), sid).first();
    if (p) discount += p.type === 'percent' ? Math.round((subtotal * Math.min(p.value, 100)) / 100) : Math.round(p.value);
  }
  discount += Math.max(0, int(b.discount));
  discount = Math.min(discount, subtotal);
  const total = subtotal - discount;
  const method = ['Tunai', 'QRIS', 'Transfer', 'Debit'].includes(b.pay_method) ? b.pay_method : 'Tunai';
  const paid = method === 'Tunai' ? int(b.paid) : total;
  if (paid < total) fail(400, 'Uang bayar kurang');
  const now = new Date(); const ld = localDate(now);
  const code = 'TRX-' + ld.replace(/-/g, '').slice(2) + '-' + randCode(4);
  const t = await DB.prepare(`INSERT INTO jd_transactions (store_id, user_id, cashier, code, subtotal, discount, total, hpp_total, pay_method, paid, change_amt, note, created_at, local_date) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?) RETURNING id`)
    .bind(sid, auth.user.id, auth.user.name || auth.user.username, code, subtotal, discount, total, hppTotal, method, paid, paid - total, str(b.note, 200), now.toISOString(), ld).first();
  const stmts = items.map((it) => DB.prepare(`INSERT INTO jd_transaction_items (trx_id, store_id, menu_id, name, qty, price, hpp, subtotal) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`).bind(t.id, sid, it.menu_id, it.name, it.qty, it.price, it.hpp, it.subtotal));
  for (const [stockId, q] of Object.entries(stockUse)) stmts.push(DB.prepare(`UPDATE jd_stock SET qty = qty - ?, updated_at = ? WHERE id = ? AND store_id = ?`).bind(q, now.toISOString(), int(stockId), sid));
  if (int(b.order_id)) stmts.push(DB.prepare(`UPDATE jd_orders SET status = 'selesai', trx_id = ?, updated_at = ? WHERE id = ? AND store_id = ?`).bind(t.id, now.toISOString(), int(b.order_id), sid));
  await DB.batch(stmts);

  if (auth.store.tg_chat_id) {
    ctx.waitUntil((async () => {
      let txt = `🧾 <b>Transaksi baru</b> — ${escHtml(auth.store.name)}\n${code} • ${escHtml(method)} • kasir ${escHtml(auth.user.name || auth.user.username)}\n` + items.map((i) => `• ${escHtml(i.name)} x${i.qty} = ${rp(i.subtotal)}`).join('\n') + (discount ? `\nDiskon: -${rp(discount)}` : '') + `\n<b>Total: ${rp(total)}</b>`;
      const used = Object.keys(stockUse).map(int);
      if (used.length) {
        const low = (await DB.prepare(`SELECT name, qty, unit FROM jd_stock WHERE store_id = ? AND qty <= min_qty AND id IN (${used.map(() => '?').join(',')})`).bind(sid, ...used).all()).results;
        if (low.length) txt += '\n\n⚠️ Stok menipis: ' + low.map((s) => `${escHtml(s.name)} (${+Number(s.qty).toFixed(2)} ${escHtml(s.unit || '')})`).join(', ');
      }
      await sendTG(env, auth.store.tg_chat_id, txt);
    })());
  }
  return json({ ok: true, transaction: { id: t.id, note: str(b.note, 200), code, subtotal, discount, total, paid, change_amt: paid - total, pay_method: method, created_at: now.toISOString(), cashier: auth.user.name || auth.user.username, items } });
}

// ---------------------------------------------------------------- toko demo
// Setiap klik "Coba Demo" membuat toko demo baru berisi data contoh, berlaku 24 jam lalu dihapus otomatis.
const DEMO_STOCK = [
  ['Kopi bubuk', 'gram', 2400, 300, 120], ['Gula pasir', 'gram', 3500, 500, 16], ['Susu kental manis', 'ml', 1800, 300, 25],
  ['Teh celup', 'pcs', 80, 20, 300], ['Mie instan', 'pcs', 36, 12, 3200], ['Telur', 'pcs', 8, 10, 2100],
  ['Roti tawar', 'lembar', 30, 10, 800], ['Pisang', 'pcs', 24, 10, 1500], ['Cup plastik', 'pcs', 260, 50, 500], ['Jahe', 'gram', 400, 100, 30], ['Gorengan mentah', 'pcs', 120, 30, 500],
];
const DEMO_MENU = [ // nama, kategori, harga, hpp manual, resep [indeks stok, qty]
  ['Kopi Hitam', 'Minuman', 5000, 0, [[0, 12], [1, 10]]], ['Kopi Susu', 'Minuman', 8000, 0, [[0, 12], [2, 30]]],
  ['Es Kopi Susu', 'Minuman', 12000, 0, [[0, 15], [2, 40], [8, 1]]], ['Teh Manis', 'Minuman', 4000, 0, [[3, 1], [1, 15]]],
  ['Es Teh Manis', 'Minuman', 5000, 0, [[3, 1], [1, 20], [8, 1]]], ['Susu Jahe', 'Minuman', 8000, 0, [[2, 40], [9, 15]]],
  ['Indomie Rebus', 'Makanan', 10000, 0, [[4, 1]]], ['Indomie Goreng Telur', 'Makanan', 14000, 0, [[4, 1], [5, 1]]],
  ['Roti Bakar Coklat', 'Makanan', 12000, 1500, [[6, 2]]], ['Pisang Goreng', 'Snack', 10000, 1500, [[7, 2], [1, 5]]],
  ['Gorengan (5 pcs)', 'Snack', 5000, 0, [[10, 5]]],
];
const sqlStr = (v) => "'" + String(v).replace(/'/g, "''") + "'";

async function createDemo(env) {
  const DB = env.DB; const now = new Date(); const nowS = now.toISOString();
  // bersihkan demo yang sudah lewat 24 jam
  const old = `(SELECT id FROM jd_stores WHERE is_demo = 1 AND trial_end < ${sqlStr(nowS)})`;
  await DB.batch([
    DB.prepare(`DELETE FROM jd_sessions WHERE user_id IN (SELECT id FROM jd_users WHERE store_id IN ${old})`),
    ...['jd_transaction_items', 'jd_transactions', 'jd_recipes', 'jd_menu', 'jd_stock', 'jd_promos', 'jd_tables', 'jd_orders', 'jd_support', 'jd_role_perms', 'jd_users'].map((t) => DB.prepare(`DELETE FROM ${t} WHERE store_id IN ${old}`)),
    DB.prepare(`DELETE FROM jd_stores WHERE is_demo = 1 AND trial_end < ?`).bind(nowS),
  ]);
  const alive = await DB.prepare(`SELECT COUNT(*) n FROM jd_stores WHERE is_demo = 1`).first();
  if (alive.n >= 300) fail(429, 'Demo sedang penuh, coba lagi beberapa saat lagi.');

  const st = await DB.prepare(`INSERT INTO jd_stores (name, owner_name, phone, address, status, trial_end, receipt_note, created_at, is_demo) VALUES ('Warkop Demo', 'Pengunjung Demo', '-', 'Jl. Contoh No. 1', 'active', ?, 'Ini struk contoh — mode demo J-DATA', ?, 1) RETURNING id`).bind(addDays(nowS, 1), nowS).first();
  const sid = st.id; const uname = 'demo_' + randCode(8).toLowerCase();
  const u = await DB.prepare(`INSERT INTO jd_users (store_id, username, name, pass_hash, role, active, must_change, created_at, last_login) VALUES (?, ?, 'Pengunjung Demo', 'demo', 'owner', 1, 0, ?, ?) RETURNING id`).bind(sid, uname, nowS, nowS).first();

  const stockRows = (await DB.prepare(`INSERT INTO jd_stock (store_id, name, unit, qty, min_qty, cost_per_unit, updated_at) VALUES ` +
    DEMO_STOCK.map((x) => `(${sid}, ${sqlStr(x[0])}, ${sqlStr(x[1])}, ${x[2]}, ${x[3]}, ${x[4]}, ${sqlStr(nowS)})`).join(',') + ` RETURNING id, name`).all()).results;
  const stockId = (i) => stockRows.find((r) => r.name === DEMO_STOCK[i][0]).id;
  const menuRows = (await DB.prepare(`INSERT INTO jd_menu (store_id, name, category, price, hpp, active, created_at) VALUES ` +
    DEMO_MENU.map((m) => `(${sid}, ${sqlStr(m[0])}, ${sqlStr(m[1])}, ${m[2]}, ${m[3]}, 1, ${sqlStr(nowS)})`).join(',') + ` RETURNING id, name`).all()).results;
  const menuId = (name) => menuRows.find((r) => r.name === name).id;
  const recVals = []; const menuCost = {};
  for (const m of DEMO_MENU) {
    let cost = 0;
    for (const [si, q] of m[4]) { recVals.push(`(${sid}, ${menuId(m[0])}, ${stockId(si)}, ${q})`); cost += q * DEMO_STOCK[si][4]; }
    menuCost[m[0]] = m[4].length ? Math.round(cost) : m[3];
  }
  await DB.batch([
    DB.prepare(`INSERT INTO jd_recipes (store_id, menu_id, stock_id, qty) VALUES ` + recVals.join(',')),
    DB.prepare(`INSERT INTO jd_promos (store_id, name, type, value, active) VALUES (${sid}, 'Diskon Pelanggan Setia', 'percent', 10, 1), (${sid}, 'Potongan Rp 2.000', 'nominal', 2000, 1)`),
  ]);

  // transaksi contoh 14 hari terakhir
  let seed = (Date.now() % 2147483647) || 7; const rnd = () => ((seed = (seed * 48271) % 2147483647) / 2147483647);
  const pick = (arr) => arr[Math.floor(rnd() * arr.length)];
  const weights = DEMO_MENU.map((m) => (m[1] === 'Minuman' ? 3 : 2));
  const pickMenu = () => { let r = rnd() * weights.reduce((a, b) => a + b, 0); for (let i = 0; i < DEMO_MENU.length; i++) { r -= weights[i]; if (r <= 0) return DEMO_MENU[i]; } return DEMO_MENU[0]; };
  const hours = [7, 7, 8, 8, 9, 10, 12, 13, 15, 16, 16, 17, 19, 19, 20, 20, 21, 21, 22, 23];
  const trxVals = []; const itemsPer = [];
  const todayLocalMid = Date.parse(localDate(now) + 'T00:00:00Z') - TZ_OFFSET_MS; // 00:00 WITA hari ini (UTC ms)
  for (let d = 13; d >= 0; d--) {
    const n = 8 + Math.floor(rnd() * 11) + (d % 7 === 1 || d % 7 === 2 ? 5 : 0);
    const times = [];
    for (let k = 0; k < n; k++) {
      const t = todayLocalMid - d * DAY + pick(hours) * 3600000 + Math.floor(rnd() * 3600000);
      if (t < now.getTime()) times.push(t);
    }
    times.sort((a, b) => a - b);
    for (const t of times) {
      const lines = {}; const cnt = 1 + Math.floor(rnd() * 3);
      for (let k = 0; k < cnt; k++) { const m = pickMenu(); lines[m[0]] = (lines[m[0]] || 0) + (rnd() < 0.25 ? 2 : 1); }
      const items = Object.entries(lines).map(([name, qty]) => { const m = DEMO_MENU.find((x) => x[0] === name); return { name, qty, price: m[2], hpp: menuCost[name], subtotal: m[2] * qty }; });
      const subtotal = items.reduce((a, i) => a + i.subtotal, 0); const hpp = items.reduce((a, i) => a + i.hpp * i.qty, 0);
      const disc = rnd() < 0.1 ? Math.round(subtotal * 0.1) : 0; const total = subtotal - disc;
      const r = rnd(); const method = r < 0.6 ? 'Tunai' : r < 0.9 ? 'QRIS' : 'Transfer';
      const paid = method === 'Tunai' ? Math.ceil(total / 5000) * 5000 + (rnd() < 0.3 ? 5000 : 0) : total;
      const dt = new Date(t); const ld = localDate(dt);
      trxVals.push(`(${sid}, ${u.id}, ${sqlStr(pick(['Rafli', 'Sari', 'Budi']))}, ${sqlStr('TRX-' + ld.replace(/-/g, '').slice(2) + '-' + randCode(4))}, ${subtotal}, ${disc}, ${total}, ${hpp}, ${sqlStr(method)}, ${paid}, ${paid - total}, '', ${sqlStr(dt.toISOString())}, ${sqlStr(ld)})`);
      itemsPer.push(items);
    }
  }
  const trxIds = [];
  for (let i = 0; i < trxVals.length; i += 80) {
    const rows = (await DB.prepare(`INSERT INTO jd_transactions (store_id, user_id, cashier, code, subtotal, discount, total, hpp_total, pay_method, paid, change_amt, note, created_at, local_date) VALUES ` + trxVals.slice(i, i + 80).join(',') + ` RETURNING id`).all()).results;
    trxIds.push(...rows.map((r) => r.id));
  }
  const itemVals = [];
  itemsPer.forEach((items, i) => { for (const it of items) itemVals.push(`(${trxIds[i]}, ${sid}, ${menuId(it.name)}, ${sqlStr(it.name)}, ${it.qty}, ${it.price}, ${it.hpp}, ${it.subtotal})`); });
  const stmts = [];
  for (let i = 0; i < itemVals.length; i += 200) stmts.push(DB.prepare(`INSERT INTO jd_transaction_items (trx_id, store_id, menu_id, name, qty, price, hpp, subtotal) VALUES ` + itemVals.slice(i, i + 200).join(',')));
  // meja + contoh pesanan QR
  stmts.push(DB.prepare(`INSERT INTO jd_tables (store_id, name, token, active, created_at) VALUES ` + [1, 2, 3, 4, 5, 6].map((n) => `(${sid}, 'Meja ${n}', ${sqlStr(randCode(10).toLowerCase())}, 1, ${sqlStr(nowS)})`).join(',')));
  const ord = (tbl, cust, items, status, minsAgo) => { const it = items.map(([n, q]) => ({ menu_id: menuId(n), name: n, qty: q, price: DEMO_MENU.find((x) => x[0] === n)[2] })); const tot = it.reduce((a, x) => a + x.price * x.qty, 0); const ts = sqlStr(new Date(now.getTime() - minsAgo * 60000).toISOString()); return `(${sid}, NULL, ${sqlStr(tbl)}, ${sqlStr(cust)}, '', ${sqlStr(JSON.stringify(it))}, ${tot}, ${sqlStr(status)}, ${ts}, ${ts})`; };
  stmts.push(DB.prepare(`INSERT INTO jd_orders (store_id, table_id, table_name, customer, note, items, total, status, created_at, updated_at) VALUES ` + [
    ord('Meja 3', 'Dina', [['Es Kopi Susu', 2], ['Pisang Goreng', 1]], 'baru', 1),
    ord('Meja 5', 'Andi', [['Kopi Hitam', 1], ['Indomie Goreng Telur', 1]], 'diproses', 6),
  ].join(',')));
  const token = randToken(40);
  stmts.push(DB.prepare(`INSERT INTO jd_sessions (token, user_id, expires_at) VALUES (?, ?, ?)`).bind(token, u.id, addDays(nowS, 1)));
  await DB.batch(stmts);
  return json({ ok: true, redirect: '/app' }, 200, { 'set-cookie': sessionCookie(token, 86400) });
}

// ---------------------------------------------------------------- auth endpoints
async function login(req, env) {
  const b = await body(req);
  const username = str(b.username, 60).toLowerCase(); const password = str(b.password, 200);
  if (!username || !password) fail(400, 'Isi username dan password');
  const u = await env.DB.prepare(`SELECT * FROM jd_users WHERE username = ?`).bind(username).first();
  if (!u || !(await verifyPw(password, u.pass_hash))) fail(400, 'Username / Password salah!');
  if (!u.active) fail(403, 'Akun dinonaktifkan. Hubungi owner toko.');
  const token = randToken(40);
  await env.DB.batch([
    env.DB.prepare(`DELETE FROM jd_sessions WHERE expires_at < ?`).bind(nowIso()),
    env.DB.prepare(`INSERT INTO jd_sessions (token, user_id, expires_at) VALUES (?, ?, ?)`).bind(token, u.id, addDays(nowIso(), SESSION_DAYS)),
    env.DB.prepare(`UPDATE jd_users SET last_login = ? WHERE id = ?`).bind(nowIso(), u.id),
  ]);
  return json({ ok: true, redirect: u.role === 'headadmin' ? '/admin' : '/app' }, 200, { 'set-cookie': sessionCookie(token, SESSION_DAYS * 86400) });
}

async function register(req, env, ctx) {
  const b = await body(req);
  const storeName = str(b.store_name, 80); const ownerName = str(b.owner_name, 60); const phone = str(b.phone, 30).replace(/[^0-9+]/g, '');
  const username = str(b.username, 30).toLowerCase(); const password = str(b.password, 100);
  if (!storeName || !ownerName) fail(400, 'Nama toko dan nama pemilik wajib diisi');
  if (phone.length < 8) fail(400, 'Nomor WhatsApp tidak valid');
  if (!/^[a-z0-9_.]{3,30}$/.test(username)) fail(400, 'Username 3-30 karakter: huruf kecil, angka, titik, garis bawah');
  if (password.length < 6) fail(400, 'Password minimal 6 karakter');
  if (await env.DB.prepare(`SELECT id FROM jd_users WHERE username = ?`).bind(username).first()) fail(400, 'Username sudah dipakai');
  const now = nowIso();
  const s = await env.DB.prepare(`INSERT INTO jd_stores (name, owner_name, phone, status, trial_end, created_at) VALUES (?, ?, ?, 'active', ?, ?) RETURNING id`).bind(storeName, ownerName, phone, addDays(now, TRIAL_DAYS), now).first();
  const u = await env.DB.prepare(`INSERT INTO jd_users (store_id, username, name, pass_hash, role, active, created_at, last_login) VALUES (?, ?, ?, ?, 'owner', 1, ?, ?) RETURNING id`).bind(s.id, username, ownerName, await hashPw(password), now, now).first();
  const token = randToken(40);
  await env.DB.prepare(`INSERT INTO jd_sessions (token, user_id, expires_at) VALUES (?, ?, ?)`).bind(token, u.id, addDays(now, SESSION_DAYS)).run();
  let lic = null;
  if (str(b.sn)) { try { const st = await env.DB.prepare(`SELECT * FROM jd_stores WHERE id = ?`).bind(s.id).first(); lic = await activateLicense(env, st, b.sn, ownerName); } catch (e) { lic = { ok: false, error: e.message }; } }
  ctx.waitUntil(notifyAdmin(env, `🆕 <b>Toko baru daftar</b>\n🏪 ${escHtml(storeName)}\n👤 ${escHtml(ownerName)} (@${escHtml(username)})\n📱 ${escHtml(phone)}\n⏳ Trial ${TRIAL_DAYS} hari s/d ${localDate(new Date(addDays(now, TRIAL_DAYS)))}`));
  return json({ ok: true, redirect: '/app' + (lic && !lic.ok ? '?snerr=' + encodeURIComponent(lic.error) : lic ? '?sn_ok=1' : ''), license: lic }, 200, { 'set-cookie': sessionCookie(token, SESSION_DAYS * 86400) });
}

async function me(env, auth) {
  if (!auth) fail(401, 'Silakan login');
  const out = { user: { id: auth.user.id, username: auth.user.username, name: auth.user.name, role: auth.user.role, must_change: !!auth.user.must_change }, access: auth.access };
  if (auth.store) { const { tg_link_code, ...s } = auth.store; out.store = { ...s, tg_connected: !!s.tg_chat_id, tg_chat_id: undefined }; }
  out.user.role_label = ROLE_LABEL[auth.user.role] || auth.user.role;
  out.perms = auth.store ? (requireStoreSoft(auth), auth.perms) : [];
  out.limited = !!auth.limited;
  out.admin_wa = (await getSetting(env, 'admin_wa', '')) || DEFAULT_ADMIN_WA;
  out.apk = await apkInfo(env);
  out.price_text = await getSetting(env, 'price_text', '');
  out.lynk_url = await getSetting(env, 'lynk_url', '');
  out.bot_username = await botUsername(env);
  return json(out);
}

async function changePassword(req, env, auth) {
  if (!auth) fail(401, 'Silakan login');
  if (auth.store?.is_demo) fail(400, 'Tidak tersedia di mode demo');
  const b = await body(req);
  const u = await env.DB.prepare(`SELECT * FROM jd_users WHERE id = ?`).bind(auth.user.id).first();
  if (!(await verifyPw(str(b.old_password, 200), u.pass_hash))) fail(400, 'Password lama salah');
  if (str(b.new_password).length < 8 && u.role === 'headadmin') fail(400, 'Password head admin minimal 8 karakter');
  if (str(b.new_password).length < 6) fail(400, 'Password minimal 6 karakter');
  await env.DB.batch([
    env.DB.prepare(`UPDATE jd_users SET pass_hash = ?, must_change = 0 WHERE id = ?`).bind(await hashPw(str(b.new_password, 200)), u.id),
    env.DB.prepare(`DELETE FROM jd_sessions WHERE user_id = ? AND token != ?`).bind(u.id, auth.token),
  ]);
  return json({ ok: true });
}

// Reset password head admin darurat: set secret RESET_KEY lalu buka /reset-headadmin?key=ISI_RESET_KEY
async function resetHeadAdmin(req, env) {
  const key = new URL(req.url).searchParams.get('key') || '';
  if (!env.RESET_KEY || env.RESET_KEY.length < 8) return html(page('Reset', `<div class="p-6 text-center">Fitur reset nonaktif. Tambahkan secret <b>RESET_KEY</b> (min 8 karakter) di Worker.</div>`), 403);
  if (key !== env.RESET_KEY) return html(page('Reset', `<div class="p-6 text-center">Key salah.</div>`), 403);
  const pw = 'Jd-' + randCode(10);
  const admin = await env.DB.prepare(`SELECT id, username FROM jd_users WHERE role='headadmin' ORDER BY id LIMIT 1`).first();
  await env.DB.batch([
    env.DB.prepare(`UPDATE jd_users SET pass_hash = ?, must_change = 1, active = 1 WHERE id = ?`).bind(await hashPw(pw), admin.id),
    env.DB.prepare(`DELETE FROM jd_sessions WHERE user_id = ?`).bind(admin.id),
  ]);
  return html(page('Reset berhasil', `<div class="min-h-screen flex items-center justify-center p-6"><div class="bg-white rounded-3xl p-8 max-w-sm w-full text-center shadow-xl"><h1 class="text-xl font-bold mb-4">Password Head Admin direset</h1><p>Username: <b>${escHtml(admin.username)}</b></p><p class="mt-1">Password baru: <b class="font-mono text-lg">${pw}</b></p><p class="text-sm text-slate-500 mt-4">Catat sekarang, lalu hapus secret RESET_KEY agar link ini mati.</p><a href="/" class="block mt-6 bg-slate-900 text-white rounded-xl py-3 font-bold">Ke halaman login</a></div></div>`));
}

// ---------------------------------------------------------------- router
async function route(req, env, ctx) {
  if (env.TELEGRAM_API_BASE) TG_BASE = env.TELEGRAM_API_BASE;
  const url = new URL(req.url); const path = url.pathname.replace(/\/+$/, '') || '/'; const method = req.method;

  // static
  if (path === '/manifest.json') return new Response(JSON.stringify(MANIFEST), { headers: { 'content-type': 'application/manifest+json', 'cache-control': 'public, max-age=3600' } });
  if (path === '/app.css') return new Response(APP_CSS, { headers: { 'content-type': 'text/css; charset=utf-8', 'cache-control': 'public, max-age=31536000, immutable' } });
  if (path === '/sw.js') return new Response(SW_JS, { headers: { 'content-type': 'text/javascript', 'cache-control': 'no-cache' } });
  if (['/icon-192.png', '/icon-512.png', '/icon-mask.png', '/favicon.ico', '/logo.png'].includes(path)) return new Response(b64d(path === '/logo.png' ? LOGO_PNG : path === '/icon-512.png' ? ICON_512 : path === '/icon-mask.png' ? ICON_MASK : ICON_192), { headers: { 'content-type': 'image/png', 'cache-control': 'public, max-age=86400' } });
  const st = staticRoutes(path); if (st) return st;
  if (path === '/.well-known/assetlinks.json') return new Response(env.ASSETLINKS_JSON || '[]', { headers: { 'content-type': 'application/json' } });

  if (!env.DB) return html(page('Konfigurasi', `<div class="min-h-screen flex items-center justify-center p-6"><div class="bg-white rounded-3xl p-8 max-w-md shadow-xl"><h1 class="text-xl font-bold text-red-600 mb-3">Database belum terhubung</h1><p>Buka Cloudflare → Workers &amp; Pages → Worker ini → <b>Settings → Bindings → Add → D1 database</b>.<br>Variable name: <b class="font-mono">DB</b><br>Database: <b>jdata_db</b><br><br>Lalu Deploy ulang.</p></div></div>`), 500);

  try {
    await ensureSchema(env);
    ctx.waitUntil(maybeDaily(env).catch((e) => console.error('daily', e)));
    if (path === '/telegram/webhook' && method === 'POST') return await handleTelegram(req, env);
    if (path === '/reset-headadmin') return await resetHeadAdmin(req, env);
    if (path === '/api/login' && method === 'POST') return await login(req, env);
    if (path === '/api/register' && method === 'POST') return await register(req, env, ctx);
    if (path === '/api/demo' && method === 'POST') return await createDemo(env);
    const pub = (await licensePublic(req, env, ctx, path, method)) || (await publicRoutes(req, env, ctx, path, method));
    if (pub) return pub;

    const auth = await getAuth(req, env);
    if (path === '/api/logout' && method === 'POST') {
      if (auth) await env.DB.prepare(`DELETE FROM jd_sessions WHERE token = ?`).bind(auth.token).run();
      return json({ ok: true }, 200, { 'set-cookie': sessionCookie('', 0) });
    }
    if (path === '/api/me') return await me(env, auth);
    if (path === '/api/password' && method === 'POST') return await changePassword(req, env, auth);
    if (path.startsWith('/api/admin/')) return await adminApi(req, env, auth, path, method);
    if (path === '/api/support' && method === 'POST') return await supportPost(req, env, ctx, auth);
    if (path.startsWith('/api/license')) return await licenseStoreApi(req, env, auth, path, method);
    if (path === '/api/store' && method === 'GET') { if (!auth?.store) fail(401, 'Silakan login'); return me(env, auth); }
    if (path.startsWith('/api/')) return await storeApi(req, env, ctx, requireStore(auth), path, method);

    // pages
    if (path === '/' || path === '/login') { if (auth) return redirect(auth.user.role === 'headadmin' ? '/admin' : '/app'); return html(LOGIN_HTML); }
    if (path === '/daftar') return html(REGISTER_HTML);
    if (path === '/app') { if (!auth) return redirect('/'); if (auth.user.role === 'headadmin') return redirect('/admin'); return html(APP_HTML); }
    if (path === '/admin') { if (!auth) return redirect('/'); if (auth.user.role !== 'headadmin') return redirect('/app'); return html(ADMIN_HTML); }
    return html(page('404', `<div class="min-h-screen flex items-center justify-center"><a href="/" class="text-blue-600 font-bold">Halaman tidak ada — kembali</a></div>`), 404);
  } catch (e) {
    if (e instanceof HttpError) return json({ error: e.message }, e.status);
    console.error(e);
    return json({ error: 'Server error: ' + e.message }, 500);
  }
}

export default {
  fetch: (req, env, ctx) => route(req, env, ctx),
  scheduled: (evt, env, ctx) => { if (env.TELEGRAM_API_BASE) TG_BASE = env.TELEGRAM_API_BASE; ctx.waitUntil(runDaily(env)); },
};

// ================================================================ FITUR TAMBAHAN (server)
// Role & hak akses, meja + QR, pesanan pelanggan, chat Head Admin, struk publik, update APK, promo.

const DEFAULT_ADMIN_WA = '628134064173'; // 0813-4064-173 (Head Admin)
const APP_NAME = 'JCOFFE POS';
const APK_VERSION = 3;
const APK_GITHUB_URL = 'https://github.com/muchlis7771-svg/Aplikasi-Kasir-POS-Gratis-.apk/raw/jcoffe-pos/apk/JCOFFE-POS.apk';
const APK_NOTES = 'Logo JCOFFE baru, pesanan QR meja dengan alarm, cetak struk Bluetooth (RawBT), role & hak akses.';

const PERM_LIST = [
  ['kasir', 'Kasir / transaksi'], ['pesanan', 'Pesanan QR meja'], ['trx_all', 'Lihat semua transaksi'], ['trx_void', 'Batalkan transaksi'],
  ['laporan', 'Laporan & ekspor'], ['menu', 'Kelola menu & resep'], ['stok', 'Kelola bahan / stok'], ['stok_adjust', 'Catat stok masuk / keluar'],
  ['promo', 'Kelola promo'], ['meja', 'Kelola meja & QR'], ['users', 'Kelola pengguna'], ['toko', 'Profil toko & struk'], ['telegram', 'Bot Telegram'],
];
const ALL_PERMS = PERM_LIST.map((p) => p[0]);
const ROLES = [['om', 'Operational Manager'], ['admin', 'Admin'], ['spv', 'Supervisor'], ['kasir', 'Kasir / Barista']];
const ROLE_LABEL = { owner: 'Owner', om: 'Operational Manager', admin: 'Admin', spv: 'Supervisor', kasir: 'Kasir / Barista', headadmin: 'Head Admin' };
const ROLE_DESC = {
  om: 'Mengatur operasional harian: menu, stok, promo, meja, laporan, dan tim.',
  admin: 'Back office: kelola menu, resep, stok, promo, meja & QR, profil struk, lihat laporan.',
  spv: 'Pimpin shift: kasir, pesanan meja, lihat semua transaksi, batalkan transaksi, catat stok masuk, laporan.',
  kasir: 'Layani pelanggan: transaksi kasir dan pesanan dari QR meja.',
};
const DEFAULT_PERMS = {
  om: ALL_PERMS.filter((p) => p !== 'telegram'),
  admin: ['kasir', 'pesanan', 'trx_all', 'laporan', 'menu', 'stok', 'stok_adjust', 'promo', 'meja', 'toko'],
  spv: ['kasir', 'pesanan', 'trx_all', 'trx_void', 'laporan', 'stok_adjust'],
  kasir: ['kasir', 'pesanan'],
};

async function permsFor(env, store, role) {
  if (role === 'owner') return [...ALL_PERMS];
  const r = await env.DB.prepare(`SELECT perms FROM jd_role_perms WHERE store_id = ? AND role = ?`).bind(store.id, role).first();
  if (r) { try { return JSON.parse(r.perms).filter((p) => ALL_PERMS.includes(p)); } catch { /* pakai default */ } }
  return [...(DEFAULT_PERMS[role] || [])];
}
function requireStoreSoft(auth) {
  if (auth.store && !auth.access.ok && auth.access.label === 'expired' && !auth.store.is_demo) { auth.limited = true; auth.perms = auth.perms.filter((p) => LIMITED_PERMS.includes(p)); }
}
async function apkInfo(env) {
  return {
    version: int(await getSetting(env, 'apk_version'), 0) || APK_VERSION,
    url: (await getSetting(env, 'apk_url')) || APK_GITHUB_URL,
    notes: (await getSetting(env, 'apk_notes')) || APK_NOTES,
  };
}
async function signKey(env) {
  let k = await getSetting(env, 'sign_key');
  if (!k) { k = randToken(40); await setSetting(env, 'sign_key', k); }
  return k;
}
async function hmacHex(key, msg) {
  const k = await crypto.subtle.importKey('raw', new TextEncoder().encode(key), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  const sig = await crypto.subtle.sign('HMAC', k, new TextEncoder().encode(msg));
  return Array.from(new Uint8Array(sig).slice(0, 10), (b) => b.toString(16).padStart(2, '0')).join('');
}
async function receiptUrl(env, origin, trxId) { return `${origin}/r/${trxId}/${await hmacHex(await signKey(env), 'r' + trxId)}`; }
async function storeQrKey(env, store) {
  if (store.qr_key) return store.qr_key;
  const k = randCode(12).toLowerCase();
  await env.DB.prepare(`UPDATE jd_stores SET qr_key = ? WHERE id = ?`).bind(k, store.id).run();
  return k;
}
const tableToken = () => randCode(10).toLowerCase();

// ---------------------------------------------------------------- API toko (dipanggil dari storeApi)
async function featureApi(req, env, ctx, auth, path, method, need, has) {
  const DB = env.DB; const sid = auth.store.id; const origin = new URL(req.url).origin; let m;

  // ---- role & hak akses (khusus owner)
  if (path === '/api/roles') {
    if (auth.user.role !== 'owner') fail(403, 'Hanya owner yang bisa mengatur hak akses');
    if (method === 'GET') {
      const rows = (await DB.prepare(`SELECT role, perms FROM jd_role_perms WHERE store_id = ?`).bind(sid).all()).results;
      const roles = {};
      for (const [r] of ROLES) { const row = rows.find((x) => x.role === r); roles[r] = row ? JSON.parse(row.perms) : DEFAULT_PERMS[r]; }
      return json({ perm_list: PERM_LIST, roles: ROLES.map(([k, l]) => ({ key: k, label: l, desc: ROLE_DESC[k], perms: roles[k], defaults: DEFAULT_PERMS[k] })) });
    }
    if (method === 'PUT') {
      if (auth.store.is_demo) fail(400, 'Tidak tersedia di mode demo');
      const b = await body(req);
      if (!ROLES.some((r) => r[0] === b.role)) fail(400, 'Role tidak dikenal');
      const perms = (Array.isArray(b.perms) ? b.perms : []).filter((p) => ALL_PERMS.includes(p));
      if (b.reset) await DB.prepare(`DELETE FROM jd_role_perms WHERE store_id = ? AND role = ?`).bind(sid, b.role).run();
      else await DB.prepare(`INSERT INTO jd_role_perms (store_id, role, perms) VALUES (?, ?, ?) ON CONFLICT(store_id, role) DO UPDATE SET perms = excluded.perms`).bind(sid, b.role, JSON.stringify(perms)).run();
      return json({ ok: true });
    }
  }

  // ---- meja & QR
  if (path === '/api/tables' && method === 'GET') {
    need('meja', 'pesanan');
    const tables = (await DB.prepare(`SELECT * FROM jd_tables WHERE store_id = ? ORDER BY id`).bind(sid).all()).results;
    for (const t of tables) t.url = `${origin}/m/${t.token}`;
    return json({ tables, print_url: `${origin}/qr/${await storeQrKey(env, auth.store)}` });
  }
  if (path === '/api/tables' && method === 'POST') {
    need('meja'); const b = await body(req);
    let names = [];
    if (int(b.count) > 0) { const start = Math.max(1, int(b.start, 1)); const pre = str(b.prefix, 30) || 'Meja'; for (let i = 0; i < Math.min(int(b.count), 60); i++) names.push(`${pre} ${start + i}`); }
    else if (str(b.name)) names = [str(b.name, 40)];
    if (!names.length) fail(400, 'Isi nama meja atau jumlah meja');
    const cnt = await DB.prepare(`SELECT COUNT(*) n FROM jd_tables WHERE store_id = ?`).bind(sid).first();
    if (cnt.n + names.length > 200) fail(400, 'Maksimal 200 meja per toko');
    await DB.batch(names.map((n) => DB.prepare(`INSERT INTO jd_tables (store_id, name, token, active, created_at) VALUES (?, ?, ?, 1, ?)`).bind(sid, n, tableToken(), nowIso())));
    return json({ ok: true, added: names.length });
  }
  if ((m = path.match(/^\/api\/tables\/(\d+)$/))) {
    need('meja'); const id = int(m[1]);
    if (method === 'PUT') {
      const b = await body(req);
      if (b.regen) await DB.prepare(`UPDATE jd_tables SET token = ? WHERE id = ? AND store_id = ?`).bind(tableToken(), id, sid).run();
      if (str(b.name)) await DB.prepare(`UPDATE jd_tables SET name = ? WHERE id = ? AND store_id = ?`).bind(str(b.name, 40), id, sid).run();
      if ('active' in b) await DB.prepare(`UPDATE jd_tables SET active = ? WHERE id = ? AND store_id = ?`).bind(b.active ? 1 : 0, id, sid).run();
      return json({ ok: true });
    }
    if (method === 'DELETE') { await DB.prepare(`DELETE FROM jd_tables WHERE id = ? AND store_id = ?`).bind(id, sid).run(); return json({ ok: true }); }
  }

  // ---- pesanan dari QR meja
  if (path === '/api/orders/poll' && method === 'GET') {
    need('pesanan');
    const r = await DB.prepare(`SELECT COUNT(*) n, COALESCE(MAX(id),0) max_id FROM jd_orders WHERE store_id = ? AND status = 'baru'`).bind(sid).first();
    const last = await DB.prepare(`SELECT id, table_name, customer, total FROM jd_orders WHERE store_id = ? AND status = 'baru' ORDER BY id DESC LIMIT 1`).bind(sid).first();
    return json({ pending: r.n, max_id: r.max_id, latest: last || null });
  }
  if (path === '/api/orders' && method === 'GET') {
    need('pesanan');
    const since = new Date(Date.now() - 2 * DAY).toISOString();
    const orders = (await DB.prepare(`SELECT * FROM jd_orders WHERE store_id = ? AND (status IN ('baru','diproses') OR created_at > ?) ORDER BY CASE status WHEN 'baru' THEN 0 WHEN 'diproses' THEN 1 ELSE 2 END, id DESC LIMIT 100`).bind(sid, since).all()).results;
    for (const o of orders) { try { o.items = JSON.parse(o.items); } catch { o.items = []; } }
    return json({ orders });
  }
  if ((m = path.match(/^\/api\/orders\/(\d+)$/)) && method === 'PUT') {
    need('pesanan'); const b = await body(req);
    const st = { accept: 'diproses', reject: 'ditolak', done: 'selesai' }[b.action];
    if (!st) fail(400, 'Aksi tidak dikenal');
    await DB.prepare(`UPDATE jd_orders SET status = ?, updated_at = ? WHERE id = ? AND store_id = ?`).bind(st, nowIso(), int(m[1]), sid).run();
    return json({ ok: true, status: st });
  }

  // ---- link struk publik (untuk cetak di browser / kirim ke pelanggan)
  if ((m = path.match(/^\/api\/receipt-link\/(\d+)$/)) && method === 'GET') {
    const t = await DB.prepare(`SELECT id FROM jd_transactions WHERE id = ? AND store_id = ?`).bind(int(m[1]), sid).first();
    if (!t) fail(404, 'Transaksi tidak ditemukan');
    return json({ url: await receiptUrl(env, origin, t.id) });
  }
  return null;
}

// ---------------------------------------------------------------- chat / keluhan ke Head Admin
async function supportPost(req, env, ctx, auth) {
  if (!auth || !auth.store) fail(401, 'Silakan login');
  const b = await body(req);
  const cat = str(b.category, 40) || 'Lainnya'; const msg = str(b.message, 1000);
  if (!msg) fail(400, 'Tulis pesannya dulu');
  await env.DB.prepare(`INSERT INTO jd_support (store_id, user_id, store_name, user_name, category, message, created_at) VALUES (?, ?, ?, ?, ?, ?, ?)`)
    .bind(auth.store.id, auth.user.id, auth.store.name, auth.user.name || auth.user.username, cat, msg, nowIso()).run();
  ctx.waitUntil(notifyAdmin(env, `📨 <b>Pesan dari toko</b>\n🏪 ${escHtml(auth.store.name)} — ${escHtml(auth.user.name || auth.user.username)} (${escHtml(ROLE_LABEL[auth.user.role] || '')})\n🏷️ ${escHtml(cat)}\n\n${escHtml(msg)}`));
  const wa = (await getSetting(env, 'admin_wa', '')) || DEFAULT_ADMIN_WA;
  const text = `Halo Head Admin JCOFFE,\n[${cat}]\nToko: ${auth.store.name}\nDari: ${auth.user.name || auth.user.username} (${ROLE_LABEL[auth.user.role] || auth.user.role})\n\n${msg}`;
  return json({ ok: true, wa_link: `https://wa.me/${wa}?text=${encodeURIComponent(text)}` });
}

async function adminExtra(req, env, path, method) {
  if (path === '/api/admin/support' && method === 'GET') {
    const r = await env.DB.prepare(`SELECT * FROM jd_support ORDER BY id DESC LIMIT 200`).all();
    const unread = await env.DB.prepare(`SELECT COUNT(*) n FROM jd_support WHERE is_read = 0`).first();
    return json({ messages: r.results, unread: unread.n });
  }
  const m = path.match(/^\/api\/admin\/support\/(\d+)$/);
  if (m && method === 'PUT') { await env.DB.prepare(`UPDATE jd_support SET is_read = 1 WHERE id = ?`).bind(int(m[1])).run(); return json({ ok: true }); }
  if (path === '/api/admin/support/read-all' && method === 'POST') { await env.DB.prepare(`UPDATE jd_support SET is_read = 1`).run(); return json({ ok: true }); }
  return null;
}

// ---------------------------------------------------------------- halaman & API publik (tanpa login)
async function publicRoutes(req, env, ctx, path, method) {
  const DB = env.DB; let m;
  if (path === '/api/app-version') return json(await apkInfo(env));

  // halaman pesan dari QR meja
  if ((m = path.match(/^\/m\/([a-z0-9]{6,20})$/)) && method === 'GET') return html(ORDER_HTML);
  if (path === '/api/public/menu' && method === 'GET') {
    const t = await publicTable(env, new URL(req.url).searchParams.get('t'));
    const menu = (await DB.prepare(`SELECT id, name, category, price FROM jd_menu WHERE store_id = ? AND active = 1 ORDER BY category, name`).bind(t.store.id).all()).results;
    return json({ store: { name: t.store.name, address: t.store.address || '' }, table: { name: t.table.name }, menu });
  }
  if (path === '/api/public/order' && method === 'POST') {
    const b = await body(req);
    const t = await publicTable(env, b.t);
    const recent = await DB.prepare(`SELECT COUNT(*) n FROM jd_orders WHERE table_id = ? AND created_at > ?`).bind(t.table.id, new Date(Date.now() - 15000).toISOString()).first();
    if (recent.n) fail(429, 'Pesanan baru saja dikirim. Tunggu sebentar sebelum mengirim lagi.');
    const lines = (Array.isArray(b.items) ? b.items : []).slice(0, 40).map((x) => ({ id: int(x.menu_id), qty: Math.min(50, int(x.qty)) })).filter((x) => x.qty > 0);
    if (!lines.length) fail(400, 'Pilih menu dulu');
    const ids = [...new Set(lines.map((l) => l.id))];
    const menus = (await DB.prepare(`SELECT id, name, price FROM jd_menu WHERE store_id = ? AND active = 1 AND id IN (${ids.map(() => '?').join(',')})`).bind(t.store.id, ...ids).all()).results;
    const items = []; let total = 0;
    for (const l of lines) { const mm = menus.find((x) => x.id === l.id); if (!mm) continue; items.push({ menu_id: mm.id, name: mm.name, qty: l.qty, price: mm.price }); total += mm.price * l.qty; }
    if (!items.length) fail(400, 'Menu tidak tersedia');
    const now = nowIso();
    const o = await DB.prepare(`INSERT INTO jd_orders (store_id, table_id, table_name, customer, note, items, total, status, created_at, updated_at) VALUES (?, ?, ?, ?, ?, ?, ?, 'baru', ?, ?) RETURNING id`)
      .bind(t.store.id, t.table.id, t.table.name, str(b.customer, 40) || 'Tamu', str(b.note, 200), JSON.stringify(items), total, now, now).first();
    if (t.store.tg_chat_id) ctx.waitUntil(sendTG(env, t.store.tg_chat_id, `🛎️ <b>PESANAN BARU — ${escHtml(t.table.name)}</b>\n👤 ${escHtml(str(b.customer, 40) || 'Tamu')}\n` + items.map((i) => `• ${escHtml(i.name)} x${i.qty}`).join('\n') + `\n<b>Total: ${rp(total)}</b>` + (str(b.note) ? `\n📝 ${escHtml(str(b.note, 200))}` : '')));
    return json({ ok: true, id: o.id });
  }
  if (path === '/api/public/order' && method === 'GET') {
    const u = new URL(req.url); const t = await publicTable(env, u.searchParams.get('t'));
    const o = await DB.prepare(`SELECT id, status, items, total, table_name, customer, created_at FROM jd_orders WHERE id = ? AND table_id = ?`).bind(int(u.searchParams.get('id')), t.table.id).first();
    if (!o) fail(404, 'Pesanan tidak ditemukan');
    o.items = JSON.parse(o.items || '[]');
    return json({ order: o });
  }

  // lembar cetak QR semua meja
  if ((m = path.match(/^\/qr\/([a-z0-9]{8,20})$/)) && method === 'GET') {
    const s = await DB.prepare(`SELECT id, name FROM jd_stores WHERE qr_key = ?`).bind(m[1]).first();
    if (!s) return html(page('QR', `<div class="p-10 text-center">Link QR tidak valid.</div>`), 404);
    const origin = new URL(req.url).origin;
    const tables = (await DB.prepare(`SELECT name, token FROM jd_tables WHERE store_id = ? AND active = 1 ORDER BY id`).bind(s.id).all()).results.map((t) => ({ name: t.name, url: `${origin}/m/${t.token}` }));
    return html(QR_PRINT_HTML.replace('__QR_DATA__', JSON.stringify({ store: s.name, tables }).replace(/</g, '\\u003c')));
  }

  // struk publik (dibuka dari link WA / untuk dicetak di browser)
  if ((m = path.match(/^\/r\/(\d+)\/([a-f0-9]{20})$/)) && method === 'GET') {
    if ((await hmacHex(await signKey(env), 'r' + m[1])) !== m[2]) return html(page('Struk', `<div class="p-10 text-center">Struk tidak ditemukan.</div>`), 404);
    const t = await DB.prepare(`SELECT * FROM jd_transactions WHERE id = ?`).bind(int(m[1])).first();
    if (!t) return html(page('Struk', `<div class="p-10 text-center">Struk tidak ditemukan.</div>`), 404);
    const s = await DB.prepare(`SELECT name, address, phone, receipt_note FROM jd_stores WHERE id = ?`).bind(t.store_id).first();
    t.items = (await DB.prepare(`SELECT name, qty, price, subtotal FROM jd_transaction_items WHERE trx_id = ?`).bind(t.id).all()).results;
    return html(RECEIPT_HTML.replace('__RCPT__', JSON.stringify({ store: s, trx: t }).replace(/</g, '\\u003c')));
  }

  // promo & unduh aplikasi
  if (path === '/promo' || path === '/download' || path === '/unduh') return html(PROMO_HTML, 200, { 'cache-control': 'public, max-age=300' });
  return null;
}
async function publicTable(env, token) {
  token = String(token || '').toLowerCase();
  if (!/^[a-z0-9]{6,20}$/.test(token)) fail(404, 'QR meja tidak valid');
  const table = await env.DB.prepare(`SELECT * FROM jd_tables WHERE token = ? AND active = 1`).bind(token).first();
  if (!table) fail(404, 'QR meja tidak valid atau sudah diganti. Minta QR baru ke kasir.');
  const store = await env.DB.prepare(`SELECT * FROM jd_stores WHERE id = ?`).bind(table.store_id).first();
  if (!store || store.status === 'blocked') fail(403, 'Toko sedang tidak menerima pesanan online');
  return { table, store };
}

function staticRoutes(path) {
  if (path === '/robots.txt') return new Response('User-agent: *\nAllow: /promo\nAllow: /$\nDisallow: /api/\nDisallow: /app\nDisallow: /admin\nDisallow: /m/\nDisallow: /r/\nDisallow: /qr/\n', { headers: { 'content-type': 'text/plain' } });
  if (path === '/qr.js') return new Response(QR_JS, { headers: { 'content-type': 'text/javascript; charset=utf-8', 'cache-control': 'public, max-age=86400' } });
  if (path === '/jcoffe-pos.apk' || path === '/JCOFFE-POS.apk') return new Response(b64d(APK_B64), { headers: { 'content-type': 'application/vnd.android.package-archive', 'content-disposition': 'attachment; filename="JCOFFE-POS.apk"', 'cache-control': 'public, max-age=600' } });
  return null;
}


// ================================================================ LISENSI SERIAL NUMBER (SN) + LYNK.ID
// Alur: Head Admin generate SN → dijual di Lynk.id → pembeli dapat SN (otomatis via webhook / klaim / kirim manual)
//       → owner masukkan SN di aplikasi → toko aktif sesuai masa SN (default 3 bulan = 90 hari).
const LICENSE_DAYS = 90;
const LIC_STATUS = ['baru', 'dipost', 'terjual', 'terpakai', 'dicabut']; // dipost = diposting manual di Lynk.id (tidak diambil webhook)

function licFormat(raw) {
  let s = String(raw || '').toUpperCase().replace(/[^A-Z0-9]/g, '');
  if (s.startsWith('JCF')) s = s.slice(3);
  if (s.length !== 12) return null;
  return 'JCF-' + s.slice(0, 4) + '-' + s.slice(4, 8) + '-' + s.slice(8, 12);
}
const licNew = () => 'JCF-' + randCode(4) + '-' + randCode(4) + '-' + randCode(4);
const digits = (p) => String(p || '').replace(/[^0-9]/g, '').replace(/^0/, '62');
const daysLabel = (d) => (d % 365 === 0 ? d / 365 + ' tahun' : d % 30 === 0 ? d / 30 + ' bulan' : d + ' hari');

// percobaan gagal (anti tebak SN), disimpan di jd_settings
async function hitLimit(env, key, max, windowMs) {
  const v = await getSetting(env, key, ''); const [n, t] = v.split('|').map(Number);
  const now = Date.now(); const fresh = !t || now - t > windowMs;
  return { blocked: !fresh && n >= max, add: async () => setSetting(env, key, (fresh ? 1 : n + 1) + '|' + (fresh ? now : t)) };
}

async function activateLicense(env, store, rawCode, byName) {
  if (store.is_demo) fail(400, 'Toko demo tidak bisa diaktivasi. Daftar toko dulu.');
  if (store.status === 'blocked') fail(403, 'Toko diblokir. Hubungi Head Admin.');
  const lim = await hitLimit(env, 'licfail:' + store.id, 8, 3600000);
  if (lim.blocked) fail(429, 'Terlalu banyak percobaan salah. Coba lagi 1 jam lagi atau hubungi Head Admin.');
  const code = licFormat(rawCode);
  const now = nowIso();
  const lic = code && await env.DB.prepare(
    `UPDATE jd_licenses SET status='terpakai', store_id=?, store_name=?, used_by=?, used_at=? WHERE code=? AND status IN ('baru','dipost','terjual') RETURNING id, code, days`
  ).bind(store.id, store.name, byName, now, code).first();
  if (!lic) {
    await lim.add();
    const ex = code && await env.DB.prepare(`SELECT status, store_name FROM jd_licenses WHERE code=?`).bind(code).first();
    if (ex?.status === 'terpakai') fail(400, 'Serial number ini sudah dipakai' + (ex.store_name ? ' oleh toko "' + ex.store_name + '"' : '') + '.');
    if (ex?.status === 'dicabut') fail(400, 'Serial number ini sudah dinonaktifkan. Hubungi Head Admin.');
    fail(400, 'Serial number tidak valid. Periksa lagi penulisannya (format JCF-XXXX-XXXX-XXXX).');
  }
  // sisa trial / langganan tidak hangus: ditambahkan dari tanggal berakhir terakhir
  const base = Math.max(Date.now(), store.trial_end ? Date.parse(store.trial_end) : 0, store.paid_until ? Date.parse(store.paid_until) : 0);
  const until = new Date(base + lic.days * DAY).toISOString();
  await env.DB.prepare(`UPDATE jd_stores SET paid_until=?, status='active' WHERE id=?`).bind(until, store.id).run();
  const msg = `🔑 <b>Lisensi diaktifkan</b>\n🏪 ${escHtml(store.name)}\n🎫 ${lic.code} (${daysLabel(lic.days)})\n📅 Aktif s/d ${localDate(new Date(until))}`;
  await Promise.allSettled([notifyAdmin(env, msg), store.tg_chat_id ? sendTG(env, store.tg_chat_id, msg) : null]);
  return { ok: true, code: lic.code, days: lic.days, paid_until: until, note: `Lisensi ${daysLabel(lic.days)} aktif s/d ${localDate(new Date(until))}` };
}

// ---------------------------------------------------------------- API toko (owner / OM / admin), tetap bisa walau trial habis
async function licenseStoreApi(req, env, auth, path, method) {
  if (!path.startsWith('/api/license')) return null;
  if (!auth || !auth.store) fail(401, 'Silakan login');
  if (!['owner', 'om', 'admin'].includes(auth.user.role)) fail(403, 'Aktivasi lisensi hanya oleh Owner / OM / Admin');
  if (path === '/api/license' && method === 'GET') {
    const r = await env.DB.prepare(`SELECT code, days, used_by, used_at FROM jd_licenses WHERE store_id=? ORDER BY used_at DESC LIMIT 50`).bind(auth.store.id).all();
    return json({ history: r.results.map((x) => ({ ...x, code: x.code.slice(0, 8) + '-••••-••••' })), buy_url: await getSetting(env, 'lynk_url', '') });
  }
  if (path === '/api/license/activate' && method === 'POST') {
    const b = await body(req);
    return json(await activateLicense(env, auth.store, b.code, auth.user.name || auth.user.username));
  }
  fail(404, 'Endpoint tidak ditemukan');
}

// ---------------------------------------------------------------- API Head Admin
async function licenseAdmin(req, env, path, method) {
  const DB = env.DB; let m;
  if (path === '/api/admin/licenses' && method === 'GET') {
    const u = new URL(req.url); const st = u.searchParams.get('status') || ''; const q = str(u.searchParams.get('q'), 60);
    const where = []; const args = [];
    if (LIC_STATUS.includes(st)) { where.push('status=?'); args.push(st); }
    if (q) { where.push('(code LIKE ? OR buyer_name LIKE ? OR buyer_email LIKE ? OR buyer_phone LIKE ? OR store_name LIKE ? OR batch LIKE ? OR order_ref LIKE ?)'); for (let i = 0; i < 7; i++) args.push('%' + q + '%'); }
    const rows = (await DB.prepare(`SELECT * FROM jd_licenses ${where.length ? 'WHERE ' + where.join(' AND ') : ''} ORDER BY id DESC LIMIT 1000`).bind(...args).all()).results;
    const c = (await DB.prepare(`SELECT status, COUNT(*) n FROM jd_licenses GROUP BY status`).all()).results;
    const counts = Object.fromEntries(c.map((x) => [x.status, x.n]));
    if (u.searchParams.get('format') === 'csv') {
      const cols = ['code', 'days', 'status', 'batch', 'buyer_name', 'buyer_email', 'buyer_phone', 'order_ref', 'sold_at', 'store_name', 'used_at', 'created_at'];
      const esc = (v) => '"' + String(v ?? '').replace(/"/g, '""') + '"';
      const csv = '﻿' + cols.join(',') + '\n' + rows.map((r) => cols.map((k) => esc(r[k])).join(',')).join('\n');
      return new Response(csv, { headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="lisensi-jcoffe-${st || 'semua'}-${localDate()}.csv"`, 'cache-control': 'no-store' } });
    }
    return json({ licenses: rows, counts });
  }
  if (path === '/api/admin/licenses' && method === 'POST') {
    const b = await body(req);
    const n = Math.min(500, Math.max(1, int(b.count, 1))); const days = Math.min(3650, Math.max(1, int(b.days, LICENSE_DAYS)));
    const batch = str(b.batch, 40) || (b.mode === 'stok' ? 'Stok ' : 'Lynk ') + localDate(); const now = nowIso(); const codes = new Set();
    const status = b.mode === 'stok' ? 'baru' : 'dipost';
    while (codes.size < n) codes.add(licNew());
    const list = [...codes];
    for (let i = 0; i < list.length; i += 50) {
      await DB.batch(list.slice(i, i + 50).map((c) => DB.prepare(`INSERT OR IGNORE INTO jd_licenses (code, days, batch, status, created_at) VALUES (?, ?, ?, ?, ?)`).bind(c, days, batch, status, now)));
    }
    return json({ ok: true, codes: list, days, batch, status });
  }
  if ((m = path.match(/^\/api\/admin\/licenses\/(\d+)$/)) && method === 'PUT') {
    const id = int(m[1]); const b = await body(req);
    const l = await DB.prepare(`SELECT * FROM jd_licenses WHERE id=?`).bind(id).first();
    if (!l) fail(404, 'SN tidak ditemukan');
    if (b.action === 'sell') {
      if (!['baru', 'dipost', 'terjual'].includes(l.status)) fail(400, 'SN ini sudah ' + l.status);
      const name = str(b.buyer_name, 80); const phone = str(b.buyer_phone, 30); const email = str(b.buyer_email, 120).toLowerCase();
      await DB.prepare(`UPDATE jd_licenses SET status='terjual', buyer_name=?, buyer_phone=?, buyer_email=?, order_ref=COALESCE(NULLIF(?, ''), order_ref), sold_at=? WHERE id=?`).bind(name, phone, email, str(b.order_ref, 80), nowIso(), id).run();
      const origin = new URL(req.url).origin;
      return json({ ok: true, wa_link: phone ? `https://wa.me/${digits(phone)}?text=${encodeURIComponent(buyerMessage(origin, l.code, l.days, name))}` : null, message: buyerMessage(origin, l.code, l.days, name) });
    }
    if (b.action === 'unsell') { if (l.status !== 'terjual') fail(400, 'Hanya SN berstatus terjual'); await DB.prepare(`UPDATE jd_licenses SET status='baru', buyer_name=NULL, buyer_phone=NULL, buyer_email=NULL, order_ref=NULL, sold_at=NULL WHERE id=?`).bind(id).run(); return json({ ok: true }); }
    if (b.action === 'revoke') { if (l.status === 'terpakai') fail(400, 'SN sudah dipakai toko. Untuk menghentikan, pakai menu toko → Hentikan masa aktif.'); await DB.prepare(`UPDATE jd_licenses SET status='dicabut' WHERE id=?`).bind(id).run(); return json({ ok: true }); }
    if (b.action === 'restore') { if (l.status !== 'dicabut') fail(400, 'SN tidak dicabut'); await DB.prepare(`UPDATE jd_licenses SET status=CASE WHEN sold_at IS NOT NULL THEN 'terjual' WHEN batch LIKE 'Lynk %' THEN 'dipost' ELSE 'baru' END WHERE id=?`).bind(id).run(); return json({ ok: true }); }
    fail(400, 'Aksi tidak dikenal');
  }
  if (path === '/api/admin/lynk' && method === 'GET') {
    let token = await getSetting(env, 'lynk_token', '');
    if (!token) { token = randToken(24); await setSetting(env, 'lynk_token', token); }
    const logs = (await DB.prepare(`SELECT id, ref, event, result, created_at FROM jd_lynk_log ORDER BY id DESC LIMIT 20`).all()).results;
    return json({ webhook_url: new URL(req.url).origin + '/lynk/webhook/' + token, claim_url: new URL(req.url).origin + '/klaim', buy_short: new URL(req.url).origin + '/beli',
      lynk_url: await getSetting(env, 'lynk_url', ''), keyword: await getSetting(env, 'lynk_keyword', ''), days: int(await getSetting(env, 'lynk_days', ''), LICENSE_DAYS), logs });
  }
  if (path === '/api/admin/lynk' && method === 'PUT') {
    const b = await body(req);
    const url = str(b.lynk_url, 300); if (url && !/^https:\/\//.test(url)) fail(400, 'Link Lynk harus diawali https://');
    await setSetting(env, 'lynk_url', url); await setSetting(env, 'lynk_keyword', str(b.keyword, 60)); await setSetting(env, 'lynk_days', Math.max(1, int(b.days, LICENSE_DAYS)));
    return json({ ok: true });
  }
  if (path === '/api/admin/lynk/token' && method === 'POST') { await setSetting(env, 'lynk_token', randToken(24)); return json({ ok: true }); }
  if ((m = path.match(/^\/api\/admin\/lynk\/log\/(\d+)$/)) && method === 'GET') { return json(await DB.prepare(`SELECT * FROM jd_lynk_log WHERE id=?`).bind(int(m[1])).first() || {}); }
  return null;
}

function buyerMessage(origin, code, days, name) {
  return `Halo${name ? ' ' + name : ''}, terima kasih sudah membeli lisensi JCOFFE POS 🙏\n\n🔑 Serial number kamu:\n${code}\n(masa aktif ${daysLabel(days)})\n\nCara aktivasi:\n1. Unduh / buka aplikasi: ${origin}/download\n2. Daftar toko (atau login jika sudah punya)\n3. Tap badge Trial di kanan atas (atau menu Lainnya → Lisensi)\n4. Masukkan serial number → Aktifkan\n\nSisa trial tidak hangus, langsung ditambahkan. Butuh bantuan? Balas pesan ini.`;
}

// ---------------------------------------------------------------- webhook Lynk.id + halaman klaim publik
function lynkParse(p) {
  const d = p?.data || {}; const md = d.message_data || d.data || d || {};
  const c = md.customer || md.buyer || d.customer || {};
  const items = Array.isArray(md.items) ? md.items : Array.isArray(md.products) ? md.products : Array.isArray(md.orders) ? md.orders : [];
  return {
    event: String(p?.event || p?.type || ''), action: String(d.message_action || d.status || md.status || ''),
    ref: String(md.refId || md.ref_id || md.order_id || md.orderId || md.invoice || md.id || p?.id || ''),
    name: String(c.name || c.full_name || md.customer_name || ''), email: String(c.email || md.customer_email || md.email || '').toLowerCase(),
    phone: String(c.phone || c.phone_number || c.whatsapp || md.customer_phone || md.phone || ''),
    items: (items.length ? items : [{ title: md.product_name || md.title || md.product?.title || '', qty: 1 }]).map((it) => ({
      title: String(it.title || it.name || it.product_name || it.product?.title || ''), qty: Math.max(1, int(it.qty ?? it.quantity ?? it.amount_item, 1)),
    })),
  };
}
function titleDays(title, def) {
  const t = title.toLowerCase(); let m;
  if ((m = t.match(/(\d+)\s*(tahun|thn|year)/))) return int(m[1]) * 365;
  if ((m = t.match(/(\d+)\s*(bulan|bln|month)/))) return int(m[1]) * 30;
  if ((m = t.match(/(\d+)\s*(hari|day)/))) return int(m[1]);
  return def;
}

async function lynkWebhook(req, env, ctx, tokenIn) {
  const token = await getSetting(env, 'lynk_token', '');
  if (!token || tokenIn.length !== token.length || (await hmacHex('x', tokenIn)) !== (await hmacHex('x', token))) return json({ error: 'forbidden' }, 403);
  const raw = (await req.text()).slice(0, 20000); let p = {};
  try { p = JSON.parse(raw); } catch { /* bukan JSON */ }
  const o = lynkParse(p); const DB = env.DB; const now = nowIso();
  const log = async (result) => { await DB.prepare(`INSERT INTO jd_lynk_log (ref, event, result, payload, created_at) VALUES (?, ?, ?, ?, ?)`).bind(o.ref, o.event, result, raw.slice(0, 8000), now).run(); await DB.prepare(`DELETE FROM jd_lynk_log WHERE id NOT IN (SELECT id FROM jd_lynk_log ORDER BY id DESC LIMIT 200)`).run(); };
  const paid = /payment|paid|success|complete|settle/i.test(o.event + ' ' + o.action) && !/fail|cancel|expire|refund|pending/i.test(o.action);
  if (!paid || !o.ref) { await log(o.ref ? 'diabaikan (bukan pembayaran sukses)' : 'diabaikan (tanpa refId / tes)'); return json({ ok: true, ignored: true }); }
  const kw = (await getSetting(env, 'lynk_keyword', '')).toLowerCase(); const defDays = int(await getSetting(env, 'lynk_days', ''), LICENSE_DAYS);
  const wanted = o.items.filter((it) => !kw || it.title.toLowerCase().includes(kw));
  if (!wanted.length) { await log('diabaikan (produk bukan lisensi)'); return json({ ok: true, ignored: true }); }
  const dup = await DB.prepare(`INSERT OR IGNORE INTO jd_lynk_orders (ref, created_at) VALUES (?, ?)`).bind(o.ref, now).run();
  if (!dup.meta.changes) { await log('duplikat (sudah diproses)'); return json({ ok: true, duplicate: true }); }
  const codes = [];
  for (const it of wanted) {
    const days = titleDays(it.title, defDays);
    for (let i = 0; i < Math.min(it.qty, 20) && codes.length < 20; i++) {
      // ambil SN stok (status baru) dengan masa yang sama; kalau habis, buat otomatis
      let r = await DB.prepare(`UPDATE jd_licenses SET status='terjual', buyer_name=?, buyer_email=?, buyer_phone=?, order_ref=?, sold_at=? WHERE id=(SELECT id FROM jd_licenses WHERE status='baru' AND days=? ORDER BY id LIMIT 1) RETURNING code, days`)
        .bind(o.name, o.email, o.phone, o.ref, now, days).first();
      if (!r) { const c = licNew(); await DB.prepare(`INSERT INTO jd_licenses (code, days, batch, status, buyer_name, buyer_email, buyer_phone, order_ref, sold_at, created_at) VALUES (?, ?, 'Otomatis Lynk', 'terjual', ?, ?, ?, ?, ?, ?)`).bind(c, days, o.name, o.email, o.phone, o.ref, now, now).run(); r = { code: c, days }; }
      codes.push(r);
    }
  }
  await log('SN terkirim: ' + codes.map((c) => c.code).join(', '));
  const origin = new URL(req.url).origin;
  const wa = o.phone ? `https://wa.me/${digits(o.phone)}?text=${encodeURIComponent(buyerMessage(origin, codes.map((c) => c.code).join('\n'), codes[0].days, o.name))}` : '';
  ctx.waitUntil(notifyAdmin(env, `🛒 <b>Penjualan Lynk.id</b>\n👤 ${escHtml(o.name || '-')} · ${escHtml(o.phone || '-')}\n✉️ ${escHtml(o.email || '-')}\n🧾 ${escHtml(o.ref)}\n🔑 ${codes.map((c) => `<code>${c.code}</code> (${daysLabel(c.days)})`).join('\n')}` + (wa ? `\n\n<a href="${escHtml(wa)}">📲 Kirim SN ke WhatsApp pembeli</a>` : '')));
  return json({ ok: true, codes: codes.length });
}

async function licensePublic(req, env, ctx, path, method) {
  let m;
  if ((m = path.match(/^\/lynk\/webhook\/([A-Za-z0-9]{10,64})$/)) && method === 'POST') return lynkWebhook(req, env, ctx, m[1]);
  if (path === '/lynk/webhook' && method === 'POST') return lynkWebhook(req, env, ctx, new URL(req.url).searchParams.get('token') || '');
  if (path === '/beli') { const u = await getSetting(env, 'lynk_url', ''); return redirect(u || '/promo'); }
  if (path === '/klaim' && method === 'GET') return html(CLAIM_HTML);
  if (path === '/api/public/klaim' && method === 'POST') {
    const ip = req.headers.get('cf-connecting-ip') || 'x';
    const lim = await hitLimit(env, 'klaim:' + ip, 10, 3600000);
    if (lim.blocked) fail(429, 'Terlalu banyak percobaan. Coba lagi 1 jam lagi atau chat admin.');
    const b = await body(req); const email = str(b.email, 120).toLowerCase(); const ph = digits(b.phone);
    if (!/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(email) || ph.length < 9) fail(400, 'Isi email dan nomor WhatsApp yang dipakai saat membeli di Lynk.id');
    const rows = (await env.DB.prepare(`SELECT code, days, status, buyer_phone, sold_at FROM jd_licenses WHERE lower(buyer_email)=? AND status IN ('terjual','terpakai') ORDER BY id DESC LIMIT 20`).bind(email).all()).results
      .filter((r) => { const p = digits(r.buyer_phone); return !p || p.slice(-7) === ph.slice(-7); });
    if (!rows.length) { await lim.add(); fail(404, 'Belum ada serial number untuk email & nomor ini. Jika baru bayar, tunggu 1–2 menit lalu coba lagi. Masih kosong? Chat admin.'); }
    return json({ licenses: rows.map((r) => ({ code: r.code, days: r.days, label: daysLabel(r.days), used: r.status === 'terpakai', sold_at: r.sold_at })) });
  }
  return null;
}

const CSS_VER = "f0d7ef21";
// ================================================================ FRONTEND
// Catatan: kode client ditulis tanpa template literal agar aman di dalam String.raw.

function page(title, bodyHtml, script = '', opts = {}) {
  return `<!doctype html><html lang="id"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,maximum-scale=1,viewport-fit=cover">
<title>${title} · JCOFFE POS</title>
${opts.head || ''}
<link rel="manifest" href="/manifest.json"><meta name="theme-color" content="#1c0f0a">
<link rel="icon" href="/icon-192.png"><link rel="apple-touch-icon" href="/icon-192.png">
<meta name="mobile-web-app-capable" content="yes"><meta name="apple-mobile-web-app-capable" content="yes">
<link rel="stylesheet" href="/app.css?v=${CSS_VER}">
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin>
<link href="https://fonts.googleapis.com/css2?family=Plus+Jakarta+Sans:wght@400;500;600;700;800&display=swap" rel="stylesheet">
<style>
body{font-family:'Plus Jakarta Sans',system-ui,sans-serif;-webkit-tap-highlight-color:transparent}
.no-scrollbar::-webkit-scrollbar{display:none}.no-scrollbar{scrollbar-width:none}
input,select,textarea{font-size:16px!important}
.pb-safe{padding-bottom:calc(env(safe-area-inset-bottom) + 8px)}
.coffee-bg{background:radial-gradient(circle at 30% 10%,#7a4a2a 0,#2a160d 45%,#120a06 100%)}
@keyframes pulseRing{0%{box-shadow:0 0 0 0 rgba(220,38,38,.7)}100%{box-shadow:0 0 0 22px rgba(220,38,38,0)}}
.ring-pulse{animation:pulseRing 1s infinite}
@keyframes shake{0%,100%{transform:rotate(0)}25%{transform:rotate(-12deg)}75%{transform:rotate(12deg)}}
.shake{animation:shake .4s infinite;display:inline-block}
#print-area{display:none}
@media print{body>*{display:none!important}#print-area{display:block!important}@page{margin:0}}
</style></head>
<body class="bg-stone-100 text-slate-800 min-h-screen">${bodyHtml}
<div id="print-area"></div>
<script>if('serviceWorker' in navigator){navigator.serviceWorker.register('/sw.js').catch(function(){})}</script>
${script ? '<script>' + COMMON_JS + (opts.print ? PRINT_JS : '') + script + '</script>' : ''}
</body></html>`;
}

const COMMON_JS = String.raw`
var IS_APK=(function(){var ua=/; wv\)/.test(navigator.userAgent);try{var m=location.search.match(/source=apk(?:&v=(\d+))?/);if(m){sessionStorage.setItem('apk','1');sessionStorage.setItem('apkv',m[1]||'1')}return ua||sessionStorage.getItem('apk')==='1'}catch(e){return ua}})();
var APK_V=(function(){try{return +(sessionStorage.getItem('apkv')||0)}catch(e){return 0}})();
var $=function(s,r){return (r||document).querySelector(s)};
var $$=function(s,r){return Array.prototype.slice.call((r||document).querySelectorAll(s))};
function esc(s){return String(s==null?'':s).replace(/[&<>"']/g,function(c){return {'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]})}
function rp(n){return 'Rp '+Math.round(Number(n)||0).toLocaleString('id-ID')}
function fnum(n){return (Math.round((Number(n)||0)*100)/100).toLocaleString('id-ID')}
function dayStr(off){return new Date(Date.now()+8*3600000+(off||0)*86400000).toISOString().slice(0,10)}
function fmtDT(iso){if(!iso)return '-';return new Date(Date.parse(iso)+8*3600000).toISOString().slice(0,16).replace('T',' ')}
function fmtD(iso){if(!iso)return '-';return new Date(Date.parse(iso)+8*3600000).toISOString().slice(0,10)}
function ago(iso){var s=Math.max(0,(Date.now()-Date.parse(iso))/1000);if(s<60)return 'baru saja';if(s<3600)return Math.floor(s/60)+' mnt lalu';if(s<86400)return Math.floor(s/3600)+' jam lalu';return fmtDT(iso)}
async function api(path,method,body){
  var opt={method:method||'GET',credentials:'same-origin',headers:{}};
  if(body!==undefined){opt.headers['content-type']='application/json';opt.body=JSON.stringify(body)}
  var r=await fetch(path,opt);var d={};try{d=await r.json()}catch(e){}
  if(r.status===401){location.href='/';throw new Error(d.error||'Sesi habis')}
  if(r.status===402){location.reload();throw new Error(d.error||'Akses dihentikan')}
  if(!r.ok)throw new Error(d.error||('Error '+r.status));
  return d}
function toast(msg,isErr){var t=document.createElement('div');t.className='fixed left-1/2 -translate-x-1/2 bottom-28 z-[100] px-4 py-3 rounded-xl shadow-xl text-sm font-semibold max-w-[90vw] text-center '+(isErr?'bg-red-600 text-white':'bg-slate-900 text-white');t.textContent=msg;document.body.appendChild(t);setTimeout(function(){t.remove()},3500)}
function openModal(title,bodyHtml,wide){closeModal();var w=document.createElement('div');w.id='modal';w.className='fixed inset-0 z-50 bg-black/50 flex items-end sm:items-center justify-center';
  w.innerHTML='<div class="bg-white w-full '+(wide?'sm:max-w-2xl':'sm:max-w-lg')+' rounded-t-3xl sm:rounded-3xl max-h-[92vh] overflow-y-auto p-5 pb-8"><div class="flex items-center justify-between mb-4"><h3 class="text-lg font-extrabold">'+esc(title)+'</h3><button data-close class="w-9 h-9 rounded-full bg-slate-100 text-xl leading-none">&times;</button></div><div id="mb">'+bodyHtml+'</div></div>';
  w.addEventListener('click',function(e){if(e.target===w||(e.target.hasAttribute&&e.target.hasAttribute('data-close')))closeModal()});
  document.body.appendChild(w);return w.querySelector('#mb')}
function closeModal(){var m=document.getElementById('modal');if(m)m.remove()}
async function guard(btn,fn){if(btn){if(btn.disabled)return;btn.disabled=true;btn.classList.add('opacity-60')}
  try{return await fn()}catch(e){toast(e.message,true)}finally{if(btn){btn.disabled=false;btn.classList.remove('opacity-60')}}}
function field(label,name,val,type,extra){return '<label class="block mb-3"><span class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">'+esc(label)+'</span><input name="'+name+'" type="'+(type||'text')+'" value="'+esc(val==null?'':val)+'" '+(extra||'')+' class="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 bg-white focus:outline-none focus:ring-2 focus:ring-amber-500"></label>'}
function selectField(label,name,opts,val){return '<label class="block mb-3"><span class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">'+esc(label)+'</span><select name="'+name+'" class="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5 bg-white">'+opts.map(function(o){return '<option value="'+esc(o[0])+'" '+(String(o[0])===String(val)?'selected':'')+'>'+esc(o[1])+'</option>'}).join('')+'</select></label>'}
function formData(root){var o={};$$('input,select,textarea',root).forEach(function(el){if(!el.name)return;o[el.name]=el.type==='checkbox'?el.checked:el.value});return o}
var B='px-4 py-2.5 rounded-xl font-bold text-sm active:scale-95 transition ';
var BP=B+'bg-slate-900 text-white',BT=B+'bg-amber-700 text-white',BG=B+'bg-slate-100 text-slate-700',BR=B+'bg-red-50 text-red-600';
function loadScript(src,globalName){return new Promise(function(res,rej){if(window[globalName])return res();var s=document.createElement('script');s.src=src;s.onload=res;s.onerror=function(){rej(new Error('Gagal memuat '+src))};document.head.appendChild(s)})}
function copyText(t,msg){function ok(){toast(msg||'Disalin')}function fb(){var a=document.createElement('textarea');a.value=t;a.style.position='fixed';a.style.opacity='0';document.body.appendChild(a);a.select();try{document.execCommand('copy');ok()}catch(e){prompt('Salin manual:',t)}a.remove()}
  if(navigator.clipboard&&window.isSecureContext)navigator.clipboard.writeText(t).then(ok,fb);else fb()}
function openExternal(url){if(IS_APK){location.href=url+(url.indexOf('?')>=0?'&':'?')+'ext=1'}else{window.open(url,'_blank')}}
function waOpen(url){if(IS_APK)location.href=url;else window.open(url,'_blank')}
function pwModal(force){var b=openModal(force?'Ganti password default':'Ganti password',(force?'<p class="text-sm bg-amber-50 text-amber-800 rounded-xl p-3 mb-3">Kamu masih memakai password sementara. Ganti sekarang demi keamanan.</p>':'')+field('Password lama','old_password','','password')+field('Password baru','new_password','','password')+field('Ulangi password baru','new_password2','','password')+'<button id="pwSave" class="'+BP+' w-full">Simpan</button>');
  $('#pwSave').onclick=function(){guard(this,async function(){var f=formData(b);if(f.new_password!==f.new_password2)throw new Error('Ulangi password tidak sama');await api('/api/password','POST',f);closeModal();toast('Password berhasil diganti')})}}
async function logout(){try{await api('/api/logout','POST',{})}catch(e){}location.href='/'}
var deferredInstall=null;window.addEventListener('beforeinstallprompt',function(e){e.preventDefault();deferredInstall=e});
function installApp(){if(deferredInstall){deferredInstall.prompt();deferredInstall=null}else{location.href='/promo'}}
function qrSvg(text,cell){if(!window.qrcode)return '';var q=qrcode(0,'M');q.addData(text);q.make();return q.createSvgTag(cell||4,8)}
`;

// ---------------------------------------------------------------- modul cetak (struk, order dapur, ringkasan)
const PRINT_JS = String.raw`
var PRN=(function(){var d={mode:IS_APK?'rawbt':'browser',paper:58,copies:1,auto:false,kitchen:false,set:false};try{var s=JSON.parse(localStorage.getItem('jc_prn')||'{}');for(var k in s)d[k]=s[k]}catch(e){}return d})();
function prnSave(){try{localStorage.setItem('jc_prn',JSON.stringify(PRN))}catch(e){}}
var BLE_DEV=null;
function COLS(){return PRN.paper==80?48:32}
function ascii(s){return String(s==null?'':s).normalize('NFKD').replace(/[−–—]/g,'-').replace(/[^\x20-\x7E\n]/g,'')}
function padLR(l,r,w){w=w||COLS();l=ascii(l);r=ascii(r);var sp=w-l.length-r.length;return sp>=1?l+new Array(sp+1).join(' ')+r:l.slice(0,Math.max(0,w-r.length-1))+' '+r}
function center(s,w){w=w||COLS();s=ascii(s).slice(0,w);return new Array(Math.max(0,Math.floor((w-s.length)/2))+1).join(' ')+s}
function wrapT(s,w){w=w||COLS();var o=[],c='';ascii(s).split(' ').forEach(function(wd){if((c+' '+wd).trim().length>w){if(c)o.push(c);c=wd}else c=(c+' '+wd).trim()});if(c)o.push(c);return o}
function rpp(n){return Math.round(Number(n)||0).toLocaleString('id-ID')}
function HR(){return {t:new Array(COLS()+1).join('-')}}
function storeInfo(){return (window.S&&S.me&&S.me.store)||{}}
function receiptLines(t){
  var s=storeInfo(),L=[];
  L.push({t:s.name||'JCOFFE',c:1,b:1,big:1});
  if(s.address)wrapT(s.address).forEach(function(x){L.push({t:x,c:1})});
  if(s.phone&&s.phone!=='-')L.push({t:'Telp '+s.phone,c:1});
  L.push(HR(),{t:padLR(t.code||'',fmtDT(t.created_at))},{t:padLR('Kasir: '+(t.cashier||'-'),t.pay_method||'')});
  if(t.table_name)L.push({t:'Meja: '+t.table_name+(t.customer?' - '+t.customer:'')});
  L.push(HR());
  (t.items||[]).forEach(function(i){wrapT(i.name).forEach(function(x){L.push({t:x})});L.push({t:padLR('  '+i.qty+' x '+rpp(i.price),rpp(i.subtotal||i.price*i.qty))})});
  L.push(HR(),{t:padLR('Subtotal',rpp(t.subtotal))});
  if(t.discount)L.push({t:padLR('Diskon','-'+rpp(t.discount))});
  L.push({t:padLR('TOTAL',rpp(t.total)),b:1,big:PRN.paper==80?1:0});
  L.push({t:padLR('Bayar ('+(t.pay_method||'Tunai')+')',rpp(t.paid))});
  if(t.change_amt)L.push({t:padLR('Kembali',rpp(t.change_amt))});
  if(t.note)wrapT('Catatan: '+t.note).forEach(function(x){L.push({t:x})});
  L.push(HR());wrapT(s.receipt_note||'Terima kasih, datang lagi ya!').forEach(function(x){L.push({t:x,c:1})});
  L.push({t:'JCOFFE POS',c:1});
  return L}
function kitchenLines(o){
  var L=[{t:'ORDER DAPUR / BAR',c:1,b:1,big:1},{t:(o.table_name||'Kasir')+(o.customer?' - '+o.customer:''),c:1,b:1,big:1},{t:fmtDT(o.created_at||new Date().toISOString()),c:1},HR()];
  (o.items||[]).forEach(function(i){L.push({t:i.qty+'x  '+ascii(i.name),b:1,big:1})});
  if(o.note){L.push(HR());wrapT('Catatan: '+o.note).forEach(function(x){L.push({t:x,b:1})})}
  L.push(HR(),{t:'#'+(o.id||'')+' '+(o.code||''),c:1});return L}
function summaryLines(d){
  var s=d.summary,L=[{t:storeInfo().name||'JCOFFE',c:1,b:1,big:1},{t:'RINGKASAN PENJUALAN',c:1,b:1},{t:d.from+' s/d '+d.to,c:1},HR(),
    {t:padLR('Transaksi',String(s.n))},{t:padLR('Omzet',rpp(s.omzet)),b:1},{t:padLR('Diskon',rpp(s.disc))},{t:padLR('HPP',rpp(s.hpp))},{t:padLR('Laba kotor',rpp(s.omzet-s.hpp)),b:1},HR(),{t:'Metode bayar',b:1}];
  d.methods.forEach(function(m){L.push({t:padLR(m.m+' ('+m.n+')',rpp(m.omzet))})});
  L.push(HR(),{t:'Kasir',b:1});d.cashiers.forEach(function(c){L.push({t:padLR(c.c+' ('+c.n+')',rpp(c.omzet))})});
  L.push(HR(),{t:'Menu terlaris',b:1});d.top.slice(0,15).forEach(function(m){L.push({t:padLR(m.name,m.qty+'x')})});
  L.push(HR(),{t:'Dicetak '+fmtDT(new Date().toISOString()),c:1});return L}
function testLines(){return receiptLines({code:'TES-PRINT',created_at:new Date().toISOString(),cashier:'Kasir',pay_method:'Tunai',items:[{name:'Kopi Susu Gula Aren',qty:2,price:15000,subtotal:30000},{name:'Pisang Goreng',qty:1,price:10000,subtotal:10000}],subtotal:40000,discount:0,total:40000,paid:50000,change_amt:10000})}
function escpos(lines){var b=[0x1b,0x40,0x1b,0x74,0x00];lines.forEach(function(l){b.push(0x1b,0x61,l.c?1:0,0x1b,0x45,l.b?1:0,0x1d,0x21,l.big?0x11:0x00);var t=l.c&&!l.big?ascii(l.t).trim():ascii(l.t);for(var i=0;i<t.length;i++)b.push(t.charCodeAt(i)&0xff);b.push(0x0a)});b.push(0x1b,0x61,0,0x1d,0x21,0,0x1b,0x64,4,0x1d,0x56,0x42,0x00);return new Uint8Array(b)}
function u8b64(u){var s='';for(var i=0;i<u.length;i+=8192)s+=String.fromCharCode.apply(null,u.subarray(i,i+8192));return btoa(s)}
function copiesOf(u){if(PRN.copies<=1)return u;var o=new Uint8Array(u.length*PRN.copies);for(var i=0;i<PRN.copies;i++)o.set(u,i*u.length);return o}
function linesText(L){return L.map(function(l){return l.c?center(l.t):ascii(l.t)}).join('\n')}
function linesHtml(L,paper){var w=paper==80?'72mm':'48mm';return '<div style="width:'+w+';margin:0 auto;font-family:monospace;font-size:'+(paper==80?'12px':'11px')+';line-height:1.35;color:#000;padding:4mm 0">'+L.map(function(l){return '<div style="white-space:pre;text-align:'+(l.c?'center':'left')+';font-weight:'+(l.b?'700':'400')+';font-size:'+(l.big?'1.35em':'1em')+'">'+esc(l.c?ascii(l.t).trim():ascii(l.t))+'</div>'}).join('')+'</div>'}
function browserPrint(L,paper){var a=$('#print-area');a.innerHTML='<style>@page{size:'+(paper==80?'80mm':'58mm')+' auto;margin:0}</style>'+linesHtml(L,paper);setTimeout(function(){window.print()},60)}
function a4Html(t){var s=storeInfo();return '<style>@page{size:A4;margin:14mm}</style><div style="font-family:Arial,sans-serif;color:#111;font-size:13px"><div style="display:flex;justify-content:space-between;border-bottom:3px solid #3b2316;padding-bottom:10px;margin-bottom:14px"><div><div style="font-size:22px;font-weight:800">'+esc(s.name||'')+'</div><div>'+esc(s.address||'')+'</div><div>'+esc(s.phone&&s.phone!=='-'?'Telp '+s.phone:'')+'</div></div><div style="text-align:right"><div style="font-size:20px;font-weight:800">NOTA</div><div>'+esc(t.code)+'</div><div>'+fmtDT(t.created_at)+'</div><div>Kasir: '+esc(t.cashier||'-')+'</div></div></div><table style="width:100%;border-collapse:collapse"><thead><tr style="background:#f3ece6"><th style="text-align:left;padding:6px">Item</th><th style="padding:6px">Qty</th><th style="text-align:right;padding:6px">Harga</th><th style="text-align:right;padding:6px">Subtotal</th></tr></thead><tbody>'+(t.items||[]).map(function(i){return '<tr style="border-bottom:1px solid #eee"><td style="padding:6px">'+esc(i.name)+'</td><td style="text-align:center">'+i.qty+'</td><td style="text-align:right">'+rp(i.price)+'</td><td style="text-align:right;padding:6px">'+rp(i.subtotal||i.price*i.qty)+'</td></tr>'}).join('')+'</tbody></table><div style="margin-left:auto;width:260px;margin-top:12px"><div style="display:flex;justify-content:space-between"><span>Subtotal</span><b>'+rp(t.subtotal)+'</b></div>'+(t.discount?'<div style="display:flex;justify-content:space-between"><span>Diskon</span><b>-'+rp(t.discount)+'</b></div>':'')+'<div style="display:flex;justify-content:space-between;font-size:17px;border-top:2px solid #111;margin-top:6px;padding-top:6px"><span>TOTAL</span><b>'+rp(t.total)+'</b></div><div style="display:flex;justify-content:space-between"><span>Bayar ('+esc(t.pay_method)+')</span><b>'+rp(t.paid)+'</b></div>'+(t.change_amt?'<div style="display:flex;justify-content:space-between"><span>Kembali</span><b>'+rp(t.change_amt)+'</b></div>':'')+'</div><p style="margin-top:30px;text-align:center;color:#555">'+esc(s.receipt_note||'Terima kasih')+'</p></div>'}
async function bleConnect(){
  if(!navigator.bluetooth)throw new Error('Bluetooth langsung hanya bisa di Google Chrome (bukan di dalam APK). Di APK pakai mode RawBT.');
  var dev=await navigator.bluetooth.requestDevice({acceptAllDevices:true,optionalServices:['000018f0-0000-1000-8000-00805f9b34fb','e7810a71-73ae-499d-8c15-faa9aef0c3f2','49535343-fe7d-4ae5-8fa9-9fafd205e455','0000ff00-0000-1000-8000-00805f9b34fb','0000ffe0-0000-1000-8000-00805f9b34fb']});
  var srv=await dev.gatt.connect();var svcs=await srv.getPrimaryServices();var ch=null;
  for(var i=0;i<svcs.length&&!ch;i++){var cs=await svcs[i].getCharacteristics();for(var j=0;j<cs.length;j++){if(cs[j].properties.write||cs[j].properties.writeWithoutResponse){ch=cs[j];break}}}
  if(!ch)throw new Error('Printer tidak punya jalur tulis BLE. Pakai mode RawBT.');
  BLE_DEV={name:dev.name||'Printer BLE',ch:ch};PRN.bleName=BLE_DEV.name;prnSave();return BLE_DEV}
async function bleWrite(u8){if(!BLE_DEV)await bleConnect();for(var i=0;i<u8.length;i+=180){var part=u8.slice(i,i+180);if(BLE_DEV.ch.properties.writeWithoutResponse)await BLE_DEV.ch.writeValueWithoutResponse(part);else await BLE_DEV.ch.writeValue(part);await new Promise(function(r){setTimeout(r,25)})}}
function rawbtSend(u8){var url='rawbt:base64,'+u8b64(u8);if(IS_APK){location.href=url}else{var a=document.createElement('a');a.href=url;document.body.appendChild(a);a.click();a.remove()}}
async function printLines(L,how,opt){
  how=how||PRN.mode;opt=opt||{};
  try{
    if(how==='text'){var txt=linesText(L);if(navigator.share&&!IS_APK){try{await navigator.share({text:txt});return}catch(e){}}waOpen('https://wa.me/?text='+encodeURIComponent(txt));return}
    if(how==='browser'||how==='a4'){
      if(IS_APK){if(opt.trxId){var d=await api('/api/receipt-link/'+opt.trxId);openExternal(d.url+'?print='+(how==='a4'?'a4':PRN.paper));return}throw new Error('Di aplikasi Android, cetak ini lewat printer Bluetooth (mode RawBT). Atur di Lainnya → Printer.')}
      if(how==='a4'&&opt.trx){var a=$('#print-area');a.innerHTML=a4Html(opt.trx);setTimeout(function(){window.print()},60);return}
      browserPrint(L,PRN.paper);return}
    var data=copiesOf(escpos(L));
    if(how==='ble'){toast('Mencetak…');await bleWrite(data);toast('Tercetak ✓');return}
    rawbtSend(data)
  }catch(e){toast(e.message||'Gagal mencetak',true)}}
function printTrx(t,how){if(PRN.auto===undefined)PRN.auto=false;return printLines(receiptLines(t),how,{trxId:t.id,trx:t})}
function printKitchen(o,how){return printLines(kitchenLines(o),how)}
var PRN_MODES=[['rawbt','🧾','Thermal Bluetooth (RawBT)','Semua printer Bluetooth/USB · paling stabil di HP'],['ble','📡','Thermal BLE langsung','Hanya di Google Chrome, tanpa aplikasi tambahan'],['browser','🖨️','Printer PC / thermal USB','Dialog cetak browser (58/80 mm)'],['a4','📄','Nota A4','Printer tinta / laser'],['text','💬','Kirim teks / WhatsApp','Tanpa printer']];
function printMenu(t,isKitchen){
  var b=openModal('🖨️ Cetak '+(isKitchen?'order dapur':'struk'),'<div class="grid grid-cols-1 gap-2 mb-3">'+PRN_MODES.filter(function(m){return !(isKitchen&&m[0]==='a4')}).map(function(m){return '<button data-h="'+m[0]+'" class="text-left rounded-2xl border-2 p-3 flex items-center gap-3 '+(PRN.mode===m[0]?'border-amber-600 bg-amber-50':'border-slate-200')+'"><span class="text-2xl">'+m[1]+'</span><span><b class="block">'+m[2]+'</b><small class="text-slate-500">'+m[3]+'</small></span></button>'}).join('')+'</div><label class="flex items-center gap-2 text-sm font-semibold mb-3"><input type="checkbox" id="pdef" class="w-5 h-5" checked> Jadikan printer utama (langsung cetak berikutnya)</label><button id="pset" class="'+BG+' w-full">⚙️ Pengaturan printer & tes</button>');
  $$('[data-h]',b).forEach(function(x){x.onclick=function(){var h=x.dataset.h;if($('#pdef',b).checked&&h!=='text'){PRN.mode=h;PRN.set=true;prnSave()}closeModal();if(isKitchen)printKitchen(t,h);else printTrx(t,h)}});
  $('#pset',b).onclick=function(){closeModal();if(window.go)go('printer')}}
function quickPrint(t,isKitchen){if(!PRN.set)return printMenu(t,isKitchen);if(isKitchen)printKitchen(t);else printTrx(t)}
`;

// ---------------------------------------------------------------- login & daftar
const AUTH_BG = `<div class="fixed inset-0 -z-10 coffee-bg"><div class="absolute -top-24 -left-24 w-96 h-96 bg-amber-500/30 rounded-full blur-3xl"></div><div class="absolute bottom-0 right-0 w-96 h-96 bg-orange-700/30 rounded-full blur-3xl"></div></div>`;
const LOGO = `<div class="mx-auto w-28 h-28 mb-4 drop-shadow-xl"><img src="/logo.png" class="w-full h-full" alt="JCOFFE"></div>`;

const LOGIN_HTML = page('Login', `${AUTH_BG}
<div class="min-h-screen flex items-center justify-center p-5">
 <form id="f" class="w-full max-w-sm bg-white/95 backdrop-blur rounded-[2rem] shadow-2xl px-7 py-8 border-t-4 border-amber-600">
  ${LOGO}
  <h1 class="text-3xl font-extrabold text-center text-slate-900 tracking-tight">Portal Login</h1>
  <p class="text-center text-xs font-bold tracking-[0.25em] text-amber-800 mt-1 mb-6">JCOFFE · POS SYSTEM</p>
  <div id="err" class="hidden mb-4 bg-red-50 border border-red-200 text-red-600 font-bold text-center rounded-2xl py-3 px-3"></div>
  <label class="block text-xs font-bold tracking-widest text-slate-500 mb-1">USERNAME / ID</label>
  <input name="username" autocomplete="username" autocapitalize="none" required class="w-full border border-slate-200 rounded-2xl px-4 py-3.5 mb-4 focus:outline-none focus:ring-2 focus:ring-amber-500">
  <label class="block text-xs font-bold tracking-widest text-slate-500 mb-1">PASSWORD</label>
  <div class="relative mb-6"><input id="pw" name="password" type="password" autocomplete="current-password" required class="w-full border border-slate-200 rounded-2xl px-4 py-3.5 pr-12 focus:outline-none focus:ring-2 focus:ring-amber-500">
   <button type="button" id="eye" class="absolute right-3 top-1/2 -translate-y-1/2 text-xl opacity-60">👁️</button></div>
  <button id="btn" class="w-full bg-slate-900 text-white rounded-2xl py-4 font-extrabold tracking-widest">MASUK SISTEM</button>
  <div class="flex items-center gap-3 my-4 text-xs font-bold text-slate-400"><div class="flex-1 h-px bg-slate-200"></div>ATAU<div class="flex-1 h-px bg-slate-200"></div></div>
  <button type="button" id="demo" class="w-full bg-amber-400 text-slate-900 rounded-2xl py-3.5 font-extrabold tracking-wider">🎮 COBA TOKO DEMO</button>
  <p class="text-center text-xs text-slate-400 mt-1.5">Langsung masuk dengan data contoh, tanpa daftar</p>
  <p class="text-center text-sm text-slate-500 mt-5 font-semibold">Baru di JCOFFE? <a href="/daftar" class="text-amber-700 font-extrabold tracking-wider">DAFTAR</a></p>
  <p class="text-center text-xs text-slate-400 mt-1">Gratis trial 14 hari · <a id="dl" href="/promo" class="underline">Unduh aplikasi Android</a></p>
 </form>
</div>`, String.raw`
if(IS_APK)$('#dl').parentNode.innerHTML='Gratis trial 14 hari';
$('#eye').onclick=function(){var p=$('#pw');p.type=p.type==='password'?'text':'password'};
$('#demo').onclick=function(){var b=this;guard(b,async function(){b.textContent='Menyiapkan toko demo…';try{var d=await api('/api/demo','POST',{});location.href=d.redirect}catch(err){b.textContent='🎮 COBA TOKO DEMO';$('#err').textContent=err.message;$('#err').classList.remove('hidden')}})};
$('#f').addEventListener('submit',function(e){e.preventDefault();var btn=$('#btn');guard(btn,async function(){
  $('#err').classList.add('hidden');
  try{var d=await api('/api/login','POST',formData($('#f')));location.href=d.redirect}
  catch(err){$('#err').textContent=err.message;$('#err').classList.remove('hidden')}})});
`);

const REGISTER_HTML = page('Daftar', `${AUTH_BG}
<div class="min-h-screen flex items-center justify-center p-5">
 <form id="f" class="w-full max-w-sm bg-white/95 rounded-[2rem] shadow-2xl px-7 py-8 border-t-4 border-amber-600">
  ${LOGO}
  <h1 class="text-2xl font-extrabold text-center text-slate-900">Daftar Toko Baru</h1>
  <p class="text-center text-sm text-amber-800 font-bold mt-1 mb-5">🎁 Gratis trial 14 hari, tanpa kartu kredit</p>
  <div id="err" class="hidden mb-4 bg-red-50 border border-red-200 text-red-600 font-bold text-center rounded-2xl py-3 px-3 text-sm"></div>
  <div id="fields"></div>
  <button id="btn" class="w-full bg-amber-700 text-white rounded-2xl py-4 font-extrabold tracking-widest mt-2">MULAI TRIAL</button>
  <p class="text-center text-sm text-slate-500 mt-5 font-semibold">Sudah punya akun? <a href="/" class="text-amber-700 font-extrabold">MASUK</a></p>
 </form>
</div>`, String.raw`
$('#fields').innerHTML=field('Nama toko / usaha','store_name','','text','required placeholder="JCOFFE Cabang 1"')+field('Nama pemilik','owner_name','','text','required')+field('No. WhatsApp','phone','','tel','required placeholder="08xxxxxxxxxx"')+field('Username (untuk login)','username','','text','required autocapitalize="none" placeholder="huruf kecil tanpa spasi"')+field('Password (min 6)','password','','password','required')+'<details id="snd" class="mb-3 bg-amber-50 rounded-2xl px-3 py-2"><summary class="text-sm font-bold text-amber-800 cursor-pointer">🔑 Punya serial number lisensi? (opsional)</summary><div class="pt-2">'+field('Serial number','sn','','text','autocapitalize="characters" autocomplete="off" placeholder="JCF-XXXX-XXXX-XXXX"')+'</div></details>';
(function(){var q=new URLSearchParams(location.search).get('sn');if(q){$('[name=sn]').value=q;$('#snd').open=true}})();
$('#f').addEventListener('submit',function(e){e.preventDefault();guard($('#btn'),async function(){
  $('#err').classList.add('hidden');
  try{var d=await api('/api/register','POST',formData($('#f')));location.href=d.redirect}
  catch(err){$('#err').textContent=err.message;$('#err').classList.remove('hidden');window.scrollTo(0,0)}})});
`);

// ---------------------------------------------------------------- APP (owner, om, admin, spv, kasir)
const APP_HTML = page('Kasir', `<div id="root"><div class="min-h-screen flex items-center justify-center text-slate-400">Memuat…</div></div>`, String.raw`
var S={me:null,menu:[],stock:[],promos:[],cart:{},orderId:null,tab:'kasir',cat:'Semua',q:'',loaded:false};
function can(p){return S.me.perms.indexOf(p)>=0}
function isOwner(){return S.me.user.role==='owner'}
function isMgr(){return ['owner','om','admin'].indexOf(S.me.user.role)>=0}
function waAdmin(text){return 'https://wa.me/'+S.me.admin_wa+'?text='+encodeURIComponent(text)}
function licenseModal(prefill){
  if(S.me.access.label==='demo'){toast('Daftar toko dulu untuk aktivasi lisensi');return}
  if(!isMgr()){toast('Minta owner/admin untuk aktivasi lisensi');return}
  var a=S.me.access,lim=S.me.limited;
  var st=lim?'<span class="text-red-600 font-extrabold">Masa aktif habis</span> — hanya transaksi yang aktif':a.label==='trial'?'Trial gratis, sisa <b>'+a.daysLeft+' hari</b>':'Lisensi aktif, sisa <b>'+a.daysLeft+' hari</b>';
  var b=openModal('🔑 Lisensi JCOFFE','<div class="bg-slate-50 rounded-2xl p-3 text-sm mb-4">'+st+(a.end?'<div class="text-xs text-slate-500 mt-1">Berakhir '+fmtD(new Date(a.end).toISOString())+'</div>':'')+'</div>'+
   '<label class="block mb-2"><span class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Serial number dari Lynk.id</span><input id="sn" value="'+esc(prefill||'')+'" autocapitalize="characters" autocomplete="off" spellcheck="false" placeholder="JCF-XXXX-XXXX-XXXX" class="mt-1 w-full border-2 border-amber-300 rounded-xl px-3 py-3 font-mono text-lg tracking-wider uppercase text-center"></label>'+
   '<p class="text-xs text-slate-500 mb-3">Masa lisensi ditambahkan ke sisa trial/langganan, tidak ada hari yang hangus.</p>'+
   '<button id="act" class="'+BP+' w-full mb-4">Aktifkan lisensi</button>'+
   '<div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Belum punya serial number?</div>'+
   (S.me.lynk_url?'<button id="buy" class="w-full bg-[#1c0f0a] text-amber-300 rounded-xl py-3 font-extrabold mb-2">🛒 Beli lisensi 3 bulan</button><button id="klm" class="w-full bg-white border rounded-xl py-2.5 font-bold text-sm mb-2">📩 Sudah beli? Ambil SN di sini</button>':'')+
   '<button id="ask" class="w-full bg-green-600 text-white rounded-xl py-3 font-bold">💬 Chat Head Admin'+(a.label==='trial'&&!lim?' (minta perpanjang trial)':'')+'</button><div id="lh" class="mt-4"></div>');
  var inp=$('#sn',b);
  inp.oninput=function(){var v=this.value.toUpperCase().replace(/[^A-Z0-9]/g,'');if(v.indexOf('JCF')===0)v=v.slice(3);v=v.slice(0,12);this.value=v?'JCF-'+v.match(/.{1,4}/g).join('-'):''};
  if(prefill)inp.oninput.call(inp);
  $('#act',b).onclick=function(){if(inp.value.replace(/[^A-Z0-9]/g,'').length<15){toast('Lengkapi serial number',true);inp.focus();return}
    guard(this,async function(){var d=await api('/api/license/activate','POST',{code:inp.value});closeModal();S.me=await api('/api/me');renderShell();go(S.tab||'kasir');
     openModal('🎉 Lisensi aktif','<div class="text-center"><div class="text-6xl mb-2">✅</div><p class="font-extrabold text-lg">'+esc(d.note)+'</p><p class="text-sm text-slate-500 mt-2">Semua fitur JCOFFE sudah terbuka. Terima kasih!</p></div>')})};
  if($('#buy',b))$('#buy',b).onclick=function(){openExternal(S.me.lynk_url)};
  if($('#klm',b))$('#klm',b).onclick=function(){openExternal(location.origin+'/klaim')};
  $('#ask',b).onclick=askExtend;
  api('/api/license').then(function(d){if(d.history.length)$('#lh',b).innerHTML='<div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Riwayat aktivasi</div>'+d.history.map(function(h){return '<div class="flex justify-between text-xs py-1.5 border-b last:border-0"><span class="font-mono">'+esc(h.code)+'</span><span class="text-slate-500">'+h.days+' hr · '+fmtD(h.used_at)+'</span></div>'}).join('')}).catch(function(){});
}
function askExtend(){waOpen(waAdmin('Halo Head Admin JCOFFE, saya ingin memperpanjang masa '+(S.me.access.label==='trial'?'trial':'langganan')+' untuk toko "'+S.me.store.name+'" (username: '+S.me.user.username+'). Mohon dibantu, terima kasih.'))}

async function init(){
  try{S.me=await api('/api/me')}catch(e){return}
  var a=S.me.access;
  if(!a.ok&&!S.me.limited){renderExpired();return}
  renderShell();
  if(S.me.user.must_change)setTimeout(function(){pwModal(true)},400);
  go(can('kasir')?'kasir':can('pesanan')?'pesanan':'trx');
  if(can('pesanan'))startOrderWatch();
  checkUpdate();
  var qs=new URLSearchParams(location.search);
  if(qs.get('sn_ok')){openModal('🎉 Lisensi aktif','<div class="text-center"><div class="text-6xl mb-2">✅</div><p class="font-extrabold">Toko kamu sudah aktif sampai '+fmtD(new Date(S.me.access.end).toISOString())+'.</p></div>')}
  else if(qs.get('snerr')){toast(qs.get('snerr'),true);setTimeout(function(){licenseModal()},300)}
  else if(qs.get('sn'))setTimeout(function(){licenseModal(qs.get('sn'))},300);
  if(qs.toString())history.replaceState(null,'','/app');
}

function renderExpired(){
  var a=S.me.access;
  $('#root').innerHTML='<div class="min-h-screen flex items-center justify-center p-6 coffee-bg"><div class="bg-white rounded-3xl p-8 max-w-sm w-full text-center shadow-2xl">'+
  '<div class="text-5xl mb-3">'+(a.label==='diblokir'?'🔒':'⏰')+'</div>'+
  '<h1 class="text-2xl font-extrabold mb-2">'+(a.label==='diblokir'?'Akun toko diblokir':'Masa demo telah habis')+'</h1>'+
  '<p class="text-slate-500 mb-4">Toko <b>'+esc(S.me.store.name)+'</b>. Hubungi Head Admin untuk bantuan.</p>'+
  '<a href="'+esc(waAdmin('Halo Head Admin JCOFFE, toko "'+S.me.store.name+'" ('+S.me.user.username+') tidak bisa diakses. Mohon dibantu.'))+'" class="block bg-green-600 text-white rounded-2xl py-3.5 font-bold mb-3">💬 Chat Head Admin via WhatsApp</a>'+
  '<button onclick="logout()" class="'+BG+' w-full">Keluar</button></div></div>';
}

function navItems(){var n=[];if(can('kasir'))n.push(['kasir','Kasir','🛒']);if(can('pesanan'))n.push(['pesanan','Pesanan','🛎️']);n.push(['trx','Transaksi','🧾']);if(can('laporan'))n.push(['laporan','Laporan','📊']);if(can('menu'))n.push(['menu','Menu','☕']);if(can('stok')||can('stok_adjust'))n.push(['stok','Stok','📦']);n.push(['lainnya','Lainnya','⚙️']);return n}

function renderShell(){
  var a=S.me.access,lim=S.me.limited;
  var badge=a.label==='demo'?'<span class="text-[11px] font-extrabold bg-amber-400 text-slate-900 rounded-full px-2.5 py-1">DEMO</span>':lim?'<button id="bdg" class="text-[11px] font-extrabold bg-red-500 text-white rounded-full px-2.5 py-1">Habis · Aktivasi ⟶</button>':a.label==='trial'?'<button id="bdg" class="text-[11px] font-bold bg-amber-400 text-slate-900 rounded-full px-2.5 py-1">Trial '+a.daysLeft+' hari ⟶</button>':'<button id="bdg" class="text-[11px] font-bold bg-emerald-500 text-white rounded-full px-2.5 py-1">Aktif '+a.daysLeft+' hari</button>';
  $('#root').innerHTML='<header class="sticky top-0 z-30 bg-[#1c0f0a] text-white px-4 py-3 flex items-center gap-3 shadow">'+
    '<img src="/icon-192.png" class="w-9 h-9 rounded-xl"><div class="flex-1 min-w-0"><div class="font-extrabold truncate">'+esc(S.me.store.name)+'</div><div class="text-[11px] text-amber-200/70 truncate">'+esc(S.me.user.name||S.me.user.username)+' · '+esc(S.me.user.role_label)+'</div></div>'+badge+'</header>'+
    (a.label==='demo'?'<div class="bg-amber-100 text-amber-900 text-sm px-4 py-2.5 flex items-center gap-2"><span class="flex-1">🎮 <b>Mode demo</b> — data contoh, terhapus otomatis dalam 24 jam.</span><a href="/daftar" class="shrink-0 bg-slate-900 text-white font-bold text-xs rounded-lg px-3 py-2">Daftar gratis</a></div>':'')+
    (lim?'<div class="bg-red-600 text-white text-sm px-4 py-2.5 flex items-center gap-2"><span class="flex-1">⏰ <b>Masa aktif habis.</b> Kamu tetap bisa bertransaksi, fitur lain terkunci.</span><button id="ext2" class="shrink-0 bg-white text-red-700 font-bold text-xs rounded-lg px-3 py-2">🔑 Aktivasi</button></div>':'')+
    (!lim&&S.me.access.label==='trial'&&isMgr()?'<div class="bg-amber-100 text-amber-900 text-sm px-4 py-2 flex items-center gap-2"><span class="flex-1">🎁 Trial gratis sisa <b>'+S.me.access.daysLeft+' hari</b>. Sudah beli lisensi di Lynk.id?</span><button id="ext3" class="shrink-0 bg-[#1c0f0a] text-amber-300 font-bold text-xs rounded-lg px-3 py-2">🔑 Masukkan SN</button></div>':'')+
    '<div id="sndBar" class="hidden bg-slate-800 text-amber-200 text-xs px-4 py-2 text-center">🔔 Ketuk di mana saja untuk mengaktifkan <b>suara notifikasi pesanan</b></div>'+
    '<div id="updBar"></div>'+
    '<main id="view" class="max-w-6xl mx-auto p-4 pb-40"></main>'+
    '<button id="chatFab" title="Chat Head Admin" class="fixed right-4 bottom-24 z-30 w-14 h-14 rounded-full bg-green-600 text-white text-2xl shadow-xl flex items-center justify-center">💬</button>'+
    '<nav class="fixed bottom-0 inset-x-0 z-30 bg-white border-t border-slate-200 pb-safe"><div class="max-w-2xl mx-auto flex">'+
    navItems().map(function(n){return '<button data-tab="'+n[0]+'" class="nav relative flex-1 pt-2 pb-1 flex flex-col items-center text-[10px] font-bold text-slate-400"><span class="text-xl leading-6">'+n[2]+'</span>'+n[1]+(n[0]==='pesanan'?'<span id="ordBadge" class="hidden absolute top-1 right-1/4 bg-red-600 text-white text-[10px] font-extrabold rounded-full min-w-[18px] h-[18px] px-1 flex items-center justify-center"></span>':'')+'</button>'}).join('')+
    '</div></nav>';
  $$('.nav').forEach(function(b){b.onclick=function(){go(b.dataset.tab)}});
  if($('#bdg'))$('#bdg').onclick=function(){licenseModal()};
  if($('#ext2'))$('#ext2').onclick=function(){licenseModal()};
  if($('#ext3'))$('#ext3').onclick=function(){licenseModal()};
  $('#chatFab').onclick=supportModal;
}

var VIEWS={};
function go(tab){
  S.tab=tab;
  var sub={promo:1,users:1,profil:1,telegram:1,meja:1,roles:1,printer:1};
  $$('.nav').forEach(function(b){var on=b.dataset.tab===tab||(b.dataset.tab==='lainnya'&&sub[tab]);b.classList.toggle('text-amber-700',!!on);b.classList.toggle('text-slate-400',!on)});
  window.scrollTo(0,0);
  if(tab==='pesanan')stopAlarm();
  var v=$('#view');v.innerHTML='<div class="text-center text-slate-400 py-10">Memuat…</div>';
  Promise.resolve(VIEWS[tab](v)).catch(function(e){v.innerHTML='<div class="bg-red-50 text-red-600 rounded-2xl p-4">'+esc(e.message)+'</div>'});
}
function backBtn(){return '<button onclick="go(\'lainnya\')" class="mb-3 text-sm font-bold text-slate-500">← Kembali</button>'}

// ---------------- suara & notifikasi pesanan QR
var AC=null,alarmTimer=null,alarmStop=null,lastOrderId=null;
function audioUnlock(){try{if(!AC)AC=new (window.AudioContext||window.webkitAudioContext)();if(AC.state==='suspended')AC.resume()}catch(e){}setTimeout(sndBar,200)}
document.addEventListener('pointerdown',audioUnlock,true);
function sndBar(){var b=$('#sndBar');if(!b)return;b.classList.toggle('hidden',!(can('pesanan')&&(!AC||AC.state!=='running')))}
function beep(t0,f,d){var o=AC.createOscillator(),o2=AC.createOscillator(),g=AC.createGain();o.type='square';o2.type='sawtooth';o.frequency.setValueAtTime(f,t0);o2.frequency.setValueAtTime(f*1.5,t0);g.gain.setValueAtTime(1,t0);g.gain.setValueAtTime(0.0001,t0+d);o.connect(g);o2.connect(g);g.connect(AC.destination);o.start(t0);o2.start(t0);o.stop(t0+d+0.03);o2.stop(t0+d+0.03)}
function alarmOnce(){if(!AC)return;try{if(AC.state==='suspended')AC.resume();var t=AC.currentTime+0.03;for(var i=0;i<8;i++)beep(t+i*0.22,i%2?1900:1400,0.18)}catch(e){}if(navigator.vibrate)navigator.vibrate([400,150,400,150,400])}
function startAlarm(info){
  stopAlarm();alarmOnce();alarmTimer=setInterval(alarmOnce,2200);alarmStop=setTimeout(stopAlarm,180000);
  try{if(window.speechSynthesis&&info){var u=new SpeechSynthesisUtterance('Pesanan baru, '+(info.table_name||''));u.lang='id-ID';u.volume=1;speechSynthesis.speak(u)}}catch(e){}
  var ov=document.createElement('div');ov.id='alarmOv';ov.className='fixed inset-0 z-[90] bg-red-700/95 text-white flex flex-col items-center justify-center p-6 text-center';
  ov.innerHTML='<div class="text-7xl mb-4 shake">🛎️</div><div class="text-3xl font-extrabold">PESANAN BARU!</div><div class="text-xl mt-2 font-bold">'+esc(info?info.table_name:'')+(info&&info.customer?' · '+esc(info.customer):'')+'</div>'+(info?'<div class="text-lg mt-1">'+rp(info.total)+'</div>':'')+'<button id="ovGo" class="mt-8 bg-white text-red-700 font-extrabold rounded-2xl px-8 py-4 text-lg ring-pulse">LIHAT PESANAN</button><button id="ovMute" class="mt-4 text-white/80 underline">Matikan suara</button>';
  document.body.appendChild(ov);$('#ovGo').onclick=function(){stopAlarm();go('pesanan')};$('#ovMute').onclick=stopAlarm}
function stopAlarm(){if(alarmTimer)clearInterval(alarmTimer);if(alarmStop)clearTimeout(alarmStop);alarmTimer=null;var o=$('#alarmOv');if(o)o.remove();try{if(window.speechSynthesis)speechSynthesis.cancel()}catch(e){}}
async function pollOrders(){try{var r=await fetch('/api/orders/poll',{credentials:'same-origin'});if(!r.ok)return;var d=await r.json();var bd=$('#ordBadge');if(bd){bd.textContent=d.pending;bd.classList.toggle('hidden',!d.pending);bd.classList.toggle('flex',!!d.pending)}
  if(lastOrderId===null){lastOrderId=d.max_id;if(d.pending>0&&S.tab!=='pesanan')startAlarm(d.latest);return}
  if(d.max_id>lastOrderId){lastOrderId=d.max_id;startAlarm(d.latest);if(S.tab==='pesanan')VIEWS.pesanan($('#view'))}}catch(e){}}
function startOrderWatch(){sndBar();pollOrders();setInterval(pollOrders,6000)}

// ---------------- update aplikasi (APK)
function checkUpdate(){if(!IS_APK||!S.me.apk)return;var cur=APK_V||1;if(cur>=S.me.apk.version)return;
  $('#updBar').innerHTML='<div class="bg-blue-600 text-white text-sm px-4 py-2.5 flex items-center gap-2"><span class="flex-1">⬆️ <b>Versi baru aplikasi tersedia</b> (v'+S.me.apk.version+')</span><button id="updBtn" class="shrink-0 bg-white text-blue-700 font-bold text-xs rounded-lg px-3 py-2">Update</button></div>';
  $('#updBtn').onclick=updateModal}
function updateModal(){var a=S.me.apk,cur=IS_APK?(APK_V||1):null;openModal('⬆️ Update aplikasi','<div class="text-center mb-4"><img src="/logo.png" class="w-20 h-20 mx-auto mb-2"><div class="font-extrabold text-lg">JCOFFE POS v'+a.version+'</div>'+(cur?'<div class="text-sm text-slate-500">Versi terpasang: v'+cur+'</div>':'')+'</div><p class="text-sm bg-slate-50 rounded-xl p-3 mb-4">'+esc(a.notes)+'</p><ol class="text-sm text-slate-600 list-decimal pl-5 mb-4 space-y-1"><li>Tap <b>Unduh APK</b> — file terunduh lewat browser.</li><li>Buka file <b>JCOFFE-POS.apk</b> → <b>Instal / Perbarui</b>.</li><li>Data & akun tetap aman (tersimpan di server).</li></ol><a id="updGo" href="'+esc(a.url)+'" class="block text-center '+BT+' py-3.5">⬇️ Unduh APK v'+a.version+'</a>');
  $('#updGo').onclick=function(e){e.preventDefault();waOpen(a.url)}}

// ---------------- chat / keluhan ke Head Admin
function supportModal(){
  var b=openModal('💬 Chat Head Admin','<p class="text-sm text-slate-500 mb-3">Sampaikan keluhan, saran, atau permintaan. Pesan dicatat dan langsung dibuka di WhatsApp Head Admin.</p>'+
   selectField('Kategori','category',[['Keluhan','Keluhan'],['Bantuan teknis','Bantuan teknis'],['Perpanjang trial / langganan','Perpanjang trial / langganan'],['Saran fitur','Saran fitur'],['Lainnya','Lainnya']],S.me.limited||S.me.access.label==='trial'?'Perpanjang trial / langganan':'Keluhan')+
   '<label class="block mb-3"><span class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Pesan</span><textarea name="message" rows="4" class="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5" placeholder="Tulis pesanmu…"></textarea></label>'+
   '<button id="sup" class="'+B+' bg-green-600 text-white w-full py-3.5">Kirim ke WhatsApp Head Admin</button><a id="wadirect" href="#" class="block text-center text-sm text-green-700 font-bold mt-3">atau langsung chat WA tanpa formulir →</a>');
  $('#sup').onclick=function(){guard(this,async function(){var d=await api('/api/support','POST',formData(b));closeModal();toast('Pesan tercatat, membuka WhatsApp…');waOpen(d.wa_link)})};
  $('#wadirect').onclick=function(e){e.preventDefault();waOpen(waAdmin('Halo Head Admin JCOFFE, saya dari toko "'+S.me.store.name+'".'))}}

// ---------------- KASIR
async function loadMenu(force){if(S.loaded&&!force)return;var r=await Promise.all([api('/api/menu'),api('/api/promos').catch(function(){return {promos:[]}})]);S.menu=r[0].menu;S.promos=r[1].promos.filter(function(p){return p.active});S.loaded=true}
VIEWS.kasir=async function(v){
  await loadMenu();
  var cats=['Semua'].concat(Array.from(new Set(S.menu.filter(function(m){return m.active}).map(function(m){return m.category||'Lainnya'}))));
  if(cats.indexOf(S.cat)<0)S.cat='Semua';
  v.innerHTML='<div class="lg:grid lg:grid-cols-[1fr_360px] lg:gap-5">'+
   '<div>'+(S.orderId?'<div class="bg-amber-100 text-amber-900 rounded-2xl px-4 py-3 mb-3 text-sm font-semibold flex items-center gap-2"><span class="flex-1">🛎️ Memproses pesanan meja #'+S.orderId+'</span><button id="cancelOrd" class="text-xs underline">batal</button></div>':'')+'<div class="flex gap-2 mb-3"><input id="q" placeholder="🔍 Cari menu…" value="'+esc(S.q)+'" class="flex-1 border border-slate-200 rounded-xl px-3 py-2.5 bg-white"><button id="reload" class="'+BG+'">↻</button></div>'+
   '<div class="flex gap-2 overflow-x-auto no-scrollbar mb-3">'+cats.map(function(c){return '<button data-cat="'+esc(c)+'" class="cat whitespace-nowrap px-4 py-2 rounded-full text-sm font-bold '+(c===S.cat?'bg-slate-900 text-white':'bg-white text-slate-600')+'">'+esc(c)+'</button>'}).join('')+'</div>'+
   '<div id="grid" class="grid grid-cols-2 sm:grid-cols-3 xl:grid-cols-4 gap-3"></div></div>'+
   '<aside class="hidden lg:block"><div class="sticky top-20 bg-white rounded-3xl p-4 shadow-sm" id="cartPanel"></div></aside></div>'+
   '<div id="cartBar" class="lg:hidden fixed inset-x-0 bottom-[68px] z-20 px-3 pr-20"></div>';
  $('#q').oninput=function(){S.q=this.value;renderGrid()};
  $('#reload').onclick=function(){guard(this,async function(){await loadMenu(true);VIEWS.kasir(v)})};
  if($('#cancelOrd'))$('#cancelOrd').onclick=function(){S.orderId=null;S.cart={};VIEWS.kasir(v)};
  $$('.cat').forEach(function(b){b.onclick=function(){S.cat=b.dataset.cat;VIEWS.kasir(v)}});
  renderGrid();renderCart();
};
function renderGrid(){
  var g=$('#grid');if(!g)return;
  var list=S.menu.filter(function(m){return m.active&&(S.cat==='Semua'||(m.category||'Lainnya')===S.cat)&&(!S.q||m.name.toLowerCase().indexOf(S.q.toLowerCase())>=0)});
  if(!S.menu.length){g.innerHTML='<div class="col-span-full bg-white rounded-3xl p-6 text-center text-slate-500">Belum ada menu.'+(can('menu')?' <button onclick="go(\'menu\')" class="text-amber-700 font-bold">Tambah menu dulu →</button>':' Minta owner/admin menambahkan menu.')+'</div>';return}
  if(!list.length){g.innerHTML='<div class="col-span-full text-center text-slate-400 py-8">Menu tidak ditemukan</div>';return}
  var colors=['bg-amber-100 text-amber-800','bg-orange-100 text-orange-800','bg-stone-200 text-stone-800','bg-rose-100 text-rose-700','bg-emerald-100 text-emerald-700','bg-sky-100 text-sky-700'];
  g.innerHTML=list.map(function(m){var q=S.cart[m.id]||0;var c=colors[m.name.charCodeAt(0)%colors.length];
    return '<button data-id="'+m.id+'" class="mi relative bg-white rounded-2xl p-3 text-left shadow-sm active:scale-95 transition border-2 '+(q?'border-amber-600':'border-transparent')+'">'+
    (q?'<span class="absolute top-2 right-2 bg-amber-700 text-white text-xs font-extrabold rounded-full w-6 h-6 flex items-center justify-center">'+q+'</span>':'')+
    '<div class="w-11 h-11 rounded-xl '+c+' flex items-center justify-center font-extrabold text-lg mb-2">'+esc(m.name.charAt(0).toUpperCase())+'</div>'+
    '<div class="font-bold text-sm leading-tight line-clamp-2 min-h-[2.5em]">'+esc(m.name)+'</div><div class="text-amber-800 font-extrabold text-sm mt-1">'+rp(m.price)+'</div></button>'}).join('');
  $$('.mi').forEach(function(b){b.onclick=function(){var id=b.dataset.id;S.cart[id]=(S.cart[id]||0)+1;renderGrid();renderCart()}});
}
function cartLines(){return Object.keys(S.cart).map(function(id){var m=S.menu.find(function(x){return String(x.id)===id});return m?{m:m,qty:S.cart[id]}:null}).filter(Boolean)}
function cartTotal(){return cartLines().reduce(function(a,l){return a+l.m.price*l.qty},0)}
function cartCount(){return cartLines().reduce(function(a,l){return a+l.qty},0)}
function cartHtml(){
  var lines=cartLines();
  if(!lines.length)return '<div class="text-center text-slate-400 py-8">🛒 Keranjang kosong<br><span class="text-xs">Tap menu untuk menambah</span></div>';
  return '<div class="space-y-2 mb-3">'+lines.map(function(l){return '<div class="flex items-center gap-2"><div class="flex-1 min-w-0"><div class="font-bold text-sm truncate">'+esc(l.m.name)+'</div><div class="text-xs text-slate-500">'+rp(l.m.price)+' × '+l.qty+' = <b>'+rp(l.m.price*l.qty)+'</b></div></div>'+
   '<button data-d="-1" data-id="'+l.m.id+'" class="cq w-8 h-8 rounded-lg bg-slate-100 font-extrabold">−</button><span class="w-6 text-center font-bold">'+l.qty+'</span><button data-d="1" data-id="'+l.m.id+'" class="cq w-8 h-8 rounded-lg bg-slate-100 font-extrabold">+</button></div>'}).join('')+'</div>'+
   '<div class="flex justify-between items-center border-t pt-3 mb-3"><span class="font-bold text-slate-500">Total</span><span class="text-xl font-extrabold">'+rp(cartTotal())+'</span></div>'+
   '<div class="flex gap-2"><button class="clr '+BR+'">Hapus</button><button class="pay '+BT+' flex-1 py-3">BAYAR</button></div>';
}
function bindCart(root){
  $$('.cq',root).forEach(function(b){b.onclick=function(){var id=b.dataset.id;S.cart[id]=(S.cart[id]||0)+Number(b.dataset.d);if(S.cart[id]<=0)delete S.cart[id];renderGrid();renderCart();if($('#mb')&&$('#mb').dataset.cart){openCartSheet()}}});
  $$('.clr',root).forEach(function(b){b.onclick=function(){if(confirm('Kosongkan keranjang?')){S.cart={};S.orderId=null;closeModal();renderGrid();renderCart()}}});
  $$('.pay',root).forEach(function(b){b.onclick=payModal});
}
function renderCart(){
  var p=$('#cartPanel');if(p){p.innerHTML='<h3 class="font-extrabold mb-3">Pesanan</h3>'+cartHtml();bindCart(p)}
  var bar=$('#cartBar');if(bar){var n=cartCount();bar.innerHTML=n?'<button id="openCart" class="w-full max-w-xl mx-auto flex items-center justify-between bg-slate-900 text-white rounded-2xl px-5 py-4 shadow-2xl"><span class="font-bold">🛒 '+n+' item</span><span class="font-extrabold">'+rp(cartTotal())+' →</span></button>':'';
    var o=$('#openCart');if(o)o.onclick=openCartSheet}
}
function openCartSheet(){var b=openModal('Pesanan',cartHtml());b.dataset.cart='1';bindCart(b);if(!cartLines().length)closeModal()}

function payModal(){
  var sub=cartTotal();if(!sub)return;
  var b=openModal('Pembayaran',
   '<div class="flex justify-between mb-3"><span class="text-slate-500 font-bold">Subtotal</span><b>'+rp(sub)+'</b></div>'+
   (S.promos.length?selectField('Promo','promo_id',[['','— Tanpa promo —']].concat(S.promos.map(function(p){return [p.id,p.name+' ('+(p.type==='percent'?p.value+'%':rp(p.value))+')']})),''):'')+
   '<details class="mb-3 bg-slate-50 rounded-2xl px-3 py-2"><summary class="text-sm font-bold text-slate-600 cursor-pointer">Diskon manual &amp; catatan</summary><div class="pt-2">'+field('Diskon manual (Rp)','discount','0','number','inputmode="numeric" min="0"')+field('Catatan (opsional)','note','','text','placeholder="Meja 3 / bungkus"')+'</div></details>'+
   '<div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Metode bayar</div><div class="grid grid-cols-4 gap-2 mb-3">'+['Tunai','QRIS','Transfer','Debit'].map(function(m,i){return '<button type="button" data-m="'+m+'" class="pm py-2.5 rounded-xl text-sm font-bold border-2 '+(i===0?'border-amber-600 bg-amber-50 text-amber-800':'border-slate-200')+'">'+m+'</button>'}).join('')+'</div>'+
   '<div class="bg-[#1c0f0a] text-white rounded-2xl px-4 py-3 mb-3 flex justify-between items-center"><span class="font-bold text-amber-200">TOTAL BAYAR</span><b id="vTotal" class="text-2xl"></b></div>'+
   '<div id="vDiscRow" class="hidden text-right text-xs text-slate-500 -mt-2 mb-3">Diskon <b id="vDisc"></b></div>'+
   '<div id="cashBox">'+
    '<div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-1">Uang diterima dari pelanggan</div>'+
    '<div class="relative mb-2"><span class="absolute left-4 top-1/2 -translate-y-1/2 text-xl font-extrabold text-slate-400">Rp</span><input id="paidIn" inputmode="numeric" autocomplete="off" placeholder="0" class="w-full border-2 border-amber-500 rounded-2xl pl-14 pr-14 py-3 text-3xl font-extrabold text-right tracking-wide focus:outline-none focus:ring-4 focus:ring-amber-200"><button type="button" id="paidClr" class="absolute right-3 top-1/2 -translate-y-1/2 w-9 h-9 rounded-full bg-slate-100 text-slate-500 font-bold">✕</button></div>'+
    '<div id="quick" class="grid grid-cols-3 gap-2 mb-2"></div>'+
    '<div class="text-[11px] font-bold text-slate-400 uppercase tracking-wider mb-1">Tambah pecahan (ditambahkan)</div>'+
    '<div class="grid grid-cols-4 gap-1.5 mb-3">'+[1000,2000,5000,10000,20000,50000,100000].map(function(x){return '<button type="button" data-add="'+x+'" class="qa py-2 rounded-lg bg-emerald-50 text-emerald-800 text-xs font-extrabold border border-emerald-200">+'+(x>=1000?x/1000+'rb':x)+'</button>'}).join('')+'<button type="button" id="paidPas" class="py-2 rounded-lg bg-amber-100 text-amber-900 text-xs font-extrabold">Uang pas</button></div>'+
    '<div id="chgBox" class="rounded-2xl p-4 mb-4 text-center"></div>'+
   '</div>'+
   '<button id="doPay" class="'+BT+' w-full py-4 text-base">✔ PROSES PEMBAYARAN</button>');
  var method='Tunai',total=sub,paidIn=$('#paidIn',b);
  function num(v){return Number(String(v||'').replace(/[^0-9]/g,''))||0}
  function setPaid(v){paidIn.value=v?Number(v).toLocaleString('id-ID'):'';calc()}
  function calc(){var f=formData(b);var d=0;var p=S.promos.find(function(x){return String(x.id)===f.promo_id});if(p)d+=p.type==='percent'?Math.round(sub*Math.min(p.value,100)/100):Math.round(p.value);d+=Math.max(0,Math.round(Number(f.discount)||0));d=Math.min(d,sub);var t=sub-d;total=t;
    $('#vTotal').textContent=rp(t);$('#vDisc').textContent='- '+rp(d);$('#vDiscRow').classList.toggle('hidden',!d);
    var btn=$('#doPay');
    if(method==='Tunai'){
      var paid=num(paidIn.value),box=$('#chgBox');
      if(!paidIn.value){box.className='rounded-2xl p-4 mb-4 text-center bg-slate-50 border-2 border-dashed border-slate-300';box.innerHTML='<div class="text-sm font-bold text-slate-500">Masukkan uang yang diterima</div><div class="text-xs text-slate-400 mt-1">atau tekan <b>Uang pas</b> jika pelanggan bayar pas</div>';btn.disabled=true;btn.textContent='Isi uang diterima dulu';btn.classList.add('opacity-50')}
      else if(paid<t){box.className='rounded-2xl p-4 mb-4 text-center bg-red-50 border-2 border-red-300';box.innerHTML='<div class="text-xs font-extrabold text-red-600 tracking-widest">UANG KURANG</div><div class="text-3xl font-extrabold text-red-600">'+rp(t-paid)+'</div>';btn.disabled=true;btn.textContent='Uang kurang '+rp(t-paid);btn.classList.add('opacity-50')}
      else{box.className='rounded-2xl p-4 mb-4 text-center bg-emerald-50 border-2 border-emerald-400';box.innerHTML='<div class="flex justify-between text-sm text-slate-600 mb-1"><span>Diterima</span><b>'+rp(paid)+'</b></div><div class="flex justify-between text-sm text-slate-600 mb-2"><span>Total</span><b>- '+rp(t)+'</b></div><div class="text-xs font-extrabold text-emerald-700 tracking-widest">KEMBALIAN</div><div class="text-4xl font-extrabold text-emerald-700">'+rp(paid-t)+'</div>'+(paid-t===0?'<div class="text-xs text-emerald-700 mt-1">Uang pas, tidak ada kembalian</div>':'');btn.disabled=false;btn.textContent='✔ BAYAR · Kembali '+rp(paid-t);btn.classList.remove('opacity-50')}
      var qs=[Math.ceil(t/5000)*5000,Math.ceil(t/10000)*10000,Math.ceil(t/20000)*20000,Math.ceil(t/50000)*50000,Math.ceil(t/100000)*100000,Math.ceil(t/100000)*100000+50000].filter(function(x,i,a){return x>t&&a.indexOf(x)===i}).slice(0,3);
      while(qs.length<3)qs.push((qs.length?qs[qs.length-1]:Math.ceil(t/50000)*50000)+50000);
      $('#quick').innerHTML=qs.map(function(x){return '<button type="button" data-v="'+x+'" class="qv py-3 rounded-xl text-base font-extrabold border-2 '+(num(paidIn.value)===x?'border-amber-600 bg-amber-50 text-amber-900':'border-slate-200 bg-white')+'">'+rp(x)+'</button>'}).join('');
      $$('.qv',b).forEach(function(q){q.onclick=function(){setPaid(q.dataset.v)}});
    }else{btn.disabled=false;btn.textContent='✔ PROSES PEMBAYARAN '+method.toUpperCase();btn.classList.remove('opacity-50')}
    return t}
  paidIn.addEventListener('input',function(){var v=num(this.value);this.value=v?v.toLocaleString('id-ID'):'';calc()});
  $('#paidClr').onclick=function(){setPaid(0);paidIn.focus()};
  $('#paidPas').onclick=function(){setPaid(total)};
  $$('.qa',b).forEach(function(q){q.onclick=function(){setPaid(num(paidIn.value)+Number(q.dataset.add))}});
  $$('select,[name=discount]',b).forEach(function(el){el.addEventListener('input',calc)});
  $$('.pm',b).forEach(function(x){x.onclick=function(){method=x.dataset.m;$$('.pm',b).forEach(function(y){var on=y===x;y.classList.toggle('border-amber-600',on);y.classList.toggle('bg-amber-50',on);y.classList.toggle('text-amber-800',on);y.classList.toggle('border-slate-200',!on)});$('#cashBox').style.display=method==='Tunai'?'':'none';calc()}});
  calc();setTimeout(function(){try{paidIn.focus()}catch(e){}},250);
  $('#doPay').onclick=function(){var btn=this;guard(btn,async function(){var t=calc();var f=formData(b);var paid=method==='Tunai'?num(paidIn.value):t;
    if(method==='Tunai'&&paid<t){toast('Uang kurang '+rp(t-paid),true);return}
    var d=await api('/api/transactions','POST',{items:cartLines().map(function(l){return {menu_id:l.m.id,qty:l.qty}}),promo_id:f.promo_id||null,discount:Number(f.discount)||0,pay_method:method,paid:paid,note:f.note,order_id:S.orderId});
    S.cart={};S.orderId=null;renderGrid();renderCart();receiptModal(d.transaction,true)})};
}
function receiptText(t){return linesText(receiptLines(t))}
function receiptModal(t,fresh){
  var txt=receiptText(t);
  var b=openModal('Transaksi '+(fresh?'berhasil ✅':t.code),'<pre class="bg-slate-50 rounded-2xl p-4 text-[11px] font-mono whitespace-pre-wrap mb-4">'+esc(txt)+'</pre>'+
   (fresh&&t.pay_method==='Tunai'?'<div class="rounded-2xl p-4 mb-4 text-center bg-emerald-50 border-2 border-emerald-400"><div class="flex justify-between text-sm text-slate-600"><span>Total</span><b>'+rp(t.total)+'</b></div><div class="flex justify-between text-sm text-slate-600 mb-2"><span>Uang diterima</span><b>'+rp(t.paid)+'</b></div><div class="text-xs font-extrabold text-emerald-700 tracking-widest">BERIKAN KEMBALIAN</div><div class="text-4xl font-extrabold text-emerald-700">'+rp(t.change_amt||0)+'</div></div>':'')+
   '<div class="grid grid-cols-4 gap-2"><button id="rPrint" class="'+BT+' col-span-2">🖨️ Cetak</button><button id="rMore" class="'+BG+'">⋯</button><button id="rWa" class="'+BG+'">💬 WA</button></div><button data-close class="'+BG+' w-full mt-2">Selesai</button>');
  $('#rPrint').onclick=function(){quickPrint(t)};$('#rMore').onclick=function(){printMenu(t)};
  $('#rWa').onclick=function(){guard(this,async function(){var link='';try{link=(await api('/api/receipt-link/'+t.id)).url}catch(e){}waOpen('https://wa.me/?text='+encodeURIComponent(txt+(link?'\n\nStruk digital: '+link:'')))})};
  if(fresh&&PRN.auto&&PRN.set)printTrx(t);
}

// ---------------- PESANAN (QR meja)
VIEWS.pesanan=async function(v){
  var d=await api('/api/orders');var os=d.orders;
  var grp={baru:[],diproses:[],lain:[]};os.forEach(function(o){(grp[o.status]||grp.lain).push(o)});
  function card(o){var col={baru:'border-red-500',diproses:'border-amber-500',selesai:'border-emerald-400',ditolak:'border-slate-300'}[o.status]||'border-slate-200';
    return '<div class="bg-white rounded-2xl p-4 mb-3 border-l-8 '+col+'"><div class="flex justify-between items-start gap-2"><div><div class="font-extrabold text-lg">'+esc(o.table_name||'-')+'</div><div class="text-xs text-slate-500">👤 '+esc(o.customer||'Tamu')+' · '+ago(o.created_at)+' · #'+o.id+'</div></div><span class="text-xs font-extrabold uppercase px-2 py-1 rounded-full '+({baru:'bg-red-100 text-red-700',diproses:'bg-amber-100 text-amber-800',selesai:'bg-emerald-100 text-emerald-700'}[o.status]||'bg-slate-100 text-slate-500')+'">'+o.status+'</span></div>'+
    '<div class="mt-2 text-sm">'+o.items.map(function(i){return '<div class="flex justify-between"><span><b>'+i.qty+'×</b> '+esc(i.name)+'</span><span>'+rp(i.price*i.qty)+'</span></div>'}).join('')+'</div>'+(o.note?'<div class="text-sm bg-amber-50 rounded-lg px-2 py-1 mt-2">📝 '+esc(o.note)+'</div>':'')+
    '<div class="flex justify-between font-extrabold mt-2 border-t pt-2"><span>Total</span><span>'+rp(o.total)+'</span></div>'+
    (o.status==='baru'?'<div class="grid grid-cols-3 gap-2 mt-3"><button data-a="accept" data-id="'+o.id+'" class="oa '+BT+' col-span-2">✔ Terima</button><button data-a="reject" data-id="'+o.id+'" class="oa '+BR+'">Tolak</button></div>':'')+
    (o.status==='diproses'?'<div class="grid grid-cols-3 gap-2 mt-3"><button data-pay="'+o.id+'" class="'+BT+' col-span-2">💳 Bayar di kasir</button><button data-kit="'+o.id+'" class="'+BG+'">🖨️ Dapur</button></div>':'')+'</div>'}
  v.innerHTML='<div class="flex justify-between items-center mb-3"><h2 class="text-xl font-extrabold">Pesanan Meja</h2><div class="flex gap-2"><button id="tst" class="'+BG+'">🔊 Tes bunyi</button><button id="rl" class="'+BG+'">↻</button></div></div>'+
   (grp.baru.length?'<div class="text-xs font-extrabold text-red-600 uppercase tracking-wider mb-2">🔴 Baru ('+grp.baru.length+')</div>'+grp.baru.map(card).join(''):'')+
   (grp.diproses.length?'<div class="text-xs font-extrabold text-amber-700 uppercase tracking-wider mb-2 mt-4">🟡 Sedang diproses ('+grp.diproses.length+')</div>'+grp.diproses.map(card).join(''):'')+
   (grp.lain.length?'<div class="text-xs font-extrabold text-slate-500 uppercase tracking-wider mb-2 mt-4">Riwayat 2 hari</div>'+grp.lain.map(card).join(''):'')+
   (!os.length?'<div class="bg-white rounded-2xl p-6 text-center text-slate-500">Belum ada pesanan dari QR meja.'+(can('meja')?'<br><button onclick="go(\'meja\')" class="text-amber-700 font-bold mt-2">Buat QR meja →</button>':'')+'</div>':'');
  $('#rl').onclick=function(){VIEWS.pesanan(v)};
  $('#tst').onclick=function(){audioUnlock();alarmOnce();toast('Kalau tidak terdengar: naikkan volume media HP')};
  $$('.oa').forEach(function(b){b.onclick=function(){guard(b,async function(){await api('/api/orders/'+b.dataset.id,'PUT',{action:b.dataset.a});if(b.dataset.a==='accept'&&PRN.kitchen&&PRN.set){var o=os.find(function(x){return String(x.id)===b.dataset.id});printKitchen(o)}toast(b.dataset.a==='accept'?'Pesanan diterima':'Pesanan ditolak');VIEWS.pesanan(v)})}});
  $$('[data-kit]').forEach(function(b){b.onclick=function(){quickPrint(os.find(function(x){return String(x.id)===b.dataset.kit}),true)}});
  $$('[data-pay]').forEach(function(b){b.onclick=function(){guard(b,async function(){var o=os.find(function(x){return String(x.id)===b.dataset.pay});await loadMenu(true);S.cart={};var miss=0;o.items.forEach(function(i){if(S.menu.some(function(m){return m.id===i.menu_id}))S.cart[i.menu_id]=(S.cart[i.menu_id]||0)+i.qty;else miss++});if(miss)toast(miss+' item sudah tidak ada di menu',true);S.orderId=o.id;go('kasir');setTimeout(payModal,300)})}});
};

// ---------------- TRANSAKSI
VIEWS.trx=async function(v){
  if(!S.trxFrom){S.trxFrom=dayStr(0);S.trxTo=dayStr(0)}
  v.innerHTML='<h2 class="text-xl font-extrabold mb-3">Riwayat Transaksi</h2><div class="bg-white rounded-2xl p-3 mb-3 flex flex-wrap gap-2 items-end"><label class="text-xs font-bold text-slate-500">Dari<input type="date" id="f1" value="'+S.trxFrom+'" class="block border rounded-lg px-2 py-2"></label><label class="text-xs font-bold text-slate-500">Sampai<input type="date" id="f2" value="'+S.trxTo+'" class="block border rounded-lg px-2 py-2"></label><button id="ld" class="'+BP+'">Tampilkan</button></div><div id="tl"></div>';
  async function load(){S.trxFrom=$('#f1').value;S.trxTo=$('#f2').value;var d=await api('/api/transactions?from='+S.trxFrom+'&to='+S.trxTo);var list=d.transactions;
    var tot=list.reduce(function(a,t){return a+t.total},0);
    $('#tl').innerHTML='<div class="flex justify-between bg-slate-900 text-white rounded-2xl p-4 mb-3"><span class="font-bold">'+list.length+' transaksi'+(can('trx_all')?'':' (milikmu)')+'</span><b>'+rp(tot)+'</b></div>'+(list.length?list.map(function(t){return '<details class="bg-white rounded-2xl mb-2 overflow-hidden"><summary class="p-4 flex justify-between items-center cursor-pointer list-none"><div><div class="font-bold text-sm">'+esc(t.code)+'</div><div class="text-xs text-slate-500">'+fmtDT(t.created_at)+' · '+esc(t.pay_method)+' · '+esc(t.cashier||'-')+'</div></div><b>'+rp(t.total)+'</b></summary><div class="px-4 pb-4 text-sm border-t pt-3">'+t.items.map(function(i){return '<div class="flex justify-between"><span>'+esc(i.name)+' × '+i.qty+'</span><span>'+rp(i.subtotal)+'</span></div>'}).join('')+(t.discount?'<div class="flex justify-between text-red-600"><span>Diskon</span><span>-'+rp(t.discount)+'</span></div>':'')+(t.note?'<div class="text-xs text-slate-500 mt-1">📝 '+esc(t.note)+'</div>':'')+
      '<div class="flex gap-2 mt-3"><button data-id="'+t.id+'" class="rpr '+BT+' flex-1">🖨️ Cetak</button><button data-id="'+t.id+'" class="rp '+BG+'">Struk</button>'+(can('trx_void')?'<button data-id="'+t.id+'" class="del '+BR+'">Batalkan</button>':'')+'</div></div></details>'}).join(''):'<div class="text-center text-slate-400 py-8">Tidak ada transaksi</div>');
    function find(id){return list.find(function(x){return String(x.id)===id})}
    $$('.rp').forEach(function(b){b.onclick=function(){receiptModal(find(b.dataset.id))}});
    $$('.rpr').forEach(function(b){b.onclick=function(){quickPrint(find(b.dataset.id))}});
    $$('.del').forEach(function(b){b.onclick=function(){if(!confirm('Batalkan transaksi ini? Stok bahan akan dikembalikan.'))return;guard(b,async function(){await api('/api/transactions/'+b.dataset.id,'DELETE');toast('Transaksi dibatalkan');load()})}})}
  $('#ld').onclick=function(){guard(this,load)};await load();
};

// ---------------- LAPORAN
function rangeOf(p){var t=dayStr(0);if(p==='today')return [t,t];if(p==='yesterday'){var y=dayStr(-1);return [y,y]}if(p==='7')return [dayStr(-6),t];if(p==='30')return [dayStr(-29),t];if(p==='month')return [t.slice(0,8)+'01',t];
  if(p==='lastmonth'){var d=new Date(t.slice(0,8)+'01T00:00:00Z');d.setUTCDate(0);var e=d.toISOString().slice(0,10);return [e.slice(0,8)+'01',e]}return null}
VIEWS.laporan=async function(v){
  S.rp=S.rp||'today';
  v.innerHTML='<h2 class="text-xl font-extrabold mb-3">Laporan Penjualan</h2>'+
  '<div class="bg-white rounded-2xl p-3 mb-3"><div class="flex flex-wrap gap-2 mb-2">'+[['today','Hari ini'],['yesterday','Kemarin'],['7','7 hari'],['30','30 hari'],['month','Bulan ini'],['lastmonth','Bulan lalu'],['pickmonth','Pilih bulan'],['custom','Custom']].map(function(x){return '<button data-p="'+x[0]+'" class="rpb px-3 py-1.5 rounded-full text-xs font-bold '+(S.rp===x[0]?'bg-slate-900 text-white':'bg-slate-100')+'">'+x[1]+'</button>'}).join('')+'</div>'+
  '<div id="rx" class="flex flex-wrap gap-2 items-end"></div></div><div id="rep"></div>';
  $$('.rpb').forEach(function(b){b.onclick=function(){S.rp=b.dataset.p;VIEWS.laporan(v)}});
  var rx=$('#rx');
  if(S.rp==='pickmonth'){rx.innerHTML='<input type="month" id="mon" value="'+(S.mon||dayStr(0).slice(0,7))+'" class="border rounded-lg px-2 py-2"><button id="go" class="'+BP+'">Tampilkan</button>';$('#go').onclick=function(){S.mon=$('#mon').value;var y=+S.mon.slice(0,4),m=+S.mon.slice(5,7);var last=new Date(Date.UTC(y,m,0)).toISOString().slice(0,10);loadRep(S.mon+'-01',last)};$('#go').click();return}
  if(S.rp==='custom'){rx.innerHTML='<input type="date" id="c1" value="'+(S.c1||dayStr(-6))+'" class="border rounded-lg px-2 py-2"><input type="date" id="c2" value="'+(S.c2||dayStr(0))+'" class="border rounded-lg px-2 py-2"><button id="go" class="'+BP+'">Tampilkan</button>';$('#go').onclick=function(){S.c1=$('#c1').value;S.c2=$('#c2').value;loadRep(S.c1,S.c2)};$('#go').click();return}
  var r=rangeOf(S.rp);await loadRep(r[0],r[1]);
};
async function loadRep(from,to){
  var el=$('#rep');el.innerHTML='<div class="text-center text-slate-400 py-8">Memuat…</div>';
  var d=await api('/api/report?from='+from+'&to='+to);var s=d.summary;var laba=s.omzet-s.hpp;
  function card(l,val,cls){return '<div class="bg-white rounded-2xl p-4"><div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">'+l+'</div><div class="text-lg font-extrabold mt-1 '+(cls||'')+'">'+val+'</div></div>'}
  el.innerHTML='<div class="flex justify-between items-center mb-2"><div class="text-xs text-slate-500 font-bold">Periode '+from+' s/d '+to+'</div><button id="pRep" class="'+BG+' !py-1.5">🖨️ Cetak ringkasan</button></div>'+
   '<div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">'+card('Omzet',rp(s.omzet),'text-amber-800')+card('Laba kotor',rp(laba),laba>=0?'text-emerald-700':'text-red-600')+card('HPP',rp(s.hpp))+card('Transaksi',s.n+' trx')+card('Rata-rata/trx',rp(s.n?s.omzet/s.n:0))+card('Diskon',rp(s.disc))+card('Margin',(s.omzet?Math.round(laba/s.omzet*100):0)+'%')+card('Item terjual',d.top.reduce(function(a,x){return a+x.qty},0)+' pcs')+'</div>'+
   '<div class="bg-white rounded-2xl p-4 mb-3"><div class="font-extrabold mb-2">Grafik harian</div><div class="h-56"><canvas id="ch1"></canvas></div></div>'+
   '<div class="grid lg:grid-cols-2 gap-3 mb-3"><div class="bg-white rounded-2xl p-4"><div class="font-extrabold mb-2">Jam ramai</div><div class="h-48"><canvas id="ch2"></canvas></div></div>'+
   '<div class="bg-white rounded-2xl p-4"><div class="font-extrabold mb-2">Metode bayar & kasir</div>'+d.methods.map(function(m){return '<div class="flex justify-between text-sm py-1"><span>'+esc(m.m)+' ('+m.n+')</span><b>'+rp(m.omzet)+'</b></div>'}).join('')+'<div class="border-t my-2"></div>'+d.cashiers.map(function(c){return '<div class="flex justify-between text-sm py-1"><span>👤 '+esc(c.c)+' ('+c.n+')</span><b>'+rp(c.omzet)+'</b></div>'}).join('')+'</div></div>'+
   '<div class="bg-white rounded-2xl p-4 mb-3"><div class="flex justify-between items-center mb-2"><div class="font-extrabold">Penjualan per menu</div><div class="flex gap-2">'+(IS_APK?'':'<button id="xl" class="'+BT+'">⬇ Excel</button>')+'<button id="xtg" class="'+BG+'">📤 Telegram</button></div></div><div class="overflow-x-auto"><table class="w-full text-sm"><thead><tr class="text-left text-slate-500 text-xs"><th class="py-2">Menu</th><th class="text-right">Qty</th><th class="text-right">Omzet</th><th class="text-right">Laba</th></tr></thead><tbody>'+
   (d.top.length?d.top.map(function(m){return '<tr class="border-t"><td class="py-2 font-semibold">'+esc(m.name)+'</td><td class="text-right">'+m.qty+'</td><td class="text-right">'+rp(m.omzet)+'</td><td class="text-right">'+rp(m.omzet-m.hpp)+'</td></tr>'}).join(''):'<tr><td colspan="4" class="text-center text-slate-400 py-6">Belum ada penjualan</td></tr>')+'</tbody></table></div></div>';
  $('#pRep').onclick=function(){var L=summaryLines(d);if(!PRN.set||PRN.mode==='a4')printLines(L,PRN.mode==='a4'?'browser':PRN.mode);else printLines(L)};
  if($('#xl'))$('#xl').onclick=function(){guard(this,function(){return exportExcel(d)})};
  $('#xtg').onclick=function(){guard(this,async function(){await api('/api/report/telegram','POST',{from:from,to:to});toast('Laporan terkirim ke Telegram 📤')})};
  try{await loadScript('https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js','Chart');
    new Chart($('#ch1'),{type:'line',data:{labels:d.daily.map(function(x){return x.d.slice(5)}),datasets:[{label:'Omzet',data:d.daily.map(function(x){return x.omzet}),borderColor:'#b45309',backgroundColor:'rgba(180,83,9,.12)',fill:true,tension:.3},{label:'Laba',data:d.daily.map(function(x){return x.omzet-x.hpp}),borderColor:'#047857',tension:.3}]},options:{maintainAspectRatio:false,plugins:{legend:{position:'bottom'}},scales:{y:{ticks:{callback:function(v){return v>=1000?(v/1000)+'rb':v}}}}}});
    var hrs=[];for(var h=0;h<24;h++){var f=d.hours.find(function(x){return x.h===h});hrs.push(f?f.n:0)}
    new Chart($('#ch2'),{type:'bar',data:{labels:hrs.map(function(_,i){return i}),datasets:[{label:'Transaksi',data:hrs,backgroundColor:'#3b2316',borderRadius:4}]},options:{maintainAspectRatio:false,plugins:{legend:{display:false}}}});
  }catch(e){}
}
async function exportExcel(d){
  await loadScript('https://cdn.jsdelivr.net/npm/xlsx@0.18.5/dist/xlsx.full.min.js','XLSX');
  var t=await api('/api/transactions?from='+d.from+'&to='+d.to);var s=d.summary;
  var wb=XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(wb,XLSX.utils.aoa_to_sheet([['Laporan '+S.me.store.name],['Periode',d.from+' s/d '+d.to],[],['Omzet',s.omzet],['HPP',s.hpp],['Laba kotor',s.omzet-s.hpp],['Diskon',s.disc],['Jumlah transaksi',s.n]]),'Ringkasan');
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(d.daily.map(function(x){return {Tanggal:x.d,Transaksi:x.n,Omzet:x.omzet,HPP:x.hpp,Laba:x.omzet-x.hpp}})),'Harian');
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(d.top.map(function(x){return {Menu:x.name,Qty:x.qty,Omzet:x.omzet,HPP:x.hpp,Laba:x.omzet-x.hpp}})),'Per Menu');
  var rows=[];t.transactions.forEach(function(tr){tr.items.forEach(function(i){rows.push({Tanggal:fmtDT(tr.created_at),Kode:tr.code,Kasir:tr.cashier,Metode:tr.pay_method,Menu:i.name,Qty:i.qty,Harga:i.price,Subtotal:i.subtotal,HPP:i.hpp*i.qty,'Diskon Trx':tr.discount,'Total Trx':tr.total})})});
  XLSX.utils.book_append_sheet(wb,XLSX.utils.json_to_sheet(rows),'Detail');
  XLSX.writeFile(wb,'Laporan_'+S.me.store.name.replace(/[^a-z0-9]+/gi,'_')+'_'+d.from+'_'+d.to+'.xlsx');
}

// ---------------- MENU (resep wajib)
VIEWS.menu=async function(v){
  var r=await Promise.all([api('/api/menu'),api('/api/stock')]);S.menu=r[0].menu;S.stock=r[1].stock;S.loaded=false;
  var cats={};S.menu.forEach(function(m){(cats[m.category||'Lainnya']=cats[m.category||'Lainnya']||[]).push(m)});
  v.innerHTML='<div class="flex justify-between items-center mb-3"><h2 class="text-xl font-extrabold">Menu ('+S.menu.length+')</h2><button id="add" class="'+BT+'">+ Menu</button></div>'+
   (S.stock.length?'':'<div class="bg-amber-50 text-amber-900 rounded-2xl p-3 mb-3 text-sm">ℹ️ Setiap menu wajib punya resep. Tambahkan bahan dulu di <button onclick="go(\'stok\')" class="font-bold underline">Stok</button>.</div>')+
   (S.menu.length?Object.keys(cats).map(function(c){return '<div class="text-xs font-extrabold text-slate-500 uppercase tracking-wider mt-4 mb-2">'+esc(c)+'</div>'+cats[c].map(function(m){var hpp=m.recipe.length?m.recipe_cost:m.hpp;var mg=m.price?Math.round((m.price-hpp)/m.price*100):0;
     return '<button data-id="'+m.id+'" class="me w-full text-left bg-white rounded-2xl p-4 mb-2 flex items-center gap-3 '+(m.active?'':'opacity-50')+'"><div class="flex-1 min-w-0"><div class="font-bold truncate">'+esc(m.name)+(m.active?'':' <span class="text-xs text-red-500">(nonaktif)</span>')+(m.recipe.length?'':' <span class="text-xs text-red-600 font-bold">⚠ tanpa resep</span>')+'</div><div class="text-xs text-slate-500">HPP '+rp(hpp)+' · margin '+mg+'% · '+m.recipe.length+' bahan</div></div><b class="text-amber-800">'+rp(m.price)+'</b></button>'}).join('')}).join(''):'<div class="bg-white rounded-2xl p-6 text-center text-slate-500">Belum ada menu. Tap <b>+ Menu</b> untuk mulai.</div>');
  $('#add').onclick=function(){if(!S.stock.length){toast('Tambahkan bahan di Stok dulu — menu wajib punya resep',true);go('stok');return}menuModal(null)};
  $$('.me').forEach(function(b){b.onclick=function(){menuModal(S.menu.find(function(m){return String(m.id)===b.dataset.id}))}});
};
function menuModal(m){
  m=m||{name:'',category:'',price:'',hpp:0,active:1,recipe:[]};
  var cats=Array.from(new Set(S.menu.map(function(x){return x.category}).filter(Boolean)));
  var rec=m.recipe.map(function(r){return {stock_id:r.stock_id,qty:r.qty}});
  if(!rec.length&&S.stock.length)rec.push({stock_id:S.stock[0].id,qty:''});
  var b=openModal(m.id?'Edit menu':'Menu baru',field('Nama menu','name',m.name,'text','required')+field('Kategori','category',m.category,'text','list="cats" placeholder="Kopi / Non-kopi / Makanan"')+'<datalist id="cats">'+cats.map(function(c){return '<option value="'+esc(c)+'">'}).join('')+'</datalist>'+
   field('Harga jual (Rp)','price',m.price,'number','inputmode="numeric"')+
   '<label class="flex items-center gap-2 mb-4 font-semibold"><input type="checkbox" name="active" '+(m.active?'checked':'')+' class="w-5 h-5"> Tampilkan di kasir & QR meja</label>'+
   '<div class="bg-amber-50 border border-amber-200 rounded-2xl p-3 mb-4"><div class="flex justify-between items-center mb-1"><b>Resep <span class="text-red-600">*wajib</span></b><button type="button" id="ar" class="text-amber-800 font-bold text-sm">+ Bahan</button></div><div class="text-xs text-slate-500 mb-2">Bahan & takaran per 1 porsi. Stok terpotong otomatis setiap terjual.</div><div id="rl"></div><div class="text-sm mt-2">HPP dari resep: <b id="rc">Rp 0</b> · Margin: <b id="mg">-</b></div><div id="recErr" class="hidden text-sm text-red-600 font-bold mt-2">⚠ Isi minimal 1 bahan dengan takaran lebih dari 0.</div></div>'+
   '<div class="flex gap-2">'+(m.id?'<button id="dl" class="'+BR+'">Hapus</button>':'')+'<button id="sv" class="'+BP+' flex-1">Simpan</button></div>');
  function drawRec(){
    $('#rl').innerHTML=rec.map(function(r,i){return '<div class="flex gap-2 mb-2"><select data-i="'+i+'" class="rs flex-1 min-w-0 border rounded-lg px-2 py-2 bg-white">'+S.stock.map(function(s){return '<option value="'+s.id+'" '+(s.id==r.stock_id?'selected':'')+'>'+esc(s.name)+' ('+esc(s.unit||'')+')</option>'}).join('')+'</select><input data-i="'+i+'" type="number" step="any" value="'+r.qty+'" class="rq w-20 border rounded-lg px-2 py-2" placeholder="qty"><button data-i="'+i+'" class="rd w-9 rounded-lg bg-red-50 text-red-600 font-bold">×</button></div>'}).join('');
    $$('.rs',b).forEach(function(s){s.onchange=function(){rec[s.dataset.i].stock_id=+s.value;cost()}});
    $$('.rq',b).forEach(function(s){s.oninput=function(){rec[s.dataset.i].qty=+s.value;cost()}});
    $$('.rd',b).forEach(function(s){s.onclick=function(){rec.splice(+s.dataset.i,1);drawRec()}});cost()}
  function valid(){return rec.filter(function(r){return r.stock_id&&Number(r.qty)>0})}
  function cost(){var c=rec.reduce(function(a,r){var s=S.stock.find(function(x){return x.id==r.stock_id});return a+(s?s.cost_per_unit*(Number(r.qty)||0):0)},0);$('#rc').textContent=rp(c);var p=+formData(b).price||0;$('#mg').textContent=p?Math.round((p-c)/p*100)+'%':'-';
    var ok=valid().length>0;$('#sv').disabled=!ok;$('#sv').classList.toggle('opacity-40',!ok);$('#recErr').classList.toggle('hidden',ok)}
  $('[name=price]',b).addEventListener('input',cost);
  $('#ar').onclick=function(){rec.push({stock_id:S.stock[0].id,qty:''});drawRec()};drawRec();
  $('#sv').onclick=function(){if(!valid().length){$('#recErr').classList.remove('hidden');toast('Resep belum diisi — menu belum bisa dibuat',true);return}guard(this,async function(){var f=formData(b);var body={name:f.name,category:f.category,price:+f.price||0,hpp:0,active:f.active,recipe:valid()};
    if(m.id)await api('/api/menu/'+m.id,'PUT',body);else await api('/api/menu','POST',body);closeModal();toast('Menu tersimpan');go('menu')})};
  if(m.id)$('#dl').onclick=function(){if(!confirm('Hapus menu '+m.name+'?'))return;guard(this,async function(){await api('/api/menu/'+m.id,'DELETE');closeModal();go('menu')})};
}

// ---------------- STOK
VIEWS.stok=async function(v){
  S.stock=(await api('/api/stock')).stock;var low=S.stock.filter(function(s){return s.qty<=s.min_qty});var full=can('stok');
  v.innerHTML='<div class="flex justify-between items-center mb-3"><h2 class="text-xl font-extrabold">Stok Bahan</h2>'+(full?'<button id="add" class="'+BT+'">+ Bahan</button>':'')+'</div>'+
   (low.length?'<div class="bg-red-50 text-red-700 rounded-2xl p-3 mb-3 text-sm font-semibold">⚠️ '+low.length+' bahan menipis: '+low.map(function(s){return esc(s.name)}).join(', ')+'</div>':'')+
   (S.stock.length?S.stock.map(function(s){var isLow=s.qty<=s.min_qty;return '<div class="bg-white rounded-2xl p-4 mb-2 flex items-center gap-3 '+(isLow?'ring-2 ring-red-300':'')+'"><button data-id="'+s.id+'" class="se flex-1 text-left min-w-0"><div class="font-bold truncate">'+esc(s.name)+'</div><div class="text-xs text-slate-500">min '+fnum(s.min_qty)+' · '+rp(s.cost_per_unit)+'/'+esc(s.unit||'unit')+'</div></button><div class="text-right mr-1"><div class="font-extrabold '+(isLow?'text-red-600':'')+'">'+fnum(s.qty)+'</div><div class="text-xs text-slate-500">'+esc(s.unit||'')+'</div></div><button data-id="'+s.id+'" class="sa w-10 h-10 rounded-xl bg-amber-50 text-amber-800 font-extrabold text-lg">±</button></div>'}).join(''):'<div class="bg-white rounded-2xl p-6 text-center text-slate-500">Belum ada bahan. Contoh: Kopi bubuk (gram), Gula (gram), Susu (ml), Cup (pcs).</div>');
  if($('#add'))$('#add').onclick=function(){stockModal(null)};
  $$('.se').forEach(function(b){b.onclick=function(){if(!full)return toast('Kamu hanya bisa catat stok masuk/keluar (±)');stockModal(S.stock.find(function(s){return String(s.id)===b.dataset.id}))}});
  $$('.sa').forEach(function(b){b.onclick=function(){var s=S.stock.find(function(x){return String(x.id)===b.dataset.id});var mb=openModal('Ubah stok: '+s.name,'<p class="text-sm text-slate-500 mb-3">Stok sekarang <b>'+fnum(s.qty)+' '+esc(s.unit||'')+'</b>.</p>'+field('Jumlah','delta','','number','step="any" inputmode="decimal"')+'<div class="grid grid-cols-2 gap-2"><button id="mn" class="'+BR+'">− Keluar</button><button id="pl" class="'+BT+'">+ Masuk</button></div>');
    function doIt(sign,btn){guard(btn,async function(){var n=Math.abs(+$('[name=delta]',mb).value||0);if(!n)throw new Error('Isi jumlah');await api('/api/stock/'+s.id+'/adjust','POST',{delta:sign*n});closeModal();toast('Stok diperbarui');go('stok')})}
    $('#pl').onclick=function(){doIt(1,this)};$('#mn').onclick=function(){doIt(-1,this)}}});
};
function stockModal(s){
  s=s||{name:'',unit:'',qty:0,min_qty:0,cost_per_unit:0};
  var b=openModal(s.id?'Edit bahan':'Bahan baru',field('Nama bahan','name',s.name)+field('Satuan (gram/ml/pcs)','unit',s.unit)+field('Jumlah stok','qty',s.qty,'number','step="any"')+field('Batas minimum (peringatan)','min_qty',s.min_qty,'number','step="any"')+field('Harga modal per satuan (Rp)','cost_per_unit',s.cost_per_unit,'number','step="any"')+
   '<p class="text-xs text-slate-500 -mt-1 mb-4">Contoh: kopi 1 kg Rp 120.000 → per gram Rp 120.</p><div class="flex gap-2">'+(s.id?'<button id="dl" class="'+BR+'">Hapus</button>':'')+'<button id="sv" class="'+BP+' flex-1">Simpan</button></div>');
  $('#sv').onclick=function(){guard(this,async function(){var f=formData(b);if(s.id)await api('/api/stock/'+s.id,'PUT',f);else await api('/api/stock','POST',f);closeModal();toast('Tersimpan');go('stok')})};
  if(s.id)$('#dl').onclick=function(){if(!confirm('Hapus bahan '+s.name+'? Resep yang memakai bahan ini ikut dihapus.'))return;guard(this,async function(){await api('/api/stock/'+s.id,'DELETE');closeModal();go('stok')})};
}

// ---------------- LAINNYA
VIEWS.lainnya=async function(v){
  S.me=await api('/api/me');var a=S.me.access,demo=a.label==='demo',lim=S.me.limited;
  function item(icon,label,sub,attr,locked){return '<button '+attr+' class="w-full bg-white rounded-2xl p-4 mb-2 flex items-center gap-3 text-left '+(locked?'opacity-60':'')+'"><span class="text-2xl">'+icon+'</span><div class="flex-1"><div class="font-bold">'+label+(locked?' 🔒':'')+'</div>'+(sub?'<div class="text-xs text-slate-500">'+sub+'</div>':'')+'</div><span class="text-slate-300">›</span></button>'}
  var R=S.me.user.role,mgr=isMgr();
  function feat(key,icon,label,sub,perm){var ok=perm===true||can(perm);var full=perm===true||(S.me.perms.indexOf(perm)>=0);if(lim&&!ok&&mgr)return item(icon,label,'Terkunci — aktifkan lisensi','data-lock="1"',true);if(!ok)return '';return item(icon,label,sub,'data-go="'+key+'"')}
  v.innerHTML='<h2 class="text-xl font-extrabold mb-3">Lainnya</h2>'+
   (demo?'<div class="rounded-3xl p-5 mb-4 bg-gradient-to-br from-amber-400 to-orange-500 text-slate-900"><div class="text-xs font-bold uppercase tracking-widest opacity-80">Mode demo</div><div class="text-2xl font-extrabold mt-1">Toko contoh</div><div class="text-sm">Data ini terhapus dalam 24 jam. Daftar untuk <b>trial gratis 14 hari</b>.</div><a href="/daftar" class="inline-block mt-3 bg-slate-900 text-white font-bold text-sm rounded-xl px-4 py-2">Daftar gratis sekarang</a></div>':
   '<div class="rounded-3xl p-5 mb-4 text-white '+(lim?'bg-gradient-to-br from-red-600 to-rose-700':a.label==='trial'?'bg-gradient-to-br from-amber-600 to-orange-700':'bg-gradient-to-br from-emerald-600 to-teal-700')+'"><div class="text-xs font-bold uppercase tracking-widest opacity-80">Status lisensi</div><div class="text-2xl font-extrabold mt-1">'+(lim?'Masa aktif habis':a.label==='trial'?'Trial gratis':'Lisensi aktif')+'</div><div class="text-sm opacity-90">'+(lim?'Hanya fitur transaksi yang aktif.':'Sisa <b>'+a.daysLeft+' hari</b> · berakhir '+fmtD(new Date(a.end).toISOString()))+'</div>'+(S.me.price_text?'<div class="text-xs mt-2 opacity-90 whitespace-pre-line">'+esc(S.me.price_text)+'</div>':'')+(mgr?'<div class="flex flex-wrap gap-2 mt-3"><button id="licB" class="bg-white text-slate-900 font-extrabold text-sm rounded-xl px-4 py-2">🔑 Masukkan serial number</button>'+(S.me.lynk_url?'<button id="buyB" class="bg-[#1c0f0a] text-amber-300 font-bold text-sm rounded-xl px-4 py-2">🛒 Beli lisensi</button>':'')+'<button id="extB" class="bg-white/20 text-white font-bold text-sm rounded-xl px-4 py-2">💬 Chat admin</button></div>':'')+'</div>')+
   feat('meja','🪑','Meja & QR code','Buat QR untuk ditempel di meja','meja')+
   feat('promo','🎟️','Promo & diskon','Promo persen / nominal','promo')+
   feat('users','👥','Pengguna & role','Owner, OM, Admin, SPV, Kasir','users')+
   (R==='owner'?(lim?item('🛡️','Hak akses role','Terkunci — aktifkan lisensi','data-lock="1"',true):item('🛡️','Hak akses role','Atur fitur yang boleh dipakai tiap role','data-go="roles"')):'')+
   item('🖨️','Printer & struk',PRN.set?(PRN_MODES.find(function(m){return m[0]===PRN.mode})||[0,0,''])[2]+' · '+PRN.paper+' mm':'Belum diatur','data-go="printer"')+
   feat('profil','🏪','Profil toko & struk','Nama, alamat, catatan bawah struk','toko')+
   feat('telegram','🤖','Bot Telegram',S.me.store.tg_connected?'✅ Terhubung':'Notifikasi transaksi & laporan harian','telegram')+
   (mgr&&!demo?item('🔑','Lisensi & aktivasi','Masukkan serial number · riwayat','id="licI"'):'')+
   item('💬','Chat Head Admin','Keluhan, bantuan, perpanjang · WhatsApp','id="sup"')+
   (IS_APK?item('⬆️','Update aplikasi','Versi terpasang v'+(APK_V||1)+' · terbaru v'+S.me.apk.version,'id="upd"'):item('📲','Unduh aplikasi Android','JCOFFE POS untuk HP','id="inst"'))+
   (demo?'':item('🔑','Ganti password','','id="cpw"'))+item('🚪','Keluar','','id="lo"');
  $$('[data-go]').forEach(function(b){b.onclick=function(){go(b.dataset.go)}});
  $$('[data-lock]').forEach(function(b){b.onclick=function(){toast('Fitur terkunci — aktifkan lisensi untuk membuka');licenseModal()}});
  if($('#extB'))$('#extB').onclick=askExtend;
  if($('#licB'))$('#licB').onclick=function(){licenseModal()};
  if($('#licI'))$('#licI').onclick=function(){licenseModal()};
  if($('#buyB'))$('#buyB').onclick=function(){openExternal(S.me.lynk_url)};
  $('#sup').onclick=supportModal;
  if($('#upd'))$('#upd').onclick=updateModal;if($('#inst'))$('#inst').onclick=installApp;
  if($('#cpw'))$('#cpw').onclick=function(){pwModal(false)};$('#lo').onclick=logout;
};
VIEWS.promo=async function(v){
  var list=(await api('/api/promos')).promos;S.loaded=false;
  v.innerHTML=backBtn()+'<div class="flex justify-between items-center mb-3"><h2 class="text-xl font-extrabold">Promo</h2><button id="add" class="'+BT+'">+ Promo</button></div>'+
   (list.length?list.map(function(p){return '<button data-id="'+p.id+'" class="pe w-full text-left bg-white rounded-2xl p-4 mb-2 flex justify-between '+(p.active?'':'opacity-50')+'"><b>'+esc(p.name)+'</b><span class="font-extrabold text-amber-800">'+(p.type==='percent'?p.value+'%':rp(p.value))+'</span></button>'}).join(''):'<div class="bg-white rounded-2xl p-6 text-center text-slate-500">Belum ada promo</div>');
  function modal(p){p=p||{name:'',type:'percent',value:10,active:1};var b=openModal(p.id?'Edit promo':'Promo baru',field('Nama promo','name',p.name)+selectField('Jenis','type',[['percent','Persen (%)'],['nominal','Nominal (Rp)']],p.type)+field('Nilai','value',p.value,'number','step="any"')+'<label class="flex items-center gap-2 mb-4 font-semibold"><input type="checkbox" name="active" '+(p.active?'checked':'')+' class="w-5 h-5"> Aktif</label><div class="flex gap-2">'+(p.id?'<button id="dl" class="'+BR+'">Hapus</button>':'')+'<button id="sv" class="'+BP+' flex-1">Simpan</button></div>');
    $('#sv').onclick=function(){guard(this,async function(){var f=formData(b);if(p.id)await api('/api/promos/'+p.id,'PUT',f);else await api('/api/promos','POST',f);closeModal();go('promo')})};
    if(p.id)$('#dl').onclick=function(){guard(this,async function(){await api('/api/promos/'+p.id,'DELETE');closeModal();go('promo')})}}
  $('#add').onclick=function(){modal()};$$('.pe').forEach(function(b){b.onclick=function(){modal(list.find(function(p){return String(p.id)===b.dataset.id}))}});
};
var ROLE_OPTS=[['kasir','Kasir / Barista'],['spv','Supervisor'],['admin','Admin'],['om','Operational Manager']];
VIEWS.users=async function(v){
  var list=(await api('/api/users')).users;var LBL={owner:'Owner',om:'Operational Manager',admin:'Admin',spv:'Supervisor',kasir:'Kasir / Barista'};
  var COL={owner:'bg-slate-900 text-white',om:'bg-violet-100 text-violet-700',admin:'bg-sky-100 text-sky-700',spv:'bg-amber-100 text-amber-800',kasir:'bg-emerald-100 text-emerald-700'};
  var opts=isOwner()?ROLE_OPTS:ROLE_OPTS.filter(function(r){return r[0]!=='om'});
  v.innerHTML=backBtn()+'<div class="flex justify-between items-center mb-3"><h2 class="text-xl font-extrabold">Pengguna & role</h2><button id="add" class="'+BT+'">+ Pengguna</button></div>'+
   (isOwner()?'<button onclick="go(\'roles\')" class="w-full text-left bg-amber-50 text-amber-900 rounded-2xl p-3 mb-3 text-sm font-semibold">🛡️ Atur hak akses tiap role →</button>':'')+
   list.map(function(u){return '<div class="bg-white rounded-2xl p-4 mb-2 flex items-center gap-3 '+(u.active?'':'opacity-50')+'"><div class="flex-1 min-w-0"><div class="font-bold">'+esc(u.name)+' <span class="text-[10px] font-bold px-2 py-0.5 rounded-full '+(COL[u.role]||'')+'">'+(LBL[u.role]||u.role)+'</span></div><div class="text-xs text-slate-500">@'+esc(u.username)+' · login terakhir '+fmtDT(u.last_login)+'</div></div>'+(u.role==='owner'||(!isOwner()&&u.role==='om')?'':'<button data-id="'+u.id+'" class="ue '+BG+'">Kelola</button>')+'</div>'}).join('');
  $('#add').onclick=function(){var b=openModal('Tambah pengguna',field('Nama','name','')+field('Username','username','','text','autocapitalize="none"')+field('Password (min 6)','password','','text')+selectField('Role','role',opts,'kasir')+'<button id="sv" class="'+BP+' w-full">Simpan</button>');
    $('#sv').onclick=function(){guard(this,async function(){await api('/api/users','POST',formData(b));closeModal();toast('Pengguna ditambahkan');go('users')})}};
  $$('.ue').forEach(function(btn){btn.onclick=function(){var u=list.find(function(x){return String(x.id)===btn.dataset.id});var b=openModal('Kelola @'+u.username,field('Nama','name',u.name)+selectField('Role','role',opts,u.role)+field('Password baru (kosongkan jika tidak diganti)','password','','text')+'<label class="flex items-center gap-2 mb-4 font-semibold"><input type="checkbox" name="active" '+(u.active?'checked':'')+' class="w-5 h-5"> Akun aktif</label><div class="flex gap-2"><button id="dl" class="'+BR+'">Hapus</button><button id="sv" class="'+BP+' flex-1">Simpan</button></div>');
    $('#sv').onclick=function(){guard(this,async function(){await api('/api/users/'+u.id,'PUT',formData(b));closeModal();toast('Tersimpan');go('users')})};
    $('#dl').onclick=function(){if(!confirm('Hapus akun '+u.username+'?'))return;guard(this,async function(){await api('/api/users/'+u.id,'DELETE');closeModal();go('users')})}}});
};
VIEWS.roles=async function(v){
  var d=await api('/api/roles');
  v.innerHTML=backBtn()+'<h2 class="text-xl font-extrabold mb-1">Hak akses role</h2><p class="text-sm text-slate-500 mb-3">Owner selalu punya semua akses. Centang fitur yang boleh dipakai tiap role, lalu simpan.</p>'+
   d.roles.map(function(r){return '<div class="bg-white rounded-2xl p-4 mb-3" data-role="'+r.key+'"><div class="font-extrabold">'+esc(r.label)+'</div><div class="text-xs text-slate-500 mb-3">'+esc(r.desc)+'</div><div class="grid sm:grid-cols-2 gap-x-4 gap-y-1">'+d.perm_list.map(function(p){return '<label class="flex items-center gap-2 text-sm py-1"><input type="checkbox" value="'+p[0]+'" '+(r.perms.indexOf(p[0])>=0?'checked':'')+' class="w-5 h-5"> '+esc(p[1])+'</label>'}).join('')+'</div><div class="flex gap-2 mt-3"><button class="rsv '+BP+' flex-1">Simpan '+esc(r.label)+'</button><button class="rrs '+BG+'">Default</button></div></div>'}).join('');
  $$('[data-role]').forEach(function(box){var role=box.dataset.role;
    $('.rsv',box).onclick=function(){guard(this,async function(){var perms=$$('input:checked',box).map(function(i){return i.value});await api('/api/roles','PUT',{role:role,perms:perms});toast('Hak akses '+role.toUpperCase()+' disimpan')})};
    $('.rrs',box).onclick=function(){guard(this,async function(){await api('/api/roles','PUT',{role:role,reset:true});toast('Dikembalikan ke default');go('roles')})}});
};
VIEWS.meja=async function(v){
  var d=await api('/api/tables');try{await loadScript('/qr.js','qrcode')}catch(e){}
  v.innerHTML=backBtn()+'<div class="flex justify-between items-center mb-3"><h2 class="text-xl font-extrabold">Meja & QR code</h2><button id="add" class="'+BT+'">+ Meja</button></div>'+
   '<div class="bg-amber-50 text-amber-900 rounded-2xl p-3 mb-3 text-sm">Pelanggan scan QR di meja → lihat menu → pesan. Pesanan masuk ke tab <b>Pesanan</b> dengan <b>bunyi alarm keras</b> dan notifikasi Telegram.</div>'+
   (d.tables.length?'<button id="prt" class="'+BP+' w-full mb-3">🖨️ Cetak semua QR ('+d.tables.length+' meja)</button>':'')+
   '<div class="grid grid-cols-2 sm:grid-cols-3 gap-3">'+d.tables.map(function(t){return '<div class="bg-white rounded-2xl p-3 text-center '+(t.active?'':'opacity-50')+'"><div class="font-extrabold mb-1">'+esc(t.name)+'</div><div class="mx-auto w-32 h-32 [&>svg]:w-full [&>svg]:h-full">'+qrSvg(t.url,3)+'</div><div class="flex gap-1 mt-2"><button data-open="'+esc(t.url)+'" class="flex-1 text-xs font-bold bg-slate-100 rounded-lg py-2">Coba</button><button data-id="'+t.id+'" class="te flex-1 text-xs font-bold bg-slate-100 rounded-lg py-2">Kelola</button></div></div>'}).join('')+'</div>'+
   (d.tables.length?'':'<div class="bg-white rounded-2xl p-6 text-center text-slate-500">Belum ada meja. Tap <b>+ Meja</b> untuk membuat beberapa sekaligus.</div>');
  if($('#prt'))$('#prt').onclick=function(){openExternal(d.print_url)};
  $$('[data-open]').forEach(function(b){b.onclick=function(){openExternal(b.dataset.open)}});
  $('#add').onclick=function(){var b=openModal('Tambah meja',field('Jumlah meja sekaligus','count','5','number','min="1" max="60"')+field('Nama awalan','prefix','Meja')+field('Mulai dari nomor','start',String(d.tables.length+1),'number')+'<p class="text-xs text-slate-500 mb-3">Contoh: 5 meja, awalan "Meja", mulai 1 → Meja 1 … Meja 5. Untuk nama khusus (mis. "Teras VIP") isi jumlah 1 lalu ubah namanya.</p><button id="sv" class="'+BP+' w-full">Buat</button>');
    $('#sv').onclick=function(){guard(this,async function(){var f=formData(b);await api('/api/tables','POST',{count:+f.count,prefix:f.prefix,start:+f.start});closeModal();toast('Meja dibuat');go('meja')})}};
  $$('.te').forEach(function(btn){btn.onclick=function(){var t=d.tables.find(function(x){return String(x.id)===btn.dataset.id});var b=openModal(t.name,field('Nama meja','name',t.name)+'<label class="flex items-center gap-2 mb-4 font-semibold"><input type="checkbox" name="active" '+(t.active?'checked':'')+' class="w-5 h-5"> Aktif (bisa dipakai pesan)</label><div class="grid grid-cols-2 gap-2 mb-2"><button id="rg" class="'+BG+'">🔄 Ganti QR</button><button id="dl" class="'+BR+'">Hapus</button></div><p class="text-xs text-slate-500 mb-3">Ganti QR = QR lama tidak berlaku lagi (cetak ulang).</p><button id="sv" class="'+BP+' w-full">Simpan</button>');
    $('#sv').onclick=function(){guard(this,async function(){var f=formData(b);await api('/api/tables/'+t.id,'PUT',{name:f.name,active:f.active});closeModal();go('meja')})};
    $('#rg').onclick=function(){if(!confirm('Ganti QR meja ini?'))return;guard(this,async function(){await api('/api/tables/'+t.id,'PUT',{regen:true});closeModal();toast('QR baru dibuat — cetak ulang');go('meja')})};
    $('#dl').onclick=function(){if(!confirm('Hapus '+t.name+'?'))return;guard(this,async function(){await api('/api/tables/'+t.id,'DELETE');closeModal();go('meja')})}}});
};
VIEWS.printer=async function(v){
  v.innerHTML=backBtn()+'<h2 class="text-xl font-extrabold mb-1">Printer & struk</h2><p class="text-sm text-slate-500 mb-3">Pengaturan disimpan di perangkat ini. Pilih sekali, struk berikutnya langsung tercetak.</p>'+
  '<div class="bg-white rounded-2xl p-4 mb-3" id="pf"><div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Cara cetak utama</div><div class="grid gap-2 mb-3">'+PRN_MODES.map(function(m){return '<label class="flex items-center gap-3 rounded-2xl border-2 p-3 '+(PRN.mode===m[0]?'border-amber-600 bg-amber-50':'border-slate-200')+'"><input type="radio" name="mode" value="'+m[0]+'" '+(PRN.mode===m[0]?'checked':'')+' class="w-5 h-5"><span class="text-2xl">'+m[1]+'</span><span><b class="block">'+m[2]+'</b><small class="text-slate-500">'+m[3]+'</small></span></label>'}).join('')+'</div>'+
  selectField('Lebar kertas thermal','paper',[['58','58 mm (32 karakter)'],['80','80 mm (48 karakter)']],PRN.paper)+
  field('Jumlah salinan','copies',PRN.copies,'number','min="1" max="5"')+
  '<label class="flex items-center gap-2 mb-2 font-semibold"><input type="checkbox" name="auto" '+(PRN.auto?'checked':'')+' class="w-5 h-5"> Cetak struk otomatis setelah bayar</label>'+
  '<label class="flex items-center gap-2 mb-4 font-semibold"><input type="checkbox" name="kitchen" '+(PRN.kitchen?'checked':'')+' class="w-5 h-5"> Cetak order dapur otomatis saat pesanan meja diterima</label>'+
  '<button id="sv" class="'+BP+' w-full">Simpan</button></div>'+
  '<div class="bg-white rounded-2xl p-4 mb-3"><div class="font-extrabold mb-2">🧪 Cetak tes</div><div class="flex flex-wrap gap-2">'+PRN_MODES.map(function(m){return '<button data-t="'+m[0]+'" class="'+BG+'">'+m[1]+' '+m[2].split(' (')[0]+'</button>'}).join('')+'</div></div>'+
  '<div class="bg-white rounded-2xl p-4 mb-3 text-sm text-slate-600 space-y-2"><div class="font-extrabold text-slate-900">Panduan singkat</div><p><b>Printer thermal Bluetooth (paling umum):</b> pasang aplikasi gratis <a class="text-amber-700 font-bold" href="https://play.google.com/store/apps/details?id=ru.a402d.rawbtprinter" target="_blank">RawBT</a>, sambungkan printer sekali di RawBT, lalu pilih mode RawBT di sini.</p><p><b>Bluetooth langsung (BLE):</b> buka JCOFFE di Google Chrome, pilih mode BLE, tap Cetak tes, lalu pilih printer.</p><p><b>Printer PC / USB:</b> buka di laptop/PC, pilih "Printer PC" — dialog cetak muncul, pilih printer thermal atau biasa.</p><p><b>Struk ke pelanggan:</b> tombol 💬 WA mengirim struk + link struk digital.</p>'+(PRN.bleName?'<p>Printer BLE terakhir: <b>'+esc(PRN.bleName)+'</b></p>':'')+'</div>';
  function read(){var f=formData($('#pf'));var r=$('input[name=mode]:checked');PRN.mode=r?r.value:PRN.mode;PRN.paper=+f.paper;PRN.copies=Math.max(1,Math.min(5,+f.copies||1));PRN.auto=!!f.auto;PRN.kitchen=!!f.kitchen;PRN.set=true;prnSave()}
  $$('input[name=mode]').forEach(function(r){r.onchange=function(){read();VIEWS.printer(v)}});
  $('#sv').onclick=function(){read();toast('Pengaturan printer disimpan')};
  $$('[data-t]').forEach(function(b){b.onclick=function(){read();printLines(testLines(),b.dataset.t,{trx:{code:'TES-PRINT',created_at:new Date().toISOString(),cashier:'Kasir',pay_method:'Tunai',items:[{name:'Kopi Susu Gula Aren',qty:2,price:15000,subtotal:30000}],subtotal:30000,discount:0,total:30000,paid:50000,change_amt:20000}})}});
};
VIEWS.profil=async function(v){
  var s=S.me.store;
  v.innerHTML=backBtn()+'<h2 class="text-xl font-extrabold mb-3">Profil toko</h2><div id="pf" class="bg-white rounded-2xl p-4">'+field('Nama toko','name',s.name)+field('Nama pemilik','owner_name',s.owner_name)+field('No. WhatsApp','phone',s.phone,'tel')+field('Alamat (tampil di struk)','address',s.address)+field('Catatan bawah struk','receipt_note',s.receipt_note,'text','placeholder="Terima kasih, datang lagi ya!"')+'<button id="sv" class="'+BP+' w-full">Simpan</button></div>';
  $('#sv').onclick=function(){guard(this,async function(){await api('/api/store','PUT',formData($('#pf')));S.me=await api('/api/me');renderShell();toast('Profil disimpan');go('lainnya')})};
};
VIEWS.telegram=async function(v){
  S.me=await api('/api/me');var on=S.me.store.tg_connected;
  v.innerHTML=backBtn()+'<h2 class="text-xl font-extrabold mb-3">Bot Telegram</h2><div class="bg-white rounded-2xl p-5">'+
   '<div class="text-4xl mb-2">🤖</div><div class="font-extrabold text-lg">@'+esc(S.me.bot_username)+'</div><div class="mb-4 font-bold '+(on?'text-emerald-600':'text-slate-400')+'">'+(on?'✅ Terhubung ke toko ini':'Belum terhubung')+'</div>'+
   '<ul class="text-sm text-slate-600 space-y-1 mb-5"><li>• Notifikasi setiap transaksi + stok menipis</li><li>• Notifikasi pesanan QR meja</li><li>• Laporan harian otomatis jam 21:00 WITA</li><li>• Perintah: /omzet, /omzet bulan, /laris, /stok, /transaksi</li></ul>'+
   '<div id="code"></div><div class="flex flex-wrap gap-2"><button id="cn" class="'+BT+'">'+(on?'Hubungkan ulang':'Hubungkan Telegram')+'</button>'+(on?'<button id="ts" class="'+BG+'">Kirim tes</button><button id="dc" class="'+BR+'">Putuskan</button>':'')+'</div></div>';
  $('#cn').onclick=function(){guard(this,async function(){var d=await api('/api/store/telegram','POST',{});
    $('#code').innerHTML='<div class="bg-slate-50 rounded-2xl p-4 mb-4 text-sm"><p class="mb-2">1. Tap tombol di bawah untuk membuka bot, lalu tekan <b>START</b>.</p><a href="'+esc(d.link)+'" target="_blank" class="block text-center bg-sky-500 text-white font-bold rounded-xl py-3 mb-3">Buka @'+esc(d.bot)+'</a><p>Atau kirim manual ke bot: <b class="font-mono select-all">/start '+esc(d.code)+'</b></p></div>'})};
  if(on){$('#ts').onclick=function(){guard(this,async function(){await api('/api/store/telegram/test','POST',{});toast('Pesan tes terkirim')})};
    $('#dc').onclick=function(){if(!confirm('Putuskan Telegram?'))return;guard(this,async function(){await api('/api/store/telegram','DELETE');go('telegram')})}}
};
init();
`, { print: true });

// ---------------------------------------------------------------- ADMIN (Head Admin)
const ADMIN_HTML = page('Head Admin', `<div id="root"><div class="min-h-screen flex items-center justify-center text-slate-400">Memuat…</div></div>`, String.raw`
var A={tab:'ringkasan',filter:'semua',q:'',stores:[]};
var LABEL={trial:'bg-amber-100 text-amber-800',aktif:'bg-emerald-100 text-emerald-800',expired:'bg-slate-200 text-slate-600',diblokir:'bg-red-100 text-red-700'};
async function init(){
  A.me=await api('/api/me');
  $('#root').innerHTML='<header class="sticky top-0 z-30 bg-[#1c0f0a] text-white px-4 py-3 flex items-center gap-3 shadow"><img src="/icon-192.png" class="w-9 h-9 rounded-xl"><div class="flex-1"><div class="font-extrabold">JCOFFE Head Admin</div><div class="text-[11px] text-amber-200/70">@'+esc(A.me.user.username)+'</div></div><button onclick="logout()" class="text-sm font-bold bg-white/10 rounded-xl px-3 py-2">Keluar</button></header>'+
   (A.me.user.must_change?'<div class="bg-amber-400 text-slate-900 text-sm font-bold px-4 py-2 text-center">⚠️ Kamu masih memakai password default. <button onclick="pwModal(true)" class="underline">Ganti sekarang</button></div>':'')+
   '<main id="view" class="max-w-6xl mx-auto p-4 pb-32"></main><nav class="fixed bottom-0 inset-x-0 z-30 bg-white border-t pb-safe"><div class="max-w-md mx-auto flex">'+
   [['ringkasan','Ringkasan','📊'],['toko','Toko','🏪'],['lisensi','Lisensi','🔑'],['pesan','Pesan','📨'],['setting','Atur','⚙️']].map(function(n){return '<button data-tab="'+n[0]+'" class="nav relative flex-1 pt-2 pb-1 flex flex-col items-center text-[11px] font-bold text-slate-400"><span class="text-xl">'+n[2]+'</span>'+n[1]+(n[0]==='pesan'?'<span id="msgBadge" class="hidden absolute top-1 right-1/4 bg-red-600 text-white text-[10px] font-extrabold rounded-full min-w-[18px] h-[18px] px-1 items-center justify-center"></span>':'')+'</button>'}).join('')+'</div></nav>';
  $$('.nav').forEach(function(b){b.onclick=function(){go(b.dataset.tab)}});
  if(A.me.user.must_change)setTimeout(function(){pwModal(true)},400);
  go('ringkasan');refreshBadge();setInterval(refreshBadge,30000);
}
async function refreshBadge(){try{var d=await api('/api/admin/support');var b=$('#msgBadge');b.textContent=d.unread;b.classList.toggle('hidden',!d.unread);b.classList.toggle('flex',!!d.unread)}catch(e){}}
function go(t){A.tab=t;$$('.nav').forEach(function(b){var on=b.dataset.tab===t;b.classList.toggle('text-amber-700',on);b.classList.toggle('text-slate-400',!on)});var v=$('#view');v.innerHTML='<div class="text-center text-slate-400 py-10">Memuat…</div>';
  Promise.resolve({ringkasan:vRing,toko:vToko,lisensi:vLis,pesan:vPesan,setting:vSet}[t](v)).catch(function(e){v.innerHTML='<div class="bg-red-50 text-red-600 rounded-2xl p-4">'+esc(e.message)+'</div>'})}
function badge(l){return '<span class="text-[11px] font-extrabold px-2.5 py-1 rounded-full '+(LABEL[l]||'')+'">'+l.toUpperCase()+'</span>'}
function waNum(p){return String(p||'').replace(/[^0-9]/g,'').replace(/^0/,'62')}

async function vRing(v){
  var r=await Promise.all([api('/api/admin/stats'),api('/api/admin/stores')]);var s=r[0];A.stores=r[1].stores;
  function card(l,val,cls){return '<div class="bg-white rounded-2xl p-4"><div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">'+l+'</div><div class="text-2xl font-extrabold mt-1 '+(cls||'')+'">'+val+'</div></div>'}
  var soon=A.stores.filter(function(x){return (x.status_label==='trial'||x.status_label==='aktif')&&x.days_left<=3});
  v.innerHTML='<h2 class="text-xl font-extrabold mb-3">Ringkasan Platform</h2><div class="grid grid-cols-2 lg:grid-cols-4 gap-3 mb-3">'+
   card('Total toko',s.stores)+card('Trial',s.trial,'text-amber-600')+card('Aktif (bayar)',s.active,'text-emerald-700')+card('Expired',s.expired,'text-slate-500')+card('Diblokir',s.blocked,'text-red-600')+card('Total user',s.users)+card('Trx hari ini',s.trxToday)+card('Omzet hari ini',rp(s.omzetToday),'text-amber-800 text-lg')+'</div>'+
   '<div class="bg-white rounded-2xl p-4 mb-3"><div class="font-extrabold mb-2">Transaksi semua toko (14 hari)</div><div class="h-52"><canvas id="ch"></canvas></div></div>'+
   '<div class="grid lg:grid-cols-2 gap-3"><div class="bg-white rounded-2xl p-4"><div class="font-extrabold mb-2">⏳ Akan habis ≤ 3 hari ('+soon.length+')</div>'+(soon.length?soon.map(row).join(''):'<div class="text-sm text-slate-400">Tidak ada</div>')+'</div>'+
   '<div class="bg-white rounded-2xl p-4"><div class="font-extrabold mb-2">🆕 Toko terbaru</div>'+(A.stores.slice(0,6).map(row).join('')||'<div class="text-sm text-slate-400">Belum ada toko</div>')+'</div></div>';
  $$('.srow').forEach(function(b){b.onclick=function(){storeModal(A.stores.find(function(x){return String(x.id)===b.dataset.id}))}});
  try{await loadScript('https://cdn.jsdelivr.net/npm/chart.js@4.4.1/dist/chart.umd.min.js','Chart');
   new Chart($('#ch'),{type:'bar',data:{labels:s.daily.map(function(x){return x.d.slice(5)}),datasets:[{label:'Transaksi',data:s.daily.map(function(x){return x.n}),backgroundColor:'#b45309',borderRadius:4}]},options:{maintainAspectRatio:false,plugins:{legend:{display:false}}}})}catch(e){}
}
function row(x){return '<button data-id="'+x.id+'" class="srow w-full text-left flex items-center justify-between py-2 border-b last:border-0"><div class="min-w-0"><div class="font-bold text-sm truncate">'+esc(x.name)+'</div><div class="text-xs text-slate-500">'+esc(x.owner_name||'-')+' · daftar '+fmtD(x.created_at)+'</div></div><div class="text-right">'+badge(x.status_label)+'<div class="text-xs text-slate-500 mt-1">'+(x.status_label==='trial'||x.status_label==='aktif'?'sisa '+x.days_left+' hr':'')+'</div></div></button>'}

async function vToko(v){
  A.stores=(await api('/api/admin/stores')).stores;
  var counts={semua:A.stores.length};A.stores.forEach(function(s){counts[s.status_label]=(counts[s.status_label]||0)+1});
  v.innerHTML='<h2 class="text-xl font-extrabold mb-3">Toko & User</h2><input id="q" value="'+esc(A.q)+'" placeholder="🔍 Cari nama toko / pemilik / no WA / username" class="w-full border border-slate-200 rounded-xl px-3 py-2.5 mb-3 bg-white">'+
   '<div class="flex gap-2 overflow-x-auto no-scrollbar mb-3">'+['semua','trial','aktif','expired','diblokir'].map(function(f){return '<button data-f="'+f+'" class="flt whitespace-nowrap px-4 py-2 rounded-full text-sm font-bold '+(A.filter===f?'bg-slate-900 text-white':'bg-white')+'">'+f.charAt(0).toUpperCase()+f.slice(1)+' ('+(counts[f]||0)+')</button>'}).join('')+'</div><div id="sl" class="grid lg:grid-cols-2 gap-3"></div>';
  $('#q').oninput=function(){A.q=this.value;list()};$$('.flt').forEach(function(b){b.onclick=function(){A.filter=b.dataset.f;vToko(v)}});list();
  function list(){var q=A.q.toLowerCase();var rows=A.stores.filter(function(s){return (A.filter==='semua'||s.status_label===A.filter)&&(!q||[s.name,s.owner_name,s.phone,s.owner_username].join(' ').toLowerCase().indexOf(q)>=0)});
    $('#sl').innerHTML=rows.length?rows.map(function(s){return '<button data-id="'+s.id+'" class="sc text-left bg-white rounded-2xl p-4"><div class="flex justify-between items-start gap-2 mb-2"><div class="min-w-0"><div class="font-extrabold truncate">'+esc(s.name)+'</div><div class="text-xs text-slate-500">'+esc(s.owner_name||'-')+' · @'+esc(s.owner_username||'-')+' · '+esc(s.phone||'-')+'</div></div>'+badge(s.status_label)+'</div>'+
      '<div class="grid grid-cols-4 gap-2 text-center text-xs"><div class="bg-slate-50 rounded-xl py-2"><b class="block text-sm">'+(s.status_label==='trial'||s.status_label==='aktif'?s.days_left:0)+'</b>hari</div><div class="bg-slate-50 rounded-xl py-2"><b class="block text-sm">'+s.users+'</b>user</div><div class="bg-slate-50 rounded-xl py-2"><b class="block text-sm">'+s.trx_all+'</b>trx</div><div class="bg-slate-50 rounded-xl py-2"><b class="block text-sm">'+(s.tg_chat_id?'✅':'—')+'</b>TG</div></div>'+
      '<div class="text-xs text-slate-500 mt-2">Omzet 30 hr: <b>'+rp(s.omzet30)+'</b> · aktif terakhir '+fmtDT(s.last_trx||s.last_login)+'</div></button>'}).join(''):'<div class="text-center text-slate-400 py-8 col-span-full">Tidak ada toko</div>';
    $$('.sc').forEach(function(b){b.onclick=function(){storeModal(A.stores.find(function(x){return String(x.id)===b.dataset.id}))}})}
}
function storeModal(s){
  var b=openModal(s.name,'<div class="text-sm space-y-1 mb-4"><div>Status: '+badge(s.status_label)+'</div><div>Pemilik: <b>'+esc(s.owner_name||'-')+'</b> (@'+esc(s.owner_username||'-')+')</div><div>WA: <b>'+esc(s.phone||'-')+'</b></div><div>Daftar: '+fmtDT(s.created_at)+'</div><div>Trial s/d: '+fmtD(s.trial_end)+'</div><div>Langganan s/d: '+(s.paid_until?fmtD(s.paid_until):'-')+'</div><div>Berakhir efektif: <b>'+(s.end?fmtD(s.end):'-')+'</b></div></div>'+
   (s.phone?'<a target="_blank" href="https://wa.me/'+esc(waNum(s.phone))+'" class="block text-center bg-green-600 text-white rounded-xl py-2.5 font-bold mb-3">💬 Chat WhatsApp pemilik</a>':'')+
   '<div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Trial</div><div class="grid grid-cols-3 gap-2 mb-3"><button data-a="extend_trial" data-d="3" class="act '+BG+'">+3 hari</button><button data-a="extend_trial" data-d="7" class="act '+BG+'">+7 hari</button><button data-a="extend_trial" data-d="14" class="act '+BG+'">+14 hari</button></div>'+
   '<div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Langganan berbayar</div><div class="grid grid-cols-4 gap-2 mb-3"><button data-a="extend_paid" data-d="30" class="act '+BT+'">1 bln</button><button data-a="extend_paid" data-d="90" class="act '+BT+'">3 bln</button><button data-a="extend_paid" data-d="180" class="act '+BT+'">6 bln</button><button data-a="extend_paid" data-d="365" class="act '+BT+'">1 thn</button></div>'+
   '<div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider mb-2">Kontrol</div><div class="grid grid-cols-2 gap-2 mb-3">'+(s.status==='blocked'?'<button data-a="unblock" class="act '+BT+'">🔓 Buka blokir</button>':'<button data-a="block" class="act '+BR+'">🔒 Blokir</button>')+'<button data-a="end_now" class="act '+BG+'">⏹ Hentikan masa aktif</button><button id="rst" class="'+BG+'">🔑 Reset password owner</button><button id="del" class="'+BR+'">🗑 Hapus toko</button></div><div id="out"></div>');
  $$('.act',b).forEach(function(x){x.onclick=function(){if((x.dataset.a==='block'||x.dataset.a==='end_now')&&!confirm('Yakin?'))return;guard(x,async function(){var d=await api('/api/admin/stores/'+s.id,'PUT',{action:x.dataset.a,days:+x.dataset.d||0});closeModal();toast(d.note);go(A.tab)})}});
  $('#rst').onclick=function(){if(!confirm('Reset password owner toko ini?'))return;guard(this,async function(){var d=await api('/api/admin/stores/'+s.id+'/reset-owner','POST',{});$('#out').innerHTML='<div class="bg-amber-50 rounded-xl p-3 text-sm">Username: <b>'+esc(d.username)+'</b><br>Password baru: <b class="font-mono select-all">'+esc(d.password)+'</b><br><span class="text-xs text-slate-500">Kirim ke pemilik toko. Ia akan diminta ganti password.</span></div>'})};
  $('#del').onclick=function(){var n=prompt('Semua data toko akan DIHAPUS PERMANEN. Ketik nama toko persis untuk konfirmasi:\n'+s.name);if(n===null)return;guard(this,async function(){await api('/api/admin/stores/'+s.id,'DELETE',{confirm:n});closeModal();toast('Toko dihapus');go(A.tab)})};
}
var LIC_C={dipost:'bg-violet-100 text-violet-800',baru:'bg-sky-100 text-sky-800',terjual:'bg-amber-100 text-amber-800',terpakai:'bg-emerald-100 text-emerald-800',dicabut:'bg-red-100 text-red-700'};
var LIC_L={dipost:'DI LYNK',baru:'STOK',terjual:'TERJUAL',terpakai:'TERPAKAI',dicabut:'DICABUT'};
function dLabel(d){return d%365===0?(d/365)+' thn':d%30===0?(d/30)+' bln':d+' hr'}
async function vLis(v){
  A.lf=A.lf||'';A.lq=A.lq||'';
  var r=await Promise.all([api('/api/admin/licenses?status='+A.lf+'&q='+encodeURIComponent(A.lq)),api('/api/admin/lynk')]);var d=r[0],L=r[1],c=d.counts;A.lic=d.licenses;
  function card(l,val,cls){return '<div class="bg-white rounded-2xl p-3"><div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">'+l+'</div><div class="text-2xl font-extrabold '+cls+'">'+(val||0)+'</div></div>'}
  v.innerHTML='<h2 class="text-xl font-extrabold mb-3">Lisensi Serial Number</h2>'+
   '<div class="grid grid-cols-2 lg:grid-cols-5 gap-3 mb-3">'+card('Diposting di Lynk',c.dipost,'text-violet-700')+card('Stok webhook',c.baru,'text-sky-700')+card('Terjual',c.terjual,'text-amber-700')+card('Sudah dipakai',c.terpakai,'text-emerald-700')+card('Dicabut',c.dicabut,'text-red-600')+'</div>'+
   (false?'<div class="bg-amber-50 border border-amber-200 text-amber-900 rounded-2xl p-3 text-sm mb-3">⚠️ Stok SN tinggal <b>'+(c.baru||0)+'</b>. Generate lagi (webhook Lynk tetap membuat SN otomatis bila stok habis).</div>':'')+
   '<div class="grid lg:grid-cols-2 gap-3 mb-3"><div class="bg-white rounded-2xl p-4" id="gf"><div class="font-extrabold mb-1">➕ Generate serial number</div><p class="text-xs text-slate-500 mb-3">Buat SN sendiri, lalu salin dan posting di Lynk.id. Pembeli memasukkan SN di aplikasi → toko aktif sesuai masa SN.</p><div class="grid grid-cols-2 gap-2">'+field('Jumlah SN','count','10','number','min="1" max="500"')+selectField('Masa aktif','days',[['30','1 bulan'],['90','3 bulan'],['180','6 bulan'],['365','1 tahun']],'90')+'</div>'+selectField('Untuk','mode',[['lynk','Posting manual di Lynk.id'],['stok','Stok webhook otomatis']],'lynk')+field('Nama batch (opsional)','batch','','text','placeholder="mis. Lynk Desember"')+'<button id="gen" class="'+BP+' w-full">Generate</button></div>'+
   '<div class="bg-white rounded-2xl p-4" id="lk"><div class="font-extrabold mb-1">🔗 Integrasi Lynk.id</div><p class="text-xs text-slate-500 mb-3">Setiap pembayaran sukses di Lynk.id otomatis mengambil 1 SN untuk pembeli, lalu kamu dapat notifikasi Telegram + tombol kirim WA.</p>'+
   '<div class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Webhook URL (tempel di Lynk.id)</div><div class="flex gap-2 mb-3 mt-1"><input readonly value="'+esc(L.webhook_url)+'" class="flex-1 min-w-0 border border-slate-200 rounded-xl px-3 py-2 text-xs font-mono bg-slate-50"><button id="cpw" class="'+BG+'">Salin</button></div>'+
   field('Link produk lisensi di Lynk.id','lynk_url',L.lynk_url,'url','placeholder="https://lynk.id/namakamu/xxxx"')+'<div class="grid grid-cols-2 gap-2">'+field('Kata kunci produk','keyword',L.keyword,'text','placeholder="JCOFFE"')+selectField('Masa aktif default','days',[['30','1 bulan'],['90','3 bulan'],['180','6 bulan'],['365','1 tahun']],String(L.days))+'</div>'+
   '<p class="text-xs text-slate-500 mb-3">Kata kunci: hanya produk Lynk yang judulnya mengandung kata ini yang diberi SN (kosongkan = semua produk). Judul berisi “6 bulan” / “1 tahun” otomatis memakai masa itu.</p>'+
   '<div class="flex flex-wrap gap-2"><button id="svl" class="'+BP+'">Simpan</button><button id="cpk" class="'+BG+'">Salin link klaim</button><button id="cpb" class="'+BG+'">Salin link beli</button><button id="rtk" class="'+BG+'">Ganti token</button></div>'+
   (L.logs.length?'<details class="mt-3"><summary class="text-sm font-bold cursor-pointer">Log webhook ('+L.logs.length+')</summary>'+L.logs.map(function(g){return '<button data-lg="'+g.id+'" class="block w-full text-left text-xs py-1.5 border-b"><b>'+fmtDT(g.created_at)+'</b> · '+esc(g.ref||'-')+'<br><span class="text-slate-500">'+esc(g.result)+'</span></button>'}).join('')+'</details>':'<p class="text-xs text-slate-400 mt-3">Belum ada panggilan webhook.</p>')+'</div></div>'+
   '<div class="bg-white rounded-2xl p-4"><div class="flex flex-wrap gap-2 items-center mb-3"><input id="lq" value="'+esc(A.lq)+'" placeholder="🔍 Cari SN / pembeli / email / toko / batch" class="flex-1 min-w-[200px] border border-slate-200 rounded-xl px-3 py-2.5"><button id="cpa" class="'+BG+'">📋 Salin SN</button><a href="/api/admin/licenses?format=csv&status='+A.lf+'&q='+encodeURIComponent(A.lq)+'" class="'+BG+'">⬇️ CSV</a></div>'+
   '<div class="flex gap-2 overflow-x-auto no-scrollbar mb-3">'+[['','Semua'],['dipost','Di Lynk'],['baru','Stok'],['terjual','Terjual'],['terpakai','Terpakai'],['dicabut','Dicabut']].map(function(f){return '<button data-lf="'+f[0]+'" class="whitespace-nowrap px-4 py-2 rounded-full text-sm font-bold '+(A.lf===f[0]?'bg-slate-900 text-white':'bg-slate-100')+'">'+f[1]+'</button>'}).join('')+'</div>'+
   (A.lic.length?'<div class="divide-y">'+A.lic.map(function(l){return '<button data-li="'+l.id+'" class="w-full text-left py-2.5 flex items-center gap-3"><div class="flex-1 min-w-0"><div class="font-mono font-bold tracking-wide">'+esc(l.code)+'</div><div class="text-xs text-slate-500 truncate">'+dLabel(l.days)+' · '+esc(l.store_name?'🏪 '+l.store_name:l.buyer_name||l.buyer_email?'👤 '+(l.buyer_name||'')+' '+(l.buyer_email||''):l.batch||'')+'</div></div><span class="text-[11px] font-extrabold px-2.5 py-1 rounded-full '+LIC_C[l.status]+'">'+LIC_L[l.status]+'</span></button>'}).join('')+'</div>':'<div class="text-center text-slate-400 py-6">Belum ada serial number. Generate dulu di atas.</div>')+'</div>';
  $('#gen').onclick=function(){guard(this,async function(){var r=await api('/api/admin/licenses','POST',formData($('#gf')));var t=r.codes.join('\n');
    var b=openModal('✅ '+r.codes.length+' SN dibuat ('+dLabel(r.days)+')','<textarea readonly rows="10" class="w-full border rounded-xl p-3 font-mono text-sm mb-3">'+esc(t)+'</textarea><div class="grid grid-cols-2 gap-2"><button id="c1" class="'+BP+'">📋 Salin semua</button><button id="c2" class="'+BG+'">⬇️ Unduh .txt</button></div>'+(r.status==='dipost'?'<div class="bg-violet-50 rounded-xl p-3 text-xs text-violet-900 mt-3"><b>Status: Di Lynk.</b> Salin lalu tempel di produk Lynk.id kamu. SN ini tidak akan diambil webhook, jadi tidak bentrok. Setiap SN hanya bisa dipakai 1 toko.</div>':'<p class="text-xs text-slate-500 mt-3">SN berstatus <b>Stok</b>. Saat ada pembelian di Lynk.id, webhook otomatis mengambil SN dari stok ini.</p>'));
    $('#c1',b).onclick=function(){copyText(t,r.codes.length+' SN disalin')};
    $('#c2',b).onclick=function(){var a=document.createElement('a');a.href=URL.createObjectURL(new Blob([t],{type:'text/plain'}));a.download='SN-JCOFFE-'+r.batch.replace(/[^A-Za-z0-9-]+/g,'_')+'.txt';a.click()};
    vLis(v)})};
  $('#cpw').onclick=function(){copyText(L.webhook_url,'Webhook URL disalin')};
  $('#cpk').onclick=function(){copyText(L.claim_url,'Link klaim disalin')};
  $('#cpb').onclick=function(){copyText(L.buy_short,'Link beli disalin')};
  $('#svl').onclick=function(){guard(this,async function(){await api('/api/admin/lynk','PUT',formData($('#lk')));toast('Pengaturan Lynk disimpan');vLis(v)})};
  $('#rtk').onclick=function(){if(!confirm('Ganti token? URL webhook lama tidak berlaku lagi, perbarui di Lynk.id.'))return;guard(this,async function(){await api('/api/admin/lynk/token','POST',{});vLis(v)})};
  $$('[data-lg]').forEach(function(b){b.onclick=function(){guard(b,async function(){var g=await api('/api/admin/lynk/log/'+b.dataset.lg);var pl=g.payload||'';try{pl=JSON.stringify(JSON.parse(pl),null,2)}catch(e){}openModal('Log webhook','<div class="text-sm mb-2"><b>'+esc(g.result||'')+'</b></div><pre class="text-[11px] bg-slate-50 rounded-xl p-3 overflow-auto max-h-[60vh] whitespace-pre-wrap">'+esc(pl)+'</pre>')})}});
  var tq;$('#lq').oninput=function(){var val=this.value;clearTimeout(tq);tq=setTimeout(function(){A.lq=val;vLis(v).then(function(){var i=$('#lq');i.focus();i.setSelectionRange(val.length,val.length)})},450)};
  $$('[data-lf]').forEach(function(b){b.onclick=function(){A.lf=b.dataset.lf;vLis(v)}});
  $('#cpa').onclick=function(){if(!A.lic.length)return toast('Tidak ada SN');copyText(A.lic.map(function(l){return l.code}).join('\n'),A.lic.length+' SN disalin')};
  $$('[data-li]').forEach(function(b){b.onclick=function(){licModal(A.lic.find(function(x){return String(x.id)===b.dataset.li}),v)}});
}
function licModal(l,v){
  var info=[['Status','<span class="text-[11px] font-extrabold px-2.5 py-1 rounded-full '+LIC_C[l.status]+'">'+LIC_L[l.status]+'</span>'],['Masa aktif',dLabel(l.days)],['Batch',esc(l.batch||'-')],['Dibuat',fmtDT(l.created_at)]];
  if(l.sold_at)info.push(['Pembeli',esc((l.buyer_name||'-')+' · '+(l.buyer_phone||'-'))],['Email',esc(l.buyer_email||'-')],['Order Lynk',esc(l.order_ref||'-')],['Terjual',fmtDT(l.sold_at)]);
  if(l.used_at)info.push(['Dipakai toko','<b>'+esc(l.store_name||'-')+'</b>'],['Oleh',esc(l.used_by||'-')],['Tanggal',fmtDT(l.used_at)]);
  var canSell=l.status==='baru'||l.status==='dipost'||l.status==='terjual';
  var b=openModal(l.code,'<div class="text-sm divide-y mb-4">'+info.map(function(i){return '<div class="flex justify-between gap-3 py-1.5"><span class="text-slate-500">'+i[0]+'</span><span class="text-right">'+i[1]+'</span></div>'}).join('')+'</div>'+
   '<button id="cp" class="'+BG+' w-full mb-3">📋 Salin serial number</button>'+
   (canSell?'<div id="sf" class="bg-amber-50 rounded-2xl p-3 mb-3"><div class="font-extrabold text-sm mb-2">📲 Kirim ke pembeli (manual)</div>'+field('Nama pembeli','buyer_name',l.buyer_name||'')+field('No. WhatsApp','buyer_phone',l.buyer_phone||'','tel','placeholder="08xxxxxxxxxx"')+field('Email (untuk halaman klaim)','buyer_email',l.buyer_email||'','email')+field('No. order Lynk (opsional)','order_ref',l.order_ref||'')+'<button id="sell" class="w-full bg-green-600 text-white rounded-xl py-3 font-bold">Tandai terjual & kirim WA</button></div>':'')+
   '<div class="grid grid-cols-2 gap-2">'+(l.status==='terjual'?'<button data-x="unsell" class="'+BG+'">↩️ Kembalikan ke stok</button>':'')+(canSell?'<button data-x="revoke" class="'+BR+'">⛔ Cabut SN</button>':'')+(l.status==='dicabut'?'<button data-x="restore" class="'+BG+'">♻️ Pulihkan</button>':'')+'</div>');
  $('#cp',b).onclick=function(){copyText(l.code,'SN disalin')};
  if($('#sell',b))$('#sell',b).onclick=function(){var f=formData($('#sf',b));if(!f.buyer_phone&&!f.buyer_email){toast('Isi WA atau email pembeli',true);return}
    guard(this,async function(){var d=await api('/api/admin/licenses/'+l.id,'PUT',Object.assign({action:'sell'},f));closeModal();toast('SN ditandai terjual');if(d.wa_link)window.open(d.wa_link,'_blank');else copyText(d.message,'Pesan untuk pembeli disalin');vLis(v)})};
  $$('[data-x]',b).forEach(function(x){x.onclick=function(){if(x.dataset.x==='revoke'&&!confirm('Cabut SN ini? SN tidak bisa dipakai aktivasi.'))return;guard(x,async function(){await api('/api/admin/licenses/'+l.id,'PUT',{action:x.dataset.x});closeModal();toast('Berhasil');vLis(v)})}});
}
async function vPesan(v){
  var d=await api('/api/admin/support');
  v.innerHTML='<div class="flex justify-between items-center mb-3"><h2 class="text-xl font-extrabold">Pesan dari toko</h2>'+(d.unread?'<button id="ra" class="'+BG+'">Tandai semua dibaca</button>':'')+'</div>'+
   (d.messages.length?d.messages.map(function(m){var s=A.stores.find(function(x){return x.id===m.store_id})||{};return '<div class="bg-white rounded-2xl p-4 mb-2 '+(m.is_read?'':'ring-2 ring-amber-400')+'"><div class="flex justify-between gap-2"><div><div class="font-extrabold">'+esc(m.store_name)+'</div><div class="text-xs text-slate-500">'+esc(m.user_name)+' · '+fmtDT(m.created_at)+'</div></div><span class="text-[11px] font-bold bg-slate-100 rounded-full px-2 py-1 h-fit">'+esc(m.category)+'</span></div><p class="text-sm mt-2 whitespace-pre-line">'+esc(m.message)+'</p><div class="flex gap-2 mt-3">'+(s.phone?'<a target="_blank" href="https://wa.me/'+esc(waNum(s.phone))+'" class="'+B+' bg-green-600 text-white">💬 Balas WA</a>':'')+(m.is_read?'':'<button data-r="'+m.id+'" class="'+BG+'">Tandai dibaca</button>')+'</div></div>'}).join(''):'<div class="bg-white rounded-2xl p-6 text-center text-slate-500">Belum ada pesan. Pesan dari tombol 💬 di aplikasi toko akan muncul di sini (dan di Telegram admin).</div>');
  if(!A.stores.length)try{A.stores=(await api('/api/admin/stores')).stores}catch(e){}
  if($('#ra'))$('#ra').onclick=function(){guard(this,async function(){await api('/api/admin/support/read-all','POST',{});refreshBadge();vPesan(v)})};
  $$('[data-r]').forEach(function(b){b.onclick=function(){guard(b,async function(){await api('/api/admin/support/'+b.dataset.r,'PUT',{});refreshBadge();vPesan(v)})}});
}
async function vSet(v){
  var s=await api('/api/admin/settings');var link='https://t.me/'+s.bot_username+'?start='+s.admin_link_code;
  v.innerHTML='<h2 class="text-xl font-extrabold mb-3">Pengaturan</h2>'+
  '<div class="bg-white rounded-2xl p-4 mb-3" id="gen"><div class="font-extrabold mb-3">Info untuk toko</div>'+field('No. WhatsApp Head Admin (628xxx)','admin_wa',s.admin_wa,'tel')+'<label class="block mb-3"><span class="text-[11px] font-bold text-slate-500 uppercase tracking-wider">Teks harga langganan</span><textarea name="price_text" rows="3" class="mt-1 w-full border border-slate-200 rounded-xl px-3 py-2.5" placeholder="Paket bulanan Rp 50.000 / Tahunan Rp 500.000">'+esc(s.price_text)+'</textarea></label><button id="sv" class="'+BP+' w-full">Simpan</button></div>'+
  '<div class="bg-white rounded-2xl p-4 mb-3" id="apkf"><div class="font-extrabold mb-1">📲 Update aplikasi (APK)</div><p class="text-xs text-slate-500 mb-3">Pengguna APK versi lama akan melihat tombol Update. Kosongkan untuk memakai bawaan (v'+s.apk.version+').</p>'+field('Versi terbaru','apk_version',s.apk.version,'number')+field('Link unduh APK','apk_url',s.apk.url)+field('Catatan rilis','apk_notes',s.apk.notes)+'<button id="sva" class="'+BP+' w-full">Simpan info APK</button></div>'+
  '<div class="bg-white rounded-2xl p-4 mb-3"><div class="font-extrabold mb-2">🤖 Bot Telegram @'+esc(s.bot_username)+'</div><div class="text-sm space-y-1 mb-3"><div>Token bot: '+(s.tg_token_set?'✅ terpasang':'❌ belum diisi')+'</div><div>Webhook: '+(s.tg_webhook?'✅ '+esc(s.tg_webhook):'❌ belum dipasang')+'</div><div>Chat admin: '+(s.tg_admin_linked?'✅ terhubung':'❌ belum')+'</div></div>'+
  (s.tg_token_from_secret?'':'<div id="tkf" class="bg-slate-50 rounded-xl p-3 mb-3">'+field('Token bot dari @BotFather','token','','text','autocapitalize="none" autocomplete="off" placeholder="123456789:AAH..."')+'<button id="tks" class="'+BT+' w-full">'+(s.tg_token_set?'Ganti token & aktifkan ulang':'1. Simpan token & aktifkan bot')+'</button></div>')+
  '<div class="flex flex-wrap gap-2 mb-3"><a href="'+esc(link)+'" target="_blank" class="'+B+' bg-sky-500 text-white">2. Hubungkan chat admin</a><button id="wh" class="'+BG+'">Pasang ulang webhook</button><button id="tt" class="'+BG+'">Kirim tes</button><button id="rd" class="'+BG+'">Kirim laporan harian sekarang</button></div>'+
  '<div class="text-xs text-slate-500">Kode admin manual: <b class="font-mono select-all">/start '+esc(s.admin_link_code)+'</b><br>'+esc(s.cron_hint)+'</div></div>'+
  '<div class="bg-white rounded-2xl p-4 mb-3"><div class="font-extrabold mb-2">Akun & tautan</div><div class="flex flex-wrap gap-2"><button id="cp" class="'+BP+'">🔑 Ganti password</button><a href="/promo" target="_blank" class="'+BG+'">🌐 Halaman promo</a></div></div>';
  $('#sv').onclick=function(){guard(this,async function(){await api('/api/admin/settings','PUT',formData($('#gen')));toast('Tersimpan')})};
  $('#sva').onclick=function(){guard(this,async function(){await api('/api/admin/settings','PUT',formData($('#apkf')));toast('Info APK disimpan')})};
  $('#wh').onclick=function(){guard(this,async function(){await api('/api/admin/telegram/setup','POST',{});toast('Webhook terpasang');go('setting')})};
  if($('#tks'))$('#tks').onclick=function(){guard(this,async function(){var d=await api('/api/admin/telegram/token','POST',formData($('#tkf')));toast('Bot @'+d.bot_username+' aktif ✅');go('setting')})};
  $('#tt').onclick=function(){guard(this,async function(){await api('/api/admin/telegram/test','POST',{});toast('Tes terkirim')})};
  $('#rd').onclick=function(){guard(this,async function(){await api('/api/admin/run-daily','POST',{});toast('Laporan dikirim')})};
  $('#cp').onclick=function(){pwModal(false)};
}
init();
`);

// ---------------------------------------------------------------- halaman pelanggan: pesan dari QR meja
const ORDER_HTML = page('Pesan dari meja', `<div id="root" class="max-w-xl mx-auto"><div class="min-h-screen flex items-center justify-center text-slate-400">Memuat menu…</div></div>`, String.raw`
var T=location.pathname.split('/').pop(),O={menu:[],cart:{},cat:'Semua'};
var KEY='jc_order_'+T;
function saveOrd(id){try{localStorage.setItem(KEY,JSON.stringify({id:id,t:Date.now()}))}catch(e){}}
function lastOrd(){try{var o=JSON.parse(localStorage.getItem(KEY)||'null');if(o&&Date.now()-o.t<3*3600000)return o}catch(e){}return null}
async function init(){
  try{var d=await api('/api/public/menu?t='+T)}catch(e){$('#root').innerHTML='<div class="min-h-screen flex flex-col items-center justify-center p-8 text-center"><div class="text-5xl mb-3">😕</div><div class="font-extrabold text-lg">'+esc(e.message)+'</div></div>';return}
  O.store=d.store;O.table=d.table;O.menu=d.menu;
  var lo=lastOrd();if(lo){showStatus(lo.id);return}
  render();
}
function render(){
  var cats=['Semua'].concat(Array.from(new Set(O.menu.map(function(m){return m.category||'Lainnya'}))));
  var list=O.menu.filter(function(m){return O.cat==='Semua'||(m.category||'Lainnya')===O.cat});
  var n=0,tot=0;Object.keys(O.cart).forEach(function(id){var m=O.menu.find(function(x){return String(x.id)===id});if(m){n+=O.cart[id];tot+=m.price*O.cart[id]}});
  $('#root').innerHTML='<header class="coffee-bg text-white px-5 pt-6 pb-8 rounded-b-[2rem]"><div class="flex items-center gap-3"><img src="/logo.png" class="w-12 h-12"><div><div class="text-xl font-extrabold">'+esc(O.store.name)+'</div><div class="text-amber-200 text-sm">'+esc(O.store.address)+'</div></div></div><div class="mt-4 inline-flex items-center gap-2 bg-white/15 rounded-full px-4 py-2 font-bold">🪑 '+esc(O.table.name)+'</div></header>'+
   '<div class="px-4 -mt-4"><div class="flex gap-2 overflow-x-auto no-scrollbar mb-3">'+cats.map(function(c){return '<button data-c="'+esc(c)+'" class="whitespace-nowrap px-4 py-2 rounded-full text-sm font-bold shadow '+(c===O.cat?'bg-amber-700 text-white':'bg-white text-slate-600')+'">'+esc(c)+'</button>'}).join('')+'</div>'+
   (list.length?list.map(function(m){var q=O.cart[m.id]||0;return '<div class="bg-white rounded-2xl p-4 mb-2 flex items-center gap-3 shadow-sm"><div class="w-12 h-12 rounded-xl bg-amber-100 text-amber-800 flex items-center justify-center font-extrabold text-lg">'+esc(m.name.charAt(0))+'</div><div class="flex-1 min-w-0"><div class="font-bold">'+esc(m.name)+'</div><div class="text-amber-800 font-extrabold text-sm">'+rp(m.price)+'</div></div>'+(q?'<div class="flex items-center gap-2"><button data-m="'+m.id+'" data-d="-1" class="q w-9 h-9 rounded-xl bg-slate-100 font-extrabold text-lg">−</button><b class="w-5 text-center">'+q+'</b><button data-m="'+m.id+'" data-d="1" class="q w-9 h-9 rounded-xl bg-amber-700 text-white font-extrabold text-lg">+</button></div>':'<button data-m="'+m.id+'" data-d="1" class="q px-4 h-9 rounded-xl bg-amber-700 text-white font-bold">Tambah</button>')+'</div>'}).join(''):'<div class="text-center text-slate-400 py-10">Menu belum tersedia</div>')+'<div class="h-28"></div></div>'+
   (n?'<div class="fixed bottom-0 inset-x-0 p-4 pb-safe"><button id="co" class="max-w-xl mx-auto w-full flex justify-between items-center bg-slate-900 text-white rounded-2xl px-5 py-4 shadow-2xl"><span class="font-bold">🛒 '+n+' item</span><span class="font-extrabold">'+rp(tot)+' · Pesan →</span></button></div>':'');
  $$('[data-c]').forEach(function(b){b.onclick=function(){O.cat=b.dataset.c;render()}});
  $$('.q').forEach(function(b){b.onclick=function(){var id=b.dataset.m;O.cart[id]=(O.cart[id]||0)+Number(b.dataset.d);if(O.cart[id]<=0)delete O.cart[id];render()}});
  if($('#co'))$('#co').onclick=checkout;
}
function checkout(){
  var lines=Object.keys(O.cart).map(function(id){var m=O.menu.find(function(x){return String(x.id)===id});return {m:m,q:O.cart[id]}}).filter(function(l){return l.m});
  var tot=lines.reduce(function(a,l){return a+l.m.price*l.q},0);
  var b=openModal('Konfirmasi pesanan','<div class="mb-3">'+lines.map(function(l){return '<div class="flex justify-between py-1"><span><b>'+l.q+'×</b> '+esc(l.m.name)+'</span><span>'+rp(l.m.price*l.q)+'</span></div>'}).join('')+'<div class="flex justify-between font-extrabold border-t mt-2 pt-2"><span>Total</span><span>'+rp(tot)+'</span></div></div>'+
   field('Nama kamu','customer','','text','placeholder="Supaya pesanan mudah dipanggil"')+field('Catatan (opsional)','note','','text','placeholder="Less sugar, tanpa es, dll"')+
   '<p class="text-xs text-slate-500 mb-3">Pembayaran dilakukan di kasir. Pesanan langsung masuk ke kasir/dapur.</p><button id="send" class="'+BT+' w-full py-4 text-base">Kirim pesanan</button>');
  $('#send').onclick=function(){guard(this,async function(){var f=formData(b);var d=await api('/api/public/order','POST',{t:T,customer:f.customer,note:f.note,items:lines.map(function(l){return {menu_id:l.m.id,qty:l.q}})});O.cart={};saveOrd(d.id);closeModal();showStatus(d.id)})};
}
var stTimer=null;
async function showStatus(id){
  if(stTimer)clearTimeout(stTimer);
  var d;try{d=await api('/api/public/order?t='+T+'&id='+id)}catch(e){try{localStorage.removeItem(KEY)}catch(x){}render();return}
  var o=d.order,st=o.status;
  var steps=[['baru','📨','Pesanan terkirim','Menunggu kasir menerima'],['diproses','☕','Sedang dibuat','Barista sedang menyiapkan pesananmu'],['selesai','✅','Selesai','Terima kasih! Selamat menikmati']];
  var idx=st==='baru'?0:st==='diproses'?1:st==='selesai'?2:-1;
  $('#root').innerHTML='<header class="coffee-bg text-white px-5 pt-6 pb-8 rounded-b-[2rem] text-center"><img src="/logo.png" class="w-16 h-16 mx-auto mb-2"><div class="text-xl font-extrabold">'+esc(O.store.name)+'</div><div class="text-amber-200">🪑 '+esc(o.table_name)+' · '+esc(o.customer)+'</div></header><div class="p-4 -mt-4">'+
   (st==='ditolak'?'<div class="bg-white rounded-2xl p-6 text-center shadow"><div class="text-5xl mb-2">😔</div><div class="font-extrabold text-lg">Pesanan tidak bisa diproses</div><div class="text-slate-500 text-sm">Silakan tanya ke kasir.</div></div>':
   '<div class="bg-white rounded-2xl p-5 shadow">'+steps.map(function(s,i){var on=i<=idx;return '<div class="flex items-center gap-3 py-2 '+(on?'':'opacity-40')+'"><div class="w-11 h-11 rounded-full flex items-center justify-center text-xl '+(on?'bg-amber-100':'bg-slate-100')+'">'+s[1]+'</div><div><div class="font-extrabold">'+s[2]+'</div><div class="text-xs text-slate-500">'+s[3]+'</div></div></div>'}).join('')+'</div>')+
   '<div class="bg-white rounded-2xl p-4 mt-3 shadow">'+o.items.map(function(i){return '<div class="flex justify-between py-1 text-sm"><span><b>'+i.qty+'×</b> '+esc(i.name)+'</span><span>'+rp(i.price*i.qty)+'</span></div>'}).join('')+'<div class="flex justify-between font-extrabold border-t mt-2 pt-2"><span>Total (bayar di kasir)</span><span>'+rp(o.total)+'</span></div></div>'+
   '<button id="again" class="'+BG+' w-full mt-3 py-3">+ Pesan lagi</button><p class="text-center text-xs text-slate-400 mt-4">Powered by JCOFFE POS</p></div>';
  $('#again').onclick=function(){try{localStorage.removeItem(KEY)}catch(e){}render()};
  if(st==='baru'||st==='diproses')stTimer=setTimeout(function(){showStatus(id)},5000);
}
init();
`);

// ---------------------------------------------------------------- lembar cetak QR meja
const QR_PRINT_HTML = page('QR Meja', `<div class="qwrap max-w-5xl mx-auto p-6"><div class="flex flex-wrap gap-3 items-center justify-between mb-6 print:hidden" id="bar"><div><h1 class="text-2xl font-extrabold">QR code meja</h1><p class="text-slate-500 text-sm">Cetak di kertas A4, gunting, lalu tempel di setiap meja.</p></div><button onclick="window.print()" class="px-6 py-3 rounded-xl font-bold bg-amber-700 text-white">🖨️ Cetak</button></div><div id="grid" class="grid grid-cols-2 gap-5"></div></div>
<style>@media print{body>div.qwrap{display:block!important}#bar{display:none!important}.qcard{break-inside:avoid}@page{size:A4;margin:10mm}}</style>`, String.raw`
var D=__QR_DATA__;
loadScript('/qr.js','qrcode').then(function(){
  $('#grid').innerHTML=D.tables.length?D.tables.map(function(t){return '<div class="qcard border-2 border-amber-800 rounded-3xl p-5 text-center bg-white"><div class="flex items-center justify-center gap-2 mb-1"><img src="/logo.png" class="w-10 h-10"><div class="font-extrabold text-lg">'+esc(D.store)+'</div></div><div class="text-amber-800 font-bold text-sm mb-2">Scan untuk lihat menu & pesan</div><div class="mx-auto w-52 h-52 [&>svg]:w-full [&>svg]:h-full">'+qrSvg(t.url,5)+'</div><div class="mt-2 text-3xl font-extrabold">'+esc(t.name)+'</div><div class="text-xs text-slate-500 mt-1">Bayar di kasir · JCOFFE POS</div></div>'}).join(''):'<div class="col-span-2 text-center text-slate-500">Belum ada meja aktif.</div>';
  if(/print=1/.test(location.search))setTimeout(function(){window.print()},500);
});
`);

// ---------------------------------------------------------------- struk digital publik
const RECEIPT_HTML = page('Struk', `<div class="min-h-screen p-4 flex justify-center"><div id="r" class="bg-white shadow rounded-2xl p-5 w-full max-w-sm"></div></div>`, String.raw`
var R=__RCPT__,t=R.trx,s=R.store;
window.S={me:{store:s}};
t.items=t.items||[];
var mode=(location.search.match(/print=(\w+)/)||[])[1];
if(mode==='80')PRN.paper=80;else PRN.paper=58;
$('#r').innerHTML='<div class="text-center mb-3"><img src="/logo.png" class="w-14 h-14 mx-auto"><div class="font-extrabold text-lg">'+esc(s.name)+'</div><div class="text-xs text-slate-500">'+esc(s.address||'')+'</div></div><pre class="text-[11px] font-mono whitespace-pre-wrap bg-stone-50 rounded-xl p-3">'+esc(linesText(receiptLines(t)))+'</pre><div class="grid grid-cols-3 gap-2 mt-3"><button data-p="58" class="'+BG+'">🖨️ 58mm</button><button data-p="80" class="'+BG+'">🖨️ 80mm</button><button data-p="a4" class="'+BG+'">📄 A4</button></div>';
$$('[data-p]').forEach(function(b){b.onclick=function(){go(b.dataset.p)}});
function go(m){if(m==='a4'){$('#print-area').innerHTML=a4Html(t);setTimeout(function(){window.print()},60)}else{PRN.paper=+m;browserPrint(receiptLines(t),PRN.paper)}}
if(mode)setTimeout(function(){go(mode)},400);
`, { print: true });

// ---------------------------------------------------------------- PROMO / unduh aplikasi
const PROMO_HTML = page('Aplikasi Kasir Coffee Shop & Warkop', `
<header class="coffee-bg text-white">
 <nav class="max-w-6xl mx-auto px-5 py-4 flex items-center justify-between"><a href="/promo" class="flex items-center gap-2"><img src="/logo.png" class="w-10 h-10"><b class="text-lg tracking-wide">JCOFFE POS</b></a><a href="/" class="text-sm font-bold bg-white/10 rounded-xl px-4 py-2">Masuk</a></nav>
 <div class="max-w-6xl mx-auto px-5 pt-8 pb-16 grid lg:grid-cols-2 gap-10 items-center">
  <div><span class="inline-block bg-amber-400/20 text-amber-200 text-xs font-bold rounded-full px-3 py-1 mb-4">☕ Untuk coffee shop, warkop & kafe</span>
   <h1 class="text-4xl sm:text-5xl font-extrabold leading-tight">Kasir pintar, stok terkendali, <span class="text-amber-400">pesanan meja otomatis.</span></h1>
   <p class="mt-4 text-amber-100/80 text-lg">JCOFFE POS: kasir cepat, resep potong stok otomatis, pesan lewat QR meja dengan alarm, struk Bluetooth, laporan laba rugi, dan notifikasi Telegram. Gratis trial 14 hari.</p>
   <div class="mt-7 flex flex-wrap gap-3"><a href="/jcoffe-pos.apk" class="px-6 py-4 rounded-2xl font-extrabold bg-amber-400 text-slate-900 shadow-xl">📲 Unduh APK Android</a><button id="demo" class="px-6 py-4 rounded-2xl font-extrabold bg-white text-slate-900">🎮 Coba demo</button><a href="/daftar" class="px-6 py-4 rounded-2xl font-extrabold border-2 border-white/40">Daftar gratis</a></div>
   <div class="mt-3 flex flex-wrap gap-3 text-sm"><a href="/beli" class="px-5 py-3 rounded-2xl font-extrabold bg-[#2a160d] text-amber-300 border border-amber-400/40">🔑 Beli lisensi 3 bulan</a><a href="/klaim" class="px-5 py-3 rounded-2xl font-bold text-amber-100 underline">Sudah beli? Ambil serial number</a></div>
   <p class="mt-3 text-xs text-amber-100/60">Gratis 14 hari · tanpa kartu kredit · bisa dipakai di HP, tablet & laptop</p></div>
  <div class="relative mx-auto w-full max-w-sm"><div class="absolute -inset-6 bg-amber-500/20 blur-3xl rounded-full"></div>
   <div class="relative bg-white text-slate-800 rounded-[2rem] shadow-2xl p-4 border-8 border-slate-900">
    <div class="bg-[#1c0f0a] text-white rounded-2xl px-4 py-3 flex items-center gap-2 mb-3"><img src="/icon-192.png" class="w-8 h-8"><b class="flex-1">JCOFFE Cabang 1</b><span class="text-[10px] bg-amber-400 text-slate-900 font-bold rounded-full px-2 py-0.5">Trial 14 hari</span></div>
    <div class="grid grid-cols-2 gap-2 mb-3">${['Es Kopi Susu|Rp 18.000', 'Americano|Rp 15.000', 'Caramel Latte|Rp 22.000', 'Croissant|Rp 20.000'].map((x) => `<div class="bg-amber-50 rounded-xl p-3"><div class="font-bold text-sm">${x.split('|')[0]}</div><div class="text-amber-800 font-extrabold text-sm">${x.split('|')[1]}</div></div>`).join('')}</div>
    <div class="bg-red-600 text-white rounded-2xl p-3 text-center font-extrabold mb-3"><span class="shake">🛎️</span> PESANAN BARU · Meja 3</div>
    <div class="bg-slate-900 text-white rounded-2xl px-4 py-3 flex justify-between font-bold"><span>🛒 3 item</span><span>Rp 58.000 →</span></div>
   </div></div>
 </div>
</header>
<section class="max-w-6xl mx-auto px-5 py-16"><h2 class="text-3xl font-extrabold text-center mb-2">Semua yang dibutuhkan coffee shop</h2><p class="text-center text-slate-500 mb-10">Dirancang dari kebutuhan nyata warkop & kafe di Indonesia.</p>
 <div class="grid sm:grid-cols-2 lg:grid-cols-3 gap-4">${[
   ['🛒', 'Kasir super cepat', 'Tap menu, pilih promo, bayar Tunai/QRIS/Transfer, kembalian otomatis.'],
   ['🪑', 'Pesan lewat QR meja', 'Pelanggan scan QR, pilih menu, pesanan langsung masuk ke kasir.'],
   ['🔊', 'Alarm pesanan keras', 'Bunyi sirene + getar + suara “Pesanan baru, Meja 3” — tidak ada pesanan terlewat.'],
   ['🖨️', 'Cetak struk lengkap', 'Printer Bluetooth (RawBT/BLE), USB/PC 58–80 mm, nota A4, order dapur, struk digital WA.'],
   ['🧪', 'Resep & HPP otomatis', 'Setiap menu wajib punya resep — stok bahan terpotong otomatis, HPP & margin akurat.'],
   ['📦', 'Stok & peringatan', 'Catat stok masuk/keluar, peringatan bahan menipis ke Telegram.'],
   ['👥', 'Role & hak akses', 'Owner, Operational Manager, Admin, Supervisor, Kasir — hak akses bisa diatur owner.'],
   ['📊', 'Laporan laba rugi', 'Omzet, HPP, laba, margin, jam ramai, menu terlaris, ekspor Excel.'],
   ['🤖', 'Bot Telegram', 'Notifikasi transaksi & pesanan, laporan harian jam 21:00, perintah /omzet /stok.'],
 ].map((f) => `<div class="bg-white rounded-3xl p-6 shadow-sm"><div class="text-3xl mb-3">${f[0]}</div><div class="font-extrabold text-lg mb-1">${f[1]}</div><p class="text-slate-500 text-sm">${f[2]}</p></div>`).join('')}</div></section>
<section class="bg-white"><div class="max-w-6xl mx-auto px-5 py-16 grid lg:grid-cols-3 gap-6 text-center">${[
   ['1', 'Unduh & daftar', 'Pasang APK atau buka di browser, daftar toko — langsung trial 14 hari.'],
   ['2', 'Isi bahan & menu', 'Masukkan bahan baku, buat menu beserta resep, cetak QR meja.'],
   ['3', 'Mulai jualan', 'Terima pesanan kasir & QR meja, pantau omzet dari HP kapan saja.'],
 ].map((s) => `<div><div class="mx-auto w-14 h-14 rounded-2xl bg-amber-700 text-white text-2xl font-extrabold flex items-center justify-center mb-3">${s[0]}</div><div class="font-extrabold text-lg">${s[1]}</div><p class="text-slate-500 text-sm mt-1">${s[2]}</p></div>`).join('')}</div></section>
<section class="max-w-3xl mx-auto px-5 py-16"><h2 class="text-3xl font-extrabold text-center mb-8">Pertanyaan umum</h2>${[
   ['Apakah benar gratis?', 'Ya, trial 14 hari penuh tanpa kartu kredit. Setelah trial, kamu tetap bisa bertransaksi; fitur lain dibuka dengan lisensi.'],
   ['Bagaimana cara membeli lisensi?', 'Beli lisensi 3 bulan di toko Lynk.id kami (tombol Beli lisensi). Setiap pembelian mendapat 1 serial number. Buka aplikasi → tap badge Trial / menu Lainnya → Lisensi → masukkan serial number. Sisa trial tidak hangus.'],
   ['Serial number belum saya terima?', 'Buka halaman Ambil Serial Number (/klaim), isi email & nomor WhatsApp yang dipakai saat membeli di Lynk.id. Atau chat admin di WhatsApp 0813-4064-173.'],
   ['Printer apa yang didukung?', 'Hampir semua printer thermal Bluetooth 58/80 mm (lewat aplikasi gratis RawBT), printer BLE, printer USB/PC, dan printer biasa untuk nota A4.'],
   ['Apakah data aman?', 'Data tersimpan di server cloud (Cloudflare), bukan di HP. Ganti HP pun data tetap ada.'],
   ['Bagaimana update aplikasi?', 'Tampilan & fitur ter-update otomatis dari server. Jika ada versi APK baru, aplikasi menampilkan tombol Update.'],
 ].map((q) => `<details class="bg-white rounded-2xl p-5 mb-3 shadow-sm"><summary class="font-extrabold cursor-pointer">${q[0]}</summary><p class="text-slate-600 mt-2 text-sm">${q[1]}</p></details>`).join('')}</section>
<section class="coffee-bg text-white"><div class="max-w-4xl mx-auto px-5 py-16 text-center"><img src="/logo.png" class="w-24 h-24 mx-auto mb-4"><h2 class="text-3xl font-extrabold">Siap bikin kafemu lebih rapi?</h2><p class="text-amber-100/80 mt-2">Unduh sekarang, coba gratis 14 hari.</p><div class="mt-6 flex flex-wrap gap-3 justify-center"><a href="/jcoffe-pos.apk" class="px-6 py-4 rounded-2xl font-extrabold bg-amber-400 text-slate-900">📲 Unduh APK</a><a href="https://wa.me/628134064173?text=Halo%20admin%20JCOFFE%20POS%2C%20saya%20mau%20tanya%20aplikasinya" target="_blank" class="px-6 py-4 rounded-2xl font-extrabold bg-green-600">💬 Tanya via WhatsApp</a></div>
 <p class="text-xs text-amber-100/50 mt-8">© 2026 JCOFFE POS · J-DATA Digital Solution</p></div></section>`, String.raw`
$('#demo').onclick=function(){var b=this;guard(b,async function(){b.textContent='Menyiapkan demo…';try{var d=await api('/api/demo','POST',{});location.href=d.redirect}catch(e){b.textContent='🎮 Coba demo';toast(e.message,true)}})};
`, { head: '<meta name="description" content="JCOFFE POS — aplikasi kasir coffee shop & warkop: pesan QR meja dengan alarm, resep potong stok otomatis, cetak struk Bluetooth, laporan laba rugi, bot Telegram. Gratis trial 14 hari."><meta property="og:title" content="JCOFFE POS — Aplikasi Kasir Coffee Shop"><meta property="og:description" content="Kasir, QR meja, stok & resep, struk Bluetooth, laporan. Gratis 14 hari."><meta property="og:image" content="/logo.png">' });

// ---------------------------------------------------------------- KLAIM SERIAL NUMBER (pembeli Lynk.id)
const CLAIM_HTML = page('Ambil Serial Number', `${AUTH_BG}
<div class="min-h-screen flex items-center justify-center p-5">
 <div class="w-full max-w-sm bg-white/95 rounded-[2rem] shadow-2xl px-7 py-8 border-t-4 border-amber-600">
  ${LOGO}
  <h1 class="text-2xl font-extrabold text-center text-slate-900">Ambil Serial Number</h1>
  <p class="text-center text-sm text-slate-500 mt-1 mb-5">Untuk pembeli lisensi JCOFFE POS di Lynk.id</p>
  <form id="f"><div id="fields"></div><div id="err" class="hidden mb-3 bg-red-50 border border-red-200 text-red-600 font-semibold text-center rounded-2xl py-3 px-3 text-sm"></div>
  <button id="btn" class="w-full bg-amber-700 text-white rounded-2xl py-4 font-extrabold tracking-wider">TAMPILKAN SERIAL NUMBER</button></form>
  <div id="res" class="hidden"></div>
  <p class="text-center text-xs text-slate-500 mt-5">Belum beli? <a href="/beli" class="text-amber-700 font-extrabold">Beli lisensi</a> · Bantuan: <a href="https://wa.me/628134064173" class="text-green-700 font-extrabold">WhatsApp admin</a></p>
 </div>
</div>`, String.raw`
$('#fields').innerHTML=field('Email saat membeli di Lynk.id','email','','email','required autocomplete="email" placeholder="nama@gmail.com"')+field('Nomor WhatsApp saat membeli','phone','','tel','required placeholder="08xxxxxxxxxx"');
$('#f').addEventListener('submit',function(e){e.preventDefault();guard($('#btn'),async function(){$('#err').classList.add('hidden');
  try{var d=await api('/api/public/klaim','POST',formData($('#f')));
   $('#f').classList.add('hidden');var r=$('#res');r.classList.remove('hidden');
   r.innerHTML='<div class="text-center text-5xl mb-2">🎉</div><p class="text-center font-extrabold mb-3">Serial number kamu</p>'+d.licenses.map(function(l){return '<div class="rounded-2xl p-4 mb-3 '+(l.used?'bg-slate-100':'bg-amber-50 ring-2 ring-amber-400')+'"><div class="font-mono text-lg font-extrabold text-center tracking-wider select-all">'+esc(l.code)+'</div><div class="text-center text-xs text-slate-500 mt-1">Masa aktif '+esc(l.label)+(l.used?' · <b>sudah dipakai</b>':'')+'</div>'+(l.used?'':'<div class="grid grid-cols-2 gap-2 mt-3"><button data-c="'+esc(l.code)+'" class="cp bg-white border rounded-xl py-2.5 font-bold text-sm">📋 Salin</button><a href="/app?sn='+encodeURIComponent(l.code)+'" class="text-center bg-slate-900 text-white rounded-xl py-2.5 font-bold text-sm">Aktifkan</a></div>')+'</div>'}).join('')+
   '<div class="bg-slate-50 rounded-2xl p-4 text-sm"><b>Cara aktivasi</b><ol class="list-decimal ml-5 mt-1 space-y-1 text-slate-600"><li>Unduh aplikasi: <a href="/download" class="text-amber-700 font-bold">JCOFFE POS</a></li><li>Login, atau <a href="/daftar?sn='+encodeURIComponent((d.licenses.find(function(l){return !l.used})||{}).code||'')+'" class="text-amber-700 font-bold">daftar toko baru</a> (SN langsung terisi)</li><li>Tap badge <b>Trial</b> di kanan atas → masukkan SN → <b>Aktifkan</b></li></ol></div>';
   $$('.cp').forEach(function(b){b.onclick=function(){copyText(b.dataset.c,'Serial number disalin')}});
  }catch(err){$('#err').textContent=err.message;$('#err').classList.remove('hidden')}})});
`);

// ---------------------------------------------------------------- PWA
const MANIFEST = {
  id: '/', name: 'JCOFFE POS', short_name: 'JCOFFE', description: 'Aplikasi kasir coffee shop & warkop — JCOFFE POS',
  start_url: '/?source=pwa', scope: '/', display: 'standalone', orientation: 'portrait', lang: 'id',
  background_color: '#1c0f0a', theme_color: '#1c0f0a', categories: ['business', 'productivity', 'food'],
  icons: [
    { src: '/icon-192.png', sizes: '192x192', type: 'image/png', purpose: 'any' },
    { src: '/icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'any' },
    { src: '/icon-mask.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
  ],
};

const SW_JS = `const C='jc-v2';
self.addEventListener('install',e=>{self.skipWaiting();e.waitUntil(caches.open(C).then(c=>c.addAll(['/icon-192.png','/icon-512.png','/logo.png','/manifest.json'])))});
self.addEventListener('activate',e=>{e.waitUntil(caches.keys().then(k=>Promise.all(k.filter(x=>x!==C).map(x=>caches.delete(x)))).then(()=>self.clients.claim()))});
self.addEventListener('fetch',e=>{const r=e.request;if(r.method!=='GET')return;const u=new URL(r.url);
 if(r.mode==='navigate'){e.respondWith(fetch(r).catch(()=>new Response('<!doctype html><meta name=viewport content="width=device-width,initial-scale=1"><body style="font-family:sans-serif;background:#1c0f0a;color:#fff;display:flex;align-items:center;justify-content:center;height:100vh;text-align:center"><div><h2>Tidak ada koneksi internet</h2><p>Periksa koneksi lalu coba lagi.</p><button onclick="location.reload()" style="padding:12px 24px;border-radius:12px;border:0;font-weight:bold">Coba lagi</button></div>',{headers:{'content-type':'text/html'}})));return}
 if(u.origin===location.origin&&/\\.(png|json)$/.test(u.pathname)){e.respondWith(caches.match(r).then(m=>m||fetch(r)))}});`;

const ICON_192 = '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';
const ICON_512 = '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';
const ICON_MASK = ICON_512;
const LOGO_PNG = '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';

const APP_CSS = "*,:after,:before{--tw-border-spacing-x:0;--tw-border-spacing-y:0;--tw-translate-x:0;--tw-translate-y:0;--tw-rotate:0;--tw-skew-x:0;--tw-skew-y:0;--tw-scale-x:1;--tw-scale-y:1;--tw-pan-x: ;--tw-pan-y: ;--tw-pinch-zoom: ;--tw-scroll-snap-strictness:proximity;--tw-gradient-from-position: ;--tw-gradient-via-position: ;--tw-gradient-to-position: ;--tw-ordinal: ;--tw-slashed-zero: ;--tw-numeric-figure: ;--tw-numeric-spacing: ;--tw-numeric-fraction: ;--tw-ring-inset: ;--tw-ring-offset-width:0px;--tw-ring-offset-color:#fff;--tw-ring-color:rgba(59,130,246,.5);--tw-ring-offset-shadow:0 0 #0000;--tw-ring-shadow:0 0 #0000;--tw-shadow:0 0 #0000;--tw-shadow-colored:0 0 #0000;--tw-blur: ;--tw-brightness: ;--tw-contrast: ;--tw-grayscale: ;--tw-hue-rotate: ;--tw-invert: ;--tw-saturate: ;--tw-sepia: ;--tw-drop-shadow: ;--tw-backdrop-blur: ;--tw-backdrop-brightness: ;--tw-backdrop-contrast: ;--tw-backdrop-grayscale: ;--tw-backdrop-hue-rotate: ;--tw-backdrop-invert: ;--tw-backdrop-opacity: ;--tw-backdrop-saturate: ;--tw-backdrop-sepia: ;--tw-contain-size: ;--tw-contain-layout: ;--tw-contain-paint: ;--tw-contain-style: }::backdrop{--tw-border-spacing-x:0;--tw-border-spacing-y:0;--tw-translate-x:0;--tw-translate-y:0;--tw-rotate:0;--tw-skew-x:0;--tw-skew-y:0;--tw-scale-x:1;--tw-scale-y:1;--tw-pan-x: ;--tw-pan-y: ;--tw-pinch-zoom: ;--tw-scroll-snap-strictness:proximity;--tw-gradient-from-position: ;--tw-gradient-via-position: ;--tw-gradient-to-position: ;--tw-ordinal: ;--tw-slashed-zero: ;--tw-numeric-figure: ;--tw-numeric-spacing: ;--tw-numeric-fraction: ;--tw-ring-inset: ;--tw-ring-offset-width:0px;--tw-ring-offset-color:#fff;--tw-ring-color:rgba(59,130,246,.5);--tw-ring-offset-shadow:0 0 #0000;--tw-ring-shadow:0 0 #0000;--tw-shadow:0 0 #0000;--tw-shadow-colored:0 0 #0000;--tw-blur: ;--tw-brightness: ;--tw-contrast: ;--tw-grayscale: ;--tw-hue-rotate: ;--tw-invert: ;--tw-saturate: ;--tw-sepia: ;--tw-drop-shadow: ;--tw-backdrop-blur: ;--tw-backdrop-brightness: ;--tw-backdrop-contrast: ;--tw-backdrop-grayscale: ;--tw-backdrop-hue-rotate: ;--tw-backdrop-invert: ;--tw-backdrop-opacity: ;--tw-backdrop-saturate: ;--tw-backdrop-sepia: ;--tw-contain-size: ;--tw-contain-layout: ;--tw-contain-paint: ;--tw-contain-style: }/*! tailwindcss v3.4.19 | MIT License | https://tailwindcss.com*/*,:after,:before{box-sizing:border-box;border:0 solid #e5e7eb}:after,:before{--tw-content:\"\"}:host,html{line-height:1.5;-webkit-text-size-adjust:100%;-moz-tab-size:4;-o-tab-size:4;tab-size:4;font-family:ui-sans-serif,system-ui,sans-serif,Apple Color Emoji,Segoe UI Emoji,Segoe UI Symbol,Noto Color Emoji;font-feature-settings:normal;font-variation-settings:normal;-webkit-tap-highlight-color:transparent}body{margin:0;line-height:inherit}hr{height:0;color:inherit;border-top-width:1px}abbr:where([title]){-webkit-text-decoration:underline dotted;text-decoration:underline dotted}h1,h2,h3,h4,h5,h6{font-size:inherit;font-weight:inherit}a{color:inherit;text-decoration:inherit}b,strong{font-weight:bolder}code,kbd,pre,samp{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace;font-feature-settings:normal;font-variation-settings:normal;font-size:1em}small{font-size:80%}sub,sup{font-size:75%;line-height:0;position:relative;vertical-align:baseline}sub{bottom:-.25em}sup{top:-.5em}table{text-indent:0;border-color:inherit;border-collapse:collapse}button,input,optgroup,select,textarea{font-family:inherit;font-feature-settings:inherit;font-variation-settings:inherit;font-size:100%;font-weight:inherit;line-height:inherit;letter-spacing:inherit;color:inherit;margin:0;padding:0}button,select{text-transform:none}button,input:where([type=button]),input:where([type=reset]),input:where([type=submit]){-webkit-appearance:button;background-color:transparent;background-image:none}:-moz-focusring{outline:auto}:-moz-ui-invalid{box-shadow:none}progress{vertical-align:baseline}::-webkit-inner-spin-button,::-webkit-outer-spin-button{height:auto}[type=search]{-webkit-appearance:textfield;outline-offset:-2px}::-webkit-search-decoration{-webkit-appearance:none}::-webkit-file-upload-button{-webkit-appearance:button;font:inherit}summary{display:list-item}blockquote,dd,dl,figure,h1,h2,h3,h4,h5,h6,hr,p,pre{margin:0}fieldset{margin:0}fieldset,legend{padding:0}menu,ol,ul{list-style:none;margin:0;padding:0}dialog{padding:0}textarea{resize:vertical}input::-moz-placeholder,textarea::-moz-placeholder{opacity:1;color:#9ca3af}input::placeholder,textarea::placeholder{opacity:1;color:#9ca3af}[role=button],button{cursor:pointer}:disabled{cursor:default}audio,canvas,embed,iframe,img,object,svg,video{display:block;vertical-align:middle}img,video{max-width:100%;height:auto}[hidden]:where(:not([hidden=until-found])){display:none}.static{position:static}.fixed{position:fixed}.absolute{position:absolute}.relative{position:relative}.sticky{position:sticky}.-inset-6{inset:-1.5rem}.inset-0{inset:0}.inset-x-0{left:0;right:0}.-left-24{left:-6rem}.-top-24{top:-6rem}.bottom-0{bottom:0}.bottom-24{bottom:6rem}.bottom-28{bottom:7rem}.bottom-\\[68px\\]{bottom:68px}.left-1\\/2{left:50%}.left-4{left:1rem}.right-0{right:0}.right-1\\/4{right:25%}.right-2{right:.5rem}.right-3{right:.75rem}.right-4{right:1rem}.top-0{top:0}.top-1{top:.25rem}.top-1\\/2{top:50%}.top-2{top:.5rem}.top-20{top:5rem}.-z-10{z-index:-10}.z-20{z-index:20}.z-30{z-index:30}.z-50{z-index:50}.z-\\[100\\]{z-index:100}.z-\\[90\\]{z-index:90}.col-span-2{grid-column:span 2/span 2}.col-span-full{grid-column:1/-1}.mx-auto{margin-left:auto;margin-right:auto}.my-2{margin-top:.5rem;margin-bottom:.5rem}.my-4{margin-top:1rem;margin-bottom:1rem}.-mt-1{margin-top:-.25rem}.-mt-2{margin-top:-.5rem}.-mt-4{margin-top:-1rem}.mb-1{margin-bottom:.25rem}.mb-10{margin-bottom:2.5rem}.mb-2{margin-bottom:.5rem}.mb-3{margin-bottom:.75rem}.mb-4{margin-bottom:1rem}.mb-5{margin-bottom:1.25rem}.mb-6{margin-bottom:1.5rem}.mb-8{margin-bottom:2rem}.ml-5{margin-left:1.25rem}.mr-1{margin-right:.25rem}.mt-1{margin-top:.25rem}.mt-1\\.5{margin-top:.375rem}.mt-2{margin-top:.5rem}.mt-3{margin-top:.75rem}.mt-4{margin-top:1rem}.mt-5{margin-top:1.25rem}.mt-6{margin-top:1.5rem}.mt-7{margin-top:1.75rem}.mt-8{margin-top:2rem}.line-clamp-2{overflow:hidden;display:-webkit-box;-webkit-box-orient:vertical;-webkit-line-clamp:2}.block{display:block}.inline-block{display:inline-block}.flex{display:flex}.inline-flex{display:inline-flex}.\\!table{display:table!important}.table{display:table}.grid{display:grid}.hidden{display:none}.h-10{height:2.5rem}.h-11{height:2.75rem}.h-12{height:3rem}.h-14{height:3.5rem}.h-16{height:4rem}.h-20{height:5rem}.h-24{height:6rem}.h-28{height:7rem}.h-32{height:8rem}.h-48{height:12rem}.h-5{height:1.25rem}.h-52{height:13rem}.h-56{height:14rem}.h-6{height:1.5rem}.h-8{height:2rem}.h-9{height:2.25rem}.h-96{height:24rem}.h-\\[18px\\]{height:18px}.h-fit{height:-moz-fit-content;height:fit-content}.h-full{height:100%}.h-px{height:1px}.max-h-\\[60vh\\]{max-height:60vh}.max-h-\\[92vh\\]{max-height:92vh}.min-h-\\[2\\.5em\\]{min-height:2.5em}.min-h-screen{min-height:100vh}.w-10{width:2.5rem}.w-11{width:2.75rem}.w-12{width:3rem}.w-14{width:3.5rem}.w-16{width:4rem}.w-20{width:5rem}.w-24{width:6rem}.w-28{width:7rem}.w-32{width:8rem}.w-5{width:1.25rem}.w-52{width:13rem}.w-6{width:1.5rem}.w-8{width:2rem}.w-9{width:2.25rem}.w-96{width:24rem}.w-full{width:100%}.min-w-0{min-width:0}.min-w-\\[18px\\]{min-width:18px}.min-w-\\[200px\\]{min-width:200px}.max-w-2xl{max-width:42rem}.max-w-3xl{max-width:48rem}.max-w-4xl{max-width:56rem}.max-w-5xl{max-width:64rem}.max-w-6xl{max-width:72rem}.max-w-\\[90vw\\]{max-width:90vw}.max-w-md{max-width:28rem}.max-w-sm{max-width:24rem}.max-w-xl{max-width:36rem}.flex-1{flex:1 1 0%}.shrink-0{flex-shrink:0}.-translate-x-1\\/2{--tw-translate-x:-50%}.-translate-x-1\\/2,.-translate-y-1\\/2{transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}.-translate-y-1\\/2{--tw-translate-y:-50%}.cursor-pointer{cursor:pointer}.select-all{-webkit-user-select:all;-moz-user-select:all;user-select:all}.list-decimal{list-style-type:decimal}.list-none{list-style-type:none}.grid-cols-1{grid-template-columns:repeat(1,minmax(0,1fr))}.grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.grid-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.grid-cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}.flex-col{flex-direction:column}.flex-wrap{flex-wrap:wrap}.items-start{align-items:flex-start}.items-end{align-items:flex-end}.items-center{align-items:center}.justify-center{justify-content:center}.justify-between{justify-content:space-between}.gap-1{gap:.25rem}.gap-1\\.5{gap:.375rem}.gap-10{gap:2.5rem}.gap-2{gap:.5rem}.gap-3{gap:.75rem}.gap-4{gap:1rem}.gap-5{gap:1.25rem}.gap-6{gap:1.5rem}.gap-x-4{-moz-column-gap:1rem;column-gap:1rem}.gap-y-1{row-gap:.25rem}.space-y-1>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.25rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.25rem*var(--tw-space-y-reverse))}.space-y-2>:not([hidden])~:not([hidden]){--tw-space-y-reverse:0;margin-top:calc(.5rem*(1 - var(--tw-space-y-reverse)));margin-bottom:calc(.5rem*var(--tw-space-y-reverse))}.divide-y>:not([hidden])~:not([hidden]){--tw-divide-y-reverse:0;border-top-width:calc(1px*(1 - var(--tw-divide-y-reverse)));border-bottom-width:calc(1px*var(--tw-divide-y-reverse))}.overflow-auto{overflow:auto}.overflow-hidden{overflow:hidden}.overflow-x-auto{overflow-x:auto}.overflow-y-auto{overflow-y:auto}.truncate{overflow:hidden;text-overflow:ellipsis}.truncate,.whitespace-nowrap{white-space:nowrap}.whitespace-pre-line{white-space:pre-line}.whitespace-pre-wrap{white-space:pre-wrap}.rounded-2xl{border-radius:1rem}.rounded-3xl{border-radius:1.5rem}.rounded-\\[2rem\\]{border-radius:2rem}.rounded-full{border-radius:9999px}.rounded-lg{border-radius:.5rem}.rounded-xl{border-radius:.75rem}.rounded-b-\\[2rem\\]{border-bottom-right-radius:2rem;border-bottom-left-radius:2rem}.rounded-t-3xl{border-top-left-radius:1.5rem;border-top-right-radius:1.5rem}.border{border-width:1px}.border-2{border-width:2px}.border-8{border-width:8px}.border-b{border-bottom-width:1px}.border-l-8{border-left-width:8px}.border-t{border-top-width:1px}.border-t-4{border-top-width:4px}.border-dashed{border-style:dashed}.border-amber-200{--tw-border-opacity:1;border-color:rgb(253 230 138/var(--tw-border-opacity,1))}.border-amber-300{--tw-border-opacity:1;border-color:rgb(252 211 77/var(--tw-border-opacity,1))}.border-amber-400\\/40{border-color:rgba(251,191,36,.4)}.border-amber-500{--tw-border-opacity:1;border-color:rgb(245 158 11/var(--tw-border-opacity,1))}.border-amber-600{--tw-border-opacity:1;border-color:rgb(217 119 6/var(--tw-border-opacity,1))}.border-amber-800{--tw-border-opacity:1;border-color:rgb(146 64 14/var(--tw-border-opacity,1))}.border-emerald-200{--tw-border-opacity:1;border-color:rgb(167 243 208/var(--tw-border-opacity,1))}.border-emerald-400{--tw-border-opacity:1;border-color:rgb(52 211 153/var(--tw-border-opacity,1))}.border-red-200{--tw-border-opacity:1;border-color:rgb(254 202 202/var(--tw-border-opacity,1))}.border-red-300{--tw-border-opacity:1;border-color:rgb(252 165 165/var(--tw-border-opacity,1))}.border-red-500{--tw-border-opacity:1;border-color:rgb(239 68 68/var(--tw-border-opacity,1))}.border-slate-200{--tw-border-opacity:1;border-color:rgb(226 232 240/var(--tw-border-opacity,1))}.border-slate-300{--tw-border-opacity:1;border-color:rgb(203 213 225/var(--tw-border-opacity,1))}.border-slate-900{--tw-border-opacity:1;border-color:rgb(15 23 42/var(--tw-border-opacity,1))}.border-transparent{border-color:transparent}.border-white\\/40{border-color:hsla(0,0%,100%,.4)}.bg-\\[\\#1c0f0a\\]{--tw-bg-opacity:1;background-color:rgb(28 15 10/var(--tw-bg-opacity,1))}.bg-\\[\\#2a160d\\]{--tw-bg-opacity:1;background-color:rgb(42 22 13/var(--tw-bg-opacity,1))}.bg-amber-100{--tw-bg-opacity:1;background-color:rgb(254 243 199/var(--tw-bg-opacity,1))}.bg-amber-400{--tw-bg-opacity:1;background-color:rgb(251 191 36/var(--tw-bg-opacity,1))}.bg-amber-400\\/20{background-color:rgba(251,191,36,.2)}.bg-amber-50{--tw-bg-opacity:1;background-color:rgb(255 251 235/var(--tw-bg-opacity,1))}.bg-amber-500\\/20{background-color:rgba(245,158,11,.2)}.bg-amber-500\\/30{background-color:rgba(245,158,11,.3)}.bg-amber-700{--tw-bg-opacity:1;background-color:rgb(180 83 9/var(--tw-bg-opacity,1))}.bg-black\\/50{background-color:rgba(0,0,0,.5)}.bg-blue-600{--tw-bg-opacity:1;background-color:rgb(37 99 235/var(--tw-bg-opacity,1))}.bg-emerald-100{--tw-bg-opacity:1;background-color:rgb(209 250 229/var(--tw-bg-opacity,1))}.bg-emerald-50{--tw-bg-opacity:1;background-color:rgb(236 253 245/var(--tw-bg-opacity,1))}.bg-emerald-500{--tw-bg-opacity:1;background-color:rgb(16 185 129/var(--tw-bg-opacity,1))}.bg-green-600{--tw-bg-opacity:1;background-color:rgb(22 163 74/var(--tw-bg-opacity,1))}.bg-orange-100{--tw-bg-opacity:1;background-color:rgb(255 237 213/var(--tw-bg-opacity,1))}.bg-orange-700\\/30{background-color:rgba(194,65,12,.3)}.bg-red-100{--tw-bg-opacity:1;background-color:rgb(254 226 226/var(--tw-bg-opacity,1))}.bg-red-50{--tw-bg-opacity:1;background-color:rgb(254 242 242/var(--tw-bg-opacity,1))}.bg-red-500{--tw-bg-opacity:1;background-color:rgb(239 68 68/var(--tw-bg-opacity,1))}.bg-red-600{--tw-bg-opacity:1;background-color:rgb(220 38 38/var(--tw-bg-opacity,1))}.bg-red-700\\/95{background-color:rgba(185,28,28,.95)}.bg-rose-100{--tw-bg-opacity:1;background-color:rgb(255 228 230/var(--tw-bg-opacity,1))}.bg-sky-100{--tw-bg-opacity:1;background-color:rgb(224 242 254/var(--tw-bg-opacity,1))}.bg-sky-500{--tw-bg-opacity:1;background-color:rgb(14 165 233/var(--tw-bg-opacity,1))}.bg-slate-100{--tw-bg-opacity:1;background-color:rgb(241 245 249/var(--tw-bg-opacity,1))}.bg-slate-200{--tw-bg-opacity:1;background-color:rgb(226 232 240/var(--tw-bg-opacity,1))}.bg-slate-50{--tw-bg-opacity:1;background-color:rgb(248 250 252/var(--tw-bg-opacity,1))}.bg-slate-800{--tw-bg-opacity:1;background-color:rgb(30 41 59/var(--tw-bg-opacity,1))}.bg-slate-900{--tw-bg-opacity:1;background-color:rgb(15 23 42/var(--tw-bg-opacity,1))}.bg-stone-100{--tw-bg-opacity:1;background-color:rgb(245 245 244/var(--tw-bg-opacity,1))}.bg-stone-200{--tw-bg-opacity:1;background-color:rgb(231 229 228/var(--tw-bg-opacity,1))}.bg-stone-50{--tw-bg-opacity:1;background-color:rgb(250 250 249/var(--tw-bg-opacity,1))}.bg-violet-100{--tw-bg-opacity:1;background-color:rgb(237 233 254/var(--tw-bg-opacity,1))}.bg-violet-50{--tw-bg-opacity:1;background-color:rgb(245 243 255/var(--tw-bg-opacity,1))}.bg-white{--tw-bg-opacity:1;background-color:rgb(255 255 255/var(--tw-bg-opacity,1))}.bg-white\\/10{background-color:hsla(0,0%,100%,.1)}.bg-white\\/15{background-color:hsla(0,0%,100%,.15)}.bg-white\\/20{background-color:hsla(0,0%,100%,.2)}.bg-white\\/95{background-color:hsla(0,0%,100%,.95)}.bg-gradient-to-br{background-image:linear-gradient(to bottom right,var(--tw-gradient-stops))}.from-amber-400{--tw-gradient-from:#fbbf24 var(--tw-gradient-from-position);--tw-gradient-to:rgba(251,191,36,0) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)}.from-amber-600{--tw-gradient-from:#d97706 var(--tw-gradient-from-position);--tw-gradient-to:rgba(217,119,6,0) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)}.from-emerald-600{--tw-gradient-from:#059669 var(--tw-gradient-from-position);--tw-gradient-to:rgba(5,150,105,0) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)}.from-red-600{--tw-gradient-from:#dc2626 var(--tw-gradient-from-position);--tw-gradient-to:rgba(220,38,38,0) var(--tw-gradient-to-position);--tw-gradient-stops:var(--tw-gradient-from),var(--tw-gradient-to)}.to-orange-500{--tw-gradient-to:#f97316 var(--tw-gradient-to-position)}.to-orange-700{--tw-gradient-to:#c2410c var(--tw-gradient-to-position)}.to-rose-700{--tw-gradient-to:#be123c var(--tw-gradient-to-position)}.to-teal-700{--tw-gradient-to:#0f766e var(--tw-gradient-to-position)}.p-10{padding:2.5rem}.p-3{padding:.75rem}.p-4{padding:1rem}.p-5{padding:1.25rem}.p-6{padding:1.5rem}.p-8{padding:2rem}.\\!py-1\\.5{padding-top:.375rem!important;padding-bottom:.375rem!important}.px-1{padding-left:.25rem;padding-right:.25rem}.px-2{padding-left:.5rem;padding-right:.5rem}.px-2\\.5{padding-left:.625rem;padding-right:.625rem}.px-3{padding-left:.75rem;padding-right:.75rem}.px-4{padding-left:1rem;padding-right:1rem}.px-5{padding-left:1.25rem;padding-right:1.25rem}.px-6{padding-left:1.5rem;padding-right:1.5rem}.px-7{padding-left:1.75rem;padding-right:1.75rem}.px-8{padding-left:2rem;padding-right:2rem}.py-0\\.5{padding-top:.125rem;padding-bottom:.125rem}.py-1{padding-top:.25rem;padding-bottom:.25rem}.py-1\\.5{padding-top:.375rem;padding-bottom:.375rem}.py-10{padding-top:2.5rem;padding-bottom:2.5rem}.py-16{padding-top:4rem;padding-bottom:4rem}.py-2{padding-top:.5rem;padding-bottom:.5rem}.py-2\\.5{padding-top:.625rem;padding-bottom:.625rem}.py-3{padding-top:.75rem;padding-bottom:.75rem}.py-3\\.5{padding-top:.875rem;padding-bottom:.875rem}.py-4{padding-top:1rem;padding-bottom:1rem}.py-6{padding-top:1.5rem;padding-bottom:1.5rem}.py-8{padding-top:2rem;padding-bottom:2rem}.pb-1{padding-bottom:.25rem}.pb-16{padding-bottom:4rem}.pb-32{padding-bottom:8rem}.pb-4{padding-bottom:1rem}.pb-40{padding-bottom:10rem}.pb-8{padding-bottom:2rem}.pl-14{padding-left:3.5rem}.pl-5{padding-left:1.25rem}.pr-12{padding-right:3rem}.pr-14{padding-right:3.5rem}.pr-20{padding-right:5rem}.pt-2{padding-top:.5rem}.pt-3{padding-top:.75rem}.pt-6{padding-top:1.5rem}.pt-8{padding-top:2rem}.text-left{text-align:left}.text-center{text-align:center}.text-right{text-align:right}.font-mono{font-family:ui-monospace,SFMono-Regular,Menlo,Monaco,Consolas,Liberation Mono,Courier New,monospace}.text-2xl{font-size:1.5rem;line-height:2rem}.text-3xl{font-size:1.875rem;line-height:2.25rem}.text-4xl{font-size:2.25rem;line-height:2.5rem}.text-5xl{font-size:3rem;line-height:1}.text-6xl{font-size:3.75rem;line-height:1}.text-7xl{font-size:4.5rem;line-height:1}.text-\\[10px\\]{font-size:10px}.text-\\[11px\\]{font-size:11px}.text-base{font-size:1rem;line-height:1.5rem}.text-lg{font-size:1.125rem;line-height:1.75rem}.text-sm{font-size:.875rem;line-height:1.25rem}.text-xl{font-size:1.25rem;line-height:1.75rem}.text-xs{font-size:.75rem;line-height:1rem}.font-bold{font-weight:700}.font-extrabold{font-weight:800}.font-semibold{font-weight:600}.uppercase{text-transform:uppercase}.leading-6{line-height:1.5rem}.leading-none{line-height:1}.leading-tight{line-height:1.25}.tracking-\\[0\\.25em\\]{letter-spacing:.25em}.tracking-tight{letter-spacing:-.025em}.tracking-wide{letter-spacing:.025em}.tracking-wider{letter-spacing:.05em}.tracking-widest{letter-spacing:.1em}.text-amber-100{--tw-text-opacity:1;color:rgb(254 243 199/var(--tw-text-opacity,1))}.text-amber-100\\/50{color:hsla(48,96%,89%,.5)}.text-amber-100\\/60{color:hsla(48,96%,89%,.6)}.text-amber-100\\/80{color:hsla(48,96%,89%,.8)}.text-amber-200{--tw-text-opacity:1;color:rgb(253 230 138/var(--tw-text-opacity,1))}.text-amber-200\\/70{color:hsla(48,97%,77%,.7)}.text-amber-300{--tw-text-opacity:1;color:rgb(252 211 77/var(--tw-text-opacity,1))}.text-amber-400{--tw-text-opacity:1;color:rgb(251 191 36/var(--tw-text-opacity,1))}.text-amber-600{--tw-text-opacity:1;color:rgb(217 119 6/var(--tw-text-opacity,1))}.text-amber-700{--tw-text-opacity:1;color:rgb(180 83 9/var(--tw-text-opacity,1))}.text-amber-800{--tw-text-opacity:1;color:rgb(146 64 14/var(--tw-text-opacity,1))}.text-amber-900{--tw-text-opacity:1;color:rgb(120 53 15/var(--tw-text-opacity,1))}.text-blue-600{--tw-text-opacity:1;color:rgb(37 99 235/var(--tw-text-opacity,1))}.text-blue-700{--tw-text-opacity:1;color:rgb(29 78 216/var(--tw-text-opacity,1))}.text-emerald-600{--tw-text-opacity:1;color:rgb(5 150 105/var(--tw-text-opacity,1))}.text-emerald-700{--tw-text-opacity:1;color:rgb(4 120 87/var(--tw-text-opacity,1))}.text-emerald-800{--tw-text-opacity:1;color:rgb(6 95 70/var(--tw-text-opacity,1))}.text-green-700{--tw-text-opacity:1;color:rgb(21 128 61/var(--tw-text-opacity,1))}.text-orange-800{--tw-text-opacity:1;color:rgb(154 52 18/var(--tw-text-opacity,1))}.text-red-500{--tw-text-opacity:1;color:rgb(239 68 68/var(--tw-text-opacity,1))}.text-red-600{--tw-text-opacity:1;color:rgb(220 38 38/var(--tw-text-opacity,1))}.text-red-700{--tw-text-opacity:1;color:rgb(185 28 28/var(--tw-text-opacity,1))}.text-rose-700{--tw-text-opacity:1;color:rgb(190 18 60/var(--tw-text-opacity,1))}.text-sky-700{--tw-text-opacity:1;color:rgb(3 105 161/var(--tw-text-opacity,1))}.text-sky-800{--tw-text-opacity:1;color:rgb(7 89 133/var(--tw-text-opacity,1))}.text-slate-300{--tw-text-opacity:1;color:rgb(203 213 225/var(--tw-text-opacity,1))}.text-slate-400{--tw-text-opacity:1;color:rgb(148 163 184/var(--tw-text-opacity,1))}.text-slate-500{--tw-text-opacity:1;color:rgb(100 116 139/var(--tw-text-opacity,1))}.text-slate-600{--tw-text-opacity:1;color:rgb(71 85 105/var(--tw-text-opacity,1))}.text-slate-700{--tw-text-opacity:1;color:rgb(51 65 85/var(--tw-text-opacity,1))}.text-slate-800{--tw-text-opacity:1;color:rgb(30 41 59/var(--tw-text-opacity,1))}.text-slate-900{--tw-text-opacity:1;color:rgb(15 23 42/var(--tw-text-opacity,1))}.text-stone-800{--tw-text-opacity:1;color:rgb(41 37 36/var(--tw-text-opacity,1))}.text-violet-700{--tw-text-opacity:1;color:rgb(109 40 217/var(--tw-text-opacity,1))}.text-violet-800{--tw-text-opacity:1;color:rgb(91 33 182/var(--tw-text-opacity,1))}.text-violet-900{--tw-text-opacity:1;color:rgb(76 29 149/var(--tw-text-opacity,1))}.text-white{--tw-text-opacity:1;color:rgb(255 255 255/var(--tw-text-opacity,1))}.text-white\\/80{color:hsla(0,0%,100%,.8)}.underline{text-decoration-line:underline}.opacity-40{opacity:.4}.opacity-50{opacity:.5}.opacity-60{opacity:.6}.opacity-80{opacity:.8}.opacity-90{opacity:.9}.shadow{--tw-shadow:0 1px 3px 0 rgba(0,0,0,.1),0 1px 2px -1px rgba(0,0,0,.1);--tw-shadow-colored:0 1px 3px 0 var(--tw-shadow-color),0 1px 2px -1px var(--tw-shadow-color)}.shadow,.shadow-2xl{box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.shadow-2xl{--tw-shadow:0 25px 50px -12px rgba(0,0,0,.25);--tw-shadow-colored:0 25px 50px -12px var(--tw-shadow-color)}.shadow-sm{--tw-shadow:0 1px 2px 0 rgba(0,0,0,.05);--tw-shadow-colored:0 1px 2px 0 var(--tw-shadow-color)}.shadow-sm,.shadow-xl{box-shadow:var(--tw-ring-offset-shadow,0 0 #0000),var(--tw-ring-shadow,0 0 #0000),var(--tw-shadow)}.shadow-xl{--tw-shadow:0 20px 25px -5px rgba(0,0,0,.1),0 8px 10px -6px rgba(0,0,0,.1);--tw-shadow-colored:0 20px 25px -5px var(--tw-shadow-color),0 8px 10px -6px var(--tw-shadow-color)}.ring-2{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(2px + var(--tw-ring-offset-width)) var(--tw-ring-color);box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000)}.ring-amber-400{--tw-ring-opacity:1;--tw-ring-color:rgb(251 191 36/var(--tw-ring-opacity,1))}.ring-red-300{--tw-ring-opacity:1;--tw-ring-color:rgb(252 165 165/var(--tw-ring-opacity,1))}.blur-3xl{--tw-blur:blur(64px)}.blur-3xl,.drop-shadow-xl{filter:var(--tw-blur) var(--tw-brightness) var(--tw-contrast) var(--tw-grayscale) var(--tw-hue-rotate) var(--tw-invert) var(--tw-saturate) var(--tw-sepia) var(--tw-drop-shadow)}.drop-shadow-xl{--tw-drop-shadow:drop-shadow(0 20px 13px rgba(0,0,0,.03)) drop-shadow(0 8px 5px rgba(0,0,0,.08))}.filter{filter:var(--tw-blur) var(--tw-brightness) var(--tw-contrast) var(--tw-grayscale) var(--tw-hue-rotate) var(--tw-invert) var(--tw-saturate) var(--tw-sepia) var(--tw-drop-shadow)}.backdrop-blur{--tw-backdrop-blur:blur(8px);-webkit-backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia);backdrop-filter:var(--tw-backdrop-blur) var(--tw-backdrop-brightness) var(--tw-backdrop-contrast) var(--tw-backdrop-grayscale) var(--tw-backdrop-hue-rotate) var(--tw-backdrop-invert) var(--tw-backdrop-opacity) var(--tw-backdrop-saturate) var(--tw-backdrop-sepia)}.transition{transition-property:color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,transform,filter,-webkit-backdrop-filter;transition-property:color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,transform,filter,backdrop-filter;transition-property:color,background-color,border-color,text-decoration-color,fill,stroke,opacity,box-shadow,transform,filter,backdrop-filter,-webkit-backdrop-filter;transition-timing-function:cubic-bezier(.4,0,.2,1);transition-duration:.15s}.last\\:border-0:last-child{border-width:0}.focus\\:outline-none:focus{outline:2px solid transparent;outline-offset:2px}.focus\\:ring-2:focus{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(2px + var(--tw-ring-offset-width)) var(--tw-ring-color)}.focus\\:ring-2:focus,.focus\\:ring-4:focus{box-shadow:var(--tw-ring-offset-shadow),var(--tw-ring-shadow),var(--tw-shadow,0 0 #0000)}.focus\\:ring-4:focus{--tw-ring-offset-shadow:var(--tw-ring-inset) 0 0 0 var(--tw-ring-offset-width) var(--tw-ring-offset-color);--tw-ring-shadow:var(--tw-ring-inset) 0 0 0 calc(4px + var(--tw-ring-offset-width)) var(--tw-ring-color)}.focus\\:ring-amber-200:focus{--tw-ring-opacity:1;--tw-ring-color:rgb(253 230 138/var(--tw-ring-opacity,1))}.focus\\:ring-amber-500:focus{--tw-ring-opacity:1;--tw-ring-color:rgb(245 158 11/var(--tw-ring-opacity,1))}.active\\:scale-95:active{--tw-scale-x:.95;--tw-scale-y:.95;transform:translate(var(--tw-translate-x),var(--tw-translate-y)) rotate(var(--tw-rotate)) skewX(var(--tw-skew-x)) skewY(var(--tw-skew-y)) scaleX(var(--tw-scale-x)) scaleY(var(--tw-scale-y))}@media (min-width:640px){.sm\\:max-w-2xl{max-width:42rem}.sm\\:max-w-lg{max-width:32rem}.sm\\:grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.sm\\:grid-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.sm\\:items-center{align-items:center}.sm\\:rounded-3xl{border-radius:1.5rem}.sm\\:text-5xl{font-size:3rem;line-height:1}}@media (min-width:1024px){.lg\\:block{display:block}.lg\\:grid{display:grid}.lg\\:hidden{display:none}.lg\\:grid-cols-2{grid-template-columns:repeat(2,minmax(0,1fr))}.lg\\:grid-cols-3{grid-template-columns:repeat(3,minmax(0,1fr))}.lg\\:grid-cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}.lg\\:grid-cols-5{grid-template-columns:repeat(5,minmax(0,1fr))}.lg\\:grid-cols-\\[1fr_360px\\]{grid-template-columns:1fr 360px}.lg\\:gap-5{gap:1.25rem}}@media (min-width:1280px){.xl\\:grid-cols-4{grid-template-columns:repeat(4,minmax(0,1fr))}}@media print{.print\\:hidden{display:none}}.\\[\\&\\>svg\\]\\:h-full>svg{height:100%}.\\[\\&\\>svg\\]\\:w-full>svg{width:100%}";
const QR_JS = "var qrcode=(function(){var P=function(x,w){var g=236,l=17,n=x,s=O[w],t=null,r=0,h=null,i=[],v={},_=function(a,f){r=n*4+17,t=(function(e){for(var u=new Array(e),o=0;o<e;o+=1){u[o]=new Array(e);for(var d=0;d<e;d+=1)u[o][d]=null}return u})(r),B(0,0),B(r-7,0),B(0,r-7),E(),T(),m(a,f),n>=7&&N(a),h==null&&(h=nr(n,s,i)),U(h,f)},B=function(a,f){for(var e=-1;e<=7;e+=1)if(!(a+e<=-1||r<=a+e))for(var u=-1;u<=7;u+=1)f+u<=-1||r<=f+u||(0<=e&&e<=6&&(u==0||u==6)||0<=u&&u<=6&&(e==0||e==6)||2<=e&&e<=4&&2<=u&&u<=4?t[a+e][f+u]=!0:t[a+e][f+u]=!1)},y=function(){for(var a=0,f=0,e=0;e<8;e+=1){_(!0,e);var u=k.getLostPoint(v);(e==0||a>u)&&(a=u,f=e)}return f},T=function(){for(var a=8;a<r-8;a+=1)t[a][6]==null&&(t[a][6]=a%2==0);for(var f=8;f<r-8;f+=1)t[6][f]==null&&(t[6][f]=f%2==0)},E=function(){for(var a=k.getPatternPosition(n),f=0;f<a.length;f+=1)for(var e=0;e<a.length;e+=1){var u=a[f],o=a[e];if(t[u][o]==null)for(var d=-2;d<=2;d+=1)for(var c=-2;c<=2;c+=1)d==-2||d==2||c==-2||c==2||d==0&&c==0?t[u+d][o+c]=!0:t[u+d][o+c]=!1}},N=function(a){for(var f=k.getBCHTypeNumber(n),e=0;e<18;e+=1){var u=!a&&(f>>e&1)==1;t[Math.floor(e/3)][e%3+r-8-3]=u}for(var e=0;e<18;e+=1){var u=!a&&(f>>e&1)==1;t[e%3+r-8-3][Math.floor(e/3)]=u}},m=function(a,f){for(var e=s<<3|f,u=k.getBCHTypeInfo(e),o=0;o<15;o+=1){var d=!a&&(u>>o&1)==1;o<6?t[o][8]=d:o<8?t[o+1][8]=d:t[r-15+o][8]=d}for(var o=0;o<15;o+=1){var d=!a&&(u>>o&1)==1;o<8?t[8][r-o-1]=d:o<9?t[8][15-o-1+1]=d:t[8][15-o-1]=d}t[r-8][8]=!a},U=function(a,f){for(var e=-1,u=r-1,o=7,d=0,c=k.getMaskFunction(f),p=r-1;p>0;p-=2)for(p==6&&(p-=1);;){for(var b=0;b<2;b+=1)if(t[u][p-b]==null){var C=!1;d<a.length&&(C=(a[d]>>>o&1)==1);var A=c(u,p-b);A&&(C=!C),t[u][p-b]=C,o-=1,o==-1&&(d+=1,o=7)}if(u+=e,u<0||r<=u){u-=e,e=-e;break}}},H=function(a,f){for(var e=0,u=0,o=0,d=new Array(f.length),c=new Array(f.length),p=0;p<f.length;p+=1){var b=f[p].dataCount,C=f[p].totalCount-b;u=Math.max(u,b),o=Math.max(o,C),d[p]=new Array(b);for(var A=0;A<d[p].length;A+=1)d[p][A]=255&a.getBuffer()[A+e];e+=b;var R=k.getErrorCorrectPolynomial(C),I=K(d[p],R.getLength()-1),S=I.mod(R);c[p]=new Array(R.getLength()-1);for(var A=0;A<c[p].length;A+=1){var X=A+S.getLength()-c[p].length;c[p][A]=X>=0?S.getAt(X):0}}for(var Z=0,A=0;A<f.length;A+=1)Z+=f[A].totalCount;for(var J=new Array(Z),Q=0,A=0;A<u;A+=1)for(var p=0;p<f.length;p+=1)A<d[p].length&&(J[Q]=d[p][A],Q+=1);for(var A=0;A<o;A+=1)for(var p=0;p<f.length;p+=1)A<c[p].length&&(J[Q]=c[p][A],Q+=1);return J},nr=function(a,f,e){for(var u=Y.getRSBlocks(a,f),o=G(),d=0;d<e.length;d+=1){var c=e[d];o.put(c.getMode(),4),o.put(c.getLength(),k.getLengthInBits(c.getMode(),a)),c.write(o)}for(var p=0,d=0;d<u.length;d+=1)p+=u[d].dataCount;if(o.getLengthInBits()>p*8)throw\"code length overflow. (\"+o.getLengthInBits()+\">\"+p*8+\")\";for(o.getLengthInBits()+4<=p*8&&o.put(0,4);o.getLengthInBits()%8!=0;)o.putBit(!1);for(;!(o.getLengthInBits()>=p*8||(o.put(g,8),o.getLengthInBits()>=p*8));)o.put(l,8);return H(o,u)};v.addData=function(a,f){f=f||\"Byte\";var e=null;switch(f){case\"Numeric\":e=$(a);break;case\"Alphanumeric\":e=W(a);break;case\"Byte\":e=V(a);break;case\"Kanji\":e=q(a);break;default:throw\"mode:\"+f}i.push(e),h=null},v.isDark=function(a,f){if(a<0||r<=a||f<0||r<=f)throw a+\",\"+f;return t[a][f]},v.getModuleCount=function(){return r},v.make=function(){if(n<1){for(var a=1;a<40;a++){for(var f=Y.getRSBlocks(a,s),e=G(),u=0;u<i.length;u++){var o=i[u];e.put(o.getMode(),4),e.put(o.getLength(),k.getLengthInBits(o.getMode(),a)),o.write(e)}for(var d=0,u=0;u<f.length;u++)d+=f[u].dataCount;if(e.getLengthInBits()<=d*8)break}n=a}_(!1,y())},v.createTableTag=function(a,f){a=a||2,f=typeof f>\"u\"?a*4:f;var e=\"\";e+='<table style=\"',e+=\" border-width: 0px; border-style: none;\",e+=\" border-collapse: collapse;\",e+=\" padding: 0px; margin: \"+f+\"px;\",e+='\">',e+=\"<tbody>\";for(var u=0;u<v.getModuleCount();u+=1){e+=\"<tr>\";for(var o=0;o<v.getModuleCount();o+=1)e+='<td style=\"',e+=\" border-width: 0px; border-style: none;\",e+=\" border-collapse: collapse;\",e+=\" padding: 0px; margin: 0px;\",e+=\" width: \"+a+\"px;\",e+=\" height: \"+a+\"px;\",e+=\" background-color: \",e+=v.isDark(u,o)?\"#000000\":\"#ffffff\",e+=\";\",e+='\"/>';e+=\"</tr>\"}return e+=\"</tbody>\",e+=\"</table>\",e},v.createSvgTag=function(a,f,e,u){var o={};typeof arguments[0]==\"object\"&&(o=arguments[0],a=o.cellSize,f=o.margin,e=o.alt,u=o.title),a=a||2,f=typeof f>\"u\"?a*4:f,e=typeof e==\"string\"?{text:e}:e||{},e.text=e.text||null,e.id=e.text?e.id||\"qrcode-description\":null,u=typeof u==\"string\"?{text:u}:u||{},u.text=u.text||null,u.id=u.text?u.id||\"qrcode-title\":null;var d=v.getModuleCount()*a+f*2,c,p,b,C,A=\"\",R;for(R=\"l\"+a+\",0 0,\"+a+\" -\"+a+\",0 0,-\"+a+\"z \",A+='<svg version=\"1.1\" xmlns=\"http://www.w3.org/2000/svg\"',A+=o.scalable?\"\":' width=\"'+d+'px\" height=\"'+d+'px\"',A+=' viewBox=\"0 0 '+d+\" \"+d+'\" ',A+=' preserveAspectRatio=\"xMinYMin meet\"',A+=u.text||e.text?' role=\"img\" aria-labelledby=\"'+F([u.id,e.id].join(\" \").trim())+'\"':\"\",A+=\">\",A+=u.text?'<title id=\"'+F(u.id)+'\">'+F(u.text)+\"</title>\":\"\",A+=e.text?'<description id=\"'+F(e.id)+'\">'+F(e.text)+\"</description>\":\"\",A+='<rect width=\"100%\" height=\"100%\" fill=\"white\" cx=\"0\" cy=\"0\"/>',A+='<path d=\"',b=0;b<v.getModuleCount();b+=1)for(C=b*a+f,c=0;c<v.getModuleCount();c+=1)v.isDark(b,c)&&(p=c*a+f,A+=\"M\"+p+\",\"+C+R);return A+='\" stroke=\"transparent\" fill=\"black\"/>',A+=\"</svg>\",A},v.createDataURL=function(a,f){a=a||2,f=typeof f>\"u\"?a*4:f;var e=v.getModuleCount()*a+f*2,u=f,o=e-f;return er(e,e,function(d,c){if(u<=d&&d<o&&u<=c&&c<o){var p=Math.floor((d-u)/a),b=Math.floor((c-u)/a);return v.isDark(b,p)?0:1}else return 1})},v.createImgTag=function(a,f,e){a=a||2,f=typeof f>\"u\"?a*4:f;var u=v.getModuleCount()*a+f*2,o=\"\";return o+=\"<img\",o+=' src=\"',o+=v.createDataURL(a,f),o+='\"',o+=' width=\"',o+=u,o+='\"',o+=' height=\"',o+=u,o+='\"',e&&(o+=' alt=\"',o+=F(e),o+='\"'),o+=\"/>\",o};var F=function(a){for(var f=\"\",e=0;e<a.length;e+=1){var u=a.charAt(e);switch(u){case\"<\":f+=\"&lt;\";break;case\">\":f+=\"&gt;\";break;case\"&\":f+=\"&amp;\";break;case'\"':f+=\"&quot;\";break;default:f+=u;break}}return f},ar=function(a){var f=1;a=typeof a>\"u\"?f*2:a;var e=v.getModuleCount()*f+a*2,u=a,o=e-a,d,c,p,b,C,A={\"\\u2588\\u2588\":\"\\u2588\",\"\\u2588 \":\"\\u2580\",\" \\u2588\":\"\\u2584\",\"  \":\" \"},R={\"\\u2588\\u2588\":\"\\u2580\",\"\\u2588 \":\"\\u2580\",\" \\u2588\":\" \",\"  \":\" \"},I=\"\";for(d=0;d<e;d+=2){for(p=Math.floor((d-u)/f),b=Math.floor((d+1-u)/f),c=0;c<e;c+=1)C=\"\\u2588\",u<=c&&c<o&&u<=d&&d<o&&v.isDark(p,Math.floor((c-u)/f))&&(C=\" \"),u<=c&&c<o&&u<=d+1&&d+1<o&&v.isDark(b,Math.floor((c-u)/f))?C+=\" \":C+=\"\\u2588\",I+=a<1&&d+1>=o?R[C]:A[C];I+=`\n`}return e%2&&a>0?I.substring(0,I.length-e-1)+Array(e+1).join(\"\\u2580\"):I.substring(0,I.length-1)};return v.createASCII=function(a,f){if(a=a||1,a<2)return ar(f);a-=1,f=typeof f>\"u\"?a*2:f;var e=v.getModuleCount()*a+f*2,u=f,o=e-f,d,c,p,b,C=Array(a+1).join(\"\\u2588\\u2588\"),A=Array(a+1).join(\"  \"),R=\"\",I=\"\";for(d=0;d<e;d+=1){for(p=Math.floor((d-u)/a),I=\"\",c=0;c<e;c+=1)b=1,u<=c&&c<o&&u<=d&&d<o&&v.isDark(p,Math.floor((c-u)/a))&&(b=0),I+=b?C:A;for(p=0;p<a;p+=1)R+=I+`\n`}return R.substring(0,R.length-1)},v.renderTo2dContext=function(a,f){f=f||2;for(var e=v.getModuleCount(),u=0;u<e;u++)for(var o=0;o<e;o++)a.fillStyle=v.isDark(u,o)?\"black\":\"white\",a.fillRect(u*f,o*f,f,f)},v};P.stringToBytesFuncs={default:function(x){for(var w=[],g=0;g<x.length;g+=1){var l=x.charCodeAt(g);w.push(l&255)}return w}},P.stringToBytes=P.stringToBytesFuncs.default,P.createStringToBytes=function(x,w){var g=(function(){for(var n=rr(x),s=function(){var T=n.read();if(T==-1)throw\"eof\";return T},t=0,r={};;){var h=n.read();if(h==-1)break;var i=s(),v=s(),_=s(),B=String.fromCharCode(h<<8|i),y=v<<8|_;r[B]=y,t+=1}if(t!=w)throw t+\" != \"+w;return r})(),l=63;return function(n){for(var s=[],t=0;t<n.length;t+=1){var r=n.charCodeAt(t);if(r<128)s.push(r);else{var h=g[n.charAt(t)];typeof h==\"number\"?(h&255)==h?s.push(h):(s.push(h>>>8),s.push(h&255)):s.push(l)}}return s}};var D={MODE_NUMBER:1,MODE_ALPHA_NUM:2,MODE_8BIT_BYTE:4,MODE_KANJI:8},O={L:1,M:0,Q:3,H:2},L={PATTERN000:0,PATTERN001:1,PATTERN010:2,PATTERN011:3,PATTERN100:4,PATTERN101:5,PATTERN110:6,PATTERN111:7},k=(function(){var x=[[],[6,18],[6,22],[6,26],[6,30],[6,34],[6,22,38],[6,24,42],[6,26,46],[6,28,50],[6,30,54],[6,32,58],[6,34,62],[6,26,46,66],[6,26,48,70],[6,26,50,74],[6,30,54,78],[6,30,56,82],[6,30,58,86],[6,34,62,90],[6,28,50,72,94],[6,26,50,74,98],[6,30,54,78,102],[6,28,54,80,106],[6,32,58,84,110],[6,30,58,86,114],[6,34,62,90,118],[6,26,50,74,98,122],[6,30,54,78,102,126],[6,26,52,78,104,130],[6,30,56,82,108,134],[6,34,60,86,112,138],[6,30,58,86,114,142],[6,34,62,90,118,146],[6,30,54,78,102,126,150],[6,24,50,76,102,128,154],[6,28,54,80,106,132,158],[6,32,58,84,110,136,162],[6,26,54,82,110,138,166],[6,30,58,86,114,142,170]],w=1335,g=7973,l=21522,n={},s=function(t){for(var r=0;t!=0;)r+=1,t>>>=1;return r};return n.getBCHTypeInfo=function(t){for(var r=t<<10;s(r)-s(w)>=0;)r^=w<<s(r)-s(w);return(t<<10|r)^l},n.getBCHTypeNumber=function(t){for(var r=t<<12;s(r)-s(g)>=0;)r^=g<<s(r)-s(g);return t<<12|r},n.getPatternPosition=function(t){return x[t-1]},n.getMaskFunction=function(t){switch(t){case L.PATTERN000:return function(r,h){return(r+h)%2==0};case L.PATTERN001:return function(r,h){return r%2==0};case L.PATTERN010:return function(r,h){return h%3==0};case L.PATTERN011:return function(r,h){return(r+h)%3==0};case L.PATTERN100:return function(r,h){return(Math.floor(r/2)+Math.floor(h/3))%2==0};case L.PATTERN101:return function(r,h){return r*h%2+r*h%3==0};case L.PATTERN110:return function(r,h){return(r*h%2+r*h%3)%2==0};case L.PATTERN111:return function(r,h){return(r*h%3+(r+h)%2)%2==0};default:throw\"bad maskPattern:\"+t}},n.getErrorCorrectPolynomial=function(t){for(var r=K([1],0),h=0;h<t;h+=1)r=r.multiply(K([1,M.gexp(h)],0));return r},n.getLengthInBits=function(t,r){if(1<=r&&r<10)switch(t){case D.MODE_NUMBER:return 10;case D.MODE_ALPHA_NUM:return 9;case D.MODE_8BIT_BYTE:return 8;case D.MODE_KANJI:return 8;default:throw\"mode:\"+t}else if(r<27)switch(t){case D.MODE_NUMBER:return 12;case D.MODE_ALPHA_NUM:return 11;case D.MODE_8BIT_BYTE:return 16;case D.MODE_KANJI:return 10;default:throw\"mode:\"+t}else if(r<41)switch(t){case D.MODE_NUMBER:return 14;case D.MODE_ALPHA_NUM:return 13;case D.MODE_8BIT_BYTE:return 16;case D.MODE_KANJI:return 12;default:throw\"mode:\"+t}else throw\"type:\"+r},n.getLostPoint=function(t){for(var r=t.getModuleCount(),h=0,i=0;i<r;i+=1)for(var v=0;v<r;v+=1){for(var _=0,B=t.isDark(i,v),y=-1;y<=1;y+=1)if(!(i+y<0||r<=i+y))for(var T=-1;T<=1;T+=1)v+T<0||r<=v+T||y==0&&T==0||B==t.isDark(i+y,v+T)&&(_+=1);_>5&&(h+=3+_-5)}for(var i=0;i<r-1;i+=1)for(var v=0;v<r-1;v+=1){var E=0;t.isDark(i,v)&&(E+=1),t.isDark(i+1,v)&&(E+=1),t.isDark(i,v+1)&&(E+=1),t.isDark(i+1,v+1)&&(E+=1),(E==0||E==4)&&(h+=3)}for(var i=0;i<r;i+=1)for(var v=0;v<r-6;v+=1)t.isDark(i,v)&&!t.isDark(i,v+1)&&t.isDark(i,v+2)&&t.isDark(i,v+3)&&t.isDark(i,v+4)&&!t.isDark(i,v+5)&&t.isDark(i,v+6)&&(h+=40);for(var v=0;v<r;v+=1)for(var i=0;i<r-6;i+=1)t.isDark(i,v)&&!t.isDark(i+1,v)&&t.isDark(i+2,v)&&t.isDark(i+3,v)&&t.isDark(i+4,v)&&!t.isDark(i+5,v)&&t.isDark(i+6,v)&&(h+=40);for(var N=0,v=0;v<r;v+=1)for(var i=0;i<r;i+=1)t.isDark(i,v)&&(N+=1);var m=Math.abs(100*N/r/r-50)/5;return h+=m*10,h},n})(),M=(function(){for(var x=new Array(256),w=new Array(256),g=0;g<8;g+=1)x[g]=1<<g;for(var g=8;g<256;g+=1)x[g]=x[g-4]^x[g-5]^x[g-6]^x[g-8];for(var g=0;g<255;g+=1)w[x[g]]=g;var l={};return l.glog=function(n){if(n<1)throw\"glog(\"+n+\")\";return w[n]},l.gexp=function(n){for(;n<0;)n+=255;for(;n>=256;)n-=255;return x[n]},l})();function K(x,w){if(typeof x.length>\"u\")throw x.length+\"/\"+w;var g=(function(){for(var n=0;n<x.length&&x[n]==0;)n+=1;for(var s=new Array(x.length-n+w),t=0;t<x.length-n;t+=1)s[t]=x[t+n];return s})(),l={};return l.getAt=function(n){return g[n]},l.getLength=function(){return g.length},l.multiply=function(n){for(var s=new Array(l.getLength()+n.getLength()-1),t=0;t<l.getLength();t+=1)for(var r=0;r<n.getLength();r+=1)s[t+r]^=M.gexp(M.glog(l.getAt(t))+M.glog(n.getAt(r)));return K(s,0)},l.mod=function(n){if(l.getLength()-n.getLength()<0)return l;for(var s=M.glog(l.getAt(0))-M.glog(n.getAt(0)),t=new Array(l.getLength()),r=0;r<l.getLength();r+=1)t[r]=l.getAt(r);for(var r=0;r<n.getLength();r+=1)t[r]^=M.gexp(M.glog(n.getAt(r))+s);return K(t,0).mod(n)},l}var Y=(function(){var x=[[1,26,19],[1,26,16],[1,26,13],[1,26,9],[1,44,34],[1,44,28],[1,44,22],[1,44,16],[1,70,55],[1,70,44],[2,35,17],[2,35,13],[1,100,80],[2,50,32],[2,50,24],[4,25,9],[1,134,108],[2,67,43],[2,33,15,2,34,16],[2,33,11,2,34,12],[2,86,68],[4,43,27],[4,43,19],[4,43,15],[2,98,78],[4,49,31],[2,32,14,4,33,15],[4,39,13,1,40,14],[2,121,97],[2,60,38,2,61,39],[4,40,18,2,41,19],[4,40,14,2,41,15],[2,146,116],[3,58,36,2,59,37],[4,36,16,4,37,17],[4,36,12,4,37,13],[2,86,68,2,87,69],[4,69,43,1,70,44],[6,43,19,2,44,20],[6,43,15,2,44,16],[4,101,81],[1,80,50,4,81,51],[4,50,22,4,51,23],[3,36,12,8,37,13],[2,116,92,2,117,93],[6,58,36,2,59,37],[4,46,20,6,47,21],[7,42,14,4,43,15],[4,133,107],[8,59,37,1,60,38],[8,44,20,4,45,21],[12,33,11,4,34,12],[3,145,115,1,146,116],[4,64,40,5,65,41],[11,36,16,5,37,17],[11,36,12,5,37,13],[5,109,87,1,110,88],[5,65,41,5,66,42],[5,54,24,7,55,25],[11,36,12,7,37,13],[5,122,98,1,123,99],[7,73,45,3,74,46],[15,43,19,2,44,20],[3,45,15,13,46,16],[1,135,107,5,136,108],[10,74,46,1,75,47],[1,50,22,15,51,23],[2,42,14,17,43,15],[5,150,120,1,151,121],[9,69,43,4,70,44],[17,50,22,1,51,23],[2,42,14,19,43,15],[3,141,113,4,142,114],[3,70,44,11,71,45],[17,47,21,4,48,22],[9,39,13,16,40,14],[3,135,107,5,136,108],[3,67,41,13,68,42],[15,54,24,5,55,25],[15,43,15,10,44,16],[4,144,116,4,145,117],[17,68,42],[17,50,22,6,51,23],[19,46,16,6,47,17],[2,139,111,7,140,112],[17,74,46],[7,54,24,16,55,25],[34,37,13],[4,151,121,5,152,122],[4,75,47,14,76,48],[11,54,24,14,55,25],[16,45,15,14,46,16],[6,147,117,4,148,118],[6,73,45,14,74,46],[11,54,24,16,55,25],[30,46,16,2,47,17],[8,132,106,4,133,107],[8,75,47,13,76,48],[7,54,24,22,55,25],[22,45,15,13,46,16],[10,142,114,2,143,115],[19,74,46,4,75,47],[28,50,22,6,51,23],[33,46,16,4,47,17],[8,152,122,4,153,123],[22,73,45,3,74,46],[8,53,23,26,54,24],[12,45,15,28,46,16],[3,147,117,10,148,118],[3,73,45,23,74,46],[4,54,24,31,55,25],[11,45,15,31,46,16],[7,146,116,7,147,117],[21,73,45,7,74,46],[1,53,23,37,54,24],[19,45,15,26,46,16],[5,145,115,10,146,116],[19,75,47,10,76,48],[15,54,24,25,55,25],[23,45,15,25,46,16],[13,145,115,3,146,116],[2,74,46,29,75,47],[42,54,24,1,55,25],[23,45,15,28,46,16],[17,145,115],[10,74,46,23,75,47],[10,54,24,35,55,25],[19,45,15,35,46,16],[17,145,115,1,146,116],[14,74,46,21,75,47],[29,54,24,19,55,25],[11,45,15,46,46,16],[13,145,115,6,146,116],[14,74,46,23,75,47],[44,54,24,7,55,25],[59,46,16,1,47,17],[12,151,121,7,152,122],[12,75,47,26,76,48],[39,54,24,14,55,25],[22,45,15,41,46,16],[6,151,121,14,152,122],[6,75,47,34,76,48],[46,54,24,10,55,25],[2,45,15,64,46,16],[17,152,122,4,153,123],[29,74,46,14,75,47],[49,54,24,10,55,25],[24,45,15,46,46,16],[4,152,122,18,153,123],[13,74,46,32,75,47],[48,54,24,14,55,25],[42,45,15,32,46,16],[20,147,117,4,148,118],[40,75,47,7,76,48],[43,54,24,22,55,25],[10,45,15,67,46,16],[19,148,118,6,149,119],[18,75,47,31,76,48],[34,54,24,34,55,25],[20,45,15,61,46,16]],w=function(n,s){var t={};return t.totalCount=n,t.dataCount=s,t},g={},l=function(n,s){switch(s){case O.L:return x[(n-1)*4+0];case O.M:return x[(n-1)*4+1];case O.Q:return x[(n-1)*4+2];case O.H:return x[(n-1)*4+3];default:return}};return g.getRSBlocks=function(n,s){var t=l(n,s);if(typeof t>\"u\")throw\"bad rs block @ typeNumber:\"+n+\"/errorCorrectionLevel:\"+s;for(var r=t.length/3,h=[],i=0;i<r;i+=1)for(var v=t[i*3+0],_=t[i*3+1],B=t[i*3+2],y=0;y<v;y+=1)h.push(w(_,B));return h},g})(),G=function(){var x=[],w=0,g={};return g.getBuffer=function(){return x},g.getAt=function(l){var n=Math.floor(l/8);return(x[n]>>>7-l%8&1)==1},g.put=function(l,n){for(var s=0;s<n;s+=1)g.putBit((l>>>n-s-1&1)==1)},g.getLengthInBits=function(){return w},g.putBit=function(l){var n=Math.floor(w/8);x.length<=n&&x.push(0),l&&(x[n]|=128>>>w%8),w+=1},g},$=function(x){var w=D.MODE_NUMBER,g=x,l={};l.getMode=function(){return w},l.getLength=function(t){return g.length},l.write=function(t){for(var r=g,h=0;h+2<r.length;)t.put(n(r.substring(h,h+3)),10),h+=3;h<r.length&&(r.length-h==1?t.put(n(r.substring(h,h+1)),4):r.length-h==2&&t.put(n(r.substring(h,h+2)),7))};var n=function(t){for(var r=0,h=0;h<t.length;h+=1)r=r*10+s(t.charAt(h));return r},s=function(t){if(\"0\"<=t&&t<=\"9\")return t.charCodeAt(0)-48;throw\"illegal char :\"+t};return l},W=function(x){var w=D.MODE_ALPHA_NUM,g=x,l={};l.getMode=function(){return w},l.getLength=function(s){return g.length},l.write=function(s){for(var t=g,r=0;r+1<t.length;)s.put(n(t.charAt(r))*45+n(t.charAt(r+1)),11),r+=2;r<t.length&&s.put(n(t.charAt(r)),6)};var n=function(s){if(\"0\"<=s&&s<=\"9\")return s.charCodeAt(0)-48;if(\"A\"<=s&&s<=\"Z\")return s.charCodeAt(0)-65+10;switch(s){case\" \":return 36;case\"$\":return 37;case\"%\":return 38;case\"*\":return 39;case\"+\":return 40;case\"-\":return 41;case\".\":return 42;case\"/\":return 43;case\":\":return 44;default:throw\"illegal char :\"+s}};return l},V=function(x){var w=D.MODE_8BIT_BYTE,g=x,l=P.stringToBytes(x),n={};return n.getMode=function(){return w},n.getLength=function(s){return l.length},n.write=function(s){for(var t=0;t<l.length;t+=1)s.put(l[t],8)},n},q=function(x){var w=D.MODE_KANJI,g=x,l=P.stringToBytesFuncs.SJIS;if(!l)throw\"sjis not supported.\";(function(t,r){var h=l(t);if(h.length!=2||(h[0]<<8|h[1])!=r)throw\"sjis not supported.\"})(\"\\u53CB\",38726);var n=l(x),s={};return s.getMode=function(){return w},s.getLength=function(t){return~~(n.length/2)},s.write=function(t){for(var r=n,h=0;h+1<r.length;){var i=(255&r[h])<<8|255&r[h+1];if(33088<=i&&i<=40956)i-=33088;else if(57408<=i&&i<=60351)i-=49472;else throw\"illegal char at \"+(h+1)+\"/\"+i;i=(i>>>8&255)*192+(i&255),t.put(i,13),h+=2}if(h<r.length)throw\"illegal char at \"+(h+1)},s},j=function(){var x=[],w={};return w.writeByte=function(g){x.push(g&255)},w.writeShort=function(g){w.writeByte(g),w.writeByte(g>>>8)},w.writeBytes=function(g,l,n){l=l||0,n=n||g.length;for(var s=0;s<n;s+=1)w.writeByte(g[s+l])},w.writeString=function(g){for(var l=0;l<g.length;l+=1)w.writeByte(g.charCodeAt(l))},w.toByteArray=function(){return x},w.toString=function(){var g=\"\";g+=\"[\";for(var l=0;l<x.length;l+=1)l>0&&(g+=\",\"),g+=x[l];return g+=\"]\",g},w},z=function(){var x=0,w=0,g=0,l=\"\",n={},s=function(r){l+=String.fromCharCode(t(r&63))},t=function(r){if(!(r<0)){if(r<26)return 65+r;if(r<52)return 97+(r-26);if(r<62)return 48+(r-52);if(r==62)return 43;if(r==63)return 47}throw\"n:\"+r};return n.writeByte=function(r){for(x=x<<8|r&255,w+=8,g+=1;w>=6;)s(x>>>w-6),w-=6},n.flush=function(){if(w>0&&(s(x<<6-w),x=0,w=0),g%3!=0)for(var r=3-g%3,h=0;h<r;h+=1)l+=\"=\"},n.toString=function(){return l},n},rr=function(x){var w=x,g=0,l=0,n=0,s={};s.read=function(){for(;n<8;){if(g>=w.length){if(n==0)return-1;throw\"unexpected end of file./\"+n}var r=w.charAt(g);if(g+=1,r==\"=\")return n=0,-1;if(r.match(/^\\s$/))continue;l=l<<6|t(r.charCodeAt(0)),n+=6}var h=l>>>n-8&255;return n-=8,h};var t=function(r){if(65<=r&&r<=90)return r-65;if(97<=r&&r<=122)return r-97+26;if(48<=r&&r<=57)return r-48+52;if(r==43)return 62;if(r==47)return 63;throw\"c:\"+r};return s},tr=function(x,w){var g=x,l=w,n=new Array(x*w),s={};s.setPixel=function(i,v,_){n[v*g+i]=_},s.write=function(i){i.writeString(\"GIF87a\"),i.writeShort(g),i.writeShort(l),i.writeByte(128),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(0),i.writeByte(255),i.writeByte(255),i.writeByte(255),i.writeString(\",\"),i.writeShort(0),i.writeShort(0),i.writeShort(g),i.writeShort(l),i.writeByte(0);var v=2,_=r(v);i.writeByte(v);for(var B=0;_.length-B>255;)i.writeByte(255),i.writeBytes(_,B,255),B+=255;i.writeByte(_.length-B),i.writeBytes(_,B,_.length-B),i.writeByte(0),i.writeString(\";\")};var t=function(i){var v=i,_=0,B=0,y={};return y.write=function(T,E){if(T>>>E)throw\"length over\";for(;_+E>=8;)v.writeByte(255&(T<<_|B)),E-=8-_,T>>>=8-_,B=0,_=0;B=T<<_|B,_=_+E},y.flush=function(){_>0&&v.writeByte(B)},y},r=function(i){for(var v=1<<i,_=(1<<i)+1,B=i+1,y=h(),T=0;T<v;T+=1)y.add(String.fromCharCode(T));y.add(String.fromCharCode(v)),y.add(String.fromCharCode(_));var E=j(),N=t(E);N.write(v,B);var m=0,U=String.fromCharCode(n[m]);for(m+=1;m<n.length;){var H=String.fromCharCode(n[m]);m+=1,y.contains(U+H)?U=U+H:(N.write(y.indexOf(U),B),y.size()<4095&&(y.size()==1<<B&&(B+=1),y.add(U+H)),U=H)}return N.write(y.indexOf(U),B),N.write(_,B),N.flush(),E.toByteArray()},h=function(){var i={},v=0,_={};return _.add=function(B){if(_.contains(B))throw\"dup key:\"+B;i[B]=v,v+=1},_.size=function(){return v},_.indexOf=function(B){return i[B]},_.contains=function(B){return typeof i[B]<\"u\"},_};return s},er=function(x,w,g){for(var l=tr(x,w),n=0;n<w;n+=1)for(var s=0;s<x;s+=1)l.setPixel(s,n,g(s,n));var t=j();l.write(t);for(var r=z(),h=t.toByteArray(),i=0;i<h.length;i+=1)r.writeByte(h[i]);return r.flush(),\"data:image/gif;base64,\"+r};return P})();(function(){qrcode.stringToBytesFuncs[\"UTF-8\"]=function(P){function D(O){for(var L=[],k=0;k<O.length;k++){var M=O.charCodeAt(k);M<128?L.push(M):M<2048?L.push(192|M>>6,128|M&63):M<55296||M>=57344?L.push(224|M>>12,128|M>>6&63,128|M&63):(k++,M=65536+((M&1023)<<10|O.charCodeAt(k)&1023),L.push(240|M>>18,128|M>>12&63,128|M>>6&63,128|M&63))}return L}return D(P)}})(),(function(P){typeof define==\"function\"&&define.amd?define([],P):typeof exports==\"object\"&&(module.exports=P())})(function(){return qrcode});\n";
const APK_B64 = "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";
