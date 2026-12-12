// Fitur gratis "Foto → Video" di website HomeTech: video dibuat di browser pengunjung (biaya server Rp0).
// Server hanya: (1) menulis naskah iklan/tren dengan Workers AI (kuota gratis harian) dan (2) mencatat pemakaian untuk Head Admin.
import { aiRun } from './agent.js';
export const VSCHEMA = ['CREATE TABLE IF NOT EXISTS vid_log(id INTEGER PRIMARY KEY AUTOINCREMENT,t INTEGER,ev TEXT,mode TEXT,style TEXT,dv TEXT,ip TEXT)', 'CREATE INDEX IF NOT EXISTS vid_log_t ON vid_log(t)'];
const EV = ['buka', 'foto', 'naskah', 'suara', 'pratinjau', 'buat', 'jadi', 'unduh', 'bagikan'];
const c = (v, n) => String(v || '').slice(0, n);
export async function vidPublic({ env, p, M, b, ip, J, limited }) {
  if (p == '/api/hs/vid' && M == 'POST') {
    if (!EV.includes(b.ev)) return J({ ok: 1 }); if (await limited(env, 'vid:' + ip, 120, 36e5)) return J({ ok: 1 });
    await env.DB.prepare('INSERT INTO vid_log(t,ev,mode,style,dv,ip) VALUES(?,?,?,?,?,?)').bind(Date.now(), b.ev, c(b.mode, 10), c(b.style, 12), c(b.dv, 10), c(ip, 45)).run(); return J({ ok: 1 });
  }
  if (p == '/api/hs/vscript' && M == 'POST') {
    if (!env.AI || (await limited(env, 'vsc:' + ip, 15, 36e5))) return J({ error: 'limit' });
    const prod = b.mode != 'tren', name = c(b.name, 40), desc = c(b.desc, 80), tone = c(b.tone, 12) || 'semangat', n = +b.dur >= 15 ? 4 : 3;
    const sys = `Kamu copywriter video pendek Indonesia (TikTok/Reels). Tulis naskah ${prod ? 'iklan produk bergaya iklan TV' : 'video tren lucu/relatable untuk foto wajah atau karakter'} dengan nada ${tone}. Bahasa Indonesia santai, kalimat sangat pendek, menarik di 2 detik pertama. Jangan mengarang harga, klaim kesehatan, atau janji yang tidak diberikan pengguna. Balas HANYA JSON: {"judul":"≤32 karakter","sub":"≤45 karakter${prod ? ', boleh harga bila diberikan' : ', boleh kosong'}","cta":"≤24 karakter","naskah":["${n} baris, masing-masing ≤40 karakter, untuk subtitle & dibacakan"]}`;
    try {
      const raw = await aiRun(env, ['@cf/meta/llama-3.3-70b-instruct-fp8-fast'], { messages: [{ role: 'system', content: sys }, { role: 'user', content: prod ? `Produk: ${name || '(tidak disebut)'}\nKeunggulan/harga: ${desc || '(tidak disebut)'}` : `Tema bebas sesuai nada ${tone}.${name ? ' Nama/akun: ' + name : ''}` }], max_tokens: 300, temperature: .8 });
      const o = JSON.parse(String(raw).match(/\{[\s\S]*\}/)[0]);
      return J({ judul: c(o.judul, 38), sub: c(o.sub, 50), cta: c(o.cta, 32), naskah: (Array.isArray(o.naskah) ? o.naskah : []).slice(0, 5).map((x) => c(x, 60)) });
    } catch (e) { return J({ error: 'ai' }); }
  }
  return null;
}
export async function vidStats(env) {
  const d1 = Date.now() - 864e5, d7 = Date.now() - 7 * 864e5;
  try {
    const r = (await env.DB.prepare('SELECT ev, SUM(t>?) h, COUNT(*) w FROM vid_log WHERE t>? GROUP BY ev').bind(d1, d7).all()).results;
    const all = await env.DB.prepare("SELECT COUNT(*) n, COUNT(DISTINCT ip) u FROM vid_log WHERE ev='jadi'").first();
    const users = await env.DB.prepare("SELECT COUNT(DISTINCT ip) u FROM vid_log WHERE ev='buka' AND t>?").bind(d7).first();
    const modes = (await env.DB.prepare("SELECT mode, COUNT(*) n FROM vid_log WHERE ev='jadi' AND t>? GROUP BY mode").bind(d7).all()).results;
    return { ev: Object.fromEntries(r.map((x) => [x.ev, { h: x.h || 0, w: x.w || 0 }])), total: all.n || 0, totalUsers: all.u || 0, visitors7: users.u || 0, modes };
  } catch (e) { return null; }
}
