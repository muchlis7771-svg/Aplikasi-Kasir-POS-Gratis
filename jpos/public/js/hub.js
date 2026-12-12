/* ---------- Head Admin: Hub semua aplikasi HomeTech + AI Pemburu Leads + AI Customer Service ---------- */
let HUB = null, HUBS = {}, HAG = null, HAGF = 'baru', HAGP = '', HCS = null;
const hubJ = (o) => JSON.stringify(o);
/* ===== Hub ===== */
async function hubLoad() { try { HUB = await haApi('/api/admin/hub'); hubPing(); } catch (e) { HUB = { err: e.message }; } if (MODE == 'ha' && HA.tab == 'hub') R(); }
// cek status tiap aplikasi dari browser (antar-worker satu akun tidak bisa saling fetch lewat workers.dev)
async function hubPing() {
  for (const a of HUB.apps) {
    const base = a.url || location.origin; HUBS[a.id] = { ck: 1 };
    (async () => {
      const t0 = performance.now(); let s = { ok: 0 };
      try {
        if (a.ver) { const r = await fetch(base + a.ver, { cache: 'no-store', signal: AbortSignal.timeout(7000) }); const j = await r.json(); s = { ok: 1, v: j.version || '', ms: Math.round(performance.now() - t0) }; }
        else { await fetch(base + (a.id == 'jpos' ? '/api/ping' : '/'), { mode: a.id == 'jpos' ? 'cors' : 'no-cors', cache: 'no-store', signal: AbortSignal.timeout(7000) }); s = { ok: 1, ms: Math.round(performance.now() - t0) }; }
      } catch (e) { s = { ok: 0, err: e.name == 'TimeoutError' ? 'timeout' : 'tidak terjangkau' }; }
      if (a.id == 'jpos') s.v = 'v' + (typeof APPV != 'undefined' ? APPV : '');
      HUBS[a.id] = s; if (MODE == 'ha' && HA.tab == 'hub' && !$('.md')) R();
    })();
  }
}
function hubView() {
  if (!HUB) { hubLoad(); return '<div class="cd mu">Memuat semua aplikasi…</div>'; } if (HUB.err) return `<div class="cd rd">${esc(HUB.err)}</div>`;
  const on = HUB.apps.filter((a) => HUBS[a.id] && HUBS[a.id].ok).length, ag = HUB.agent || [], agB = ag.reduce((s, x) => s + (x.baru || 0), 0), agD = ag.reduce((s, x) => s + (x.deal || 0), 0), dl = Object.fromEntries((HUB.dl || []).map((x) => [x.app, x.n])), agp = Object.fromEntries(ag.map((x) => [x.prod, x]));
  const card = (a) => { const s = HUBS[a.id] || {}, dot = s.ck ? '<span class="chip">⏳ cek…</span>' : s.ok ? `<span class="chip g">● Online${s.ms ? ' · ' + s.ms + ' ms' : ''}</span>` : `<span class="chip r">● Offline${s.err ? ' · ' + s.err : ''}</span>`, L = agp[a.id] || {};
    const met = a.id == 'jpos' ? `${HUB.jpos.active || 0} toko aktif · ${HUB.jpos.paid || 0} berbayar · +${HUB.jpos.baru7 || 0} toko/7 hari` : '';
    return `<div class="cd hubc"><div class="row" style="margin:0"><b style="font-size:15px">${a.e} ${esc(a.n)}</b>${dot}</div><small class="mu">${esc(a.d)}${s.v ? ' · ' + esc(String(s.v).startsWith('v') ? s.v : 'v' + s.v) : ''}</small>${met ? `<small style="display:block;margin-top:4px">${met}</small>` : ''}
<small style="display:block;margin-top:4px">🤖 Leads AI: <b>${L.n || 0}</b>${L.baru ? ` (${L.baru} baru)` : ''}${L.deal ? ` · ${L.deal} deal` : ''}${dl[a.id] ? ` · ⬇️ ${dl[a.id]} pengunduh/30 hari` : ''}</small>
<div class="wrap" style="margin-top:8px">${a.id == 'jpos' ? `<button class="gh pri" onclick="HA.tab='dash';R()">Kelola toko</button>` : a.admin ? `<a class="gh pri" target="_blank" rel="noopener" href="${esc(a.admin)}">Buka dashboard ↗</a>` : ''}${a.url ? `<a class="gh" target="_blank" rel="noopener" href="${esc(a.url)}">Web</a>` : ''}<button class="gh" onclick="HAGP='${a.id}';HAGF='';HA.tab='agent';R()">Leads</button></div></div>`; };
  return kpi([['Aplikasi online', on + '/' + HUB.apps.length, 'dicek langsung'], ['Leads AI baru', agB, agD + ' deal', "HA.tab='agent';R()"], ['Pesanan & projek web', (HUB.web.pesan || 0) + (HUB.web.projek || 0), 'belum dihubungi', "HA.tab='lead';R()"], ['Pengunjung web', HUB.visit.today, HUB.visit.d7 + ' / 7 hari']])
    + (HUB.vid ? (() => { const V = HUB.vid, e = (k) => V.ev[k] || { h: 0, w: 0 }; return `<div class="cd" style="border-color:#6d5cf6"><div class="row" style="margin:0"><b>🎬 Foto → Video (fitur gratis website)</b><a class="gh" href="/promo/video.html" target="_blank" rel="noopener">Buka ↗</a></div>
<div class="kgrid" style="display:grid;grid-template-columns:repeat(auto-fill,minmax(120px,1fr));gap:8px;margin-top:8px">${[['Pengunjung fitur', V.visitors7, '7 hari'], ['Video jadi', e('jadi').h, 'hari ini · ' + e('jadi').w + ' / 7 hari'], ['Diunduh', e('unduh').w, '7 hari'], ['Dibagikan', e('bagikan').w, '7 hari'], ['Naskah AI', e('naskah').w, '7 hari'], ['Total video', V.total, V.totalUsers + ' orang']].map(([a, b, c]) => `<div class="hubl"><small class="mu">${a}</small><b style="display:block;font-size:20px">${b || 0}</b><small class="mu">${c}</small></div>`).join('')}</div>
${(V.modes || []).length ? `<small class="mu" style="display:block;margin-top:6px">${V.modes.map((m) => (m.mode == 'tren' ? '🤳 Video tren: ' : '🛍️ Iklan produk: ') + m.n).join(' · ')} (7 hari)</small>` : ''}
<small class="mu" style="display:block;margin-top:4px">Alur: buka ${e('buka').w} → unggah foto ${e('foto').w} → pratinjau ${e('pratinjau').w} → video jadi ${e('jadi').w} (7 hari)</small></div>`; })() : '')
    + ((HUB.tries || []).length ? `<div class="cd"><b>▶ Dicoba dari website (7 hari): ${HUB.tries.reduce((a, x) => a + x.n, 0)} kali</b><div class="wrap" style="margin-top:6px">${HUB.tries.map((x) => `<span class="chip g">${esc(x.app)} · ${x.n}</span>`).join('')}</div><small class="mu">Pengunjung yang menekan tombol Coba gratis / demo di website HomeTech.</small></div>` : '')
    + `<div class="hubg">${HUB.apps.map(card).join('')}</div>`
    + (HUB.top && HUB.top.length ? `<div class="cd"><div class="row" style="margin:0"><b>🔥 Leads terpanas</b><button class="gh" onclick="HA.tab='agent';R()">Semua →</button></div>${HUB.top.map((x) => `<div class="hubl"><span class="chip ${x.score >= 75 ? 'g' : 'o'}">${x.score}</span> <b>${esc(HUB.prods[x.prod] || x.prod)}</b> · <small>${esc(x.author || x.src)}</small><small class="mu" style="display:block">${esc(x.summary || '')}</small></div>`).join('')}</div>` : '')
    + `<div class="cd"><small class="mu">AI: ${HUB.ai ? '✅ Workers AI aktif' : '⚠️ Workers AI belum aktif (pakai aturan)'} · Status dicek dari HP/browser Anda.</small> <button class="gh" onclick="hubEdit()">⚙️ Ubah alamat aplikasi</button></div>`;
}
function hubEdit() {
  const m = modal(`<h3>Alamat aplikasi</h3><small class="mu">URL web/worker, link dashboard admin, dan endpoint versi (opsional, mis. /api/public/apps).</small>${HUB.apps.filter((a) => a.id != 'jpos').map((a) => `<div class="cd" style="margin:8px 0"><b>${a.e} ${esc(a.n)}</b><label>URL<input id="hu_${a.id}" value="${esc(a.url)}" placeholder="https://…"></label><label>Dashboard admin<input id="ha_${a.id}" value="${esc(a.admin)}" placeholder="https://…"></label><label>Endpoint versi<input id="hv_${a.id}" value="${esc(a.ver)}" placeholder="/api/public/apps"></label></div>`).join('')}<div class="fm2"><button class="gh" id="x">Batal</button><button class="pri" id="ok">Simpan</button></div>`);
  $('#x', m).onclick = () => m.close();
  $('#ok', m).onclick = async () => { const apps = {}; for (const a of HUB.apps) if (a.id != 'jpos') apps[a.id] = { url: $('#hu_' + a.id, m).value.trim(), admin: $('#ha_' + a.id, m).value.trim(), ver: $('#hv_' + a.id, m).value.trim() }; try { await haApi('/api/admin/hub', { method: 'PUT', body: hubJ({ apps }) }); m.close(); HUB = null; R(); toast('Tersimpan'); } catch (e) { toast(e.message); } };
}
/* ===== AI Pemburu Leads ===== */
const AGST = { baru: ['Baru', 'o'], dikontak: ['Dikontak', ''], balas: ['Membalas', 'g'], deal: ['Deal', 'g'], abaikan: ['Diabaikan', ''] };
async function agLoad() { try { HAG = await haApi('/api/admin/agent'); } catch (e) { HAG = { err: e.message }; } if (MODE == 'ha' && HA.tab == 'agent') R(); }
const agSrc = (s) => { s = String(s || ''); return s.startsWith('site:') ? '🌐 Website · ' + s.slice(5) : s.startsWith('reddit:') ? '👽 Reddit r/' + s.slice(7) : s.startsWith('web:') ? '🔎 ' + s.slice(4) : s.startsWith('tempel:') ? '📋 Tempel · ' + s.slice(7) : s.startsWith('tg:') ? '💬 Telegram · ' + s.slice(3) : s; };
function agView() {
  if (!HAG) { agLoad(); return '<div class="cd mu">Memuat…</div>'; } if (HAG.err) return `<div class="cd rd">${esc(HAG.err)}</div>`;
  const c = HAG.cfg, n = HAG.n || {}, P = HAG.prods, L = HAG.list.filter((x) => (!HAGF || x.st == HAGF || (HAGF == 'dikontak' && x.st == 'balas')) && (!HAGP || x.prod == HAGP)), r0 = HAG.runs[0];
  return kpi([['Leads baru', n.baru || 0, 'menunggu dihubungi'], ['Sedang diproses', n.proses || 0], ['Deal', n.deal || 0], ['Ditemukan 7 hari', n.d7 || 0, 'total ' + (n.total || 0)]])
    + `<div class="cd"><div class="row" style="margin:0"><b>🤖 AI Pemburu Leads</b><span class="chip ${c.on ? 'g' : ''}">${c.on ? 'Aktif tiap ' + c.every + ' jam' : 'Mati'}</span></div>
<small class="mu">${HAG.ai ? 'Workers AI menilai niat beli & menyiapkan pesan' : '⚠️ Workers AI belum aktif — penilaian pakai aturan'}. Sumber: website HomeTech (pesanan, projek, unduhan, chat)${c.web ? ', pencarian web publik' : ''}${c.reddit ? ', Reddit' : ''} + tempelan Anda. Calon pembeli yang punya nomor (pemesan/chat website, tempelan berisi nomor) <b>otomatis diserahkan ke AI follow-up</b> (tab 🔁 Daftar &amp; Perpanjang). Yang hanya berupa postingan publik tanpa kontak: buka postingannya &amp; kirim draf balasan.</small>
${r0 ? `<small style="display:block;margin-top:4px">Terakhir: ${dstr(r0.t)} ${hm(r0.t)} (${r0.how}) — dicek ${r0.seen}, lead baru ${r0.added}, dinilai AI ${r0.ai}${r0.err ? ` · <span class="rd">${esc(r0.err.slice(0, 120))}</span>` : ''}${c.next ? ` · berikutnya ±${hm(c.next)}` : ''}</small>` : ''}
<div class="wrap" style="margin-top:8px"><button class="gh pri" onclick="agRun(this)">▶ Jalankan sekarang</button><button class="gh" onclick="agPaste()">📋 Tempel postingan</button><button class="gh" onclick="agCfg()">⚙️ Pengaturan</button></div></div>${tgView()}
<div class="cd"><div class="seg" style="margin:0">${[['', 'Semua'], ['baru', 'Baru'], ['dikontak', 'Dikontak'], ['deal', 'Deal'], ['abaikan', 'Diabaikan']].map((x) => `<button class="${HAGF == x[0] ? 'a' : ''}" onclick="HAGF='${x[0]}';R()">${x[1]}</button>`).join('')}</div>
<select style="margin-top:6px" onchange="HAGP=this.value;R()"><option value="">Semua produk</option>${Object.entries(P).map(([k, v]) => `<option value="${k}" ${HAGP == k ? 'selected' : ''}>${esc(v)}</option>`).join('')}</select></div>`
    + (L.length ? L.map((x) => `<div class="cd ${x.st == 'baru' ? 'tkc nw' : ''}"><div class="row" style="margin:0"><span><span class="chip ${x.score >= 75 ? 'g' : x.score >= 50 ? 'o' : ''}" title="peluang beli">${x.score}</span> <b>${esc(P[x.prod] || x.prod)}</b></span><span class="chip ${AGST[x.st] ? AGST[x.st][1] : ''}">${AGST[x.st] ? AGST[x.st][0] : esc(x.st)}</span></div>
<small class="mu">${esc(agSrc(x.src))}${x.author ? ' · ' + esc(x.author) : ''} · ${dstr(x.t)} ${hm(x.t)}${x.ai ? ' · AI' : ''}</small>
<small style="display:block;margin-top:4px"><b>${esc(x.summary || '')}</b></small><details><summary class="mu" style="font-size:12px">Teks asli</summary><small style="white-space:pre-wrap">${esc(x.txt || '')}</small></details>
<label style="margin-top:6px">Draf pesan (boleh diedit)<textarea id="agd${x.id}" rows="3">${esc(x.draft || '')}</textarea></label>
<div class="wrap" style="margin-top:6px">${x.phone ? `<a class="gh pri" target="_blank" rel="noopener" onclick="this.href=waLink('${esc(x.phone)}',$('#agd${x.id}').value);agSet(${x.id},'dikontak',1)" href="#">💬 WhatsApp ${esc(x.phone)}</a>` : ''}${x.url ? `<a class="gh ${x.phone ? '' : 'pri'}" target="_blank" rel="noopener" href="${esc(x.url)}">↗ Buka postingan</a>` : ''}<button class="gh" onclick="wCopy($('#agd${x.id}').value)">📋 Salin</button>${['dikontak', 'balas', 'deal', 'abaikan'].filter((s) => s != x.st).map((s) => `<button class="gh ${s == 'abaikan' ? 'd' : ''}" onclick="agSet(${x.id},'${s}')">→ ${AGST[s][0]}</button>`).join('')}</div></div>`).join('') : '<div class="cd mu">Belum ada lead di filter ini. Tekan “Jalankan sekarang” atau tempel postingan calon pembeli.</div>');
}
async function agRun(b) { busy(b, async () => { try { const r = await haApi('/api/admin/agent/run', { method: 'POST', body: '{}' }); toast(`Selesai: ${r.seen} dicek, ${r.added} lead baru${r.err && r.err.length ? ' · sebagian sumber gagal' : ''}`, 6000); HAG = null; R(); } catch (e) { toast(e.message); } }); }
async function agSet(id, st, quiet) { try { await haApi('/api/admin/agent/lead/' + id, { method: 'POST', body: hubJ({ st, draft: $('#agd' + id) ? $('#agd' + id).value : undefined }) }); const x = HAG && HAG.list.find((l) => l.id == id); if (x) x.st = st; if (!quiet) R(); } catch (e) { toast(e.message); } }
function agPaste() {
  const m = modal(`<h3>📋 Tempel postingan / komentar</h3><small class="mu">Salin postingan dari grup Facebook, komentar TikTok/Instagram, grup WA, marketplace, dll. AI menilai niat beli, mencocokkan produk & menyiapkan balasan.</small>
<label>Teks<textarea id="pt" rows="5" placeholder="mis. ada yg tau aplikasi kasir yg bisa offline buat toko grosir? sales sy 5 org"></textarea></label><label>Link (opsional)<input id="pu" placeholder="https://…"></label><label>Nama akun (opsional)<input id="pa"></label>
<label>Sumber<select id="ps">${['facebook', 'tiktok', 'instagram', 'whatsapp', 'marketplace', 'lain'].map((s) => `<option>${s}</option>`).join('')}</select></label><div id="pr"></div><div class="fm2"><button class="gh" id="x">Tutup</button><button class="pri" id="ok">Analisa AI</button></div>`);
  $('#x', m).onclick = () => m.close();
  $('#ok', m).onclick = (e) => busy(e.target, async () => { try { const r = await haApi('/api/admin/agent/paste', { method: 'POST', body: hubJ({ text: $('#pt', m).value, url: $('#pu', m).value.trim(), author: $('#pa', m).value, src: $('#ps', m).value }) }); $('#pr', m).innerHTML = `<div class="cd"><b>Skor ${r.score} · ${esc(HAG && HAG.prods[r.prod] || r.prod)}</b><small style="display:block">${esc(r.summary)}</small><small class="mu" style="display:block;margin-top:4px">${esc(r.draft)}</small></div>`; HAG = null; } catch (er) { toast(er.message); } });
}
function agCfg() {
  const c = HAG.cfg, m = modal(`<h3>⚙️ Pengaturan AI Pemburu Leads</h3><label class="ck"><input type="checkbox" id="c_on" ${c.on ? 'checked' : ''}> Berburu otomatis</label>
<label>Setiap (jam)<input type="number" id="c_ev" min="1" max="24" value="${c.every}"></label><label>Skor minimal disimpan (0–100)<input type="number" id="c_min" min="0" max="100" value="${c.min}"></label>
<label class="ck"><input type="checkbox" id="c_web" ${c.web ? 'checked' : ''}> Pencarian web publik (forum, Q&amp;A, grup publik)</label><label class="ck"><input type="checkbox" id="c_rd" ${c.reddit ? 'checked' : ''}> Reddit</label>
<label>Kata kunci (satu per baris, 3 dipakai bergilir tiap putaran)<textarea id="c_q" rows="7">${esc(c.q.join('\n'))}</textarea></label><div class="fm2"><button class="gh" id="x">Batal</button><button class="pri" id="ok">Simpan</button></div>`);
  $('#x', m).onclick = () => m.close();
  $('#ok', m).onclick = async () => { try { await haApi('/api/admin/agent/cfg', { method: 'PUT', body: hubJ({ on: $('#c_on', m).checked, every: +$('#c_ev', m).value, min: +$('#c_min', m).value, web: $('#c_web', m).checked, reddit: $('#c_rd', m).checked, q: $('#c_q', m).value.split('\n') }) }); m.close(); HAG = null; R(); toast('Tersimpan'); } catch (e) { toast(e.message); } };
}
/* ===== AI Customer Service ===== */
async function csLoad() { try { HCS = await haApi('/api/admin/cs'); } catch (e) { HCS = { err: e.message }; } if (MODE == 'ha' && HA.tab == 'cs') R(); }
function csView() {
  if (!HCS) { csLoad(); return '<div class="cd mu">Memuat…</div>'; } if (HCS.err) return `<div class="cd rd">${esc(HCS.err)}</div>`;
  if (!HLX) { HLX = { total: 0, per: [], ld: 1 }; lxLoad(); }
  const c = HCS.cfg, n = HCS.n || {}, E = HCS.esc || [];
  return kpi([['Percakapan 7 hari', n.conv || 0], ['Dijawab AI', n.ai || 0, '7 hari'], ['Perlu manusia', n.esc || 0, 'eskalasi terbuka']])
    + `<div class="cd"><div class="row" style="margin:0"><b>💬 AI Customer Service “${esc(c.persona)}”</b><span class="chip ${c.on && HCS.ai ? 'g' : ''}">${!HCS.ai ? 'AI belum aktif' : c.on ? 'Aktif' : 'Mati'}</span></div>
<small class="mu">Menjawab chat website HomeTech dari data bisnis Anda: katalog produk, harga paket resmi (estimasi dihitung sistem), dan dokumen SOP/kebijakan di bawah. Angka rupiah di luar data resmi otomatis diblokir. Kasus sensitif/negosiasi diteruskan ke Anda beserta ringkasannya; AI diam saat Anda sedang membalas.</small>${HCS.aiErr ? `<small class="rd" style="display:block">Error AI terakhir: ${esc(HCS.aiErr)}</small>` : ''}
<div class="wrap" style="margin-top:8px"><button class="gh" onclick="csSave({on:${!c.on}})">${c.on ? '⏸ Matikan AI' : '▶ Aktifkan AI'}</button><button class="gh" onclick="csSave({esc:${!c.esc}})">Eskalasi: ${c.esc ? 'ON' : 'OFF'}</button><button class="gh" onclick="csPersona()">✏️ Nama CS</button><button class="gh" onclick="HA.tab='chat';R()">Buka semua chat</button></div>
<div class="hubl" style="margin-top:8px"><b>🧠 Pengetahuan semua projek</b><small class="mu" style="display:block">AI membaca otomatis isi website HomeTech, halaman J-POS, situs JCOFFE · JParc · JKam · JVC · JTRADING, serta cara daftar/perpanjang/link tiap aplikasi — disegarkan tiap 6 jam.${HCS.kb ? ` Saat ini ${HCS.kb.n} potongan info, diperbarui ${dstr(HCS.kb.t)} ${hm(HCS.kb.t)}.` : ' Belum dibaca — tekan Segarkan.'}</small><button class="gh" style="margin-top:4px" onclick="csKb(this)">🔄 Segarkan pengetahuan sekarang</button></div>
${gemCard()}<div class="hubl" style="margin-top:8px"><b>🗣️ Kamus bahasa daerah</b>${HLX ? `<small class="mu" style="display:block">${HLX.total} kata tersimpan di database — AI memakai kamus ini untuk memahami pelanggan yang menulis dengan bahasa daerah/logat, lalu membalas dengan sapaan khas daerahnya.</small><div class="wrap" style="margin-top:4px">${HLX.per.map((r) => `<span class="chip">${esc(r.daerah)} · ${r.n}</span>`).join('')}</div>` : '<small class="mu">Memuat…</small>'}
<div class="wrap" style="margin-top:6px"><button class="gh" onclick="lxTest()">🔍 Tes kalimat</button><button class="gh" onclick="lxAdd()">➕ Tambah kata</button></div></div></div>`
    + `<div class="cd"><b>🧪 Coba tanya AI</b><div class="row" style="margin-top:6px"><input id="cst" placeholder="mis. brp harga utk grosir 8 org setahun?"><button class="gh pri" onclick="csTest(this)">Tanya</button></div><div id="csr"></div></div>`
    + `<div class="cd"><b>🚨 Eskalasi ke manusia</b>${E.length ? E.map((x) => `<div class="hubl ${x.st == 'baru' ? 'tkc nw' : ''}"><div class="row" style="margin:0"><b>${esc(x.name || 'Pengunjung')}${x.phone ? ' · ' + esc(x.phone) : ''}</b><span class="chip ${x.st == 'baru' ? 'o' : 'g'}">${x.st == 'baru' ? 'Menunggu' : 'Selesai'}</span></div><small class="mu">${dstr(x.upd)} ${hm(x.upd)} · ${esc(x.reason || '')}</small><small style="display:block;white-space:pre-wrap;margin-top:4px">${esc(x.summary || '')}</small><div class="wrap" style="margin-top:6px"><button class="gh pri" onclick="haChatOpen('${esc(x.cid)}')">💬 Balas di chat</button>${x.phone ? `<a class="gh" target="_blank" rel="noopener" href="${esc(waLink(x.phone, 'Halo' + (x.name ? ' ' + x.name : '') + ', saya dari tim HomeTech menindaklanjuti chat Anda di website.'))}">WhatsApp</a>` : ''}<button class="gh" onclick="csEsc('${esc(x.cid)}','${x.st == 'baru' ? 'selesai' : 'baru'}')">${x.st == 'baru' ? '✓ Selesai (AI aktif lagi)' : 'Buka lagi'}</button></div></div>`).join('') : '<small class="mu" style="display:block">Belum ada. Percakapan yang butuh manusia muncul di sini lengkap dengan ringkasan AI.</small>'}</div>`
    + `<div class="cd"><div class="row" style="margin:0"><b>📚 Data bisnis (SOP, kebijakan, FAQ)</b><button class="gh" onclick="csKb(-1)">+ Tambah</button></div><small class="mu">AI hanya menjawab dari sini + katalog & harga resmi. Tulis jelas dan lengkap (garansi, cara bayar, refund, jam layanan, dll).</small>${c.kb.map((d, i) => `<div class="hubl"><div class="row" style="margin:0"><b>${esc(d.t)}</b><span class="wrap"><button class="gh" onclick="csKb(${i})">Ubah</button><button class="gh d" onclick="csKbDel(${i})">Hapus</button></span></div><small class="mu" style="display:block">${esc(d.x.slice(0, 180))}${d.x.length > 180 ? '…' : ''}</small></div>`).join('')}</div>`;
}
async function csSave(o, msg) { try { await haApi('/api/admin/cs', { method: 'PUT', body: hubJ(o) }); HCS = null; R(); toast(msg || 'Tersimpan'); } catch (e) { toast(e.message); } }
function csPersona() { const v = prompt('Nama customer service AI:', HCS.cfg.persona); if (v) csSave({ persona: v }); }
async function csEsc(cid, st) { try { await haApi('/api/admin/cs/esc/' + cid, { method: 'POST', body: hubJ({ st }) }); HCS = null; R(); } catch (e) { toast(e.message); } }
function csKbDel(i) { if (!confirm('Hapus dokumen ini?')) return; const kb = HCS.cfg.kb.slice(); kb.splice(i, 1); csSave({ kb }); }
function csKb(i) {
  const d = HCS.cfg.kb[i] || { t: '', x: '' }, m = modal(`<h3>${i < 0 ? 'Tambah' : 'Ubah'} dokumen</h3><label>Judul<input id="kt" value="${esc(d.t)}" placeholder="mis. Kebijakan refund"></label><label>Isi<textarea id="kx" rows="9">${esc(d.x)}</textarea></label><div class="fm2"><button class="gh" id="x">Batal</button><button class="pri" id="ok">Simpan</button></div>`);
  $('#x', m).onclick = () => m.close();
  $('#ok', m).onclick = () => { const kb = HCS.cfg.kb.slice(), v = { t: $('#kt', m).value.trim(), x: $('#kx', m).value.trim() }; if (!v.t || !v.x) return toast('Isi judul & isi'); if (i < 0) kb.push(v); else kb[i] = v; m.close(); csSave({ kb }); };
}
var HGM = null;
async function gemLoad() { try { HGM = await haApi('/api/admin/gemini'); } catch (e) { HGM = { err: e.message }; } if (MODE == 'ha' && HA.tab == 'cs') R(); }
function gemCard() {
  if (!HGM) { HGM = { ld: 1 }; gemLoad(); }
  const g = HGM; if (g.ld) return '<div class="hubl" style="margin-top:8px"><b>✨ Akun Gemini</b><small class="mu" style="display:block">Memuat…</small></div>';
  return `<div class="hubl" style="margin-top:8px;border:1px solid ${g.on ? '#22c55e66' : '#f59e0b66'}"><div class="row" style="margin:0"><b>✨ Akun Gemini (Google AI Studio)</b><span class="chip ${g.on ? 'g' : 'o'}">${g.on ? 'Terhubung · ' + esc(g.mask) : 'Belum terhubung'}</span></div>
<small class="mu" style="display:block">Dipakai untuk <b>suara AI bahasa Indonesia</b> di Foto → Video dan <b>otak tambahan AI CS</b> (lebih paham bahasa daerah). Gratis dengan batas harian dari Google; bila habis otomatis kembali ke AI Cloudflare.</small>
${g.on ? `<small style="display:block;margin-top:4px">🔊 Suara AI 24 jam terakhir: <b>${g.tts24}/${g.ttsMax}</b>${g.lastErr ? `<br><span class="rd">Error terakhir: ${esc(g.lastErr)}</span>` : ''}</small>
<div class="wrap" style="margin-top:6px"><button class="gh ${g.cs ? 'pri' : ''}" onclick="gemSet({cs:${!g.cs}})">${g.cs ? '✅' : '⬜'} AI CS pakai Gemini</button><button class="gh ${g.tts ? 'pri' : ''}" onclick="gemSet({tts:${!g.tts}})">${g.tts ? '✅' : '⬜'} Suara AI di website</button><button class="gh" onclick="gemMax()">Batas suara/hari: ${g.ttsMax}</button><button class="gh" onclick="gemTest(this)">🧪 Tes koneksi</button>${g.src == 'admin' ? '<button class="gh d" onclick="gemKeyDel()">Putuskan</button>' : ''}</div>` : `<ol style="margin:6px 0 0 18px;font-size:13px;line-height:1.6"><li>Buka <a href="https://aistudio.google.com/app/apikey" target="_blank" rel="noopener"><b>aistudio.google.com/app/apikey</b></a> dengan akun Google/Gemini Anda.</li><li>Tekan <b>Create API key</b> (Buat kunci API), lalu <b>salin</b> kuncinya.</li><li>Tempel di kotak di bawah ini → <b>Hubungkan</b>. Jangan kirim kunci ini ke siapa pun, termasuk lewat chat.</li></ol>
<div class="wrap" style="margin-top:6px"><input id="gmk" type="password" autocomplete="off" placeholder="Tempel API key Gemini di sini" style="flex:1;min-width:200px"><button class="gh pri" onclick="gemKeySave(this)">🔗 Hubungkan</button></div>`}</div>`;
}
async function gemSet(o) { try { await haApi('/api/admin/gemini', { method: 'POST', body: hubJ(o) }); HGM = null; R(); } catch (e) { toast(e.message); } }
function gemMax() { const v = prompt('Batas suara AI per hari (kuota gratis Google ±10/hari):', HGM.ttsMax); if (v != null) gemSet({ ttsMax: +v }); }
async function gemKeySave(b) { const k = ((document.getElementById('gmk') || {}).value || '').replace(/\s+/g, ''); if (k.length < 20) return toast('Tempel API key dari Google AI Studio dulu'); busy(b, async () => { try { await haApi('/api/admin/gemini', { method: 'POST', body: hubJ({ key: k }) }); HGM = null; toast('🔗 Tersimpan — menguji koneksi…', 3000); R(); setTimeout(() => gemTest(), 600); } catch (e) { toast(e.message, 5000); } }); }
function gemKeyDel() { if (confirm('Putuskan akun Gemini? AI kembali memakai AI Cloudflare saja.')) gemSet({ key: '' }); }
async function gemTest(b) { const run = async () => { try { const r = await haApi('/api/admin/gemini/test', { method: 'POST', body: '{}' }); modal(`<h3>🧪 Hasil tes Gemini</h3><p>💬 AI CS: ${r.chat ? '✅ ' + esc(r.chat) + ' <small class="mu">(' + esc(r.chatModel || '') + ')</small>' : '❌ ' + esc(r.chatErr || '')}</p><p>🔊 Suara AI: ${r.tts ? '✅ berhasil (' + r.ttsKB + ' KB, ' + esc(r.ttsModel || '') + ')' : '❌ ' + esc(r.ttsErr || '')}</p><small class="mu">Tes suara memakai 1 dari jatah suara gratis harian Google.</small>`); HGM = null; R(); } catch (e) { toast(e.message, 5000); } }; if (b) busy(b, run); else run(); }
var HLX = null;
async function lxLoad() { try { HLX = await haApi('/api/admin/lex'); } catch (e) { HLX = { total: 0, per: [] }; } if (MODE == 'ha' && HA.tab == 'cs') R(); }
function lxTest() { const m = modal(`<h3>🔍 Tes bahasa daerah</h3><textarea id="lxt" rows="3" placeholder="contoh: siapa harganya ini aplikasi, bisa ji ki offline?"></textarea><button class="gh pri" style="width:100%;margin-top:8px" id="lxgo">Periksa</button><div id="lxo" style="margin-top:8px"></div>`); m.querySelector('#lxgo').onclick = async () => { try { const r = await haApi('/api/admin/lex/test', { method: 'POST', body: hubJ({ text: m.querySelector('#lxt').value }) }); m.querySelector('#lxo').innerHTML = `<b>Logat: ${esc(r.daerah || 'tidak terdeteksi')}</b>` + r.hits.map((h) => `<div class="hubl">"${esc(h.w)}" = ${esc(h.arti)} <small class="mu">${esc(h.daerah)}</small></div>`).join(''); } catch (e) { toast(e.message); } }; }
function lxAdd() { const m = modal(`<h3>➕ Tambah kata daerah</h3><label>Kata<input id="lxw" placeholder="mis. ndak"></label><label>Arti<input id="lxa" placeholder="tidak"></label><label>Daerah<input id="lxd" list="lxdl" placeholder="Makassar"><datalist id="lxdl">${(HLX ? HLX.per : []).map((r) => `<option value="${esc(r.daerah)}">`).join('')}</datalist></label><button class="gh pri" style="width:100%;margin-top:8px" id="lxs">Simpan</button>`); m.querySelector('#lxs').onclick = async () => { try { await haApi('/api/admin/lex', { method: 'POST', body: hubJ({ w: m.querySelector('#lxw').value, arti: m.querySelector('#lxa').value, daerah: m.querySelector('#lxd').value }) }); m.close(); toast('✓ Kata tersimpan — langsung dipakai AI', 3000); HLX = null; lxLoad(); } catch (e) { toast(e.message); } }; }
async function csKb(b) { busy(b, async () => { try { const r = await haApi('/api/admin/cs/kb', { method: 'POST', body: '{}' }); toast(`🧠 ${r.n} potongan info dari semua projek dibaca`, 5000); HCS = null; R(); } catch (e) { toast(e.message); } }); }
async function csTest(b) { const q = $('#cst').value.trim(); if (!q) return; busy(b, async () => { try { const r = await haApi('/api/admin/cs/test', { method: 'POST', body: hubJ({ text: q }) }); $('#csr').innerHTML = `<div class="cd" style="margin-top:6px"><small style="white-space:pre-wrap;display:block">${esc(r.ans)}</small>${r.est ? `<small class="mu" style="display:block;margin-top:4px">Estimasi sistem: ${esc(r.est.n)} × ${r.est.months} bln = ${rp(r.est.total)}</small>` : ''}${r.esc ? '<small class="o" style="display:block">⚠️ Di chat asli pesan ini akan diteruskan ke manusia</small>' : ''}</div>`; } catch (e) { toast(e.message); } }); }
(function () { if ($('#hubcss')) return; const s = document.createElement('style'); s.id = 'hubcss'; s.textContent = '.hubg{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;margin-bottom:10px}.hubg .cd{margin:0}.hubl{border-top:1px solid var(--ln,#e5e7eb);padding:8px 0}.hubl:first-of-type{border-top:0}.chip.r{background:#fee2e2;color:#b91c1c}'; document.head.appendChild(s); })();
/* ===== Daftar & Perpanjang otomatis — AI follow-up multi-saluran + monitoring progres ===== */
let HLF = null, HLFF = 'open';
const LFST = { baru: ['Antre', 'o'], diarahkan: ['Dipandu AI', ''], bayar: ['Menunggu bayar', 'o'], cek: ['Perlu dicek', 'o'], selesai: ['Selesai', 'g'], stop: ['Minta berhenti', ''], batal: ['Dihentikan', ''], gagal: ['Tidak merespons', 'r'] };
const lfWho = { u: '👤 Pelanggan', ai: '🤖 AI', admin: '👑 Anda', sys: 'ℹ️ Sistem' };
async function lfLoad() { try { HLF = await haApi('/api/admin/life?f=' + (HLFF || '')); } catch (e) { HLF = { err: e.message }; } if (MODE == 'ha' && HA.tab == 'life') R(); }
const lfTime = (t) => { if (!t) return '-'; const d = t - Date.now(); if (d > 3e9) return 'tidak dijadwalkan'; if (d <= 0) return 'segera (putaran berikutnya)'; return d < 864e5 ? 'dalam ±' + Math.ceil(d / 36e5) + ' jam (' + hm(t) + ')' : dstr(t) + ' ' + hm(t); };
function lfSteps(st, stage, x) { return `<div class="lfst">${st.map((s, i) => `<span class="${i < stage ? 'ok' : i == stage ? (x && ['gagal', 'stop', 'batal'].includes(x.st) ? 'bad' : 'on') : ''}" title="${esc(s)}"><i></i><em>${esc(s)}</em></span>`).join('')}</div>`; }
function lfView() {
  if (!HLF) { lfLoad(); return '<div class="cd mu">Memuat…</div>'; } if (HLF.err) return `<div class="cd rd">${esc(HLF.err)}</div>`;
  const c = HLF.cfg, n = HLF.n || {}, P = HLF.prods, F = HLF.funnel || [], S = HLF.stages, hub = Object.fromEntries((HLF.hub || []).map((h) => [h.app, h]));
  const chOk = (HLF.chs || []).reduce((a, r) => { (r.ch || '').split(' · ').forEach((p) => { const k = p.replace(/ [✓✗]$/, ''); if (!k) return; a[k] = a[k] || [0, 0]; a[k][p.endsWith('✓') ? 0 : 1] += r.n; }); return a; }, {});
  const chRow = [['WA', c.wa, 'Nomor HomeTech ' + (c.waNo || '—') + (c.wa ? '' : ' · isi token Fonnte')], ['Email', c.mail, c.mail ? 'email terdaftar pelanggan' : 'isi kunci Resend'], ['Telegram', c.tg, c.tg ? 'bot bersama HomeTech' : 'isi token bot'], ['Chat aplikasi', 1, 'chat J-POS ↔ HomeTech']].map(([k, on, d]) => `<div class="lfch ${on ? 'on' : ''}"><b>${on ? '✅' : '⚠️'} ${k}</b><small>${esc(d)}</small>${chOk[k] ? `<small>7 hari: ${chOk[k][0]} terkirim${chOk[k][1] ? ' · ' + chOk[k][1] + ' gagal' : ''}</small>` : ''}</div>`).join('');
  const fmax = Math.max(1, F[0] || 0);
  return kpi([['Sedang dipandu AI', n.open || 0, (n.renew || 0) + ' perpanjang'], ['Selesai 7 hari', n.d7 || 0, 'total ' + (n.selesai || 0)], ['Perlu dilihat', n.perlu || 0, 'klaim/eskalasi/diam', "HLFF='perlu';HLF=null;R()"]])
    + `<div class="cd"><div class="row" style="margin:0"><b>🔁 AI follow-up pelanggan semua aplikasi</b><span class="chip ${c.on ? 'g' : ''}">${c.on ? 'Aktif' : 'Mati'}</span></div>
<small class="mu">AI memandu pendaftar &amp; mengingatkan perpanjang lewat semua saluran yang dimiliki pelanggan (${c.max}× follow-up intensif${c.forever ? ', lalu terus tiap 14 hari sampai selesai/STOP/Anda hentikan' : ''}, 08–20 WIB). WA ${c.waMax ? 'hanya untuk pesan pertama & membalas pesan masuk' : 'tidak dipakai untuk follow-up'}; follow-up berikutnya lewat email, Telegram &amp; chat aplikasi, membalas pesan masuk di WA, Telegram &amp; chat aplikasi, dan berhenti otomatis bila selesai atau dibalas STOP.</small>
<div class="lfchs">${chRow}</div>
${!c.bank ? '<small class="rd" style="display:block">⚠️ Rekening pembayaran belum diatur — tagihan perpanjang J-POS tidak bisa dibuat.</small>' : !c.auto ? '<small class="mu" style="display:block">ℹ️ Cek mutasi otomatis belum aktif — pembayaran J-POS dikonfirmasi manual di tab Bayar.</small>' : ''}
<div class="wrap" style="margin-top:8px"><button class="gh" onclick="lfCfg({on:${!c.on}})">${c.on ? '⏸ Matikan' : '▶ Aktifkan'}</button><button class="gh" onclick="lfCfg({exp:${!c.exp}})">Paket mau habis: ${c.exp ? 'ON' : 'OFF'}</button><button class="gh" onclick="lfCfg({dl:${!c.dl}})">Pengunduh APK: ${c.dl ? 'ON' : 'OFF'}</button><button class="gh" onclick="lfCfg({all:${!c.all}})">AI balas semua WA masuk: ${c.all ? 'ON' : 'OFF'}</button><button class="gh" onclick="lfCfg({waMax:${c.waMax ? 0 : 1}})">Follow-up lewat WA: ${c.waMax ? 'hanya pesan pertama' : 'tidak sama sekali'}</button><button class="gh" onclick="lfCfg({ref:${!c.ref}})">Ajakan referral pelanggan: ${c.ref ? 'ON' : 'OFF'}</button><button class="gh" onclick="lfCfg({forever:${!c.forever}})">Follow-up tanpa henti: ${c.forever ? 'ON' : 'OFF'}</button></div></div>`
    + `<div class="cd"><b>📈 Progres AI (30 hari)</b>${S.daftar.map((s, i) => `<div class="lff"><small>${i + 1}. ${esc(s.replace(' ✓', ''))} / ${esc(S.perpanjang[i].replace(' ✓', ''))}</small><div><i style="width:${Math.round((F[i] || 0) / fmax * 100)}%"></i></div><b>${F[i] || 0}${i && F[0] ? ` <small class="mu">${Math.round((F[i] || 0) / F[0] * 100)}%</small>` : ''}</b></div>`).join('')}</div>`
    + `<div class="cd"><div class="seg" style="margin:0">${[['open', 'Berjalan'], ['perlu', 'Perlu dilihat'], ['selesai', 'Selesai'], ['', 'Semua']].map((x) => `<button class="${HLFF == x[0] ? 'a' : ''}" onclick="HLFF='${x[0]}';HLF=null;R()">${x[1]}</button>`).join('')}</div></div>`
    + (HLF.list.map((x) => { const s = LFST[x.st] || [x.st, ''], st = S[x.kind] || S.daftar;
      return `<div class="cd ${x.esc && x.st != 'selesai' ? 'tkc nw' : ''}"><div class="row" style="margin:0"><b>${esc(x.name || x.phone || x.email || 'Pelanggan')}</b><span class="chip ${s[1]}">${s[0]}${x.esc && x.st != 'selesai' ? ' · 🚨 minta admin' : ''}</span></div>
<small class="mu">${x.kind == 'perpanjang' ? '🔁 Perpanjang' : x.kind == 'tanya' ? '💬 Tanya' : '🆕 Daftar'} ${esc(P[x.prod] || x.prod)}${x.ref ? ' · toko ' + esc(x.ref) : ''} · ${esc(x.src || '')}</small>
${lfSteps(st, x.stage, x)}
<small class="mu" style="display:block">📤 ${x.sent || 0} pesan AI · 💬 ${x.replies || 0} balasan${x.lch ? ' · terakhir via ' + esc(x.lch) : ''}${['baru', 'diarahkan', 'bayar'].includes(x.st) && !x.esc ? ' · ⏭️ berikutnya: ' + lfTime(x.fu_next) : ''}</small>
${x.last ? `<small style="display:block;margin-top:4px;white-space:pre-wrap">${esc(String(x.last).slice(0, 200))}</small>` : ''}
<div class="wrap" style="margin-top:6px"><button class="gh" onclick="lfOpen(${x.id})">📋 Detail &amp; percakapan</button>${x.st == 'cek' || x.esc ? `<button class="gh pri" onclick="lfSet(${x.id},{st:'selesai'})">✓ Tandai selesai</button>` : ''}${x.esc && x.st != 'selesai' ? `<button class="gh" onclick="lfSet(${x.id},{esc:0})">Serahkan lagi ke AI</button>` : ''}${x.st == 'gagal' ? `<button class="gh" onclick="lfSet(${x.id},{st:'diarahkan'})">Ulangi follow-up</button>` : ''}</div></div>`; }).join('') || '<div class="cd mu">Belum ada. Begitu pengunjung mengisi Daftar / Perpanjang di website, pengguna mengunduh APK, atau paket pelanggan mendekati habis, AI langsung mulai memandu.</div>')
    + `<details class="cd"><summary><b>🕘 Aktivitas AI terbaru</b></summary>${(HLF.feed || []).map((f) => `<div class="hubl"><small class="mu">${lfWho[f.who] || f.who} · ${esc(f.name || f.phone || '')} · ${esc(P[f.prod] || f.prod)} · ${dstr(f.t)} ${hm(f.t)}${f.ch ? ' · ' + esc(f.ch) : ''}${f.ok ? '' : ' · <span class="rd">gagal</span>'}</small><small style="display:block;white-space:pre-wrap">${esc(String(f.txt).slice(0, 160))}</small></div>`).join('') || '<small class="mu">Belum ada aktivitas.</small>'}</details>`
    + `<details class="cd"><summary><b>🔌 Sambungkan aplikasi HomeTech lain</b> <small class="mu">${Object.keys(hub).length ? Object.keys(hub).map((a) => esc(P[a] || a) + ' ' + hub[a].n).join(' · ') : 'belum ada yang tersambung'}</small></summary>
<small class="mu" style="display:block;margin:6px 0">Supaya AI juga mengingatkan pengguna JKam, JParc, JTRADING, JVC, JCOFFE &amp; J-DATA, tiap aplikasi mengirim daftar penggunanya (nama, email, WA, Telegram, masa aktif) secara berkala ke alamat ini. Saat pengguna sudah perpanjang/daftar, kirim kejadian ke <code>/api/hub/event</code> supaya AI berhenti.</small>
<div class="row"><input readonly value="${esc(c.hubUrl)}" onclick="this.select()"><button class="gh" onclick="wCopy('${esc(c.hubUrl)}')">Salin URL</button></div>
<div class="row" style="margin-top:6px"><input readonly value="${esc(c.hubKey)}" onclick="this.select()"><button class="gh" onclick="wCopy('${esc(c.hubKey)}')">Salin kunci</button></div>
<pre class="lfpre">POST /api/hub/users   (header X-Hub-Key)
{"app":"jkam","users":[{"id":"u1","name":"Budi","email":"budi@mail.com",
 "phone":"0812…","tg":"123456789","exp":"2026-12-31","plan":"bulanan"}]}
POST /api/hub/event
{"app":"jkam","uid":"u1","type":"renewed","exp":"2027-01-31"}</pre>
<small class="mu">Webhook WA masuk (Fonnte → Device → Webhook):</small><div class="row"><input readonly value="${esc(c.hook)}" onclick="this.select()"><button class="gh" onclick="wCopy('${esc(c.hook)}')">Salin</button></div></details>`;
}
async function lfCfg(o) { try { await haApi('/api/admin/life/cfg', { method: 'PUT', body: hubJ(o) }); HLF = null; R(); toast('Tersimpan'); } catch (e) { toast(e.message); } }
async function lfSet(id, o) { try { await haApi('/api/admin/life/' + id, { method: 'POST', body: hubJ(o) }); HLF = null; R(); } catch (e) { toast(e.message); } }
async function lfOpen(id) {
  const m = modal('<div id="lfm"><p class="mu">Memuat…</p></div>', 'w'), paint = async () => { try {
    const r = await haApi('/api/admin/life/' + id), c = r.c || {}, sent = r.msgs.filter((x) => x.who == 'ai' && x.ok).length, rep = r.msgs.filter((x) => x.who == 'u').length;
    const stage = c.st == 'selesai' ? 4 : c.st == 'cek' || (c.kind == 'perpanjang' && c.inv) ? 3 : rep ? 2 : sent ? 1 : 0, st = r.stages[c.kind] || r.stages.daftar;
    $('#lfm', m).innerHTML = `<h3>${esc(c.name || 'Pelanggan')}</h3><small class="mu">${esc(c.phone || '')}${c.email ? ' · ' + esc(c.email) : ''}${c.tg && c.tg != '[]' ? ' · Telegram' : ''} · ${esc((LFST[c.st] || [c.st])[0])}</small>${lfSteps(st, stage, c)}
<small class="mu" style="display:block">📤 ${sent} pesan AI · 💬 ${rep} balasan · follow-up ke-${c.fu_n || 0}${['baru', 'diarahkan', 'bayar'].includes(c.st) && !c.esc ? ' · ⏭️ ' + lfTime(c.fu_next) : ''}${r.inv ? ' · tagihan ' + rp(r.inv.amount) + ' (' + r.inv.status + ')' : ''}</small>
<div style="max-height:48vh;overflow:auto;margin-top:6px">${r.msgs.map((x) => `<div class="hubl"><small class="mu">${lfWho[x.who] || x.who} · ${dstr(x.t)} ${hm(x.t)}${x.ch ? ' · ' + esc(x.ch) : ''}${x.ok ? '' : ' · <span class="rd">gagal</span>'}</small><small style="display:block;white-space:pre-wrap">${esc(x.txt)}</small></div>`).join('') || '<small class="mu">Belum ada pesan.</small>'}</div>
<label style="margin-top:8px">Kirim pesan sebagai admin (semua saluran)<textarea id="lft" rows="2"></textarea></label><div class="fm2"><button class="gh" id="x">Tutup</button>${['baru', 'diarahkan', 'bayar', 'gagal'].includes(c.st) ? '<button class="gh" id="nw">⏩ Follow-up AI sekarang</button>' : ''}<button class="gh pri" id="s">Kirim</button></div>`;
    $('#x', m).onclick = () => m.close();
    if ($('#nw', m)) $('#nw', m).onclick = async () => { try { await haApi('/api/admin/life/' + id, { method: 'POST', body: hubJ(c.st == 'gagal' ? { st: 'diarahkan' } : { now: 1 }) }); toast('Dijadwalkan di putaran berikutnya (maks 1 jam, 08–20 WIB)', 5000); HLF = null; } catch (e) { toast(e.message); } };
    $('#s', m).onclick = async () => { const t = $('#lft', m).value.trim(); if (!t) return; try { await haApi('/api/admin/life/' + id, { method: 'POST', body: hubJ({ text: t }) }); paint(); } catch (e) { toast(e.message); } };
  } catch (e) { $('#lfm', m).innerHTML = `<p class="rd">${esc(e.message)}</p>`; } }; paint();
}
(function () { if ($('#lfcss')) return; const s = document.createElement('style'); s.id = 'lfcss'; s.textContent = '.lfst{display:flex;gap:4px;margin:8px 0 6px}.lfst span{flex:1;display:flex;flex-direction:column;gap:3px;min-width:0}.lfst i{height:6px;border-radius:3px;background:var(--ln,#334155)}.lfst em{font-style:normal;font-size:10.5px;opacity:.75;white-space:nowrap;overflow:hidden;text-overflow:ellipsis}.lfst .ok i{background:#22c55e}.lfst .on i{background:#f59e0b}.lfst .bad i{background:#ef4444}.lfst .on em,.lfst .bad em{opacity:1;font-weight:700}.lfchs{display:grid;grid-template-columns:repeat(auto-fit,minmax(150px,1fr));gap:6px;margin:8px 0}.lfch{border:1px solid var(--ln,#334155);border-radius:10px;padding:7px 9px;display:flex;flex-direction:column;gap:2px;opacity:.8}.lfch.on{opacity:1}.lfch small{font-size:11px;opacity:.8}.lff{display:grid;grid-template-columns:minmax(0,1.3fr) 1fr auto;gap:8px;align-items:center;margin-top:6px}.lff div{height:8px;border-radius:4px;background:#ffffff14;overflow:hidden}.lff i{display:block;height:100%;background:linear-gradient(90deg,#f59e0b,#22c55e)}.lff small{font-size:11.5px}.lfpre{font-size:11px;white-space:pre-wrap;background:#00000033;border-radius:8px;padding:8px;margin:6px 0;overflow:auto}'; document.head.appendChild(s); })();

