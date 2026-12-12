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
const agSrc = (s) => { s = String(s || ''); return s.startsWith('site:') ? '🌐 Website · ' + s.slice(5) : s.startsWith('reddit:') ? '👽 Reddit r/' + s.slice(7) : s.startsWith('web:') ? '🔎 ' + s.slice(4) : s.startsWith('tempel:') ? '📋 Tempel · ' + s.slice(7) : s; };
function agView() {
  if (!HAG) { agLoad(); return '<div class="cd mu">Memuat…</div>'; } if (HAG.err) return `<div class="cd rd">${esc(HAG.err)}</div>`;
  const c = HAG.cfg, n = HAG.n || {}, P = HAG.prods, L = HAG.list.filter((x) => (!HAGF || x.st == HAGF || (HAGF == 'dikontak' && x.st == 'balas')) && (!HAGP || x.prod == HAGP)), r0 = HAG.runs[0];
  return kpi([['Leads baru', n.baru || 0, 'menunggu dihubungi'], ['Sedang diproses', n.proses || 0], ['Deal', n.deal || 0], ['Ditemukan 7 hari', n.d7 || 0, 'total ' + (n.total || 0)]])
    + `<div class="cd"><div class="row" style="margin:0"><b>🤖 AI Pemburu Leads</b><span class="chip ${c.on ? 'g' : ''}">${c.on ? 'Aktif tiap ' + c.every + ' jam' : 'Mati'}</span></div>
<small class="mu">${HAG.ai ? 'Workers AI menilai niat beli & menyiapkan pesan' : '⚠️ Workers AI belum aktif — penilaian pakai aturan'}. Sumber: website HomeTech (pesanan, projek, unduhan, chat)${c.web ? ', pencarian web publik' : ''}${c.reddit ? ', Reddit' : ''} + tempelan Anda. Pesan <b>tidak</b> dikirim otomatis — Anda yang membaca & mengirim.</small>
${r0 ? `<small style="display:block;margin-top:4px">Terakhir: ${dstr(r0.t)} ${hm(r0.t)} (${r0.how}) — dicek ${r0.seen}, lead baru ${r0.added}, dinilai AI ${r0.ai}${r0.err ? ` · <span class="rd">${esc(r0.err.slice(0, 120))}</span>` : ''}${c.next ? ` · berikutnya ±${hm(c.next)}` : ''}</small>` : ''}
<div class="wrap" style="margin-top:8px"><button class="gh pri" onclick="agRun(this)">▶ Jalankan sekarang</button><button class="gh" onclick="agPaste()">📋 Tempel postingan</button><button class="gh" onclick="agCfg()">⚙️ Pengaturan</button></div></div>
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
  const c = HCS.cfg, n = HCS.n || {}, E = HCS.esc || [];
  return kpi([['Percakapan 7 hari', n.conv || 0], ['Dijawab AI', n.ai || 0, '7 hari'], ['Perlu manusia', n.esc || 0, 'eskalasi terbuka']])
    + `<div class="cd"><div class="row" style="margin:0"><b>💬 AI Customer Service “${esc(c.persona)}”</b><span class="chip ${c.on && HCS.ai ? 'g' : ''}">${!HCS.ai ? 'AI belum aktif' : c.on ? 'Aktif' : 'Mati'}</span></div>
<small class="mu">Menjawab chat website HomeTech dari data bisnis Anda: katalog produk, harga paket resmi (estimasi dihitung sistem), dan dokumen SOP/kebijakan di bawah. Angka rupiah di luar data resmi otomatis diblokir. Kasus sensitif/negosiasi diteruskan ke Anda beserta ringkasannya; AI diam saat Anda sedang membalas.</small>${HCS.err ? `<small class="rd" style="display:block">Error AI terakhir: ${esc(HCS.err)}</small>` : ''}
<div class="wrap" style="margin-top:8px"><button class="gh" onclick="csSave({on:${!c.on}})">${c.on ? '⏸ Matikan AI' : '▶ Aktifkan AI'}</button><button class="gh" onclick="csSave({esc:${!c.esc}})">Eskalasi: ${c.esc ? 'ON' : 'OFF'}</button><button class="gh" onclick="csPersona()">✏️ Nama CS</button><button class="gh" onclick="HA.tab='chat';R()">Buka semua chat</button></div></div>`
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
async function csTest(b) { const q = $('#cst').value.trim(); if (!q) return; busy(b, async () => { try { const r = await haApi('/api/admin/cs/test', { method: 'POST', body: hubJ({ text: q }) }); $('#csr').innerHTML = `<div class="cd" style="margin-top:6px"><small style="white-space:pre-wrap;display:block">${esc(r.ans)}</small>${r.est ? `<small class="mu" style="display:block;margin-top:4px">Estimasi sistem: ${esc(r.est.n)} × ${r.est.months} bln = ${rp(r.est.total)}</small>` : ''}${r.esc ? '<small class="o" style="display:block">⚠️ Di chat asli pesan ini akan diteruskan ke manusia</small>' : ''}</div>`; } catch (e) { toast(e.message); } }); }
(function () { if ($('#hubcss')) return; const s = document.createElement('style'); s.id = 'hubcss'; s.textContent = '.hubg{display:grid;grid-template-columns:repeat(auto-fill,minmax(260px,1fr));gap:10px;margin-bottom:10px}.hubg .cd{margin:0}.hubl{border-top:1px solid var(--ln,#e5e7eb);padding:8px 0}.hubl:first-of-type{border-top:0}.chip.r{background:#fee2e2;color:#b91c1c}'; document.head.appendChild(s); })();
