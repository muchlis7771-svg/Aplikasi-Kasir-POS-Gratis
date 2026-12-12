// HomeTech AI Agent — Pemburu Leads (Social Listening & Intent Hunter) + Hub semua aplikasi untuk Head Admin.
// Alur: kumpulkan sinyal (website HomeTech: pesanan/projek/unduhan/chat + pencarian publik + tempelan manual)
//   → saring cepat pakai aturan → nilai niat beli & cocokkan produk pakai Workers AI (cadangan: aturan)
//   → simpan sebagai lead + draf pesan. Pesan TIDAK dikirim otomatis: Head Admin yang membaca & mengirim sendiri.
export const ASCHEMA = [
  "CREATE TABLE IF NOT EXISTS agent_leads(id INTEGER PRIMARY KEY AUTOINCREMENT,h TEXT UNIQUE,t INTEGER,src TEXT,url TEXT,author TEXT,phone TEXT,txt TEXT,prod TEXT,score INTEGER,intent TEXT,summary TEXT,draft TEXT,ai INTEGER DEFAULT 0,st TEXT DEFAULT 'baru',note TEXT,upd INTEGER)",
  'CREATE INDEX IF NOT EXISTS agent_leads_s ON agent_leads(st,score)',
  'CREATE TABLE IF NOT EXISTS agent_runs(id INTEGER PRIMARY KEY AUTOINCREMENT,t INTEGER,how TEXT,seen INTEGER,added INTEGER,ai INTEGER,err TEXT)',
];
const DAY = 864e5, clip = (s, n) => String(s == null ? '' : s).slice(0, n);
const MODELS = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'];
// model aktif Workers AI (model lama dihentikan 30 Mei 2026); dicoba berurutan bila satu gagal
// cadangan model bila model utama dipensiunkan Cloudflare / kuota habis — dicoba berurutan
const AI_BACKUP = ['@cf/meta/llama-3.3-70b-instruct-fp8-fast', '@cf/meta/llama-4-scout-17b-16e-instruct', '@cf/zai-org/glm-4.7-flash', '@cf/openai/gpt-oss-20b', '@cf/qwen/qwen3-30b-a3b-fp8', '@cf/mistralai/mistral-small-3.1-24b-instruct'];
const AI_DEAD = new Set();
function aiText(o) {
  if (o == null) return '';
  if (typeof o == 'string') return o;
  if (o.response != null) return typeof o.response == 'string' ? o.response : JSON.stringify(o.response);
  if (o.result && o.result.response != null) return aiText(o.result);
  const c = o.choices && o.choices[0]; if (c) { const m = c.message || c; if (m.content != null) return typeof m.content == 'string' ? m.content : (m.content.map ? m.content.map((x) => x.text || '').join('') : ''); if (c.text) return c.text; }
  if (o.output_text) return o.output_text;
  if (Array.isArray(o.output)) return o.output.map((it) => (it.content || []).map((x) => x.text || '').join('')).join('');
  return '';
}
export async function aiRun(env, models, input) {
  const list = [...new Set([...(models || []), ...AI_BACKUP])].filter((m) => !AI_DEAD.has(m)), errs = [];
  for (const m of list) {
    try { const t = aiText(await env.AI.run(m, input)); if (t && t.trim()) return t; errs.push(m.split('/').pop() + ': kosong'); }
    catch (e) { const msg = String(e && e.message || e); if (/5028|deprecat|no such model|not found|5007/i.test(msg)) AI_DEAD.add(m); errs.push(m.split('/').pop() + ': ' + msg.slice(0, 90)); }
  }
  throw new Error(errs.length ? 'Semua model AI gagal — ' + errs.join(' | ') : 'AI gagal');
}