/* ===== Jalur pemasaran Telegram: grup proyek HomeTech → calon pembeli → coba gratis → AI follow-up ===== */
let HTG = null;
async function tgLoad() { try { HTG = await haApi('/api/admin/tggrow'); } catch (e) { HTG = { err: e.message }; } if (MODE == 'ha' && HA.tab == 'agent') R(); }
function tgView() {
  if (!HTG) { tgLoad(); return '<div class="cd mu">Memuat jalur Telegram…</div>'; } if (HTG.err) return `<div class="cd rd">${esc(HTG.err)}</div>`;
  const c = HTG.cfg, n = HTG.n || {}, t = HTG.tried || {}, G = HTG.groups || [];
  return `<details class="cd" open><summary><b>📣 Jalur Telegram</b> <small class="mu">grup → calon pembeli → coba gratis → AI follow-up</small></summary>
${!c.tok ? '<small class="rd" style="display:block;margin-top:6px">⚠️ Token bot Telegram bersama belum diatur (J-POS Toko → pengaturan gerbang notifikasi).</small>' : `<small class="mu" style="display:block;margin-top:6px">Bot: <b>@${esc(c.bot || '?')}</b>. Tambahkan bot ini ke setiap grup Telegram proyek HomeTech <b>sebagai admin</b> (atau matikan Privacy Mode di @BotFather) supaya bisa membaca obrolan. Bot hanya mengirim pesan pribadi ke orang yang menekan <b>Coba gratis</b>.</small>`}
${kpi([['Calon pembeli', n.leads || 0, 'dari grup'], ['Dibalas / klik', n.kontak || 0], ['Mencoba aplikasi', t.n || 0, (t.ok || 0) + ' berhasil daftar']])}
<div class="seg" style="margin:6px 0">${[['reply', '💬 Catat + balas di grup'], ['listen', '👂 Catat saja'], ['off', '⏸ Mati']].map((x) => `<button class="${c.mode == x[0] ? 'a' : ''}" onclick="tgSave({mode:'${x[0]}'})">${x[1]}</button>`).join('')}</div>
<div class="row"><label style="flex:1">Skor niat minimal<input type="number" min="30" max="95" value="${c.min}" onchange="tgSave({min:+this.value})"></label><label style="flex:2">Link lynk.id<input value="${esc(c.lynk)}" onchange="tgSave({lynk:this.value})"></label></div>
<small class="mu" style="display:block;margin-top:4px">Balasan di grup dibatasi: 1× per orang tiap 3 hari dan 1× per grup tiap 5 menit, supaya tidak dianggap spam.</small>
<b style="display:block;margin-top:10px">Grup yang terdeteksi (${G.length})</b>${G.map((g) => `<div class="hubl"><div class="row" style="margin:0"><b>${esc(g.title || g.chat)}</b><label class="ck" style="margin:0"><input type="checkbox" ${g.on1 ? 'checked' : ''} onchange="tgSave({chat:'${esc(g.chat)}',on:this.checked})"> Pantau</label></div><small class="mu">${g.uname ? '@' + esc(g.uname) + ' · ' : ''}${g.msgs} pesan · ${g.leads} calon pembeli · ${g.replies} dibalas · aktif ${dstr(g.last)} ${hm(g.last)}</small></div>`).join('') || '<small class="mu" style="display:block">Belum ada grup. Tambahkan bot ke grup, lalu tunggu ada pesan masuk.</small>'}
${tcView()}${promoView()}<small class="mu" style="display:block;margin-top:6px">Calon pembeli dari grup muncul di daftar AI Leads di bawah (sumber 💬 Telegram). Yang menekan "Coba gratis" otomatis masuk tab 🔁 Daftar &amp; Perpanjang dan di-follow-up AI lewat Telegram sampai berhasil mencoba.</small></details>`;
}
async function tgSave(o) { try { await haApi('/api/admin/tggrow', { method: 'PUT', body: hubJ(o) }); HTG = null; R(); } catch (e) { toast(e.message); } }

