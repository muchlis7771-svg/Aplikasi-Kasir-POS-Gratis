// HomeTech AI Customer Service untuk chat website.
// - Paham bahasa santai/singkatan & keluhan (Workers AI), menjawab HANYA dari data bisnis (katalog, harga, dokumen SOP/kebijakan
//   yang diisi Head Admin, versi aplikasi) → kalau datanya tidak ada, AI bilang tidak tahu & meneruskan ke tim (tidak mengarang).
// - Menjual: rekomendasi produk, estimasi biaya dihitung SERVER (bukan oleh AI), arahkan ke form pesan / WhatsApp sales.
// - Eskalasi: kasus sensitif/negosiasi → riwayat dirangkum AI, diteruskan ke Head Admin; AI diam selama manusia menangani.
import { PRODS, aiRun } from './agent.js';
export const CSSCHEMA = [
  "CREATE TABLE IF NOT EXISTS cs_esc(cid TEXT PRIMARY KEY,t INTEGER,reason TEXT,summary TEXT,phone TEXT,name TEXT,st TEXT DEFAULT 'baru',upd INTEGER)",
];
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-3.1-8b-instruct-fast'], clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const MONTHS = [1, 3, 6, 12], rp = (n) => 'Rp' + Math.round(n).toLocaleString('id-ID');
// pemicu eskalasi pasti (tanpa menunggu AI): marah, uang kembali, tuduhan, hukum, nego harga, data hilang, minta orang
const ESC_RX = /(refund|uang (saya )?kembali|balikin (duit|uang)|kecewa|marah|kesal|penipu|nipu|tipu|scam|lapor(kan)? (polisi|ke)|pengacara|somasi|hukum|data (saya )?hilang|hilang semua|\brugi\b|\bnego(siasi)?\b|\btawar\b|diskon (khusus|besar)|harga (khusus|spesial|teman)|kontrak|invoice perusahaan|tender|bicara (dengan|sama) (orang|admin|manusia|cs)|minta (admin|manusia|cs)|admin dong|cs dong)/i;
export const KB_DEF = [
  { t: 'Masa coba & aktivasi', x: 'J-POS bisa dicoba gratis 30 hari setelah mendaftar toko. Setelah masa coba, toko diperpanjang dengan membeli paket bulanan (1, 3, 6 atau 12 bulan). Aktivasi dibantu admin lewat WhatsApp setelah pembayaran dikonfirmasi.' },
  { t: 'Cara pesan', x: 'Isi formulir Pemesanan di website (nama, nama toko, nomor WhatsApp, paket, lama berlangganan) atau tulis nama & nomor WhatsApp di chat. Tim sales menghubungi untuk aktivasi dan pembayaran.' },
  { t: 'Offline & data', x: 'J-POS tetap bisa dipakai kasir tanpa internet; data tersinkron otomatis saat online. Data disimpan di server dan dicadangkan harian.' },
  { t: 'Projek custom', x: 'HomeTech menerima pembuatan aplikasi Android, website, aplikasi desktop, bot Telegram dan backend. Harga projek custom ditentukan setelah konsultasi kebutuhan (gratis) dengan tim — AI tidak memberi harga pasti projek custom.' },
];
export function csCfg(C) {
  let kb = KB_DEF; try { if (C.cs_kb) kb = JSON.parse(C.cs_kb); } catch (e) { }
  return { on: C.cs_on !== '0', kb, persona: C.cs_persona || 'Sinta', esc: C.cs_esc !== '0' };
}
const toks = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9à-ÿ ]/g, ' ').split(/\s+/).filter((w) => w.length > 2);
// ambil dokumen paling relevan (pencocokan kata + bobot judul) — konteks untuk AI
function retrieve(kb, q, k = 4) {
  const qs = new Set(toks(q)); if (!qs.size) return kb.slice(0, k);
  return kb.map((d) => { const tw = toks(d.t), xw = toks(d.x); let s = 0; for (const w of tw) if (qs.has(w)) s += 3; for (const w of xw) if (qs.has(w)) s += 1; return { d, s: s / Math.sqrt(1 + xw.length / 40) }; })
    .sort((a, b) => b.s - a.s).filter((r, i) => r.s > 0 || i < 2).slice(0, k).map((r) => r.d);
}
// estimasi biaya dihitung di server: AI hanya mengutip angka ini
function priceTable(pk) {
  return Object.entries(pk).map(([id, p]) => `${p.n} (kode ${id}, maks ${p.max} pengguna): ${MONTHS.map((m) => m + ' bln = ' + rp(p.pr * m)).join(', ')}`).join('\n');
}
export function csEstimate(text, pk) {
  const t = String(text || '').toLowerCase(), mo = +((t.match(/(\d{1,2})\s*(bln|bulan|bl)\b/) || [])[1] || 0) || (/(setahun|1 tahun|satu tahun|tahunan)/.test(t) ? 12 : 0), users = +((t.match(/(\d{1,3})\s*(orang|org|user|pengguna|karyawan|kasir|sales|staf)/) || [])[1] || 0);
  let tier = /distributor|high|akuntansi|jurnal/.test(t) ? 'high' : /grosir|medium|sales|kanvas/.test(t) ? 'standar' : /kios|standar|kecil|warung/.test(t) ? 'biasa' : '';
  if (users) { const fit = Object.entries(pk).sort((a, b) => a[1].max - b[1].max).find(([, p]) => p.max >= users); if (fit && (!tier || pk[tier].max < users)) tier = fit[0]; }
  if (!tier || !mo) return null;
  const p = pk[tier]; return { tier, n: p.n, months: mo, users, total: p.pr * mo, per: p.pr };
}
async function aiSummary(env, hist) {
  const conv = hist.map((m) => (m.who == 'v' ? 'Pelanggan: ' : m.who == 'a' ? 'Admin: ' : 'AI: ') + m.txt).join('\n').slice(-5000);
  if (!env.AI) return clip(hist.filter((m) => m.who == 'v').map((m) => m.txt).join(' / '), 600);
  try { const r = await aiRun(env, MODELS, { messages: [{ role: 'system', content: 'Rangkum percakapan customer service ini untuk agen manusia dalam bahasa Indonesia, maks 5 poin singkat: siapa pelanggan & kontaknya (jika ada), produk/kebutuhan, masalah/keluhan utama, apa yang sudah dijawab, apa yang harus dilakukan agen berikutnya.' }, { role: 'user', content: conv }], max_tokens: 300, temperature: 0.2 }); return clip(r, 1500) || clip(conv, 600); } catch (e) { return clip(conv, 600); }
}
async function escalate(env, cid, reason, hist, name) {
  const phone = ((hist.filter((m) => m.who == 'v').map((m) => m.txt).join(' ').match(/(?:\+?62|0)8\d{7,12}/) || [])[0] || '');
  const sum = await aiSummary(env, hist), now = Date.now();
  await env.DB.prepare("INSERT INTO cs_esc(cid,t,reason,summary,phone,name,st,upd) VALUES(?,?,?,?,?,?,'baru',?) ON CONFLICT(cid) DO UPDATE SET reason=excluded.reason,summary=excluded.summary,phone=COALESCE(NULLIF(excluded.phone,''),cs_esc.phone),st='baru',upd=excluded.upd").bind(cid, now, clip(reason, 200), sum, phone, clip(name, 40), now).run();
}
// balasan AI untuk satu pesan pengunjung; '' = diam (manusia sedang menangani)
export async function csReply(env, C, pk, cid, txt, name, origin, appsInfo) {
  const S = csCfg(C); if (!S.on || !env.AI) return null; // null → pakai bot aturan lama
  const now = Date.now();
  const hist = (await env.DB.prepare('SELECT who,txt,t FROM wchat WHERE cid=? ORDER BY id DESC LIMIT 14').bind(cid).all()).results.reverse();
  const esc0 = await env.DB.prepare('SELECT st,upd FROM cs_esc WHERE cid=?').bind(cid).first();
  const lastAdmin = hist.filter((m) => m.who == 'a').pop();
  if (esc0 && esc0.st == 'baru') return ''; // sudah diteruskan, tunggu manusia
  if (lastAdmin && now - lastAdmin.t < 30 * 6e4) return ''; // admin sedang aktif membalas
  const wa = (C.wa || '').replace(/\D/g, ''), waUrl = wa ? 'https://wa.me/' + wa.replace(/^0/, '62') : '';
  if (S.esc && ESC_RX.test(txt)) {
    await escalate(env, cid, 'kata kunci: ' + (txt.match(ESC_RX) || [''])[0], hist, name);
    return `Mohon maaf atas ketidaknyamanannya 🙏 Supaya ditangani dengan tepat, percakapan ini sudah saya teruskan ke tim kami lengkap dengan ringkasannya — Anda tidak perlu mengulang cerita. Admin akan membalas di chat ini secepatnya${waUrl ? `, atau hubungi langsung WhatsApp ${waUrl}` : ''}.`;
  }
  const est = csEstimate(hist.filter((m) => m.who == 'v').slice(-3).map((m) => m.txt).join(' ') + ' ' + txt, pk);
  const docs = retrieve(S.kb, txt + ' ' + hist.slice(-4).map((m) => m.txt).join(' '));
  const ctx = [
    'PRODUK HOMETECH:\n' + Object.entries(PRODS).map(([id, p]) => `- ${p.n}: ${p.d}`).join('\n'),
    'HARGA PAKET J-POS (resmi, per toko):\n' + priceTable(pk),
    appsInfo ? 'VERSI APLIKASI:\n' + appsInfo : '',
    'DOKUMEN KEBIJAKAN/SOP/FAQ:\n' + docs.map((d) => `# ${d.t}\n${d.x}`).join('\n'),
    est ? `ESTIMASI DARI SISTEM (pakai angka ini persis): paket ${est.n}, ${est.months} bulan${est.users ? ', ' + est.users + ' pengguna' : ''} = ${rp(est.per)}/bulan × ${est.months} = ${rp(est.total)}` : '',
    'LINK: website ' + origin + '/promo/ · daftar / perpanjang SEMUA aplikasi (dipandu sampai selesai) ' + origin + '/promo/#daftar · formulir pesan ' + origin + '/promo/#pesan · toko online lynk.id ' + (C.lynk || 'https://lynk.id/mucus') + (waUrl ? ' · WhatsApp sales ' + waUrl : ''),
  ].filter(Boolean).join('\n\n');
  const sys = `Kamu ${S.persona}, customer service HomeTech (software house Indonesia). Gaya: ramah, empatik, singkat (maks 4 kalimat), bahasa Indonesia santai-sopan; pahami singkatan & bahasa gaul (mis. "brp"=berapa, "gk"=tidak, "hp"=handphone).
ATURAN KETAT:
1. Jawab HANYA berdasarkan KONTEKS di bawah. Jangan mengarang harga, fitur, promo, janji, tanggal atau kebijakan yang tidak tertulis.
2. Jika jawabannya tidak ada di KONTEKS, katakan jujur belum punya infonya dan tawarkan meneruskan ke tim (set "eskalasi":true).
3. Angka biaya hanya boleh dari HARGA PAKET atau ESTIMASI DARI SISTEM. Jangan menghitung sendiri angka lain.
4. Jualan dengan halus: rekomendasikan produk/paket yang paling cocok, ajak coba atau isi formulir pesan / WhatsApp sales. Minta nama & nomor WhatsApp jika pelanggan tertarik.
5. Eskalasi (true) jika: pelanggan marah/kecewa, minta refund, masalah pembayaran, data hilang, ancaman hukum, negosiasi harga/kontrak/diskon khusus, projek custom yang butuh penawaran, atau minta bicara dengan manusia.
Balas HANYA JSON satu baris: {"jawab":"<balasan untuk pelanggan>","eskalasi":false,"alasan":"<jika eskalasi>","produk":"<kode produk yang diminati atau kosong>"}
KONTEKS:
${ctx}`;
  const msgs = [{ role: 'system', content: sys }];
  for (const m of hist.slice(-10)) msgs.push({ role: m.who == 'v' ? 'user' : 'assistant', content: clip(m.txt, 600) });
  if (!hist.length || hist[hist.length - 1].txt !== txt) msgs.push({ role: 'user', content: txt });
  try {
    const raw = await aiRun(env, MODELS, { messages: msgs, max_tokens: 380, temperature: 0.25 }), mm = raw.match(/\{[\s\S]*\}/);
    let j; try { j = mm ? JSON.parse(mm[0]) : null; } catch (e) { j = null; }
    let ans = clip(j ? j.jawab : raw.replace(/\{[\s\S]*\}/, ''), 900).trim();
    // pengaman zero-hallucination: angka rupiah di jawaban harus ada di konteks resmi
    const okNums = new Set((ctx.match(/Rp[\d.]+/g) || []).map((s) => s.replace(/\D/g, '')));
    const bad = (ans.match(/Rp\s?[\d.,]+/gi) || []).some((s) => !okNums.has(s.replace(/\D/g, '')));
    if (bad || !ans) { ans = est ? `Estimasinya: paket ${est.n} ${est.months} bulan = ${rp(est.total)} (${rp(est.per)}/bulan). Mau saya bantu proses pemesanannya? Boleh tulis nama & nomor WhatsApp Anda 🙏` : 'Untuk harga resmi paket J-POS:\n' + priceTable(pk) + '\nMau saya bantu pilihkan yang paling pas? Ceritakan jenis usaha & jumlah pengguna 🙏'; }
    if (j && j.eskalasi && S.esc) { await escalate(env, cid, j.alasan || 'AI meminta bantuan manusia', [...hist, { who: 'b', txt: ans, t: now }], name); ans += '\n\n(Percakapan ini sudah saya teruskan ke tim kami beserta ringkasannya, admin akan melanjutkan di sini.)'; }
    return ans;
  } catch (e) { try { await env.DB.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('cs_err', new Date().toISOString().slice(0, 16) + ' ' + clip(e && e.message, 200)).run(); } catch (e2) { } return null; }
}
export async function csAdmin(x) {
  const { env, p, M, b, J, C, cfgSet, origin } = x;
  if (p == '/api/admin/cs' && M == 'GET') {
    const esc = (await env.DB.prepare("SELECT * FROM cs_esc ORDER BY CASE st WHEN 'baru' THEN 0 ELSE 1 END, upd DESC LIMIT 100").all()).results;
    const n = await env.DB.prepare("SELECT (SELECT COUNT(DISTINCT cid) FROM wchat WHERE t>?) conv,(SELECT COUNT(*) FROM wchat WHERE who='b' AND t>?) ai,(SELECT COUNT(*) FROM cs_esc WHERE st='baru') esc").bind(Date.now() - 7 * 864e5, Date.now() - 7 * 864e5).first();
    return J({ cfg: csCfg(C), esc, n, ai: !!env.AI, err: C.cs_err || '' });
  }
  if (p == '/api/admin/cs' && M == 'PUT') {
    if (b.on != null) await cfgSet(env, 'cs_on', b.on ? '1' : '0');
    if (b.esc != null) await cfgSet(env, 'cs_esc', b.esc ? '1' : '0');
    if (b.persona != null) await cfgSet(env, 'cs_persona', clip(String(b.persona).replace(/[^\w .'-]/g, '').trim(), 30) || 'Sinta');
    if (Array.isArray(b.kb)) await cfgSet(env, 'cs_kb', JSON.stringify(b.kb.map((d) => ({ t: clip(String(d.t || '').trim(), 80), x: clip(String(d.x || '').trim(), 3000) })).filter((d) => d.t && d.x).slice(0, 60)));
    return J({ ok: 1 });
  }
  if (p == '/api/admin/cs/test' && M == 'POST') { // uji jawaban AI dari Head Admin tanpa menyimpan percakapan
    const txt = clip(String(b.text || '').trim(), 500); if (!txt) return J({ e: 'Tulis pertanyaan' }, 400);
    const cid = 'test' + Math.random().toString(36).slice(2, 10);
    const ans = await csReply(env, { ...C, cs_on: '1', cs_esc: '0' }, x.pkgAll(), cid, txt, '', origin, '');
    return J({ ans: ans == null ? '(Workers AI belum aktif — pakai balasan otomatis lama)' : ans, est: csEstimate(txt, x.pkgAll()), esc: ESC_RX.test(txt) });
  }
  const m = p.match(/^\/api\/admin\/cs\/esc\/([\w-]{4,64})$/);
  if (m && M == 'POST') { await env.DB.prepare('UPDATE cs_esc SET st=?,upd=? WHERE cid=?').bind(b.st == 'baru' ? 'baru' : 'selesai', Date.now(), m[1]).run(); return J({ ok: 1 }); }
  return null;
}