// katalog produk HomeTech — kata kunci dipakai saringan cepat & petunjuk untuk AI
export const PRODS = {
  jpos: { n: 'J-POS', d: 'aplikasi kasir & stok untuk toko retail, grosir, trader dan distributor (sales kanvas, piutang, akuntansi otomatis, offline)', k: ['kasir', 'pos', 'point of sale', 'stok', 'stock', 'inventory', 'gudang', 'toko', 'grosir', 'retail', 'minimarket', 'distributor', 'sales kanvas', 'kanvas', 'piutang', 'pembukuan', 'struk', 'barcode'] },
  jcoffe: { n: 'JCOFFE POS', d: 'aplikasi kasir untuk kafe, warkop, kedai kopi dan resto kecil', k: ['kafe', 'cafe', 'warkop', 'kedai', 'kopi', 'coffee', 'resto', 'restoran', 'warung makan', 'meja'] },
  jdata: { n: 'J-DATA Report', d: 'aplikasi laporan & analisa data penjualan distributor/salesman untuk owner dan supervisor', k: ['laporan penjualan', 'report', 'dashboard', 'data sales', 'analisa penjualan', 'excel', 'rekap', 'supervisor', 'salesman', 'target sales'] },
  jparc: { n: 'JParc (JagaAnak)', d: 'aplikasi pengawasan HP anak: waktu layar, lokasi live, blokir aplikasi & situs', k: ['hp anak', 'anak', 'parental', 'kontrol hp', 'pengawasan', 'screen time', 'waktu layar', 'kecanduan game', 'blokir aplikasi', 'lokasi anak'] },
  jkam: { n: 'JKam', d: 'ubah HP bekas jadi perekam suara jernih 24 jam (dan kamera) yang bisa dipantau dari HP pemilik', k: ['cctv', 'kamera', 'camera', 'pantau rumah', 'keamanan', 'hp bekas', 'ip cam', 'maling'] },
  jvc: { n: 'JVC', d: 'aplikasi live streaming & video call', k: ['video call', 'live streaming', 'live', 'meeting online', 'vidcall', 'zoom'] },
  jtrading: { n: 'JTRADING', d: 'aplikasi analisa saham & trading (sinyal, screener, analisa teknikal)', k: ['saham', 'trading', 'trader saham', 'screener', 'analisa teknikal', 'idx', 'crypto', 'forex', 'sinyal'] },
  custom: { n: 'Projek custom HomeTech', d: 'jasa pembuatan aplikasi Android, website, bot Telegram dan sistem backend', k: ['jasa pembuatan aplikasi', 'bikin aplikasi', 'buat aplikasi', 'jasa website', 'bikin website', 'developer', 'programmer', 'software house', 'bot telegram', 'freelance'] },
};
// kata kunci berbentuk PERTANYAAN di forum/Q&A publik (orang yang sedang mencari), bukan artikel "10 aplikasi terbaik"
const QDEF = ['"ada yang tau aplikasi kasir"', '"rekomendasi aplikasi kasir" site:kaskus.co.id', '"aplikasi kasir" site:id.quora.com', '"cari aplikasi kasir" toko', '"aplikasi stok barang" butuh rekomendasi', '"aplikasi sales" distributor rekomendasi', '"aplikasi kasir" warkop OR cafe rekomendasi', '"aplikasi kontrol hp anak" rekomendasi', '"hp bekas jadi cctv" aplikasi', '"aplikasi analisa saham" rekomendasi', '"jasa pembuatan aplikasi" butuh', '"aplikasi laporan penjualan" sales rekomendasi'];
const POS = [['butuh', 25], ['cari ', 20], ['nyari', 20], ['mencari', 20], ['rekomendasi', 25], ['rekomen', 20], ['saran', 15], ['ada yang tau', 20], ['ada yang tahu', 20], ['ada yg tau', 20], ['ada yg tahu', 20], ['yg bagus', 15], ['gmn', 10], ['brp', 10], ['aplikasi apa', 25], ['app apa', 20], ['pakai apa', 20], ['pake apa', 20], ['minta info', 15], ['bagus gak', 15], ['bagus ga', 15], ['mau beli', 20], ['berapa harga', 15], ['gimana cara', 10], ['bingung', 15], ['ribet', 10], ['help', 10], ['tolong', 10], ['recommend', 20], ['looking for', 20], ['?', 10]];
const NEG = [['jual ', -15], ['dijual', -20], ['promo', -15], ['diskon', -15], ['gratis ongkir', -25], ['kami menyediakan', -35], ['hubungi kami', -30], ['open order', -25], ['lowongan', -30], ['loker', -30], ['berita', -10]];
const low = (s) => ' ' + String(s || '').toLowerCase() + ' ';
// saringan cepat tanpa AI: niat (kata tanya/butuh) + kecocokan produk
export function ruleScore(text) {
  const s = low(text); let sc = 0, best = 'none', bk = 0;
  for (const [w, v] of POS) if (s.includes(w)) sc += v;
  for (const [w, v] of NEG) if (s.includes(w)) sc += v;
  for (const [id, p] of Object.entries(PRODS)) { const n = p.k.reduce((a, w) => a + (s.includes(w) ? 1 : 0), 0); if (n > bk) { bk = n; best = id; } }
  if (bk) sc += 20 + Math.min(15, bk * 5);
  return { score: Math.max(0, Math.min(100, sc)), prod: best, intent: sc >= 40 ? 'cari' : 'lain' };
}
const siteLink = (origin, prod) => origin + '/promo/?src=ai' + (prod && prod != 'none' ? '#' + prod : '');
function tplDraft(prod, origin, name) {
  const p = PRODS[prod] || PRODS.custom;
  return `Halo${name ? ' ' + name : ''} 👋 saya dari HomeTech. Kebetulan kami punya ${p.n} — ${p.d}. Bisa dicoba dulu, info lengkapnya di ${siteLink(origin, prod)} atau toko kami di lynk.id/mucus. Kalau berkenan saya bantu jelaskan sesuai kebutuhan Anda 🙏`;
}
// nilai satu teks pakai Workers AI; gagal/tidak ada binding → aturan
export async function aiJudge(env, text, ctx, origin) {
  const r = ruleScore(text);
  if (!env.AI) return { ...r, summary: clip(text, 140), draft: tplDraft(r.prod, origin, ctx.name), ai: 0 };
  const cat = Object.entries(PRODS).map(([id, p]) => `- ${id}: ${p.n} — ${p.d}`).join('\n');
  const sys = `Kamu analis penjualan HomeTech (software house Indonesia). Produk:\n${cat}\nTugas: baca teks dari internet/website lalu nilai apakah PENULISNYA sedang mencari/butuh solusi yang bisa dipenuhi produk kami (calon pembeli). Penjual, iklan, lowongan, berita dan artikel = skor rendah.\nBalas HANYA JSON satu baris: {"prod":"<id produk atau none>","score":<0-100 peluang jadi pembeli>,"intent":"cari|tanya|keluhan|iklan|berita|lain","ringkas":"<ringkasan kebutuhan maks 20 kata>","pesan":"<balasan ramah bahasa Indonesia maks 300 karakter, tidak memaksa, sebut produk yang relevan, sertakan tautan LINK dan boleh tambahkan toko online lynk.id/mucus>"}`;
  try {
    const raw = await aiRun(env, MODELS, { messages: [{ role: 'system', content: sys }, { role: 'user', content: `Sumber: ${ctx.src}${ctx.name ? '\nNama: ' + ctx.name : ''}\nTeks:\n${clip(text, 1500)}` }], max_tokens: 320, temperature: 0.2 });
    const m = raw.match(/\{[\s\S]*\}/);
    if (!m) throw new Error('bukan JSON');
    const j = JSON.parse(m[0]), prod = PRODS[j.prod] ? j.prod : (j.prod == 'none' ? (r.score >= 50 ? r.prod : 'none') : r.prod);
    const score = Math.max(0, Math.min(100, Math.round(+j.score || 0)));
    const draft = clip(String(j.pesan || '').replace(/LINK/g, siteLink(origin, prod)), 600) || tplDraft(prod, origin, ctx.name);
    return { prod, score: Math.round(score * 0.8 + r.score * 0.2), intent: clip(j.intent || r.intent, 12), summary: clip(j.ringkas || text, 200), draft: draft.includes('http') ? draft : draft + ' ' + siteLink(origin, prod), ai: 1 };
  } catch (e) { return { ...r, summary: clip(text, 140), draft: tplDraft(r.prod, origin, ctx.name), ai: 0 }; }
}
async function hashOf(s) { const b = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(s)); return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, '0')).join(''); }
const fetchT = (url, o = {}) => fetch(url, { ...o, signal: AbortSignal.timeout(8000), headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HomeTechLeadBot/1.0; +https://aplikasi-kasir-pos-gratis--apk.muchlis7771.workers.dev/promo/)', 'Accept-Language': 'id,en;q=0.8', ...(o.headers || {}) } });
const unx = (s) => String(s || '').replace(/<!\[CDATA\[|\]\]>/g, '').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;|&apos;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim();
// pencarian publik: Bing RSS (forum, grup publik, Q&A) — hanya membaca yang memang publik
async function srcBing(q) {
  const r = await fetchT('https://www.bing.com/search?format=rss&setlang=id&cc=ID&q=' + encodeURIComponent(q)); if (!r.ok) throw new Error('bing ' + r.status);
  const x = await r.text(), items = [];
  for (const it of x.split('<item>').slice(1, 16)) { const g = (tag) => unx((it.match(new RegExp('<' + tag + '>([\\s\\S]*?)</' + tag + '>')) || [])[1]); const url = g('link'); if (!/^https?:/.test(url)) continue; items.push({ src: 'web:' + (url.match(/^https?:\/\/(?:www\.)?([^/]+)/) || [])[1], url, author: '', txt: (g('title') + ' — ' + g('description')).slice(0, 1200), t: Date.parse(g('pubDate')) || Date.now() }); }
  return items;
}
async function srcReddit(q) {
  const r = await fetchT('https://www.reddit.com/search.json?sort=new&t=month&limit=15&q=' + encodeURIComponent(q)); if (!r.ok) throw new Error('reddit ' + r.status);
  const j = await r.json(); return ((j.data && j.data.children) || []).map((c) => c.data).filter(Boolean).map((d) => ({ src: 'reddit:' + d.subreddit, url: 'https://www.reddit.com' + d.permalink, author: 'u/' + d.author, txt: clip((d.title || '') + ' — ' + (d.selftext || ''), 1200), t: (d.created_utc || 0) * 1000 || Date.now() }));
}
// sinyal dari website HomeTech sendiri (niat paling tinggi: orang sudah datang & meninggalkan kontak)
async function srcSite(env, C, cfgSet) {
  const cur = (k) => +C['agent_c_' + k] || 0, out = [], mx = {};
  const L = (await env.DB.prepare('SELECT * FROM leads WHERE id>? ORDER BY id LIMIT 30').bind(cur('lead')).all()).results;
  for (const x of L) { mx.lead = x.id; out.push({ h: 'lead:' + x.id, src: 'site:pesan', author: x.name + (x.store ? ' · ' + x.store : ''), phone: x.phone, txt: `Memesan J-POS paket ${x.tier} ${x.months} bulan${x.city ? ' · ' + x.city : ''}${x.note ? '. Catatan: ' + x.note : ''}`, t: x.t, fixed: { prod: 'jpos', score: 95, intent: 'beli' } }); }
  const P = (await env.DB.prepare('SELECT * FROM projreq WHERE id>? ORDER BY id LIMIT 30').bind(cur('proj')).all()).results;
  for (const x of P) { mx.proj = x.id; out.push({ h: 'proj:' + x.id, src: 'site:projek', author: x.name, phone: x.phone, txt: `Minta projek ${x.kind}${x.budget ? ' (budget ' + x.budget + ')' : ''}: ${x.note}`, t: x.t, fixed: { prod: 'custom', score: 90, intent: 'beli' } }); }
  const D = (await env.DB.prepare('SELECT * FROM dlleads WHERE id>? ORDER BY id LIMIT 40').bind(cur('dl')).all()).results;
  for (const x of D) { mx.dl = x.id; out.push({ h: 'dl:' + x.id, src: 'site:unduh', author: x.name, phone: x.phone, txt: `Mengunduh aplikasi ${(PRODS[x.app] || PRODS.jpos).n} dari website HomeTech`, t: x.t, fixed: { prod: PRODS[x.app] ? x.app : 'jpos', score: 70, intent: 'coba' } }); }
  const W = (await env.DB.prepare("SELECT id,cid,name,txt,t FROM wchat WHERE who='v' AND id>? ORDER BY id LIMIT 60").bind(cur('chat')).all()).results, byc = {};
  for (const x of W) { mx.chat = x.id; (byc[x.cid] = byc[x.cid] || { name: x.name, t: x.t, m: [] }).m.push(x.txt); }
  for (const [cid, v] of Object.entries(byc)) out.push({ h: 'chat:' + cid + ':' + v.t, src: 'site:chat', author: v.name || 'Pengunjung web', phone: ((v.m.join(' ').match(/(?:\+?62|0)8\d{7,12}/) || [])[0] || ''), txt: v.m.join(' / ').slice(0, 1200), t: v.t });
  for (const [k, v] of Object.entries(mx)) await cfgSet(env, 'agent_c_' + k, v);
  return out;
}
export function agentCfg(C) {
  let q = QDEF; try { if (C.agent_q) q = JSON.parse(C.agent_q); } catch (e) { }
  return { on: C.agent_on !== '0', every: Math.max(1, Math.min(24, +C.agent_every || 2)), min: Math.max(0, Math.min(100, +(C.agent_min == null ? 45 : C.agent_min))), q, web: C.agent_web !== '0', reddit: C.agent_reddit === '1', last: +C.agent_last || 0, qi: +C.agent_qi || 0 };
}
// satu putaran perburuan; dipanggil cron (berkala) atau tombol "Jalankan sekarang"
export async function agentRun(env, C, cfgSet, origin, how) {
  const A = agentCfg(C), now = Date.now(), errs = []; let seen = 0, added = 0, aiN = 0, aiBudget = 12;
  await cfgSet(env, 'agent_last', now);
  const save = async (it, j) => {
    const h = it.h || await hashOf(it.url || it.txt);
    const r = await env.DB.prepare('INSERT OR IGNORE INTO agent_leads(h,t,src,url,author,phone,txt,prod,score,intent,summary,draft,ai,st,upd) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(h, it.t || now, clip(it.src, 40), clip(it.url, 400), clip(it.author, 80), clip(it.phone, 20), clip(it.txt, 1500), j.prod, j.score, j.intent, j.summary, j.draft, j.ai, 'baru', now).run();
    if (r.meta && r.meta.changes) added++;
  };
  const exists = async (h) => !!(await env.DB.prepare('SELECT 1 x FROM agent_leads WHERE h=?').bind(h).first());
  // 1) website HomeTech
  try {
    for (const it of await srcSite(env, C, cfgSet)) {
      seen++; if (await exists(it.h)) continue;
      let j;
      if (it.fixed) j = { ...it.fixed, summary: clip(it.txt, 200), draft: tplDraft(it.fixed.prod, origin, it.author.split(' · ')[0]), ai: 0 };
      else if (aiBudget-- > 0) { j = await aiJudge(env, it.txt, { src: it.src, name: it.author }, origin); aiN += j.ai; j.score = Math.max(j.score, 55); }
      else { const r = ruleScore(it.txt); j = { ...r, score: Math.max(r.score, 55), summary: clip(it.txt, 140), draft: tplDraft(r.prod, origin, it.author), ai: 0 }; }
      await save(it, j);
    }
  } catch (e) { errs.push('website: ' + e.message); }
  // 2) social listening publik — 3 kata kunci bergilir per putaran (hemat kuota subrequest)
  const Q = A.q.length ? [0, 1, 2].map((i) => A.q[(A.qi + i) % A.q.length]).filter((v, i, a) => a.indexOf(v) == i) : [];
  if (A.q.length) await cfgSet(env, 'agent_qi', (A.qi + 3) % A.q.length);
  const cand = [];
  for (const q of Q) {
    if (A.web) try { cand.push(...await srcBing(q)); } catch (e) { errs.push(e.message); }
    if (A.reddit) try { cand.push(...await srcReddit(q)); } catch (e) { errs.push(e.message); }
  }
  const seenU = new Set();
  for (const it of cand) {
    if (seenU.has(it.url)) continue; seenU.add(it.url); seen++;
    if (it.t && now - it.t > 60 * DAY) continue; // terlalu lama
    if (/\b(\d{1,2}|sepuluh|lima)\s+(rekomendasi\s+)?(aplikasi|software)|terbaik\s+20\d\d|\|\s*\w+\s*blog|- \w+ blog/i.test(it.txt)) continue; // artikel/listicle SEO, bukan orang yang sedang mencari
    const r = ruleScore(it.txt); if (r.score < 30) continue; // saring cepat sebelum memakai AI
    it.h = await hashOf(it.url); if (await exists(it.h)) continue;
    const j = aiBudget-- > 0 ? await aiJudge(env, it.txt, { src: it.src, name: '' }, origin) : { ...r, summary: clip(it.txt, 140), draft: tplDraft(r.prod, origin), ai: 0 };
    aiN += j.ai; if (j.score < A.min || j.prod == 'none') continue;
    await save(it, j);
  }
  await env.DB.prepare('INSERT INTO agent_runs(t,how,seen,added,ai,err) VALUES(?,?,?,?,?,?)').bind(now, how, seen, added, aiN, clip(errs.join(' | '), 400)).run();
  await env.DB.prepare('DELETE FROM agent_runs WHERE id NOT IN (SELECT id FROM agent_runs ORDER BY id DESC LIMIT 30)').run();
  return { seen, added, ai: aiN, err: errs };
}
export async function agentCron(env, C, cfgSet, now) {
  const A = agentCfg(C); if (!A.on || now - A.last < A.every * 36e5 - 6e5) return;
  const host = C.agent_origin || 'https://aplikasi-kasir-pos-gratis--apk.muchlis7771.workers.dev';
  await agentRun(env, C, cfgSet, host, 'cron');
}
// daftar aplikasi HomeTech untuk Hub (URL bisa diubah dari Head Admin)
const APPS = [
  { id: 'jpos', n: 'J-POS', e: '🧾', d: 'Kasir & distribusi (aplikasi ini)', url: '', ver: '', admin: '' },
  { id: 'jcoffe', n: 'JCOFFE POS', e: '☕', d: 'Kasir kafe & warkop', url: 'https://warkop-rafli.muchlis7771.workers.dev', ver: '', admin: 'https://warkop-rafli.muchlis7771.workers.dev/' },
  { id: 'jdata', n: 'J-DATA Report', e: '📈', d: 'Laporan data sales distributor', url: 'https://jdata-sync.muchlis7771.workers.dev', ver: '', admin: '' },
  { id: 'jparc', n: 'JParc (JagaAnak)', e: '🛡️', d: 'Pengawasan HP anak', url: 'https://jagaanak.muchlis7771.workers.dev', ver: '/api/public/apps', admin: 'https://jagaanak.muchlis7771.workers.dev/' },
  { id: 'jkam', n: 'JKam', e: '📹', d: 'HP bekas jadi CCTV', url: 'https://jkam-api.muchlis7771.workers.dev', ver: '/api/public/apps', admin: 'https://jkam-api.muchlis7771.workers.dev/?app=owner' },
  { id: 'jvc', n: 'JVC', e: '🎥', d: 'Live & video call', url: 'https://jvc.muchlis7771.workers.dev', ver: '/api/public/apps', admin: 'https://jvc.muchlis7771.workers.dev/' },
  { id: 'jtrading', n: 'JTRADING', e: '📊', d: 'Analisa saham & trading', url: 'https://trading-analisa.muchlis7771.workers.dev', ver: '/api/public/apps', admin: 'https://trading-analisa.muchlis7771.workers.dev/#/login' },
];
function hubApps(C) { let o = {}; try { o = JSON.parse(C.hub_apps || '{}'); } catch (e) { } return APPS.map((a) => ({ ...a, ...(o[a.id] || {}) })); }
const okUrl = (s) => { s = String(s || '').trim(); return !s || /^https:\/\/[^\s"'<>]+$/.test(s) ? s.slice(0, 200) : null; };
export async function agentAdmin(x) {
  const { env, p, M, b, J, C, cfgSet, origin } = x, now = Date.now();
  if (p == '/api/admin/hub' && M == 'GET') {
    const day = new Date(now + 288e5).toISOString().slice(0, 10), d7 = [...Array(7)].map((_, i) => 'v:' + new Date(now + 288e5 - i * DAY).toISOString().slice(0, 10));
    const [st, vis, dl, ag, web] = await Promise.all([
      env.DB.prepare("SELECT COUNT(*) total,SUM(CASE WHEN status='active' AND exp>=?1 THEN 1 ELSE 0 END) active,SUM(CASE WHEN plan!='trial' AND exp>=?1 THEN 1 ELSE 0 END) paid,SUM(CASE WHEN created>?2 THEN 1 ELSE 0 END) baru7 FROM stores").bind(now, now - 7 * DAY).first(),
      env.DB.prepare(`SELECT k,n FROM sitehits WHERE k IN (${d7.map(() => '?').join(',')})`).bind(...d7).all(),
      env.DB.prepare('SELECT app,COUNT(*) n FROM dlleads WHERE t>? GROUP BY app').bind(now - 30 * DAY).all(),
      env.DB.prepare("SELECT prod,COUNT(*) n,SUM(CASE WHEN st='baru' THEN 1 ELSE 0 END) baru,SUM(CASE WHEN st='deal' THEN 1 ELSE 0 END) deal FROM agent_leads GROUP BY prod").all(),
      env.DB.prepare("SELECT (SELECT COUNT(*) FROM leads WHERE st='baru') pesan,(SELECT COUNT(*) FROM projreq WHERE st='baru') projek").first(),
    ]);
    const vv = Object.fromEntries(vis.results.map((r) => [r.k, r.n]));
    const top = (await env.DB.prepare("SELECT id,prod,score,author,summary,src,t FROM agent_leads WHERE st='baru' ORDER BY score DESC,id DESC LIMIT 5").all()).results;
    let tries = []; try { tries = (await env.DB.prepare('SELECT app, COUNT(*) n FROM web_try WHERE t>? GROUP BY app ORDER BY n DESC').bind(Date.now() - 7 * 864e5).all()).results; } catch (e) { }
    let vid = null; try { vid = await (await import('./vid.js')).vidStats(env); } catch (e) { }
    return J({ vid, tries, apps: hubApps(C), jpos: st, visit: { today: vv['v:' + day] || 0, d7: d7.reduce((a, k) => a + (vv[k] || 0), 0) }, dl: dl.results, agent: ag.results, web, top, prods: Object.fromEntries(Object.entries(PRODS).map(([k, v]) => [k, v.n])), ai: !!env.AI });
  }
  if (p == '/api/admin/hub' && M == 'PUT') {
    const o = {}; for (const a of APPS) { const v = b.apps && b.apps[a.id]; if (!v) continue; const u = okUrl(v.url), ad = okUrl(v.admin); if (u === null || ad === null) return J({ e: 'URL harus diawali https://' }, 400); o[a.id] = { url: u.replace(/\/$/, ''), admin: ad }; if (typeof v.ver == 'string') o[a.id].ver = /^\/[\w/.-]{0,60}$/.test(v.ver) ? v.ver : ''; }
    await cfgSet(env, 'hub_apps', JSON.stringify(o)); return J({ ok: 1 });
  }
  if (p == '/api/admin/agent' && M == 'GET') {
    const [L, n, runs] = await Promise.all([
      env.DB.prepare("SELECT * FROM agent_leads ORDER BY CASE st WHEN 'baru' THEN 0 WHEN 'dikontak' THEN 1 WHEN 'balas' THEN 1 ELSE 2 END, score DESC, id DESC LIMIT 300").all(),
      env.DB.prepare("SELECT COUNT(*) total,SUM(CASE WHEN st='baru' THEN 1 ELSE 0 END) baru,SUM(CASE WHEN st IN('dikontak','balas') THEN 1 ELSE 0 END) proses,SUM(CASE WHEN st='deal' THEN 1 ELSE 0 END) deal,SUM(CASE WHEN t>? THEN 1 ELSE 0 END) d7 FROM agent_leads").bind(now - 7 * DAY).first(),
      env.DB.prepare('SELECT * FROM agent_runs ORDER BY id DESC LIMIT 8').all(),
    ]);
    const A = agentCfg(C);
    return J({ list: L.results, n, runs: runs.results, cfg: { ...A, next: A.on ? A.last + A.every * 36e5 : 0 }, prods: Object.fromEntries(Object.entries(PRODS).map(([k, v]) => [k, v.n])), ai: !!env.AI });
  }
  if (p == '/api/admin/agent/cfg' && M == 'PUT') {
    if (b.on != null) await cfgSet(env, 'agent_on', b.on ? '1' : '0');
    if (b.every != null) await cfgSet(env, 'agent_every', Math.max(1, Math.min(24, +b.every || 6)));
    if (b.min != null) await cfgSet(env, 'agent_min', Math.max(0, Math.min(100, +b.min || 0)));
    if (b.web != null) await cfgSet(env, 'agent_web', b.web ? '1' : '0');
    if (b.reddit != null) await cfgSet(env, 'agent_reddit', b.reddit ? '1' : '0');
    if (Array.isArray(b.q)) await cfgSet(env, 'agent_q', JSON.stringify(b.q.map((s) => clip(String(s).trim(), 80)).filter(Boolean).slice(0, 30)));
    await cfgSet(env, 'agent_origin', origin);
    return J({ ok: 1 });
  }
  if (p == '/api/admin/agent/run' && M == 'POST') { await cfgSet(env, 'agent_origin', origin); return J({ ok: 1, ...(await agentRun(env, C, cfgSet, origin, 'manual')) }); }
  if (p == '/api/admin/agent/paste' && M == 'POST') { // tempel postingan dari FB/TikTok/IG/grup WA → dianalisa AI
    const txt = clip(String(b.text || '').trim(), 1500), url = okUrl(b.url) || '', author = clip(String(b.author || '').trim(), 80);
    if (txt.length < 8) return J({ e: 'Tempel teks postingan/komentarnya dulu' }, 400);
    const src = 'tempel:' + clip(String(b.src || 'lain').replace(/[^a-z0-9]/gi, '').toLowerCase(), 12), j = await aiJudge(env, txt, { src, name: author }, origin), h = await hashOf(url || txt);
    const phone = ((txt.match(/(?:\+?62|0)8\d{7,12}/) || [])[0] || '');
    await env.DB.prepare('INSERT OR REPLACE INTO agent_leads(h,t,src,url,author,phone,txt,prod,score,intent,summary,draft,ai,st,upd) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)').bind(h, now, src, url, author, phone, txt, j.prod, j.score, j.intent, j.summary, j.draft, j.ai, 'baru', now).run();
    return J({ ok: 1, ...j });
  }
  let m = p.match(/^\/api\/admin\/agent\/lead\/(\d+)$/);
  if (m && M == 'POST') {
    const st = ['baru', 'dikontak', 'balas', 'deal', 'abaikan'].includes(b.st) ? b.st : null;
    await env.DB.prepare('UPDATE agent_leads SET st=COALESCE(?,st),note=COALESCE(?,note),draft=COALESCE(?,draft),upd=? WHERE id=?').bind(st, b.note != null ? clip(b.note, 300) : null, b.draft != null ? clip(b.draft, 600) : null, now, +m[1]).run();
    return J({ ok: 1 });
  }
  if (m && M == 'DELETE') { await env.DB.prepare('DELETE FROM agent_leads WHERE id=?').bind(+m[1]).run(); return J({ ok: 1 }); }
  return null;
}