/* ===== Pencari grup Telegram prospek + bagikan promo massal ===== */
let HTC = null, HTCF = '', HTCSEL = new Set(), HTCP = '', HTCIMG = '', HTCTXT = {};
async function tcLoad() { try { HTC = await haApi('/api/admin/tgcand'); } catch (e) { HTC = { err: e.message, list: [] }; } if (MODE == 'ha' && HA.tab == 'agent') R(); }
const TCP = { jpos: 'J-POS', jcoffe: 'JCOFFE', jdata: 'J-DATA', jparc: 'JParc', jkam: 'JKam', jvc: 'JVC', jtrading: 'JTRADING', custom: 'Projek custom' };
const FLYERS = [['/promo/img/og.jpg', 'J-POS'], ['/promo/img/s-kasir.jpg', 'J-POS kasir'], ['/promo/img/s-laporan.jpg', 'J-POS laporan'], ['/promo/video/jcoffe-promo-poster.jpg', 'JCOFFE'], ['/promo/img/g-jt-layak.jpg', 'JTRADING'], ['/promo/img/g-jt-ketat.jpg', 'JTRADING ketat'], ['/promo/img/g-jt-rencana.jpg', 'JTRADING rencana'], ['/promo/img/g-jt-belajar.jpg', 'JTRADING belajar']];
function tcPromoText(prod) {
  const web = location.origin + '/promo/?src=tg', lynk = (HTG && HTG.cfg && HTG.cfg.lynk) || 'https://lynk.id/mucus';
  return prod == 'jtrading'
    ? `📊 JTRADING — alat bantu analisa saham Indonesia & AS dari HomeTech.\n✅ Kartu Layak / Pantau / Hindari tiap hari\n🎯 Entry, target & stop-loss jelas\n🛡️ Mode Ketat: risiko 1–2% modal, lot dihitung otomatis\n🧠 Mesin belajar 4× sehari, persentase menang/kalah ditampilkan apa adanya\n👉 Daftar gratis: https://trading-analisa.muchlis7771.workers.dev/daftar\nAplikasi HomeTech lain: ${web}\n🛍️ ${lynk}\n(Bukan ajakan beli/jual. Trading saham berisiko.)`
    : `🧾 J-POS dari HomeTech — aplikasi kasir & stok untuk toko, warung, grosir, trader & distributor.\n✅ Tetap jalan tanpa internet, banyak kasir/sales sekaligus\n✅ Stok, piutang, sales kanvas + GPS & rute kunjungan\n✅ Laporan laba rugi otomatis ke WhatsApp/Telegram\n🎁 Gratis coba 30 hari, paket mulai Rp25.000/bulan\n👉 Coba sekarang: ${web}\n🛍️ Toko online: ${lynk}\nAda juga JCOFFE (kasir kafe), JParc (pengawasan HP anak), JKam (CCTV dari HP bekas) & JTRADING (analisa saham).`;
}
var HTCM = 'teks';
function tcView() {
  if (!HTC) { tcLoad(); return '<div class="hubl mu">Memuat grup prospek…</div>'; }
  const all = HTC.list || [], n = HTC.n || {};
  const L = all.filter((g) => !HTCF || (HTCF == 'sudah' ? g.shared_n > 0 : !(g.shared_n > 0)));
  const sel = all.filter((g) => HTCSEL.has(g.url)), selProd = HTCP || (sel.length && sel.every((g) => g.prod == 'jtrading') ? 'jtrading' : 'jpos');
  if (HTCTXT[selProd] == null) HTCTXT[selProd] = tcPromoText(selProd);
  const img = HTCIMG || (selProd == 'jtrading' ? '/promo/img/g-jt-layak.jpg' : '/promo/img/og.jpg'), mixed = sel.length && sel.some((g) => g.prod == 'jtrading') && sel.some((g) => g.prod != 'jtrading');
  return `<div style="margin-top:12px;border-top:1px solid var(--ln,#334155);padding-top:10px"><b>🔎 Grup prospek</b> <span class="chip ${HTC.on ? 'g' : ''}">${HTC.on ? 'Mencari terus tiap jam' : 'Berhenti'}</span> <small class="mu">${HTC.last ? 'terakhir ' + dstr(HTC.last) + ' ' + hm(HTC.last) : ''}</small>
<div class="lfchs">${[['🔎 Ditemukan', n.total || 0], ['🔥 Prospek kuat', n.hot || 0], ['✅ Sudah gabung (dikonfirmasi)', n.gabung || 0], ['📣 Sudah dibagikan', n.shared || 0], ['🤖 Dipantau bot', HTC.bot || 0]].map(([k, v]) => `<div class="lfch on"><small>${k}</small><b>${v}</b></div>`).join('')}</div>
<div class="row" style="margin-top:6px"><input id="tcu" placeholder="Tempel link grup t.me/… untuk dicek"><button class="gh" onclick="tcCheck(this)">Cek</button></div>
<button class="gh pri" style="margin-top:8px;width:100%" onclick="tcNext()">👥 Gabung beruntun — buka grup terbaik yang belum digabung (${(HTC.list || []).filter((g) => g.st != 'gabung' && g.kind == 'grup').length})</button>
<small class="mu" style="display:block">Telegram membuka grupnya → tekan <b>GABUNG</b> → kembali ke sini → konfirmasi → grup berikutnya terbuka. ±5 detik per grup.</small>
<div class="wrap" style="margin-top:6px"><button class="gh" onclick="tcRun(this)">🔎 Cari grup sekarang</button><button class="gh ${HTC.on ? 'd' : ''}" onclick="tcOn(${!HTC.on})">${HTC.on ? '⏸ Hentikan pencarian otomatis' : '▶ Jalankan pencarian otomatis'}</button></div>
<div class="cd" style="margin:10px 0;padding:10px"><b>📣 Bagikan promo ke grup terpilih</b>
<small class="mu" style="display:block">Centang grup di bawah → periksa teks & flyer → tekan Bagikan. Menu Bagikan HP terbuka: pilih <b>Telegram</b>, centang grup-grup yang sama di Telegram, lalu Kirim — satu kali kirim ke banyak grup.</small>
<div class="seg" style="margin:6px 0">${[['jpos', '🧾 J-POS (UMKM)'], ['jtrading', '📊 JTRADING (saham)']].map((x) => `<button class="${selProd == x[0] ? 'a' : ''}" onclick="HTCP='${x[0]}';HTCIMG='';R()">${x[1]}</button>`).join('')}</div>
<label>Teks promosi (otomatis, boleh diedit)<textarea id="tct" rows="7" oninput="HTCTXT['${selProd}']=this.value">${esc(HTCTXT[selProd])}</textarea></label>
<small class="mu">Cara kirim:</small><div class="seg" style="margin:4px 0">${[['teks', '💬 1 pesan (aman Mode Lambat)'], ['flyer', '🖼️ Flyer + teks (2 pesan)']].map((x) => `<button class="${HTCM == x[0] ? 'a' : ''}" onclick="HTCM='${x[0]}';R()">${x[1]}</button>`).join('')}</div>
<small class="mu" style="display:block">${HTCM == 'teks' ? '1 pesan berisi teks + link website; gambar promosi muncul otomatis dari pratinjau link. Bisa dikirim ke grup ber-Mode Lambat.' : 'Telegram mengirim gambar & teks sebagai 2 pesan — grup ber-Mode Lambat (🐢) menolaknya, kirim ke grup itu dengan mode 1 pesan.'}</small>
<small class="mu" style="display:block">Masih muncul "Mode Lambat" di Telegram? Grup itu hanya menerima 1 pesan per beberapa menit — pakai tombol <b>📋 Salin teks & buka grup</b> di grupnya (tempel → kirim), lalu tandai 🐢.</small>
${HTCM == 'flyer' && sel.some((g) => g.slow) ? '<small class="o" style="display:block">⚠️ Ada grup 🐢 Mode Lambat di pilihan — ganti ke mode 1 pesan atau hapus centangnya.</small>' : ''}
${HTCM == 'flyer' ? `<small class="mu">Flyer:</small><div class="tcfl">${FLYERS.map(([u, t]) => `<button class="${img == u ? 'on' : ''}" onclick="HTCIMG='${u}';R()" title="${esc(t)}"><img src="${u}" alt="${esc(t)}"></button>`).join('')}</div>` : ''}
${mixed ? '<small class="o" style="display:block">⚠️ Pilihan campur grup UMKM & saham — sebaiknya bagikan per jenis supaya promosinya cocok.</small>' : ''}
<button class="gh pri" style="margin-top:8px;width:100%" ${sel.length ? '' : 'disabled'} onclick="tcShareSel(this)">📣 Bagikan ke ${sel.length} grup terpilih</button>
${sel.length ? `<small class="mu" style="display:block;margin-top:4px">Di Telegram centang: ${sel.map((g) => esc(g.title)).join(' · ')}</small>` : ''}</div>
<div class="row" style="margin:0"><div class="seg" style="margin:0;flex:1">${[['', 'Semua'], ['belum', 'Belum dibagikan'], ['sudah', 'Sudah dibagikan']].map((x) => `<button class="${HTCF == x[0] ? 'a' : ''}" onclick="HTCF='${x[0]}';R()">${x[1]}</button>`).join('')}</div></div>
<div class="wrap" style="margin:6px 0"><button class="gh" onclick="tcSelAll(true)">☑️ Pilih semua (${L.length})</button><button class="gh" onclick="tcSelAll(false)">Kosongkan</button></div>
${HTC.err ? `<small class="rd">${esc(HTC.err)}</small>` : ''}
${L.map((g) => `<div class="hubl"><div class="row" style="margin:0;align-items:flex-start"><label class="ck" style="margin:0;gap:8px;display:flex;align-items:center"><input type="checkbox" ${HTCSEL.has(g.url) ? 'checked' : ''} onchange="tcSel('${esc(g.url)}',this.checked)"><span><span class="chip ${g.score >= 70 ? 'g' : g.score >= 45 ? 'o' : ''}">${g.score}</span> <b>${esc(g.title)}</b></span></label><span class="chip">${g.kind == 'grup' ? '👥 Grup' : g.kind == 'channel' ? '📢 Channel' : '?'}</span></div>
<small class="mu">${(g.members || 0).toLocaleString('id-ID')} ${g.kind == 'channel' ? 'pelanggan' : 'anggota'}${g.online ? ' · ' + g.online + ' online' : ''}${g.prod ? ' · cocok: ' + (TCP[g.prod] || g.prod) : ''}${g.slow ? ' · 🐢 Mode Lambat' : ''}${g.shared_n ? ` · <b class="gr">📣 dibagikan ${g.shared_n}× · ${dstr(g.shared_t)} ${hm(g.shared_t)}</b>` : ' · belum dibagikan'}</small>${g.descr ? `<small style="display:block">${esc(g.descr.slice(0, 140))}</small>` : ''}
<div class="wrap" style="margin-top:4px">${g.st == 'gabung' ? `<span class="chip g">✓ Sudah gabung</span><a class="gh" target="_blank" rel="noopener" href="${esc(g.url)}">Buka ↗</a>` : `<a class="gh pri" target="_blank" rel="noopener" href="${esc(g.url)}" onclick="tcJoin('${esc(g.url)}')">Gabung ↗</a>`}<button class="gh ${g.slow ? 'pri' : ''}" onclick="tcOne('${esc(g.url)}')">📋 Salin teks & buka grup</button><button class="gh" onclick="tcSlow('${esc(g.url)}',${g.slow ? 0 : 1})">${g.slow ? '🐢 Bukan mode lambat' : '🐢 Tandai Mode Lambat'}</button><button class="gh d" onclick="tcSt('${esc(g.url)}','abaikan')">Abaikan</button></div></div>`).join('') || '<small class="mu" style="display:block;margin-top:6px">Tidak ada grup di filter ini.</small>'}
<small class="mu" style="display:block;margin-top:6px">Gabung dulu ke grupnya (tombol Gabung) sebelum membagikan. Bagikan wajar: 3–5 grup per hari & jangan ulang ke grup yang sama dalam beberapa hari, supaya tidak dikeluarkan admin.</small></div>`;
}
function tcSel(url, on) { if (on) HTCSEL.add(url); else HTCSEL.delete(url); R(); }
function tcSelAll(on) { const L = (HTC.list || []).filter((g) => !HTCF || (HTCF == 'sudah' ? g.shared_n > 0 : !(g.shared_n > 0))); if (on) L.forEach((g) => HTCSEL.add(g.url)); else HTCSEL.clear(); R(); }
async function tcShareSel(btn) {
  const sel = (HTC.list || []).filter((g) => HTCSEL.has(g.url)); if (!sel.length) return;
  const prod = HTCP || (sel.every((g) => g.prod == 'jtrading') ? 'jtrading' : 'jpos'), txt = ($('#tct') && $('#tct').value) || tcPromoText(prod), img = HTCIMG || (prod == 'jtrading' ? '/promo/img/g-jt-layak.jpg' : '/promo/img/og.jpg');
  btn.textContent = 'Menyiapkan…'; let shared = false;
  try {
    let files = []; if (HTCM == 'flyer') try { const r = await fetch(img); if (r.ok) { const b = await r.blob(); files = [new File([b], 'hometech-promo.jpg', { type: b.type || 'image/jpeg' })]; } } catch (e) { }
    if (navigator.share && files.length && navigator.canShare && navigator.canShare({ files, text: txt })) { await navigator.share({ files, text: txt }); shared = true; }
    else if (navigator.share) { await navigator.share({ text: txt.includes('/promo/') || txt.includes('http') ? txt : txt + '\n' + location.origin + '/promo/?src=tg' }); shared = true; }
    else { wCopy(txt); window.open('https://t.me/share/url?url=' + encodeURIComponent(location.origin + '/promo/?src=tg') + '&text=' + encodeURIComponent(txt), '_blank'); shared = confirm('Teks disalin & Telegram dibuka. Sudah dikirim ke grup yang dipilih? (untuk dicatat)'); }
  } catch (e) { if (e && e.name != 'AbortError') { wCopy(txt); toast('Teks promosi disalin — tempel di grup', 4000); } }
  if (shared) { try { await haApi('/api/admin/tgcand/shared', { method: 'POST', body: hubJ({ urls: sel.map((g) => g.url) }) }); toast(`📣 Dicatat: dibagikan ke ${sel.length} grup`, 4000); HTCSEL.clear(); HTC = null; } catch (e) { toast(e.message); } }
  R();
}
// Bergabung tetap ditekan sendiri di Telegram (aturan Telegram); status "Sudah gabung" hanya dicatat setelah Anda konfirmasi.
function tcJoin(url) { try { sessionStorage.setItem('tcPend', url); } catch (e) { } }
function tcNext() {
  const L = (HTC.list || []).filter((g) => g.st != 'gabung' && g.kind == 'grup').sort((a, b) => b.score - a.score);
  if (!L.length) { toast('Semua grup prospek sudah Anda gabungi 👍', 4000); return; }
  const g = L[0]; tcJoin(g.url); window.open(g.url, '_blank');
}
function tcAsk() {
  let url = ''; try { url = sessionStorage.getItem('tcPend') || ''; sessionStorage.removeItem('tcPend'); } catch (e) { }
  if (!url || !HTC) return; const g = (HTC.list || []).find((x) => x.url == url); if (!g) return;
  const left = (HTC.list || []).filter((x) => x.st != 'gabung' && x.kind == 'grup' && x.url != url).length;
  const m = modal(`<h3>Sudah bergabung?</h3><p style="margin:0"><b>${esc(g.title)}</b></p><small class="mu">Tekan <b>Ya</b> hanya bila tombol GABUNG di Telegram sudah ditekan dan grupnya muncul di daftar obrolan.</small>
<div class="wrap" style="margin-top:10px"><button class="gh pri" id="tcy">✅ Ya, sudah gabung</button><button class="gh" id="tcn">Belum</button></div>${left ? `<button class="gh" style="margin-top:6px;width:100%" id="tcx">✅ Ya & buka grup berikutnya (${left} lagi)</button>` : ''}`);
  const done = async (next) => { m.close(); try { await haApi('/api/admin/tgcand/st', { method: 'POST', body: hubJ({ url, st: 'gabung' }) }); g.st = 'gabung'; toast('✓ Dicatat: sudah gabung', 2500); } catch (e) { toast(e.message); } if (next) tcNext(); R(); };
  m.querySelector('#tcy').onclick = () => done(false); m.querySelector('#tcn').onclick = () => m.close(); const x = m.querySelector('#tcx'); if (x) x.onclick = () => done(true);
}
document.addEventListener('visibilitychange', () => { if (document.visibilityState == 'visible') setTimeout(tcAsk, 400); });
async function tcCheck(b) { const u = $('#tcu').value.trim(); if (!u) return; busy(b, async () => { try { const r = await haApi('/api/admin/tgcand', { method: 'POST', body: hubJ({ url: u }) }); toast(`${r.title}: ${r.kind}, ${r.members} ${r.kind == 'channel' ? 'pelanggan' : 'anggota'}, skor ${r.score}`, 6000); HTC = null; R(); } catch (e) { toast(e.message, 6000); } }); }
async function tcRun(b) { busy(b, async () => { try { const r = await haApi('/api/admin/tgcand/run', { method: 'POST', body: '{}' }); toast(`Dicek ${r.checked || 0} grup, ${r.found || 0} prospek baru`, 6000); HTC = null; R(); } catch (e) { toast(e.message); } }); }
async function tcSt(url, st, quiet) { try { await haApi('/api/admin/tgcand/st', { method: 'POST', body: hubJ({ url, st }) }); if (!quiet) { HTC = null; R(); } else setTimeout(() => { HTC = null; R(); }, 800); } catch (e) { toast(e.message); } }

