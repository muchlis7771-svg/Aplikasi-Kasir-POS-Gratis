// Koneksi akun Gemini (Google AI Studio) milik owner — API key gratis.
// Dipakai untuk: (1) suara AI bahasa Indonesia dari teks di fitur Foto → Video, (2) otak tambahan AI CS.
// Kunci disimpan sebagai secret Cloudflare GEMINI_API_KEY (paling aman) atau diisi dari Head Admin (tabel cfg, tidak pernah dikirim balik ke browser).
const API = 'https://generativelanguage.googleapis.com/v1beta/models/';
const TTS_MODELS = ['gemini-3.8-flash-tts-preview', 'gemini-3.1-flash-tts-preview', 'gemini-2.5-flash-preview-tts'];
const CHAT_MODELS = ['gemini-flash-lite-latest', 'gemini-2.5-flash-lite', 'gemini-flash-latest', 'gemini-2.5-flash'];
export const VOICES = { cewek: 'Kore', cowok: 'Puck', kartun: 'Leda', berat: 'Charon', ceria: 'Aoede', tegas: 'Fenrir' };
let OKTTS = null, OKCHAT = null;
export const gemKey = (env, C) => env.GEMINI_API_KEY || (C && C.gemini_key) || '';
async function call(key, model, body, ms) {
  let r = await fetch(API + model + ':generateContent', { method: 'POST', headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms || 25000) });
  if (r.status == 400 || r.status == 401 || r.status == 403) { const r2 = await fetch(API + model + ':generateContent?key=' + encodeURIComponent(key), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), signal: AbortSignal.timeout(ms || 25000) }); if (r2.ok || r2.status == 429) r = r2; }
  const j = await r.json().catch(() => ({}));
  if (!r.ok) { const e = new Error((j.error && j.error.message || 'HTTP ' + r.status).slice(0, 200)); e.code = r.status; throw e; }
  return j;
}
// "balapan bertahap": model pertama jalan, bila belum menjawab dalam `gap` ms model berikutnya ikut dijalankan; jawaban tercepat dipakai
function hedge(key, list, cached, body, ms, setOk, gap) {
  const order = cached ? [cached, ...list.filter((m) => m != cached)] : list.slice();
  return new Promise((ok, no) => {
    let i = 0, live = 0, done = false, last = null, tmr = null;
    const next = () => {
      if (done || i >= order.length) { if (!live && !done) { done = true; no(last || new Error('Gemini tidak tersedia')); } return; }
      const m = order[i++]; live++; clearTimeout(tmr); tmr = setTimeout(next, gap);
      call(key, m, body, ms).then((j) => { const t = ((((j.candidates || [])[0] || {}).content || {}).parts || []).map((p) => p.text || '').join(''); if (!t.trim()) throw new Error('Gemini kosong'); return t; })
        .then((t) => { live--; if (!done) { done = true; clearTimeout(tmr); setOk(m); ok(t); } }, (e) => { live--; last = e; next(); });
    };
    next();
  });
}
async function tryModels(key, list, cached, body, ms, setOk) {
  const order = cached ? [cached, ...list.filter((m) => m != cached)] : list; let last = null;
  for (const m of order) { try { const j = await call(key, m, body, ms); setOk(m); return j; } catch (e) { last = e; if (e.code == 429 || e.code == 401 || e.code == 403) throw e; } }
  throw last || new Error('Gemini tidak tersedia');
}
// teks → suara (PCM 16-bit 24 kHz mono, base64)
export async function gemTTS(env, C, text, voice, style) {
  const key = gemKey(env, C); if (!key) throw new Error('nokey');
  const prompt = `Bacakan dalam bahasa Indonesia${style ? ' dengan gaya ' + style : ''}, jelas dan natural:\n${text}`;
  const j = await tryModels(key, TTS_MODELS, OKTTS, { contents: [{ parts: [{ text: prompt }] }], generationConfig: { responseModalities: ['AUDIO'], speechConfig: { voiceConfig: { prebuiltVoiceConfig: { voiceName: VOICES[voice] || 'Kore' } } } } }, 45000, (m) => (OKTTS = m));
  const part = (((j.candidates || [])[0] || {}).content || {}).parts || [], d = part.find((p) => p.inlineData);
  if (!d) throw new Error('Gemini tidak mengembalikan suara');
  return { pcm: d.inlineData.data, mime: d.inlineData.mimeType || 'audio/L16;rate=24000', model: OKTTS };
}
// percakapan (dipakai AI CS) — messages gaya OpenAI → format Gemini
export async function gemChat(env, C, messages, maxTokens, temp) {
  const key = gemKey(env, C); if (!key) throw new Error('nokey');
  const sys = messages.filter((m) => m.role == 'system').map((m) => m.content).join('\n\n');
  const contents = messages.filter((m) => m.role != 'system').map((m) => ({ role: m.role == 'assistant' ? 'model' : 'user', parts: [{ text: String(m.content) }] }));
  // token jawaban dilebihkan: model "berpikir" memakai sebagian token sebelum menjawab
  return await hedge(key, CHAT_MODELS, OKCHAT, { systemInstruction: sys ? { parts: [{ text: sys }] } : undefined, contents, generationConfig: { maxOutputTokens: Math.max(400, (maxTokens || 600) * 2), temperature: temp == null ? .4 : temp } }, 12000, (m) => (OKCHAT = m), 4000);
}
export async function gemAdmin(x) {
  const { env, p, M, b, J, C, cfgSet } = x; if (!p.startsWith('/api/admin/gemini')) return null;
  if (p == '/api/admin/gemini' && M == 'GET') { const k = gemKey(env, C); const d1 = Date.now() - 864e5; let tts = 0; try { tts = (await env.DB.prepare("SELECT COUNT(*) n FROM vid_log WHERE ev='tts' AND t>?").bind(d1).first()).n; } catch (e) { } return J({ on: !!k, src: env.GEMINI_API_KEY ? 'secret' : C.gemini_key ? 'admin' : '', mask: k ? k.slice(0, 4) + '…' + k.slice(-4) : '', cs: C.gem_cs !== '0', tts: C.gem_tts !== '0', ttsMax: +C.gem_tts_max || 10, tts24: tts, lastErr: C.gem_err || '' }); }
  if (p == '/api/admin/gemini' && M == 'POST') {
    if (b.key != null) { const k = String(b.key).trim(); if (k && !/^[A-Za-z0-9_.\-]{20,400}$/.test(k)) return J({ error: 'Format API key tidak dikenali — salin persis dari Google AI Studio (tanpa spasi)' }, 400); await cfgSet(env, 'gemini_key', k); }
    if (b.cs != null) await cfgSet(env, 'gem_cs', b.cs ? '1' : '0'); if (b.tts != null) await cfgSet(env, 'gem_tts', b.tts ? '1' : '0'); if (b.ttsMax != null) await cfgSet(env, 'gem_tts_max', String(Math.max(0, Math.min(1000, +b.ttsMax || 0))));
    return J({ ok: 1 });
  }
  if (p == '/api/admin/gemini/test' && M == 'POST') {
    const C2 = await (async () => { const r = {}; (await env.DB.prepare('SELECT k,v FROM cfg').all()).results.forEach((x2) => (r[x2.k] = x2.v)); return r; })(), out = {}, key = gemKey(env, C2);
    if (!key) return J({ keyErr: 'Belum ada API key' });
    // 1) cek kunci lewat daftar model (cepat, tidak memakai kuota)
    try {
      let r = await fetch(API.replace(/\/$/, '') + '?pageSize=200', { headers: { 'x-goog-api-key': key }, signal: AbortSignal.timeout(8000) });
      if (!r.ok) r = await fetch(API.replace(/\/$/, '') + '?pageSize=200&key=' + encodeURIComponent(key), { signal: AbortSignal.timeout(8000) });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) out.keyErr = (j.error && j.error.message || 'HTTP ' + r.status).slice(0, 200);
      else { const ids = (j.models || []).map((m) => String(m.name || '').replace('models/', '')); out.key = 'ok'; out.models = ids.length; const tts = ids.filter((m) => /tts/i.test(m)); if (tts.length) { TTS_MODELS.unshift(...tts.filter((m) => !TTS_MODELS.includes(m)).slice(0, 2)); OKTTS = TTS_MODELS.find((m) => tts.includes(m)) || tts[0]; } out.ttsAvail = tts.slice(0, 4); const ch = CHAT_MODELS.find((m) => ids.includes(m)); if (ch) OKCHAT = ch; }
    } catch (e) { out.keyErr = 'Google tidak merespons (' + e.message + ')'; }
    if (out.keyErr) return J(out);
    // 2) tes chat & suara bersamaan, maksimal ±18 detik agar tidak melewati batas waktu browser
    const lim = (pr) => Promise.race([pr, new Promise((_, rj) => setTimeout(() => rj(new Error('Google lambat merespons — coba tes lagi sebentar')), 18000))]);
    await Promise.all([
      lim(gemChat(env, C2, [{ role: 'user', content: 'Jawab satu kalimat: halo, kamu siap jadi CS HomeTech?' }], 80)).then((t) => { out.chat = t.slice(0, 160); out.chatModel = OKCHAT; }, (e) => { out.chatErr = e.message; }),
      (C2.gem_tts_ok || '').slice(0, 10) == new Date().toISOString().slice(0, 10) && !b.tts
        ? Promise.resolve().then(() => { out.tts = 'ok'; out.ttsSkip = 1; out.ttsModel = (C2.gem_tts_ok || '').slice(11); })
        : lim(gemTTS(env, C2, 'Halo, ini suara AI HomeTech.', 'cewek')).then(async (a) => { out.tts = 'ok'; out.ttsModel = a.model; out.ttsKB = Math.round(a.pcm.length * .75 / 1024); await cfgSet(env, 'gem_tts_ok', new Date().toISOString().slice(0, 10) + ' ' + a.model); }, (e) => { out.ttsErr = /quota|exhaust|429/i.test(e.message) ? 'Jatah suara gratis Google hari ini sudah habis (dipakai tes berulang). Normal kembali besok — AI CS tidak terpengaruh.' : e.message; })
    ]);
    return J(out);
  }
  return null;
}
