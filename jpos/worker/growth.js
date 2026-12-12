// Jalur pemasaran Telegram HomeTech:
//   grup Telegram proyek HomeTech (bot bersama ditambahkan sebagai admin) → setiap pesan dinilai niat belinya (aturan + Workers AI)
//   → calon pembeli dicatat di AI Leads → (mode "balas") bot membalas di grup dengan tombol "Coba gratis" / website HomeTech / lynk.id
//   → pengguna menekan "Coba gratis" (= /start di chat pribadi bot, syarat Telegram sebelum bot boleh mengirim pesan pribadi)
//   → bot mengirim panduan mencoba aplikasi yang dibutuhkan → masuk antrean AI follow-up (Daftar & Perpanjang) lewat Telegram sampai selesai.
// Bot TIDAK pernah mengirim pesan pribadi ke orang yang belum menekan Start (dilarang Telegram & dianggap spam).
import { PRODS, ruleScore } from './agent.js';
export const GALTER = ['tg_cand ADD COLUMN shared_t INTEGER', 'tg_cand ADD COLUMN shared_n INTEGER DEFAULT 0', 'tg_cand ADD COLUMN slow INTEGER DEFAULT 0'];
const NONLATIN = /[\u0400-\u04FF\u0600-\u06FF\u0E00-\u0E7F\u3040-\u30FF\u3400-\u9FFF\uAC00-\uD7AF]/;
const FOREIGN = /\b(o'qituvchi|pedagogik|amaliyot|uchun|bilan|kerak|ish|vakansiya|работа|groupe|gruppo|trabajo|empleo|招聘)\b/i;
export const notIndo = (t) => NONLATIN.test(t) || FOREIGN.test(t) || !ID_RX.test(t);
export const GSCHEMA = ['CREATE TABLE IF NOT EXISTS tg_groups(chat TEXT PRIMARY KEY,title TEXT,uname TEXT,on1 INTEGER DEFAULT 1,msgs INTEGER DEFAULT 0,leads INTEGER DEFAULT 0,replies INTEGER DEFAULT 0,t INTEGER,last INTEGER)',
  // calon grup Telegram yang ditemukan otomatis (pencarian web publik + cek halaman t.me) — Head Admin tinggal menekan Gabung
  "CREATE TABLE IF NOT EXISTS tg_cand(url TEXT PRIMARY KEY,title TEXT,kind TEXT,members INTEGER,online INTEGER,descr TEXT,prod TEXT,score INTEGER,st TEXT DEFAULT 'baru',src TEXT,t INTEGER,upd INTEGER)"];
const clip = (s, n) => String(s == null ? '' : s).slice(0, n), DAY = 864e5;
const TRY = { jpos: 1, jcoffe: 1, jdata: 1, jparc: 1, jkam: 1, jvc: 1, jtrading: 1 };
export function growCfg(C) { return { mode: C.tg_mode == 'listen' || C.tg_mode == 'off' ? C.tg_mode : 'reply', min: Math.max(30, Math.min(95, +C.tg_min || 60)), lynk: C.lynk || 'https://lynk.id/mucus', bot: C.tg_user || '' }; }
async function tg(tok, method, body) { const r = await fetch(`https://api.telegram.org/bot${tok}/${method}`, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(10000) }); const j = await r.json().catch(() => ({})); return j; }
async function botName(env, C, cfgSet) { if (C.tg_user) return C.tg_user; const j = await tg(C.tg_tok, 'getMe', {}).catch(() => ({})); const u = j && j.result && j.result.username || ''; if (u) await cfgSet(env, 'tg_user', u); return u; }
const esc = (s) => String(s || '').replace(/[<>&]/g, (c) => ({ '<': '&lt;', '>': '&gt;', '&': '&amp;' }[c]));
// dipanggil dari webhook bot bersama sebelum handler lama; true = sudah ditangani
export async function tgGrow(x) {
  const { env, C, b, cfgSet, origin, limited, aiJudge, guide, startLead } = x, m = b && b.message; if (!m || !m.chat || !C.tg_tok) return false;
  const chat = String(m.chat.id), type = m.chat.type, text = clip(String(m.text || m.caption || '').trim(), 1500), G = growCfg(C), now = Date.now();
  // ---- grup / supergrup ----
  if (type == 'group' || type == 'supergroup') {
    await env.DB.prepare('INSERT INTO tg_groups(chat,title,uname,t,last,msgs) VALUES(?,?,?,?,?,1) ON CONFLICT(chat) DO UPDATE SET title=excluded.title,uname=excluded.uname,last=excluded.last,msgs=msgs+1').bind(chat, clip(m.chat.title, 80), clip(m.chat.username || '', 40), now, now).run();
    if (G.mode == 'off' || !text || text.startsWith('/') || (m.from && m.from.is_bot)) return true;
    const g = await env.DB.prepare('SELECT on1 FROM tg_groups WHERE chat=?').bind(chat).first(); if (!g || !g.on1) return true;
    const r0 = ruleScore(text); if (r0.score < 30) return true; // saring cepat; obrolan biasa tidak dikirim ke AI
    if (await limited(env, 'tgai:' + chat, 30, 36e5)) return true;
    const who = m.from || {}, uname = who.username ? '@' + who.username : '', name = clip([who.first_name, who.last_name].filter(Boolean).join(' '), 60);
    const j = await aiJudge(env, text, { src: 'Telegram grup ' + (m.chat.title || ''), name }, origin);
    if (j.prod == 'none' || !PRODS[j.prod] || j.score < G.min) return true;
    const url = m.chat.username ? `https://t.me/${m.chat.username}/${m.message_id}` : '';
    const h = 'tg:' + chat + ':' + m.message_id, prod = TRY[j.prod] ? j.prod : 'jpos';
    const ins = await env.DB.prepare("INSERT OR IGNORE INTO agent_leads(h,t,src,url,author,phone,txt,prod,score,intent,summary,draft,ai,st,upd,note) VALUES(?,?,?,?,?,?,?,?,?,?,?,?,?,'baru',?,?)").bind(h, now, clip('tg:' + (m.chat.title || 'grup'), 40), url, clip((name || 'Anggota grup') + (uname ? ' (' + uname + ')' : ''), 80), '', text, j.prod, j.score, j.intent, j.summary, j.draft, j.ai, now, 'tgid:' + (who.id || '')).run();
    if (ins.meta && ins.meta.changes) await env.DB.prepare('UPDATE tg_groups SET leads=leads+1 WHERE chat=?').bind(chat).run();
    if (G.mode != 'reply') return true;
    // balasan di grup: sopan, sekali per orang per 3 hari & maks 1 balasan per grup tiap 5 menit (anti-spam)
    if (await limited(env, 'tgru:' + (who.id || uname), 1, 3 * DAY) || await limited(env, 'tgrg:' + chat, 1, 3e5)) return true;
    const bot = await botName(env, C, cfgSet), P = PRODS[prod];
    const lead = await env.DB.prepare('SELECT id FROM agent_leads WHERE h=?').bind(h).first();
    const msg = `Halo ${esc(name || uname || 'kak')} 👋 untuk kebutuhan itu bisa coba <b>${esc(P.n)}</b> dari HomeTech — ${esc(P.d)}.\nTekan <b>Coba gratis</b>, nanti saya kirim panduan singkatnya lewat chat pribadi.`;
    const kb = [[...(bot ? [{ text: '🚀 Coba gratis', url: `https://t.me/${bot}?start=t_${prod}_${lead ? lead.id : 0}` }] : []), { text: '🌐 Website HomeTech', url: origin + '/promo/?src=tg#daftar' }], [{ text: '🛍️ Lihat di lynk.id', url: G.lynk }]];
    const s = await tg(C.tg_tok, 'sendMessage', { chat_id: chat, text: msg, parse_mode: 'HTML', reply_to_message_id: m.message_id, allow_sending_without_reply: true, disable_web_page_preview: true, reply_markup: { inline_keyboard: kb } }).catch(() => ({}));
    if (s && s.ok) { await env.DB.prepare('UPDATE tg_groups SET replies=replies+1 WHERE chat=?').bind(chat).run(); if (lead) await env.DB.prepare("UPDATE agent_leads SET st='dikontak',upd=? WHERE id=? AND st='baru'").bind(now, lead.id).run(); }
    return true;
  }
  // ---- chat pribadi: /start t_<produk>_<lead> dari tombol "Coba gratis" ----
  const st = type == 'private' && text.match(/^\/start(?:@\w+)?\s+t_([a-z]+)(?:_(\d+))?/);
  if (!st) return false;
  const prod = TRY[st[1]] ? st[1] : 'jpos', P = PRODS[prod], g = guide(prod, origin), who = m.from || {}, name = clip(who.first_name || '', 60);
  const txt = `Halo ${esc(name)} 👋 terima kasih sudah tertarik dengan <b>${esc(P.n)}</b>.\n${esc(P.d)}\n\n<b>Cara mencoba:</b>\n${g.steps.map((s, i) => `${i + 1}. ${esc(s)}`).join('\n')}\n\nKalau ada yang ditanyakan, balas saja chat ini — saya bantu sampai bisa dipakai. Ketik STOP bila tidak ingin dihubungi lagi.`;
  const kb = [[{ text: '✅ Daftar / coba sekarang', url: g.link }], ...(g.apk ? [[{ text: '📲 Unduh aplikasi Android', url: g.apk }]] : []), [{ text: '🌐 Website HomeTech', url: origin + '/promo/?src=tg' }, { text: '🛍️ lynk.id', url: G.lynk }]];
  await tg(C.tg_tok, 'sendMessage', { chat_id: chat, text: txt, parse_mode: 'HTML', disable_web_page_preview: true, reply_markup: { inline_keyboard: kb } }).catch(() => ({}));
  await startLead({ prod, chat, name: clip([who.first_name, who.last_name].filter(Boolean).join(' '), 60), uname: who.username || '', text: txt.replace(/<[^>]+>/g, '').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&'), lead: +st[2] || 0 });
  return true;
}
export async function growAdmin(x) {
  const { env, p, M, b, J, C, cfgSet } = x;
  if (p == '/api/admin/tggrow' && M == 'GET') {
    const G = growCfg(C), bot = C.tg_tok ? await botName(env, C, cfgSet).catch(() => '') : '';
    const groups = (await env.DB.prepare('SELECT * FROM tg_groups ORDER BY last DESC LIMIT 100').all()).results;
    const n = await env.DB.prepare("SELECT COUNT(*) leads,SUM(CASE WHEN st IN ('dikontak','balas','deal') THEN 1 ELSE 0 END) kontak,SUM(CASE WHEN st='deal' THEN 1 ELSE 0 END) deal FROM agent_leads WHERE src LIKE 'tg:%'").first();
    const tried = await env.DB.prepare("SELECT COUNT(*) n,SUM(CASE WHEN st='selesai' THEN 1 ELSE 0 END) ok FROM hs_cust WHERE src='Telegram'").first();
    return J({ cfg: { ...G, bot, tok: !!C.tg_tok }, groups, n, tried });
  }
  if (p == '/api/admin/tggrow' && M == 'PUT') {
    if (['reply', 'listen', 'off'].includes(b.mode)) await cfgSet(env, 'tg_mode', b.mode);
    if (b.min != null) await cfgSet(env, 'tg_min', Math.max(30, Math.min(95, +b.min || 60)));
    if (typeof b.lynk == 'string') { const v = b.lynk.trim(); if (v && !/^https:\/\/[^\s"'<>]+$/.test(v)) return J({ e: 'Link harus diawali https://' }, 400); await cfgSet(env, 'lynk', v.slice(0, 200)); }
    if (b.chat != null) await env.DB.prepare('UPDATE tg_groups SET on1=? WHERE chat=?').bind(b.on ? 1 : 0, String(b.chat)).run();
    return J({ ok: 1 });
  }
  return null;
}

// ===== Pencari grup Telegram prospek (otomatis + cek link manual) =====
// daftar awal grup Indonesia yang sudah dicek (Des 2026) — dipakai bila mesin pencari menolak permintaan dari server Cloudflare
const SEED = [
  ['https://t.me/komunitas_umkm_indonesia', 'Komunitas UMKM Indonesia', 5686, 60, 'jpos'], ['https://t.me/+YPqvGd0oQwwzMGU1', 'Komunitas UMKM, BUMDES, KOPERASI, MAHASISWA - Indonesia (boleh iklan produk legal)', 1719, 23, 'jpos'],
  ['https://t.me/komunitasumkmsmeshub', 'Komunitas UMKM Indonesia - Smeshub', 1308, 0, 'jpos'], ['https://t.me/joinchat/BxndXHoIHnU2YmZl', 'Umkm Indonesia', 567, 6, 'jpos'], ['https://t.me/joinchat/F4cbZtcjUOoMMF9d', 'Komunitas UMKM Sinergi (infoumkmid)', 344, 0, 'jpos'],
  ['https://t.me/grup_jual_beli_seindonesia', 'Grup Jual Beli Indonesia', 271, 3, 'jpos'], ['https://t.me/joinchat/OUxNGxrQ6u6DqiIL3XQmyg', 'DROPSHIPER & SUPPLIER EXPERT', 224, 9, 'jpos'], ['https://t.me/groupdropship', 'Diskusi Dropshipper', 113, 3, 'jpos'], ['https://t.me/jualanlaris', 'Dropship-Reseller-Supplier', 102, 0, 'jpos'], ['https://t.me/vimall', 'Virtual Mall Indonesia', 152, 0, 'jpos'],
  ['https://t.me/ChartInvestorAcademy', 'Chart Investor Academy (CIA) — bincang saham IHSG', 17504, 120, 'jtrading'], ['https://t.me/forum_saham', 'Forum Saham', 7179, 269, 'jtrading'], ['https://t.me/+oCMJPFzpWeg0OGZl', 'Official Investor.ID', 6602, 111, 'jtrading'], ['https://t.me/cuan_saham', 'Cuan Saham Discussion', 799, 24, 'jtrading'],
];
async function seedCand(env) {
  const n = await env.DB.prepare('SELECT COUNT(*) c FROM tg_cand').first(); if (n && n.c >= SEED.length) return; const now = Date.now();
  for (const [url, title, m, o, prod] of SEED) { const score = Math.min(100, 40 + Math.min(25, Math.round(Math.log10(m + 1) * 7)) + Math.min(15, Math.round(o / 4)) + 20 + 10); await env.DB.prepare("INSERT OR IGNORE INTO tg_cand(url,title,kind,members,online,descr,prod,score,st,src,t,upd) VALUES(?,?,'grup',?,?,?,?,?,'baru','daftar awal',?,?)").bind(url, title, m, o, '', prod, score, now, now - 15 * DAY).run(); }
}
const GQ = ['grup umkm indonesia', 'komunitas umkm', 'grup reseller dropship', 'grup pengusaha warung', 'grup grosir distributor', 'komunitas kuliner usaha', 'grup jualan online', 'grup supplier sembako', 'grup diskusi saham', 'komunitas trader saham pemula', 'grup parenting ibu', 'komunitas pengusaha muda'];
const unx = (t) => String(t || '').replace(/&amp;/g, '&').replace(/&quot;/g, '"').replace(/&#39;/g, "'").replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim();
const normTg = (u) => { const m = String(u || '').match(/^https?:\/\/(?:www\.)?(?:t|telegram)\.me\/((?:joinchat\/|\+)[A-Za-z0-9_\-]{8,}|[A-Za-z][A-Za-z0-9_]{4,31})(?:[/?#].*)?$/i); if (!m) return ''; const k = m[1]; if (/^(s|share|addstickers|proxy|socks|iv|login|setlanguage|bot)$/i.test(k)) return ''; return 'https://t.me/' + k; };
const ID_RX = /\b(yang|dan|untuk|dengan|grup|komunitas|usaha|jualan|bisnis|saham|anak|toko|warung|pengusaha|reseller|indonesia|diskusi|harga)\b/i;
export async function tgProbe(url, ruleScore) {
  const r = await fetch(url, { headers: { 'User-Agent': 'Mozilla/5.0 (compatible; HomeTechBot/1.0)', 'Accept-Language': 'id,en' }, signal: AbortSignal.timeout(8000) });
  if (!r.ok) throw new Error('HTTP ' + r.status);
  const h = await r.text(), meta = (p) => unx((h.match(new RegExp('<meta property="og:' + p + '" content="([^"]*)"')) || [])[1]);
  const extra = unx((h.match(/class="tgme_page_extra">([\s\S]*?)<\/div>/) || [])[1]), title = meta('title'), descr = meta('description');
  if (!title || /^Telegram: (Contact|Join Group Chat)$/i.test(title) && !extra) throw new Error('bukan grup/channel publik');
  const num = (re) => { const m = extra.match(re); return m ? +m[1].replace(/[\s.,]/g, '') : 0; };
  const members = num(/([\d\s.,]+)\s*(?:members|anggota)/i), subs = num(/([\d\s.,]+)\s*(?:subscribers|pelanggan)/i), online = num(/([\d\s.,]+)\s*online/i);
  const kind = members ? 'grup' : subs ? 'channel' : 'lain', n = members || subs, txt = title + ' ' + descr, rs = ruleScore(txt);
  const indo = ID_RX.test(txt), prod = rs.prod && rs.prod != 'none' ? rs.prod : '';
  let score = (kind == 'grup' ? 40 : kind == 'channel' ? 10 : 0) + Math.min(25, Math.round(Math.log10(n + 1) * 7)) + Math.min(15, Math.round(online / 4)) + (prod ? 20 : 0) + (indo ? 10 : -45);
  let warn = '';
  if (/aplikasi (pos|kasir|akuntansi)|software house|jasa (pembuatan|bikin) (aplikasi|website)/i.test(txt) && /https?:\/\/|\.id\b|\.com\b/i.test(descr)) { score -= 40; warn = '⚠️ Grup milik penjual aplikasi sejenis (pesaing) — pantau saja, jangan promosi. '; }
  if (kind == 'lain') score = 0;
  if (notIndo(txt)) score = 0; // bukan grup Indonesia — tidak relevan untuk promosi HomeTech
  if (/judi|slot|gacor|casino|togel|bokep|18\+|pinjol|uang palsu|假钞|赌|porn|crypto pump|airdrop/i.test(txt)) score = 0; // grup berisiko/terlarang
  return { title: clip(title, 120), kind, members: n, online, descr: clip(warn + descr, 300), prod, score: Math.max(0, Math.min(100, score)) };
}
async function saveCand(env, url, p, src) { const now = Date.now(); await env.DB.prepare("INSERT INTO tg_cand(url,title,kind,members,online,descr,prod,score,st,src,t,upd) VALUES(?,?,?,?,?,?,?,?,'baru',?,?,?) ON CONFLICT(url) DO UPDATE SET title=excluded.title,kind=excluded.kind,members=excluded.members,online=excluded.online,descr=excluded.descr,prod=excluded.prod,score=excluded.score,upd=excluded.upd").bind(url, p.title, p.kind, p.members, p.online, p.descr, p.prod, p.score, src, now, now).run(); }
async function searchLinks(q) {
  const out = new Set(), grab = (t) => { for (const m of String(t).matchAll(/https?:\/\/(?:www\.)?t(?:elegram)?\.me\/[A-Za-z0-9_+\/\-]{5,}/gi)) { const u = normTg(m[0]); if (u) out.add(u); } };
  const tries = [`https://www.bing.com/search?format=rss&setlang=id&cc=ID&q=${encodeURIComponent('site:t.me ' + q)}`, `https://html.duckduckgo.com/html/?q=${encodeURIComponent('site:t.me ' + q)}`, `https://lite.duckduckgo.com/lite/?q=${encodeURIComponent('site:t.me ' + q)}`, `https://www.mojeek.com/search?q=${encodeURIComponent('site:t.me ' + q)}`];
  for (const u of tries) { try { const r = await fetch(u, { headers: { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64)', 'Accept-Language': 'id,en' }, signal: AbortSignal.timeout(8000) }); if (r.ok) grab(decodeURIComponent((await r.text()).replace(/%(?![0-9a-f]{2})/gi, '%25'))); } catch (e) { } if (out.size >= 8) break; }
  return [...out];
}
export async function growCron(env, C, cfgSet, now, ruleScore, force) {
  if (!force && (C.tgc_on === '0' || now - (+C.tgc_last || 0) < 36e5 - 6e5)) return null; await cfgSet(env, 'tgc_last', now); // terus-menerus tiap jam (setiap putaran cron) sampai dimatikan owner
  let qi = +C.tgc_qi || 0; const Q = [0, 1, 2].map((i) => GQ[(qi + i) % GQ.length]); await cfgSet(env, 'tgc_qi', (qi + 3) % GQ.length);
  await seedCand(env);
  // segarkan data grup lama (anggota/online) — juga memastikan daftar awal ikut dicek ulang
  for (const g of (await env.DB.prepare("SELECT url FROM tg_cand WHERE st!='abaikan' AND upd<? ORDER BY upd LIMIT 5").bind(now - 14 * DAY).all()).results) { try { const p = await tgProbe(g.url, ruleScore); if (p.kind != 'lain') await saveCand(env, g.url, p, 'diperbarui'); } catch (e) { await env.DB.prepare('UPDATE tg_cand SET upd=? WHERE url=?').bind(now, g.url).run(); } }
  let found = 0, checked = 0; const seen = new Set();
  for (const q of Q) {
    for (const u of (await searchLinks(q)).slice(0, 10)) {
      if (checked >= 15) break; if (seen.has(u)) continue; seen.add(u);
      if (await env.DB.prepare('SELECT 1 x FROM tg_cand WHERE url=? AND upd>?').bind(u, now - 14 * DAY).first()) continue;
      checked++; try { const p = await tgProbe(u, ruleScore); if (p.score >= 20) { await saveCand(env, u, p, 'cari: ' + q); found++; } } catch (e) { }
    }
  }
  return { q: Q, checked, found };
}
export async function candAdmin(x, ruleScore) {
  const { env, p, M, b, J, C, cfgSet } = x;
  if (p == '/api/admin/tgcand' && M == 'GET') await seedCand(env);
  if (p == '/api/admin/tgcand' && M == 'GET') {
    if (C.tgc_rst1 != '1') { await env.DB.prepare("UPDATE tg_cand SET st='baru' WHERE st='gabung'").run(); await cfgSet(env, 'tgc_rst1', '1'); }
    if (C.tgc_clean != '1') { const R0 = (await env.DB.prepare("SELECT url,title,descr FROM tg_cand WHERE st!='abaikan'").all()).results; for (const g of R0) if (notIndo((g.title || '') + ' ' + (g.descr || ''))) await env.DB.prepare("UPDATE tg_cand SET st='abaikan' WHERE url=?").bind(g.url).run(); await cfgSet(env, 'tgc_clean', '1'); }
    return J({ promo: PROMO, on: C.tgc_on !== '0', n: await env.DB.prepare("SELECT COUNT(*) total,SUM(CASE WHEN kind='grup' THEN 1 ELSE 0 END) grup,SUM(CASE WHEN score>=70 AND st!='abaikan' THEN 1 ELSE 0 END) hot,SUM(CASE WHEN st='gabung' THEN 1 ELSE 0 END) gabung,SUM(CASE WHEN shared_n>0 THEN 1 ELSE 0 END) shared FROM tg_cand").first(), bot: (await env.DB.prepare('SELECT COUNT(*) n FROM tg_groups WHERE on1=1').first()).n, list: (await env.DB.prepare("SELECT * FROM tg_cand WHERE st!='abaikan' ORDER BY CASE st WHEN 'baru' THEN 0 WHEN 'gabung' THEN 1 ELSE 2 END, score DESC LIMIT 60").all()).results, last: +C.tgc_last || 0 }); }
  if (p == '/api/admin/tgcand/slow' && M == 'POST') { await env.DB.prepare('UPDATE tg_cand SET slow=?,upd=? WHERE url=?').bind(b.on ? 1 : 0, Date.now(), String(b.url || '')).run(); return J({ ok: 1 }); }
  if (p == '/api/admin/tgcand' && M == 'POST') { const u = normTg(String(b.url || '').trim()); if (!u) return J({ e: 'Tempel link grup Telegram, mis. https://t.me/namagrup' }, 400); try { const r = await tgProbe(u, ruleScore); if (r.kind == 'lain') return J({ e: 'Link itu bukan grup/channel publik (mungkin akun orang atau link undangan kedaluwarsa)' }, 400); await saveCand(env, u, r, 'manual'); return J({ ok: 1, ...r, url: u }); } catch (e) { return J({ e: 'Tidak bisa membaca halaman grup: ' + e.message }, 400); } }
  if (p == '/api/admin/tgcand/run' && M == 'POST') return J({ ok: 1, ...(await growCron(env, C, cfgSet, Date.now(), ruleScore, true)) });
  if (p == '/api/admin/tgcand/shared' && M == 'POST') { const U = (Array.isArray(b.urls) ? b.urls : []).slice(0, 100).map(String); const now = Date.now(); for (const u of U) await env.DB.prepare("UPDATE tg_cand SET shared_t=?,shared_n=COALESCE(shared_n,0)+1,upd=? WHERE url=?").bind(now, now, u).run(); return J({ ok: 1, n: U.length }); }
  if (p == '/api/admin/tgcand/on' && M == 'POST') { await cfgSet(env, 'tgc_on', b.on ? '1' : '0'); return J({ ok: 1 }); }
  if (p == '/api/admin/tgcand/st' && M == 'POST') { const st = ['baru', 'gabung', 'abaikan'].includes(b.st) ? b.st : 'baru'; await env.DB.prepare('UPDATE tg_cand SET st=?,upd=? WHERE url=?').bind(st, Date.now(), String(b.url || '')).run(); return J({ ok: 1 }); }
  return null;
}

// ===== Teks promosi HomeTech (dipakai di Head Admin, deskripsi bot, grup & lynk.id) =====
export const PROMO = {
  intro: `👋 Halo, saya dari *HomeTech* — software house Indonesia yang membuat aplikasi praktis untuk usaha dan keluarga. Semua aplikasi bisa dicoba dulu, dibuat dan didukung langsung oleh tim lokal.

🧾 *J-POS* — kasir & stok untuk toko, grosir, trader dan distributor. Tetap jalan tanpa internet, multi-pengguna, sales kanvas dengan GPS & rute kunjungan, piutang/utang, laporan keuangan otomatis ke WhatsApp/Telegram. Gratis coba 30 hari, paket mulai Rp25.000/bulan.
☕ *JCOFFE POS* — kasir kafe & warkop: menu, meja, laporan laba harian, struk Bluetooth.
📈 *J-DATA Report* — file Excel penjualan distributor jadi laporan omset, outlet aktif & grafik target, siap kirim.
🛡️ *JParc* — pengawasan HP anak yang transparan: batas waktu layar, lokasi, aturan aplikasi & situs.
📹 *JKam* — ubah HP bekas jadi kamera pemantau rumah/toko yang bisa dilihat dari HP lain.
🎥 *JVC* — live streaming & video call.
📊 *JTRADING* — alat bantu analisa saham Indonesia & AS: kartu Layak/Pantau/Hindari, entry-target-stop-loss, mode ketat pengelolaan risiko. (Bukan ajakan beli/jual, trading saham berisiko.)

Butuh aplikasi khusus? Kami juga membuat aplikasi Android, website & bot sesuai kebutuhan usaha — konsultasi gratis.

🌐 Website & coba gratis: {web}
🛍️ Toko online: {lynk}`,
  short: 'HomeTech: aplikasi kasir J-POS & JCOFFE, laporan J-DATA, pengawasan HP anak JParc, CCTV dari HP bekas JKam, analisa saham JTRADING. Coba gratis!',
  bot: 'Asisten HomeTech 🤖 Tekan Start untuk mencoba aplikasi kasir J-POS/JCOFFE, laporan J-DATA, JParc (HP anak), JKam (CCTV HP bekas), JVC atau JTRADING. Ketik pertanyaan Anda, saya bantu sampai bisa dipakai.',
  lynk: 'HomeTech — aplikasi untuk usaha & keluarga 🇮🇩\n🧾 Kasir & stok J-POS (gratis 30 hari) · ☕ JCOFFE POS · 📈 J-DATA Report · 🛡️ JParc · 📹 JKam · 📊 JTRADING\nCoba gratis & tanya-tanya 👇',
  group: `Halo semua 🙏 izin memperkenalkan diri, saya pembuat aplikasi kasir *J-POS* (HomeTech). Kalau ada yang sedang cari aplikasi kasir/stok yang bisa offline, untuk toko, grosir atau sales lapangan, boleh tanya di sini — saya bantu jawab, gratis dicoba 30 hari. Terima kasih admin 🙏`,
};
// pasang deskripsi bot Telegram sekali (tampil sebelum orang menekan Start)
export async function botDesc(env, C, cfgSet) { if (!C.tg_tok || C.tg_desc == '2') return; try { await tg(C.tg_tok, 'setMyDescription', { description: PROMO.bot.slice(0, 512) }); await tg(C.tg_tok, 'setMyShortDescription', { short_description: PROMO.short.slice(0, 120) }); await cfgSet(env, 'tg_desc', '2'); } catch (e) { } }