// kirim ke satu grup tanpa menu Bagikan: teks disalin, grup dibuka, tinggal tempel & kirim — pasti 1 pesan (aman Mode Lambat)
function tcOne(url) {
  const g = (HTC.list || []).find((x) => x.url == url) || {}, prod = g.prod == 'jtrading' ? 'jtrading' : (HTCP || 'jpos'), txt = (HTCTXT[prod] != null ? HTCTXT[prod] : tcPromoText(prod));
  wCopy(txt); toast('Teks promosi disalin — di grup: tekan lama kolom ketik → Tempel → Kirim', 6000);
  try { fetch('/api/admin/tgcand/shared', { method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + HT }, body: hubJ({ urls: [url] }) }); } catch (e) { }
  window.open(url, '_blank');
  setTimeout(() => { HTC = null; if (MODE == 'ha' && HA.tab == 'agent') R(); }, 2500);
}
async function tcSlow(url, on) { try { await haApi('/api/admin/tgcand/slow', { method: 'POST', body: hubJ({ url, on: !!on }) }); HTC = null; R(); } catch (e) { toast(e.message); } }
async function tcOn(on) { try { await haApi('/api/admin/tgcand/on', { method: 'POST', body: hubJ({ on }) }); HTC = null; R(); toast(on ? 'Pencarian grup otomatis berjalan terus' : 'Pencarian grup otomatis dihentikan'); } catch (e) { toast(e.message); } }

