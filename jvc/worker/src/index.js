// JVC (Live, Video Call & Chat berbasis token) — Cloudflare Worker + Durable Object.
// Semua data (SQLite bawaan Durable Object) dan semua koneksi realtime (WebSocket) dipegang oleh SATU
// Durable Object "Hub" supaya presence, live room, panggilan & billing per menit konsisten.
// Worker depan: melayani file web (assets), unduhan APK dari R2, lalu meneruskan /api/* & /ws ke Hub.
import { DurableObject } from 'cloudflare:workers';

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'Content-Type, Authorization, X-JVC-App',
  'Access-Control-Allow-Methods': 'GET,POST,PUT,DELETE,OPTIONS',
};
const json = (d, status = 200) => new Response(JSON.stringify(d), { status, headers: { 'Content-Type': 'application/json', ...CORS } });

// Versi APK terbaru (dari R2 apk/version.json), di-cache 60 detik. APK lama ditolak sampai di-update.
let latestApk = { code: 0, at: 0 };
async function latestApkInfo(env) {
  if (Date.now() - latestApk.at < 60e3) return latestApk;
  const v = await env.APK.get('apk/version.json');
  const info = v ? await v.json().catch(() => ({})) : {};
  latestApk = { ...info, code: info.code || 0, at: Date.now() };
  return latestApk;
}
function unduhPage(ver, src) {
  const v = ver ? 'v' + String(ver).replace(/[^0-9.]/g, '') : '';
  const href = '/download/jvc.apk?src=' + src;
  return `<!doctype html><html lang="id"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Unduh JVC ${v}</title><style>
body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:linear-gradient(160deg,#fff0f6,#f3f0ff);color:#1f1d2b;min-height:100vh;display:flex;align-items:center;justify-content:center}
.c{background:#fff;max-width:420px;width:calc(100% - 32px);border-radius:24px;padding:28px 22px;box-shadow:0 12px 40px rgba(214,36,110,.15);text-align:center}
.logo{width:72px;height:72px;border-radius:20px;margin:0 auto 12px;background:linear-gradient(135deg,#ff4d8d,#8b5cf6);color:#fff;font:800 28px/72px system-ui}
h1{margin:0 0 4px;font-size:22px}.m{color:#6b6880;font-size:14px;margin:0 0 20px}
a.b{display:block;background:linear-gradient(135deg,#ff4d8d,#d6246e);color:#fff;text-decoration:none;font-weight:800;font-size:18px;padding:16px;border-radius:16px}
ol{text-align:left;color:#4a4760;font-size:14px;line-height:1.6;padding-left:20px;margin:20px 0 0}
.s{font-size:12px;color:#9a97ad;margin-top:16px}
</style></head><body><div class="c"><div class="logo">JVC</div><h1>Unduh JVC ${v}</h1>
<p class="m">Aplikasi live, video call &amp; chat</p>
<a class="b" id="dl" href="${href}" download="JVC.apk">⬇️ Unduh APK</a>
<ol><li>Tekan <b>Unduh APK</b>, lalu pilih <b>Unduh</b> bila Chrome bertanya.</li>
<li>Setelah selesai, buka <b>JVC.apk</b> dari notifikasi atau folder <b>Download</b>.</li>
<li>Bila diminta, izinkan <b>Instal dari sumber ini</b>, lalu tekan <b>Update / Instal</b>.</li></ol>
<p class="s">Data akun Anda tetap aman, tidak perlu daftar ulang.</p></div></body></html>`;
}
const UPDATE_FREE = ['/api/config', '/api/public/apps', '/api/public/hit', '/api/public/home'];
export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (req.method === 'OPTIONS') return new Response(null, { headers: CORS });
    if (url.pathname === '/download/jvc.apk') {
      if (req.method === 'GET' && !req.headers.has('range')) {
        const stub = env.HUB.get(env.HUB.idFromName('global'));
        ctx.waitUntil(stub.fetch('https://hub/api/public/hit', { method: 'POST', body: JSON.stringify({ src: url.searchParams.get('src') || 'langsung', ev: 'download' }) }).catch(() => {}));
      }
      const obj = await env.APK.get('apk/jvc.apk');
      if (!obj) return new Response('APK belum tersedia, coba lagi beberapa menit lagi.', { status: 404 });
      return new Response(obj.body, { headers: {
        'Content-Type': 'application/vnd.android.package-archive', 'Content-Length': String(obj.size),
        'Content-Disposition': 'attachment; filename="JVC.apk"', 'Cache-Control': 'no-cache' } });
    }
    if (url.pathname === '/unduh' || url.pathname === '/unduh/') {
      const info = await latestApkInfo(env);
      const src = (url.searchParams.get('src') || 'unduh').replace(/[^a-z0-9_-]/gi, '').slice(0, 30) || 'unduh';
      return new Response(unduhPage(info.version, src), { headers: { 'Content-Type': 'text/html; charset=utf-8', 'Cache-Control': 'no-cache' } });
    }
    if (url.pathname === '/api/public/apps') {
      latestApk.at = 0; const info = await latestApkInfo(env);
      return json({ app: 'JVC', version: info.version || null, code: info.code || 0, built_at: info.built_at || null,
        downloads: { android: url.origin + '/unduh', apk: url.origin + '/download/jvc.apk' }, web: url.origin + '/' });
    }
    if (url.pathname.startsWith('/media/')) return serveMedia(req, env, url);
    if (url.pathname.startsWith('/api/') || url.pathname === '/ws') {
      const appVer = +(req.headers.get('x-jvc-app') || url.searchParams.get('v') || 0);
      if (appVer > 0 && !UPDATE_FREE.includes(url.pathname)) {
        const lat = await latestApkInfo(env);
        if (lat.code > appVer) return json({ error: 'Versi JVC kamu sudah lama. Silakan update aplikasi dulu.', update: true }, 426);
      }
      const stub = env.HUB.get(env.HUB.idFromName('global'));
      if (url.pathname === '/api/me/location' && req.cf) {
        const h = new Headers(req.headers), cf = req.cf;
        for (const [k, v] of [['x-geo-lat', cf.latitude], ['x-geo-lng', cf.longitude], ['x-geo-city', cf.city], ['x-geo-region', cf.region], ['x-geo-country', cf.country]]) if (v) h.set(k, encodeURIComponent(String(v)));
        return stub.fetch(new Request(req, { headers: h }));
      }
      return stub.fetch(req);
    }
    return env.ASSETS.fetch(req);
  },
};

// Video rekaman/cuplikan dari R2 "jvc-media". Hanya bisa diputar dengan tiket aktif (didapat lewat WebSocket
// rec:start, yang juga menjalankan hitungan menit gratis / token). Tiket dicek ke Hub, di-cache 20 detik.
const ticketCache = new Map();
async function serveMedia(req, env, url) {
  const key = decodeURIComponent(url.pathname.slice(7));
  const pub = /^s\/\d+\/[\w.-]+$/.test(key);
  const ticket = url.searchParams.get('ticket') || '';
  const ck = ticket + '|' + key, hit = ticketCache.get(ck);
  if (!pub && (!hit || hit < Date.now())) {
    const stub = env.HUB.get(env.HUB.idFromName('global'));
    const r = await stub.fetch(`https://hub/api/media-check?ticket=${encodeURIComponent(ticket)}&key=${encodeURIComponent(key)}`);
    if (!r.ok) { ticketCache.delete(ck); return new Response('Tiket tidak berlaku. Buka ulang videonya.', { status: 403, headers: CORS }); }
    ticketCache.set(ck, Date.now() + 20e3);
    if (ticketCache.size > 5000) ticketCache.clear();
  }
  const obj = await env.MEDIA.get(key, { range: req.headers });
  if (!obj) return new Response('Video tidak ditemukan', { status: 404, headers: CORS });
  const h = new Headers(CORS);
  obj.writeHttpMetadata(h);
  h.set('Accept-Ranges', 'bytes'); h.set('Cache-Control', pub ? 'public, max-age=86400' : 'private, max-age=600');
  let status = 200;
  if (obj.range && req.headers.has('range')) {
    const off = obj.range.offset ?? (obj.range.suffix != null ? obj.size - obj.range.suffix : 0);
    const len = obj.range.length ?? (obj.size - off);
    h.set('Content-Range', `bytes ${off}-${off + len - 1}/${obj.size}`); h.set('Content-Length', String(len)); status = 206;
  } else h.set('Content-Length', String(obj.size));
  return new Response(obj.body, { status, headers: h });
}

// ---------------------------------------------------------------- helpers
const DEFAULT_SETTINGS = {
  app_name: 'JVC', token_price: '1000', packages: '10,50,100,250,500', min_custom: '5',
  free_minutes: '5', free_days_new: '7', commission: '20', default_live_rate: '2', default_call_rate: '5',
  max_rate: '100', liver_payout_price: '800', min_withdraw: '50', bank_name: 'BCA', bank_account: '-',
  bank_holder: 'Headadmin JVC', qris_image: '', admin_wa: '', welcome_bonus: '0',
  rec_free_minutes: '3',  // menit gratis per hari untuk nonton rekaman / cuplikan
  rec_rate: '1',          // token per menit setelah menit gratis rekaman habis
  tier_diamond: '500',    // saldo token minimal untuk tier Diamond
  tier_gold: '100',
  tier_silver: '20',
  // komisi Headadmin per jenis transaksi (kosong = pakai komisi umum)
  commission_live: '', commission_call: '', commission_gift: '', commission_rec: '', commission_cam: '',
  // pertumbuhan: liver baru, bonus isi ulang pertama, ajak teman
  liver_new_days: '30',       // liver baru selama N hari pertama ...
  liver_new_commission: '10', // ... komisi Headadmin hanya segini (%), lebih banyak untuk liver
  first_topup_bonus: '20',    // bonus % token pada pembelian token pertama
  referral_bonus: '5',        // token untuk pengajak & teman yang diajak, setelah teman isi token pertama kali
  preset_backup: '',
};
// "Mode Pertumbuhan": pengaturan rekomendasi agar liver & pengguna betah (bisa dikembalikan)
const GROWTH_PRESET = {
  welcome_bonus: '5', free_minutes: '5', free_days_new: '14', rec_free_minutes: '5',
  commission: '20', liver_new_days: '30', liver_new_commission: '10', first_topup_bonus: '20', referral_bonus: '5', min_withdraw: '30',
};
const now = () => Date.now();
const today = () => new Date(Date.now() + 7 * 3600e3).toISOString().slice(0, 10); // WIB
const enc = new TextEncoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf)));
const randHex = (n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, '0')).join('');
async function pbkdf2(pass, salt, iter = 100000) {
  const key = await crypto.subtle.importKey('raw', enc.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: enc.encode(salt), iterations: iter }, key, 256));
}
async function hashPass(p) { const salt = randHex(16); return `pbkdf2$100000$${salt}$${await pbkdf2(p, salt)}`; }
async function checkPass(p, h) {
  const [k, it, salt, hash] = String(h).split('$');
  if (k !== 'pbkdf2' || !salt) return false;
  const got = await pbkdf2(p, salt, +it);
  if (got.length !== hash.length) return false;
  let d = 0; for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return d === 0;
}
function normPhone(p) {
  if (!p) return null;
  let s = String(p).replace(/[^0-9+]/g, '');
  if (s.startsWith('+')) s = s.slice(1);
  if (s.startsWith('0')) s = '62' + s.slice(1);
  if (s.startsWith('8')) s = '62' + s;
  return s.length >= 9 ? s : null;
}
const normEmail = (e) => (e && /.+@.+\..+/.test(e) ? String(e).trim().toLowerCase() : null);
class HttpError extends Error { constructor(msg, status = 400, extra) { super(msg); this.status = status; this.extra = extra; } }
const fail = (m, s = 400, extra) => { throw new HttpError(m, s, extra); };

const GIFTS = [
  { id: 'rose', e: '🌹', n: 'Mawar', c: 1 }, { id: 'heart', e: '💖', n: 'Hati', c: 5 }, { id: 'choco', e: '🍫', n: 'Cokelat', c: 10 },
  { id: 'bear', e: '🧸', n: 'Boneka', c: 20 }, { id: 'ring', e: '💍', n: 'Cincin', c: 50 }, { id: 'car', e: '🏎️', n: 'Mobil Sport', c: 100 },
  { id: 'rocket', e: '🚀', n: 'Roket', c: 200 }, { id: 'castle', e: '🏰', n: 'Istana', c: 500 },
];
// 10 profil Host Hiburan bawaan (nama samaran, avatar inisial bergradasi; tanpa foto orang sungguhan).
const SEED_HOSTS = [['Kirana', 'Cerita santai & musik akustik'], ['Ayu Senja', 'Teman ngobrol sore hari'], ['Dinda Ceria', 'Konten lucu bikin senyum'],
  ['Nadia Melodi', 'Nyanyi & cover lagu'], ['Salsa Santai', 'Vlog harian santai'], ['Putri Pagi', 'Semangat pagi & tips harian'],
  ['Mira Musik', 'Musik & karaoke'], ['Laras Lucu', 'Komedi singkat'], ['Tiara Malam', 'Cerita malam & curhat'], ['Vina Vibes', 'Dance & good vibes']];
const hostAvatar = (name, i) => {
  const h = (i * 37 + 320) % 360, ini = name.split(' ').map((w) => w[0]).join('').slice(0, 2).toUpperCase();
  const svg = `<svg xmlns='http://www.w3.org/2000/svg' width='256' height='256'><defs><linearGradient id='g' x1='0' y1='0' x2='1' y2='1'><stop offset='0' stop-color='hsl(${h},85%,62%)'/><stop offset='1' stop-color='hsl(${(h + 50) % 360},80%,55%)'/></linearGradient></defs><rect width='256' height='256' fill='url(#g)'/><text x='128' y='150' font-family='Arial' font-size='96' font-weight='700' fill='white' text-anchor='middle'>${ini}</text></svg>`;
  return 'data:image/svg+xml;base64,' + btoa(svg);
};
const levelOf = (xp) => Math.min(99, Math.floor(Math.sqrt((xp || 0) / 5)) + 1);
const SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE,
  pass_hash TEXT NOT NULL, gender TEXT DEFAULT '', city TEXT DEFAULT '', bio TEXT DEFAULT '', avatar TEXT DEFAULT '',
  tokens INTEGER NOT NULL DEFAULT 0, earnings INTEGER NOT NULL DEFAULT 0, live_rate INTEGER NOT NULL DEFAULT 0,
  call_rate INTEGER NOT NULL DEFAULT 0, bank_info TEXT DEFAULT '', banned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, last_seen INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, tokens INTEGER NOT NULL,
  amount INTEGER NOT NULL, method TEXT NOT NULL, proof TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', note TEXT DEFAULT '',
  created_at INTEGER NOT NULL, processed_at INTEGER);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL,
  amount INTEGER NOT NULL, note TEXT DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS free_usage(user_id INTEGER NOT NULL, day TEXT NOT NULL, minutes INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, day));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, from_id INTEGER NOT NULL, to_id INTEGER NOT NULL,
  body TEXT NOT NULL, created_at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_msg_pair ON messages(from_id, to_id);
CREATE TABLE IF NOT EXISTS withdrawals(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, tokens INTEGER NOT NULL,
  amount INTEGER NOT NULL, bank_info TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, processed_at INTEGER);
CREATE TABLE IF NOT EXISTS sessions_log(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, liver_id INTEGER NOT NULL,
  payer_id INTEGER, minutes INTEGER NOT NULL DEFAULT 0, free_minutes INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL, ended_at INTEGER);
