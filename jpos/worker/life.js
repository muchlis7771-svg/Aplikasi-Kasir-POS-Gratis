// HomeTech "Daftar & Perpanjang" otomatis + AI follow-up WhatsApp.
// Alur: pengunjung memilih produk & tujuan (daftar baru / perpanjang) di website → dipandu langkah demi langkah
//   (J-POS: tagihan perpanjang dibuat langsung, lunas = otomatis aktif lewat cek mutasi) → tercatat di Head Admin
//   → AI mengirim pesan WA (gerbang Fonnte milik Head Admin) bertahap sampai selesai, membalas WA masuk dari kontak
//   yang sedang di-follow-up, berhenti otomatis bila selesai / pelanggan membalas STOP / batas follow-up tercapai.
// Toko J-POS yang paketnya mau habis & pengunduh APK otomatis masuk antrean follow-up (bisa dimatikan).
import { PRODS, aiRun } from './agent.js';
import { csCfg } from './cs.js';
export const LSCHEMA = [
  "CREATE TABLE IF NOT EXISTS hs_cust(id INTEGER PRIMARY KEY AUTOINCREMENT,cyc TEXT UNIQUE,tk TEXT,prod TEXT,kind TEXT,name TEXT,phone TEXT,ref TEXT,tier TEXT,months INTEGER,inv INTEGER,exp0 INTEGER,st TEXT DEFAULT 'baru',esc INTEGER DEFAULT 0,fu_n INTEGER DEFAULT 0,fu_next INTEGER,src TEXT,note TEXT,t INTEGER,upd INTEGER)",
  'CREATE INDEX IF NOT EXISTS hs_cust_st ON hs_cust(st,fu_next)',
  'CREATE TABLE IF NOT EXISTS hs_msg(id INTEGER PRIMARY KEY AUTOINCREMENT,cid INTEGER,who TEXT,txt TEXT,ok INTEGER DEFAULT 1,t INTEGER)',
  'CREATE INDEX IF NOT EXISTS hs_msg_c ON hs_msg(cid,id)',
];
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
export function lifeCfg(C) { return { on: C.life_on !== '0', dl: C.life_dl !== '0', exp: C.life_exp !== '0', all: C.life_all === '1', max: Math.max(1, Math.min(6, +C.life_max || 5)), key: C.life_key || '' }; }
function guideOf(prod, kind, origin) { const g = GUIDE[prod] || GUIDE.jpos; return { link: abs(kind == 'perpanjang' && prod == 'jpos' ? '/promo/#daftar' : g.reg, origin), apk: abs(g.apk, origin), steps: g[kind == 'perpanjang' ? 'perpanjang' : 'daftar'] }; }
export async function waSend(C, phone, text) {
  const tok = C.wa_tok; if (!tok) return { ok: 0, e: 'Gerbang WhatsApp (token Fonnte) belum diatur di Head Admin' };
  try {
    const fd = new FormData(); fd.append('target', phone); fd.append('message', text); fd.append('countryCode', '62');
    const r = await fetch('https://api.fonnte.com/send', { method: 'POST', headers: { Authorization: tok }, body: fd, signal: AbortSignal.timeout(15000) });
    const j = await r.json().catch(() => ({})); return { ok: r.ok && j.status !== false ? 1 : 0, e: j.reason || j.detail || (r.ok ? '' : 'HTTP ' + r.status) };
  } catch (e) { return { ok: 0, e: clip(e.message || e, 120) }; }
}
const log = (env, cid, who, txt, ok = 1) => env.DB.prepare('INSERT INTO hs_msg(cid,who,txt,ok,t) VALUES(?,?,?,?,?)').bind(cid, who, clip(txt, 2000), ok, Date.now()).run();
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
    `Link: ${g.link}`, `Langkah: ${g.steps.map((s, i) => i + 1 + ') ' + s).join(' ')}`, `Ini follow-up ke-${(x.fu_n || 0) + 1}`, extra || ''].filter(Boolean).join('\n');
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
  if (x.prod != 'jpos') return false;
  if (x.kind == 'perpanjang' && x.ref) { const s = await env.DB.prepare('SELECT exp FROM stores WHERE id=?').bind(x.ref).first(); return !!(s && s.exp > (x.exp0 || 0) + DAY); }
  if (x.kind == 'daftar' && x.phone) { const tail = x.phone.slice(-9); const s = await env.DB.prepare("SELECT id FROM stores WHERE created>? AND replace(replace(phone,'-',''),' ','') LIKE ?").bind((x.t || 0) - DAY, '%' + tail).first(); return !!s; }
  return false;
}
async function step(env, C, x, origin, pk, now) {
  const L = lifeCfg(C);
  if (await done(env, x)) { await env.DB.prepare("UPDATE hs_cust SET st='selesai',upd=? WHERE id=?").bind(now, x.id).run(); await log(env, x.id, 'sys', '✅ Selesai terdeteksi otomatis'); if (x.fu_n) { const m = x.kind == 'perpanjang' ? `Terima kasih ${x.name || ''} 🙏 paket ${(PRODS[x.prod] || {}).n || ''} Anda sudah aktif kembali. Semoga lancar usahanya!` : `Selamat ${x.name || ''} 🎉 akun ${(PRODS[x.prod] || {}).n || ''} Anda sudah terdaftar. Kalau butuh bantuan, balas pesan ini ya.`; const r = await waSend(C, x.phone, m); await log(env, x.id, 'ai', m, r.ok); } return 'selesai'; }
  if ((x.fu_n || 0) >= L.max) { await env.DB.prepare("UPDATE hs_cust SET st='gagal',upd=? WHERE id=?").bind(now, x.id).run(); await log(env, x.id, 'sys', 'Batas follow-up tercapai — perlu sentuhan manusia'); return 'gagal'; }
  const msg = await compose(env, C, x, origin, pk), r = await waSend(C, x.phone, msg); await log(env, x.id, 'ai', r.ok ? msg : msg + '\n\n[gagal kirim: ' + r.e + ']', r.ok);
  const g = GAP[x.kind] || GAP.daftar, n = (x.fu_n || 0) + 1;
  await env.DB.prepare("UPDATE hs_cust SET fu_n=?,fu_next=?,st=CASE WHEN st='baru' THEN 'diarahkan' ELSE st END,upd=? WHERE id=?").bind(r.ok ? n : x.fu_n || 0, now + (r.ok ? (g[n] || g[g.length - 1]) : 6 * 36e5), now, x.id).run();
  return r.ok ? 'kirim' : 'gagal kirim';
}
// jam kirim wajar: 08.00–20.00 WIB
const okHour = (now) => { const h = new Date(now + 7 * 36e5).getUTCHours(); return h >= 8 && h < 20; };
export async function lifeCron(env, C, pkgAll, now) {
  const L = lifeCfg(C); if (!L.on) return;
  const origin = C.agent_origin || 'https://aplikasi-kasir-pos-gratis--apk.muchlis7771.workers.dev', pk = pkgAll();
  if (L.exp) { // toko J-POS yang paketnya habis ≤7 hari lagi / baru habis ≤3 hari
    const S = (await env.DB.prepare("SELECT id,name,owner,phone,exp,tier FROM stores WHERE exp BETWEEN ? AND ? AND COALESCE(plan,'') NOT LIKE 'lifetime%' AND phone IS NOT NULL AND phone!='' LIMIT 50").bind(now - 3 * DAY, now + 7 * DAY).all()).results;
    for (const s of S) { const ph = normPhone(s.phone); if (!ph) continue; await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,ref,tier,exp0,st,fu_n,fu_next,src,t,upd) VALUES(?,?,?,?,?,?,?,?,?,'baru',0,?,?,?,?)").bind('exp:' + s.id + ':' + s.exp, rndTk(), 'jpos', 'perpanjang', clip(s.owner || s.name, 60), ph, s.id, s.tier || 'high', s.exp, Math.max(now, s.exp - 7 * DAY), 'otomatis: paket habis', now, now).run(); }
  }
  if (L.dl) { // pengunduh APK dari website (sudah meninggalkan nomor WA)
    const D = (await env.DB.prepare('SELECT id,app,name,phone,t FROM dlleads WHERE t>? ORDER BY id DESC LIMIT 40').bind(now - 2 * DAY).all()).results;
    for (const d of D) { const ph = normPhone(d.phone); if (!ph) continue; await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,st,fu_n,fu_next,src,t,upd) VALUES(?,?,?,?,?,?,'baru',0,?,?,?,?)").bind('dl:' + d.id, rndTk(), PRODS[d.app] ? d.app : 'jpos', 'daftar', clip(d.name, 60), ph, (d.t || now) + 2 * 36e5, 'otomatis: unduh APK', d.t || now, now).run(); }
  }
  if (!okHour(now)) return;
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
    const pk = pkgAll(); let ref = '', exp0 = null, inv = null, stores = null, tier = null, mo = null, note = clip(String(b.note || '').trim(), 300);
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
    await env.DB.prepare("INSERT INTO hs_cust(cyc,tk,prod,kind,name,phone,ref,tier,months,inv,exp0,st,fu_n,fu_next,src,note,t,upd) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,0,?,?,?,?,?) ON CONFLICT(cyc) DO UPDATE SET tk=excluded.tk,name=excluded.name,inv=COALESCE(excluded.inv,hs_cust.inv),tier=excluded.tier,months=excluded.months,st=excluded.st,fu_n=0,fu_next=excluded.fu_next,note=excluded.note,upd=excluded.upd").bind(cyc, tk, prod, kind, name, phone, ref, tier, mo, inv, exp0, inv ? 'bayar' : 'baru', now, 'website', note, now, now).run();
    const row = await env.DB.prepare('SELECT * FROM hs_cust WHERE cyc=?').bind(cyc).first();
    // pesan WA pertama langsung (bila otomatis aktif & jam wajar), sisanya oleh cron
    let wa = 0; if (lifeCfg(C).on && C.wa_tok) { try { wa = (await step(env, C, row, origin, pk, now)) == 'kirim' ? 1 : 0; } catch (e) { } }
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
// ===== WA masuk (webhook Fonnte) → AI membalas kontak yang sedang dipandu =====
export async function lifeHook(env, req, p, J, C, pkgAll) {
  const L = lifeCfg(C), key = p.split('/').pop(); if (!L.key || key !== L.key) return J({ e: 'forbidden' }, 403);
  let d = {}; try { const ct = req.headers.get('content-type') || ''; if (ct.includes('json')) d = await req.json(); else { const f = await req.formData(); for (const [k, v] of f) d[k] = String(v); } } catch (e) { }
  const phone = normPhone(d.sender || d.from || d.pengirim), text = clip(String(d.message || d.text || d.pesan || '').trim(), 1000);
  if (!phone || !text || d.isgroup === 'true' || d.isGroup === true || String(d.sender || '').includes('@g.us')) return J({ ok: 1 });
  const now = Date.now(), origin = C.agent_origin || 'https://aplikasi-kasir-pos-gratis--apk.muchlis7771.workers.dev', pk = pkgAll();
  let x = await env.DB.prepare("SELECT * FROM hs_cust WHERE phone=? ORDER BY CASE WHEN st IN ('baru','diarahkan','bayar','cek') THEN 0 ELSE 1 END, id DESC LIMIT 1").bind(phone).first();
  if (!x || (!OPEN.includes(x.st) && x.st != 'gagal')) {
    if (!L.all) return J({ ok: 1 }); // default: chat pribadi Head Admin tidak disentuh AI
    await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,st,fu_n,fu_next,src,t,upd) VALUES(?,?,?,?,?,?,'diarahkan',0,?,?,?,?)").bind('wa:' + phone + ':' + new Date(now).toISOString().slice(0, 10), rndTk(), 'jpos', 'tanya', clip(d.name || d.pushname || '', 60), phone, now + 3650 * DAY, 'WA masuk', now, now).run();
    x = await env.DB.prepare('SELECT * FROM hs_cust WHERE phone=? ORDER BY id DESC LIMIT 1').bind(phone).first();
  }
  await log(env, x.id, 'u', text);
  if (/^\s*(stop|berhenti|unsubscribe|jangan (hubungi|chat))\b/i.test(text)) { await env.DB.prepare("UPDATE hs_cust SET st='stop',upd=? WHERE phone=? AND st IN ('baru','diarahkan','bayar','cek','gagal')").bind(now, phone).run(); const m = 'Baik, kami tidak akan menghubungi lagi. Terima kasih 🙏'; const r = await waSend(C, phone, m); await log(env, x.id, 'ai', m, r.ok); return J({ ok: 1 }); }
  if (await done(env, x)) { await env.DB.prepare("UPDATE hs_cust SET st='selesai',upd=? WHERE id=?").bind(now, x.id).run(); x.st = 'selesai'; }
  const hist = (await env.DB.prepare('SELECT who,txt FROM hs_msg WHERE cid=? ORDER BY id DESC LIMIT 10').bind(x.id).all()).results.reverse();
  const P = PRODS[x.prod] || PRODS.jpos, g = guideOf(x.prod, x.kind, origin), iv = await invInfo(env, x.inv), kb = csCfg(C).kb.slice(0, 8).map((k) => `# ${k.t}\n${k.x}`).join('\n');
  const facts = `KASUS: ${x.kind} ${P.n}; status ${x.st}; nama ${x.name || '-'}${x.exp0 ? '; masa aktif sampai ' + new Date(x.exp0 + 288e5).toISOString().slice(0, 10) : ''}${iv ? `; tagihan ${rp(iv.amount)} status ${iv.status}` : ''}\nREKENING: ${clip(C.pay_bank || '-', 200)}\nLINK: ${g.link} · APK ${g.apk} · website ${origin}/promo/#daftar\nLANGKAH: ${g.steps.join(' / ')}\nPRODUK LAIN: ${Object.values(PRODS).map((v) => v.n + ' (' + v.d + ')').join('; ')}\nHARGA J-POS/bln: ${Object.values(pk).map((v) => v.n + ' ' + rp(v.pr)).join(', ')}\nKEBIJAKAN:\n${kb}`;
  let ans = '', flag = 'lanjut';
  try {
    const raw = await aiRun(env, MODELS, { messages: [{ role: 'system', content: `Kamu asisten WhatsApp HomeTech. Pandu pelanggan sampai selesai ${x.kind == 'perpanjang' ? 'perpanjang paket' : 'mendaftar'}. Jawab singkat (maks 4 kalimat), ramah, bahasa Indonesia santai-sopan, pahami singkatan. Jawab HANYA dari FAKTA; jangan mengarang harga/promo/janji. Bila pelanggan bilang sudah daftar/sudah bayar → status "klaim_selesai". Bila marah, minta refund, nego harga, masalah pembayaran atau minta bicara dengan orang → status "butuh_admin". Balas JSON satu baris: {"jawab":"...","status":"lanjut|klaim_selesai|butuh_admin"}\nFAKTA:\n${facts}` }, ...hist.slice(0, -1).map((m) => ({ role: m.who == 'u' ? 'user' : 'assistant', content: clip(m.txt, 500) })), { role: 'user', content: text }], max_tokens: 300, temperature: 0.3 });
    const mm = String(raw).match(/\{[\s\S]*\}/); const j = mm ? JSON.parse(mm[0]) : { jawab: raw }; ans = clip(j.jawab || '', 900).trim(); flag = ['klaim_selesai', 'butuh_admin'].includes(j.status) ? j.status : 'lanjut';
    if (!okNums(ans, facts)) ans = '';
  } catch (e) { }
  if (!ans) ans = `Terima kasih ${x.name || ''} 🙏 Langkah berikutnya: ${g.steps[0]} — ${g.link}. Bila ada kendala, tim kami akan membantu.`;
  if (flag == 'klaim_selesai' && x.st != 'selesai') { await env.DB.prepare("UPDATE hs_cust SET st='cek',fu_next=?,upd=? WHERE id=?").bind(now + DAY, now, x.id).run(); if (x.prod == 'jpos') ans += '\n(Kami cek otomatis; begitu terdeteksi, paket/akun langsung aktif.)'; }
  else if (flag == 'butuh_admin') { await env.DB.prepare('UPDATE hs_cust SET esc=1,fu_next=?,upd=? WHERE id=?').bind(now + 3650 * DAY, now, x.id).run(); ans += '\n\nPesan Anda sudah kami teruskan ke tim, admin akan membalas secepatnya.'; }
  else if (OPEN.includes(x.st)) await env.DB.prepare('UPDATE hs_cust SET fu_next=?,upd=? WHERE id=?').bind(now + DAY, now, x.id).run(); // ada interaksi → follow-up berikutnya besok
  const r = await waSend(C, phone, ans); await log(env, x.id, 'ai', ans, r.ok);
  return J({ ok: 1 });
}
// ===== Head Admin =====
export async function lifeAdmin(x) {
  const { env, p, M, b, J, C, cfgSet, origin, u } = x, now = Date.now();
  if (p == '/api/admin/life' && M == 'GET') {
    let L = lifeCfg(C); if (!L.key) { const k = rndTk(); await cfgSet(env, 'life_key', k); L.key = k; }
    const f = u.searchParams.get('f') || '';
    const [list, n] = await Promise.all([
      env.DB.prepare(`SELECT c.*,(SELECT txt FROM hs_msg m WHERE m.cid=c.id ORDER BY m.id DESC LIMIT 1) last FROM hs_cust c ${f == 'open' ? "WHERE c.st IN ('baru','diarahkan','bayar','cek')" : f == 'perlu' ? "WHERE (c.esc=1 AND c.st!='selesai') OR c.st IN ('cek','gagal')" : f ? 'WHERE c.st=?' : ''} ORDER BY CASE WHEN c.esc=1 AND c.st!='selesai' THEN 0 WHEN c.st IN ('cek','gagal') THEN 1 WHEN c.st IN ('baru','diarahkan','bayar') THEN 2 ELSE 3 END, c.upd DESC LIMIT 200`).bind(...(f && f != 'open' && f != 'perlu' ? [f] : [])).all(),
      env.DB.prepare("SELECT SUM(CASE WHEN st IN ('baru','diarahkan','bayar','cek') THEN 1 ELSE 0 END) open,SUM(CASE WHEN st='selesai' THEN 1 ELSE 0 END) selesai,SUM(CASE WHEN (esc=1 AND st!='selesai') OR st IN ('cek','gagal') THEN 1 ELSE 0 END) perlu,SUM(CASE WHEN st='selesai' AND upd>? THEN 1 ELSE 0 END) d7,SUM(CASE WHEN kind='perpanjang' AND st IN ('baru','diarahkan','bayar','cek') THEN 1 ELSE 0 END) renew FROM hs_cust").bind(now - 7 * DAY).first(),
    ]);
    return J({ list: list.results, n, cfg: { ...L, wa: !!C.wa_tok, bank: !!C.pay_bank, auto: !!(C.pay_moota || C.pay_key), hook: origin + '/api/wa/hook/' + L.key }, prods: Object.fromEntries(Object.entries(PRODS).map(([k, v]) => [k, v.n])) });
  }
  if (p == '/api/admin/life/cfg' && M == 'PUT') { for (const k of ['on', 'dl', 'exp', 'all']) if (b[k] != null) await cfgSet(env, 'life_' + k, b[k] ? '1' : '0'); if (b.max != null) await cfgSet(env, 'life_max', Math.max(1, Math.min(6, +b.max || 5))); return J({ ok: 1 }); }
  let m = p.match(/^\/api\/admin\/life\/(\d+)$/);
  if (m && M == 'GET') return J({ msgs: (await env.DB.prepare('SELECT who,txt,ok,t FROM hs_msg WHERE cid=? ORDER BY id LIMIT 200').bind(+m[1]).all()).results });
  if (m && M == 'POST') {
    const id = +m[1];
    if (b.st && ['baru', 'diarahkan', 'bayar', 'cek', 'selesai', 'stop', 'batal', 'gagal'].includes(b.st)) await env.DB.prepare('UPDATE hs_cust SET st=?,esc=CASE WHEN ? IN (\'selesai\',\'stop\',\'batal\') THEN 0 ELSE esc END,fu_n=CASE WHEN ?=\'diarahkan\' THEN 0 ELSE fu_n END,fu_next=CASE WHEN ?=\'diarahkan\' THEN ? ELSE fu_next END,upd=? WHERE id=?').bind(b.st, b.st, b.st, b.st, now, now, id).run();
    if (b.esc === 0) await env.DB.prepare('UPDATE hs_cust SET esc=0,fu_next=?,upd=? WHERE id=?').bind(now + DAY, now, id).run();
    if (b.text) { const c = await env.DB.prepare('SELECT phone FROM hs_cust WHERE id=?').bind(id).first(); const r = await waSend(C, c.phone, clip(b.text, 1000)); await log(env, id, 'admin', b.text, r.ok); if (!r.ok) return J({ e: r.e }, 400); }
    return J({ ok: 1 });
  }
  return null;
}