/* ===== Teks promosi HomeTech siap salin ===== */
function promoView() {
  const P = HTC && HTC.promo; if (!P) return '';
  const web = location.origin + '/promo/?src=tg', lynk = (HTG && HTG.cfg && HTG.cfg.lynk) || 'https://lynk.id/mucus', fill = (t) => t.replace('{web}', web).replace('{lynk}', lynk);
  window.__PROMO = { intro: fill(P.intro), group: P.group + '\n' + web, lynk: P.lynk, short: P.short + ' ' + web };
  const it = (k, t, d) => `<div class="hubl"><div class="row" style="margin:0"><b>${t}</b><button class="gh" onclick="wCopy(window.__PROMO.${k})">📋 Salin</button></div><small class="mu" style="display:block">${d}</small><details><summary class="mu" style="font-size:12px">Lihat teks</summary><small style="white-space:pre-wrap;display:block">${esc(window.__PROMO[k])}</small></details></div>`;
  return `<div style="margin-top:12px;border-top:1px solid var(--ln,#334155);padding-top:10px"><b>📣 Teks promosi HomeTech</b><small class="mu" style="display:block">Siap ditempel. Deskripsi bot @${esc((HTG && HTG.cfg && HTG.cfg.bot) || 'bot')} juga dipasang otomatis.</small>
${it('group', '👋 Perkenalan di grup baru', 'Kirim sekali setelah bergabung (setelah membaca aturan grup).')}${it('intro', '🧾 Deskripsi lengkap HomeTech & semua aplikasi', 'Untuk postingan, channel, status WA, Facebook atau postingan sponsor.')}${it('lynk', '🛍️ Bio lynk.id', 'Tempel di deskripsi halaman lynk.id/mucus.')}${it('short', '✏️ Versi singkat', 'Untuk bio TikTok/Instagram/Telegram.')}</div>`;
}


(function () { if ($('#tccss')) return; const st = document.createElement('style'); st.id = 'tccss'; st.textContent = '.tcfl{display:flex;gap:6px;overflow-x:auto;padding:4px 0}.tcfl button{flex:0 0 auto;width:84px;height:84px;padding:0;border:2px solid transparent;border-radius:10px;overflow:hidden;background:#0003;cursor:pointer}.tcfl button.on{border-color:#f5c451}.tcfl img{width:100%;height:100%;object-fit:cover;display:block}'; document.head.appendChild(st); })();

