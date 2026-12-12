// Jalur pemasaran Telegram HomeTech:
//   grup Telegram proyek HomeTech (bot bersama ditambahkan sebagai admin) → setiap pesan dinilai niat belinya (aturan + Workers AI)
//   → calon pembeli dicatat di AI Leads → (mode "balas") bot membalas di grup dengan tombol "Coba gratis" / website HomeTech / lynk.id
//   → pengguna menekan "Coba gratis" (= /start di chat pribadi bot, syarat Telegram sebelum bot boleh mengirim pesan pribadi)
//   → bot mengirim panduan mencoba aplikasi yang dibutuhkan → masuk antrean AI follow-up (Daftar & Perpanjang) lewat Telegram sampai selesai.
// Bot TIDAK pernah mengirim pesan pribadi ke orang yang belum menekan Start (dilarang Telegram & dianggap spam).
import { PRODS, ruleScore } from './agent.js';
export const GSCHEMA = ['CREATE TABLE IF NOT EXISTS tg_groups(chat TEXT PRIMARY KEY,title TEXT,uname TEXT,on1 INTEGER DEFAULT 1,msgs INTEGER DEFAULT 0,leads INTEGER DEFAULT 0,replies INTEGER DEFAULT 0,t INTEGER,last INTEGER)'];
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
