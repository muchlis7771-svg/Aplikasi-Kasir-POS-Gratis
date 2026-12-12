// Monitoring grup Facebook milik owner (mis. Portal Gorontalo OK).
// Facebook tidak menyediakan API untuk membaca grup / DM dari akun pribadi (Groups API ditutup 2024),
// jadi data masuk dari owner: tempel teks postingan & komentar, atau unggah tangkapan layar → AI membaca,
// mengelompokkan anggota (penjual aktif, pencari barang, aktif berkomentar), menulis draf pesan pribadi.
// Pesan dikirim owner sendiri (Salin & buka) — aktivitas AI dicatat di log supaya bisa dipantau.
import { aiRun } from './agent.js';
import { normPhone } from './life.js';

export const FSCHEMA = [
  'CREATE TABLE IF NOT EXISTS fb_mem(id INTEGER PRIMARY KEY AUTOINCREMENT,nkey TEXT UNIQUE,name TEXT,jual INTEGER DEFAULT 0,cari INTEGER DEFAULT 0,kom INTEGER DEFAULT 0,items TEXT,last_txt TEXT,wa TEXT,prof TEXT,st TEXT DEFAULT \'baru\',draft TEXT,note TEXT,first_t INTEGER,last_t INTEGER,upd INTEGER)',
  'CREATE TABLE IF NOT EXISTS fb_act(id INTEGER PRIMARY KEY AUTOINCREMENT,t INTEGER,mid INTEGER,name TEXT,kind TEXT,item TEXT,txt TEXT,h TEXT UNIQUE)',
  'CREATE TABLE IF NOT EXISTS fb_log(id INTEGER PRIMARY KEY AUTOINCREMENT,t INTEGER,act TEXT,name TEXT,detail TEXT)',
];
const clip = (s, n) => String(s == null ? '' : s).slice(0, n), DAY = 864e5;
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
const JUAL = /\b(jual|dijual|jualan|ready|redy|open\s?order|open\s?po|pre\s?order|harga|hrg|rp\.?\s?\d|\d+\s?(rb|ribu|k)\b|cod|stok|stock|promo|diskon|grosir|ecer|murah|ongkir|minat|order|pesan\s(sekarang|disini)|wa\s?:?\s?0|hub(ungi)?\s?0|bisa\s(antar|kirim)|siap\s(antar|kirim)|lapak|toko\s?kami|kami\s(jual|sedia)|sedia|menerima\spesanan)\b/i;
const CARI = /\b(cari|mencari|nyari|butuh|dibutuhkan|perlu|ada\s(yang|yg)\s(jual|punya|tau)|wtb|info\s(tempat|toko|penjual|harga)|dimana\s(beli|ada)|di\smana\s(beli|ada)|rekomendasi|rekomen|minta\sinfo|tanya\sharga|mau\sbeli|ingin\sbeli|pengen\sbeli|siapa\s(yang|yg)\sjual)\b/i;
const NOISE = /^(suka|balas|bagikan|komentar|ikuti|follow|lihat\s.*|tulis komentar.*|\d+\s?(m|j|h|mg|th|mnt|jam|hari|minggu)|baru saja|kemarin|·|edited|diedit|penulis|admin|moderator|top fan|penggemar berat|kontributor.*|anggota baru|\d+ komentar|\d+ kali dibagikan|semua reaksi.*|\d+)$/i;
const nkey = (n) => String(n || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const hash = (s) => { let h = 0; for (const c of String(s)) h = (h * 31 + c.charCodeAt(0)) | 0; return String(h >>> 0); };
async function log(env, act, name, detail) { await env.DB.prepare('INSERT INTO fb_log(t,act,name,detail) VALUES(?,?,?,?)').bind(Date.now(), act, clip(name, 80), clip(detail, 300)).run(); }
const kindOf = (t) => (CARI.test(t) ? 'cari' : JUAL.test(t) ? 'jual' : 'kom');
const phoneIn = (t) => { const m = String(t).match(/(\+?62|0)8[\d\s.-]{7,14}\d/); return m ? normPhone(m[0]) : ''; };

// pembaca cadangan tanpa AI: nama = baris pendek berhuruf kapital, isi = baris-baris sesudahnya
function heur(text) {
  const L = String(text).split(/\r?\n/).map((s) => s.trim()).filter((s) => s && !NOISE.test(s)), out = []; let cur = null;
  const isName = (s) => s.length >= 3 && s.length <= 40 && !/[.!?:,]$/.test(s) && !/\d{3}/.test(s) && /^[A-ZÀ-ɏ'][\wÀ-ɏ'’.\- ]+$/.test(s) && s.split(' ').length <= 5 && s.split(' ').every((w) => /^[A-ZÀ-ɏ'’]/.test(w) || /^(bin|binti|al|de|van|da)$/.test(w));
  for (const s of L) { if (isName(s)) { if (cur && cur.teks) out.push(cur); cur = { nama: s, teks: '' }; } else if (cur) cur.teks = (cur.teks + ' ' + s).trim(); }
  if (cur && cur.teks) out.push(cur);
  return out.map((o) => ({ nama: o.nama, jenis: kindOf(o.teks), barang: '', ringkas: clip(o.teks, 200) }));
}
async function extract(env, text) {
  let arr = null;
  if (env.AI) try {
    const raw = await aiRun(env, MODELS, { messages: [{ role: 'system', content: 'Kamu membaca teks salinan grup Facebook jual-beli Indonesia (postingan & komentar, kadang berantakan: ada "Suka", "Balas", waktu "2 j"). Untuk SETIAP postingan/komentar keluarkan: nama penulis, jenis ("jual" = menawarkan/menjual barang/jasa, "cari" = mencari/butuh/menanyakan barang, "kom" = komentar biasa/lainnya), barang (singkat, boleh kosong), ringkas (≤20 kata). Jangan mengarang nama. Balas HANYA JSON array: [{"nama":"","jenis":"jual|cari|kom","barang":"","ringkas":""}]' }, { role: 'user', content: clip(text, 9000) }], max_tokens: 1800, temperature: 0.1 });
    const m = String(raw).match(/\[[\s\S]*\]/); if (m) arr = JSON.parse(m[0]);
  } catch (e) { }
  if (!Array.isArray(arr) || !arr.length) arr = heur(text);
  return arr.filter((o) => o && o.nama && String(o.nama).length <= 60).map((o) => ({ nama: clip(String(o.nama).trim(), 60), jenis: ['jual', 'cari', 'kom'].includes(o.jenis) ? o.jenis : kindOf(o.ringkas || ''), barang: clip(o.barang || '', 60), ringkas: clip(o.ringkas || '', 240) }));
}
// tangkapan layar → teks (model penglihatan Workers AI)
async function ocr(env, b64) {
  const bytes = Uint8Array.from(atob(String(b64).replace(/^data:[^,]+,/, '')), (c) => c.charCodeAt(0));
  const prompt = 'Salin semua teks yang terlihat di tangkapan layar grup Facebook ini apa adanya: nama penulis di baris sendiri, lalu isi postingan/komentarnya. Tanpa penjelasan.';
  const tries = [
    async () => { const run = () => env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', { messages: [{ role: 'user', content: prompt }], image: [...bytes], max_tokens: 1500 }); try { return await run(); } catch (e) { if (/agree/i.test(String(e.message))) { await env.AI.run('@cf/meta/llama-3.2-11b-vision-instruct', { prompt: 'agree' }); return await run(); } throw e; } },
    async () => env.AI.run('@cf/meta/llama-4-scout-17b-16e-instruct', { messages: [{ role: 'user', content: [{ type: 'text', text: prompt }, { type: 'image_url', image_url: { url: 'data:image/jpeg;base64,' + String(b64).replace(/^data:[^,]+,/, '') } }] }], max_tokens: 1500 }),
  ];
  let err = '';
  for (const f of tries) { try { const o = await f(); const t = o && (o.response || (o.choices && o.choices[0] && o.choices[0].message && o.choices[0].message.content)); if (t && String(t).trim().length > 10) return String(t); } catch (e) { err = String(e.message || e); } }
  throw new Error('Gambar belum bisa dibaca AI' + (err ? ' (' + clip(err, 120) + ')' : '') + ' — coba salin teksnya lalu tempel.');
}
async function ingest(env, items, src) {
  const now = Date.now(); let nw = 0, nm = 0;
  for (const o of items) {
    const k = nkey(o.nama); if (!k) continue; const h = hash(k + '|' + o.ringkas);
    const ins = await env.DB.prepare('INSERT OR IGNORE INTO fb_act(t,name,kind,item,txt,h) VALUES(?,?,?,?,?,?)').bind(now, o.nama, o.jenis, o.barang, o.ringkas, h).run();
    if (!ins.meta || !ins.meta.changes) continue; nw++;
    const wa = phoneIn(o.ringkas), col = o.jenis == 'jual' ? 'jual' : o.jenis == 'cari' ? 'cari' : 'kom';
    const ex = await env.DB.prepare('SELECT id,items FROM fb_mem WHERE nkey=?').bind(k).first();
    if (!ex) { nm++; await env.DB.prepare(`INSERT INTO fb_mem(nkey,name,${col},items,last_txt,wa,first_t,last_t,upd) VALUES(?,?,1,?,?,?,?,?,?)`).bind(k, o.nama, JSON.stringify(o.barang ? [o.barang] : []), o.ringkas, wa, now, now, now).run(); }
    else { let it = []; try { it = JSON.parse(ex.items || '[]'); } catch (e) { } if (o.barang && !it.includes(o.barang)) it = [o.barang, ...it].slice(0, 8); await env.DB.prepare(`UPDATE fb_mem SET ${col}=${col}+1,items=?,last_txt=?,wa=CASE WHEN ?!='' THEN ? ELSE wa END,last_t=?,upd=? WHERE id=?`).bind(JSON.stringify(it), o.ringkas, wa, wa, now, now, ex.id).run(); }
    await env.DB.prepare('UPDATE fb_act SET mid=(SELECT id FROM fb_mem WHERE nkey=?) WHERE h=?').bind(k, h).run();
  }
  await log(env, 'baca', '', `${src}: ${items.length} postingan/komentar dibaca, ${nw} baru, ${nm} anggota baru`);
  return { read: items.length, new: nw, members: nm };
}
async function draft(env, C, m, origin) {
  let it = []; try { it = JSON.parse(m.items || '[]'); } catch (e) { }
  const web = (origin || '') + '/promo/?src=fb', lynk = C.lynk || 'https://lynk.id/mucus', grp = C.fb_name || 'Portal Gorontalo OK';
  const tujuan = m.jual >= m.cari ? `Dia sering berjualan (${it.join(', ') || 'barang'}). Tawarkan J-POS dari HomeTech: aplikasi kasir & stok di HP, catat penjualan/utang/stok, laporan laba otomatis, gratis coba 30 hari, paket mulai Rp25.000/bulan. Link: ${web}` : `Dia sedang mencari ${it.join(', ') || 'barang'}. Bantu dulu: sarankan posting di ${grp} pada hari promosi supaya penjual menawarkan; sebut santai bahwa kalau punya usaha ada aplikasi kasir gratis coba dari HomeTech: ${web}`;
  const sys = `Kamu admin grup Facebook "${grp}" (Gorontalo) sekaligus tim HomeTech. Tulis SATU pesan pribadi Messenger yang ramah, personal, singkat (≤60 kata), bahasa Indonesia santai-sopan, sebut nama depannya & hal yang dia posting. Bukan spam: tidak ada huruf kapital berlebihan, tanpa banyak emoji (maks 2). Akhiri dengan pertanyaan ringan. Hanya teks pesannya.`;
  let t = '';
  if (env.AI) try { t = (await aiRun(env, MODELS, { messages: [{ role: 'system', content: sys }, { role: 'user', content: `Nama: ${m.name}\nPostingan terakhir: ${m.last_txt}\n${tujuan}` }], max_tokens: 220, temperature: 0.6 })).trim().replace(/^"|"$/g, ''); } catch (e) { }
  if (!t) t = m.jual >= m.cari ? `Halo Kak ${m.name.split(' ')[0]}, saya admin ${grp}. Lihat jualannya ramai, mantap! Kalau butuh catat penjualan, stok & utang pelanggan di HP, coba J-POS dari HomeTech — gratis 30 hari: ${web}. Selama ini pencatatannya masih manual, Kak?` : `Halo Kak ${m.name.split(' ')[0]}, saya admin ${grp}. Sudah ketemu ${it[0] || 'barangnya'}? Coba posting lagi di hari promosi, biasanya penjual langsung menawarkan. Kalau Kakak punya usaha, ada aplikasi kasir gratis coba juga: ${web}`;
  return t;
}
async function enroll(env, m, wa) {
  const ph = normPhone(wa); if (!ph) return false; const now = Date.now(), tk = [...crypto.getRandomValues(new Uint8Array(12))].map((b) => b.toString(16).padStart(2, '0')).join('');
  await env.DB.prepare("INSERT OR IGNORE INTO hs_cust(cyc,tk,prod,kind,name,phone,st,fu_n,fu_next,src,note,t,upd) VALUES(?,?,?,'daftar',?,?,'baru',0,?,?,?,?,?)").bind('fb:' + m.id, tk, 'jpos', clip(m.name, 60), ph, now, 'Grup FB', clip(m.last_txt, 200), now, now).run();
  return true;
}
export async function fbAdmin(x) {
  const { env, p, M, b, J, C, cfgSet, origin } = x; if (!p.startsWith('/api/admin/fbg')) return null;
  if (p == '/api/admin/fbg' && M == 'GET') {
    const q = (sql, ...a) => env.DB.prepare(sql).bind(...a).all().then((r) => r.results), one = (sql, ...a) => env.DB.prepare(sql).bind(...a).first(), d7 = Date.now() - 7 * DAY;
    const n = await one(`SELECT COUNT(*) total, SUM(jual>0) penjual, SUM(cari>0) pencari, SUM(last_t>?) aktif7, SUM(st='draf') draf, SUM(st IN ('dikirim','balas','daftar')) dikirim, SUM(st IN ('balas','daftar')) balas, SUM(st='daftar') daftar, SUM(wa!='' AND wa IS NOT NULL) wa FROM fb_mem`, d7);
    const sel = 'SELECT id,name,jual,cari,kom,items,last_txt,wa,prof,st,draft,last_t FROM fb_mem WHERE st!=\'abaikan\'';
    return J({ grp: { url: C.fb_url || 'https://www.facebook.com/share/g/18toKsuiee/', name: C.fb_name || 'Portal Gorontalo OK' }, n,
      jual: await q(sel + ' AND jual>0 ORDER BY jual*3+kom DESC, last_t DESC LIMIT 40'),
      cari: await q(sel + ' AND cari>0 ORDER BY cari*3+kom DESC, last_t DESC LIMIT 40'),
      aktif: await q(sel + ' ORDER BY (jual+cari+kom) DESC, last_t DESC LIMIT 40'),
      acts: await q('SELECT t,name,kind,item,txt FROM fb_act ORDER BY id DESC LIMIT 30'),
      items: await q("SELECT item, kind, COUNT(*) n FROM fb_act WHERE item!='' AND t>? GROUP BY lower(item),kind ORDER BY n DESC LIMIT 12", Date.now() - 30 * DAY),
      log: await q('SELECT t,act,name,detail FROM fb_log ORDER BY id DESC LIMIT 40') });
  }
  if (p == '/api/admin/fbg/cfg' && M == 'POST') { if (b.url != null) await cfgSet(env, 'fb_url', clip(b.url, 200)); if (b.name != null) await cfgSet(env, 'fb_name', clip(b.name, 80)); return J({ ok: 1 }); }
  if (p == '/api/admin/fbg/paste' && M == 'POST') { const t = String(b.text || ''); if (t.trim().length < 10) return J({ error: 'Teks terlalu pendek' }, 400); return J({ ok: 1, ...(await ingest(env, await extract(env, t), 'Tempel teks')) }); }
  if (p == '/api/admin/fbg/shot' && M == 'POST') { if (!env.AI) return J({ error: 'Workers AI belum aktif' }, 400); const imgs = (b.imgs || []).slice(0, 4); let all = []; for (const im of imgs) { const t = await ocr(env, im); all = all.concat(await extract(env, t)); } return J({ ok: 1, ...(await ingest(env, all, `Tangkapan layar (${imgs.length})`)) }); }
  if (p == '/api/admin/fbg/draft' && M == 'POST') { const m = await env.DB.prepare('SELECT * FROM fb_mem WHERE id=?').bind(+b.id).first(); if (!m) return J({ error: 'Anggota tidak ditemukan' }, 404); const t = await draft(env, C, m, origin); await env.DB.prepare("UPDATE fb_mem SET draft=?,st=CASE WHEN st='baru' THEN 'draf' ELSE st END,upd=? WHERE id=?").bind(t, Date.now(), m.id).run(); await log(env, 'draf', m.name, clip(t, 140)); return J({ ok: 1, draft: t }); }
  if (p == '/api/admin/fbg/st' && M == 'POST') {
    const m = await env.DB.prepare('SELECT * FROM fb_mem WHERE id=?').bind(+b.id).first(); if (!m) return J({ error: 'Anggota tidak ditemukan' }, 404);
    const st = ['baru', 'draf', 'dikirim', 'balas', 'daftar', 'abaikan'].includes(b.st) ? b.st : m.st, wa = b.wa != null ? normPhone(b.wa) : m.wa;
    await env.DB.prepare('UPDATE fb_mem SET st=?,wa=?,prof=COALESCE(?,prof),draft=COALESCE(?,draft),upd=? WHERE id=?').bind(st, wa || '', b.prof != null ? clip(b.prof, 200) : null, b.draft != null ? clip(b.draft, 1000) : null, Date.now(), m.id).run();
    let fu = false; if (wa && (st == 'balas' || st == 'daftar' || b.fu)) fu = await enroll(env, m, wa);
    await log(env, st, m.name, { dikirim: 'Pesan dikirim owner', balas: 'Membalas', daftar: 'Mendaftar / mencoba', abaikan: 'Diabaikan', baru: 'Dikembalikan', draf: 'Draf' }[st] + (fu ? ' · masuk follow-up AI (WA ' + wa + ')' : ''));
    return J({ ok: 1, fu });
  }
  return null;
}