CREATE TABLE IF NOT EXISTS media(id INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL, upload_id TEXT, owner_id INTEGER NOT NULL,
  kind TEXT NOT NULL, title TEXT DEFAULT '', mime TEXT DEFAULT '', size INTEGER DEFAULT 0, duration REAL DEFAULT 0,
  status TEXT NOT NULL DEFAULT 'uploading', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS clips(id INTEGER PRIMARY KEY AUTOINCREMENT, media_id INTEGER NOT NULL, liver_id INTEGER,
  title TEXT NOT NULL, start_s REAL NOT NULL DEFAULT 0, end_s REAL NOT NULL, thumb TEXT DEFAULT '', kind TEXT NOT NULL DEFAULT 'cuplikan',
  views INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS follows(user_id INTEGER NOT NULL, liver_id INTEGER NOT NULL, created_at INTEGER NOT NULL, PRIMARY KEY(user_id, liver_id));
CREATE TABLE IF NOT EXISTS hits(day TEXT NOT NULL, src TEXT NOT NULL, ev TEXT NOT NULL, n INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(day, src, ev));
CREATE TABLE IF NOT EXISTS statuses(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, text TEXT NOT NULL DEFAULT '',
  image TEXT DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS status_likes(status_id INTEGER NOT NULL, user_id INTEGER NOT NULL, PRIMARY KEY(status_id,user_id));
CREATE TABLE IF NOT EXISTS rebroadcasts(host_id INTEGER PRIMARY KEY, clip_ids TEXT NOT NULL, title TEXT NOT NULL DEFAULT '', started_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS revenue(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, payer_id INTEGER, liver_id INTEGER, gross INTEGER NOT NULL,
  liver_share INTEGER NOT NULL DEFAULT 0, admin_cut INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE INDEX IF NOT EXISTS idx_rev_time ON revenue(created_at);
CREATE TABLE IF NOT EXISTS live_history(id INTEGER PRIMARY KEY AUTOINCREMENT, liver_id INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', started_at INTEGER NOT NULL,
  ended_at INTEGER, peak INTEGER NOT NULL DEFAULT 0, unique_viewers INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0, admin_cut INTEGER NOT NULL DEFAULT 0,
  ended_by TEXT NOT NULL DEFAULT '', clip_id INTEGER);
CREATE TABLE IF NOT EXISTS series(id INTEGER PRIMARY KEY AUTOINCREMENT, title TEXT NOT NULL, synopsis TEXT NOT NULL DEFAULT '', genre TEXT NOT NULL DEFAULT '', poster TEXT NOT NULL DEFAULT '',
  total_eps INTEGER NOT NULL DEFAULT 0, free_eps INTEGER NOT NULL DEFAULT 3, ep_price INTEGER NOT NULL DEFAULT 5, full_price INTEGER NOT NULL DEFAULT 0, published INTEGER NOT NULL DEFAULT 0, views INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS episodes(id INTEGER PRIMARY KEY AUTOINCREMENT, series_id INTEGER NOT NULL, ep_no INTEGER NOT NULL, title TEXT NOT NULL DEFAULT '', media_id INTEGER NOT NULL,
  start_s REAL NOT NULL DEFAULT 0, end_s REAL NOT NULL DEFAULT 0, thumb TEXT NOT NULL DEFAULT '', views INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, UNIQUE(series_id, ep_no));
CREATE TABLE IF NOT EXISTS series_unlocks(user_id INTEGER NOT NULL, series_id INTEGER NOT NULL, ep_no INTEGER NOT NULL, tokens INTEGER NOT NULL DEFAULT 0, created_at INTEGER NOT NULL, PRIMARY KEY(user_id, series_id, ep_no));
CREATE TABLE IF NOT EXISTS geo_cache(k TEXT PRIMARY KEY, district TEXT, city TEXT, province TEXT, at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS rec_usage(user_id INTEGER NOT NULL, day TEXT NOT NULL, minutes INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, day));`;

// ---------------------------------------------------------------- Durable Object
export class Hub extends DurableObject {
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.sqlApi = ctx.storage.sql;
    for (const stmt of SCHEMA.split(';').map((s) => s.trim()).filter(Boolean)) this.sqlApi.exec(stmt);
    for (const col of ["source TEXT DEFAULT ''", 'views INTEGER NOT NULL DEFAULT 0', "payout_method TEXT DEFAULT ''", "payout_provider TEXT DEFAULT ''",
      "payout_number TEXT DEFAULT ''", "payout_name TEXT DEFAULT ''"]) { try { this.sqlApi.exec('ALTER TABLE users ADD COLUMN ' + col); } catch {} } // sudah ada
    for (const col of ['rate INTEGER', 'published INTEGER NOT NULL DEFAULT 1', 'in_feed INTEGER NOT NULL DEFAULT 0']) { try { this.sqlApi.exec('ALTER TABLE clips ADD COLUMN ' + col); } catch {} }
    try { this.sqlApi.exec('ALTER TABLE media ADD COLUMN archived INTEGER NOT NULL DEFAULT 0'); } catch {} // 1 = video asli sudah diclipper, dihapus otomatis saat potongan terakhir hilang
    for (const col of ['xp INTEGER NOT NULL DEFAULT 0', 'free_watch INTEGER NOT NULL DEFAULT 0', 'cam_rate INTEGER NOT NULL DEFAULT 0', 'lat REAL', 'lng REAL', "loc_district TEXT NOT NULL DEFAULT ''",
      "loc_city TEXT NOT NULL DEFAULT ''", "loc_province TEXT NOT NULL DEFAULT ''", 'loc_hidden INTEGER NOT NULL DEFAULT 0', 'ref_by INTEGER', 'ref_paid INTEGER NOT NULL DEFAULT 0', 'bonus_tokens INTEGER NOT NULL DEFAULT 0', 'bonus_earnings INTEGER NOT NULL DEFAULT 0', 'loc_at INTEGER NOT NULL DEFAULT 0', "loc_src TEXT NOT NULL DEFAULT ''", 'free_access INTEGER NOT NULL DEFAULT 0']) { try { this.sqlApi.exec('ALTER TABLE users ADD COLUMN ' + col); } catch {} }
    for (const col of ['bg INTEGER NOT NULL DEFAULT 0', "video TEXT NOT NULL DEFAULT ''", 'font INTEGER NOT NULL DEFAULT 0', "privacy TEXT NOT NULL DEFAULT 'public'"]) { try { this.sqlApi.exec('ALTER TABLE statuses ADD COLUMN ' + col); } catch {} }
    if (!this.one("SELECT value FROM settings WHERE key='growth_v1'")) { // Mode Pertumbuhan jadi bawaan (sekali), simpan cadangan agar bisa dikembalikan
      const cur = this.allSettings(), bak = {}; for (const k of Object.keys(GROWTH_PRESET)) bak[k] = cur[k];
      const up = (k, v) => this.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v);
      up('preset_backup', JSON.stringify(bak)); for (const [k, v] of Object.entries(GROWTH_PRESET)) up(k, v); up('growth_v1', '1');
    }
    if (!this.one("SELECT value FROM settings WHERE key='revenue_v1'")) {
      const c = this.num('commission');
      for (const l of this.all("SELECT * FROM ledger WHERE amount<0 AND kind IN ('live','call','rec','gift','cam')")) {
        const gross = -l.amount, toAdmin = l.kind === 'rec' && / JVC$/.test(l.note || '');
        const share = toAdmin ? 0 : Math.floor(gross * (100 - c) / 100);
        this.run('INSERT INTO revenue(kind,payer_id,liver_id,gross,liver_share,admin_cut,created_at) VALUES(?,?,?,?,?,?,?)', l.kind, l.user_id, null, gross, share, gross - share, l.created_at);
      }
      this.run("INSERT INTO settings(key,value) VALUES('revenue_v1','1')");
    }
    if (!this.one("SELECT value FROM settings WHERE key='seed_hosts_v1'")) {
      SEED_HOSTS.forEach(([name, bio], i) => {
        if (!this.one("SELECT id FROM users WHERE role='channel' AND name=?", name))
          this.run("INSERT INTO users(role,name,pass_hash,bio,avatar,free_watch,created_at) VALUES('channel',?,?,?,?,1,?)", name, 'x$disabled', bio, hostAvatar(name, i), Date.now());
      });
      this.run("INSERT INTO settings(key,value) VALUES('seed_hosts_v1','1')");
    }
    if (!this.one("SELECT value FROM settings WHERE key='seed_hosts_v2'")) { // avatar inisial bawaan -> avatar ilustrasi wanita (dibuat di aplikasi)
      SEED_HOSTS.forEach(([name], i) => this.run("UPDATE users SET avatar='' WHERE role='channel' AND name=? AND avatar=?", name, hostAvatar(name, i)));
      this.run("INSERT INTO settings(key,value) VALUES('seed_hosts_v2','1')");
    }
    this.sockets = new Map();   // socketId -> {id, uid, role, ws}
    this.presence = new Map();  // userId -> Set(socketId)
    this.liveRooms = new Map(); // liverId -> {liverId, title, startedAt, viewers: Map(uid->sid), liverSocket}
    this.busy = new Set();
    this.calls = new Map();
    this.billing = new Map();
    this.tickets = new Map();
    this.rbViewers = new Map(); // hostId -> Map(uid -> sid)   // ticket -> {uid, key, billKey}
    this.ready = ctx.blockConcurrencyWhile(() => this.seedAdmin());
  }
  // --- sql helpers
  all(sql, ...p) { return this.sqlApi.exec(sql, ...p).toArray(); }
  one(sql, ...p) { return this.all(sql, ...p)[0]; }
  run(sql, ...p) { this.sqlApi.exec(sql, ...p); }
  insert(sql, ...p) { return this.one(sql + ' RETURNING id', ...p).id; }
  setting(k) { const r = this.one('SELECT value FROM settings WHERE key=?', k); return r ? r.value : DEFAULT_SETTINGS[k]; }
  num(k) { return Number(this.setting(k)) || 0; }
  commOf(kind, liverId) {
    const v = this.setting('commission_' + kind);
    let c = v !== '' && v != null && isFinite(+v) ? Math.max(0, Math.min(100, +v)) : this.num('commission');
    const days = this.num('liver_new_days');
    if (liverId && days > 0) { const l = this.getUser(liverId); if (l && l.role === 'liver' && now() - l.created_at < days * 86400e3) c = Math.min(c, Math.max(0, this.num('liver_new_commission'))); }
    return c;
  }
  revenue(kind, payerId, liverId, gross, share) {
    this.run('INSERT INTO revenue(kind,payer_id,liver_id,gross,liver_share,admin_cut,created_at) VALUES(?,?,?,?,?,?,?)', kind, payerId, liverId || null, gross, share, gross - share, now());
  }
  allSettings() { const o = { ...DEFAULT_SETTINGS }; for (const r of this.all('SELECT key,value FROM settings')) o[r.key] = r.value; return o; }
  getUser(id) { return this.one('SELECT * FROM users WHERE id=?', id); }
  // token bonus (daftar, beli pertama, ajak teman, bonus admin) bukan uang: dipakai lebih dulu,
  // dan bagian liver dari token bonus masuk "poin bonus" yang tidak bisa dicairkan.
  addBonus(uid, amt) { this.run('UPDATE users SET tokens=tokens+?, bonus_tokens=bonus_tokens+? WHERE id=?', amt, amt, uid); }
  spend(payer, liverId, kind, cost) {
    const bonusUsed = Math.min(Math.max(0, Math.min(payer.bonus_tokens || 0, payer.tokens)), cost), paid = cost - bonusUsed;
    const comm = liverId ? this.commOf(kind, liverId) : 100;
    const share = Math.floor(cost * (100 - comm) / 100), paidShare = Math.floor(paid * (100 - comm) / 100), bonusShare = share - paidShare;
    this.run('UPDATE users SET tokens=tokens-?, bonus_tokens=bonus_tokens-? WHERE id=?', cost, bonusUsed, payer.id);
    this.revenue(kind, payer.id, liverId, paid, paidShare);
    if (liverId) this.run('UPDATE users SET earnings=earnings+?, bonus_earnings=bonus_earnings+? WHERE id=?', paidShare, bonusShare, liverId);
    return { share, paidShare, bonusShare, bonusUsed };
  }
  ledger(uid, kind, amount, note = '') { this.run('INSERT INTO ledger(user_id,kind,amount,note,created_at) VALUES(?,?,?,?,?)', uid, kind, amount, note, now()); }
  freeLeft(u) {
    if (!u || u.role !== 'visitor') return 0;
    const days = this.num('free_days_new');
    if (days > 0 && now() - u.created_at > days * 86400e3) return 0;
    const used = this.one('SELECT minutes FROM free_usage WHERE user_id=? AND day=?', u.id, today());
    return Math.max(0, this.num('free_minutes') - (used ? used.minutes : 0));
  }
  // Tier pengunjung berdasarkan saldo token (saldo persisnya tidak pernah ditampilkan ke liver)
  tier(u) {
    if (!u || u.role !== 'visitor') return '';
    const t = Math.max(0, (u.tokens || 0) - (u.bonus_tokens || 0));
    return t >= this.num('tier_diamond') ? 'diamond' : t >= this.num('tier_gold') ? 'gold' : t >= this.num('tier_silver') ? 'silver' : 'member';
  }
  publicUser(u, extra = {}) {
    if (!u) return null;
    return { id: u.id, role: u.role, name: u.name, gender: u.gender, city: u.city, bio: u.bio, avatar: u.avatar,
      live_rate: u.live_rate, call_rate: u.call_rate, cam_rate: u.cam_rate || 0, views: u.views || 0, tier: this.tier(u), channel: u.role === 'channel', level: levelOf(u.xp), free_watch: u.role === 'channel' && !!u.free_watch,
      online: u.role !== 'channel' && this.presence.has(u.id), live: this.liveRooms.has(u.id), busy: this.busy.has(u.id), ...extra };
  }
  payoutText(u) {
    if (!u.payout_number) return u.bank_info || '';
    return `${u.payout_method === 'ewallet' ? 'E-wallet' : 'Bank'} ${u.payout_provider} ${u.payout_number} a.n. ${u.payout_name}`;
  }
  selfUser(u) {
    return { ...this.publicUser(u), email: u.email, phone: u.phone, tokens: u.tokens, earnings: u.earnings, bonus_tokens: Math.min(u.bonus_tokens || 0, u.tokens || 0), bonus_earnings: u.bonus_earnings || 0,
      bank_info: this.payoutText(u), payout: { method: u.payout_method || 'bank', provider: u.payout_provider || '', number: u.payout_number || '', name: u.payout_name || '' },
      created_at: u.created_at, free_left: this.freeLeft(u), xp: u.xp || 0, free_access: !!u.free_access,
      location: { set: u.lat != null, hidden: !!u.loc_hidden, district: u.loc_district || '', city: u.loc_city || '', province: u.loc_province || '', at: u.loc_at || 0, src: u.loc_src || '' } };
  }
  // Akun pengunjung "akses gratis" (dibuat sekali, diminta pemilik): semua fitur tanpa token, tersembunyi dari liver.
  seedFreeAccount() {
    if (this.one("SELECT value FROM settings WHERE key='vip_seed_v1'")) return;
    if (!this.one('SELECT id FROM users WHERE email=?', 'vip@jvc.id'))
      this.run("INSERT INTO users(role,name,email,pass_hash,free_access,created_at) VALUES('visitor','VIP',?,?,1,?)", 'vip@jvc.id', 'pbkdf2$100000$4b17d97616d6f933f069ba2e5adf4cd7$bTYnSL/oqKV98e+tO8SLlLH2gXyE0MglT8uSG4p9TIY=', now());
    this.run("INSERT OR REPLACE INTO settings(key,value) VALUES('vip_seed_v1','1')");
  }
  async seedAdmin() {
    this.seedFreeAccount();
    const email = normEmail(this.env.ADMIN_EMAIL || 'headadmin@jvc.id');
    const adm = this.one("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
    if (adm) {
      // Pemulihan login Headadmin: bila hash di konfigurasi berubah (atau belum pernah diterapkan), samakan email & password
      // akun Headadmin dengan konfigurasi, dan pastikan tidak diblokir. Berjalan sekali per hash.
      const h = this.env.ADMIN_PASS_HASH;
      if (h && this.one("SELECT value FROM settings WHERE key='admin_reset_hash'")?.value !== h) {
        try { this.run('UPDATE users SET email=NULL WHERE email=? AND id<>?', email, adm.id); } catch {}
        this.run('UPDATE users SET email=?, pass_hash=?, banned=0 WHERE id=?', email, h, adm.id);
        this.run("INSERT OR REPLACE INTO settings(key,value) VALUES('admin_reset_hash',?)", h);
        this.run('DELETE FROM sessions WHERE user_id=?', adm.id);
      }
      return;
    }
    const hash = this.env.ADMIN_PASS_HASH || await hashPass('admin12345');
    this.run("INSERT INTO users(role,name,email,pass_hash,created_at) VALUES('admin','Headadmin',?,?,?)", email, hash, now());
  }
  // ICE: STUN + TURN. Bila secret TURN_KEY_ID & TURN_KEY_TOKEN (Cloudflare Realtime TURN) diisi, buat kredensial
  // TURN sementara (24 jam) supaya video tetap tersambung di jaringan seluler / NAT ketat. Di-cache 12 jam.
  async iceServers() {
    const base = [{ urls: ['stun:stun.cloudflare.com:3478', 'stun:stun.l.google.com:19302'] }];
    if (this.env.TURN_URL) base.push({ urls: this.env.TURN_URL.split(','), username: this.env.TURN_USER, credential: this.env.TURN_PASS });
    if (!this.env.TURN_KEY_ID || !this.env.TURN_KEY_TOKEN) return base;
    if (this.turnCache && this.turnCache.exp > now()) return this.turnCache.list;
    try {
      const r = await fetch(`https://rtc.live.cloudflare.com/v1/turn/keys/${this.env.TURN_KEY_ID}/credentials/generate-ice-servers`, {
        method: 'POST', headers: { Authorization: `Bearer ${this.env.TURN_KEY_TOKEN}`, 'Content-Type': 'application/json' }, body: JSON.stringify({ ttl: 172800 }) });
      if (!r.ok) throw new Error('TURN ' + r.status);
      const d = await r.json();
      const list = [...base, ...(Array.isArray(d.iceServers) ? d.iceServers : [d.iceServers])];
      this.turnCache = { list, exp: now() + 12 * 3600e3 };
      return list;
    } catch (e) { console.error('TURN gagal', e.message); return base; }
  }
  hit(src, ev) { this.run('INSERT INTO hits(day,src,ev,n) VALUES(?,?,?,1) ON CONFLICT(day,src,ev) DO UPDATE SET n=n+1', today(), src, ev); }
  newSession(uid) { const t = randHex(32); this.run('INSERT INTO sessions(token,user_id,created_at) VALUES(?,?,?)', t, uid, now()); return t; }
  userByToken(t) { const s = t && this.one('SELECT user_id FROM sessions WHERE token=?', t); return s ? this.getUser(s.user_id) : null; }

  // --- realtime helpers
  send(sid, ev, d) { const s = this.sockets.get(sid); if (s) try { s.ws.send(JSON.stringify({ e: ev, d })); } catch {} }
  emitUser(uid, ev, d) { for (const sid of this.presence.get(uid) || []) this.send(sid, ev, d); }
  emitAll(ev, d) { for (const sid of this.sockets.keys()) this.send(sid, ev, d); }
  emitAdmin(what) { for (const s of this.sockets.values()) if (s.role === 'admin') this.send(s.id, 'admin:refresh', what); }
  emitRoom(liverId, ev, d) { const r = this.liveRooms.get(liverId); if (!r) return; this.send(r.liverSocket, ev, d); for (const sid of r.viewers.values()) this.send(sid, ev, d); }
  pushUser(uid) { const u = this.getUser(uid); if (u) this.emitUser(uid, 'me', this.selfUser(u)); }
  kickUser(uid) { for (const sid of [...(this.presence.get(uid) || [])]) { try { this.sockets.get(sid)?.ws.close(4001, 'unauthorized'); } catch {} this.onClose(sid); } }
  notify(uid, text) {
    const admin = this.one("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1"); if (!admin) return;
    const m = this.one('INSERT INTO messages(from_id,to_id,body,created_at) VALUES(?,?,?,?) RETURNING *', admin.id, uid, text, now());
    this.emitUser(uid, 'dm', m);
  }

  // --- billing (dibayar di awal tiap menit)
  startBilling(key, { kind, payerId, liverId, rate, onStop, graceMs = 0, noFree = false }) {
    const logId = this.insert('INSERT INTO sessions_log(kind,liver_id,payer_id,started_at) VALUES(?,?,?,?)', kind, liverId, payerId, now());
    const b = { key, kind, payerId, liverId, rate, onStop, logId, timer: null, noFree };
    this.billing.set(key, b);
    const msg = noFree ? `Pratinjau gratis selesai. Lanjut menonton butuh ${rate} token/menit.` : 'Token / menit gratis kamu habis. Silakan beli token untuk melanjutkan.';
    const loop = () => { b.timer = setInterval(() => { if (!this.chargeMinute(b)) this.stopBilling(key, msg); }, 60e3); };
    if (graceMs > 0) { // pratinjau gratis dulu, baru ditagih
      b.timer = setTimeout(() => { if (!this.billing.has(key)) return; if (!this.chargeMinute(b)) return this.stopBilling(key, msg); loop(); }, graceMs);
      return true;
    }
    if (!this.chargeMinute(b)) { this.stopBilling(key); return false; } // pemanggil yang memberi tahu pengguna
    loop();
    return true;
  }
  recFreeLeft(u) {
    const used = this.one('SELECT minutes FROM rec_usage WHERE user_id=? AND day=?', u.id, today());
    return Math.max(0, this.num('rec_free_minutes') - (used ? used.minutes : 0));
  }
  chargeMinute(b) {
    const payer = this.getUser(b.payerId); if (!payer) return false;
    const isRec = b.kind === 'rec';
    const free = b.noFree ? 0 : isRec ? this.recFreeLeft(payer) : this.freeLeft(payer);
    if (payer.free_access) {
      this.run('UPDATE sessions_log SET minutes=minutes+1 WHERE id=?', b.logId);
    } else if (free > 0) {
      this.run(`INSERT INTO ${isRec ? 'rec_usage' : 'free_usage'}(user_id,day,minutes) VALUES(?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET minutes=minutes+1`, payer.id, today());
      this.run('UPDATE sessions_log SET minutes=minutes+1, free_minutes=free_minutes+1 WHERE id=?', b.logId);
    } else {
      if (payer.tokens < b.rate) return false;
      const sp = this.spend(payer, b.liverId, b.kind, b.rate);
      this.run('UPDATE sessions_log SET minutes=minutes+1, tokens=tokens+? WHERE id=?', b.rate, b.logId);
      const label = { call: 'Video call', live: 'Nonton live', rec: 'Nonton rekaman', cam: 'Cam-to-cam' }[b.kind];
      const lname = b.liverId ? this.getUser(b.liverId)?.name || '' : 'JVC';
      this.ledger(payer.id, b.kind, -b.rate, `${label} ${lname}`);
      this.run('UPDATE users SET xp=xp+? WHERE id=?', b.rate, payer.id);
      if (b.liverId) {
        this.run('UPDATE users SET xp=xp+? WHERE id=?', b.rate, b.liverId);
        this.ledger(b.liverId, 'earn', sp.share, `${label} oleh ${payer.name}${sp.bonusShare ? ` (${sp.bonusShare} poin bonus)` : ''}`);
        this.pushUser(b.liverId);
      }
    }
    this.pushUser(payer.id);
    this.emitUser(payer.id, 'billing:tick', { key: b.key, kind: b.kind, free_used: free > 0, free_left: Math.max(0, free - 1) });
    return true;
  }
  stopBilling(key, reason) {
    const b = this.billing.get(key); if (!b) return;
    clearInterval(b.timer); clearTimeout(b.timer); this.billing.delete(key);
    this.run('UPDATE sessions_log SET ended_at=? WHERE id=?', now(), b.logId);
    if (reason && b.onStop) b.onStop(reason);
  }
  // ---- Cloudflare Realtime SFU: liver kirim video SEKALI ke SFU, setiap penonton menarik dari SFU (WebRTC, sub-detik).
  sfuOn() { return !!(this.env.SFU_APP_ID && this.env.SFU_APP_SECRET); }
  async sfu(path, method = 'POST', body) {
    const r = await fetch(`https://rtc.live.cloudflare.com/v1/apps/${this.env.SFU_APP_ID}${path}`, { method,
      headers: { Authorization: `Bearer ${this.env.SFU_APP_SECRET}`, 'Content-Type': 'application/json' }, body: body ? JSON.stringify(body) : undefined });
    const j = await r.json().catch(() => ({}));
    if (!r.ok || j.errorCode) throw new Error(j.errorDescription || `SFU ${r.status}`);
    const bad = (j.tracks || []).find((t) => t.errorCode); if (bad) throw new Error(bad.errorDescription || bad.errorCode);
    return j;
  }
  async sfuPublish(uid, sid, d) {
    const room = this.liveRooms.get(uid);
    if (!room || room.liverSocket !== sid) throw new Error('Live tidak aktif');
    if (!this.sfuOn()) throw new Error('SFU belum aktif');
    const ses = await this.sfu('/sessions/new');
    const tracks = (d.tracks || []).slice(0, 4).map((t) => ({ location: 'local', mid: String(t.mid), trackName: String(t.trackName).slice(0, 32) }));
    const j = await this.sfu(`/sessions/${ses.sessionId}/tracks/new`, 'POST', { sessionDescription: { type: 'offer', sdp: String(d.sdp) }, tracks });
    const again = !!room.sfu;
    room.sfu = { sessionId: ses.sessionId, tracks: tracks.map((t) => t.trackName) };
    if (again) for (const vsid of room.viewers.values()) this.send(vsid, 'live:resfu', { liverId: uid }); // liver sambung ulang: penonton tarik ulang
    return { sdp: j.sessionDescription.sdp };
  }
  async sfuPull(uid, d) {
    const room = this.liveRooms.get(+d.liverId);
    if (!room || !room.viewers.has(uid)) throw new Error('Kamu belum bergabung di live ini');
    if (!room.sfu) throw new Error('SFU belum siap');
    const ses = await this.sfu('/sessions/new');
    const j = await this.sfu(`/sessions/${ses.sessionId}/tracks/new`, 'POST', {
      tracks: room.sfu.tracks.map((trackName) => ({ location: 'remote', sessionId: room.sfu.sessionId, trackName })) });
    room.sfuViewers = room.sfuViewers || new Map();
    const old = room.sfuViewers.get(uid); if (old) this.sfuClose(old);
    room.sfuViewers.set(uid, { sessionId: ses.sessionId, mids: (j.tracks || []).map((t) => t.mid) });
    return { sessionId: ses.sessionId, sdp: j.sessionDescription.sdp };
  }
  async sfuAnswer(uid, d) {
    const room = this.liveRooms.get(+d.liverId); const v = room?.sfuViewers?.get(uid);
    if (!v || v.sessionId !== d.sessionId) throw new Error('Sesi tidak valid');
    await this.sfu(`/sessions/${v.sessionId}/renegotiate`, 'PUT', { sessionDescription: { type: 'answer', sdp: String(d.sdp) } });
    return { ok: 1 };
  }
  sfuClose(v) { if (v && v.mids?.length) this.sfu(`/sessions/${v.sessionId}/tracks/close`, 'PUT', { tracks: v.mids.map((mid) => ({ mid })), force: true }).catch(() => {}); }
  // jumlah penonton yang terlihat (akun akses gratis tidak dihitung / tidak terlihat liver)
  vcount(room) { let n = 0; for (const id of room.viewers.keys()) if (!room.hid?.has(id)) n++; return n; }
  leaveLive(liverId, viewerId, reason) {
    const room = this.liveRooms.get(liverId); if (!room) return;
    const sid = room.viewers.get(viewerId); if (!sid) return;
    this.camEnd(liverId, viewerId); room.camReq.delete(viewerId);
    room.viewers.delete(viewerId); room.hid?.delete(viewerId);
    if (room.sfuViewers?.has(viewerId)) { this.sfuClose(room.sfuViewers.get(viewerId)); room.sfuViewers.delete(viewerId); }
    this.stopBilling(`live:${liverId}:${viewerId}`);
    if (reason) this.send(sid, 'live:kicked', { liverId, reason });
    this.send(room.liverSocket, 'live:viewer-left', { socketId: sid, userId: viewerId });
    this.emitRoom(liverId, 'live:count', { liverId, viewers: this.vcount(room) });
  }
  camEnd(liverId, vid, reason) {
    const room = this.liveRooms.get(liverId); const c = room?.cams.get(vid); if (!c) return;
    room.cams.delete(vid); this.stopBilling(c.key);
    this.send(c.sid, 'cam:ended', { liverId, reason: reason || '' });
    this.send(room.liverSocket, 'cam:ended', { userId: vid, socketId: c.sid });
  }
  liveMoney(liverId, since, until = now()) {
    return this.one("SELECT COALESCE(SUM(gross),0) g, COALESCE(SUM(admin_cut),0) c FROM revenue WHERE liver_id=? AND kind IN ('live','gift','cam') AND created_at>=? AND created_at<=?", liverId, since, until);
  }
  endLive(liverId, endedBy = '') {
    const room = this.liveRooms.get(liverId); if (!room) return;
    if (room.histId) { const mo = this.liveMoney(liverId, room.startedAt);
      this.run('UPDATE live_history SET ended_at=?, peak=?, unique_viewers=?, tokens=?, admin_cut=?, ended_by=? WHERE id=?', now(), room.peak, room.uniq.size, mo.g, mo.c, endedBy, room.histId); }
    for (const vid of [...room.cams.keys()]) this.camEnd(liverId, vid);
    for (const sid of room.viewers.values()) this.send(sid, 'live:ended', { liverId });
    for (const vid of [...room.viewers.keys()]) this.leaveLive(liverId, vid);
    this.liveRooms.delete(liverId);
    this.emitAll('lives:changed'); this.emitAdmin('live');
  }
  endCall(callId, reason) {
    const c = this.calls.get(callId); if (!c) return;
    this.calls.delete(callId); this.stopBilling(`call:${callId}`);
    this.busy.delete(c.liverId); this.busy.delete(c.callerId);
    this.send(c.callerSocket, 'call:ended', { callId, reason });
    if (c.liverSocket) this.send(c.liverSocket, 'call:ended', { callId, reason });
    this.emitAll('lives:changed'); this.emitAdmin('call');
  }

  // ---------------------------------------------------------------- HTTP
  async fetch(req) {
    await this.ready;
    const url = new URL(req.url);
    if (url.pathname === '/ws') return this.acceptWs(req, url);
    try {
      return json(await this.route(req, url));
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      return json({ error: e.message || 'Terjadi kesalahan', ...(e.extra || {}) }, e.status || 400);
    }
  }
  async route(req, url) {
    const p = url.pathname.replace(/^\/api/, ''), m = req.method; let r0;
    if (p === '/media-check') {
      const t = this.tickets.get(url.searchParams.get('ticket'));
      if (!t || t.key !== url.searchParams.get('key') || (t.billKey && !this.billing.has(t.billKey)) || (t.exp && t.exp < now())) fail('Tiket tidak berlaku', 403);
      return { ok: 1 };
    }
    if (p === '/public/home') return this.publicHome();
    if (p === '/public/series') return { series: this.seriesList(true) };
    if ((r0 = /^\/public\/series\/(\d+)$/.exec(p))) return this.seriesDetail(+r0[1], null);
    if ((r0 = /^\/public\/series\/(\d+)\/ep\/(\d+)$/.exec(p))) return this.episodePlay(+r0[1], +r0[2], null);
    if (p === '/public/hit' && m === 'POST') {
      const b = await req.json().catch(() => ({}));
      const src = String(b.src || 'langsung').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24) || 'langsung';
      const ev = ['visit', 'download'].includes(b.ev) ? b.ev : 'visit';
      this.hit(src, ev); return { ok: 1 };
    }
    const isPart = /^\/media\/upload\/\d+\/part$/.test(p) || p === '/statuses/video';
    const body = m === 'GET' || isPart ? {} : await req.json().catch(() => ({}));
    const q = Object.fromEntries(url.searchParams);
    if (p === '/config' && m === 'GET') return await this.config();
    if (p === '/register' && m === 'POST') return this.register(body);
    if (p === '/login' && m === 'POST') return this.login(body);
    // --- butuh login
    const token = (req.headers.get('authorization') || '').replace(/^Bearer /, '');
    const me = this.userByToken(token);
    if (!me) fail('Silakan login dulu', 401);
    if (me.banned) fail('Akun diblokir. Hubungi Headadmin.', 403);
    let r;
    if (p === '/logout') { this.run('DELETE FROM sessions WHERE token=?', token); return { ok: 1 }; }
    if (p === '/me' && m === 'GET') return { user: this.selfUser(me) };
    if (p === '/me' && m === 'PUT') return this.updateMe(me, body);
    if (p === '/me/location' && m === 'POST') return this.setLocation(me, body, req);
    if (p === '/nearby' && m === 'GET') return this.nearby(me, q);
    if (p === '/livers') { const out = this.livers();
      const sts = new Map(this.all("SELECT user_id, text FROM statuses WHERE id IN (SELECT MAX(id) FROM statuses WHERE created_at>=? AND privacy='public' GROUP BY user_id) AND text<>''", now() - 86400e3).map((x) => [x.user_id, x.text]));
      out.livers.forEach((l) => (l.status_text = sts.get(l.id) || '')); const f = new Set(this.all('SELECT liver_id FROM follows WHERE user_id=?', me.id).map((x) => x.liver_id)); out.livers.forEach((l) => (l.following = f.has(l.id))); out.livers = this.withDist(me, out.livers).map(({ _km, ...l }) => l); return out; }
    if (p === '/support') { const a = this.one("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1"); return { admin: { id: a.id, name: 'Headadmin', role: 'admin' } }; }
    if (p === '/clips') return { clips: this.clipList() };
    if (p === '/series') return { series: this.seriesList(me.role !== 'admin') };
    if ((r = /^\/series\/(\d+)$/.exec(p))) return this.seriesDetail(+r[1], me);
    if ((r = /^\/series\/(\d+)\/ep\/(\d+)$/.exec(p))) return this.episodePlay(+r[1], +r[2], me);
    if ((r = /^\/series\/(\d+)\/unlock$/.exec(p)) && m === 'POST') return this.seriesUnlock(me, +r[1], body);
    if (p === '/channels') return { channels: this.channelList().map(({ hidden, ...c }) => c) };
    if ((r = /^\/channels\/(\d+)$/.exec(p))) {
      const ch = this.one("SELECT id,name,bio,avatar,free_watch free FROM users WHERE id=? AND role='channel' AND banned=0", +r[1]); if (!ch) fail('Kanal tidak ditemukan', 404);
      return { channel: { ...ch, rb: this.rbActive(ch.id) }, clips: this.clipList(500, ch.id) };
    }
    if (p === '/statuses' && m === 'GET') return { statuses: this.statusFeed() };
    if (p === '/stories' && m === 'GET') return this.stories(me);
    if (p === '/statuses/video' && m === 'POST') {
      const type = String(req.headers.get('content-type') || '');
      if (!/^video\//.test(type)) fail('File harus video');
      const len = +req.headers.get('content-length') || 0;
      if (len > 40 * 1048576) fail('Video maksimal 40 MB');
      const recent = this.one('SELECT COUNT(*) c FROM statuses WHERE user_id=? AND created_at>?', me.id, now() - 3600e3).c;
      if (recent >= 10) fail('Terlalu banyak status dalam 1 jam, coba lagi nanti');
      const buf = await req.arrayBuffer();
      if (!buf.byteLength || buf.byteLength > 40 * 1048576) fail('Video maksimal 40 MB');
      const ext = type.includes('webm') ? 'webm' : type.includes('quicktime') ? 'mov' : 'mp4';
      const key = `s/${me.id}/${Date.now()}-${randHex(8)}.${ext}`;
      await this.env.MEDIA.put(key, buf, { httpMetadata: { contentType: type.slice(0, 60) } });
      return { key };
    }
    if (p === '/rank') return this.rank(q.period);
    if (p === '/feed') return this.feed(me, q.tab);
    if ((r = /^\/statuses\/(\d+)\/like$/.exec(p)) && m === 'POST') {
      const st = this.one('SELECT id FROM statuses WHERE id=?', +r[1]); if (!st) fail('Status tidak ditemukan', 404);
      const had = this.one('SELECT 1 x FROM status_likes WHERE status_id=? AND user_id=?', st.id, me.id);
      if (had) this.run('DELETE FROM status_likes WHERE status_id=? AND user_id=?', st.id, me.id);
      else this.run('INSERT INTO status_likes(status_id,user_id) VALUES(?,?)', st.id, me.id);
      return { liked: !had, likes: this.one('SELECT COUNT(*) c FROM status_likes WHERE status_id=?', st.id).c };
    }
    if (p === '/statuses' && m === 'POST') {
      const text = String(body.text || '').trim().slice(0, 500);
      const image = typeof body.image === 'string' && body.image.startsWith('data:image/') && body.image.length < 9e5 ? body.image : '';
      const video = typeof body.video === 'string' && new RegExp(`^s/${me.id}/[\\w.-]+$`).test(body.video) ? body.video : '';
      if (!text && !image && !video) fail('Tulis status atau pilih foto/video');
      const privacy = ['public', 'followers', 'private'].includes(body.privacy) ? body.privacy : 'public';
      const font = Math.max(0, Math.min(5, parseInt(body.font) || 0));
      const recent = this.one('SELECT COUNT(*) c FROM statuses WHERE user_id=? AND created_at>?', me.id, now() - 3600e3).c;
      if (recent >= 10) fail('Terlalu banyak status dalam 1 jam, coba lagi nanti');
      const id = this.insert('INSERT INTO statuses(user_id,text,image,video,font,privacy,bg,created_at) VALUES(?,?,?,?,?,?,?,?)', me.id, text, video ? '' : image, video, font, privacy,
        Math.max(0, Math.min(7, parseInt(body.bg) || 0)), now());
      if (privacy !== 'private') this.emitAll('status:new', { id, user_id: me.id, name: privacy === 'public' ? me.name : '' });
      return { id };
    }
    if ((r = /^\/statuses\/(\d+)$/.exec(p)) && m === 'DELETE') {
      const st = this.one('SELECT * FROM statuses WHERE id=?', +r[1]); if (!st) fail('Status tidak ditemukan', 404);
      if (st.user_id !== me.id && me.role !== 'admin') fail('Tidak diizinkan', 403);
      this.run('DELETE FROM statuses WHERE id=?', st.id); this.run('DELETE FROM status_likes WHERE status_id=?', st.id);
      if (st.video) await this.env.MEDIA.delete(st.video).catch(() => {});
      return { ok: 1 };
    }
    if ((r = /^\/follow\/(\d+)$/.exec(p)) && m === 'POST') {
      const l = this.one("SELECT id FROM users WHERE id=? AND role='liver'", +r[1]); if (!l) fail('Liver tidak ditemukan');
      const on = this.one('SELECT 1 x FROM follows WHERE user_id=? AND liver_id=?', me.id, l.id);
      if (on) this.run('DELETE FROM follows WHERE user_id=? AND liver_id=?', me.id, l.id);
      else this.run('INSERT INTO follows(user_id,liver_id,created_at) VALUES(?,?,?)', me.id, l.id, now());
      return { following: !on, followers: this.one('SELECT COUNT(*) c FROM follows WHERE liver_id=? AND user_id NOT IN (SELECT id FROM users WHERE free_access=1)', l.id).c };
    }
    if (p === '/liver/audience') {
      if (me.role !== 'liver' && me.role !== 'admin') fail('Khusus liver', 403);
      const order = { diamond: 0, gold: 1, silver: 2, member: 3 };
      const watching = new Map();
      for (const r2 of this.liveRooms.values()) for (const vid of r2.viewers.keys()) watching.set(vid, r2.liverId);
      const scope = q.scope === '24h' ? '24h' : 'online';
      const rows = scope === 'online'
        ? [...this.presence.keys()].map((id) => this.getUser(id)).filter((u) => u && u.role === 'visitor' && !u.banned && !u.free_access)
        : this.all("SELECT * FROM users WHERE role='visitor' AND banned=0 AND free_access=0 AND last_seen>=? ORDER BY last_seen DESC LIMIT 300", now() - 86400e3);
      rows.sort((a, z) => z.tokens - a.tokens); // urut dari saldo terbanyak, saldo tidak dikirim
      const list = rows.map((u) => ({ id: u.id, name: u.name, avatar: u.avatar, gender: u.gender, city: u.city, tier: this.tier(u),
        online: this.presence.has(u.id), watching_me: watching.get(u.id) === me.id, watching: watching.has(u.id) }));
      const counts = { diamond: 0, gold: 0, silver: 0, member: 0 }; list.forEach((x) => counts[x.tier]++);
      list.sort((a, z) => order[a.tier] - order[z.tier]);
      return { scope, counts, users: list.slice(0, 200) };
    }
    if (p === '/liver/clips' && m === 'GET') {
      if (me.role !== 'liver') fail('Khusus liver', 403);
      return { clips: this.all("SELECT c.id,c.title,c.thumb,c.start_s,c.end_s,c.views,c.rate,c.published,c.created_at FROM clips c JOIN media m ON m.id=c.media_id AND m.status='ready' WHERE c.liver_id=? ORDER BY c.id DESC LIMIT 200", me.id)
        .map((c) => ({ ...c, duration: Math.round(c.end_s - c.start_s) })), default_rate: me.live_rate || this.num('rec_rate'), max_rate: this.num('max_rate') };
    }
    if ((r = /^\/liver\/clips\/(\d+)$/.exec(p))) {
      const c = this.one('SELECT * FROM clips WHERE id=? AND liver_id=?', +r[1], me.id); if (!c || me.role !== 'liver') fail('Video tidak ditemukan', 404);
      if (m === 'DELETE') { this.run('DELETE FROM clips WHERE id=?', c.id); await this.gcMedia(); this.emitAll('lives:changed'); return { ok: 1 }; }
      if (m === 'PUT') {
        const rate = parseInt(body.rate);
        if (!(rate >= 1 && rate <= Math.max(1, this.num('max_rate')))) fail(`Tarif 1 - ${this.num('max_rate')} token/menit`);
        this.run('UPDATE clips SET rate=?, title=? WHERE id=?', rate, String(body.title || c.title).slice(0, 80), c.id);
        return { ok: 1 };
      }
    }
    if ((r = /^\/rebroadcast\/(\d+)$/.exec(p)) && m === 'GET') return this.rbInfo(+r[1]) || fail('Siaran ulang tidak aktif', 404);
    if (p === '/liver/summary') {
      const dayStart = new Date(today() + 'T00:00:00+07:00').getTime();
      const sum = (since) => this.one("SELECT COALESCE(SUM(amount),0) c FROM ledger WHERE user_id=? AND kind='earn' AND created_at>=?", me.id, since).c;
      return { today: sum(dayStart), week: sum(now() - 7 * 86400e3), followers: this.one('SELECT COUNT(*) c FROM follows WHERE liver_id=? AND user_id NOT IN (SELECT id FROM users WHERE free_access=1)', me.id).c,
        minutes_today: this.one('SELECT COALESCE(SUM(minutes),0) c FROM sessions_log WHERE liver_id=? AND started_at>=?', me.id, dayStart).c,
        recordings: this.one('SELECT COUNT(*) c FROM clips WHERE liver_id=?', me.id).c };
    }
    if (p.startsWith('/media/upload')) return this.mediaUpload(me, p, req, body, url);
    if (p === '/people') return this.people(me, q.gender);
    if ((r = /^\/users\/(\d+)$/.exec(p))) {
      const u = this.getUser(+r[1]); if (!u || u.role === 'admin') fail('Tidak ditemukan', 404);
      return { user: this.publicUser(u, { following: !!this.one('SELECT 1 x FROM follows WHERE user_id=? AND liver_id=?', me.id, u.id),
        followers: this.one('SELECT COUNT(*) c FROM follows WHERE liver_id=? AND user_id NOT IN (SELECT id FROM users WHERE free_access=1)', u.id).c }) };
    }
    if (p === '/chats') return this.chats(me);
    if ((r = /^\/chats\/(\d+)$/.exec(p))) {
      const o = +r[1];
      const rows = this.all('SELECT * FROM messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY id DESC LIMIT 200', me.id, o, o, me.id).reverse();
      this.run('UPDATE messages SET read=1 WHERE from_id=? AND to_id=?', o, me.id);
      return { messages: rows };
    }
    if (p === '/orders' && m === 'POST') return this.createOrder(me, body);
    if (p === '/orders' && m === 'GET') return { orders: this.all("SELECT id,tokens,amount,method,status,note,created_at,processed_at, proof<>'' has_proof FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 50", me.id) };
    if ((r = /^\/orders\/(\d+)\/proof$/.exec(p)) && m === 'PUT') {
      const o = this.one('SELECT * FROM orders WHERE id=? AND user_id=?', +r[1], me.id);
      if (!o || o.status !== 'pending') fail('Pesanan tidak bisa diubah');
      const proof = String(body.proof || ''); if (proof.length > 1.9e6) fail('Foto terlalu besar');
      this.run('UPDATE orders SET proof=? WHERE id=?', proof, o.id); this.emitAdmin('order'); return { ok: 1 };
    }
    if (p === '/ledger') return { ledger: this.all('SELECT * FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 100', me.id) };
    if (p === '/withdrawals' && m === 'POST') return this.withdraw(me, body);
    if (p === '/withdrawals') return { withdrawals: this.all('SELECT * FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 50', me.id) };
    // --- Headadmin
    if (p.startsWith('/admin/')) {
      if (me.role !== 'admin') fail('Khusus Headadmin', 403);
      return this.adminRoute(p.slice(6), m, body, q);
    }
    fail('Tidak ditemukan', 404);
  }
  channelList(all = false) {
    return this.all(`SELECT u.id,u.name,u.bio,u.avatar,u.banned hidden,u.free_watch free,(SELECT COUNT(*) FROM clips c WHERE c.liver_id=u.id AND c.published=1) clips,
      (SELECT COALESCE(SUM(views),0) FROM clips c WHERE c.liver_id=u.id) views FROM users u WHERE u.role='channel' ${all ? '' : 'AND u.banned=0'} ORDER BY u.id`)
      // host/kanal tanpa video tayang tidak ditampilkan ke pengguna (kecuali sedang siaran ulang)
      .map((c) => ({ ...c, rb: this.rbActive(c.id), rb_viewers: this.rbViewers.get(c.id)?.size || 0 })).filter((c) => all || c.clips > 0 || c.rb);
  }
  rank(period) {
    const dayStart = new Date(today() + 'T00:00:00+07:00').getTime();
    const since = period === 'week' ? now() - 7 * 86400e3 : period === 'all' ? 0 : dayStart;
    const livers = this.all(`SELECT u.*, SUM(l.amount) pts FROM ledger l JOIN users u ON u.id=l.user_id AND u.role='liver' AND u.banned=0
      WHERE l.kind='earn' AND l.created_at>=? GROUP BY u.id ORDER BY pts DESC LIMIT 20`, since)
      .map((u) => this.publicUser(u, { points: u.pts }));
    const fans = this.all(`SELECT u.*, -SUM(l.amount) pts FROM ledger l JOIN users u ON u.id=l.user_id AND u.role='visitor' AND u.banned=0
      WHERE l.amount<0 AND l.kind IN ('live','call','rec','gift','cam') AND l.created_at>=? GROUP BY u.id ORDER BY pts DESC LIMIT 20`, since)
      .map((u) => this.publicUser(u));
    const gifts = this.all(`SELECT u.*, COUNT(*) n FROM ledger l JOIN users u ON u.id=l.user_id AND u.role='liver' AND u.banned=0
      WHERE l.kind='earn' AND l.note LIKE 'Gift %' AND l.created_at>=? GROUP BY u.id ORDER BY n DESC LIMIT 10`, since)
      .map((u) => this.publicUser(u, { gifts: u.n }));
    return { period: period || 'day', livers, fans, gifts };
  }
  sendGift(uid, sid, d) {
    const g = GIFTS.find((x) => x.id === d.gift); const u = this.getUser(uid); const liver = this.getUser(+d.liverId);
    if (!g || !u || !liver || liver.role !== 'liver') return { error: 'Gift tidak valid' };
    if (u.role !== 'visitor') return { error: 'Gift hanya bisa dikirim pengunjung' };
    const room = this.liveRooms.get(liver.id);
    const call = [...this.calls.values()].find((c) => c.callerId === uid && c.liverId === liver.id && c.state === 'active');
    if (!(room && room.viewers.has(uid)) && !call) return { error: 'Kirim gift saat menonton live atau video call' };
    const qty = Math.max(1, Math.min(99, parseInt(d.qty) || 1)); const cost = g.c * qty;
    if (u.free_access) return { error: 'Akun akses gratis tidak bisa mengirim gift' };
    if (u.tokens < cost) return { error: `Token kurang. Gift ${g.n} x${qty} butuh ${cost} token.`, needTokens: true };
    const sp = this.spend(u, liver.id, 'gift', cost), share = sp.share;
    this.run('UPDATE users SET xp=xp+? WHERE id=?', cost, u.id);
    this.run('UPDATE users SET xp=xp+? WHERE id=?', cost, liver.id);
    this.ledger(u.id, 'gift', -cost, `Gift ${g.e} ${g.n} x${qty} untuk ${liver.name}`);
    this.ledger(liver.id, 'earn', share, `Gift ${g.e} ${g.n} x${qty} dari ${u.name}${sp.bonusShare ? ` (${sp.bonusShare} poin bonus)` : ''}`);
    this.pushUser(u.id); this.pushUser(liver.id);
    const ev = { liverId: liver.id, gift: g, qty, from: { id: u.id, name: u.name, tier: this.tier(u), level: levelOf(u.xp + cost) } };
    if (room && room.viewers.has(uid)) this.emitRoom(liver.id, 'gift', ev);
    else { this.send(call.callerSocket, 'gift', ev); this.send(call.liverSocket, 'gift', ev); }
    this.emitAdmin('gift');
    return { ok: 1, tokens: u.tokens - cost };
  }
  feed(me, tab = 'foryou') {
    let where = '';
    const args = [now() - 14 * 86400e3];
    if (tab === 'following') { where = 'AND s.user_id IN (SELECT liver_id FROM follows WHERE user_id=?)'; args.push(me.id); }
    if (tab === 'livers') where = "AND u.role='liver'";
    const sts = this.all(`SELECT s.id,s.user_id,s.text,s.image,s.video,s.font,s.privacy,s.bg,s.created_at,u.name,u.avatar,u.role,u.xp,
      (SELECT COUNT(*) FROM status_likes l WHERE l.status_id=s.id) likes, (SELECT 1 FROM status_likes l WHERE l.status_id=s.id AND l.user_id=?) liked
      FROM statuses s JOIN users u ON u.id=s.user_id AND u.banned=0 WHERE s.created_at>=? ${where} AND ${this.visSql(me)} ORDER BY s.id DESC LIMIT 100`, me.id, ...args)
      .map((x) => ({ type: 'status', ...x, liked: !!x.liked, level: levelOf(x.xp), xp: undefined, online: this.presence.has(x.user_id), live: this.liveRooms.has(x.user_id) }));
    if (tab !== 'foryou') return { items: sts };
    const clips = this.clipList(80).filter((c) => c.free || c.in_feed).map((c) => ({ type: 'clip', ...c }));
    const items = []; let i = 0, j = 0;
    while (i < sts.length || j < clips.length) { if (i < sts.length) items.push(sts[i++]); if (j < clips.length) items.push(clips[j++]); }
    return { items };
  }
  visSql(me) {
    if (me.role === 'admin') return '1=1';
    const id = +me.id;
    return `(s.privacy='public' OR s.user_id=${id} OR (s.privacy='followers' AND s.user_id IN (SELECT liver_id FROM follows WHERE user_id=${id})))`;
  }
  stories(me) {
    const rows = this.all(`SELECT s.id,s.user_id,s.text,s.image,s.video,s.font,s.privacy,s.bg,s.created_at,u.name,u.avatar,u.role,
      (SELECT COUNT(*) FROM status_likes l WHERE l.status_id=s.id) likes, (SELECT 1 FROM status_likes l WHERE l.status_id=s.id AND l.user_id=?) liked
      FROM statuses s JOIN users u ON u.id=s.user_id AND u.banned=0 WHERE s.created_at>=? AND ${this.visSql(me)} ORDER BY s.id ASC LIMIT 400`, me.id, now() - 86400e3);
    const fol = new Set(this.all('SELECT liver_id FROM follows WHERE user_id=?', me.id).map((x) => x.liver_id));
    const by = new Map();
    for (const x of rows) {
      let g = by.get(x.user_id);
      if (!g) by.set(x.user_id, (g = { user_id: x.user_id, name: x.name, avatar: x.avatar, role: x.role, live: this.liveRooms.has(x.user_id), following: fol.has(x.user_id), items: [] }));
      g.items.push({ id: x.id, text: x.text, image: x.image, video: x.video, font: x.font, privacy: x.privacy, bg: x.bg, created_at: x.created_at, likes: x.likes, liked: !!x.liked });
    }
    const list = [...by.values()].map((g) => ({ ...g, last: g.items[g.items.length - 1].id }));
    const rankOf = (g) => (g.user_id === me.id ? 0 : g.following ? 1 : 2);
    list.sort((a, b) => rankOf(a) - rankOf(b) || b.last - a.last);
    return { stories: list.slice(0, 60) };
  }
  // ---- Lokasi: hanya disimpan kasar (dibulatkan ~1 km). Pengguna lain hanya melihat jarak (dibulatkan) dan,
  // bila jauh, nama kecamatan/kota/provinsi. Koordinat tidak pernah dikirim ke pengguna lain.
  async reverseGeo(lat, lng) {
    const k = `${lat.toFixed(3)},${lng.toFixed(3)}`;
    const c = this.one('SELECT * FROM geo_cache WHERE k=?', k); if (c && c.city) return c;
    try {
      const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=14&accept-language=id&lat=${lat}&lon=${lng}`,
        { headers: { 'User-Agent': 'JVC-App/1.0 (+https://jvc.muchlis7771.workers.dev)' }, signal: AbortSignal.timeout(6000) });
      if (!r.ok) return null;
      const a = (await r.json()).address || {};
      if (!a.state && !a.city && !a.county) return null;
      const clean = (x) => String(x || '').replace(/^(Kecamatan|Kota|Kabupaten|Provinsi)\s+/i, '').slice(0, 60);
      const out = { district: clean(a.city_district || a.suburb || a.municipality || a.village || a.town), city: String(a.city || a.county || a.regency || a.town || '').slice(0, 60), province: clean(a.state || a.region) };
      this.run('INSERT OR REPLACE INTO geo_cache(k,district,city,province,at) VALUES(?,?,?,?,?)', k, out.district, out.city, out.province, now());
      return out;
    } catch { return null; }
  }
  async setLocation(me, b, req) {
    let lat = +b.lat, lng = +b.lng, src = 'gps';
    if ('hidden' in b) this.run('UPDATE users SET loc_hidden=? WHERE id=?', b.hidden ? 1 : 0, me.id);
    if (!(isFinite(lat) && isFinite(lng) && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 && (lat || lng))) {
      const g = (k) => decodeURIComponent(req.headers.get('x-geo-' + k) || '');
      lat = +g('lat'); lng = +g('lng'); src = 'ip';
      if (!(isFinite(lat) && isFinite(lng) && (lat || lng))) return { user: this.selfUser(this.getUser(me.id)), located: false };
      if (b.only_if_empty && me.lat != null) return { user: this.selfUser(this.getUser(me.id)), located: true };
    }
    lat = Math.round(lat * 200) / 200; lng = Math.round(lng * 200) / 200;
    const hint = (k) => String(b[k] || '').replace(/^(Kecamatan|Kota|Kabupaten|Provinsi)\s+/i, '').replace(/[<>]/g, '').trim().slice(0, 60);
    let geo = (await this.reverseGeo(lat, lng)) || {};
    if (src === 'gps' && !geo.city && (hint('city') || hint('province'))) geo = { district: hint('district'), city: String(b.city || '').replace(/[<>]/g, '').trim().slice(0, 60), province: hint('province') };
    else if (src === 'gps' && !geo.district && hint('district')) geo = { ...geo, district: hint('district') };
    const g = (k) => decodeURIComponent(req.headers.get('x-geo-' + k) || '');
    const city = geo.city || (src === 'ip' ? g('city') : '') || me.loc_city || '', province = geo.province || (src === 'ip' ? g('region') : '') || me.loc_province || '';
    this.run('UPDATE users SET lat=?, lng=?, loc_district=?, loc_city=?, loc_province=?, loc_at=?, loc_src=? WHERE id=?', lat, lng, geo.district || '', city, province, now(), src, me.id);
    if (!me.city && city) this.run('UPDATE users SET city=? WHERE id=?', city.slice(0, 40), me.id);
    return { user: this.selfUser(this.getUser(me.id)), located: true };
  }
  distInfo(a, b) {
    if (a.lat == null || b.lat == null) return null;
    const R = 6371, toR = (x) => (x * Math.PI) / 180, dLat = toR(b.lat - a.lat), dLng = toR(b.lng - a.lng);
    const km = 2 * R * Math.asin(Math.sqrt(Math.sin(dLat / 2) ** 2 + Math.cos(toR(a.lat)) * Math.cos(toR(b.lat)) * Math.sin(dLng / 2) ** 2));
    const r = km < 1.5 ? 1 : km < 10 ? Math.round(km) : km < 100 ? Math.round(km / 5) * 5 : Math.round(km / 10) * 10;
    const far = km >= 30 || (a.loc_province && b.loc_province && a.loc_province !== b.loc_province) || (km >= 15 && a.loc_city && b.loc_city && a.loc_city !== b.loc_city);
    const area = far ? [b.loc_district, b.loc_city, b.loc_province].filter(Boolean).join(', ') : '';
    return { km: Math.round(km * 10) / 10, label: `${km < 1.5 ? '< 1,5' : '± ' + r.toLocaleString('id-ID')} km`, area, far: !!far };
  }
  withDist(me, list) {
    const meU = this.getUser(me.id);
    return list.map((x) => { const u = this.getUser(x.id); const d = !u || u.loc_hidden || meU.loc_hidden ? null : this.distInfo(meU, u); return { ...x, dist: d ? { label: d.label, area: d.area, far: d.far } : null, _km: d ? d.km : 1e9 }; });
  }
  nearby(me, q) {
    const role = me.role === 'liver' ? 'visitor' : 'liver';
    const meU = this.getUser(me.id);
    if (meU.lat == null) return { needLocation: true, users: [] };
    if (meU.loc_hidden) return { hidden: true, users: [] };
    const rows = this.all(`SELECT * FROM users WHERE role=? AND banned=0 AND loc_hidden=0 AND free_access=0 AND lat IS NOT NULL AND id<>? AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ?`,
      role, me.id, meU.lat - 15, meU.lat + 15, meU.lng - 15, meU.lng + 15);
    const rad = Math.max(1, Math.min(40, parseFloat(q.radius) || 0)) || 0;
    const all = rows.map((u) => ({ u, d: this.distInfo(meU, u) })).filter((x) => !q.radius || x.d.km <= rad).sort((a, b) => a.d.km - b.d.km);
    const out = all.slice(0, Math.min(100, parseInt(q.limit) || 30))
      .map(({ u, d }) => {
        const base = role === 'liver' ? this.publicUser(u) : { id: u.id, name: u.name, avatar: u.avatar, gender: u.gender, tier: this.tier(u), level: levelOf(u.xp), online: this.presence.has(u.id), role: 'visitor' };
        return { ...base, dist: { label: d.label, area: d.area, far: d.far } };
      });
    return { users: out, total: all.length, radius: rad || null, me: { district: meU.loc_district, city: meU.loc_city, province: meU.loc_province } };
  }
  // ---- Laporan keuntungan Headadmin (komisi token + penjualan token + pencairan liver)
  profit(q) {
    const DAY = 86400e3, dayStart = new Date(today() + 'T00:00:00+07:00').getTime();
    const days = Math.max(7, Math.min(366, parseInt(q.days) || 30));
    const price = this.num('token_price'), payPrice = this.num('liver_payout_price');
    const kinds = ['live', 'call', 'gift', 'rec', 'cam', 'movie'];
    const range = (since) => {
      const byKind = Object.fromEntries(kinds.map((k) => [k, { gross: 0, cut: 0, share: 0 }]));
      let jvc = 0;
      for (const x of this.all('SELECT kind, (liver_id IS NULL) own, SUM(gross) g, SUM(admin_cut) c, SUM(liver_share) s FROM revenue WHERE created_at>=? GROUP BY kind, own', since)) {
        const k = byKind[x.kind] || (byKind[x.kind] = { gross: 0, cut: 0, share: 0 });
        k.gross += x.g; k.cut += x.c; k.share += x.s; if (x.own && x.kind === 'rec') jvc += x.c;
      }
      const cut = Object.values(byKind).reduce((a, k) => a + k.cut, 0), gross = Object.values(byKind).reduce((a, k) => a + k.gross, 0);
      const sales = this.one("SELECT COALESCE(SUM(amount),0) a, COALESCE(SUM(tokens),0) t, COUNT(*) n FROM orders WHERE status='approved' AND COALESCE(processed_at,created_at)>=?", since);
      const pay = this.one("SELECT COALESCE(SUM(amount),0) a, COALESCE(SUM(tokens),0) t, COUNT(*) n FROM withdrawals WHERE status='paid' AND COALESCE(processed_at,created_at)>=?", since);
      return { by_kind: byKind, channel_video_cut: jvc, commission_tokens: cut, commission_rp: cut * price, spent_tokens: gross,
        sales_rp: sales.a, sales_tokens: sales.t, sales_count: sales.n, payouts_rp: pay.a, payouts_tokens: pay.t, payouts_count: pay.n, net_cash_rp: sales.a - pay.a };
    };
    const series = [];
    for (let i = days - 1; i >= 0; i--) {
      const a = dayStart - i * DAY, b = a + DAY;
      const rv = this.one('SELECT COALESCE(SUM(admin_cut),0) c, COALESCE(SUM(gross),0) g FROM revenue WHERE created_at>=? AND created_at<?', a, b);
      const sl = this.one("SELECT COALESCE(SUM(amount),0) a FROM orders WHERE status='approved' AND COALESCE(processed_at,created_at)>=? AND COALESCE(processed_at,created_at)<?", a, b).a;
      const po = this.one("SELECT COALESCE(SUM(amount),0) a FROM withdrawals WHERE status='paid' AND COALESCE(processed_at,created_at)>=? AND COALESCE(processed_at,created_at)<?", a, b).a;
      series.push({ day: new Date(a + 7 * 3600e3).toISOString().slice(0, 10), commission: rv.c, spent: rv.g, sales_rp: sl, payouts_rp: po });
    }
    const top = this.all(`SELECT u.id,u.name, SUM(r.admin_cut) cut, SUM(r.gross) gross FROM revenue r JOIN users u ON u.id=r.liver_id WHERE r.created_at>=? GROUP BY u.id ORDER BY cut DESC LIMIT 10`, dayStart - 29 * DAY);
    const liab = this.one("SELECT COALESCE(SUM(CASE WHEN role='visitor' THEN MAX(0,tokens-bonus_tokens) END),0) v, COALESCE(SUM(CASE WHEN role='liver' THEN earnings END),0) l FROM users");
    const pendW = this.one("SELECT COALESCE(SUM(amount),0) a, COUNT(*) n FROM withdrawals WHERE status='pending'");
    return { token_price: price, payout_price: payPrice, commission: this.num('commission'), commission_by_kind: Object.fromEntries(kinds.map((k) => [k, k === 'movie' ? 100 : this.commOf(k)])),
      today: range(dayStart), week: range(dayStart - 6 * DAY), month: range(dayStart - 29 * DAY), all: range(0), series, top_livers: top,
      liabilities: { visitor_tokens: liab.v, visitor_tokens_rp: liab.v * price, liver_unpaid_tokens: liab.l, liver_unpaid_rp: liab.l * payPrice, pending_withdrawals_rp: pendW.a, pending_withdrawals: pendW.n } };
  }
  // ---- Siaran ulang Host Hiburan: putar daftar video secara serentak (semua penonton di detik yang sama). Bukan live.
  rbRow(hostId) { return this.one('SELECT r.*, u.name, u.avatar, u.bio FROM rebroadcasts r JOIN users u ON u.id=r.host_id AND u.role=\'channel\' WHERE r.host_id=?', hostId); }
  rbActive(hostId) { return !!this.one('SELECT 1 x FROM rebroadcasts WHERE host_id=?', hostId); }
  rbInfo(hostId) {
    const r = this.rbRow(hostId); if (!r) return null;
    const ids = JSON.parse(r.clip_ids);
    const clips = ids.map((id) => this.one("SELECT c.id,c.title,c.start_s,c.end_s,m.key FROM clips c JOIN media m ON m.id=c.media_id AND m.status='ready' WHERE c.id=?", id)).filter(Boolean);
    if (!clips.length) return null;
    return { host: { id: r.host_id, name: r.name, avatar: r.avatar, bio: r.bio }, title: r.title, started_at: r.started_at, server_now: now(), viewers: this.rbViewers.get(hostId)?.size || 0,
      playlist: clips.map((c) => ({ id: c.id, title: c.title, start_s: c.start_s, end_s: c.end_s, key: c.key })) };
  }
  rbRestart(hostId) { for (const sid of this.rbViewers.get(hostId)?.values() || []) this.send(sid, 'rb:reload', { hostId }); }
  rbEnd(hostId) { const v = this.rbViewers.get(hostId); if (v) for (const sid of v.values()) this.send(sid, 'rb:ended', { hostId }); this.rbViewers.delete(hostId); }
  rbLeave(hostId, uid) { const v = this.rbViewers.get(hostId); if (!v || !v.delete(uid)) return; this.rbEmit(hostId, 'rb:count', { hostId, viewers: v.size }); }
  rbEmit(hostId, ev, d) { for (const sid of this.rbViewers.get(hostId)?.values() || []) this.send(sid, ev, d); }
  statusFeed(limit = 100) {
    return this.all(`SELECT s.id,s.user_id,s.text,s.image,s.created_at,u.name,u.avatar,u.role FROM statuses s JOIN users u ON u.id=s.user_id AND u.banned=0
      WHERE s.created_at>=? AND s.privacy='public' ORDER BY s.id DESC LIMIT ?`, now() - 7 * 86400e3, limit)
      .map((x) => ({ ...x, online: this.presence.has(x.user_id), live: this.liveRooms.has(x.user_id) }));
  }
  publicHome() {
    const lives = [...this.liveRooms.values()].map((r) => {
      const u = this.getUser(r.liverId);
      return { id: u.id, name: u.name, avatar: u.avatar, gender: u.gender, city: u.city, title: r.title, viewers: this.vcount(r), startedAt: r.startedAt, live_rate: u.live_rate, views: u.views || 0 };
    }).sort((a, b) => b.viewers - a.viewers);
    const s = this.allSettings();
    return { lives, clips: this.clipList(24), channels: this.channelList().map(({ hidden, ...c }) => c), rec_free_minutes: +s.rec_free_minutes, free_minutes: +s.free_minutes, app_name: s.app_name,
      livers_total: this.one("SELECT COUNT(*) c FROM users WHERE role='liver' AND banned=0").c };
  }
  clipList(limit = 200, ownerId = null) {
    const filter = (ownerId ? 'WHERE c.published=1 AND c.liver_id=?' : 'WHERE c.published=1') + ' AND (u.id IS NULL OR u.banned=0)'; const args = ownerId ? [ownerId] : [];
    const def = Math.max(1, this.num('rec_rate'));
    return this.all(`SELECT c.id,c.title,c.thumb,c.kind,c.start_s,c.end_s,c.views,c.created_at,c.liver_id,c.rate,c.in_feed,u.name liver_name,u.avatar liver_avatar,u.role owner_role,u.free_watch owner_free
      FROM clips c JOIN media m ON m.id=c.media_id AND m.status='ready' LEFT JOIN users u ON u.id=c.liver_id ${filter} ORDER BY c.id DESC LIMIT ?`, ...args, limit)
      .map((c) => ({ ...c, rate: c.owner_role === 'channel' && c.owner_free ? 0 : c.rate || def, free: !!(c.owner_role === 'channel' && c.owner_free), duration: Math.round(c.end_s - c.start_s), liver_name: c.liver_name || 'JVC', channel: c.owner_role === 'channel' }));
  }
  // ===== Drama / movie berseri
  seriesRow(x) {
    const eps = this.one("SELECT COUNT(*) c FROM episodes e JOIN media m ON m.id=e.media_id AND m.status='ready' WHERE e.series_id=?", x.id).c;
    return { id: x.id, title: x.title, synopsis: x.synopsis, genre: x.genre, poster: x.poster, total_eps: x.total_eps || eps, eps, free_eps: x.free_eps,
      ep_price: x.ep_price, full_price: x.full_price, published: !!x.published, views: x.views, created_at: x.created_at };
  }
  seriesList(onlyPublished) {
    return this.all(`SELECT * FROM series ${onlyPublished ? 'WHERE published=1' : ''} ORDER BY id DESC LIMIT 100`).map((x) => this.seriesRow(x)).filter((x) => !onlyPublished || x.eps > 0);
  }
  seriesUnlocked(me, sid) {
    if (!me) return { all: false, eps: new Set() };
    const rows = this.all('SELECT ep_no FROM series_unlocks WHERE user_id=? AND series_id=?', me.id, sid);
    return { all: rows.some((x) => x.ep_no === 0), eps: new Set(rows.map((x) => x.ep_no)) };
  }
  seriesDetail(sid, me) {
    const x = this.one('SELECT * FROM series WHERE id=?', sid);
    if (!x || (!x.published && me?.role !== 'admin')) fail('Drama tidak ditemukan', 404);
    const un = this.seriesUnlocked(me, sid), admin = me?.role === 'admin';
    // episode yang videonya sudah dihapus / belum selesai diupload disembunyikan dari penonton (Headadmin tetap melihatnya dengan tanda)
    const episodes = this.all("SELECT e.id,e.ep_no,e.title,e.start_s,e.end_s,e.thumb,e.views,(m.status='ready') ready FROM episodes e LEFT JOIN media m ON m.id=e.media_id WHERE e.series_id=? ORDER BY e.ep_no", sid)
      .filter((e) => admin || e.ready).map((e) => {
      const free = e.ep_no <= x.free_eps;
      return { id: e.id, ep_no: e.ep_no, title: e.title, duration: Math.round(e.end_s - e.start_s), thumb: e.thumb, views: e.views, free, ready: !!e.ready, open: free || admin || !!me?.free_access || un.all || un.eps.has(e.ep_no) };
    });
    return { series: this.seriesRow(x), episodes, owned_all: un.all, tokens: me ? me.tokens : 0 };
  }
  episodePlay(sid, no, me) {
    const x = this.one('SELECT * FROM series WHERE id=?', sid);
    if (!x || (!x.published && me?.role !== 'admin')) fail('Drama tidak ditemukan', 404);
    const e = this.one('SELECT * FROM episodes WHERE series_id=? AND ep_no=?', sid, no); if (!e) fail('Episode tidak ditemukan', 404);
    const un = this.seriesUnlocked(me, sid), free = no <= x.free_eps;
    if (!(free || me?.role === 'admin' || me?.free_access || un.all || un.eps.has(no))) {
      if (!me) fail('Daftar / masuk dulu untuk menonton episode ini', 401);
      return { locked: true, ep_no: no, ep_price: x.ep_price, full_price: x.full_price, tokens: me.tokens };
    }
    const nextReady = () => this.one("SELECT e.ep_no FROM episodes e JOIN media m ON m.id=e.media_id AND m.status='ready' WHERE e.series_id=? AND e.ep_no>? ORDER BY e.ep_no LIMIT 1", sid, no)?.ep_no || null;
    const md = this.one("SELECT * FROM media WHERE id=? AND status='ready'", e.media_id);
    if (!md) return { missing: true, ep_no: no, next: nextReady() };
    const t = randHex(16); this.tickets.set(t, { uid: me ? me.id : 0, key: md.key, billKey: null, exp: now() + 6 * 3600e3 });
    this.run('UPDATE episodes SET views=views+1 WHERE id=?', e.id);
    if (no === 1) this.run('UPDATE series SET views=views+1 WHERE id=?', sid);
    return { url: `/media/${encodeURIComponent(md.key)}?ticket=${t}`, ep_no: no, title: e.title, start_s: e.start_s, end_s: e.end_s, next: nextReady(), free };
  }
  seriesUnlock(me, sid, b) {
    if (me.role === 'admin') return { ok: 1 };
    const x = this.one('SELECT * FROM series WHERE id=? AND published=1', sid); if (!x) fail('Drama tidak ditemukan', 404);
    const un = this.seriesUnlocked(me, sid); if (un.all) return { ok: 1 };
    let price, no;
    if (b.all) {
      if (!(x.full_price > 0)) fail('Paket satu seri tidak tersedia');
      price = x.full_price; no = 0;
    } else {
      no = parseInt(b.ep_no); if (!this.one('SELECT id FROM episodes WHERE series_id=? AND ep_no=?', sid, no)) fail('Episode tidak ditemukan');
      if (no <= x.free_eps || un.eps.has(no)) return { ok: 1 };
      price = x.ep_price;
    }
    const u = this.getUser(me.id);
    if (u.tokens < price) fail(`Token kurang. Butuh ${price} token, saldo kamu ${u.tokens}.`, 402, { needTokens: true });
    this.spend(u, null, 'movie', price);
    this.run('INSERT OR IGNORE INTO series_unlocks(user_id,series_id,ep_no,tokens,created_at) VALUES(?,?,?,?,?)', me.id, sid, no, price, now());
    this.ledger(me.id, 'movie', -price, `Drama "${x.title}" ${no ? 'episode ' + no : 'satu seri'}`);
    this.run('UPDATE users SET xp=xp+? WHERE id=?', price, me.id); this.pushUser(me.id);
    return { ok: 1, tokens: this.getUser(me.id).tokens };
  }
  seriesAdmin(p, m, b) {
    let r;
    const fields = (o) => ({
      title: String(o.title || '').trim().slice(0, 100), synopsis: String(o.synopsis || '').slice(0, 2000), genre: String(o.genre || '').slice(0, 60),
      total_eps: Math.max(0, Math.min(1000, parseInt(o.total_eps) || 0)), free_eps: Math.max(0, Math.min(1000, parseInt(o.free_eps) ?? 3)),
      ep_price: Math.max(0, Math.min(10000, parseInt(o.ep_price) || 0)), full_price: Math.max(0, Math.min(100000, parseInt(o.full_price) || 0)), published: o.published ? 1 : 0 });
    if (p === '/series' && m === 'GET') return { series: this.all('SELECT * FROM series ORDER BY id DESC').map((x) => ({ ...this.seriesRow(x),
      episodes: this.all('SELECT id,ep_no,title,media_id,start_s,end_s,(length(thumb)>0) has_thumb,views FROM episodes WHERE series_id=? ORDER BY ep_no', x.id),
      buyers: this.one('SELECT COUNT(DISTINCT user_id) c, COALESCE(SUM(tokens),0) t FROM series_unlocks WHERE series_id=?', x.id) })) };
    if (p === '/series' && m === 'POST') {
      const f = fields(b); if (!f.title) fail('Judul wajib diisi');
      if (!b.rights) fail('Centang pernyataan hak tayang dulu');
      const poster = typeof b.poster === 'string' && b.poster.startsWith('data:image/') && b.poster.length < 4e5 ? b.poster : '';
      const id = this.insert('INSERT INTO series(title,synopsis,genre,poster,total_eps,free_eps,ep_price,full_price,published,created_at) VALUES(?,?,?,?,?,?,?,?,?,?)',
        f.title, f.synopsis, f.genre, poster, f.total_eps, f.free_eps, f.ep_price, f.full_price, f.published, now());
      return { id };
    }
    if ((r = /^\/series\/(\d+)$/.exec(p))) {
      const x = this.one('SELECT * FROM series WHERE id=?', +r[1]); if (!x) fail('Drama tidak ditemukan', 404);
      if (m === 'DELETE') { this.run('DELETE FROM episodes WHERE series_id=?', x.id); this.run('DELETE FROM series WHERE id=?', x.id); this.gcMedia(); return { ok: 1 }; }
      const f = fields({ ...x, ...b, published: 'published' in b ? b.published : x.published }); if (!f.title) fail('Judul wajib diisi');
      this.run('UPDATE series SET title=?,synopsis=?,genre=?,total_eps=?,free_eps=?,ep_price=?,full_price=?,published=? WHERE id=?', f.title, f.synopsis, f.genre, f.total_eps, f.free_eps, f.ep_price, f.full_price, f.published, x.id);
      if (typeof b.poster === 'string' && b.poster.startsWith('data:image/') && b.poster.length < 4e5) this.run('UPDATE series SET poster=? WHERE id=?', b.poster, x.id);
      return { ok: 1 };
    }
    if ((r = /^\/series\/(\d+)\/episodes$/.exec(p)) && m === 'POST') {
      const x = this.one('SELECT * FROM series WHERE id=?', +r[1]); if (!x) fail('Drama tidak ditemukan', 404);
      const list = Array.isArray(b.episodes) ? b.episodes : [b]; const ids = [];
      let no = (this.one('SELECT MAX(ep_no) n FROM episodes WHERE series_id=?', x.id).n || 0);
      for (const e of list.slice(0, 200)) {
        let mid = +e.media_id, st = +e.start_s || 0, en = +e.end_s || 0, thumb = typeof e.thumb === 'string' && e.thumb.length < 2e5 ? e.thumb : '', title = String(e.title || '').slice(0, 100);
        if (e.clip_id) { const c = this.one('SELECT * FROM clips WHERE id=?', +e.clip_id); if (!c) fail('Klip tidak ditemukan'); mid = c.media_id; st = c.start_s; en = c.end_s; thumb = thumb || c.thumb; title = title || c.title; }
        const md = this.one("SELECT * FROM media WHERE id=? AND status='ready'", mid); if (!md) fail('Video tidak ditemukan');
        if (!(en > st)) { st = 0; en = md.duration || 0; }
        const ep = parseInt(e.ep_no) > 0 ? parseInt(e.ep_no) : ++no; no = Math.max(no, ep);
        this.run('DELETE FROM episodes WHERE series_id=? AND ep_no=?', x.id, ep);
        ids.push(this.insert('INSERT INTO episodes(series_id,ep_no,title,media_id,start_s,end_s,thumb,created_at) VALUES(?,?,?,?,?,?,?,?)', x.id, ep, title || `Episode ${ep}`, mid, st, en, thumb, now()));
      }
      if (x.total_eps && no > x.total_eps) this.run('UPDATE series SET total_eps=? WHERE id=?', no, x.id);
      this.gcMedia();
      return { ids };
    }
    if ((r = /^\/series\/(\d+)\/episodes\/(\d+)$/.exec(p))) {
      const e = this.one('SELECT * FROM episodes WHERE id=? AND series_id=?', +r[2], +r[1]); if (!e) fail('Episode tidak ditemukan', 404);
      if (m === 'DELETE') { this.run('DELETE FROM episodes WHERE id=?', e.id); this.gcMedia(); return { ok: 1 }; }
      if (b.title != null) this.run('UPDATE episodes SET title=? WHERE id=?', String(b.title).slice(0, 100), e.id);
      if (typeof b.thumb === 'string' && b.thumb.startsWith('data:image/') && b.thumb.length < 2e5) this.run('UPDATE episodes SET thumb=? WHERE id=?', b.thumb, e.id);
      if (parseInt(b.ep_no) > 0 && parseInt(b.ep_no) !== e.ep_no) {
        if (this.one('SELECT id FROM episodes WHERE series_id=? AND ep_no=?', e.series_id, parseInt(b.ep_no))) fail('Nomor episode sudah dipakai');
        this.run('UPDATE episodes SET ep_no=? WHERE id=?', parseInt(b.ep_no), e.id);
      }
      return { ok: 1 };
    }
    return null;
  }
  async mediaUpload(me, p, req, b, url) {
    if (me.role !== 'admin' && me.role !== 'liver') fail('Tidak diizinkan', 403);
    let r;
    if (p === '/media/upload/start') {
      const kind = me.role === 'liver' ? 'live' : 'upload';
      const mime = String(b.type || 'video/mp4').slice(0, 60);
      if (!/^video\//.test(mime)) fail('File harus video');
      const ext = mime.includes('webm') ? 'webm' : mime.includes('quicktime') ? 'mov' : 'mp4';
      const key = `v/${me.id}/${Date.now()}-${randHex(4)}.${ext}`;
      const up = await this.env.MEDIA.createMultipartUpload(key, { httpMetadata: { contentType: mime } });
      const id = this.insert('INSERT INTO media(key,upload_id,owner_id,kind,title,mime,size,created_at) VALUES(?,?,?,?,?,?,?,?)', key, up.uploadId, me.id, kind,
        String(b.title || '').slice(0, 80), mime, +b.size || 0, now());
      return { media_id: id };
    }
    const md = (r = /^\/media\/upload\/(\d+)\//.exec(p)) && this.one("SELECT * FROM media WHERE id=? AND owner_id=? AND status='uploading'", +r[1], me.id);
    if (!md) fail('Upload tidak ditemukan', 404);
    const up = this.env.MEDIA.resumeMultipartUpload(md.key, md.upload_id);
    if (p.endsWith('/part')) {
      const n = parseInt(url.searchParams.get('n'));
      if (!(n >= 1 && n <= 10000)) fail('Nomor bagian salah');
      const part = await up.uploadPart(n, await req.arrayBuffer());
      return { part: { partNumber: part.partNumber, etag: part.etag } };
    }
    if (p.endsWith('/complete')) {
      await up.complete((b.parts || []).map((x) => ({ partNumber: +x.partNumber, etag: String(x.etag) })));
      const dur = Math.max(0, +b.duration || 0);
      this.run("UPDATE media SET status='ready', duration=?, upload_id=NULL WHERE id=?", dur, md.id);
      if (md.kind === 'live' && dur > 3) {
        const cid = this.insert("INSERT INTO clips(media_id,liver_id,title,start_s,end_s,thumb,kind,created_at) VALUES(?,?,?,?,?,?,'rekaman',?)", md.id, me.id,
          String(md.title || 'Rekaman live').slice(0, 80), 0, dur, typeof b.thumb === 'string' && b.thumb.length < 2e5 ? b.thumb : '', now());
        this.run('UPDATE live_history SET clip_id=? WHERE id=(SELECT id FROM live_history WHERE liver_id=? AND clip_id IS NULL AND ended_at IS NOT NULL ORDER BY id DESC LIMIT 1)', cid, me.id);
        this.emitAll('lives:changed');
      }
      return { ok: 1, media_id: md.id };
    }
    if (p.endsWith('/status')) return { ok: 1, media_id: md.id };
    if (p.endsWith('/abort')) { await up.abort().catch(() => {}); this.run('DELETE FROM media WHERE id=?', md.id); return { ok: 1 }; }
    fail('Tidak ditemukan', 404);
  }
  async config() {
    const s = this.allSettings();
    return { app_name: s.app_name, token_price: +s.token_price, packages: s.packages.split(',').map(Number).filter(Boolean),
      min_custom: +s.min_custom, free_minutes: +s.free_minutes, free_days_new: +s.free_days_new, bank_name: s.bank_name,
      bank_account: s.bank_account, bank_holder: s.bank_holder, qris_image: s.qris_image, admin_wa: s.admin_wa, max_rate: +s.max_rate,
      first_topup_bonus: +s.first_topup_bonus, referral_bonus: +s.referral_bonus, welcome_bonus: +s.welcome_bonus, liver_new_days: +s.liver_new_days, liver_new_commission: +s.liver_new_commission, min_withdraw: +s.min_withdraw, liver_payout_price: +s.liver_payout_price, commission: +s.commission, rec_free_minutes: +s.rec_free_minutes, rec_rate: +s.rec_rate, turn: !!(this.env.TURN_KEY_ID || this.env.TURN_URL), sfu: this.sfuOn(),
      tiers: { diamond: +s.tier_diamond, gold: +s.tier_gold, silver: +s.tier_silver }, gifts: GIFTS, ice: await this.iceServers() };
  }
  async register({ name, login, password, role, gender, source, ref } = {}) {
    if (!name || String(name).trim().length < 2) fail('Nama minimal 2 huruf');
    if (!password || String(password).length < 6) fail('Password minimal 6 karakter');
    if (!['liver', 'visitor'].includes(role)) fail('Pilih daftar sebagai Liver atau Pengunjung');
    const email = normEmail(login), phone = email ? null : normPhone(login);
    if (!email && !phone) fail('Masukkan email atau nomor WhatsApp yang valid');
    if (this.one('SELECT id FROM users WHERE email=? OR phone=?', email, phone)) fail('Email / No WA sudah terdaftar, silakan login');
    const hash = await hashPass(String(password));
    const bonus = role === 'visitor' ? this.num('welcome_bonus') : 0;
    const uid = this.insert(`INSERT INTO users(role,name,email,phone,pass_hash,gender,tokens,bonus_tokens,live_rate,call_rate,created_at,last_seen)
      VALUES(?,?,?,?,?,?,?,?,?,?,?,?)`, role, String(name).trim().slice(0, 40), email, phone, hash, ['L', 'P'].includes(gender) ? gender : '',
      bonus, bonus, this.num('default_live_rate'), this.num('default_call_rate'), now(), now());
    if (bonus) this.ledger(uid, 'bonus', bonus, 'Bonus pendaftaran');
    const refU = parseInt(ref) ? this.getUser(parseInt(ref)) : null;
    if (refU && refU.role !== 'admin' && role === 'visitor') this.run('UPDATE users SET ref_by=? WHERE id=?', refU.id, uid);
    const src = String(source || '').toLowerCase().replace(/[^a-z0-9_-]/g, '').slice(0, 24);
    if (src) { this.run('UPDATE users SET source=? WHERE id=?', src, uid); this.hit(src, 'signup_' + role); }
    this.emitAdmin('stats');
    return { token: this.newSession(uid), user: this.selfUser(this.getUser(uid)) };
  }
  async login({ login, password } = {}) {
    const email = normEmail(login), phone = email ? null : normPhone(login);
    const u = this.one('SELECT * FROM users WHERE (email IS NOT NULL AND email=?) OR (phone IS NOT NULL AND phone=?)', email, phone);
    const pw = String(password || '');
    if (!u || !((await checkPass(pw, u.pass_hash)) || (pw.trim() !== pw && (await checkPass(pw.trim(), u.pass_hash))))) fail('Email/No WA atau password salah');
    if (u.banned) fail('Akun diblokir. Hubungi Headadmin.');
    return { token: this.newSession(u.id), user: this.selfUser(u) };
  }
  async updateMe(u, b) {
    const maxRate = this.num('max_rate');
    const clamp = (v, d) => Math.max(1, Math.min(maxRate, parseInt(v) || d));
    this.run('UPDATE users SET name=?, gender=?, city=?, bio=?, avatar=?, live_rate=?, call_rate=?, bank_info=? WHERE id=?',
      String(b.name ?? u.name).trim().slice(0, 40) || u.name, ['L', 'P', ''].includes(b.gender) ? b.gender : u.gender,
      String(b.city ?? u.city).slice(0, 40), String(b.bio ?? u.bio).slice(0, 300),
      typeof b.avatar === 'string' && b.avatar.length < 1.5e6 ? b.avatar : u.avatar,
      u.role === 'liver' ? clamp(b.live_rate, u.live_rate) : u.live_rate, u.role === 'liver' ? clamp(b.call_rate, u.call_rate) : u.call_rate,
      String(b.bank_info ?? u.bank_info).slice(0, 200), u.id);
    if (u.role === 'liver' && 'cam_rate' in b) this.run('UPDATE users SET cam_rate=? WHERE id=?', Math.max(0, Math.min(maxRate, parseInt(b.cam_rate) || 0)), u.id);
    if (u.role === 'liver' && b.payout && typeof b.payout === 'object') {
      const po = b.payout;
      const num = String(po.number || '').replace(/[^0-9]/g, '').slice(0, 30);
      if (num && num.length < 6) fail('Nomor rekening / e-wallet tidak valid');
      if (num && !String(po.name || '').trim()) fail('Isi nama pemilik rekening / e-wallet');
      this.run('UPDATE users SET payout_method=?, payout_provider=?, payout_number=?, payout_name=? WHERE id=?',
        po.method === 'ewallet' ? 'ewallet' : 'bank', String(po.provider || '').slice(0, 30), num, String(po.name || '').trim().slice(0, 60), u.id);
    }
    if (b.new_password) {
      if (String(b.new_password).length < 6) fail('Password baru minimal 6 karakter');
      this.run('UPDATE users SET pass_hash=? WHERE id=?', await hashPass(String(b.new_password)), u.id);
    }
    return { user: this.selfUser(this.getUser(u.id)) };
  }
  livers() {
    const list = this.all("SELECT * FROM users WHERE role='liver' AND banned=0 ORDER BY last_seen DESC LIMIT 200").map((u) => {
      const room = this.liveRooms.get(u.id);
      return this.publicUser(u, room ? { live_title: room.title, viewers: this.vcount(room) } : {});
    }).sort((a, b) => (b.live - a.live) || ((b.viewers || 0) - (a.viewers || 0)) || (b.online - a.online) || (b.views - a.views));
    return { livers: list };
  }
  people(me, g) {
    const gf = g === 'L' || g === 'P';
    const rows = this.all(`SELECT * FROM users WHERE role='visitor' AND banned=0 AND free_access=0 AND id<>? ${gf ? 'AND gender=?' : ''} ORDER BY last_seen DESC LIMIT 200`, ...(gf ? [me.id, g] : [me.id]));
    return { people: rows.map((u) => this.publicUser(u)) };
  }
  chats(me) {
    const rows = this.all(`SELECT m.* FROM messages m JOIN (SELECT MAX(id) mid FROM messages WHERE from_id=? OR to_id=?
      GROUP BY CASE WHEN from_id=? THEN to_id ELSE from_id END) x ON m.id=x.mid ORDER BY m.id DESC`, me.id, me.id, me.id);
    return { chats: rows.map((m) => {
      const other = this.getUser(m.from_id === me.id ? m.to_id : m.from_id);
      if (!other) return null;
      const unread = this.one('SELECT COUNT(*) c FROM messages WHERE from_id=? AND to_id=? AND read=0', other.id, me.id).c;
      return { user: other.role === 'admin' ? { id: other.id, name: 'Headadmin', role: 'admin', avatar: '' } : this.publicUser(other), last: m, unread };
    }).filter(Boolean) };
  }
  createOrder(me, b) {
    const tokens = parseInt(b.tokens);
    if (!tokens || tokens < this.num('min_custom')) fail(`Minimal pembelian ${this.num('min_custom')} token`);
    const method = b.method === 'qris' ? 'qris' : 'transfer';
    const proof = typeof b.proof === 'string' && b.proof.length < 1.9e6 ? b.proof : '';
    const order = this.one('INSERT INTO orders(user_id,tokens,amount,method,proof,created_at) VALUES(?,?,?,?,?,?) RETURNING id,tokens,amount,method,status,created_at',
      me.id, tokens, tokens * this.num('token_price'), method, proof, now());
    this.emitAdmin('order');
    const admin = this.one("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
    if (admin) {
      const msg = this.one('INSERT INTO messages(from_id,to_id,body,created_at) VALUES(?,?,?,?) RETURNING *', me.id, admin.id,
        `🧾 Saya memesan ${tokens} token (Rp ${order.amount.toLocaleString('id-ID')}) via ${method === 'qris' ? 'QRIS' : 'transfer bank'}. Pesanan #${order.id}.`, now());
      this.emitUser(admin.id, 'dm', msg); this.emitUser(me.id, 'dm', msg);
    }
    return { order };
  }
  withdraw(u, b) {
    if (u.role !== 'liver') fail('Khusus liver');
    const tokens = parseInt(b.tokens);
    if (!tokens || tokens < this.num('min_withdraw')) fail(`Minimal pencairan ${this.num('min_withdraw')} token`);
    if (tokens > u.earnings) fail('Pendapatan tidak cukup');
    // pengaman: total pencairan tidak boleh melebihi uang pembelian token yang benar-benar masuk
    const amount = tokens * this.num('liver_payout_price');
    const inn = this.one("SELECT COALESCE(SUM(amount),0) a FROM orders WHERE status='approved'").a;
    const out = this.one("SELECT COALESCE(SUM(amount),0) a FROM withdrawals WHERE status IN ('pending','paid')").a;
    if (out + amount > inn) fail('Pencairan belum bisa diproses saat ini. Silakan coba lagi nanti atau hubungi Headadmin.');
    const bank = this.payoutText(u).trim(); if (!bank) fail('Simpan dulu rekening / e-wallet kamu di Profil');
    this.run('UPDATE users SET earnings=earnings-? WHERE id=?', tokens, u.id);
    this.run('INSERT INTO withdrawals(user_id,tokens,amount,bank_info,created_at) VALUES(?,?,?,?,?)', u.id, tokens, tokens * this.num('liver_payout_price'), bank.slice(0, 200), now());
    this.ledger(u.id, 'withdraw', -tokens, 'Pengajuan pencairan');
    this.emitAdmin('withdraw');
    return { user: this.selfUser(this.getUser(u.id)) };
  }
  // hapus video asli yang sudah diclipper bila tidak ada lagi potongan/episode yang memakainya
  gcMedia() {
    const rows = this.all('SELECT id,key FROM media WHERE archived=1 AND NOT EXISTS(SELECT 1 FROM clips c WHERE c.media_id=media.id) AND NOT EXISTS(SELECT 1 FROM episodes e WHERE e.media_id=media.id)');
    for (const md of rows) this.run('DELETE FROM media WHERE id=?', md.id);
    return Promise.all(rows.map((md) => this.env.MEDIA.delete(md.key).catch(() => {})));
  }
  async adminRoute(p, m, b, q) {
    let r;
    if (p.startsWith('/series')) { const out = this.seriesAdmin(p, m, b); if (out) return out; }
    if (p === '/stats') return this.stats();
    if (p === '/users') {
      let sql = "SELECT * FROM users WHERE role NOT IN ('admin','channel')"; const a = [];
      if (q.role === 'liver' || q.role === 'visitor') { sql += ' AND role=?'; a.push(q.role); }
      if (q.q) { sql += ' AND (name LIKE ? OR email LIKE ? OR phone LIKE ?)'; a.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`); }
      let rows = this.all(sql + ' ORDER BY id DESC LIMIT 500', ...a).map((u) => ({ ...this.selfUser(u), banned: u.banned, last_seen: u.last_seen }));
      if (q.online === '1') rows = rows.filter((u) => u.online);
      return { users: rows };
    }
    if ((r = /^\/users\/(\d+)\/bonus$/.exec(p))) {
      const u = this.getUser(+r[1]); const amt = parseInt(b.tokens);
      if (!u || u.role === 'admin') fail('User tidak ditemukan'); if (!amt) fail('Jumlah token tidak valid');
      const note = String(b.note || 'Bonus dari Headadmin').slice(0, 100);
      if (u.role === 'liver' && b.target !== 'tokens') { if (amt > 0) this.run('UPDATE users SET bonus_earnings=bonus_earnings+? WHERE id=?', amt, u.id); else this.run('UPDATE users SET earnings=MAX(0,earnings+?) WHERE id=?', amt, u.id); }
      else if (amt > 0) this.addBonus(u.id, amt);
      else this.run('UPDATE users SET tokens=MAX(0,tokens+?), bonus_tokens=MIN(bonus_tokens,MAX(0,tokens+?)) WHERE id=?', amt, amt, u.id);
      this.ledger(u.id, 'bonus', amt, note); this.pushUser(u.id);
      this.notify(u.id, `🎁 Kamu menerima bonus ${amt} token dari Headadmin. ${note}`);
      return { user: this.selfUser(this.getUser(u.id)) };
    }
    if ((r = /^\/users\/(\d+)\/free$/.exec(p))) {
      const u = this.getUser(+r[1]); if (!u || u.role !== 'visitor') fail('Akses gratis hanya untuk pengunjung');
      this.run('UPDATE users SET free_access=? WHERE id=?', b.on ? 1 : 0, u.id); this.pushUser(u.id);
      return { ok: 1 };
    }
    if ((r = /^\/users\/(\d+)\/ban$/.exec(p))) {
      const u = this.getUser(+r[1]); if (!u || u.role === 'admin') fail('User tidak ditemukan');
      this.run('UPDATE users SET banned=? WHERE id=?', b.banned ? 1 : 0, u.id);
      if (b.banned) { this.run('DELETE FROM sessions WHERE user_id=?', u.id); this.kickUser(u.id); }
      return { ok: 1 };
    }
    if (p === '/orders') {
      const st = q.status || 'pending';
      return { orders: this.all(`SELECT o.*, u.name, u.email, u.phone FROM orders o JOIN users u ON u.id=o.user_id ${st === 'all' ? '' : 'WHERE o.status=?'} ORDER BY o.id DESC LIMIT 200`, ...(st === 'all' ? [] : [st])) };
    }
    if ((r = /^\/orders\/(\d+)$/.exec(p))) {
      const o = this.one('SELECT * FROM orders WHERE id=?', +r[1]);
      if (!o || o.status !== 'pending') fail('Pesanan sudah diproses');
      const ok = b.action === 'approve';
      this.run('UPDATE orders SET status=?, note=?, processed_at=? WHERE id=?', ok ? 'approved' : 'rejected', String(b.note || '').slice(0, 200), now(), o.id);
      if (ok) {
        this.run('UPDATE users SET tokens=tokens+? WHERE id=?', o.tokens, o.user_id);
        this.ledger(o.user_id, 'topup', o.tokens, `Pembelian #${o.id}`);
        const first = !this.one("SELECT id FROM orders WHERE user_id=? AND status='approved' AND id<>?", o.user_id, o.id);
        const fb = first ? Math.floor(o.tokens * Math.max(0, Math.min(100, this.num('first_topup_bonus'))) / 100) : 0;
        if (fb > 0) { this.addBonus(o.user_id, fb); this.ledger(o.user_id, 'bonus', fb, `Bonus isi ulang pertama ${this.num('first_topup_bonus')}%`); this.notify(o.user_id, `🎁 Bonus isi ulang pertama: +${fb} token!`); }
        const buyer = this.getUser(o.user_id), rb = this.num('referral_bonus');
        if (first && buyer.ref_by && !buyer.ref_paid && rb > 0) {
          this.addBonus(buyer.id, rb); this.run('UPDATE users SET ref_paid=1 WHERE id=?', buyer.id); this.ledger(buyer.id, 'bonus', rb, 'Bonus diajak teman');
          const inv = this.getUser(buyer.ref_by);
          if (inv) {
            if (inv.role === 'liver') this.run('UPDATE users SET bonus_earnings=bonus_earnings+? WHERE id=?', rb, inv.id);
            else this.addBonus(inv.id, rb);
            this.ledger(inv.id, 'bonus', rb, `Bonus ajak teman (${buyer.name})`); this.notify(inv.id, `🎉 ${buyer.name} bergabung lewat ajakanmu. Bonus +${rb} token!`); this.pushUser(inv.id);
          }
        }
        this.notify(o.user_id, `✅ Pembelian ${o.tokens} token (#${o.id}) sudah dikonfirmasi. Selamat menikmati!`);
      } else this.notify(o.user_id, `❌ Pembelian token #${o.id} ditolak. ${b.note || ''}`);
      this.pushUser(o.user_id);
      return { ok: 1 };
    }
    if (p === '/withdrawals' && m === 'GET') return { withdrawals: this.all("SELECT w.*, u.name, u.email, u.phone FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY (w.status='pending') DESC, w.id DESC LIMIT 200") };
    if ((r = /^\/withdrawals\/(\d+)$/.exec(p))) {
      const w = this.one('SELECT * FROM withdrawals WHERE id=?', +r[1]);
      if (!w || w.status !== 'pending') fail('Sudah diproses');
      const paid = b.action === 'paid';
      this.run('UPDATE withdrawals SET status=?, processed_at=? WHERE id=?', paid ? 'paid' : 'rejected', now(), w.id);
      if (!paid) { this.run('UPDATE users SET earnings=earnings+? WHERE id=?', w.tokens, w.user_id); this.ledger(w.user_id, 'refund', w.tokens, 'Pencairan ditolak'); }
      this.notify(w.user_id, paid ? `💸 Pencairan ${w.tokens} token (Rp ${w.amount.toLocaleString('id-ID')}) sudah ditransfer.` : '❌ Pencairan ditolak, token dikembalikan.');
      this.pushUser(w.user_id);
      return { ok: 1 };
    }
    if (p === '/settings' && m === 'GET') return { settings: this.allSettings(), growth: GROWTH_PRESET };
    if (p === '/settings/preset' && m === 'POST') {
      const cur = this.allSettings();
      if (b.action === 'growth') {
        const bak = {}; for (const k of Object.keys(GROWTH_PRESET)) bak[k] = cur[k];
        this.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', 'preset_backup', JSON.stringify(bak));
        for (const [k, v] of Object.entries(GROWTH_PRESET)) this.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v);
      } else if (b.action === 'restore') {
        let bak; try { bak = JSON.parse(cur.preset_backup || ''); } catch {} if (!bak) fail('Tidak ada pengaturan sebelumnya untuk dikembalikan');
        for (const [k, v] of Object.entries(bak)) if (k in DEFAULT_SETTINGS) this.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, String(v));
        this.run("UPDATE settings SET value='' WHERE key='preset_backup'");
      } else fail('Aksi tidak dikenal');
      return { settings: this.allSettings(), growth: GROWTH_PRESET };
    }
    if (p === '/settings' && m === 'PUT') {
      for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in b) {
        const v = String(b[k]); if (v.length > 1.9e6) fail('Gambar QRIS terlalu besar');
        this.run('INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value', k, v);
      }
      return { settings: this.allSettings() };
    }
    if (p === '/profit' && m === 'GET') return this.profit(q);
    if (p === '/lives' && m === 'GET') {
      const live = [...this.liveRooms.values()].map((r) => { const u = this.getUser(r.liverId), mo = this.liveMoney(r.liverId, r.startedAt);
        return { liver: this.publicUser(u), title: r.title, started_at: r.startedAt, viewers: this.vcount(r), peak: r.peak || 0, unique_viewers: r.uniq?.size || 0, tokens: mo.g, admin_cut: mo.c, cams: r.cams?.size || 0, chat_off: !!r.chatOff, sfu: !!r.sfu }; });
      const hist = this.all(`SELECT h.*, u.name, u.avatar, c.id rec_id, c.published rec_published FROM live_history h JOIN users u ON u.id=h.liver_id LEFT JOIN clips c ON c.id=h.clip_id
        WHERE h.ended_at IS NOT NULL ORDER BY h.id DESC LIMIT 300`);
      const recs = this.all("SELECT c.id,c.title,c.liver_id,c.start_s,c.end_s,c.views,c.created_at,u.name FROM clips c JOIN users u ON u.id=c.liver_id AND u.role='liver' JOIN media m ON m.id=c.media_id AND m.status='ready' WHERE c.kind='rekaman' ORDER BY c.id DESC LIMIT 200");
      return { live, history: hist, recordings: recs.map((c) => ({ ...c, duration: Math.round(c.end_s - c.start_s) })) };
    }
    if ((r = /^\/live\/(\d+)\/stop$/.exec(p)) && m === 'POST') {
      const room = this.liveRooms.get(+r[1]); if (!room) fail('Live sudah berakhir');
      this.send(room.liverSocket, 'live:forced', { reason: String(b.reason || 'Live dihentikan oleh Headadmin').slice(0, 200) });
      this.endLive(+r[1], 'admin');
      return { ok: 1 };
    }
    if (p === '/rebroadcast' && m === 'GET') {
      return { items: this.all('SELECT r.*, u.name FROM rebroadcasts r JOIN users u ON u.id=r.host_id ORDER BY r.started_at DESC').map((x) => ({ ...x, clip_ids: JSON.parse(x.clip_ids), viewers: this.rbViewers.get(x.host_id)?.size || 0 })) };
    }
    if (p === '/rebroadcast' && m === 'POST') {
      const hosts = (Array.isArray(b.host_ids) ? b.host_ids : []).map(Number).filter((id) => this.one("SELECT id FROM users WHERE id=? AND role='channel' AND free_watch=1", id));
      if (!hosts.length) fail('Pilih minimal satu Host Hiburan');
      const picked = (Array.isArray(b.clip_ids) ? b.clip_ids : []).map(Number).filter((id) => this.one("SELECT c.id FROM clips c JOIN media m ON m.id=c.media_id AND m.status='ready' WHERE c.id=?", id));
      const out = [];
      for (const h of hosts) {
        const ids = picked.length ? picked : this.all("SELECT c.id FROM clips c JOIN media m ON m.id=c.media_id AND m.status='ready' WHERE c.liver_id=? AND c.published=1 ORDER BY c.id", h).map((x) => x.id);
        if (!ids.length) continue;
        this.run('INSERT INTO rebroadcasts(host_id,clip_ids,title,started_at) VALUES(?,?,?,?) ON CONFLICT(host_id) DO UPDATE SET clip_ids=excluded.clip_ids, title=excluded.title, started_at=excluded.started_at',
          h, JSON.stringify(ids.slice(0, 100)), String(b.title || 'Siaran ulang').slice(0, 80), now());
        out.push(h); this.rbRestart(h);
      }
      if (!out.length) fail('Host yang dipilih belum punya video. Pilih video untuk diputar.');
      this.emitAll('lives:changed');
      return { started: out.length };
    }
    if ((r = /^\/rebroadcast\/(\d+|all)$/.exec(p)) && m === 'DELETE') {
      const ids = r[1] === 'all' ? this.all('SELECT host_id FROM rebroadcasts').map((x) => x.host_id) : [+r[1]];
      for (const h of ids) { this.run('DELETE FROM rebroadcasts WHERE host_id=?', h); this.rbEnd(h); }
      this.emitAll('lives:changed');
      return { ok: 1 };
    }
    if (p === '/media' && m === 'GET') {
      const media = this.all("SELECT m.id,m.key,m.kind,m.title,m.size,m.duration,m.status,m.archived,m.created_at,u.name owner_name FROM media m LEFT JOIN users u ON u.id=m.owner_id WHERE m.status='ready' ORDER BY m.id DESC LIMIT 200");
      const clips = this.all('SELECT c.id,c.media_id,c.liver_id,c.title,c.start_s,c.end_s,c.kind,c.views,c.rate,c.published,c.in_feed,(length(c.thumb)>0) has_thumb,c.thumb,c.created_at,u.name liver_name FROM clips c LEFT JOIN users u ON u.id=c.liver_id ORDER BY c.id');
      return { media: media.map((x) => ({ ...x, clips: clips.filter((c) => c.media_id === x.id) })),
        livers: this.all("SELECT id,name FROM users WHERE role='liver' AND banned=0 ORDER BY name"), channels: this.channelList(true), rec_rate: this.num('rec_rate') };
    }
    if ((r = /^\/media\/(\d+)\/ticket$/.exec(p))) {
      const md = this.one('SELECT * FROM media WHERE id=?', +r[1]); if (!md) fail('Video tidak ditemukan', 404);
      const t = randHex(16); this.tickets.set(t, { uid: 0, key: md.key, billKey: null, exp: now() + 48 * 3600e3 });
      return { url: `/media/${encodeURIComponent(md.key)}?ticket=${t}` };
    }
    if ((r = /^\/media\/(\d+)\/archive$/.exec(p)) && m === 'POST') { // video asli selesai diclipper: sembunyikan & hapus saat tak dipakai lagi
      this.run('UPDATE media SET archived=1 WHERE id=?', +r[1]); await this.gcMedia();
      return { ok: 1, deleted: !this.one('SELECT id FROM media WHERE id=?', +r[1]) };
    }
    if ((r = /^\/media\/(\d+)$/.exec(p)) && m === 'DELETE') {
      const md = this.one('SELECT * FROM media WHERE id=?', +r[1]); if (!md) fail('Video tidak ditemukan', 404);
      const used = this.all('SELECT DISTINCT s.title FROM episodes e JOIN series s ON s.id=e.series_id WHERE e.media_id=?', md.id).map((x) => x.title);
      if (used.length && q.force !== '1') fail(`Video ini dipakai sebagai episode di drama: ${used.join(', ')}`, 409, { in_drama: used });
      await this.env.MEDIA.delete(md.key).catch(() => {});
      this.run('DELETE FROM episodes WHERE media_id=?', md.id);
      this.run('DELETE FROM clips WHERE media_id=?', md.id); this.run('DELETE FROM media WHERE id=?', md.id);
      return { ok: 1 };
    }
    if (p === '/clips' && m === 'POST') {
      const md = this.one("SELECT * FROM media WHERE id=? AND status='ready'", +b.media_id); if (!md) fail('Video tidak ditemukan');
      const list = Array.isArray(b.clips) ? b.clips : [b];
      const ids = [];
      if (list.length > 2000) fail(`Terlalu banyak potongan (${list.length}). Maksimal 2000 sekali simpan, perbesar panjang tiap bagian.`);
      for (const c of list) {
        const st = Math.max(0, +c.start_s || 0), en = +c.end_s;
        if (!(en >= st + 0.999)) fail('Durasi cuplikan minimal 1 detik');
        const liver = c.liver_id ? this.one("SELECT id FROM users WHERE id=? AND role IN ('liver','channel')", +c.liver_id) : null;
        const rate = parseInt(c.rate) > 0 ? Math.min(1000, parseInt(c.rate)) : null;
        ids.push(this.insert('INSERT INTO clips(media_id,liver_id,title,start_s,end_s,thumb,kind,rate,published,in_feed,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', md.id, liver ? liver.id : null,
          String(c.title || md.title || 'Video').slice(0, 80), st, en, typeof c.thumb === 'string' && c.thumb.length < 2e5 ? c.thumb : '', c.kind === 'rekaman' ? 'rekaman' : 'cuplikan', rate,
          c.published === false || c.published === 0 ? 0 : 1, c.in_feed ? 1 : 0, now()));
      }
      this.emitAll('lives:changed');
      return { ids };
    }
    if ((r = /^\/clips\/(\d+)\/copy$/.exec(p)) && m === 'POST') {
      const c = this.one('SELECT * FROM clips WHERE id=?', +r[1]); if (!c) fail('Video tidak ditemukan', 404);
      const ids = [];
      for (const lid of (Array.isArray(b.liver_ids) ? b.liver_ids : []).slice(0, 100)) {
        const o = lid ? this.one("SELECT id FROM users WHERE id=? AND role IN ('liver','channel')", +lid) : null;
        if (lid && !o) continue;
        ids.push(this.insert('INSERT INTO clips(media_id,liver_id,title,start_s,end_s,thumb,kind,rate,published,in_feed,created_at) VALUES(?,?,?,?,?,?,?,?,?,?,?)', c.media_id, o ? o.id : null,
          c.title, c.start_s, c.end_s, c.thumb, c.kind, c.rate, c.published, c.in_feed, now()));
      }
      this.emitAll('lives:changed');
      return { ids };
    }
    if ((r = /^\/clips\/(\d+)$/.exec(p)) && m === 'DELETE') { this.run('DELETE FROM clips WHERE id=?', +r[1]); await this.gcMedia(); this.emitAll('lives:changed'); return { ok: 1 }; }
    if (p === '/clips/bulk' && m === 'POST') { // ubah banyak potongan sekaligus
      const ids = (Array.isArray(b.ids) ? b.ids : []).map(Number).filter((x) => x > 0).slice(0, 2000); if (!ids.length) fail('Pilih potongan dulu');
      const ph = ids.map(() => '?').join(',');
      const act = String(b.action || '');
      if (act === 'publish' || act === 'hide') this.run(`UPDATE clips SET published=? WHERE id IN (${ph})`, act === 'publish' ? 1 : 0, ...ids);
      else if (act === 'feed_on' || act === 'feed_off') this.run(`UPDATE clips SET in_feed=?${act === 'feed_on' ? ', published=1' : ''} WHERE id IN (${ph})`, act === 'feed_on' ? 1 : 0, ...ids);
      else if (act === 'delete') { this.run(`DELETE FROM clips WHERE id IN (${ph})`, ...ids); await this.gcMedia(); }
      else if (act === 'edit') {
        if ('liver_id' in b) { const owner = b.liver_id ? this.one("SELECT id FROM users WHERE id=? AND role IN ('liver','channel')", +b.liver_id) : null; this.run(`UPDATE clips SET liver_id=? WHERE id IN (${ph})`, owner ? owner.id : null, ...ids); }
        if ('rate' in b) this.run(`UPDATE clips SET rate=? WHERE id IN (${ph})`, parseInt(b.rate) > 0 ? Math.min(1000, parseInt(b.rate)) : null, ...ids);
      } else fail('Aksi tidak dikenal');
      this.emitAll('lives:changed');
      return { ok: 1, count: ids.length };
    }
    if ((r = /^\/clips\/(\d+)$/.exec(p)) && m === 'PUT') {
      const c = this.one('SELECT * FROM clips WHERE id=?', +r[1]); if (!c) fail('Video tidak ditemukan', 404);
      const owner = b.liver_id ? this.one("SELECT id FROM users WHERE id=? AND role IN ('liver','channel')", +b.liver_id) : null;
      this.run('UPDATE clips SET title=?, rate=?, liver_id=?, published=?, in_feed=? WHERE id=?', String(b.title || c.title).slice(0, 80),
        'rate' in b ? (parseInt(b.rate) > 0 ? Math.min(1000, parseInt(b.rate)) : null) : c.rate,
        'liver_id' in b ? (owner ? owner.id : null) : c.liver_id, 'published' in b ? (b.published ? 1 : 0) : c.published, 'in_feed' in b ? (b.in_feed ? 1 : 0) : c.in_feed, c.id);
      if (typeof b.thumb === 'string' && b.thumb.startsWith('data:image/') && b.thumb.length < 2e5) this.run('UPDATE clips SET thumb=? WHERE id=?', b.thumb, c.id);
      this.emitAll('lives:changed');
      return { ok: 1 };
    }
    if (p === '/channels' && m === 'GET') return { channels: this.channelList(true) };
    if (p === '/channels' && m === 'POST') {
      const name = String(b.name || '').trim().slice(0, 40); if (name.length < 2) fail('Nama kanal minimal 2 huruf');
      const id = this.insert("INSERT INTO users(role,name,pass_hash,bio,avatar,free_watch,created_at) VALUES('channel',?,?,?,?,?,?)", name, 'x$disabled', String(b.bio || '').slice(0, 300),
        typeof b.avatar === 'string' && b.avatar.length < 1.5e6 ? b.avatar : '', b.free ? 1 : 0, now());
      return { id };
    }
    if ((r = /^\/channels\/(\d+)$/.exec(p)) && m === 'PUT') {
      const ch = this.one("SELECT * FROM users WHERE id=? AND role='channel'", +r[1]); if (!ch) fail('Kanal tidak ditemukan', 404);
      this.run('UPDATE users SET name=?, bio=?, avatar=?, banned=?, free_watch=? WHERE id=?', String(b.name || ch.name).slice(0, 40), String(b.bio ?? ch.bio).slice(0, 300),
        typeof b.avatar === 'string' && b.avatar.length < 1.5e6 ? b.avatar : ch.avatar, 'hidden' in b ? (b.hidden ? 1 : 0) : ch.banned, 'free' in b ? (b.free ? 1 : 0) : ch.free_watch, ch.id);
      return { ok: 1 };
    }
    if (p === '/broadcast' && m === 'POST') {
      const text = String(b.text || '').trim().slice(0, 1000); if (!text) fail('Isi pengumuman kosong');
      const roles = b.role === 'liver' ? ['liver'] : b.role === 'visitor' ? ['visitor'] : ['liver', 'visitor'];
      const users = this.all(`SELECT id FROM users WHERE banned=0 AND role IN (${roles.map(() => '?').join(',')})`, ...roles);
      for (const u of users) this.notify(u.id, '📢 ' + text);
      return { sent: users.length };
    }
    if (p === '/sources') {
      const rows = this.all('SELECT src, ev, SUM(n) n FROM hits WHERE day>=? GROUP BY src, ev', new Date(Date.now() + 7 * 3600e3 - 30 * 86400e3).toISOString().slice(0, 10));
      const by = {};
      for (const r2 of rows) { by[r2.src] = by[r2.src] || { src: r2.src, visit: 0, download: 0, signup_visitor: 0, signup_liver: 0 }; by[r2.src][r2.ev] = r2.n; }
      return { sources: Object.values(by).sort((a, z) => z.visit - a.visit) };
    }
    if (p === '/sessions') return { sessions: this.all('SELECT s.*, l.name liver_name, p.name payer_name FROM sessions_log s JOIN users l ON l.id=s.liver_id LEFT JOIN users p ON p.id=s.payer_id ORDER BY s.id DESC LIMIT 200') };
    fail('Tidak ditemukan', 404);
  }
  stats() {
    const c = (sql, ...a) => this.one(sql, ...a).c;
    const online = [...this.presence.keys()].map((id) => this.getUser(id)).filter(Boolean);
    const dayStart = new Date(today() + 'T00:00:00+07:00').getTime();
    const active = [...this.calls.values()].filter((x) => x.state === 'active');
    return {
      livers: c("SELECT COUNT(*) c FROM users WHERE role='liver'"), visitors: c("SELECT COUNT(*) c FROM users WHERE role='visitor'"),
      new_today: c("SELECT COUNT(*) c FROM users WHERE role<>'admin' AND created_at>=?", dayStart),
      online_livers: online.filter((u) => u.role === 'liver').length, online_visitors: online.filter((u) => u.role === 'visitor').length,
      live_now: this.liveRooms.size, calls_now: active.length,
      pending_orders: c("SELECT COUNT(*) c FROM orders WHERE status='pending'"), pending_withdrawals: c("SELECT COUNT(*) c FROM withdrawals WHERE status='pending'"),
      revenue_today: c("SELECT COALESCE(SUM(amount),0) c FROM orders WHERE status='approved' AND processed_at>=?", dayStart),
      revenue_total: c("SELECT COALESCE(SUM(amount),0) c FROM orders WHERE status='approved'"),
      tokens_spent_today: c('SELECT COALESCE(SUM(tokens),0) c FROM sessions_log WHERE started_at>=?', dayStart),
      live_rooms: [...this.liveRooms.values()].map((r) => ({ liver: this.publicUser(this.getUser(r.liverId)), title: r.title, viewers: this.vcount(r), startedAt: r.startedAt })),
      active_calls: active.map((x) => ({ caller: this.getUser(x.callerId)?.name, liver: this.getUser(x.liverId)?.name, startedAt: x.startedAt })),
      signups: this.all("SELECT date((created_at/1000)+25200,'unixepoch') d, role, COUNT(*) c FROM users WHERE role<>'admin' AND created_at>=? GROUP BY d, role ORDER BY d", now() - 14 * 86400e3),
    };
  }

  // ---------------------------------------------------------------- WebSocket
  acceptWs(req, url) {
    if (req.headers.get('Upgrade') !== 'websocket') return new Response('Expected websocket', { status: 426 });
    const pair = new WebSocketPair(); const [client, server] = Object.values(pair);
    server.accept();
    const u = this.userByToken(url.searchParams.get('token'));
    if (!u || u.banned) { server.close(4001, 'unauthorized'); return new Response(null, { status: 101, webSocket: client }); }
    const sid = randHex(10);
    const sock = { id: sid, uid: u.id, role: u.role, ws: server };
    sock.seen = now(); this.sockets.set(sid, sock);
    if (!this.sweeper) this.sweeper = setInterval(() => this.sweepSockets(), 30e3);
    if (!this.presence.has(u.id)) this.presence.set(u.id, new Set());
    this.presence.get(u.id).add(sid);
    this.run('UPDATE users SET last_seen=? WHERE id=?', now(), u.id);
    server.addEventListener('message', (ev) => {
      sock.seen = now();
      let msg; try { msg = JSON.parse(ev.data); } catch { return; }
      if (msg.e === 'ping') return this.send(sid, 'pong');
      const ack = (d) => { if (msg.a) try { server.send(JSON.stringify({ a: msg.a, d })); } catch {} };
      try { this.onEvent(sock, msg.e, msg.d || {}, ack); } catch (e) { console.error(e); ack({ error: 'Terjadi kesalahan' }); }
    });
    server.addEventListener('close', () => this.onClose(sid));
    server.addEventListener('error', () => this.onClose(sid));
    this.send(sid, 'hello', { socketId: sid });
    this.emitAdmin('presence'); this.emitAll('presence', { id: u.id, online: true });
    return new Response(null, { status: 101, webSocket: client });
  }
  // koneksi "hantu" (HP mati / sinyal hilang tanpa sempat menutup): tanpa ping > 75 dtk dianggap offline
  sweepSockets() {
    const lim = now() - 75e3;
    for (const [sid, sock] of [...this.sockets]) if ((sock.seen || 0) < lim) { try { sock.ws.close(4000, 'timeout'); } catch {} this.onClose(sid); }
    if (!this.sockets.size) { clearInterval(this.sweeper); this.sweeper = null; }
  }
  stopRec(uid) {
    this.stopBilling(`rec:${uid}`);
    for (const [t, v] of this.tickets) if (v.uid === uid) this.tickets.delete(t);
  }
  onClose(sid) {
    const sock = this.sockets.get(sid); if (!sock) return;
    for (const [t, v] of this.tickets) if (v.sid === sid) { this.tickets.delete(t); if (v.billKey) this.stopBilling(v.billKey); }
    this.sockets.delete(sid);
    const uid = sock.uid; const set = this.presence.get(uid); set?.delete(sid);
    const room = this.liveRooms.get(uid);
    if (room && room.liverSocket === sid) { // jaringan liver putus sebentar: tunggu 60 dtk sebelum live diakhiri
      clearTimeout(room.lostTimer); room.lostAt = now();
      room.lostTimer = setTimeout(() => { const r = this.liveRooms.get(uid); if (r === room && r.liverSocket === sid) this.endLive(uid, 'putus'); }, 60e3);
    }
    for (const [lid, r] of this.liveRooms) if (r.viewers.get(uid) === sid) { // penonton putus sebentar: tunggu 30 dtk (tagihan tidak dobel saat sambung lagi)
      r.pendLeave = r.pendLeave || new Map(); clearTimeout(r.pendLeave.get(uid));
      r.pendLeave.set(uid, setTimeout(() => { r.pendLeave.delete(uid); if (this.liveRooms.get(lid) === r && r.viewers.get(uid) === sid) this.leaveLive(lid, uid); }, 30e3));
    }
    for (const [h, v] of this.rbViewers) if (v.get(uid) === sid) this.rbLeave(h, uid);
    for (const c of [...this.calls.values()]) if (c.callerSocket === sid || c.liverSocket === sid) this.endCall(c.id, 'Koneksi terputus');
    if (set && set.size === 0) {
      this.presence.delete(uid);
      this.run('UPDATE users SET last_seen=? WHERE id=?', now(), uid);
      this.emitAll('presence', { id: uid, online: false });
    }
    this.emitAdmin('presence');
  }
  onEvent(sock, ev, d, ack) {
    const uid = sock.uid, sid = sock.id;
    const me = () => this.getUser(uid);
    switch (ev) {
      case 'dm:send': {
        const target = this.getUser(+d.to); const body = String(d.body || '').trim().slice(0, 1000);
        if (!target || !body || target.id === uid) return ack({ error: 'Pesan tidak valid' });
        if (target.role === 'channel') return ack({ error: 'Kanal video tidak bisa dichat' });
        const m = this.one('INSERT INTO messages(from_id,to_id,body,created_at) VALUES(?,?,?,?) RETURNING *', uid, target.id, body, now());
        this.emitUser(target.id, 'dm', m); this.emitUser(uid, 'dm', m);
        return ack({ message: m });
      }
      case 'dm:read': return this.run('UPDATE messages SET read=1 WHERE from_id=? AND to_id=?', +d.from, uid);
      case 'dm:typing': return this.emitUser(+d.to, 'dm:typing', { from: uid });
      case 'live:start': {
        if (sock.role !== 'liver') return ack({ error: 'Khusus liver' });
        if (this.busy.has(uid)) return ack({ error: 'Selesaikan video call dulu' });
        if (this.liveRooms.has(uid)) this.endLive(uid);
        const title = String(d.title || 'Live eksklusif').slice(0, 80), t0 = now();
        const histId = this.insert('INSERT INTO live_history(liver_id,title,started_at) VALUES(?,?,?)', uid, title, t0);
        this.liveRooms.set(uid, { liverId: uid, title, startedAt: t0, viewers: new Map(), liverSocket: sid, chatOff: !!d.chatOff, cams: new Map(), camReq: new Map(), histId, peak: 0, uniq: new Set() });
        const lu = me();
        for (const f of this.all('SELECT user_id FROM follows WHERE liver_id=?', uid)) this.emitUser(f.user_id, 'live:started', { liver: this.publicUser(lu), title: this.liveRooms.get(uid).title });
        this.emitAll('lives:changed'); this.emitAdmin('live');
        return ack({ ok: 1 });
      }
      case 'live:resume': {
        const r = this.liveRooms.get(uid);
        if (!r || sock.role !== 'liver') return ack({ error: 'Live sudah berakhir' });
        clearTimeout(r.lostTimer); r.lostTimer = null; r.liverSocket = sid; r.lostAt = 0;
        for (const vsid of r.viewers.values()) this.send(vsid, 'live:host-back', { liverId: uid });
        return ack({ ok: 1, sfu: !!r.sfu, viewers: this.vcount(r) });
      }
      case 'live:stop': { const r = this.liveRooms.get(uid); if (r && r.liverSocket === sid) this.endLive(uid); return; }
      case 'live:chatmode': {
        const r = this.liveRooms.get(uid); if (!r || r.liverSocket !== sid) return;
        r.chatOff = !!d.off; this.emitRoom(uid, 'live:chatmode', { liverId: uid, off: r.chatOff });
        return ack({ ok: 1, off: r.chatOff });
      }
      // ---- Cam-to-cam: penonton bayar token tambahan (tarif liver) untuk menyalakan kamera ke liver. Video penonton
      // hanya dikirim langsung ke liver (WebRTC P2P), tidak pernah ke penonton lain.
      case 'cam:request': {
        const liverId = +d.liverId, room = this.liveRooms.get(liverId), u = me(), liver = this.getUser(liverId);
        if (!room || room.viewers.get(uid) !== sid) return ack({ error: 'Kamu belum bergabung di live ini' });
        if (u.role !== 'visitor') return ack({ error: 'Khusus pengunjung' });
        if (!liver.cam_rate) return ack({ error: 'Liver belum membuka cam-to-cam' });
        if (room.cams.has(uid)) return ack({ error: 'Kamera kamu sudah tersambung' });
        if (!u.free_access && u.tokens < liver.cam_rate) return ack({ error: `Token tidak cukup. Cam-to-cam butuh ${liver.cam_rate} token/menit.`, needTokens: true });
        room.camReq.set(uid, sid);
        this.send(room.liverSocket, 'cam:request', { userId: uid, name: u.name, tier: this.tier(u), level: levelOf(u.xp), rate: liver.cam_rate });
        return ack({ ok: 1, rate: liver.cam_rate });
      }
      case 'cam:cancel': { const r = this.liveRooms.get(+d.liverId); if (r?.camReq.delete(uid)) this.send(r.liverSocket, 'cam:cancel', { userId: uid }); return; }
      case 'cam:answer': {
        const room = this.liveRooms.get(uid); if (!room || room.liverSocket !== sid) return;
        const vid = +d.userId, vsid = room.camReq.get(vid); room.camReq.delete(vid);
        if (!vsid || room.viewers.get(vid) !== vsid) return ack({ error: 'Penonton sudah keluar' });
        if (!d.accept) { this.send(vsid, 'cam:declined', { liverId: uid }); return ack({ ok: 1 }); }
        const liver = me(), rate = liver.cam_rate || 1, key = `cam:${uid}:${vid}`;
        const ok = this.startBilling(key, { kind: 'cam', payerId: vid, liverId: uid, rate, noFree: true,
          onStop: (reason) => this.camEnd(uid, vid, reason) });
        if (!ok) { this.send(vsid, 'cam:declined', { liverId: uid, reason: 'Token kamu tidak cukup untuk cam-to-cam' }); return ack({ error: 'Token penonton tidak cukup' }); }
        room.cams.set(vid, { sid: vsid, key });
        this.send(vsid, 'cam:accepted', { liverId: uid, liverSocket: sid, rate });
        return ack({ ok: 1, socketId: vsid });
      }
      case 'cam:stop': {
        const liverId = d.liverId ? +d.liverId : uid, vid = d.userId ? +d.userId : uid;
        if (uid !== liverId && uid !== vid) return;
        return this.camEnd(liverId, vid, uid === liverId ? 'Liver menutup kamera kamu' : '');
      }
      case 'cam:signal': {
        const target = this.sockets.get(d.to); if (!target) return;
        const ok = [...this.liveRooms.values()].some((r) => [...r.cams.entries()].some(([v, c]) => (c.sid === sid && r.liverSocket === d.to) || (r.liverSocket === sid && c.sid === d.to)));
        if (ok) this.send(d.to, 'cam:signal', { from: sid, data: d.data });
        return;
      }
      case 'live:join': {
        const liverId = +d.liverId; const room = this.liveRooms.get(liverId); const u = me();
        if (!room) return ack({ error: 'Live sudah berakhir' });
        if (u.id === liverId) return ack({ error: 'Ini live kamu sendiri' });
        if (d.resume && room.viewers.has(uid)) { // sambung ulang setelah jaringan putus: lanjutkan tanpa tagihan baru
          clearTimeout(room.pendLeave?.get(uid)); room.pendLeave?.delete(uid); room.viewers.set(uid, sid);
          const lv = this.getUser(liverId);
          return ack({ ok: 1, resumed: 1, title: room.title, liver: this.publicUser(lv), liverSocket: room.liverSocket, viewers: this.vcount(room), sfu: !!room.sfu, chat_off: !!room.chatOff });
        }
        if (room.viewers.has(uid)) { clearTimeout(room.pendLeave?.get(uid)); room.pendLeave?.delete(uid); this.leaveLive(liverId, uid); }
        const liver = this.getUser(liverId);
        room.viewers.set(uid, sid);
        if (u.role !== 'admin') {
          const ok = this.startBilling(`live:${liverId}:${uid}`, { kind: 'live', payerId: uid, liverId, rate: liver.live_rate,
            onStop: (reason) => this.leaveLive(liverId, uid, reason) });
          if (!ok) { room.viewers.delete(uid); return ack({ error: 'Token kamu tidak cukup. Beli token dulu ya.', needTokens: true }); }
        }
        const hidden = !!u.free_access;
        if (hidden) (room.hid || (room.hid = new Set())).add(uid);
        else { this.run('UPDATE users SET views=views+1 WHERE id=?', liverId); room.uniq.add(uid); }
        room.peak = Math.max(room.peak, this.vcount(room));
        this.send(room.liverSocket, 'live:viewer-joined', { socketId: sid, user: hidden ? { id: 0, name: 'Penonton' } : this.publicUser(u), sfu: !!room.sfu, quiet: hidden });
        this.emitRoom(liverId, 'live:count', { liverId, viewers: this.vcount(room) });
        this.emitAdmin('live');
        return ack({ ok: 1, title: room.title, liver: this.publicUser(liver), liverSocket: room.liverSocket, viewers: this.vcount(room), sfu: !!room.sfu, chat_off: !!room.chatOff });
      }
      case 'live:leave': { const r = this.liveRooms.get(+d.liverId); if (r && r.viewers.get(uid) === sid) this.leaveLive(+d.liverId, uid); return; }
      case 'live:chat': {
        const liverId = +d.liverId; const room = this.liveRooms.get(liverId); const body = String(d.body || '').trim().slice(0, 300);
        if (!room || !body) return;
        if (uid !== liverId && !room.viewers.has(uid)) return;
        if (room.chatOff && uid !== liverId) return ack({ error: 'Komentar sedang dimatikan oleh liver' });
        if (room.hid?.has(uid)) return ack({ error: 'Akun akses gratis menonton secara tersembunyi, jadi tidak bisa berkomentar' });
        const u = me();
        return this.emitRoom(liverId, 'live:chat', { liverId, from: { id: uid, name: u.name, role: u.role, tier: this.tier(u) }, body, at: now() });
      }
      case 'gift:send': return ack(this.sendGift(uid, sid, d));
      case 'rb:join': {
        const info = this.rbInfo(+d.hostId); if (!info) return ack({ error: 'Siaran ulang tidak aktif' });
        for (const [h] of this.rbViewers) if (h !== info.host.id) this.rbLeave(h, uid);
        for (const [tk, v] of this.tickets) if (v.sid === sid && v.rb) this.tickets.delete(tk);
        const v = this.rbViewers.get(info.host.id) || new Map(); v.set(uid, sid); this.rbViewers.set(info.host.id, v);
        info.playlist = info.playlist.map(({ key, ...c }) => { const t = randHex(16); this.tickets.set(t, { uid, sid, key, billKey: null, rb: 1, exp: now() + 12 * 3600e3 }); return { ...c, url: `/media/${encodeURIComponent(key)}?ticket=${t}` }; });
        info.viewers = v.size;
        this.rbEmit(info.host.id, 'rb:count', { hostId: info.host.id, viewers: v.size });
        return ack({ ok: 1, ...info });
      }
      case 'rb:leave': return this.rbLeave(+d.hostId, uid);
      case 'rb:chat': {
        const h = +d.hostId, body = String(d.body || '').trim().slice(0, 300);
        if (!body || this.rbViewers.get(h)?.get(uid) !== sid) return;
        const u = me();
        return this.rbEmit(h, 'rb:chat', { hostId: h, from: { id: uid, name: u.name, role: u.role, tier: this.tier(u) }, body, at: now() });
      }
      case 'sfu:publish': return void this.sfuPublish(uid, sid, d).then(ack, (e) => ack({ error: e.message }));
      case 'sfu:pull': return void this.sfuPull(uid, d).then(ack, (e) => ack({ error: e.message }));
      case 'sfu:answer': return void this.sfuAnswer(uid, d).then(ack, (e) => ack({ error: e.message }));
      case 'live:mesh': { // penonton gagal lewat SFU: minta liver kirim langsung (cadangan)
        const room = this.liveRooms.get(+d.liverId); if (!room || !room.viewers.has(uid)) return;
        return this.send(room.liverSocket, 'live:viewer-joined', { socketId: sid, user: this.publicUser(me()), sfu: false, quiet: true });
      }
      case 'live:heart': {
        const liverId = +d.liverId; const room = this.liveRooms.get(liverId);
        if (!room || (!room.viewers.has(uid) && uid !== liverId)) return;
        const t = now(); if (sock.lastHeart && t - sock.lastHeart < 300) return; sock.lastHeart = t;
        return this.emitRoom(liverId, 'live:heart', { liverId });
      }
      case 'call:request': {
        const liverId = +d.liverId; const liver = this.getUser(liverId); const u = me();
        if (!liver || liver.role !== 'liver') return ack({ error: 'Liver tidak ditemukan' });
        if (u.role !== 'visitor') return ack({ error: 'Video call hanya untuk pengunjung' });
        if (!this.presence.has(liverId)) return ack({ error: 'Liver sedang offline' });
        if (this.busy.has(liverId) || this.liveRooms.has(liverId)) return ack({ error: 'Liver sedang sibuk / live' });
        if (!u.free_access && this.freeLeft(u) <= 0 && u.tokens < liver.call_rate) return ack({ error: `Token tidak cukup. Butuh ${liver.call_rate} token/menit.`, needTokens: true });
        const id = randHex(8);
        this.calls.set(id, { id, callerId: uid, liverId, callerSocket: sid, liverSocket: null, state: 'ringing', startedAt: null });
        this.busy.add(liverId); this.busy.add(uid);
        this.emitUser(liverId, 'call:incoming', { callId: id, from: this.publicUser(u), rate: liver.call_rate });
        setTimeout(() => { const c = this.calls.get(id); if (c && c.state === 'ringing') this.endCall(id, 'Tidak dijawab'); }, 40e3);
        this.emitAll('lives:changed');
        return ack({ callId: id, liver: this.publicUser(liver) });
      }
      case 'call:accept': {
        const c = this.calls.get(d.callId);
        if (!c || c.liverId !== uid || c.state !== 'ringing') return ack({ error: 'Panggilan sudah berakhir' });
        c.liverSocket = sid; c.state = 'active'; c.startedAt = now();
        for (const other of this.presence.get(uid) || []) if (other !== sid) this.send(other, 'call:ended', { callId: c.id, reason: 'Dijawab di perangkat lain' });
        const ok = this.startBilling(`call:${c.id}`, { kind: 'call', payerId: c.callerId, liverId: uid, rate: me().call_rate, onStop: (reason) => this.endCall(c.id, reason) });
        if (!ok) { this.endCall(c.id, 'Token penelepon tidak cukup'); return ack({ error: 'Token penelepon tidak cukup' }); }
        this.send(c.callerSocket, 'call:accepted', { callId: c.id, liverSocket: sid });
        this.emitAdmin('call');
        return ack({ ok: 1, callerSocket: c.callerSocket, caller: this.publicUser(this.getUser(c.callerId)) });
      }
      case 'call:reject': { const c = this.calls.get(d.callId); if (c && c.liverId === uid) this.endCall(c.id, 'Panggilan ditolak'); return; }
      case 'call:end': { const c = this.calls.get(d.callId); if (c && (c.liverId === uid || c.callerId === uid)) this.endCall(c.id, 'Panggilan selesai'); return; }
      case 'rec:start': {
        const c = this.one("SELECT c.*, m.key FROM clips c JOIN media m ON m.id=c.media_id AND m.status='ready' WHERE c.id=?", +d.clipId);
        if (!c || (!c.published && sock.role !== 'admin')) return ack({ error: 'Video tidak ditemukan' });
        this.stopRec(uid);
        const t = randHex(16); let billKey = null; let usingFree = false;
        const owner = c.liver_id ? this.getUser(c.liver_id) : null;
        const freeHost = !!(owner && owner.role === 'channel' && owner.free_watch);
        const liverRec = !!(owner && owner.role === 'liver');
        const PREVIEW = 30;
        if (sock.role === 'visitor' && liverRec) {
          const rate = c.rate || owner.live_rate || Math.max(1, this.num('rec_rate'));
          billKey = `rec:${uid}`;
          this.startBilling(billKey, { kind: 'rec', payerId: uid, liverId: owner.id, rate, graceMs: PREVIEW * 1000, noFree: true,
            onStop: (reason) => { this.tickets.delete(t); this.send(sid, 'rec:stop', { reason, needTokens: true }); } });
          this.tickets.set(t, { uid, sid, key: c.key, billKey });
          this.run('UPDATE clips SET views=views+1 WHERE id=?', c.id);
          return ack({ ok: 1, url: `/media/${encodeURIComponent(c.key)}?ticket=${t}`, start_s: c.start_s, end_s: c.end_s, title: c.title, kind: c.kind,
            liver: this.publicUser(owner), free_left: 0, using_free: false, preview_s: PREVIEW, free_host: false, rate });
        }
        if (sock.role === 'visitor' && !freeHost) {
          usingFree = this.recFreeLeft(me()) > 0;
          billKey = `rec:${uid}`;
          const ok = this.startBilling(billKey, { kind: 'rec', payerId: uid, liverId: owner && owner.role === 'liver' ? owner.id : 0, rate: c.rate || Math.max(1, this.num('rec_rate')),
            onStop: (reason) => { this.tickets.delete(t); this.send(sid, 'rec:stop', { reason, needTokens: true }); } });
          if (!ok) return ack({ error: `Menit gratis video hari ini habis. Lanjut nonton butuh ${c.rate || this.num('rec_rate')} token/menit.`, needTokens: true });
        }
        this.tickets.set(t, { uid, sid, key: c.key, billKey });
        this.run('UPDATE clips SET views=views+1 WHERE id=?', c.id);
        const u = me();
        return ack({ ok: 1, url: `/media/${encodeURIComponent(c.key)}?ticket=${t}`, start_s: c.start_s, end_s: c.end_s, title: c.title, kind: c.kind,
          liver: c.liver_id ? this.publicUser(this.getUser(c.liver_id)) : { name: 'JVC' }, free_left: sock.role === 'visitor' ? this.recFreeLeft(u) : null, using_free: usingFree, free_host: freeHost, rate: freeHost ? 0 : c.rate || Math.max(1, this.num('rec_rate')) });
      }
      case 'rec:stop': return this.stopRec(uid);
      case 'rtc:signal': {
        const target = this.sockets.get(d.to); if (!target) return;
        const tu = target.uid;
        const related = [...this.calls.values()].some((c) => (c.callerId === uid && c.liverId === tu) || (c.liverId === uid && c.callerId === tu))
          || this.liveRooms.get(uid)?.viewers.has(tu) || this.liveRooms.get(tu)?.viewers.has(uid);
        if (related) this.send(target.id, 'rtc:signal', { from: sid, data: d.data });
        return;
      }
    }
  }
}
