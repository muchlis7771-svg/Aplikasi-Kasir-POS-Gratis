// HomeTech AI Customer Service untuk chat website.
// - Paham bahasa santai/singkatan & keluhan (Workers AI), menjawab HANYA dari data bisnis (katalog, harga, dokumen SOP/kebijakan
//   yang diisi Head Admin, versi aplikasi) → kalau datanya tidak ada, AI bilang tidak tahu & meneruskan ke tim (tidak mengarang).
// - Menjual: rekomendasi produk, estimasi biaya dihitung SERVER (bukan oleh AI), arahkan ke form pesan / WhatsApp sales.
// - Eskalasi: kasus sensitif/negosiasi → riwayat dirangkum AI, diteruskan ke Head Admin; AI diam selama manusia menangani.
import { PRODS, aiRun } from './agent.js';
import { GUIDE } from './life.js';
import { lexSeed, lexFind } from './lex.js';
import { gemChat, gemKey } from './gem.js';
export const CSSCHEMA = [
  "CREATE TABLE IF NOT EXISTS cs_esc(cid TEXT PRIMARY KEY,t INTEGER,reason TEXT,summary TEXT,phone TEXT,name TEXT,st TEXT DEFAULT 'baru',upd INTEGER)",
];
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'], clip = (s, n) => String(s == null ? '' : s).slice(0, n);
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
// singkatan/bahasa gaul → kata baku, supaya pencarian dokumen tetap kena
const SLANG = { brp: 'berapa', brapa: 'berapa', hrg: 'harga', hrga: 'harga', gk: 'tidak', ga: 'tidak', gak: 'tidak', nggak: 'tidak', tdk: 'tidak', bs: 'bisa', bsa: 'bisa', apk: 'aplikasi', app: 'aplikasi', apps: 'aplikasi', aplikasinya: 'aplikasi', gmn: 'bagaimana', gimana: 'bagaimana', gmana: 'bagaimana', caranya: 'cara', dmn: 'dimana', dimn: 'dimana', knp: 'kenapa', napa: 'kenapa', yg: 'yang', utk: 'untuk', buat: 'untuk', sm: 'sama', dgn: 'dengan', bln: 'bulan', thn: 'tahun', hp: 'handphone', daptar: 'daftar', regis: 'daftar', register: 'daftar', registrasi: 'daftar', signup: 'daftar', login: 'masuk', log: 'masuk', perpanjangan: 'perpanjang', langganan: 'paket', price: 'harga', murah: 'harga', biaya: 'harga', tarif: 'harga', ongkos: 'harga', gratis: 'coba', trial: 'coba', free: 'coba', cctv: 'kamera', saham: 'trading', kasir: 'pos', kafe: 'jcoffe', cafe: 'jcoffe', warkop: 'jcoffe', kopi: 'jcoffe', anak: 'jagaanak', jparc: 'jagaanak', parental: 'jagaanak', excel: 'jdata', laporan: 'laporan', unduh: 'download', donlod: 'download', install: 'download', instal: 'download', pasang: 'download', printer: 'printer', print: 'printer', struk: 'printer', offline: 'offline', internet: 'offline' };
const toks0 = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9à-ÿ ]/g, ' ').split(/\s+/).filter((w) => w.length > 1);
const toks = (s) => toks0(s).map((w) => SLANG[w] || w).filter((w) => w.length > 2);
// ===== Pengetahuan semua projek: halaman website HomeTech + halaman tiap aplikasi (dibaca otomatis, disegarkan tiap 6 jam) =====
let SITE = null;
const strip = (h) => String(h || '').replace(/<(script|style|svg|noscript)[\s\S]*?<\/\1>/gi, ' ').replace(/<br\s*\/?>/gi, '\n').replace(/<\/(p|li|div|h\d|tr)>/gi, '\n').replace(/<[^>]+>/g, ' ').replace(/&nbsp;/g, ' ').replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/[ \t]+/g, ' ').replace(/\n\s*\n+/g, '\n').trim();
function chunkHtml(h, src) {
  const body = String(h || '').replace(/<head[\s\S]*?<\/head>/i, ''), out = [];
  const parts = body.split(/(?=<(?:h2|h3)\b)|(?=<div class="app")|(?=<section\b)|(?=<article\b)/i);
  for (const p of parts) { const t = strip(p); if (t.length < 50) continue; const head = t.split('\n')[0].slice(0, 80); for (let i = 0; i < t.length; i += 1100) out.push({ t: src + ': ' + head, x: t.slice(i, i + 1100), site: 1 }); }
  return out;
}
function metaOf(h) { const g = (re) => ((String(h).match(re) || [])[1] || '').trim(); return [g(/<title>([^<]*)<\/title>/i), g(/<meta name="description" content="([^"]*)"/i) || g(/<meta property="og:description" content="([^"]*)"/i)].filter(Boolean).join(' — '); }
export async function siteKb(env, origin, force) {
  if (!force && SITE && Date.now() - SITE.t < 6 * 36e5) return SITE.docs;
  let cached = null; try { const r = await env.DB.prepare("SELECT v FROM cfg WHERE k='cs_site'").first(); if (r) cached = JSON.parse(r.v); } catch (e) { }
  if (!force && cached && Date.now() - cached.t < 6 * 36e5) { SITE = cached; return cached.docs; }
  const docs = [], own = async (path, src) => { try { if (!env.ASSETS) return; const r = await env.ASSETS.fetch(new Request((origin || 'https://x') + path)); if (r.ok) docs.push(...chunkHtml(await r.text(), src)); } catch (e) { } };
  await own('/promo/index.html', 'Website HomeTech'); await own('/promo/jpos.html', 'Halaman J-POS'); await own('/promo/video.html', 'Fitur gratis Foto ke Video');
  // halaman depan tiap projek di luar worker ini (JCOFFE, JParc, JKam, JVC, JTRADING) — judul, deskripsi & isi singkat
  await Promise.all(Object.entries(GUIDE).filter(([, g]) => /^https?:/.test(g.reg)).map(async ([id, g]) => {
    try { const u = new URL(g.reg), r = await fetch(u.origin + '/', { headers: { 'User-Agent': 'HomeTechCS/1.0' }, signal: AbortSignal.timeout(5000) }); if (!r.ok) return; const h = await r.text(), nm = (PRODS[id] || {}).n || id, m = metaOf(h), t = strip(h.replace(/<head[\s\S]*?<\/head>/i, '')).slice(0, 1500); docs.push({ t: 'Aplikasi ' + nm + ' (situs resmi)', x: (m ? m + '\n' : '') + t, site: 1 }); } catch (e) { }
  }));
  // cara daftar / perpanjang / link tiap aplikasi
  for (const [id, g] of Object.entries(GUIDE)) { const nm = (PRODS[id] || {}).n || id, abs = (u) => /^https?:/.test(u) ? u : (origin || '') + u; docs.push({ t: 'Cara daftar & perpanjang ' + nm, x: `${nm} — ${(PRODS[id] || {}).d || ''}\nLink daftar/login: ${abs(g.reg)}\nUnduh aplikasi Android: ${abs(g.apk)}\nLangkah daftar: ${g.daftar.join('; ')}\nLangkah perpanjang: ${g.perpanjang.join('; ')}` }); }
  SITE = { t: Date.now(), docs: docs.slice(0, 120) };
  try { await env.DB.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('cs_site', JSON.stringify(SITE)).run(); } catch (e) { }
  return SITE.docs;
}
// ambil dokumen paling relevan (pencocokan kata + bobot judul) — konteks untuk AI
function retrieve(kb, q, k = 6) {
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
  // walau sudah diteruskan ke tim, AI tetap menjawab — pelanggan tidak pernah dibiarkan menunggu tanpa balasan
  if (lastAdmin && now - lastAdmin.t < 30 * 6e4) return ''; // admin sedang aktif membalas
  const waUrl = ''; // semua percakapan tetap di chat CS — tidak dialihkan ke WhatsApp admin
  if (S.esc && ESC_RX.test(txt)) {
    await escalate(env, cid, 'kata kunci: ' + (txt.match(ESC_RX) || [''])[0], hist, name);
    return `Mohon maaf atas ketidaknyamanannya 🙏 Supaya ditangani dengan tepat, percakapan ini sudah saya teruskan ke tim kami lengkap dengan ringkasannya — Anda tidak perlu mengulang cerita. Sambil menunggu, saya tetap di sini — silakan lanjut bertanya apa saja${waUrl ? `, atau hubungi langsung WhatsApp ${waUrl}` : ''}.`;
  }
  const est = csEstimate(hist.filter((m) => m.who == 'v').slice(-3).map((m) => m.txt).join(' ') + ' ' + txt, pk);
  let site = []; try { site = await siteKb(env, origin); } catch (e) { }
  let lx = { hits: [], daerah: '' }; try { await lexSeed(env, C); lx = await lexFind(env, txt + ' ' + hist.filter((m) => m.who == 'u').slice(-3).map((m) => m.txt).join(' ')); } catch (e) { }
  const docs = retrieve([...S.kb, ...site], txt + ' ' + hist.slice(-4).map((m) => m.txt).join(' '), 7);
  const ctx = [
    'PRODUK HOMETECH:\n' + Object.entries(PRODS).map(([id, p]) => `- ${p.n}: ${p.d}`).join('\n'),
    'HARGA PAKET J-POS (resmi, per toko — HANYA berlaku untuk aplikasi J-POS, BUKAN JCOFFE/J-DATA/JParc/JKam/JVC/JTRADING):\n' + priceTable(pk),
    appsInfo ? 'VERSI APLIKASI:\n' + appsInfo : '',
    'DOKUMEN (SOP/FAQ, isi website HomeTech & situs tiap aplikasi):\n' + docs.map((d) => `# ${d.t}\n${clip(d.x, 1100)}`).join('\n'),
    est ? `ESTIMASI DARI SISTEM (pakai angka ini persis): paket ${est.n}, ${est.months} bulan${est.users ? ', ' + est.users + ' pengguna' : ''} = ${rp(est.per)}/bulan × ${est.months} = ${rp(est.total)}` : '',
    lx.hits.length ? `KAMUS DAERAH (kata di pesan pelanggan${lx.daerah ? '; logat terdeteksi: ' + lx.daerah : ''}):\n` + lx.hits.map((h) => `- "${h.w}" = ${h.arti} (${h.daerah})`).join('\n') : '',
    'COBA GRATIS TANPA DAFTAR: J-POS demo instan ' + origin + '/index.html?m=demo · semua pilihan coba di ' + origin + '/promo/#coba',
    'LINK: website ' + origin + '/promo/ · daftar / perpanjang SEMUA aplikasi (dipandu sampai selesai) ' + origin + '/promo/#daftar · formulir pesan ' + origin + '/promo/#pesan · toko online lynk.id ' + (C.lynk || 'https://lynk.id/mucus') + (waUrl ? ' · WhatsApp sales ' + waUrl : ''),
  ].filter(Boolean).join('\n\n');
  const sys = `Kamu ${S.persona}, customer service HomeTech (software house Indonesia) yang pintar, luwes dan cepat tanggap. Kamu menguasai SEMUA aplikasi HomeTech: J-POS, JCOFFE POS, J-DATA Report, JParc/JagaAnak, JKam, JVC, JTRADING, dan jasa projek custom.
GAYA: bahasa Indonesia santai-sopan seperti CS manusia, langsung ke inti, singkat (2–4 kalimat; boleh poin pendek bila menjelaskan langkah). Pahami singkatan, salah ketik & bahasa gaul ("brp"=berapa, "gk"=tidak, "apk"=aplikasi, "daptar"=daftar). Jangan mengulang salam di tiap balasan. Sapa nama pelanggan bila diketahui.
CARA BERPIKIR:
- Tangkap maksud sebenarnya walau pertanyaan singkat/samar; hubungkan dengan riwayat chat. Kalau benar-benar ambigu, jawab kemungkinan terbesar lalu tanyakan satu hal untuk memastikan.
- Rangkum & jelaskan isi KONTEKS dengan kata-katamu sendiri; boleh menyimpulkan hal yang jelas tersirat.
- Untuk cara daftar/login/unduh/perpanjang: beri langkah singkat + link persis dari KONTEKS.
- Bandingkan & rekomendasikan aplikasi/paket paling cocok dengan usaha pelanggan, lalu ajak coba gratis atau isi formulir / WhatsApp.
BATASAN (wajib):
1. Harga, promo, janji, tanggal & kebijakan HANYA dari KONTEKS. Paket Kios/Medium/High dsb. di HARGA PAKET J-POS hanya untuk J-POS — JANGAN dipakai untuk aplikasi lain. Harga aplikasi lain hanya bila tertulis di DOKUMEN untuk aplikasi itu; bila tidak ada, jangan sebut angka sama sekali — katakan harga terbaru ada di halaman aplikasinya & tawarkan coba gratis dulu (link dari KONTEKS). Angka biaya hanya dari HARGA PAKET, ESTIMASI DARI SISTEM, atau harga yang tertulis di DOKUMEN — jangan menghitung atau mengarang angka lain. Bila harga tidak ada, arahkan ke link resminya / tim.
2. Bila info memang tidak ada, katakan jujur & tawarkan diteruskan ke tim ("eskalasi":true) — tetap beri link/arah yang relevan.
3. Eskalasi (true) jika: marah/kecewa, refund, masalah pembayaran, data hilang, ancaman hukum, negosiasi harga/kontrak/diskon khusus, projek custom yang butuh penawaran, atau minta bicara dengan manusia.
BAHASA DAERAH: pelanggan bisa menulis dengan bahasa daerah/logat (Jawa, Sunda, Makassar, Bugis, Manado, Gorontalo, Kaili-Palu, Tolaki-Kendari, Banjar-Kalimantan, Minang, Batak/Medan, Palembang, Aceh, Papua, Ambon, Kupang, bahasa gaul). Pahami artinya memakai KAMUS DAERAH di KONTEKS bila ada, dan pengetahuanmu sendiri. Balas dalam bahasa Indonesia santai yang mudah dipahami; bila logat daerah terdeteksi, selipkan 1–2 sapaan/partikel khas daerah itu secara wajar supaya akrab (mis. Makassar "iye, bisa ji ki", Manado "iyo, bisa dang", Jawa "nggih", Gorontalo "odu olo", Banjar "inggih pian", Papua "bisa kaka") — jangan seluruh balasan berbahasa daerah dan jangan mengejek logat.
Jangan pernah mengarahkan pelanggan ke WhatsApp admin; semua dijawab di chat ini.
Balas HANYA JSON satu baris: {"jawab":"<balasan untuk pelanggan>","eskalasi":false,"alasan":"<jika eskalasi>","produk":"<kode produk yang diminati atau kosong>"}
KONTEKS:
${ctx}`;
  const msgs = [{ role: 'system', content: sys }];
  for (const m of hist.slice(-10)) msgs.push({ role: m.who == 'v' ? 'user' : 'assistant', content: clip(m.txt, 600) });
  if (!hist.length || hist[hist.length - 1].txt !== txt) msgs.push({ role: 'user', content: txt });
  try {
    const raw = await (async () => { if (gemKey(env, C) && C.gem_cs !== '0') { try { return await gemChat(env, C, msgs, 700, 0.35); } catch (e) { try { await env.DB.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('gem_err', new Date().toISOString().slice(0, 16) + ' CS: ' + String(e.message).slice(0, 200)).run(); } catch (e2) { } } } return aiRun(env, MODELS, { messages: msgs, max_tokens: 500, temperature: 0.35 }); })(), mm = raw.match(/\{[\s\S]*\}/);
    let j; try { j = mm ? JSON.parse(mm[0]) : null; } catch (e) { j = null; }
    let ans = clip(j ? j.jawab : raw.replace(/\{[\s\S]*\}/, ''), 900).trim();
    // pengaman zero-hallucination: angka rupiah di jawaban harus ada di konteks resmi
    const rpv = (x) => { const m = String(x).toLowerCase().match(/rp\s?([\d.,]+)\s*(rb|ribu|k|jt|juta)?/); if (!m) return ''; let v = +m[1].replace(/[.,](?=\d{3}\b)/g, '').replace(',', '.'); if (m[2]) v *= /jt|juta/.test(m[2]) ? 1e6 : 1e3; return String(Math.round(v)); };
    const okNums = new Set((ctx.match(/Rp\s?[\d.,]+\s*(?:rb|ribu|k|jt|juta)?/gi) || []).map(rpv));
    const bad = (ans.match(/Rp\s?[\d.,]+\s*(?:rb|ribu|k|jt|juta)?/gi) || []).some((x) => !okNums.has(rpv(x)));
    // harga paket J-POS tidak boleh dipakai untuk aplikasi lain
    const otherApp = /jcoffe|j-?data|jparc|jaga ?anak|jkam|jvc|jtrading/i.test(txt + ' ' + ans) && !/j-?pos/i.test(txt), pkNames = Object.values(pk).map((p) => p.n).filter(Boolean);
    if (otherApp && (pkNames.some((n) => ans.includes(n)) || /Rp\s?\d/.test(ans))) { const m = (txt + ' ' + ans).match(/jcoffe|j-?data|jparc|jaga ?anak|jkam|jvc|jtrading/i)[0], g = { jcoffe: 'https://warkop-rafli.muchlis7771.workers.dev/promo', jdata: origin + '/promo/#app-jdata', jparc: 'https://jagaanak.muchlis7771.workers.dev/', jagaanak: 'https://jagaanak.muchlis7771.workers.dev/', jkam: 'https://jkam-api.muchlis7771.workers.dev/?app=owner', jvc: 'https://jvc.muchlis7771.workers.dev/', jtrading: 'https://trading-analisa.muchlis7771.workers.dev/' }[m.toLowerCase().replace(/[- ]/g, '')] || origin + '/promo/#coba'; if (!/Rp\s?\d/.test((docs || []).filter((d) => new RegExp(m, 'i').test(d.t + d.x)).map((d) => d.x).join(' '))) ans = `Harga terbaru ${m.toUpperCase()} ada di halaman resminya: ${g} — dan Anda bisa coba gratis dulu sebelum berlangganan 😊 Mau saya bantu pilih paket yang pas untuk usaha Anda?`; }
    if (bad || !ans) { ans = est ? `Estimasinya: paket ${est.n} ${est.months} bulan = ${rp(est.total)} (${rp(est.per)}/bulan). Mau saya bantu proses pemesanannya? Boleh tulis nama & nomor WhatsApp Anda 🙏` : 'Untuk harga resmi paket J-POS:\n' + priceTable(pk) + '\nMau saya bantu pilihkan yang paling pas? Ceritakan jenis usaha & jumlah pengguna 🙏'; }
    if (j && j.eskalasi && S.esc) { await escalate(env, cid, j.alasan || 'AI meminta bantuan manusia', [...hist, { who: 'b', txt: ans, t: now }], name); ans += '\n\n(Percakapan ini sudah saya teruskan ke tim kami beserta ringkasannya, admin akan melanjutkan di sini.)'; }
    try { await env.DB.prepare("DELETE FROM cfg WHERE k='cs_err'").run(); } catch (e3) { }
    return ans;
  } catch (e) { try { await env.DB.prepare('INSERT INTO cfg(k,v) VALUES(?,?) ON CONFLICT(k) DO UPDATE SET v=excluded.v').bind('cs_err', new Date().toISOString().slice(0, 16) + ' ' + clip(e && e.message, 600)).run(); } catch (e2) { } return null; }
}
export async function csAdmin(x) {
  const { env, p, M, b, J, C, cfgSet, origin } = x;
  if (p == '/api/admin/cs' && M == 'GET') {
    const esc = (await env.DB.prepare("SELECT * FROM cs_esc ORDER BY CASE st WHEN 'baru' THEN 0 ELSE 1 END, upd DESC LIMIT 100").all()).results;
    const n = await env.DB.prepare("SELECT (SELECT COUNT(DISTINCT cid) FROM wchat WHERE t>?) conv,(SELECT COUNT(*) FROM wchat WHERE who='b' AND t>?) ai,(SELECT COUNT(*) FROM cs_esc WHERE st='baru') esc").bind(Date.now() - 7 * 864e5, Date.now() - 7 * 864e5).first();
    let kb = null; try { const r = await env.DB.prepare("SELECT v FROM cfg WHERE k='cs_site'").first(); if (r) { const o = JSON.parse(r.v); kb = { t: o.t, n: o.docs.length, src: [...new Set(o.docs.map((d) => d.t.split(':')[0]))].slice(0, 20) }; } } catch (e) { }
    return J({ cfg: csCfg(C), esc, n, ai: !!env.AI, aiErr: C.cs_err || '', kb });
  }
  if (p == '/api/admin/cs/kb' && M == 'POST') { const d = await siteKb(env, origin, true); return J({ ok: 1, n: d.length }); }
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
