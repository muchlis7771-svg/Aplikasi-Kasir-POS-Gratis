// HomeTech "Daftar & Perpanjang" otomatis + AI follow-up WhatsApp.
// Alur: pengunjung memilih produk & tujuan (daftar baru / perpanjang) di website → dipandu langkah demi langkah
//   (J-POS: tagihan perpanjang dibuat langsung, lunas = otomatis aktif lewat cek mutasi) → tercatat di Head Admin
//   → AI mengirim pesan WA (gerbang Fonnte milik Head Admin) bertahap sampai selesai, membalas WA masuk dari kontak
//   yang sedang di-follow-up, berhenti otomatis bila selesai / pelanggan membalas STOP / batas follow-up tercapai.
// Toko J-POS yang paketnya mau habis & pengunduh APK otomatis masuk antrean follow-up (bisa dimatikan).
import { PRODS, aiRun } from './agent.js';
import { csCfg } from './cs.js';
import { sendOut, rptCfg } from './lapor.js';
export const LSCHEMA = [
  "CREATE TABLE IF NOT EXISTS hs_cust(id INTEGER PRIMARY KEY AUTOINCREMENT,cyc TEXT UNIQUE,tk TEXT,prod TEXT,kind TEXT,name TEXT,phone TEXT,ref TEXT,tier TEXT,months INTEGER,inv INTEGER,exp0 INTEGER,st TEXT DEFAULT 'baru',esc INTEGER DEFAULT 0,fu_n INTEGER DEFAULT 0,fu_next INTEGER,src TEXT,note TEXT,t INTEGER,upd INTEGER)",
  'CREATE INDEX IF NOT EXISTS hs_cust_st ON hs_cust(st,fu_next)',
  'CREATE TABLE IF NOT EXISTS hs_msg(id INTEGER PRIMARY KEY AUTOINCREMENT,cid INTEGER,who TEXT,txt TEXT,ok INTEGER DEFAULT 1,t INTEGER)',
  'CREATE INDEX IF NOT EXISTS hs_msg_c ON hs_msg(cid,id)',
  // pengguna aplikasi HomeTech lain (JKam, JParc, JTRADING, JVC, JCOFFE, J-DATA) yang dikirim aplikasinya lewat /api/hub/users
  'CREATE TABLE IF NOT EXISTS ref_camp(sid TEXT PRIMARY KEY,t INTEGER,n INTEGER DEFAULT 0)', // ajakan referral bulanan ke pemilik toko J-POS (lewat chat aplikasi)
  'CREATE TABLE IF NOT EXISTS hub_users(app TEXT NOT NULL,uid TEXT NOT NULL,name TEXT,email TEXT,phone TEXT,tg TEXT,exp INTEGER,plan TEXT,t INTEGER,upd INTEGER,PRIMARY KEY(app,uid))',
];
export const LALTER = ['hs_cust ADD COLUMN email TEXT', 'hs_cust ADD COLUMN tg TEXT', 'hs_cust ADD COLUMN app_uid TEXT', 'hs_msg ADD COLUMN ch TEXT'];
const numSet = (t) => new Set((String(t).match(/\d[\d.,]*/g) || []).map((x) => x.replace(/\D/g, ''))), okNums = (txt, facts) => { const S = numSet(facts); return (String(txt).match(/Rp\s?[\d.,]+/gi) || []).every((s) => S.has(s.replace(/\D/g, ''))); };
const DAY = 864e5, MONTHS = [1, 3, 6, 12], clip = (s, n) => String(s == null ? '' : s).slice(0, n), rp = (n) => 'Rp' + Math.round(n || 0).toLocaleString('id-ID');
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct-fast'];
const OPEN = ['baru', 'diarahkan', 'bayar', 'cek'];
const GAP = { daftar: [0, DAY, 2 * DAY, 4 * DAY, 7 * DAY], perpanjang: [0, DAY, 2 * DAY, 3 * DAY, 4 * DAY], tanya: [0] };
export const normPhone = (s) => { let d = String(s || '').replace(/\D/g, ''); if (d.startsWith('0')) d = '62' + d.slice(1); else if (d.startsWith('8')) d = '62' + d; return d.length >= 10 && d.length <= 15 ? d : ''; };
// cara daftar & perpanjang tiap produk (link bisa diganti dari Head Admin → Semua Aplikasi)
const GUIDE = {
  jpos: { reg: '/index.html?m=reg', apk: '/gh', daftar: ['Buka link pendaftaran lalu pilih "Daftar toko baru"', 'Isi nama toko, nama pemilik, nomor WA & buat PIN', 'Pasang aplikasi Android (atau pakai langsung di browser) dan login', 'Gratis coba 30 hari — semua fitur bisa dipakai'], perpanjang: ['Pilih paket & lama langganan di website ini', 'Transfer sesuai nominal tagihan (3 digit terakhir = kode unik)', 'Paket aktif otomatis begitu transfer terdeteksi — tidak perlu kirim bukti'] },
  jcoffe: { reg: 'https://warkop-rafli.muchlis7771.workers.dev/', apk: 'https://warkop-rafli.muchlis7771.workers.dev/jcoffe-pos.apk', daftar: ['Buka link JCOFFE POS & daftarkan kafe/warkop Anda', 'Pasang aplikasi Android', 'Tambahkan menu & karyawan, lalu mulai berjualan'], perpanjang: ['Login ke JCOFFE POS sebagai pemilik', 'Buka menu langganan / perpanjang paket', 'Lakukan pembayaran sesuai petunjuk di aplikasi'] },
  jdata: { reg: '/jdata', apk: '/jdata', daftar: ['Unduh & pasang aplikasi J-DATA Report', 'Daftar dengan nama, email & nomor WA', 'Unggah data penjualan pertama Anda'], perpanjang: ['Buka J-DATA Report', 'Buka menu akun / langganan', 'Lakukan pembayaran sesuai petunjuk'] },
  jparc: { reg: 'https://jagaanak.muchlis7771.workers.dev/#daftar', apk: 'https://jagaanak.muchlis7771.workers.dev/download/jagaanak-orangtua.apk', daftar: ['Buka link JParc & daftar sebagai orang tua', 'Pasang aplikasi Orang Tua di HP Anda', 'Pasang aplikasi Anak di HP anak lalu sambungkan dengan kode'], perpanjang: ['Login ke aplikasi Orang Tua JParc', 'Buka menu langganan / paket', 'Lakukan pembayaran sesuai petunjuk'] },
  jkam: { reg: 'https://jkam-api.muchlis7771.workers.dev/?app=owner', apk: 'https://jkam-api.muchlis7771.workers.dev/download/jkam-owner.apk', daftar: ['Buka link JKam & daftar akun pemilik', 'Pasang aplikasi JKam Owner di HP Anda', 'Pasang JKam User di HP bekas yang dijadikan kamera lalu sambungkan'], perpanjang: ['Login ke JKam Owner', 'Buka menu langganan / paket', 'Lakukan pembayaran sesuai petunjuk'] },
  jvc: { reg: 'https://jvc.muchlis7771.workers.dev/', apk: 'https://jvc.muchlis7771.workers.dev/download/jvc.apk', daftar: ['Buka link JVC & buat akun', 'Pasang aplikasi Android JVC', 'Mulai live atau video call'], perpanjang: ['Login ke JVC', 'Buka menu akun / langganan', 'Lakukan pembayaran sesuai petunjuk'] },
  jtrading: { reg: 'https://trading-analisa.muchlis7771.workers.dev/daftar', apk: 'https://trading-analisa.muchlis7771.workers.dev/download/jtrading.apk', daftar: ['Buka link pendaftaran JTRADING', 'Isi nama, email & buat kata sandi', 'Login di web atau pasang aplikasi Android'], perpanjang: ['Login ke JTRADING', 'Buka menu langganan / paket', 'Lakukan pembayaran sesuai petunjuk'] },
};
const abs = (u, origin) => (u && u.startsWith('/') ? origin + u : u || '');
export function lifeCfg(C) { return { ref: C.life_ref !== '0', on: C.life_on !== '0', dl: C.life_dl !== '0', exp: C.life_exp !== '0', all: C.life_all === '1', forever: C.life_forever !== '0', waMax: Math.max(0, Math.min(5, C.life_wamax == null ? 1 : +C.life_wamax || 0)), max: Math.max(1, Math.min(6, +C.life_max || 5)), key: C.life_key || '' }; }
export const lifeGuide = (prod, origin) => guideOf(prod, 'daftar', origin);
function guideOf(prod, kind, origin) { const g = GUIDE[prod] || GUIDE.jpos; return { link: abs(kind == 'perpanjang' && prod == 'jpos' ? '/promo/#daftar' : g.reg, origin), apk: abs(g.apk, origin), steps: g[kind == 'perpanjang' ? 'perpanjang' : 'daftar'] }; }
export async function waSend(C, phone, text) {
  const tok = C.wa_tok; if (!tok) return { ok: 0, e: 'Gerbang WhatsApp (token Fonnte) belum diatur di Head Admin' };
  try {
    const fd = new FormData(); fd.append('target', phone); fd.append('message', text); fd.append('countryCode', '62');
    const r = await fetch('https://api.fonnte.com/send', { method: 'POST', headers: { Authorization: tok }, body: fd, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({})); return { ok: r.ok && j.status !== false ? 1 : 0, e: j.reason || j.detail || (r.ok ? '' : 'HTTP ' + r.status) };
  } catch (e) { return { ok: 0, e: clip(e.message || e, 120) }; }
}
const log = (env, cid, who, txt, ok = 1, ch = '') => env.DB.prepare('INSERT INTO hs_msg(cid,who,txt,ok,t,ch) VALUES(?,?,?,?,?,?)').bind(cid, who, clip(txt, 2000), ok, Date.now(), clip(ch, 80)).run();
const okEmail = (s) => { s = String(s || '').trim().toLowerCase(); return /^[^\s@<>]+@[^\s@<>]+\.[a-z]{2,}$/.test(s) ? s.slice(0, 120) : ''; };
const tgList = (s) => { try { const a = JSON.parse(s || '[]'); return Array.isArray(a) ? a.map(String).filter((v) => /^-?\d{4,20}$/.test(v)).slice(0, 3) : []; } catch (e) { return /^-?\d{4,20}$/.test(String(s || '')) ? [String(s)] : []; } };
// kirim ke SEMUA saluran yang dimiliki pelanggan: WhatsApp (nomor HomeTech via Fonnte), email terdaftar, Telegram, dan chat di dalam aplikasi J-POS.
// only = satu saluran saja (dipakai saat membalas pesan masuk di saluran yang sama)
export async function deliver(env, C, x, text, subject, only, skip) {
  const rc = { wa: [], em: [], tg: tgList(x.tg) }, res = [];
  if (x.phone) rc.wa.push(x.phone); const em = okEmail(x.email); if (em) rc.em.push(em);
  let store = null;
  if (x.prod == 'jpos' && x.ref) { store = await env.DB.prepare('SELECT id,email,rpt FROM stores WHERE id=?').bind(x.ref).first(); if (store) { const o = rptCfg(store); if (!rc.em.length && okEmail(store.email)) rc.em.push(okEmail(store.email)); for (const t of o.tg || []) if (!rc.tg.includes(String(t))) rc.tg.push(String(t)); if (o.tg_tok) rc.tg_tok = o.tg_tok; } }
  if (skip == 'wa') rc.wa = []; // WA tidak dipakai untuk follow-up berulang (hanya pesan pertama & membalas pesan masuk)
  if (only && only != 'wa') rc.wa = []; if (only && only != 'email') rc.em = []; if (only && only != 'tg') rc.tg = [];
  if (rc.wa.length || rc.em.length || rc.tg.length) res.push(...await sendOut(env, C, rc, text, subject || 'HomeTech', null));
  if (store && (!only || only == 'app')) { try { await env.DB.prepare('INSERT INTO chat(room,sid,sn,un,tx,t) VALUES(?,?,?,?,?,?)').bind('tk:' + store.id, 'hq', 'HomeTech', 'Asisten HomeTech', clip(text, 500), Date.now()).run(); res.push({ ch: 'app', ok: 1 }); } catch (e) { res.push({ ch: 'app', ok: 0, e: e.message }); } }
  const N = { wa: 'WA', email: 'Email', tg: 'Telegram', app: 'Chat aplikasi' };
  return { ok: res.some((r) => r.ok) ? 1 : 0, ch: res.map((r) => (N[r.ch] || r.ch) + (r.ok ? ' ✓' : ' ✗')).join(' · ') || 'tidak ada saluran', e: res.filter((r) => !r.ok).map((r) => (N[r.ch] || r.ch) + ': ' + r.e).join('; ') || (res.length ? '' : 'Pelanggan tidak punya nomor WA, email, atau Telegram') };
}
async function invInfo(env, id) { return id ? env.DB.prepare('SELECT id,amount,status,months,tier,t FROM inv WHERE id=?').bind(id).first() : null; }
// buat tagihan perpanjang J-POS (sama dengan alur di aplikasi; lunas → invPay memperpanjang toko otomatis)
async function makeInv(env, C, pk, sid, tier, mo, by) {
  if (!pk[tier] || !MONTHS.includes(mo) || !(pk[tier].pr > 0)) throw new Error('Pilih paket & lama langganan');
  if (!C.pay_bank) throw new Error('Rekening pembayaran belum diatur. Tim kami akan menghubungi Anda lewat WhatsApp.');
  await env.DB.prepare("UPDATE inv SET status='batal' WHERE store_id=? AND status='tunggu'").bind(sid).run();
  const base = pk[tier].pr * mo, used = new Set((await env.DB.prepare("SELECT code FROM inv WHERE status='tunggu' AND base=?").bind(base).all()).results.map((r) => r.code));
  let code = 0; for (let i = 0; i < 60 && !code; i++) { const c = 1 + Math.floor(Math.random() * 999); if (!used.has(c)) code = c; } if (!code) throw new Error('Coba lagi sebentar');
  return (await env.DB.prepare('INSERT INTO inv(store_id,tier,months,base,code,amount,status,t,by) VALUES(?,?,?,?,?,?,?,?,?) RETURNING id').bind(sid, tier, mo, base, code, base + code, 'tunggu', Date.now(), by).first()).id;
}
// pesan follow-up: AI menulis dari fakta kasus (bukan mengarang); cadangan = template
async function compose(env, C, x, origin, pk, extra) {
  const P = PRODS[x.prod] || PRODS.jpos, g = guideOf(x.prod, x.kind, origin), iv = await invInfo(env, x.inv), first = !x.fu_n;
  const facts = [`Produk: ${P.n} — ${P.d}`, `Tujuan pelanggan: ${x.kind == 'perpanjang' ? 'memperpanjang paket' : 'mendaftar / mulai memakai'}`, `Nama: ${x.name || '-'}`,
    x.exp0 ? `Masa aktif paket ${x.exp0 < Date.now() ? 'sudah habis sejak' : 'habis pada'} ${new Date(x.exp0 + 288e5).toISOString().slice(0, 10)}` : '',
    iv && iv.status == 'tunggu' ? `Tagihan menunggu dibayar: ${rp(iv.amount)} (transfer persis nominal ini) ke ${clip(C.pay_bank, 200)}; aktif otomatis setelah transfer terdeteksi` : '',
    x.prod == 'jpos' && x.kind == 'perpanjang' && !(iv && iv.status == 'tunggu') ? 'Harga resmi J-POS per bulan: ' + Object.values(pk).map((p) => `${p.n} ${rp(p.pr)}`).join(', ') : '',
    `Link: ${g.link}`, `Toko online HomeTech (lynk.id): ${C.lynk || 'https://lynk.id/mucus'}`, `Langkah: ${g.steps.map((s, i) => i + 1 + ') ' + s).join(' ')}`, `Ini follow-up ke-${(x.fu_n || 0) + 1}`, extra || ''].filter(Boolean).join('\n');
  const tpl = `Halo${x.name ? ' ' + x.name : ''} 👋 dari HomeTech.\n${x.kind == 'perpanjang' ? `Paket ${P.n} Anda ${x.exp0 && x.exp0 < Date.now() ? 'sudah habis' : 'akan segera habis'}. ` : `Terima kasih sudah tertarik dengan ${P.n}. `}${iv && iv.status == 'tunggu' ? `Tagihan: *${rp(iv.amount)}* ke ${clip(C.pay_bank, 160)} — aktif otomatis setelah transfer.` : 'Langkahnya:\n' + g.steps.map((s, i) => i + 1 + '. ' + s).join('\n') + '\n' + g.link}\nAda yang bisa kami bantu? Balas pesan ini ya 🙏`;
  let msg = tpl;
  if (env.AI) try {
    const r = await aiRun(env, MODELS, { messages: [{ role: 'system', content: 'Kamu asisten HomeTech yang memandu pelanggan lewat WhatsApp sampai selesai daftar/perpanjang. Tulis SATU pesan WA bahasa Indonesia ramah & singkat (maks 500 karakter), pakai nama pelanggan bila ada, sebut langkah berikutnya yang paling penting dan sertakan link/nominal persis dari FAKTA. Jangan mengarang harga, promo atau fitur di luar FAKTA. Follow-up berikutnya lebih singkat & tidak mengulang kalimat sama. Tanpa tanda kutip.' }, { role: 'user', content: 'FAKTA:\n' + facts }], max_tokens: 300, temperature: 0.4 });
    const t = clip(String(r || '').trim().replace(/^["']|["']$/g, ''), 900);
    const nums = okNums(t, facts);
    if (t.length > 40 && nums) msg = t;
  } catch (e) { }
  if (first) msg += '\n\n_Balas STOP bila tidak ingin dihubungi lagi._';
  return msg;
}
async function done(env, x) { // cek otomatis apakah sudah selesai (J-POS: masa aktif bertambah / toko terdaftar)
  if (x.prod != 'jpos') { if (x.app_uid && x.kind == 'perpanjang') { const h = await env.DB.prepare('SELECT exp FROM hub_users WHERE app=? AND uid=?').bind(x.prod, x.app_uid).first(); return !!(h && h.exp > (x.exp0 || 0) + DAY); } return false; }
  if (x.kind == 'perpanjang' && x.ref) { const s = await env.DB.prepare('SELECT exp FROM stores WHERE id=?').bind(x.ref).first(); return !!(s && s.exp > (x.exp0 || 0) + DAY); }
  if (x.kind == 'daftar' && x.phone) { const tail = x.phone.slice(-9); const s = await env.DB.prepare("SELECT id FROM stores WHERE created>? AND replace(replace(phone,'-',''),' ','') LIKE ?").bind((x.t || 0) - DAY, '%' + tail).first(); return !!s; }
  return false;
}
async function step(env, C, x, origin, pk, now) {
  const L = lifeCfg(C);
  if (await done(env, x)) { await env.DB.prepare("UPDATE hs_cust SET st='selesai',upd=? WHERE id=?").bind(now, x.id).run(); await log(env, x.id, 'sys', '✅ Selesai terdeteksi otomatis'); if (x.fu_n) { const m = x.kind == 'perpanjang' ? `Terima kasih ${x.name || ''} 🙏 paket ${(PRODS[x.prod] || {}).n || ''} Anda sudah aktif kembali. Semoga lancar usahanya!` : `Selamat ${x.name || ''} 🎉 akun ${(PRODS[x.prod] || {}).n || ''} Anda sudah terdaftar. Kalau butuh bantuan, balas pesan ini ya.`; const r = await deliver(env, C, x, m, 'Terima kasih dari HomeTech'); await log(env, x.id, 'ai', m, r.ok, r.ch); } return 'selesai'; }
  const over = (x.fu_n || 0) >= L.max; // setelah tahap intensif selesai: lanjut follow-up jarang (tiap 14 hari) sampai selesai / STOP / owner menghentikan
  if (over && !L.forever) { await env.DB.prepare("UPDATE hs_cust SET st='gagal',upd=? WHERE id=?").bind(now, x.id).run(); await log(env, x.id, 'sys', 'Batas follow-up tercapai — perlu sentuhan manusia'); return 'gagal'; }
  const msg = await compose(env, C, x, origin, pk), r = await deliver(env, C, x, msg, x.kind == 'perpanjang' ? 'Pengingat perpanjang paket ' + ((PRODS[x.prod] || {}).n || '') : 'Panduan mulai memakai ' + ((PRODS[x.prod] || {}).n || ''), '', (x.fu_n || 0) >= L.waMax ? 'wa' : ''); await log(env, x.id, 'ai', r.e ? msg + '\n\n[' + r.e + ']' : msg, r.ok, r.ch);
  const g = GAP[x.kind] || GAP.daftar, n = (x.fu_n || 0) + 1;
  await env.DB.prepare("UPDATE hs_cust SET fu_n=?,fu_next=?,st=CASE WHEN st='baru' THEN 'diarahkan' ELSE st END,upd=? WHERE id=?").bind(n, now + (r.ok ? (over ? 14 * DAY : g[n] || g[g.length - 1]) : 6 * 36e5), now, x.id).run();
  if (!r.ok && /tidak punya/.test(r.e)) await env.DB.prepare("UPDATE hs_cust SET st='gagal',upd=? WHERE id=?").bind(now, x.id).run();
  return r.ok ? 'kirim' : 'gagal kirim';
}
// jam kirim wajar: 08.00–20.00 WIB
const okHour = (now) => { const h = new Date(now + 7 * 36e5).getUTCHours(); return h >= 8 && h < 20; };
export async function lifeCron(env, C, pkgAll, now) {
  const L = lifeCfg(C); if (!L.on) return;
  const origin = C.agent_origin || 'https://aplikasi-kasir-pos-gratis--apk.muchlis7771.workers.dev', pk = pkgAll();
  // semua calon pembeli dari AI Leads yang punya kontak (pemesan web, chat web, tempelan berisi nomor) otomatis masuk follow-up AI — tidak menunggu admin
  const AL = (await env.DB.prepare("SELECT * FROM agent_leads WHERE st='baru' AND t>? AND ((phone IS NOT NULL AND phone!='') OR note LIKE 'tgid:%') AND txt NOT LIKE '%PENGUJI%' AND txt NOT LIKE '%[tes]%' ORDER BY id DESC LIMIT 40").bind(now - 30 * DAY).all()).results;
  for (const a of AL) {
    const ph = normPhone(a.phone), prod = GUIDE[a.prod] ? a.prod : 'jpos'; if (!ph) continue;
    const r = await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,st,fu_n,fu_next,src,note,t,upd) VALUES(?,?,?,'daftar',?,?,'baru',0,?,?,?,?,?)").bind('lead:' + a.h, rndTk(), prod, clip(String(a.author || '').split(' · ')[0].split(' (')[0], 60), ph, now, 'AI Leads: ' + clip(a.src, 30), clip(a.summary, 200), now, now).run();
    await env.DB.prepare("UPDATE agent_leads SET st='dikontak',note=COALESCE(note,'')||' · follow-up AI otomatis',upd=? WHERE id=?").bind(now, a.id).run();
  }
  if (L.exp) { // toko J-POS yang paketnya habis ≤7 hari lagi / baru habis ≤3 hari
    const S = (await env.DB.prepare("SELECT id,name,owner,phone,email,exp,tier FROM stores WHERE exp BETWEEN ? AND ? AND COALESCE(plan,'') NOT LIKE 'lifetime%' LIMIT 50").bind(now - 3 * DAY, now + 7 * DAY).all()).results;
    for (const s of S) { const ph = normPhone(s.phone); await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,email,ref,tier,exp0,st,fu_n,fu_next,src,t,upd) VALUES(?,?,?,?,?,?,?,?,?,?,'baru',0,?,?,?,?)").bind('exp:' + s.id + ':' + s.exp, rndTk(), 'jpos', 'perpanjang', clip(s.owner || s.name, 60), ph, okEmail(s.email), s.id, s.tier || 'high', s.exp, Math.max(now, s.exp - 7 * DAY), 'otomatis: paket habis', now, now).run(); }
  }
  if (L.dl) { // pengunduh APK dari website (sudah meninggalkan nomor WA)
    const D = (await env.DB.prepare('SELECT id,app,name,phone,t FROM dlleads WHERE t>? ORDER BY id DESC LIMIT 40').bind(now - 2 * DAY).all()).results;
    for (const d of D) { const ph = normPhone(d.phone); if (!ph) continue; await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,st,fu_n,fu_next,src,t,upd) VALUES(?,?,?,?,?,?,'baru',0,?,?,?,?)").bind('dl:' + d.id, rndTk(), PRODS[d.app] ? d.app : 'jpos', 'daftar', clip(d.name, 60), ph, (d.t || now) + 2 * 36e5, 'otomatis: unduh APK', d.t || now, now).run(); }
  }
  if (L.exp) { // pengguna aplikasi HomeTech lain yang masa aktifnya mau habis (data dari /api/hub/users)
    const H = (await env.DB.prepare('SELECT * FROM hub_users WHERE exp BETWEEN ? AND ? LIMIT 50').bind(now - 3 * DAY, now + 7 * DAY).all()).results;
    for (const h of H) { const ph = normPhone(h.phone), em = okEmail(h.email), tg = tgList(h.tg); if (!ph && !em && !tg.length) continue; await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,email,tg,app_uid,exp0,st,fu_n,fu_next,src,t,upd) VALUES(?,?,?,'perpanjang',?,?,?,?,?,?,'baru',0,?,?,?,?)").bind('hub:' + h.app + ':' + h.uid + ':' + h.exp, rndTk(), h.app, clip(h.name, 60), ph, em, JSON.stringify(tg), h.uid, h.exp, Math.max(now, h.exp - 7 * DAY), 'otomatis: paket ' + h.app + ' habis', now, now).run(); }
  }
  if (!okHour(now)) return;
  if (L.ref) { // pelanggan aktif = sumber calon pembeli baru: ajakan referral tiap 30 hari lewat chat aplikasi (bukan WA)
    const S = (await env.DB.prepare("SELECT s.id,s.owner,s.name FROM stores s LEFT JOIN ref_camp r ON r.sid=s.id WHERE s.status='active' AND s.exp>? AND s.created<? AND (r.t IS NULL OR r.t<?) LIMIT 30").bind(now, now - 7 * DAY, now - 30 * DAY).all()).results;
    for (const s of S) {
      const link = origin + '/index.html?m=reg&ref=' + s.id, msg = `Halo ${clip(s.owner || s.name, 40)} 👋 terima kasih sudah memakai J-POS dari HomeTech.\nPunya teman/kenalan pemilik toko, warung, grosir, kafe atau distributor? Bagikan link ini — mereka bisa coba gratis 30 hari:\n${link}\nAplikasi HomeTech lain (CCTV HP bekas, kontrol HP anak, analisa saham): ${origin}/promo/ · ${C.lynk || 'https://lynk.id/mucus'}\nJumlah teman yang daftar lewat link Anda bisa dilihat di Pengaturan → Referral. 🙏`;
      try { await env.DB.prepare('INSERT INTO chat(room,sid,sn,un,tx,t) VALUES(?,?,?,?,?,?)').bind('tk:' + s.id, 'hq', 'HomeTech', 'Asisten HomeTech', clip(msg, 500), now).run(); } catch (e) { }
      await env.DB.prepare('INSERT INTO ref_camp(sid,t,n) VALUES(?,?,1) ON CONFLICT(sid) DO UPDATE SET t=excluded.t,n=n+1').bind(s.id, now).run();
    }
  }
  const Q = (await env.DB.prepare(`SELECT * FROM hs_cust WHERE st IN ('baru','diarahkan','bayar') AND fu_next<=? ORDER BY fu_next LIMIT 25`).bind(now).all()).results;
  for (const x of Q) { try { await step(env, C, x, origin, pk, now); } catch (e) { console.error('life', e && e.message); } }
  // cek selesai untuk yang menunggu tapi belum jatuh tempo follow-up (supaya status cepat berubah)
  const W = (await env.DB.prepare("SELECT * FROM hs_cust WHERE st IN ('diarahkan','bayar','cek') AND prod='jpos' AND fu_next>? LIMIT 50").bind(now).all()).results;
  for (const x of W) if (await done(env, x)) { await env.DB.prepare("UPDATE hs_cust SET st='selesai',upd=? WHERE id=?").bind(now, x.id).run(); await log(env, x.id, 'sys', '✅ Selesai terdeteksi otomatis'); }
}
const rndTk = () => [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
// ===== publik: wizard di website HomeTech =====
export async function lifePublic(x) {
  const { env, p, M, b, u, ip, J, limited, C, pkgAll, origin } = x, now = Date.now();
  if (p == '/api/hs/products' && M == 'GET') {
    const pk = pkgAll(); return J({ prods: Object.fromEntries(Object.entries(PRODS).filter(([k]) => GUIDE[k]).map(([k, v]) => [k, { n: v.n, d: v.d, daftar: guideOf(k, 'daftar', origin), perpanjang: guideOf(k, 'perpanjang', origin) }])), pkg: Object.fromEntries(Object.entries(pk).map(([k, v]) => [k, { n: v.n, pr: v.pr, max: v.max }])), months: MONTHS, wa: C.wa || '' });
  }
  if (p == '/api/hs/start' && M == 'POST') {
    if (b.website) return J({ ok: 1 });
    if (await limited(env, 'hs:' + ip, 8, 36e5)) return J({ e: 'Terlalu banyak permintaan. Coba lagi nanti.' }, 429);
    const prod = GUIDE[b.prod] ? b.prod : '', kind = b.kind == 'perpanjang' ? 'perpanjang' : 'daftar', name = clip(String(b.name || '').replace(/[<>\u0000-\u001f]/g, '').trim(), 60), phone = normPhone(b.phone);
    if (!prod) return J({ e: 'Pilih aplikasinya dulu' }, 400); if (name.length < 2) return J({ e: 'Isi nama Anda' }, 400); if (!phone) return J({ e: 'Isi nomor WhatsApp yang benar (mis. 0812…)' }, 400);
    const email = okEmail(b.email); const pk = pkgAll(); let ref = '', exp0 = null, inv = null, stores = null, tier = null, mo = null, note = clip(String(b.note || '').trim(), 300);
    if (prod == 'jpos' && kind == 'perpanjang') {
      const tail = phone.slice(-9), q = String(b.store || '').trim();
      const L = (await env.DB.prepare("SELECT id,name,exp,tier FROM stores WHERE id=? OR replace(replace(phone,'-',''),' ','') LIKE ? ORDER BY created DESC LIMIT 5").bind(q || '-', '%' + tail).all()).results;
      if (!L.length) return J({ e: 'Toko dengan nomor WhatsApp / kode toko itu tidak ditemukan. Isi nomor WA pemilik yang dipakai saat daftar, atau kode toko (lihat di Pengaturan aplikasi).' }, 404);
      const s = L.find((r) => r.id == b.sid) || (L.length == 1 ? L[0] : null);
      if (!s) return J({ pick: L.map((r) => ({ id: r.id, name: r.name.replace(/(.{3}).+/, '$1…'), exp: r.exp })) });
      tier = pk[b.tier] ? b.tier : s.tier || 'high'; mo = MONTHS.includes(+b.months) ? +b.months : 1;
      try { inv = await makeInv(env, C, pk, s.id, tier, mo, 'web'); } catch (e) { note = (note ? note + ' · ' : '') + e.message; }
      ref = s.id; exp0 = s.exp; stores = { name: s.name, exp: s.exp };
    }
    const tk = rndTk(), cyc = 'web:' + phone + ':' + prod + ':' + kind + ':' + new Date(now).toISOString().slice(0, 10);
    await env.DB.prepare("INSERT INTO hs_cust(cyc,tk,prod,kind,name,phone,ref,tier,months,inv,exp0,st,fu_n,fu_next,src,note,t,upd,email) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?,?) ON CONFLICT(cyc) DO UPDATE SET tk=excluded.tk,name=excluded.name,email=COALESCE(excluded.email,hs_cust.email),inv=COALESCE(excluded.inv,hs_cust.inv),tier=excluded.tier,months=excluded.months,st=excluded.st,fu_n=0,fu_next=excluded.fu_next,note=excluded.note,upd=excluded.upd").bind(cyc, tk, prod, kind, name, phone, ref, tier, mo, inv, exp0, inv ? 'bayar' : 'baru', now, 'website', note, now, now, email || null).run();
    const row = await env.DB.prepare('SELECT * FROM hs_cust WHERE cyc=?').bind(cyc).first();
    // pesan WA pertama langsung (bila otomatis aktif & jam wajar), sisanya oleh cron
    let wa = 0; if (lifeCfg(C).on) { try { wa = (await step(env, C, row, origin, pk, now)) == 'kirim' ? 1 : 0; } catch (e) { } }
    const iv = await invInfo(env, inv), g = guideOf(prod, kind, origin);
    return J({ ok: 1, id: row.id, tk, steps: g.steps, link: g.link, apk: g.apk, wa, store: stores, inv: iv && { amount: iv.amount, months: iv.months, tier: (pk[iv.tier] || {}).n, bank: C.pay_bank || '', auto: !!(C.pay_moota || C.pay_key), ttl: 3 * DAY }, note: inv ? '' : note, adminWa: C.wa || '' });
  }
  if (p == '/api/hs/status' && M == 'GET') {
    const r = await env.DB.prepare('SELECT id,prod,kind,st,inv,ref,exp0,phone,t,fu_n FROM hs_cust WHERE id=? AND tk=?').bind(+u.searchParams.get('id') || 0, String(u.searchParams.get('tk') || '')).first();
    if (!r) return J({ e: 'tidak ditemukan' }, 404);
    if (OPEN.includes(r.st) && await done(env, { ...r })) { await env.DB.prepare("UPDATE hs_cust SET st='selesai',upd=? WHERE id=?").bind(now, r.id).run(); r.st = 'selesai'; }
    const iv = await invInfo(env, r.inv); return J({ st: r.st, inv: iv && { status: iv.status, amount: iv.amount } });
  }
  if (p == '/api/hs/claim' && M == 'POST') { // tombol "Saya sudah daftar / sudah bayar" di website
    const r = await env.DB.prepare('SELECT * FROM hs_cust WHERE id=? AND tk=?').bind(+b.id || 0, String(b.tk || '')).first(); if (!r) return J({ e: 'tidak ditemukan' }, 404);
    if (await done(env, r)) { await env.DB.prepare("UPDATE hs_cust SET st='selesai',upd=? WHERE id=?").bind(now, r.id).run(); return J({ ok: 1, st: 'selesai' }); }
    await env.DB.prepare("UPDATE hs_cust SET st='cek',fu_next=?,upd=? WHERE id=? AND st IN ('baru','diarahkan','bayar')").bind(now + DAY, now, r.id).run(); await log(env, r.id, 'u', '(website) Pelanggan menekan "Saya sudah selesai"');
    return J({ ok: 1, st: 'cek' });
  }
  return null;
}
// ===== pesan masuk dari pelanggan (WA, Telegram, chat aplikasi J-POS) → AI membalas & melanjutkan panduan =====
// ch: 'wa' | 'tg' | 'app'. Mengembalikan teks balasan (sudah dicatat); pengirim balasan diurus pemanggil.
export async function lifeInbound(env, C, pkgAll, x, text, ch) {
  const now = Date.now(), origin = C.agent_origin || 'https://aplikasi-kasir-pos-gratis--apk.muchlis7771.workers.dev', pk = pkgAll();
  await log(env, x.id, 'u', text, 1, { wa: 'WA', tg: 'Telegram', app: 'Chat aplikasi' }[ch] || ch);
  if (/^\s*(stop|berhenti|unsubscribe|jangan (hubungi|chat))\b/i.test(text)) { await env.DB.prepare("UPDATE hs_cust SET st='stop',upd=? WHERE id=?").bind(now, x.id).run(); const m = 'Baik, kami tidak akan menghubungi lagi. Terima kasih 🙏'; await log(env, x.id, 'ai', m, 1, ch); return m; }
  if (await done(env, x)) { await env.DB.prepare("UPDATE hs_cust SET st='selesai',upd=? WHERE id=?").bind(now, x.id).run(); x.st = 'selesai'; }
  const hist = (await env.DB.prepare('SELECT who,txt FROM hs_msg WHERE cid=? ORDER BY id DESC LIMIT 10').bind(x.id).all()).results.reverse();
  const P = PRODS[x.prod] || PRODS.jpos, g = guideOf(x.prod, x.kind, origin), iv = await invInfo(env, x.inv), kb = csCfg(C).kb.slice(0, 8).map((k) => `# ${k.t}\n${k.x}`).join('\n');
  const facts = `KASUS: ${x.kind} ${P.n}; status ${x.st}; nama ${x.name || '-'}${x.exp0 ? '; masa aktif sampai ' + new Date(x.exp0 + 288e5).toISOString().slice(0, 10) : ''}${iv ? `; tagihan ${rp(iv.amount)} status ${iv.status}` : ''}\nREKENING: ${clip(C.pay_bank || '-', 200)}\nTOKO ONLINE (lynk.id): ${C.lynk || 'https://lynk.id/mucus'}\nWA HOMETECH: ${C.wa || '-'}\nLINK: ${g.link} · APK ${g.apk} · daftar/perpanjang semua aplikasi ${origin}/promo/#daftar\nLANGKAH: ${g.steps.join(' / ')}\nPRODUK LAIN: ${Object.values(PRODS).map((v) => v.n + ' (' + v.d + ')').join('; ')}\nHARGA J-POS/bln: ${Object.values(pk).map((v) => v.n + ' ' + rp(v.pr)).join(', ')}\nKEBIJAKAN:\n${kb}`;
  let ans = '', flag = 'lanjut';
  if (env.AI) try {
    const raw = await aiRun(env, MODELS, { messages: [{ role: 'system', content: `Kamu asisten HomeTech. Pandu pelanggan sampai selesai ${x.kind == 'perpanjang' ? 'perpanjang paket' : 'mendaftar'}. Jawab singkat (maks 4 kalimat), ramah, bahasa Indonesia santai-sopan, pahami singkatan. Jawab HANYA dari FAKTA; jangan mengarang harga/promo/janji. Bila pelanggan bilang sudah daftar/sudah bayar → status "klaim_selesai". Bila marah, minta refund, nego harga, masalah pembayaran atau minta bicara dengan orang → status "butuh_admin". Balas JSON satu baris: {"jawab":"...","status":"lanjut|klaim_selesai|butuh_admin"}\nFAKTA:\n${facts}` }, ...hist.slice(0, -1).map((m) => ({ role: m.who == 'u' ? 'user' : 'assistant', content: clip(m.txt, 500) })), { role: 'user', content: text }], max_tokens: 300, temperature: 0.3 });
    const mm = String(raw).match(/\{[\s\S]*\}/); const j = mm ? JSON.parse(mm[0]) : { jawab: raw }; ans = clip(j.jawab || '', 900).trim(); flag = ['klaim_selesai', 'butuh_admin'].includes(j.status) ? j.status : 'lanjut';
    if (!okNums(ans, facts)) ans = '';
  } catch (e) { }
  if (!ans) ans = `Terima kasih ${x.name || ''} 🙏 Langkah berikutnya: ${g.steps[0]} — ${g.link}. Bila ada kendala, tim kami akan membantu.`;
  if (flag == 'klaim_selesai' && x.st != 'selesai') { await env.DB.prepare("UPDATE hs_cust SET st='cek',fu_next=?,upd=? WHERE id=?").bind(now + DAY, now, x.id).run(); if (x.prod == 'jpos' || x.app_uid) ans += '\n(Kami cek otomatis; begitu terdeteksi, paket/akun langsung aktif.)'; }
  else if (flag == 'butuh_admin') { await env.DB.prepare('UPDATE hs_cust SET esc=1,fu_next=?,upd=? WHERE id=?').bind(now + 3650 * DAY, now, x.id).run(); ans += '\n\nPesan Anda sudah kami teruskan ke tim, admin akan membalas secepatnya.'; }
  else if (OPEN.includes(x.st)) await env.DB.prepare('UPDATE hs_cust SET fu_next=?,upd=? WHERE id=?').bind(now + DAY, now, x.id).run(); // ada interaksi → follow-up berikutnya besok
  return ans;
}
const findOpen = (env, col, v) => env.DB.prepare(`SELECT * FROM hs_cust WHERE ${col} ORDER BY CASE WHEN st IN ('baru','diarahkan','bayar','cek') THEN 0 ELSE 1 END, id DESC LIMIT 1`).bind(v).first();
const live = (x) => x && (OPEN.includes(x.st) || x.st == 'gagal');
// WA masuk (webhook Fonnte untuk nomor HomeTech)
export async function lifeHook(env, req, p, J, C, pkgAll) {
  const L = lifeCfg(C), key = p.split('/').pop(); if (!L.key || key !== L.key) return J({ e: 'forbidden' }, 403);
  let d = {}; try { const ct = req.headers.get('content-type') || ''; if (ct.includes('json')) d = await req.json(); else { const f = await req.formData(); for (const [k, v] of f) d[k] = String(v); } } catch (e) { }
  const phone = normPhone(d.sender || d.from || d.pengirim), text = clip(String(d.message || d.text || d.pesan || '').trim(), 1000);
  if (!phone || !text || d.isgroup === 'true' || d.isGroup === true || String(d.sender || '').includes('@g.us')) return J({ ok: 1 });
  const now = Date.now(); let x = await findOpen(env, 'phone=?', phone);
  if (!live(x)) {
    if (!L.all) return J({ ok: 1 }); // default: chat pribadi di nomor HomeTech tidak disentuh AI
    await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,st,fu_n,fu_next,src,t,upd) VALUES(?,?,?,?,?,?,'diarahkan',0,?,?,?,?)").bind('wa:' + phone + ':' + new Date(now).toISOString().slice(0, 10), rndTk(), 'jpos', 'tanya', clip(d.name || d.pushname || '', 60), phone, now + 3650 * DAY, 'WA masuk', now, now).run();
    x = await findOpen(env, 'phone=?', phone);
  }
  const ans = await lifeInbound(env, C, pkgAll, x, text, 'wa'), r = await deliver(env, C, { phone }, ans, '', 'wa'); await log(env, x.id, 'ai', ans, r.ok, r.ch);
  return J({ ok: 1 });
}
// Telegram (bot bersama HomeTech): dipanggil sebelum tgHook; true = sudah ditangani
export async function lifeTg(env, C, pkgAll, b) {
  const m = b && b.message, text = m && typeof m.text == 'string' ? m.text.trim() : '', chat = m && m.chat && String(m.chat.id);
  if (!text || !chat || text.startsWith('/')) return false;
  const x = await findOpen(env, "tg LIKE ?", '%"' + chat + '"%');
  if (!live(x)) return false;
  const ans = await lifeInbound(env, C, pkgAll, x, clip(text, 1000), 'tg'), r = await deliver(env, C, { tg: JSON.stringify([chat]) }, ans, '', 'tg'); await log(env, x.id, 'ai', ans, r.ok, r.ch);
  return true;
}
// chat dari dalam aplikasi J-POS (ruang toko ↔ HomeTech)
export async function lifeApp(env, C, pkgAll, sid, text) {
  const x = await findOpen(env, "prod='jpos' AND ref=?", sid); if (!live(x)) return;
  const ans = await lifeInbound(env, C, pkgAll, x, clip(text, 1000), 'app'), r = await deliver(env, C, { prod: 'jpos', ref: sid }, ans, '', 'app'); await log(env, x.id, 'ai', ans, r.ok, r.ch);
}
// tahapan proses untuk monitoring Head Admin
const STAGES = { daftar: ['Masuk antrean', 'Panduan terkirim', 'Pelanggan merespons', 'Mengaku selesai', 'Terdaftar ✓'], perpanjang: ['Masuk antrean', 'Pengingat terkirim', 'Pelanggan merespons', 'Tagihan / klaim bayar', 'Aktif lagi ✓'], tanya: ['Pesan masuk', 'Dijawab AI', 'Pelanggan merespons', 'Diteruskan', 'Selesai ✓'] };
function stageOf(x) { if (x.st == 'selesai') return 4; if (x.st == 'cek' || (x.kind == 'perpanjang' && x.inv)) return 3; if (x.replies > 0) return 2; if (x.sent > 0) return 1; return 0; }
// calon pembeli dari grup Telegram menekan "Coba gratis" → masuk antrean follow-up (lewat Telegram) sampai berhasil mencoba
export async function lifeTgStart(env, o) {
  const now = Date.now(), cyc = 'tg:' + o.chat + ':' + o.prod;
  await env.DB.prepare("INSERT INTO hs_cust(cyc,tk,prod,kind,name,tg,st,fu_n,fu_next,src,note,t,upd) VALUES(?,?,?,'daftar',?,?,'diarahkan',1,?,'Telegram',?,?,?) ON CONFLICT(cyc) DO UPDATE SET st=CASE WHEN hs_cust.st IN ('selesai','stop') THEN hs_cust.st ELSE 'diarahkan' END,fu_next=excluded.fu_next,upd=excluded.upd").bind(cyc, rndTk(), o.prod, o.name || (o.uname ? '@' + o.uname : ''), JSON.stringify([String(o.chat)]), now + DAY, o.uname ? '@' + o.uname : '', now, now).run();
  const x = await env.DB.prepare('SELECT id FROM hs_cust WHERE cyc=?').bind(cyc).first();
  if (x) { await log(env, x.id, 'u', '(Telegram) menekan "Coba gratis" dari grup', 1, 'Telegram'); await log(env, x.id, 'ai', o.text, 1, 'Telegram ✓'); }
  if (o.lead) await env.DB.prepare("UPDATE agent_leads SET st='balas',upd=? WHERE id=? AND st IN ('baru','dikontak')").bind(now, o.lead).run();
}
// ===== Head Admin =====
export async function lifeAdmin(x) {
  const { env, p, M, b, J, C, cfgSet, origin, u } = x, now = Date.now();
  if (p == '/api/admin/life' && M == 'GET') {
    let L = lifeCfg(C); if (!L.key) { const k = rndTk(); await cfgSet(env, 'life_key', k); L.key = k; }
    let hk = C.hub_key; if (!hk) { hk = rndTk(); await cfgSet(env, 'hub_key', hk); }
    const f = u.searchParams.get('f') || '';
    const W = f == 'open' ? "WHERE c.st IN ('baru','diarahkan','bayar','cek')" : f == 'perlu' ? "WHERE (c.esc=1 AND c.st!='selesai') OR c.st IN ('cek','gagal')" : f ? 'WHERE c.st=?' : '';
    const [list, n, feed, hubN, ch] = await Promise.all([
      env.DB.prepare(`SELECT c.*,(SELECT txt FROM hs_msg m WHERE m.cid=c.id ORDER BY m.id DESC LIMIT 1) last,(SELECT ch FROM hs_msg m WHERE m.cid=c.id AND m.who='ai' ORDER BY m.id DESC LIMIT 1) lch,(SELECT COUNT(*) FROM hs_msg m WHERE m.cid=c.id AND m.who='ai' AND m.ok=1) sent,(SELECT COUNT(*) FROM hs_msg m WHERE m.cid=c.id AND m.who='u') replies FROM hs_cust c ${W} ORDER BY CASE WHEN c.esc=1 AND c.st!='selesai' THEN 0 WHEN c.st IN ('cek','gagal') THEN 1 WHEN c.st IN ('baru','diarahkan','bayar') THEN 2 ELSE 3 END, c.upd DESC LIMIT 200`).bind(...(f && f != 'open' && f != 'perlu' ? [f] : [])).all(),
      env.DB.prepare("SELECT SUM(CASE WHEN st IN ('baru','diarahkan','bayar','cek') THEN 1 ELSE 0 END) open,SUM(CASE WHEN st='selesai' THEN 1 ELSE 0 END) selesai,SUM(CASE WHEN (esc=1 AND st!='selesai') OR st IN ('cek','gagal') THEN 1 ELSE 0 END) perlu,SUM(CASE WHEN st='selesai' AND upd>? THEN 1 ELSE 0 END) d7,SUM(CASE WHEN kind='perpanjang' AND st IN ('baru','diarahkan','bayar','cek') THEN 1 ELSE 0 END) renew,COUNT(*) total FROM hs_cust").bind(now - 7 * DAY).first(),
      env.DB.prepare("SELECT m.who,m.txt,m.ok,m.ch,m.t,c.id cid,c.name,c.phone,c.prod,c.kind FROM hs_msg m JOIN hs_cust c ON c.id=m.cid ORDER BY m.id DESC LIMIT 40").all(),
      env.DB.prepare('SELECT app,COUNT(*) n,MAX(upd) t FROM hub_users GROUP BY app').all(),
      env.DB.prepare("SELECT ch,ok,COUNT(*) n FROM hs_msg WHERE who='ai' AND t>? GROUP BY ch,ok").bind(now - 7 * DAY).all(),
    ]);
    const rows = list.results.map((r) => ({ ...r, stage: stageOf(r) }));
    const funnel = [0, 0, 0, 0, 0]; for (const r of (await env.DB.prepare(`SELECT c.st,c.kind,c.inv,(SELECT COUNT(*) FROM hs_msg m WHERE m.cid=c.id AND m.who='ai' AND m.ok=1) sent,(SELECT COUNT(*) FROM hs_msg m WHERE m.cid=c.id AND m.who='u') replies FROM hs_cust c WHERE c.t>? AND c.kind!='tanya'`).bind(now - 30 * DAY).all()).results) { const s = stageOf(r); for (let i = 0; i <= s; i++) funnel[i]++; }
    return J({ list: rows, n, feed: feed.results, funnel, stages: STAGES, hub: hubN.results, chs: ch.results, cfg: { ...L, wa: !!C.wa_tok, waNo: C.wa || '', mail: !!C.mail_key, tg: !!C.tg_tok, bank: !!C.pay_bank, auto: !!(C.pay_moota || C.pay_key), hook: origin + '/api/wa/hook/' + L.key, hubKey: hk, hubUrl: origin + '/api/hub/users' }, prods: Object.fromEntries(Object.entries(PRODS).map(([k, v]) => [k, v.n])) });
  }
  if (p == '/api/admin/life/cfg' && M == 'PUT') { for (const k of ['on', 'dl', 'exp', 'all', 'forever', 'ref']) if (b[k] != null) await cfgSet(env, 'life_' + k, b[k] ? '1' : '0'); if (b.max != null) await cfgSet(env, 'life_max', Math.max(1, Math.min(6, +b.max || 5))); if (b.waMax != null) await cfgSet(env, 'life_wamax', Math.max(0, Math.min(5, +b.waMax || 0))); if (b.renewHub) await cfgSet(env, 'hub_key', rndTk()); return J({ ok: 1 }); }
  let m = p.match(/^\/api\/admin\/life\/(\d+)$/);
  if (m && M == 'GET') { const c = await env.DB.prepare('SELECT * FROM hs_cust WHERE id=?').bind(+m[1]).first(); const iv = c && await invInfo(env, c.inv); return J({ c, inv: iv, stages: STAGES, msgs: (await env.DB.prepare('SELECT who,txt,ok,ch,t FROM hs_msg WHERE cid=? ORDER BY id LIMIT 200').bind(+m[1]).all()).results }); }
  if (m && M == 'POST') {
    const id = +m[1];
    if (b.st && ['baru', 'diarahkan', 'bayar', 'cek', 'selesai', 'stop', 'batal', 'gagal'].includes(b.st)) await env.DB.prepare('UPDATE hs_cust SET st=?,esc=CASE WHEN ? IN (\'selesai\',\'stop\',\'batal\') THEN 0 ELSE esc END,fu_n=CASE WHEN ?=\'diarahkan\' THEN 0 ELSE fu_n END,fu_next=CASE WHEN ?=\'diarahkan\' THEN ? ELSE fu_next END,upd=? WHERE id=?').bind(b.st, b.st, b.st, b.st, now, now, id).run();
    if (b.esc === 0) await env.DB.prepare('UPDATE hs_cust SET esc=0,fu_next=?,upd=? WHERE id=?').bind(now + DAY, now, id).run();
    if (b.now) await env.DB.prepare('UPDATE hs_cust SET fu_next=?,upd=? WHERE id=?').bind(now, now, id).run();
    if (b.text) { const c = await env.DB.prepare('SELECT * FROM hs_cust WHERE id=?').bind(id).first(); const r = await deliver(env, C, c, clip(b.text, 1000), 'Pesan dari HomeTech'); await log(env, id, 'admin', b.text, r.ok, r.ch); if (!r.ok) return J({ e: r.e }, 400); }
    return J({ ok: 1 });
  }
  return null;
}
// ===== aplikasi HomeTech lain mengirim data pengguna & kejadian (kunci X-Hub-Key dari Head Admin) =====
export async function hubIntake(env, req, p, b, J, C) {
  const k = req.headers.get('x-hub-key') || b.key || ''; if (!C.hub_key || k !== C.hub_key) return J({ e: 'Kunci hub salah' }, 403);
  const app = PRODS[b.app] && b.app != 'jpos' && b.app != 'custom' ? b.app : ''; if (!app) return J({ e: 'app harus salah satu: ' + Object.keys(PRODS).filter((a) => a != 'jpos' && a != 'custom').join(', ') }, 400);
  const now = Date.now(), tms = (v) => { const n = +v || Date.parse(v) || 0; return n && n < 1e12 ? n * 1000 : n; };
  if (p == '/api/hub/users') {
    const U = (Array.isArray(b.users) ? b.users : []).slice(0, 500); let n = 0;
    for (const x of U) { const uid = clip(String(x.id || x.uid || x.email || x.phone || ''), 80); if (!uid) continue;
      await env.DB.prepare('INSERT INTO hub_users(app,uid,name,email,phone,tg,exp,plan,t,upd) VALUES(?,?,?,?,?,?,?,?,?,?) ON CONFLICT(app,uid) DO UPDATE SET name=excluded.name,email=excluded.email,phone=excluded.phone,tg=excluded.tg,exp=excluded.exp,plan=excluded.plan,upd=excluded.upd').bind(app, uid, clip(x.name, 60), okEmail(x.email), normPhone(x.phone), JSON.stringify(tgList(Array.isArray(x.tg) ? JSON.stringify(x.tg) : x.tg)), tms(x.exp) || null, clip(x.plan, 30), tms(x.created) || now, now).run(); n++; }
    return J({ ok: 1, n });
  }
  if (p == '/api/hub/event') { // {app, uid|email|phone, type:'registered'|'renewed', exp}
    const ph = normPhone(b.phone), em = okEmail(b.email), uid = clip(String(b.uid || ''), 80);
    if (uid && b.exp) await env.DB.prepare('UPDATE hub_users SET exp=?,upd=? WHERE app=? AND uid=?').bind(tms(b.exp), now, app, uid).run();
    const r = await env.DB.prepare("UPDATE hs_cust SET st='selesai',esc=0,upd=? WHERE prod=? AND st IN ('baru','diarahkan','bayar','cek','gagal') AND ((app_uid!='' AND app_uid=?) OR (phone!='' AND phone=?) OR (email!='' AND email=?)) AND kind=?").bind(now, app, uid || '-', ph || '-', em || '-', b.type == 'renewed' ? 'perpanjang' : 'daftar').run();
    return J({ ok: 1, done: r.meta && r.meta.changes || 0 });
  }
  return J({ e: 'tidak dikenal' }, 404);
}
