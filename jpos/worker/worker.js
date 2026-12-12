import { MSCHEMA, buyerRoutes, shopRoutes, shipCfg } from './market.js';
import { SSCHEMA, SALTER, logAct, heartbeat, adminActivity } from './social.js';
import { MSCH2, mitraRoutes } from './mitra.js';
import { HSCHEMA, payHook, hqStore, hqAdmin, leadPost, trailStmt, trailGet, pruneTrail, pruneVisits, tunnelPost, tunnelRedirect, apkPublic, apkPubOf, apkChunkGet, apkDlCount, siteOf, siteHit, appHit, adminPulse, webPublic, mediaPublic, webExport, trkIssue, trkOff, trkLoc, ghApkHit, GH_APK_URL, jdataHit, JDATA_APK_URL, dlLead, dlAdmin, projPost } from './hq.js';
import { RSCHEMA, RALTER, rptCfg, cleanCfg, dayRange, buildDaily, sendOut, cronDaily, notifNewAR, dueNotify, dueCronCheck, notifRetryRun } from './lapor.js';
import { TGSCHEMA, tgHook, tgLinkCode, tgSetWebhook } from './tg.js';
import { ASCHEMA, agentAdmin, agentCron } from './agent.js';
import { CSSCHEMA, csAdmin } from './cs.js';
import { LSCHEMA, LALTER, lifePublic, lifeHook, lifeAdmin, lifeCron, lifeTg, lifeApp, hubIntake, lifeGuide, lifeTgStart } from './life.js';
import { GSCHEMA, GALTER, tgGrow, growAdmin, growCron, candAdmin, botDesc } from './growth.js';
import { LEXSCHEMA, lexAdmin } from './lex.js';
import { VSCHEMA, vidPublic } from './vid.js';
import { gemAdmin } from './gem.js';
const TRYSCHEMA = ['CREATE TABLE IF NOT EXISTS web_try(id INTEGER PRIMARY KEY AUTOINCREMENT,t INTEGER,app TEXT,how TEXT,src TEXT,dv TEXT,inch TEXT,ip TEXT)'];
import { aiJudge, ruleScore } from './agent.js';
import { backupDaily, backupList, backupGet, backupPreReset } from './backup.js';
// J-POS API v4 — Cloudflare Worker + D1 (SQLite)
// Multi-tenant: 1 toko = 1 tenant. Data bisnis = LOG KEJADIAN (tabel ev) yang diputar ulang tiap perangkat (offline-first).
// v4: peran owner/admin/akuntan/kasir/sales, masa aktif toko (trial 30 hari + perpanjangan oleh Head Admin),
//     kredensial Head Admin dari hash (tanpa secret wajib), kunci token dibuat otomatis di D1.
const E = new TextEncoder(), D = new TextDecoder();
const b64 = (buf) => btoa(String.fromCharCode(...new Uint8Array(buf))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const ub64 = (s) => Uint8Array.from(atob(s.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));
async function hmac(secret, data) {
  const k = await crypto.subtle.importKey('raw', E.encode(secret), { name: 'HMAC', hash: 'SHA-256' }, false, ['sign']);
  return b64(await crypto.subtle.sign('HMAC', k, E.encode(data)));
}
const same = async (a, c) => (await hmac('cmp', String(a))) === (await hmac('cmp', String(c))); // banding waktu-konstan
async function pbkdf2(pass, salt, it) {
  const k = await crypto.subtle.importKey('raw', E.encode(pass), 'PBKDF2', false, ['deriveBits']);
  return b64(await crypto.subtle.deriveBits({ name: 'PBKDF2', hash: 'SHA-256', salt: E.encode(salt), iterations: it }, k, 256));
}
const hp = (pin, sid, name) => pbkdf2(String(pin), sid + ':' + name.toLowerCase(), 20000);
const PIN = /^\d{4,8}$/, SID = /^[a-z0-9]{6,20}$/, NO = /^[A-Za-z0-9_-]{3,40}$/, NAME = /^[\p{L}\p{N} ._-]{2,40}$/u;
const ROLES = ['owner', 'admin', 'akuntan', 'kasir', 'spg', 'sales', 'kanvas', 'dropping', 'barista', 'pelayan'];
// kunci tema aplikasi yang valid (harus sama dengan THEMES di public/js/dash.js) — dipakai Head Admin utk tema layar login/registrasi semua pengguna
const UI_THEMES = ['modern', 'klasik', 'robot', 'minimalis', 'mewah', 'ceria', 'alam', 'cafe', 'cahaya'];
const KINDS = new Set(['sale', 'pay', 'retur', 'stk', 'apay', 'opn', 'exp', 'cap', 'jm', 'pu', 'cu', 'set', 'in', 'out', 'visit', 'loc', 'vout', 'sup', 'po', 'rcv', 'dlv', 'kas', 'sec', 'face', 'bst', 'tgt', 'shf', 'shs', 'tsk', 'kvl', 'kvb', 'kvr', 'gji', 'preq', 'bdl', 'rst', 'rstSel']);
// ---- Hak akses: tiap kejadian butuh salah satu FITUR; fitur ditentukan paket toko (Head Admin) & matrix peran (Owner) ----
const ALWAYS = 'dash set';
const DEFPERM = {
  admin: 'dash pos his hisAll prod prodEdit outlet onl ana lap keu abs absAll chat retur set beli tgt tgtAll tgtSet shiftSet kiosMap dnet kanvas gps meja',
  akuntan: 'dash his hisAll ana lap keu jur abs absAll chat set kas tgt tgtAll kiosMap',
  kasir: 'dash pos his prod abs chat set tgt kiosMap',
  sales: 'dash pos his prod outlet ana abs chat set cek retur tgt kiosMap',
  dropping: 'dash kirim cek terima abs chat set retur kiosMap',
  spg: 'dash pos his prod abs chat set tgt kiosMap',
  kanvas: 'dash pos his prod outlet ana abs chat set cek retur terima tgt kiosMap kanvas',
  barista: 'dash pos his prod abs chat set onl tgt meja',
  pelayan: 'dash pos his meja abs chat set onl tgt',
};
const PKG0 = {
  // STANDAR · KIOS: toko kecil / kios — kasir, stok, outlet, absen, retur, buku kas, laporan dasar
  biasa: { n: 'Standar · Kios', max: 3, pr: 25000, f: 'dash pos his prod prodEdit outlet abs chat set usr retur kas lap xls backup shiftSet gaji kiosMap dnet meja' },
  // MEDIUM · GROSIR: toko grosir yang sudah punya sales — + keuangan, pembelian, toko online, hak akses, sales lapangan (check-in, analisa, dropping), target, peta kios
  standar: { n: 'Medium · Grosir', max: 15, pr: 50000, f: 'dash pos his hisAll prod prodEdit outlet abs absAll chat set usr retur lap keu kas beli xls onl backup perm ana cek kirim terima tgt tgtAll tgtSet shiftSet kiosMap dnet kanvas gaji gps meja' },
  // HIGH · DISTRIBUTOR / TRADER: semua fitur — + jurnal akuntansi, absen anti-curang (selfie & wajah), audit lapangan
  high: { n: 'High · Distributor', max: 100, pr: 100000, f: 'dash pos his hisAll prod prodEdit outlet abs absAll chat set usr retur lap keu kas beli xls onl backup perm ana jur kirim cek terima anti aud tgt tgtAll tgtSet shiftSet kiosMap dnet kanvas gaji gps meja tg' },
};
const ALLF = [...new Set(Object.values(PKG0).flatMap((x) => x.f.split(' ')).concat('terima'))];
const KNEED = { sale: ['pos'], pay: ['pos', 'keu', 'terima'], retur: ['retur'], stk: ['prodEdit', 'beli'], apay: ['keu', 'beli'], opn: ['prodEdit', 'keu'], exp: ['jur', 'keu'], jm: ['jur'], pu: ['prodEdit'], cu: ['outlet', 'meja'], visit: ['outlet', 'cek'], vout: ['cek'], sup: ['beli'], po: ['beli'], rcv: ['beli'], dlv: ['kirim'], kas: ['kas'], sec: null, face: null, bst: ['prodEdit'], tgt: ['tgtSet'], shf: ['pos'], shs: ['shiftSet'], tsk: null, kvl: ['kanvas'], kvb: ['kanvas'], kvr: ['kanvas'], gji: null, in: null, out: null, loc: null, cap: 'owner', set: 'owner', preq: ['outlet', 'cek'], bdl: ['prodEdit'], cred: ['outlet'], rst: 'owner', rstSel: 'owner' };
const pkgAll = () => { let o = null; try { o = CFG && CFG.pkg_feat ? JSON.parse(CFG.pkg_feat) : null; } catch (e) { } const r = {}; for (const t of Object.keys(PKG0)) { const ov = o && o[t] && o[t].v >= 31 ? o[t] : null; r[t] = { ...PKG0[t], ...(ov || {}) }; if (ov && !(ov.v >= 37) && t != 'biasa') r[t].f += ' kanvas'; if (ov && !(ov.v >= 38)) r[t].f += ' gaji'; if (ov && !(ov.v >= 39) && t != 'biasa') r[t].f += ' gps'; if (ov && !(ov.v >= 40) && t == 'biasa') r[t].f += ' kiosMap dnet'; if (ov && !(ov.v >= 40) && t == 'standar') r[t].f += ' dnet'; if (ov && !(ov.v >= 41) && t == 'high') r[t].f += ' tg'; } return r; }; // paket disusun ulang di v31 (Standar·Kios / Medium·Grosir / High·Distributor): setelan lama diganti default baru
// fitur baru per versi: ikut aktif di paket & peran yang sudah disesuaikan sebelumnya
const NEWF = [[25, 'tgt tgtAll tgtSet'], [30, 'shiftSet']], NEWR = [[25, { admin: 'tgt tgtAll tgtSet', akuntan: 'tgt tgtAll', kasir: 'tgt', sales: 'tgt' }], [30, { admin: 'shiftSet' }], [31, { admin: 'kiosMap', sales: 'kiosMap' }], [32, { admin: 'dnet' }], [37, { admin: 'kanvas' }], [39, { admin: 'gps' }], [40, { admin: 'dnet' }], [41, { akuntan: 'kiosMap', kasir: 'prod kiosMap', sales: 'prod', dropping: 'kiosMap', spg: 'kiosMap', kanvas: 'prod' }], [89, { admin: 'meja' }]];
const newRole = (ov, role) => NEWR.filter(([vv]) => !(ov._v >= vv)).map(([, m]) => m[role] || '').join(' ');
const pkgOf = (tier) => { const a = pkgAll(); return a[tier] || a.high; };
const permObj = (s) => { try { const o = s.perm ? JSON.parse(s.perm) : null; return o && typeof o == 'object' ? o : {}; } catch (e) { return {}; } };
function featsOf(s, role) {
  const pf = new Set((pkgOf(s.tier).f + ' ' + ALWAYS).split(' ').filter(Boolean));
  if (role == 'owner') return [...pf];
  const ov = permObj(s), rf = (typeof ov[role] == 'string' ? ov[role] + ' ' + newRole(ov, role) : DEFPERM[role] || '').split(' ').filter(Boolean);
  return rf.filter((f) => pf.has(f));
}
function kindOk(feats, role, k) { const n = KNEED[k]; if (n === undefined) return false; if (n === null) return true; if (n == 'owner') return role == 'owner'; return n.some((f) => feats.includes(f)); }
const DAY = 864e5;

// Tabel dibuat otomatis saat server pertama kali dipakai (tidak perlu menjalankan schema.sql manual).
const SCHEMA = [
  "CREATE TABLE IF NOT EXISTS stores(id TEXT PRIMARY KEY,name TEXT NOT NULL,owner TEXT,email TEXT UNIQUE,phone TEXT,status TEXT DEFAULT 'active',created INTEGER,exp INTEGER,plan TEXT DEFAULT 'trial',note TEXT)",
  'CREATE TABLE IF NOT EXISTS staff(store_id TEXT NOT NULL,name TEXT COLLATE NOCASE,role TEXT NOT NULL,pin_hash TEXT NOT NULL,created INTEGER,PRIMARY KEY(store_id,name))',
  'CREATE TABLE IF NOT EXISTS ev(seq INTEGER PRIMARY KEY AUTOINCREMENT,store_id TEXT NOT NULL,no TEXT NOT NULL,k TEXT NOT NULL,t INTEGER,tot INTEGER DEFAULT 0,data TEXT NOT NULL,UNIQUE(store_id,no))',
  'CREATE INDEX IF NOT EXISTS ev_store ON ev(store_id,seq)', 'CREATE INDEX IF NOT EXISTS ev_time ON ev(t)',
  'CREATE TABLE IF NOT EXISTS chat(seq INTEGER PRIMARY KEY AUTOINCREMENT,room TEXT NOT NULL,sid TEXT,sn TEXT,un TEXT,tx TEXT NOT NULL,t INTEGER)', 'CREATE INDEX IF NOT EXISTS chat_room ON chat(room,seq)',
  'CREATE TABLE IF NOT EXISTS rl(k TEXT NOT NULL,t INTEGER NOT NULL)', 'CREATE INDEX IF NOT EXISTS rl_k ON rl(k,t)',
  'CREATE TABLE IF NOT EXISTS cfg(k TEXT PRIMARY KEY,v TEXT)',
  'CREATE TABLE IF NOT EXISTS geocache(k TEXT PRIMARY KEY,addr TEXT NOT NULL,t INTEGER)',
];
// Catatan: JANGAN menyimpan Promise di variabel global — Promise milik request yang sudah selesai tidak akan pernah
// selesai di request lain ("promise was created by a request that has since ended"). Simpan flag boolean saja;
// kalau dua request bersamaan sama-sama menjalankan skema, aman karena semua perintah memakai IF NOT EXISTS.
let READY = false;
async function ready(env) {
  if (READY) return;
  await (async () => {
    await env.DB.batch([...SCHEMA, ...MSCHEMA, ...SSCHEMA, ...RSCHEMA, ...MSCH2, ...HSCHEMA, ...TGSCHEMA, ...ASCHEMA, ...CSSCHEMA, ...LSCHEMA, ...GSCHEMA, ...LEXSCHEMA, ...TRYSCHEMA, ...VSCHEMA].map((q) => env.DB.prepare(q)));
    for (const c of [...SALTER, ...RALTER, ...LALTER, ...GALTER]) { try { await env.DB.prepare('ALTER TABLE ' + c).run(); } catch (e) { } }
    for (const c of ['phone TEXT', 'exp INTEGER', "plan TEXT DEFAULT 'trial'", 'note TEXT', "tier TEXT DEFAULT 'high'", 'perm TEXT', 'ref_by TEXT']) { try { await env.DB.prepare('ALTER TABLE stores ADD COLUMN ' + c).run(); } catch (e) { } }
    for (const c of ['sess TEXT']) { try { await env.DB.prepare('ALTER TABLE staff ADD COLUMN ' + c).run(); } catch (e) { } }
  })();
  READY = true;
}

let CFG = null, CFGT = 0;
async function cfgAll(env) {
  if (CFG && Date.now() - CFGT < 15000) return CFG;
  const r = await env.DB.prepare('SELECT k,v FROM cfg').all(); CFG = {}; for (const x of r.results) CFG[x.k] = x.v; CFGT = Date.now(); return CFG;
}
async function cfgSet(env, k, v) { await env.DB.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind(k, String(v)).run(); CFG = null; }
async function secret(env) {
  if (env.SECRET) return env.SECRET;
  const c = await cfgAll(env); if (c.secret) return c.secret;
  const s = b64(crypto.getRandomValues(new Uint8Array(32)));
  await env.DB.prepare('INSERT OR IGNORE INTO cfg(k,v) VALUES(?,?)').bind('secret', s).run(); CFG = null;
  return (await cfgAll(env)).secret;
}
async function sign(env, payload) { const b = b64(E.encode(JSON.stringify(payload))); return b + '.' + (await hmac(await secret(env), b)); }
// peran yang lokasinya dilacak GPS (sales/kanvas/dropping): login baru di perangkat lain otomatis mencabut sesi lama,
// supaya 1 akun tidak pernah terpantau dari 2 titik GPS berbeda sekaligus (merusak jejak/riwayat perjalanan)
const SINGLESESS = ['sales', 'kanvas', 'dropping'];
async function issueSess(env, sid, name, role) {
  if (!SINGLESESS.includes(role)) return null;
  const ssn = b64(crypto.getRandomValues(new Uint8Array(12)));
  await env.DB.prepare('UPDATE staff SET sess=? WHERE store_id=? AND name=?').bind(ssn, sid, name).run();
  return ssn;
}
async function verify(env, token) {
  const [b, s] = String(token || '').split('.');
  if (!b || !s || s !== (await hmac(await secret(env), b))) return null;
  try { const p = JSON.parse(D.decode(ub64(b))); return p.exp > Date.now() ? p : null; } catch { return null; }
}
async function adminOk(env, user, pass) {
  const c = await cfgAll(env), U = c.admin_user || env.ADMIN_USER || 'headadmin', H = c.admin_hash || env.ADMIN_PASS_HASH;
  if (!(await same(String(user || '').toLowerCase(), U.toLowerCase()))) return false;
  if (H) { const [, it, salt, h] = H.split('$'); return same(await pbkdf2(String(pass || ''), salt, +it), h); }
  return !!env.ADMIN_PASS && same(pass || '', env.ADMIN_PASS);
}
async function limited(env, key, max, win) {
  const now = Date.now();
  if (Math.random() < 0.02) await env.DB.prepare('DELETE FROM rl WHERE t<?').bind(now - 36e5).run();
  const r = await env.DB.prepare('SELECT COUNT(*) c FROM rl WHERE k=? AND t>?').bind(key, now - win).first();
  if (r.c >= max) return true;
  await env.DB.prepare('INSERT INTO rl(k,t) VALUES(?,?)').bind(key, now).run();
  return false;
}
// Reverse-geocoding (alamat dari koordinat) lewat server, bukan langsung dari HP karyawan ke Nominatim —
// supaya patuh kebijakan Nominatim (wajib User-Agent jelas + caching, tidak boleh dipanggil massal dari banyak app
// dengan User-Agent generik) dan tidak mudah diblokir mereka. Hasil dicache 180 hari di D1 (titik yang sama = gratis).
async function geoReverse(env, u, ip, J, limited) {
  const lat = parseFloat(u.searchParams.get('lat')), lng = parseFloat(u.searchParams.get('lng'));
  if (!Number.isFinite(lat) || !Number.isFinite(lng) || Math.abs(lat) > 90 || Math.abs(lng) > 180) return J({ e: 'Koordinat tidak valid' }, 400);
  if (await limited(env, 'geo:' + ip, 30, 60000)) return J({ e: 'Terlalu banyak permintaan peta, coba lagi sebentar' }, 429);
  const key = lat.toFixed(4) + ',' + lng.toFixed(4);
  try {
    const row = await env.DB.prepare('SELECT addr,t FROM geocache WHERE k=?').bind(key).first();
    if (row && Date.now() - row.t < 180 * DAY) return J({ addr: row.addr, cache: 1 });
  } catch (e) { }
  let addr = '';
  try {
    const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=id&lat=${lat}&lon=${lng}`, { headers: { 'User-Agent': 'J-POS-App/1 (aplikasi kasir offline-first; +https://jpos.id)' }, signal: AbortSignal.timeout ? AbortSignal.timeout(10000) : undefined });
    if (r.ok) {
      const j = await r.json(), a = j.address || {};
      addr = [a.road, a.house_number, a.neighbourhood || a.hamlet, a.village || a.suburb, a.city_district, a.city || a.town || a.county].filter(Boolean).join(', ') || (j.display_name || '').split(',').slice(0, 4).join(',');
    }
  } catch (e) { }
  if (addr) { try { await env.DB.prepare('INSERT INTO geocache(k,addr,t) VALUES(?,?,?) ON CONFLICT(k) DO UPDATE SET addr=excluded.addr,t=excluded.t').bind(key, addr, Date.now()).run(); } catch (e) { } }
  return J({ addr });
}
const expired = (s) => !!s.exp && s.exp < Date.now();
const stInfo = (s) => { const pk = pkgOf(s.tier); return { exp: s.exp || 0, plan: s.plan || 'trial', status: s.status, sn: s.sn || s.name, tier: s.tier || 'high', tn: pk.n, pf: pk.f + ' ' + ALWAYS, lim: pk.max, pm: permObj(s) }; };

export default {
  async fetch(req, env, ctx) {
    const u = new URL(req.url), p = u.pathname, M = req.method, ip = req.headers.get('CF-Connecting-IP') || 'x';
    if (p == '/ota.json') { const r = await env.ASSETS.fetch(req), h = new Headers(r.headers); h.set('Access-Control-Allow-Origin', '*'); h.set('Cache-Control', 'no-store'); return new Response(r.body, { status: r.status, headers: h }); } // manifest pembaruan otomatis aplikasi Android
    if (p == '/termux') { try { await ready(env); return await tunnelRedirect(env, await cfgAll(env), req); } catch (e) { return Response.redirect(new URL('/promo/', req.url).href, 302); } } // link tetap → server Termux (bila aktif)
    { const m = p.match(/^\/(?:p|w|web|promo)(?:\/([a-z0-9]{1,12}))?\/?$/); if (m && (m[1] || p != '/promo/')) return Response.redirect(new URL('/promo/' + (m[1] ? '?src=' + m[1] : ''), req.url).href, 302); } // link pendek: /p  /p/wa  /p/fb …
    if (p == '/gh' || p == '/apk' || p == '/dl') { try { await ready(env); ghApkHit(env, ip, limited).catch(() => { }); } catch (e) { } return Response.redirect(GH_APK_URL, 302); } // link APK langsung terlacak (dipakai di flyer / caption FB-marketplace, di luar website promo)
    if (p == '/jdata') { try { await ready(env); jdataHit(env, ip, limited).catch(() => { }); } catch (e) { } return Response.redirect(JDATA_APK_URL, 302); } // APK J-DATA Report (terlacak)
    { const g = p.match(/^\/google([a-f0-9]{16})\.html$/); if (g) { try { await ready(env); if (siteOf(await cfgAll(env)).gsv == g[1]) return new Response('google-site-verification: google' + g[1] + '.html', { headers: { 'Content-Type': 'text/html; charset=utf-8' } }); } catch (e) { } return new Response('Not found', { status: 404 }); } } // verifikasi Google Search Console
    // root "/" → halaman promo HomeTech. Pakai redirect 302 biasa (satu arah saja, TIDAK ada rute lain yang
    // redirect balik dari /promo/ ke "/") — supaya tidak terulang redirect loop seperti percobaan sebelumnya
    // (waktu itu "/" langsung me-render isi /promo/index.html lewat ASSETS.fetch, dan ternyata Cloudflare
    // sendiri me-redirect /promo/index.html → /promo/, yang lalu dipantulkan lagi ke "/" oleh kode lama → loop).
    // Aplikasi Capacitor aman: WebView-nya jalan dari origin lokal https://localhost, tidak pernah membuka
    // root domain production secara langsung.
    if (p == '/') return Response.redirect(new URL('/promo/', req.url).href, 302);
    // html_handling="none" (dimatikan sengaja supaya ?m=... pada /index.html tidak terpotong oleh
    // redirect otomatis Cloudflare) juga mematikan auto-index Cloudflare untuk folder (mis. /promo/
    // dulunya otomatis me-render /promo/index.html, sekarang jadi 404). Jadi di sini kita tangani
    // sendiri: URL yang berakhiran "/" diarahkan secara eksplisit ke index.html di folder itu.
    if (!p.startsWith('/api/')) {
      if (p.endsWith('/')) { const u2 = new URL(req.url); u2.pathname = p + 'index.html'; return env.ASSETS.fetch(new Request(u2, req)); }
      return env.ASSETS.fetch(req);
    }
    const cors = { 'Access-Control-Allow-Origin': env.ORIGIN || '*', 'Access-Control-Allow-Headers': 'Authorization,Content-Type', 'Access-Control-Allow-Methods': 'GET,POST,PUT,PATCH,DELETE,OPTIONS' };
    const J = (o, s = 200) => new Response(JSON.stringify(o), { status: s, headers: { ...cors, 'Content-Type': 'application/json', 'Cache-Control': 'no-store' } });
    if (M == 'OPTIONS') return new Response(null, { headers: cors });
    let b = {};
    if ((M == 'POST' || M == 'PUT' || M == 'PATCH') && p != '/api/pay/hook' && !p.startsWith('/api/wa/hook/') && p != '/api/admin/apk/chunk' && p != '/api/admin/media/chunk') { try { b = await req.json(); } catch { } }
    const bearer = (req.headers.get('Authorization') || '').slice(7);
    try {
      if (!env.DB) return J({ e: 'Database D1 belum terhubung ke Worker (binding DB)' }, 500);
      await ready(env); await cfgAll(env);
      // ---------- publik ----------
      if (p == '/api/pay/hook' && M == 'POST') return payHook(env, req, u, J, await cfgAll(env)); // konfirmasi transfer otomatis (layanan cek mutasi)
      if (p == '/api/tunnel' && M == 'POST') return tunnelPost(env, b, ip, J, await cfgAll(env), cfgSet, limited);
      if (p == '/api/site' && M == 'GET') { const C = await cfgAll(env); return J({ ...siteOf(C), apk: apkPubOf(C) }); } // isi & pengaturan website promo
      if (p == '/api/site/hit' && M == 'POST') return siteHit(env, ip, J, limited, b, req);
      if (p == '/api/app/hit' && M == 'POST') return appHit(env, ip, J, limited); // aplikasi dibuka tapi belum login — dipantau Head Admin
      if (p == '/api/apk' && M == 'GET') return apkPublic(await cfgAll(env), J);
      if (p == '/api/apk/chunk' && M == 'GET') return apkChunkGet(env, u, ip, J, await cfgAll(env), limited);
      if (p == '/api/apk/dl' && M == 'POST') return apkDlCount(env, ip, J, limited);
      if (p == '/api/dl/lead' && M == 'POST') return dlLead(env, b, ip, J, limited, await cfgAll(env)); // pengunduh APK mengisi nama & WA (HomeTech)
      if (p == '/api/pesan' && M == 'POST') return leadPost(env, b, ip, J, await cfgAll(env), pkgAll, limited); // pemesanan dari website promo
      if (p == '/api/hs/vid' || p == '/api/hs/vscript' || p == '/api/hs/tts') { const r = await vidPublic({ env, p, M, b, ip, J, limited, C: await cfgAll(env) }); if (r) return r; }
      if (p == '/api/hs/try' && M == 'POST') { if (await limited(env, 'try:' + ip, 30, 36e5)) return J({ ok: 1 }); const c = (v, n) => String(v || '').slice(0, n); await env.DB.prepare('INSERT INTO web_try(t,app,how,src,dv,inch,ip) VALUES(?,?,?,?,?,?,?)').bind(Date.now(), c(b.app, 12), c(b.how, 12), c(b.src, 30), c(b.dv, 10), c(b.inch, 6), c(ip, 45)).run(); return J({ ok: 1 }); }
      if (p.startsWith('/api/hs/')) { const r = await lifePublic({ env, p, M, b, u, ip, J, limited, pkgAll, C: await cfgAll(env), origin: u.origin }); if (r) return r; } // wizard daftar/perpanjang website HomeTech
      if ((p == '/api/hub/users' || p == '/api/hub/event') && M == 'POST') return hubIntake(env, req, p, b, J, await cfgAll(env)); // aplikasi HomeTech lain kirim data pengguna
      if (p.startsWith('/api/wa/hook/') && M == 'POST') return lifeHook(env, req, p, J, await cfgAll(env), pkgAll); // WA masuk (Fonnte) → AI follow-up
      if (p == '/api/projek' && M == 'POST') return projPost(env, b, ip, J, limited, await cfgAll(env)); // permintaan projek custom (app/web/bot) dari website HomeTech
      if (p.startsWith('/api/chat/') || p == '/api/ulasan') { const r = await webPublic({ env, p, M, b, u, ip, J, limited, pkgAll, C: await cfgAll(env), origin: u.origin }); if (r) return r; }
      if (p == '/api/media' || p == '/api/media/chunk') { const r = await mediaPublic({ env, p, M, u, ip, J, limited }); if (r) return r; }
      if (p == '/api/tunnel/export' && M == 'GET') return webExport(env, u, ip, J, await cfgAll(env), limited);
      if (p == '/api/trk/loc' && M == 'POST') return trkLoc(env, b, bearer, ip, J, (tk) => verify(env, tk), limited); // titik lokasi dari pelacak HP (token khusus)
      if (p == '/api/geo/reverse' && M == 'GET') return geoReverse(env, u, ip, J, limited); // alamat dari koordinat (dicache di D1), dipakai saat tambah outlet
      if (p == '/api/tg/hook' && M == 'POST') { // webhook bot BERSAMA (Head Admin) — dipakai toko tanpa bot sendiri
        const C0 = await cfgAll(env); const sec = req.headers.get('X-Telegram-Bot-Api-Secret-Token');
        if (C0.tg_sec && sec !== C0.tg_sec) return J({ ok: 1 }); // token rahasia tidak cocok → diabaikan diam-diam
        try { if (await tgGrow({ env, C: C0, b, cfgSet, origin: u.origin, limited, aiJudge, guide: lifeGuide, startLead: (o) => lifeTgStart(env, o) })) return J({ ok: 1 }); } catch (e) { console.error('tgGrow', e && e.message); } // grup Telegram → calon pembeli
        try { if (await lifeTg(env, C0, pkgAll, b)) return J({ ok: 1 }); } catch (e) { console.error('lifeTg', e && e.message); } // balasan pelanggan yang sedang dipandu AI
        return tgHook(env, b, C0.tg_tok, J);
      }
      if (p.startsWith('/api/tg/hook/') && M == 'POST') { // webhook bot SENDIRI milik 1 toko (High · Distributor)
        const sid2 = p.slice('/api/tg/hook/'.length);
        const s2 = sid2 && (await env.DB.prepare('SELECT rpt FROM stores WHERE id=?').bind(sid2).first());
        if (!s2) return J({ ok: 1 });
        let rc2 = {}; try { rc2 = s2.rpt ? JSON.parse(s2.rpt) : {}; } catch (e) { }
        const sec2 = req.headers.get('X-Telegram-Bot-Api-Secret-Token');
        if (rc2.tg_sec && sec2 !== rc2.tg_sec) return J({ ok: 1 });
        return tgHook(env, b, rc2.tg_tok, J);
      }
      if (p == '/api/ping') return J({ ok: 1, v: 5, ai: !!env.AI });
      if (p == '/api/time') return J({ t: Date.now() });
      if (p == '/api/info') { const c = await cfgAll(env); const pk = pkgAll(), pkg = {}; for (const t of Object.keys(pk)) pkg[t] = { n: pk[t].n, max: pk[t].max, f: pk[t].f, pr: pk[t].pr }; return J({ wa: c.wa || '', price: c.price || '', trial: +(c.trial_days || 30), app: c.app_name || 'J-POS', pkg, ts: c.ts_secret ? (c.ts_site || '') : '', th: UI_THEMES.includes(c.login_theme) ? c.login_theme : '' }); } // ts: site key Turnstile (publik), hanya dikirim bila server punya secret key (anti-bot aktif); th: tema layar login/registrasi yang diatur Head Admin, berlaku utk semua pengguna sebelum login
      if (p == '/api/register' && M == 'POST') {
        if (await limited(env, 'reg:' + ip, 20, 36e5)) return J({ e: 'Terlalu banyak pendaftaran, coba lagi nanti' }, 429);
        const id = String(b.id || ''), store = String(b.store || '').trim().slice(0, 60), owner = String(b.owner || '').trim();
        const email = String(b.email || '').trim().toLowerCase(), pin = String(b.pin || ''), phone = String(b.phone || '').replace(/[^\d+]/g, '').slice(0, 20);
        if (!SID.test(id) || !store || !NAME.test(owner) || (email && !/^\S+@\S+\.\S+$/.test(email)) || !PIN.test(pin)) return J({ e: 'Data tidak valid (nama pemilik, email, atau PIN 4-8 angka)' }, 400);
        const c = await cfgAll(env), now = Date.now(), exp = now + (+(c.trial_days || 30)) * DAY, tier = ['biasa', 'standar', 'high'].includes(b.tier) ? b.tier : c.trial_tier || 'high';
        // referral: kode toko pengundang = kode toko pengundang itu sendiri. Divalidasi otomatis (toko harus benar-benar ada,
        // tidak boleh mengundang diri sendiri) — begitu valid, langsung tercatat tanpa perlu Head Admin menyetujui manual.
        const refCode = String(b.ref || '').trim().toLowerCase();
        const ref = refCode && refCode != id && SID.test(refCode) ? await env.DB.prepare('SELECT id FROM stores WHERE id=?').bind(refCode).first() : null;
        try {
          const st = [
            env.DB.prepare("INSERT INTO stores(id,name,owner,email,phone,created,exp,plan,tier,ref_by) VALUES(?,?,?,?,?,?,?,'trial',?,?)").bind(id, store, owner, email || null, phone, now, exp, tier, ref ? ref.id : null),
            env.DB.prepare('INSERT INTO staff(store_id,name,role,pin_hash,created) VALUES(?,?,?,?,?)').bind(id, owner, 'owner', await hp(pin, id, owner), now),
          ];
          if (ref) st.push(env.DB.prepare('INSERT INTO referrals(store_id,new_store_id,new_name,t) VALUES(?,?,?,?)').bind(ref.id, id, store, now));
          await env.DB.batch(st);
        } catch { return J({ e: 'Email atau kode toko sudah terdaftar' }, 409); }
        await logAct(env, 'staff', owner, owner, id, 'daftar toko baru' + (ref ? ' (referral dari ' + ref.id + ')' : ''), store);
        return J({ token: await sign(env, { sid: id, name: owner, exp: now + 30 * DAY }), role: 'owner', name: owner, sn: store, exp, plan: 'trial', status: 'active', ...stInfo({ exp, plan: 'trial', status: 'active', name: store, tier }) });
      }
      if (p == '/api/login' && M == 'POST') {
        const id = String(b.id || '').toLowerCase(), name = String(b.name || '').trim();
        if ((await limited(env, 'login:' + ip, 40, 6e5)) || (await limited(env, 'login:' + id + ':' + name.toLowerCase(), 8, 6e5))) return J({ e: 'Terlalu banyak percobaan, coba lagi 10 menit' }, 429);
        const r = await env.DB.prepare('SELECT st.name,st.role,st.pin_hash,s.status,s.name sn,s.exp,s.plan,s.tier,s.perm FROM staff st JOIN stores s ON s.id=st.store_id WHERE st.store_id=? AND st.name=?').bind(id, name).first();
        if (!r || !(await same(r.pin_hash, await hp(b.pin || '', id, r.name)))) return J({ e: 'Kode toko, nama, atau PIN salah' }, 401);
        if (r.status != 'active') return J({ e: 'Toko disuspend oleh pemilik aplikasi' }, 403);
        await logAct(env, 'staff', r.name, r.name, id, 'login ' + r.role, null);
        const ssn = await issueSess(env, id, r.name, r.role);
        return J({ token: await sign(env, { sid: id, name: r.name, exp: Date.now() + 30 * DAY, ...(ssn ? { ssn } : {}) }), role: r.role, name: r.name, ...stInfo(r) });
      }

      // ---------- kehadiran (siapa sedang online) ----------
      if (p == '/api/hb' && M == 'POST') {
        const tk = await verify(env, bearer); if (!tk) return J({ ok: 0 });
        let who;
        if (tk.role == 'buyer') { const r = await env.DB.prepare('SELECT name FROM buyers WHERE id=?').bind(tk.bid).first(); if (!r) return J({ ok: 0 }); who = { k: 'b' + tk.bid, typ: 'buyer', name: r.name, role: 'pembeli' }; }
        else if (tk.role == 'super') who = { k: 'hq', typ: 'admin', name: 'Head Admin', role: 'head admin' };
        else if (tk.sid) { const r = await env.DB.prepare('SELECT role FROM staff WHERE store_id=? AND name=?').bind(tk.sid, tk.name).first(); if (!r) return J({ ok: 0 }); who = { k: 's:' + tk.sid + ':' + tk.name.toLowerCase(), typ: 'staff', name: tk.name, sid: tk.sid, role: r.role }; }
        else return J({ ok: 0 });
        await heartbeat(env, who, b.page, (req.headers.get('User-Agent') || '').replace(/^.*\((.*?)\).*$/, '$1'));
        return J({ ok: 1 });
      }

      // ---------- pasar online: pembeli ----------
      if (p.startsWith('/api/b/')) return await buyerRoutes({ env, p, M, b, u, J, ip, bearer, limited, cfgAll, same, sign: (o) => sign(env, o), verify: (tk) => verify(env, tk), pbk: (pin, salt) => pbkdf2(pin, salt, 20000) });

      // ---------- Head Admin (pemilik aplikasi) ----------
      if (p == '/api/admin/login' && M == 'POST') {
        if (await limited(env, 'adm:' + ip, 8, 9e5)) return J({ e: 'Terlalu banyak percobaan, coba lagi 15 menit' }, 429);
        if (!(await adminOk(env, b.user, b.pass))) return J({ e: 'Username atau password salah' }, 401);
        await logAct(env, 'admin', 'hq', 'Head Admin', null, 'login head admin', ip);
        return J({ token: await sign(env, { role: 'super', exp: Date.now() + 30 * DAY }) });
      }
      if (p.startsWith('/api/admin/')) {
        const a = await verify(env, bearer);
        if (!a || a.role != 'super') return J({ e: 'Unauthorized' }, 401);
        if (p == '/api/admin/activity' && M == 'GET') return J(await adminActivity(env, u));
        if (p == '/api/admin/pulse' && M == 'GET') return adminPulse(env, J);
        if (p == '/api/admin/dl' && M == 'GET') return dlAdmin(env, J);
        // backup harian tiap toko ke R2 (lihat backup.js) — daftar & unduh manual (jaring pengaman bencana, bukan restore otomatis)
        if (p == '/api/admin/backup' && M == 'GET') { const sid = String(u.searchParams.get('sid') || ''); if (!sid) return J({ e: 'sid wajib diisi' }, 400); return J({ list: await backupList(env, sid) }); }
        if (p == '/api/admin/backup/dl' && M == 'GET') {
          const sid = String(u.searchParams.get('sid') || ''), day = String(u.searchParams.get('day') || '');
          const obj = await backupGet(env, sid, day); if (!obj) return J({ e: 'Backup tidak ditemukan' }, 404);
          return new Response(obj.body, { headers: { 'Content-Type': 'application/json', 'Content-Disposition': `attachment; filename="${sid}-${day}.json"` } });
        }
        if (p == '/api/admin/backup/run' && M == 'POST') return J(await backupDaily(env, Date.now())); // jalankan manual (tombol "Backup sekarang")
        if (p == '/api/admin/stores' && M == 'GET') {
          const r = await env.DB.prepare(`SELECT s.id,s.name,s.owner,s.email,s.phone,s.status,s.created,s.exp,s.plan,s.tier,s.note,s.ref_by,
              (SELECT COUNT(*) FROM staff WHERE store_id=s.id) users, COALESCE(e.n,0) tx, COALESCE(e.o,0) omzet, COALESCE(e.n30,0) tx30, COALESCE(e.o30,0) om30, e.last,
              sn.t snt, json_extract(sn.data,'$.sv') sv, json_extract(sn.data,'$.nsku') nsku, json_extract(sn.data,'$.qty') qty, json_extract(sn.data,'$.nlow') nlow, json_extract(sn.data,'$.ar') ar, json_extract(sn.data,'$.od') od,
              json_extract(sn.data,'$.ap') ap, json_extract(sn.data,'$.lm') lm, json_extract(sn.data,'$.om') om, json_extract(sn.data,'$.kas') kas, json_extract(sn.data,'$.bank') bank, COALESCE(sh.open,0) shop_open
            FROM stores s LEFT JOIN (SELECT store_id,SUM(CASE WHEN k='sale' THEN 1 ELSE 0 END) n,SUM(tot) o,SUM(CASE WHEN k='sale' AND t>?1 THEN 1 ELSE 0 END) n30,SUM(CASE WHEN t>?1 THEN tot ELSE 0 END) o30,MAX(t) last FROM ev GROUP BY store_id) e ON e.store_id=s.id
            LEFT JOIN snap sn ON sn.store_id=s.id
            LEFT JOIN shop sh ON sh.store_id=s.id
            ORDER BY s.created DESC LIMIT 2000`).bind(Date.now() - 30 * DAY).all();
          return J({ stores: r.results, now: Date.now() });
        }
        if (p == '/api/admin/stats' && M == 'GET') {
          const tz = (+u.searchParams.get('tz') || 0) * 60, now = Date.now(), since = now - 14 * DAY, m30 = now - 30 * DAY;
          const [tt, dd, ns, top, tier] = await Promise.all([
            env.DB.prepare(`SELECT (SELECT COUNT(*) FROM stores) stores,(SELECT COUNT(*) FROM stores WHERE status='active') active,(SELECT COUNT(*) FROM staff) users,
              (SELECT COUNT(*) FROM stores WHERE exp<?1) expired,(SELECT COUNT(*) FROM stores WHERE exp>=?1 AND exp<?2) soon,(SELECT COUNT(*) FROM stores WHERE plan='trial' AND exp>=?1) trial,
              (SELECT COUNT(*) FROM stores WHERE plan!='trial' AND exp>=?1) paid,
              COALESCE((SELECT SUM(tot) FROM ev),0) omzet,(SELECT COUNT(*) FROM ev WHERE k='sale') tx,
              (SELECT COUNT(*) FROM buyers) buyers,(SELECT COUNT(*) FROM orders) orders,COALESCE((SELECT SUM(tot) FROM orders WHERE status='selesai'),0) gmv,(SELECT COUNT(*) FROM shop WHERE open=1) shops,
              (SELECT COUNT(*) FROM inv WHERE status='tunggu') invWait,COALESCE((SELECT SUM(amount) FROM inv WHERE status='tunggu'),0) invWaitAmt`).bind(now, now + 7 * DAY).first(),
            env.DB.prepare(`SELECT strftime('%Y-%m-%d',(t/1000)+?,'unixepoch') d,SUM(tot) v FROM ev WHERE k IN('sale','retur') AND t>? GROUP BY d ORDER BY d`).bind(tz, since).all(),
            env.DB.prepare(`SELECT strftime('%Y-%m-%d',(created/1000)+?,'unixepoch') d,COUNT(*) v FROM stores WHERE created>? GROUP BY d ORDER BY d`).bind(tz, since).all(),
            env.DB.prepare(`SELECT s.id,s.name,s.tier,SUM(e.tot) v FROM ev e JOIN stores s ON s.id=e.store_id WHERE e.t>? GROUP BY e.store_id ORDER BY v DESC LIMIT 15`).bind(m30).all(),
            env.DB.prepare(`SELECT COALESCE(tier,'high') tier,COUNT(*) n FROM stores WHERE status='active' GROUP BY tier`).all(), // distribusi paket toko aktif (biasa/standar/high)
          ]);
          return J({ totals: tt, daily: dd.results, signups: ns.results, top: top.results, tier: tier.results });
        }
        // daftar pesanan pasar online (toko ↔ pembeli) lintas semua toko — buat pengawasan Head Admin (lihat/telusuri saja,
        // status pesanan diubah oleh toko/pembeli sendiri lewat aksi mereka masing-masing, bukan oleh Head Admin)
        if (p == '/api/admin/orders' && M == 'GET') {
          const st = String(u.searchParams.get('st') || ''), q = String(u.searchParams.get('q') || '').trim().slice(0, 60);
          let sql = `SELECT o.id,o.store_id,s.name sname,o.buyer_id,b.name bn,b.phone bp,o.tot,o.status,o.pay,o.method,o.t,o.upd
            FROM orders o LEFT JOIN stores s ON s.id=o.store_id LEFT JOIN buyers b ON b.id=o.buyer_id WHERE 1=1`;
          const args = [];
          if (st) { sql += ' AND o.status=?'; args.push(st); }
          if (q) { sql += ' AND (s.name LIKE ? OR b.name LIKE ? OR o.store_id LIKE ?)'; args.push('%' + q + '%', '%' + q + '%', '%' + q + '%'); }
          sql += ' ORDER BY o.id DESC LIMIT 200';
          const r = await env.DB.prepare(sql).bind(...args).all();
          return J({ list: r.results });
        }
        if (p == '/api/admin/cfg') {
          if (M == 'PUT') {
            if (b.wa != null) await cfgSet(env, 'wa', String(b.wa).replace(/[^\d]/g, '').slice(0, 20));
            if (b.price != null) await cfgSet(env, 'price', String(b.price).slice(0, 300));
            if (b.trial_days != null) await cfgSet(env, 'trial_days', Math.max(1, Math.min(365, Math.round(+b.trial_days) || 30)));
            if (b.pkg_reset) await cfgSet(env, 'pkg_feat', '');
            if (b.pkg && typeof b.pkg == 'object') { const cur = pkgAll(), o = {}; for (const t of Object.keys(PKG0)) { const x = b.pkg[t] || {}; o[t] = { n: String(x.n || cur[t].n).slice(0, 20), max: Math.max(1, Math.min(9999, Math.round(+x.max) || cur[t].max)), pr: Math.max(0, Math.round(+x.pr) || 0) || cur[t].pr || 0, f: String(x.f != null ? x.f : cur[t].f).split(' ').filter((f) => ALLF.includes(f)).join(' '), v: 41 }; } await cfgSet(env, 'pkg_feat', JSON.stringify(o)); }
            if (['biasa', 'standar', 'high'].includes(b.trial_tier)) await cfgSet(env, 'trial_tier', b.trial_tier);
            // tema layar login/registrasi (sebelum ada yang login) utk SEMUA pengguna J-POS di semua HP — '' = kembali ke bawaan (Safir & Emas)
            if (b.login_theme != null) await cfgSet(env, 'login_theme', UI_THEMES.includes(b.login_theme) ? b.login_theme : '');
            // gerbang laporan otomatis: token Fonnte (WhatsApp) & API key Resend (email). Kosongkan '-' untuk menghapus.
            for (const k of ['wa_tok', 'mail_key', 'mail_from']) if (b[k] != null && String(b[k]).trim() !== '') await cfgSet(env, k, String(b[k]).trim() == '-' ? '' : String(b[k]).trim().slice(0, 200));
            // Turnstile (anti-bot form publik: pemesanan & unduh APK) — site key boleh publik, secret key dipakai server utk verifikasi. Kosongkan '-' utk menghapus/matikan.
            for (const k of ['ts_site', 'ts_secret']) if (b[k] != null && String(b[k]).trim() !== '') await cfgSet(env, k, String(b[k]).trim() == '-' ? '' : String(b[k]).trim().slice(0, 200));
            for (const k of ['ship_base', 'ship_per_m', 'ship_road', 'ship_min', 'ship_max_km', 'ship_round']) if (b[k] != null && Number.isFinite(+b[k]) && +b[k] >= 0) await cfgSet(env, k, +b[k]);
            // bot Telegram (notifikasi piutang/utang/laporan): token dari @BotFather. Webhook didaftarkan otomatis ke Telegram saat disimpan.
            if (b.tg_tok != null && String(b.tg_tok).trim() !== '') {
              const tok = String(b.tg_tok).trim();
              if (tok == '-') { await cfgSet(env, 'tg_tok', ''); await cfgSet(env, 'tg_bot', ''); }
              else {
                try {
                  const me = await (await fetch(`https://api.telegram.org/bot${tok}/getMe`)).json();
                  if (!me.ok) return J({ e: 'Token bot Telegram tidak valid: ' + (me.description || '') }, 400);
                  let sec = (await cfgAll(env)).tg_sec; if (!sec) { sec = b64(crypto.getRandomValues(new Uint8Array(24))); await cfgSet(env, 'tg_sec', sec); }
                  // pakai PUBLIC_API_ORIGIN (env var tetap) kalau ada, bukan req.url — req.url bisa membawa host internal/preview yg tidak bisa di-resolve DNS publik oleh Telegram.
                  const hookUrl = new URL('/api/tg/hook', env.PUBLIC_API_ORIGIN || req.url).href;
                  const hook = await tgSetWebhook(tok, hookUrl, sec);
                  if (!hook.ok) return J({ e: 'Gagal mendaftarkan webhook Telegram: ' + (hook.e || '') + ' (url: ' + hookUrl + ')' }, 400);
                  await cfgSet(env, 'tg_tok', tok); await cfgSet(env, 'tg_bot', me.result.username);
                } catch (e) { return J({ e: 'Gagal menghubungi Telegram: ' + String(e.message || e).slice(0, 150) }, 400); }
              }
            }
          }
          const c = await cfgAll(env); return J({ wa: c.wa || '', price: c.price || '', trial_days: +(c.trial_days || 30), user: c.admin_user || env.ADMIN_USER || 'headadmin', ship: shipCfg(c), pkg: pkgAll(), allf: ALLF, trial_tier: c.trial_tier || 'high', gw: { wa: !!c.wa_tok, mail: !!c.mail_key, from: c.mail_from || '', tg: !!c.tg_tok, tgBot: c.tg_bot || '' }, tsSite: c.ts_site || '', tsOn: !!c.ts_secret, loginTheme: UI_THEMES.includes(c.login_theme) ? c.login_theme : '' });
        }
        if (p == '/api/admin/password' && M == 'POST') {
          const c = await cfgAll(env);
          if (!(await adminOk(env, c.admin_user || env.ADMIN_USER || 'headadmin', b.old))) return J({ e: 'Password lama salah' }, 400);
          const nu = String(b.user || '').trim().toLowerCase(), np = String(b.pass || '');
          if (nu && !/^[a-z0-9._-]{3,30}$/.test(nu)) return J({ e: 'Username 3-30 huruf kecil/angka' }, 400);
          if (np.length < 10) return J({ e: 'Password baru minimal 10 karakter' }, 400);
          const salt = b64(crypto.getRandomValues(new Uint8Array(12)));
          await cfgSet(env, 'admin_hash', `pbkdf2$100000$${salt}$${await pbkdf2(np, salt, 100000)}`);
          if (nu) await cfgSet(env, 'admin_user', nu);
          return J({ ok: 1 });
        }
        let m = p.match(/^\/api\/admin\/stores\/([a-z0-9]+)(?:\/(staff|resetpin))?$/);
        if (m) {
          const id = m[1];
          if (!m[2] && M == 'PATCH') {
            const s = await env.DB.prepare('SELECT exp FROM stores WHERE id=?').bind(id).first();
            if (!s) return J({ e: 'Toko tidak ditemukan' }, 404);
            const st = [];
            if (['active', 'suspended'].includes(b.status)) st.push(env.DB.prepare('UPDATE stores SET status=? WHERE id=?').bind(b.status, id));
            if (b.add_days != null) { const d = Math.round(+b.add_days) || 0; st.push(env.DB.prepare('UPDATE stores SET exp=? WHERE id=?').bind(Math.max(Date.now(), s.exp || 0) + d * DAY, id)); }
            else if (b.exp != null && Number.isFinite(+b.exp)) st.push(env.DB.prepare('UPDATE stores SET exp=? WHERE id=?').bind(Math.round(+b.exp), id));
            if (b.plan != null) st.push(env.DB.prepare('UPDATE stores SET plan=? WHERE id=?').bind(String(b.plan).slice(0, 30) || 'trial', id));
            if (['biasa', 'standar', 'high'].includes(b.tier)) st.push(env.DB.prepare('UPDATE stores SET tier=? WHERE id=?').bind(b.tier, id));
            if (b.note != null) st.push(env.DB.prepare('UPDATE stores SET note=? WHERE id=?').bind(String(b.note).slice(0, 300), id));
            if (st.length) await env.DB.batch(st);
            return J({ ok: 1, store: await env.DB.prepare('SELECT id,status,exp,plan,tier,note FROM stores WHERE id=?').bind(id).first() });
          }
          if (!m[2] && M == 'DELETE') {
            await env.DB.batch([env.DB.prepare('DELETE FROM ev WHERE store_id=?').bind(id), env.DB.prepare('DELETE FROM staff WHERE store_id=?').bind(id), env.DB.prepare('DELETE FROM chat WHERE sid=?').bind(id), env.DB.prepare('DELETE FROM stores WHERE id=?').bind(id)]);
            return J({ ok: 1 });
          }
          if (m[2] == 'staff' && M == 'GET') return J({ staff: (await env.DB.prepare('SELECT name,role,created FROM staff WHERE store_id=? ORDER BY created').bind(id).all()).results });
          if (m[2] == 'resetpin' && M == 'POST') {
            if (!PIN.test(String(b.pin || ''))) return J({ e: 'PIN 4-8 angka' }, 400);
            const s = b.name ? await env.DB.prepare('SELECT name FROM staff WHERE store_id=? AND name=?').bind(id, String(b.name)).first()
              : await env.DB.prepare("SELECT name FROM staff WHERE store_id=? AND role='owner' ORDER BY created LIMIT 1").bind(id).first();
            if (!s) return J({ e: 'Pengguna tidak ditemukan' }, 404);
            await env.DB.prepare('UPDATE staff SET pin_hash=? WHERE store_id=? AND name=?').bind(await hp(b.pin, id, s.name), id, s.name).run();
            return J({ ok: 1, name: s.name });
          }
        }
        { const hr = await hqAdmin({ env, p, M, b, J, C: await cfgAll(env), cfgSet, origin: u.origin, u, req }); if (hr) return hr; }
        { const ax = { env, p, M, b, J, C: await cfgAll(env), cfgSet, origin: u.origin, u, req, pkgAll }; const hr = (await agentAdmin(ax)) || (await csAdmin(ax)) || (await lifeAdmin(ax)) || (await growAdmin(ax)) || (await candAdmin(ax, ruleScore)) || (await lexAdmin(ax)) || (await gemAdmin(ax)); if (hr) return hr; }
        if (p == '/api/admin/announce' && M == 'POST') {
          const tx = String(b.text || '').trim().slice(0, 500);
          if (!tx) return J({ e: 'Pesan kosong' }, 400);
          await env.DB.prepare('INSERT INTO chat(room,sid,sn,un,tx,t) VALUES(?,?,?,?,?,?)').bind('net', 'hq', 'Pemilik Aplikasi', 'Head Admin', tx, Date.now()).run();
          return J({ ok: 1 });
        }
        return J({ e: 'Not found' }, 404);
      }

      // ---------- terautentikasi (staf toko) ----------
      const t = await verify(env, bearer);
      if (!t || !t.sid) return J({ e: 'Unauthorized' }, 401);
      const me = await env.DB.prepare('SELECT s.status,s.name sn,s.exp,s.plan,s.tier,s.perm,st.role,st.sess FROM stores s JOIN staff st ON st.store_id=s.id AND st.name=? WHERE s.id=?').bind(t.name, t.sid).first();
      if (!me) return J({ e: 'Akun tidak ditemukan' }, 401);
      if (me.status != 'active') return J({ e: 'Toko disuspend oleh pemilik aplikasi' }, 403);
      // 1 akun = 1 perangkat untuk peran yang GPS-nya dilacak (sales/kanvas/dropping) — login baru di HP lain mencabut sesi ini
      if (SINGLESESS.includes(me.role) && me.sess && t.ssn !== me.sess) return J({ e: 'Akun ini baru saja login di perangkat lain. Keluar lalu masuk ulang.', dupSess: 1 }, 401);
      const sid = t.sid, uname = t.name, role = me.role, EXP = expired(me);
      const RO = () => J({ e: 'Masa aktif toko habis. Hubungi pemilik aplikasi untuk perpanjangan.', expired: 1, ...stInfo(me) }, 402);

      if (p == '/api/me') return J({ sid, name: uname, role, ...stInfo(me) });
      if (p == '/api/trail' && M == 'GET') { if ((role != 'owner' && role != 'admin') || !featsOf(me, role).includes('gps')) return J({ e: 'Riwayat perjalanan hanya untuk pemilik / admin (paket Medium ke atas)' }, 403); return trailGet(env, sid, u, J); }
      if (p == '/api/trk/issue' && M == 'POST') return trkIssue({ env, sid, uname, role, J, sign: (o) => sign(env, o) });
      if (p == '/api/trk/off') return trkOff({ env, p, M, b, sid, role, J });
      { const hr = await hqStore({ env, p, M, b, J, sid, uname, role, C: await cfgAll(env), pkgAll, sname: me.sn, limited, stInfo }); if (hr) return hr; } // perpanjangan, aktivasi lisensi & komplain (tetap jalan walau masa aktif habis)

      // ---------- baca foto produk pakai AI → isi nama/kategori/merek/satuan otomatis (perlu ANTHROPIC_API_KEY) ----------
      if (p == '/api/prod/scan' && M == 'POST') {
        if (EXP) return RO();
        if (!featsOf(me, role).includes('prodEdit')) return J({ e: 'Tidak punya hak mengubah produk' }, 403);
        if (!env.ANTHROPIC_API_KEY) return J({ e: 'Fitur baca foto belum diaktifkan pemilik aplikasi (API key belum diatur di Cloudflare)' }, 501);
        if (await limited(env, 'scan:' + sid, 20, 36e5)) return J({ e: 'Terlalu banyak foto discan, coba lagi beberapa menit lagi' }, 429);
        const mm = /^data:([^;]+);base64,(.+)$/.exec(String(b.image || ''));
        if (!mm) return J({ e: 'Foto tidak valid' }, 400);
        const mediaType = mm[1], data = mm[2];
        if (!/^image\/(jpeg|png|webp)$/.test(mediaType) || data.length > 2000000) return J({ e: 'Foto tidak didukung atau terlalu besar' }, 400);
        try {
          const ar = await fetch('https://api.anthropic.com/v1/messages', {
            method: 'POST',
            headers: { 'x-api-key': env.ANTHROPIC_API_KEY, 'anthropic-version': '2023-06-01', 'content-type': 'application/json' },
            body: JSON.stringify({
              model: env.ANTHROPIC_VISION_MODEL || 'claude-haiku-5-5',
              max_tokens: 400,
              system: 'Kamu membantu kasir Indonesia mengisi data produk dari foto kemasan/produk. Balas HANYA satu baris JSON valid, tanpa penjelasan, markdown, atau teks lain apa pun. Format persis: {"n":"nama produk lengkap termasuk ukuran/varian jika terlihat di kemasan, mis. Indomie Goreng 85g","c":"kategori singkat seperti Minuman, Makanan, Kebersihan, Rokok, dll","b":"merek/brand jika terlihat, kosongkan jika tidak yakin","u":"satuan jika terlihat seperti pcs/dus/renteng/botol/sachet, kosongkan jika tidak yakin"}. Jika foto bukan produk atau tulisan tidak terbaca, balas {"n":"","c":"","b":"","u":""}.',
              messages: [{ role: 'user', content: [{ type: 'image', source: { type: 'base64', media_type: mediaType, data } }, { type: 'text', text: 'Baca foto produk ini dan isi JSON sesuai instruksi.' }] }],
            }),
          });
          if (!ar.ok) { console.error('prod/scan api', ar.status, (await ar.text().catch(() => '')).slice(0, 300)); return J({ e: 'Gagal membaca foto (server AI bermasalah), coba lagi' }, 502); }
          const aj = await ar.json();
          const txt = String((aj.content && aj.content[0] && aj.content[0].text) || '').trim().replace(/^```(json)?\s*|```$/g, '');
          let out; try { out = JSON.parse(txt); } catch (e) { return J({ e: 'Hasil baca foto tidak terbaca, coba foto ulang lebih jelas & dekat' }, 502); }
          return J({ n: String(out.n || '').slice(0, 80), c: String(out.c || '').slice(0, 40), b: String(out.b || '').slice(0, 40), u: String(out.u || '').slice(0, 20) });
        } catch (e) { console.error('prod/scan', e && e.message); return J({ e: 'Gagal menghubungi layanan baca foto' }, 502); }
      }

      // ---------- toko belanja ke grosir / distributor lain (akun pembeli milik toko) ----------
      if (p == '/api/beli-online' && M == 'POST') {
        if (role != 'owner' && role != 'admin') return J({ e: 'Hanya pemilik / admin yang bisa order atas nama toko' }, 403);
        const st = await env.DB.prepare('SELECT s.name,sh.lat,sh.lng,sh.addr FROM stores s LEFT JOIN shop sh ON sh.store_id=s.id WHERE s.id=?').bind(sid).first();
        const okl = (a, c) => Math.abs(+a) <= 90 && Math.abs(+c) <= 180 && !(Math.abs(+a) < 0.01 && Math.abs(+c) < 0.01);
        const la = okl(b.lat, b.lng) ? +b.lat : st.lat, ln = okl(b.lat, b.lng) ? +b.lng : st.lng;
        let by = await env.DB.prepare('SELECT * FROM buyers WHERE sid=?').bind(sid).first();
        if (!by) { await env.DB.prepare("INSERT INTO buyers(phone,name,pin_hash,addr,lat,lng,created,kind,kname,kvis,sid) VALUES(?,?,?,?,?,?,?,'toko',?,0,?)").bind('S-' + sid, st.name, '-', String(b.addr || st.addr || '').slice(0, 200), la ?? null, ln ?? null, Date.now(), st.name, sid).run(); by = await env.DB.prepare('SELECT * FROM buyers WHERE sid=?').bind(sid).first(); }
        else await env.DB.prepare('UPDATE buyers SET name=?,kname=?,lat=COALESCE(?,lat),lng=COALESCE(?,lng) WHERE id=?').bind(st.name, st.name, la ?? null, ln ?? null, by.id).run();
        return J({ token: await sign(env, { bid: by.id, role: 'buyer', exp: Date.now() + 30 * DAY }), me: { id: by.id, phone: by.phone, name: st.name, addr: by.addr, lat: la ?? by.lat, lng: ln ?? by.lng, kind: 'toko', kname: st.name, sid } });
      }
      { const mr = await mitraRoutes({ env, p, M, b, J, sid, uname, role, feats: featsOf(me, role), limited }); if (mr) return mr; }
      // ---------- peta kios terdaftar (kios yang mengizinkan tampil) untuk ditawari produk ----------
      if (p == '/api/kios' && M == 'GET') {
        if (!featsOf(me, role).includes('kiosMap')) return J({ e: 'Butuh hak akses Peta Kios (atur di menu Hak Akses)' }, 403);
        const la = +u.searchParams.get('lat'), ln = +u.searchParams.get('lng'), rk = Math.max(1, Math.min(100, +u.searchParams.get('r') || 25));
        if (!(Math.abs(la) <= 90 && Math.abs(ln) <= 180) || (Math.abs(la) < 0.01 && Math.abs(ln) < 0.01)) return J({ e: 'Titik lokasi tidak valid' }, 400);
        const d = rk / 111, rows = (await env.DB.prepare("SELECT id,name,kname,phone,addr,lat,lng,created FROM buyers WHERE kind='kios' AND kvis=1 AND status='active' AND lat BETWEEN ? AND ? AND lng BETWEEN ? AND ? LIMIT 2000").bind(la - d, la + d, ln - d / Math.max(0.2, Math.cos(la * Math.PI / 180)), ln + d / Math.max(0.2, Math.cos(la * Math.PI / 180))).all()).results;
        const R0 = Math.PI / 180, hv = (a, b, c, e) => { const x = (c - a) * R0, y = (e - b) * R0, h = Math.sin(x / 2) ** 2 + Math.cos(a * R0) * Math.cos(c * R0) * Math.sin(y / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
        const mine = new Set((await env.DB.prepare('SELECT DISTINCT buyer_id b FROM orders WHERE store_id=?').bind(sid).all()).results.map((x) => x.b));
        const out = rows.map((x) => ({ ...x, dist: Math.round(hv(la, ln, x.lat, x.lng)), ord: mine.has(x.id) ? 1 : 0 })).filter((x) => x.dist <= rk * 1000).sort((a, b) => a.dist - b.dist).slice(0, 500);
        // visibilitas bertingkat jaringan mitra: distributor(high) lihat grosir+kios; grosir(standar) lihat distributor+kios; kios(biasa) hanya lihat grosir
        const SEEMAP = { high: ['standar', 'biasa'], standar: ['high', 'biasa'], biasa: ['standar'] }, canSee = SEEMAP[me.tier] || [];
        const sh = (await env.DB.prepare("SELECT s.id,s.name,s.tier,sh.lat,sh.lng,sh.addr,sh.wa phone FROM stores s JOIN shop sh ON sh.store_id=s.id WHERE s.status='active' AND s.id<>? AND sh.lat BETWEEN ? AND ? AND sh.lng BETWEEN ? AND ? LIMIT 1000").bind(sid, la - d, la + d, ln - d / Math.max(0.2, Math.cos(la * Math.PI / 180)), ln + d / Math.max(0.2, Math.cos(la * Math.PI / 180))).all()).results.map((x) => ({ ...x, dist: Math.round(hv(la, ln, x.lat, x.lng)) })).filter((x) => x.lat != null && x.dist <= rk * 1000 && canSee.includes(x.tier)).sort((a, b) => a.dist - b.dist).slice(0, 300);
        return J({ kios: out, total: out.length, shops: sh });
      }

      // ---------- laporan otomatis ke WA & email pemilik ----------
      if (p.startsWith('/api/rpt') || p == '/api/snap' || p == '/api/notif/due') {
        const srow = await env.DB.prepare('SELECT id,name,rpt FROM stores WHERE id=?').bind(sid).first(), rc = rptCfg(srow), C = await cfgAll(env);
        if (p == '/api/snap' && M == 'POST') { const d = JSON.stringify(b.d || {}); if (d.length > 30000) return J({ e: 'terlalu besar' }, 400); await env.DB.prepare('INSERT INTO snap(store_id,t,data) VALUES(?,?,?) ON CONFLICT(store_id) DO UPDATE SET t=excluded.t,data=excluded.data').bind(sid, Date.now(), d).run(); return J({ ok: 1 }); }
        const gw = { wa: !!(rc.tok || C.wa_tok), mail: !!C.mail_key, tg: !!(rc.tg_tok || C.tg_tok) };
        if (p == '/api/rpt' && M == 'GET') return J({ cfg: role == 'owner' ? { ...rc, tok: rc.tok ? '••••' + rc.tok.slice(-4) : '', tg_tok: rc.tg_tok ? '••••' + rc.tg_tok.slice(-4) : '', tg_sec: undefined } : { close: !!rc.close, has: !!((rc.wa || []).length || (rc.em || []).length || (rc.tg || []).length) }, gw, wa: (rc.wa || [])[0] || '', tgN: (rc.tg || []).length, ownBot: rc.tg_bot || '' });
        if (p == '/api/rpt/push' && M == 'POST') { // closing kasir & laporan manual dari aplikasi
          if (!rc.close && b.kind == 'closing') return J({ ok: 0, off: 1 });
          if (await limited(env, 'rpt:' + sid, 40, 864e5)) return J({ e: 'Batas kirim laporan hari ini tercapai' }, 429);
          const tx = String(b.text || '').slice(0, 6000); if (!tx) return J({ e: 'kosong' }, 400);
          return J({ ok: 1, res: await sendOut(env, C, rc, tx, String(b.subject || 'Laporan ' + srow.name).slice(0, 150)), gw });
        }
        if (p == '/api/notif/due' && M == 'POST') { if (!['owner', 'admin'].includes(role)) return J({ e: 'Khusus pemilik/admin' }, 403); return dueNotify(env, C, sid, srow.name, b, J); }
        if (role != 'owner') return J({ e: 'Khusus pemilik' }, 403);
        if (p == '/api/rpt' && M == 'PUT') {
          const o = cleanCfg(b); if (b.tok === undefined || String(b.tok).startsWith('••••')) o.tok = rc.tok || ''; o.tg = rc.tg || [];
          o.tg_tok = rc.tg_tok || ''; o.tg_bot = rc.tg_bot || ''; o.tg_sec = rc.tg_sec || '';
          // bot Telegram sendiri per toko (opsional, khusus paket High) — 1 toko 1 bot, tidak berbagi dgn toko lain.
          // Ganti/hapus bot sendiri selalu mengosongkan daftar chat terhubung (rc.tg): chat_id lama belum tentu
          // pernah /start ke bot yang baru dipakai, jadi harus dihubungkan ulang supaya tidak diam-diam berhenti kirim.
          if (b.tgtok !== undefined && String(b.tgtok).trim() !== '' && !String(b.tgtok).startsWith('••••')) {
            const v = String(b.tgtok).trim();
            if (v == '-') { o.tg_tok = ''; o.tg_bot = ''; o.tg_sec = ''; o.tg = []; }
            else {
              if (!stInfo(me).pf.split(' ').includes('tg')) return J({ e: 'Notifikasi Telegram khusus paket High · Distributor' }, 403);
              try {
                const r1 = await (await fetch(`https://api.telegram.org/bot${v}/getMe`)).json();
                if (!r1.ok) return J({ e: 'Token bot Telegram tidak valid: ' + (r1.description || '') }, 400);
                const sec2 = b64(crypto.getRandomValues(new Uint8Array(24)));
                const hookUrl2 = new URL('/api/tg/hook/' + sid, env.PUBLIC_API_ORIGIN || req.url).href;
                const hk = await tgSetWebhook(v, hookUrl2, sec2);
                if (!hk.ok) return J({ e: 'Gagal mendaftarkan webhook Telegram: ' + (hk.e || '') + ' (url: ' + hookUrl2 + ')' }, 400);
                o.tg_tok = v; o.tg_bot = r1.result.username; o.tg_sec = sec2; o.tg = [];
              } catch (e) { return J({ e: 'Gagal menghubungi Telegram: ' + String(e.message || e).slice(0, 150) }, 400); }
            }
          }
          await env.DB.prepare('UPDATE stores SET rpt=? WHERE id=?').bind(JSON.stringify(o), sid).run();
          return J({ ok: 1, cfg: { ...o, tok: o.tok ? '••••' + o.tok.slice(-4) : '', tg_tok: o.tg_tok ? '••••' + o.tg_tok.slice(-4) : '' }, gw: { wa: !!(o.tok || C.wa_tok), mail: !!C.mail_key, tg: !!(o.tg_tok || C.tg_tok) }, tgN: o.tg.length, ownBot: o.tg_bot || '' });
        }
        if (p == '/api/rpt/test' && M == 'POST') {
          if (!b.dry && await limited(env, 'rptt:' + sid, 10, 36e5)) return J({ e: 'Terlalu sering, coba lagi nanti' }, 429);
          const R = dayRange(rc.tz || 8, Date.now(), 0), text = await buildDaily(env, sid, srow.name, rc.tz || 8, R, Date.now());
          return J({ ok: 1, text, res: !b.dry && ((rc.wa || []).length || (rc.em || []).length || (rc.tg || []).length) ? await sendOut(env, C, rc, text, 'Laporan ' + srow.name + ' · ' + R.label) : [], gw });
        }
        if (p == '/api/rpt/tg/code' && M == 'POST') { // kode sekali-pakai utk tombol "Hubungkan Telegram" di Pengaturan
          if (!stInfo(me).pf.split(' ').includes('tg')) return J({ e: 'Notifikasi Telegram tidak termasuk paket ' + pkgOf(me.tier).n + ' — khusus paket High · Distributor' }, 403);
          const bot = rc.tg_bot || C.tg_bot; // bot sendiri toko (kalau diatur) lebih diutamakan dari bot bersama
          if (!bot) return J({ e: 'Telegram belum diaktifkan. Atur bot Telegram sendiri di bawah, atau hubungi pemilik aplikasi.' }, 400);
          return J({ ok: 1, code: await tgLinkCode(env, sid), bot });
        }
        if (p == '/api/rpt/tg/clear' && M == 'POST') { const o = { ...rc, tg: [] }; await env.DB.prepare('UPDATE stores SET rpt=? WHERE id=?').bind(JSON.stringify(o), sid).run(); return J({ ok: 1 }); }
      }

      if (p == '/api/me/pin' && M == 'POST') {
        if (!PIN.test(String(b.pin || ''))) return J({ e: 'PIN baru harus 4-8 angka' }, 400);
        if (await limited(env, 'pin:' + sid + ':' + uname.toLowerCase(), 6, 6e5)) return J({ e: 'Terlalu banyak percobaan, coba lagi nanti' }, 429);
        const cur = await env.DB.prepare('SELECT pin_hash FROM staff WHERE store_id=? AND name=?').bind(sid, uname).first();
        if (!cur || !(await same(cur.pin_hash, await hp(String(b.old || ''), sid, uname)))) return J({ e: 'PIN lama salah' }, 400);
        await env.DB.prepare('UPDATE staff SET pin_hash=? WHERE store_id=? AND name=?').bind(await hp(b.pin, sid, uname), sid, uname).run();
        return J({ ok: 1 });
      }

      // konfirmasi PIN pemilik ke SERVER sebelum reset data: PIN diperiksa (PBKDF2, dibatasi 5x/10 menit) lalu server
      // menerbitkan token 10 menit yang wajib menyertai kejadian rst/rstSel — sesi pemilik yang dicuri tanpa PIN tidak bisa mereset.
      if (p == '/api/reset/auth' && M == 'POST') {
        if (role != 'owner') return J({ e: 'Hanya pemilik yang bisa reset data' }, 403);
        if (await limited(env, 'rstpin:' + sid + ':' + uname.toLowerCase(), 5, 6e5)) return J({ e: 'Terlalu banyak percobaan, coba lagi nanti' }, 429);
        const cur = await env.DB.prepare('SELECT pin_hash FROM staff WHERE store_id=? AND name=?').bind(sid, uname).first();
        if (!cur || !(await same(cur.pin_hash, await hp(String(b.pin || ''), sid, uname)))) return J({ e: 'PIN salah' }, 400);
        if (ctx) ctx.waitUntil(backupPreReset(env, sid, Date.now()).catch((e) => console.error('backupPreReset', sid, e && e.stack || e))); // titik pulih tepat sebelum reset
        return J({ tok: await sign(env, { k: 'rst', sid, u: uname, exp: Date.now() + 10 * 6e4 }) });
      }

      if (p == '/api/ev') {
        if (M == 'POST') {
          if (EXP) return RO();
          const feats = featsOf(me, role), done = [], rej = [], st = [], rt = Date.now();
          for (const x of (Array.isArray(b.items) ? b.items : []).slice(0, 100)) {
            if (!x || typeof x != 'object' || !NO.test(x.no || '') || !KINDS.has(x.k) || !Number.isFinite(x.t)) { rej.push({ no: x && x.no, e: 'format' }); if (x && x.no) done.push(x.no); continue; }
            done.push(x.no);
            if (!kindOk(feats, role, x.k) && !(x.k == 'dlv' && x.st == 'baru' && feats.includes('pos'))) { rej.push({ no: x.no, e: 'peran ' + role + ' tidak boleh ' + x.k + ' (hak akses / paket)' }); continue; }
            if (x.k == 'rst' || x.k == 'rstSel') {
              const v = await verify(env, x.rtk);
              if (!v || v.k != 'rst' || v.sid != sid || v.u != uname) { rej.push({ no: x.no, e: 'reset data wajib konfirmasi PIN pemilik ke server' }); continue; }
              if (ctx) ctx.waitUntil(logAct(env, 'staff', uname, uname, sid, 'reset data: ' + (Array.isArray(x.parts) ? x.parts.join(',') : x.k), ip).catch(() => {}));
            }
            if (x.k == 'face' && role != 'owner') {
              if (x.fu != uname || x.x) { rej.push({ no: x.no, e: 'wajah acuan hanya bisa diatur pemilik' }); continue; }
              const last = await env.DB.prepare("SELECT data FROM ev WHERE store_id=? AND k='face' AND json_extract(data,'$.fu')=? ORDER BY seq DESC LIMIT 1").bind(sid, uname).first();
              if (last && !JSON.parse(last.data).x) { rej.push({ no: x.no, e: 'wajah sudah terdaftar — minta pemilik mereset' }); continue; }
            }
            if (x.k == 'gji' && ((['cfg', 'paid'].includes(x.op) && role != 'owner') || (['ok', 'tolak'].includes(x.op) && role != 'owner' && role != 'admin'))) { rej.push({ no: x.no, e: 'pengaturan gaji & persetujuan hanya untuk admin / pemilik' }); continue; }
            if ((x.k == 'kvl' || x.k == 'kvb') && role != 'owner' && role != 'admin') { rej.push({ no: x.no, e: 'muat & balik barang kanvas harus disetujui admin / pemilik' }); continue; }
            if (x.k == 'bst' && role != 'owner' && role != 'admin') { rej.push({ no: x.no, e: 'bad stock & pemusnahan hanya oleh pemilik / admin' }); continue; }
            if (role != 'owner' && ((x.k == 'pu' && x.p && x.p.x) || (x.k == 'cu' && x.c && x.c.x) || (x.k == 'sup' && x.s && x.s.x))) { rej.push({ no: x.no, e: 'hapus/arsip data hanya oleh pemilik' }); continue; }
            if (x.k == 'sale' && role != 'owner' && (x.asu || x.asr)) { rej.push({ no: x.no, e: 'memberikan omzet ke karyawan lain hanya oleh pemilik' }); continue; }
            const ev = { ...x, u: uname, r: role, rt }; delete ev.rtk; if (x.t > rt + 3e5 || (x.on && Math.abs(x.t - rt) > 3e5)) ev.fl = 'jam';
            const d = JSON.stringify(ev);
            if (d.length > 150000) { rej.push({ no: x.no, e: 'terlalu besar' }); continue; }
            const tot = x.k == 'sale' ? Math.round(+x.tot) || 0 : x.k == 'retur' ? -Math.abs(Math.round(+x.tot) || 0) : 0;
            st.push(env.DB.prepare('INSERT OR IGNORE INTO ev(store_id,no,k,t,tot,data) VALUES(?,?,?,?,?,?)').bind(sid, x.no, x.k, Math.round(x.t), tot, d));
            { const ts = trailStmt(env, sid, uname, x, rt); if (ts) st.push(ts); } // riwayat perjalanan (90 hari)
            if (x.k == 'sale' && x.pay == 'Piutang' && ctx) ctx.waitUntil(cfgAll(env).then((C) => notifNewAR(env, C, sid, me.name, x)).catch(() => {})); // notifikasi piutang baru (WA/email/Telegram)
          }
          if (st.length) { await env.DB.batch(st); const kinds = {}; for (const x of b.items || []) if (x && x.k) kinds[x.k] = (kinds[x.k] || 0) + 1; if (kinds.loc) { try { await env.DB.prepare("DELETE FROM ev WHERE store_id=? AND k='loc' AND json_extract(data,'$.u')=? AND seq < (SELECT MAX(seq) FROM ev WHERE store_id=? AND k='loc' AND json_extract(data,'$.u')=?)").bind(sid, uname, sid, uname).run(); } catch (e) { } } await logAct(env, 'staff', uname, uname, sid, 'sinkron data', Object.entries(kinds).map(([k, n]) => k + '×' + n).join(', ')); }
          return J({ done, rej, st: stInfo(me) });
        }
        if (M == 'GET') {
          const since = +u.searchParams.get('since') || 0;
          const r = await env.DB.prepare('SELECT seq,data FROM ev WHERE store_id=? AND seq>? ORDER BY seq LIMIT 500').bind(sid, since).all();
          const items = r.results.map((x) => { const o = JSON.parse(x.data); o.seq = x.seq; return o; });
          return J({ items, cur: items.length ? items[items.length - 1].seq : since, more: items.length == 500, st: stInfo(me), role });
        }
      }

      // cek ringan stok terkini sebelum checkout (BUKAN kunci atom): membandingkan dgn kejadian 'sale'/'retur'/'stk'/
      // 'bst'/'opn' milik SKU yg sama SEJAK HP ini terakhir sinkron (b.since = S.ec milik HP), supaya kasir tahu kalau
      // ada kasir/perangkat lain yg sudah menjual duluan sebelum HP ini sempat tahu. HP menggabungkan delta ini dgn
      // stok lokalnya (hasil replay penuh, sudah benar termasuk resep/BOM) utk memutuskan tampilkan peringatan atau
      // tidak — server TIDAK menolak transaksi apa pun di sini, hanya melaporkan delta (lihat stkLiveWarn di pos.js).
      // Replay stok penuh (resep/BOM, bad stock, kanvas, biaya rata-rata) sengaja tetap hanya dihitung di HP, sama
      // spt alasan AR/AP tidak direplikasi di server (lihat catatan di lapor.js).
      if (p == '/api/stk/check' && M == 'POST') {
        const since = Math.max(0, Math.round(+b.since) || 0);
        const ids = (Array.isArray(b.items) ? b.items : []).slice(0, 40).map((x) => String(x || '').slice(0, 40)).filter(Boolean);
        if (!ids.length) return J({ ok: 1, delta: {} });
        const idset = new Set(ids), delta = {};
        const rows = (await env.DB.prepare("SELECT k,data FROM ev WHERE store_id=? AND seq>? AND k IN ('sale','retur','stk','bst','opn') ORDER BY seq LIMIT 3000").bind(sid, since).all()).results;
        for (const row of rows) {
          let e; try { e = JSON.parse(row.data); } catch (er) { continue; }
          if (row.k == 'sale' || row.k == 'retur') { const sign = row.k == 'sale' ? -1 : 1; for (const li of (e.L || [])) { if (li && li.id && idset.has(String(li.id))) delta[li.id] = (delta[li.id] || 0) + sign * (Math.round(+li.q) || 0); } }
          else if (row.k == 'stk') { if (e.p && idset.has(String(e.p))) delta[e.p] = (delta[e.p] || 0) + (Math.round(+e.qty) || 0); }
          else if (row.k == 'bst') { if (e.id && idset.has(String(e.id))) { const q = Math.round(+e.q) || 0; delta[e.id] = (delta[e.id] || 0) + (e.act == 'layak' ? q : -q); } }
          else if (row.k == 'opn') { if (e.p && idset.has(String(e.p))) delta[e.p] = (delta[e.p] || 0) + (Math.round(+e.delta) || 0); }
        }
        return J({ ok: 1, delta });
      }

      if (p == '/api/perm') {
        if (M == 'GET') return J({ pm: permObj(me), def: DEFPERM, pf: stInfo(me).pf, all: ALLF });
        if (role != 'owner') return J({ e: 'Khusus pemilik' }, 403);
        if (EXP) return RO();
        if (M == 'PUT') {
          if (!featsOf(me, 'owner').includes('perm')) return J({ e: 'Pengaturan hak akses tersedia di paket Standar / High' }, 403);
          const o = {}; for (const r of ROLES) { if (r == 'owner') continue; if (typeof (b.pm || {})[r] == 'string') o[r] = b.pm[r].split(' ').filter((f) => ALLF.includes(f)).join(' '); } o._v = 39;
          await env.DB.prepare('UPDATE stores SET perm=? WHERE id=?').bind(JSON.stringify(o), sid).run();
          return J({ ok: 1, pm: o });
        }
      }

      const sm = p.match(/^\/api\/staff(?:\/(.+))?$/);
      if (sm) {
        if (role != 'owner' && role != 'admin') return J({ e: 'Khusus pemilik / admin toko' }, 403);
        const LOW = ['kasir', 'spg', 'sales', 'kanvas', 'dropping', 'barista', 'pelayan'], nm = sm[1] ? decodeURIComponent(sm[1]) : '';
        if (M == 'GET') return J({ staff: (await env.DB.prepare('SELECT name,role FROM staff WHERE store_id=? ORDER BY created').bind(sid).all()).results });
        if (role == 'admin' && M != 'GET' && !featsOf(me, role).includes('usr')) return J({ e: 'Kelola pengguna hanya oleh pemilik toko' }, 403);
        if (EXP) return RO();
        const NEWR = role == 'owner' ? ['admin', 'akuntan', 'kasir', 'spg', 'sales', 'kanvas', 'dropping', 'barista', 'pelayan'] : LOW;
        if (M == 'POST') {
          const n = String(b.name || '').trim();
          if (!NAME.test(n) || !PIN.test(String(b.pin || ''))) return J({ e: 'Data tidak valid (nama 2-40 huruf, PIN 4-8 angka)' }, 400);
          if (!NEWR.includes(b.role)) return J({ e: 'Anda tidak boleh membuat pengguna dengan peran itu' }, 403);
          { const cnt = (await env.DB.prepare('SELECT COUNT(*) c FROM staff WHERE store_id=?').bind(sid).first()).c, pk = pkgOf(me.tier); if (cnt >= pk.max) return J({ e: 'Paket ' + pk.n + ' maksimal ' + pk.max + ' pengguna. Hubungi pemilik aplikasi untuk naik paket.' }, 403); }
          try { await env.DB.prepare('INSERT INTO staff(store_id,name,role,pin_hash,created) VALUES(?,?,?,?,?)').bind(sid, n, b.role, await hp(b.pin, sid, n), Date.now()).run(); } catch { return J({ e: 'Nama sudah dipakai' }, 409); }
          return J({ ok: 1 });
        }
        const row = nm && (await env.DB.prepare('SELECT name,role FROM staff WHERE store_id=? AND name=?').bind(sid, nm).first());
        if (nm && !row) return J({ e: 'Pengguna tidak ditemukan' }, 404);
        const self = row && row.name.toLowerCase() == uname.toLowerCase();
        if (row && !self && (row.role == 'owner' || (role == 'admin' && !LOW.includes(row.role)))) return J({ e: 'Anda tidak boleh mengubah pengguna ini' }, 403);
        if (M == 'PATCH' && row) {
          if (b.pin != null && !PIN.test(String(b.pin))) return J({ e: 'PIN 4-8 angka' }, 400);
          if (b.role != null && (self || !NEWR.includes(b.role))) return J({ e: 'Peran tidak valid / tidak bisa mengubah peran sendiri' }, 400);
          if (b.pin != null) await env.DB.prepare('UPDATE staff SET pin_hash=? WHERE store_id=? AND name=?').bind(await hp(b.pin, sid, row.name), sid, row.name).run();
          if (b.role != null) await env.DB.prepare('UPDATE staff SET role=? WHERE store_id=? AND name=?').bind(b.role, sid, row.name).run();
          return J({ ok: 1 });
        }
        if (M == 'DELETE' && row) {
          if (self) return J({ e: 'Tidak bisa menghapus akun sendiri' }, 400);
          await env.DB.prepare('DELETE FROM staff WHERE store_id=? AND name=?').bind(sid, row.name).run();
          return J({ ok: 1 });
        }
      }

      // titik GPS toko untuk Peta Kios & jaringan mitra — tersedia semua paket (tidak butuh fitur Toko Online), beda dari /api/shop/profile yang mengatur toko online lengkap
      if (p == '/api/shop/loc' && M == 'POST') {
        if (role != 'owner' && role != 'admin') return J({ e: 'Khusus owner/admin' }, 403);
        const ll = Number.isFinite(+b.lat) && Number.isFinite(+b.lng) && Math.abs(+b.lat) <= 90 && Math.abs(+b.lng) <= 180 && !(Math.abs(+b.lat) < 0.01 && Math.abs(+b.lng) < 0.01);
        if (!ll) return J({ e: 'Titik lokasi tidak valid' }, 400);
        await env.DB.prepare(`INSERT INTO shop(store_id,lat,lng,addr,upd) VALUES(?,?,?,?,?) ON CONFLICT(store_id) DO UPDATE SET lat=excluded.lat,lng=excluded.lng,addr=COALESCE(excluded.addr,shop.addr),upd=excluded.upd`).bind(sid, +b.lat, +b.lng, String(b.addr || '').slice(0, 200) || null, Date.now()).run();
        return J({ ok: 1 });
      }
      if (p.startsWith('/api/shop/')) { if (!stInfo(me).pf.split(' ').includes('onl')) return J({ e: 'Fitur Toko Online tidak termasuk paket ' + pkgOf(me.tier).n }, 403); const r = await shopRoutes({ env, p, M, b, u, J, sid, role, uname, EXP }); if (r) return r; }

      if (p == '/api/chat/rooms' && M == 'GET') {
        const r = await env.DB.prepare(`SELECT room,MAX(seq) last FROM chat WHERE room LIKE ? OR room LIKE ? GROUP BY room ORDER BY last DESC LIMIT 30`).bind('dm:' + sid + ':%', 'dm:%:' + sid).all();
        const out = [];
        for (const x of r.results) {
          const other = x.room.split(':').slice(1).find((i) => i != sid) || sid;
          const s = await env.DB.prepare('SELECT name FROM stores WHERE id=?').bind(other).first();
          out.push({ room: 'dm:' + other, name: s ? s.name : other, last: x.last });
        }
        return J({ rooms: out });
      }
      if (p == '/api/chat') {
        const rm = String(M == 'POST' ? b.room || 'tk' : u.searchParams.get('room') || 'tk');
        let key, peer = null;
        if (rm == 'tk') key = 'tk:' + sid; else if (rm == 'net') key = 'net';
        else if (/^dm:[a-z0-9]{6,20}$/.test(rm)) {
          const o = rm.slice(3), s = await env.DB.prepare('SELECT name FROM stores WHERE id=?').bind(o).first();
          if (!s || o == sid) return J({ e: 'Kode toko tujuan tidak ditemukan' }, 404);
          key = 'dm:' + [sid, o].sort().join(':'); peer = { id: o, name: s.name };
        } else return J({ e: 'Ruang tidak valid' }, 400);
        if (M == 'POST') {
          if (EXP && rm != 'tk') return RO(); // toko yang masa aktifnya habis tetap bisa chat HomeTech (urusan perpanjang)
          const tx = String(b.text || '').trim().slice(0, 500);
          if (!tx) return J({ e: 'Pesan kosong' }, 400);
          if (await limited(env, 'chat:' + sid + ':' + uname, 20, 3e4)) return J({ e: 'Terlalu cepat, tunggu sebentar' }, 429);
          await env.DB.prepare('INSERT INTO chat(room,sid,sn,un,tx,t) VALUES(?,?,?,?,?,?)').bind(key, sid, me.sn, uname, tx, Date.now()).run();
          if (rm == 'tk' && ctx) ctx.waitUntil(cfgAll(env).then((C2) => lifeApp(env, C2, pkgAll, sid, tx)).catch((e) => console.error('lifeApp', e && e.message)));
          return J({ ok: 1 });
        }
        const since = +u.searchParams.get('since') || 0;
        const r = since ? await env.DB.prepare('SELECT seq,sid,sn,un,tx,t FROM chat WHERE room=? AND seq>? ORDER BY seq LIMIT 100').bind(key, since).all()
          : await env.DB.prepare('SELECT seq,sid,sn,un,tx,t FROM (SELECT * FROM chat WHERE room=? ORDER BY seq DESC LIMIT 50) ORDER BY seq').bind(key).all();
        return J({ m: r.results, peer });
      }
      return J({ e: 'Not found' }, 404);
    } catch (x) { console.error(x && x.stack || x); let pp = ''; try { pp = new URL(req.url).pathname; } catch (e) { } return J({ e: 'Server error' + (pp.startsWith('/api/admin/') ? ': ' + String(x && x.message || x).slice(0, 200) : '') }, 500); } // Head Admin melihat penyebab error supaya cepat diperbaiki
  },
  // Cron Trigger (tiap jam): laporan harian otomatis ke WA & email pemilik toko
  async scheduled(ev, env, ctx) { await ready(env); const now = ev.scheduledTime || Date.now(), CFG = await cfgAll(env); ctx.waitUntil(Promise.all([cronDaily(env, CFG, now), dueCronCheck(env, CFG, now).catch((e) => console.error('dueCronCheck', e && e.stack || e)), backupDaily(env, now).catch((e) => console.error('backupDaily', e && e.stack || e)), notifRetryRun(env, now).catch((e) => console.error('notifRetryRun', e && e.stack || e)), pruneTrail(env, Date.now()).catch(() => { }), pruneVisits(env, Date.now()).catch(() => { }), agentCron(env, CFG, cfgSet, now).catch((e) => console.error('agentCron', e && e.stack || e)), lifeCron(env, CFG, pkgAll, now).catch((e) => console.error('lifeCron', e && e.stack || e)), growCron(env, CFG, cfgSet, now, ruleScore).catch((e) => console.error('growCron', e && e.stack || e)), botDesc(env, CFG, cfgSet)])); }, // tiap jam: laporan harian + pengingat piutang/stok cadangan (kalau HP tidak aktif) + backup harian ke R2 (1×/hari per toko) + retry notifikasi gagal + hapus riwayat > 30 hari
};
