'use strict';
/* ============ PUSAT J-POS ============
   Head Admin: daftar toko per omzet / transaksi / pengguna, ringkasan tiap toko (stok, karyawan, laba, utang, piutang),
   pembayaran langganan otomatis, dan kotak komplain dari pemilik toko.
   Pemilik toko: perpanjang paket (transfer dengan kode unik → aktif otomatis) dan kirim komplain ke pengembang. */
const TIERNM = (t) => (typeof tierName == 'function' ? tierName(t) : t);
const ago2 = (t) => (typeof agoTxt == 'function' ? agoTxt(t) : t ? dstr(t) : '-');
const rpk = (v) => (v == null ? '<span class="mu">–</span>' : rp(Math.round(v)));

/* ---------- Head Admin: daftar toko dari KPI ---------- */
const HAL = {
  omzet: ['💰 Omzet per toko', (s) => +s.omzet || 0, (s) => s.omzet > 0, (s) => `<b>${rp(s.omzet)}</b><small>30 hari ${rp(s.om30 || 0)}</small>`],
  tx: ['🧾 Transaksi per toko', (s) => +s.tx || 0, (s) => s.tx > 0, (s) => `<b>${(+s.tx).toLocaleString('id-ID')} nota</b><small>30 hari ${(+s.tx30 || 0).toLocaleString('id-ID')}</small>`],
  users: ['👥 Pengguna per toko', (s) => +s.users || 0, () => 1, (s) => `<b>${s.users} orang</b><small>maks ${(HA.cfg && HA.cfg.pkg && HA.cfg.pkg[s.tier || 'high'] || {}).max || '-'}</small>`],
  all: ['🏪 Semua toko terdaftar', (s) => s.created || 0, () => 1, (s) => `<b>${esc(TIERNM(s.tier))}</b><small>daftar ${dstr(s.created)}</small>`],
  online: ['🛍️ Toko buka pasar online', (s) => s.created || 0, (s) => +s.shop_open == 1, (s) => `<b>Buka</b><small>${esc(TIERNM(s.tier))}</small>`],
};
function haListRender(k, m) {
  const H = HAL[k], L = (HA.stores || []).filter(H[2]).sort((a, b) => H[1](b) - H[1](a)), tot = L.reduce((a, s) => a + H[1](s), 0);
  const body = m.querySelector('.halwrap');
  body.innerHTML = `<small class="mu">${L.length} toko${k == 'omzet' ? ' · total ' + rp(tot) : k == 'tx' ? ' · total ' + tot.toLocaleString('id-ID') + ' nota' : ''} · ketuk toko untuk melihat ringkasan</small>
<div class="hal">${L.map((s, i) => `<button class="halr" data-s="${esc(s.id)}"><em>${i + 1}</em><span><b>${esc(s.name)}</b><small>${esc(s.owner || '')} · ${esc(TIERNM(s.tier))} · ${esc(s.id)}</small>${k == 'omzet' || k == 'tx' ? `<i class="halb"><i style="width:${tot ? (H[1](s) / H[1](L[0]) * 100).toFixed(1) : 0}%"></i></i>` : ''}</span><span class="r">${H[3](s)}</span></button>`).join('') || '<p class="mu">Belum ada.</p>'}</div>`;
  $$('[data-s]', body).forEach((b) => (b.onclick = () => { m.close(); haSum(b.dataset.s); }));
}
// Menarik data toko terbaru dari server sebelum menampilkan daftar, supaya toko yang baru saja daftar
// tidak "hilang"/tidak terdeteksi hanya karena data di layar masih dari saat pertama buka dashboard.
async function haList(k) {
  const H = HAL[k];
  const m = modal(`<div class="row" style="margin:0"><h3 style="margin:0">${H[0]}</h3><span class="wrap"><button class="gh" id="rf" title="Muat ulang">⟳</button><button class="gh" id="x">✕</button></span></div><div class="halwrap"><small class="mu">Memuat…</small></div>`, 'w');
  $('#x', m).onclick = () => m.close();
  const refresh = async () => { try { await haLoad(); } catch (e) { } if (m.isConnected !== false) haListRender(k, m); };
  $('#rf', m).onclick = refresh;
  haListRender(k, m); // tampilkan cache dulu biar instan
  refresh(); // lalu segarkan dari server
}
async function haSum(id) {
  const s = (HA.stores || []).find((x) => x.id == id); if (!s) return;
  const old = s.snt && Date.now() - s.snt > 3 * 864e5;
  const m = modal(`<div class="row" style="margin:0"><span><h3 style="margin:0">${esc(s.name)}</h3><small class="mu">${esc(s.owner || '')} · ${esc(s.phone || '')} · kode <b>${esc(s.id)}</b></small></span><button class="gh" id="x">✕</button></div>
<div class="wrap" style="margin:6px 0"><span class="chip">${esc(TIERNM(s.tier))}</span><span class="chip ${sState(s) == 'ok' ? 'g' : 'o'}">${esc(planName(s.plan))} · s/d ${s.exp ? dstr(s.exp) : '-'}</span><span class="chip">aktif terakhir ${ago2(s.last)}</span></div>
<div class="hsg">
<div><small>Omzet total</small><b>${rp(s.omzet || 0)}</b><small>30 hari ${rp(s.om30 || 0)} · ${(+s.tx30 || 0).toLocaleString('id-ID')} nota</small></div>
<div><small>Omzet bulan ini</small><b>${rpk(s.om)}</b><small>dari ringkasan HP toko</small></div>
<div><small>Laba bulan ini</small><b class="${s.lm < 0 ? 'rd' : 'gr'}">${rpk(s.lm)}</b><small>pendapatan − HPP − biaya</small></div>
<div><small>Nilai stok (HPP)</small><b>${rpk(s.sv)}</b><small>${s.nsku != null ? s.nsku + ' SKU · ' + (+s.qty || 0).toLocaleString('id-ID') + ' unit' : ''}${s.nlow ? ' · <span class="rd">' + s.nlow + ' menipis</span>' : ''}</small></div>
<div><small>Piutang pelanggan</small><b class="or">${rpk(s.ar)}</b><small>${s.od ? '<span class="rd">lewat tempo ' + rp(s.od) + '</span>' : 'tidak ada yang lewat tempo'}</small></div>
<div><small>Utang ke supplier</small><b class="rd">${rpk(s.ap)}</b><small>belum dibayar</small></div>
<div><small>Kas + bank</small><b>${s.kas == null ? '<span class="mu">–</span>' : rp((+s.kas || 0) + (+s.bank || 0))}</b><small>kas ${rpk(s.kas)} · bank ${rpk(s.bank)}</small></div>
<div><small>Karyawan</small><b>${s.users} orang</b><small id="hsr">memuat…</small></div>
</div>
<small class="${old ? 'or' : 'mu'}">${s.snt ? 'Ringkasan stok & keuangan dikirim HP toko ' + ago2(s.snt) + (old ? ' — toko belum membuka aplikasi beberapa hari' : '') : 'Toko belum mengirim ringkasan stok & keuangan (aplikasi toko belum diperbarui / belum dibuka).'}</small>
<div id="hstf" class="hstf"></div>
<div class="wrap" style="margin-top:8px"><button class="gh" id="mg">⚙️ Kelola toko</button>${s.phone ? `<a class="gh" target="_blank" rel="noopener" href="${esc(waLink(s.phone, 'Halo ' + (s.owner || '') + ', dari tim J-POS untuk toko ' + s.name + '.'))}">💬 WhatsApp</a>` : ''}</div>`, 'w');
  $('#x', m).onclick = () => m.close();
  $('#mg', m).onclick = () => { m.close(); haStore(id); };
  try {
    const r = await haApi('/api/admin/stores/' + id + '/staff'), by = {};
    for (const u of r.staff) by[u.role] = (by[u.role] || 0) + 1;
    const el = $('#hsr', m); if (el) el.textContent = Object.entries(by).map(([k, v]) => v + ' ' + (ROLE[k] || k).split(' ')[0]).join(' · ');
    const f = $('#hstf', m); if (f) f.innerHTML = r.staff.map((u) => `<span class="chip">${esc(u.name)} <small class="mu">${esc((ROLE[u.role] || u.role).split(' (')[0])}</small></span>`).join('');
  } catch (e) { }
}

/* ---------- Head Admin: pesanan pasar online lintas toko (lihat & telusuri — status diubah toko/pembeli sendiri) ---------- */
const HAO = { list: null, st: '', q: '' };
async function haOrders(st) {
  HAO.st = st || ''; HAO.q = '';
  const m = modal(`<div class="row" style="margin:0"><h3 style="margin:0">🛍️ Pesanan pasar online</h3><button class="gh" id="x">✕</button></div>
<div class="seg" style="margin-top:6px">${[['', 'Semua'], ['baru', 'Baru'], ['diproses', 'Diproses'], ['dikirim', 'Dikirim'], ['selesai', 'Selesai'], ['batal', 'Batal'], ['ditolak', 'Ditolak']].map((x) => `<button class="${HAO.st == x[0] ? 'a' : ''}" data-st="${x[0]}">${x[1]}</button>`).join('')}</div>
<input id="oq" placeholder="Cari nama toko / pembeli…" style="margin-top:6px">
<div class="halwrap" style="margin-top:6px"><small class="mu">Memuat…</small></div>`, 'w');
  $('#x', m).onclick = () => m.close();
  $$('[data-st]', m).forEach((b) => (b.onclick = () => { HAO.st = b.dataset.st; haOrdersLoad(m); }));
  $('#oq', m).onkeydown = (e) => { if (e.key == 'Enter') { HAO.q = e.target.value.trim(); haOrdersLoad(m); } };
  haOrdersLoad(m);
}
async function haOrdersLoad(m) {
  const body = m.querySelector('.halwrap'); body.innerHTML = '<small class="mu">Memuat…</small>';
  $$('[data-st]', m).forEach((b) => b.classList.toggle('a', b.dataset.st == HAO.st));
  try {
    HAO.list = (await haApi('/api/admin/orders?st=' + encodeURIComponent(HAO.st) + '&q=' + encodeURIComponent(HAO.q))).list;
    const tot = HAO.list.reduce((a, o) => a + (o.tot || 0), 0);
    body.innerHTML = `<small class="mu">${HAO.list.length} pesanan${HAO.list.length ? ' · total ' + rp(tot) : ''}</small>
<div class="hal">${HAO.list.map((o) => `<div class="halr" style="cursor:default"><em>#${o.id}</em><span><b>${esc(o.sname || o.store_id)}</b><small>dari ${esc(o.bn || 'pembeli #' + o.buyer_id)}${o.bp ? ' · ' + esc(o.bp) : ''} · ${dstr(o.t)} ${hm(o.t)}</small></span><span class="r"><b>${rp(o.tot)}</b><small><span class="chip ${(BST[o.status] || ['', ''])[1]}">${esc((BST[o.status] || [o.status])[0])}</span></small></span></div>`).join('') || '<p class="mu">Tidak ada pesanan.</p>'}</div>`;
  } catch (e) { body.innerHTML = `<p class="rd">${esc(e.message)}</p>`; }
}

/* ---------- Head Admin: pembayaran langganan ---------- */
let HAP = null;
async function haPayLoad() { try { const [c, i] = await Promise.all([haApi('/api/admin/pay'), haApi('/api/admin/inv')]); HAP = { c, inv: i.list }; } catch (e) { HAP = { err: e.message }; } if (MODE == 'ha' && HA.tab == 'bayar') R(); }
function haPayView() {
  if (!HAP) { haPayLoad(); return '<div class="cd mu">Memuat…</div>'; } if (HAP.err) return `<div class="cd rd">${esc(HAP.err)}</div>`;
  const c = HAP.c, wait = HAP.inv.filter((x) => x.status == 'tunggu'), paid = HAP.inv.filter((x) => x.status == 'lunas'), m30 = paid.filter((x) => x.paid_t > Date.now() - 30 * 864e5).reduce((a, x) => a + x.amount, 0);
  const IST = { tunggu: ['Menunggu transfer', 'o'], lunas: ['Lunas', 'g'], batal: ['Batal', ''], kedaluwarsa: ['Kedaluwarsa', ''] };
  return kpi([['Menunggu transfer', wait.length, rp(wait.reduce((a, x) => a + x.amount, 0))], ['Diterima 30 hari', rp(m30), paid.filter((x) => x.paid_t > Date.now() - 30 * 864e5).length + ' pembayaran'], ['Konfirmasi otomatis', c.moota || c.hook ? 'Aktif' : 'Belum', c.moota ? 'Moota' : c.hook ? 'webhook' : 'atur di bawah']])
    + `<div class="cd"><h3>🏦 Rekening penerima</h3><small class="mu">Tampil ke pemilik toko saat perpanjang. Satu baris per rekening.</small><textarea id="pb" rows="3" placeholder="BCA 1234567890 a.n. Muchlis&#10;BRI 0123-01-000000-50-1 a.n. Muchlis">${esc(c.bank)}</textarea>
<h3 style="margin-top:12px">⚡ Konfirmasi otomatis</h3><small class="mu">Tiap tagihan memakai <b>kode unik</b> (nominal + 1–999 rupiah). Hubungkan rekening Anda ke layanan cek mutasi bank seperti <b>Moota</b> (moota.co). Begitu transfer masuk dengan nominal yang sama persis, paket toko langsung diperpanjang otomatis.</small>
<label><small class="mu">Secret webhook Moota ${c.moota ? '<b class="gr">· tersimpan</b>' : ''}</small><input id="pm" placeholder="${c.moota ? 'tersimpan — isi untuk mengganti, “-” untuk menghapus' : 'secret token dari pengaturan webhook Moota'}" autocomplete="off"></label>
<small class="mu">URL webhook untuk Moota: <b class="sel">${esc(c.hookSig)}</b></small>
<small class="mu" style="display:block;margin-top:6px">Layanan lain (Mutasibank, dsb.) pakai URL berkunci:${c.hook ? ` <b class="sel">${esc(c.hook)}</b>` : ' belum dibuat'}</small>
<div class="wrap" style="margin-top:8px"><button class="pr" onclick="haPaySave()">Simpan</button><button class="gh" onclick="haPaySave(1)">${c.hook ? '↻ Ganti kunci URL' : '＋ Buat URL berkunci'}</button></div></div>
<div class="cd"><h3>🧾 Tagihan perpanjangan</h3>${HAP.inv.map((v) => `<div class="row kvrow"><span><b>${esc(v.sname || v.store_id)}</b> <span class="chip ${IST[v.status][1]}">${IST[v.status][0]}</span><br><small class="mu">${esc(TIERNM(v.tier))} · ${v.months} bln · dibuat ${dstr(v.t)} ${hm(v.t)}${v.paid_t ? ' · lunas ' + dstr(v.paid_t) + ' (' + esc(v.via || '') + ')' : ''}</small></span><span class="r"><b>${rp(v.amount)}</b>${v.status == 'tunggu' ? `<br><span class="wrap" style="flex-wrap:nowrap;justify-content:flex-end">${v.sphone ? `<a class="gh" target="_blank" rel="noopener" href="${esc(waLink(v.sphone, 'Halo ' + (v.sname || v.store_id) + ', ini Head Admin J-POS. Mau follow-up tagihan perpanjangan Anda:\nKode toko: ' + v.store_id + '\nPaket: ' + TIERNM(v.tier) + ' ' + v.months + ' bulan\nNominal: ' + rp(v.amount) + '\nKalau sudah transfer, mohon kirimkan bukti TF (screenshot) di chat ini ya, biar bisa langsung saya proses.'))}">💬 FU bukti TF</a>` : '<small class="mu">no. WA toko kosong</small>'}<button class="gh d" onclick="haInv(${v.id},'batal')">Batal</button><button class="gh pri" onclick="haInv(${v.id},'lunas')">Tandai lunas</button></span>` : ''}</span></div>`).join('') || '<small class="mu">Belum ada tagihan.</small>'}</div>`;
}
async function haPaySave(nk) { try { await haApi('/api/admin/pay', { method: 'PUT', body: JSON.stringify({ bank: $('#pb').value, moota: $('#pm').value, newkey: nk ? 1 : 0 }) }); toast('Tersimpan'); HAP = null; R(); } catch (e) { toast(e.message); } }
async function haInv(id, op) { if (op == 'lunas' && !confirm('Tandai tagihan ini lunas dan perpanjang paket toko?')) return; try { await haApi('/api/admin/inv/' + id, { method: 'POST', body: JSON.stringify({ op }) }); toast(op == 'lunas' ? 'Lunas — paket toko diperpanjang' : 'Dibatalkan'); HAP = null; R(); haLoad(); } catch (e) { toast(e.message); } }

/* ---------- Head Admin: lisensi sekali beli (kode serial) ---------- */
let HASL = null;
async function haLicLoad() { try { HASL = await haApi('/api/admin/serial'); } catch (e) { HASL = { err: e.message, list: [] }; } if (MODE == 'ha' && HA.tab == 'lic') R(); }
function haLicView() {
  if (!HASL) { haLicLoad(); return '<div class="cd mu">Memuat…</div>'; } if (HASL.err) return `<div class="cd rd">${esc(HASL.err)}</div>`;
  const L = HASL.list || [], aktif = L.filter((x) => x.active);
  return kpi([['🔑 Kode aktif', aktif.length, L.length + ' total dibuat'], ['Aktivasi terpakai', L.reduce((a, x) => a + x.used, 0), 'dari ' + L.reduce((a, x) => a + x.acts, 0) + ' kuota'], ['Nilai kode aktif', rp(aktif.reduce((a, x) => a + x.price, 0)), 'belum termasuk yang nonaktif']])
    + `<div class="cd"><h3>🔑 Buat kode lisensi sekali bayar</h3><small class="mu">Satu kode berlaku untuk <b>jumlah aktivasi</b> (toko/perangkat) yang Anda tentukan. Harga paket bebas Anda tentukan sendiri per kode — biasanya makin banyak aktivasi, makin tinggi harganya.</small>
<div class="fm2" style="margin-top:8px">
<label><small class="mu">Paket</small><select id="lt"><option value="biasa">Standar · Kios</option><option value="standar">Medium · Grosir</option><option value="high" selected>High · Distributor</option></select></label>
<label><small class="mu">Jumlah aktivasi</small><input id="la" type="number" min="1" value="1"></label>
<label><small class="mu">Harga paket (Rp)</small><input id="lp" type="number" min="0" placeholder="mis. 1500000"></label>
<label><small class="mu">Catatan (opsional)</small><input id="ln" placeholder="mis. nama pembeli/reseller" maxlength="200"></label>
</div><button class="pr" style="margin-top:8px" onclick="haLicGen()">＋ Buat kode</button></div>
<div class="cd"><h3>📋 Kode yang sudah dibuat</h3>${L.length ? L.map((v) => `<div class="row kvrow"><span><b class="sel">${esc(v.sn)}</b> <span class="chip ${v.active ? 'g' : ''}">${v.active ? 'Aktif' : 'Nonaktif'}</span><br><small class="mu">${esc(TIERNM(v.tier))} · ${v.used}/${v.acts} aktivasi · ${rp(v.price)}${v.note ? ' · ' + esc(v.note) : ''} · dibuat ${dstr(v.created)}</small></span><span class="r"><span class="wrap" style="flex-wrap:nowrap;justify-content:flex-end"><button class="gh" onclick="haLicShare('${esc(v.sn)}')">💬 Bagikan</button><button class="gh ${v.active ? 'd' : ''}" onclick="haLicTog('${esc(v.sn)}',${v.active ? 0 : 1})">${v.active ? 'Nonaktifkan' : 'Aktifkan'}</button></span></span></div>`).join('') : '<small class="mu">Belum ada kode dibuat.</small>'}</div>`;
}
async function haLicGen() {
  try { const r = await haApi('/api/admin/serial', { method: 'POST', body: JSON.stringify({ tier: $('#lt').value, acts: $('#la').value, price: $('#lp').value, note: $('#ln').value }) }); toast('Kode dibuat: ' + r.sn); HASL = null; R(); } catch (e) { toast(e.message); }
}
async function haLicTog(sn, active) { try { await haApi('/api/admin/serial/' + sn, { method: 'PATCH', body: JSON.stringify({ active }) }); HASL = null; R(); } catch (e) { toast(e.message); } }
function haLicShare(sn) { const v = (HASL.list || []).find((x) => x.sn == sn); if (!v) return; shareText('Lisensi J-POS', `Kode lisensi sekali bayar J-POS\nPaket: ${TIERNM(v.tier)}\nKode: ${v.sn}\nBerlaku untuk ${v.acts} aktivasi\nHarga: ${rp(v.price)}\n\nMasukkan kode ini di aplikasi J-POS lewat menu Akun > Aktivasi Lisensi.`); }

/* ---------- Head Admin: komplain ---------- */
let HAK = null, HAKF = '';
async function haTkLoad() { try { HAK = await haApi('/api/admin/tiket' + (HAKF ? '?st=' + HAKF : '')); } catch (e) { HAK = { err: e.message, list: [] }; } if (MODE == 'ha' && HA.tab == 'tiket') R(); haTkBadge(); }
function haTkBadge() { const b = $('#hatkb'); if (b && HAK) { b.textContent = HAK.unread || ''; b.style.display = HAK.unread ? '' : 'none'; } }
const TKST = { baru: ['Baru', 'o'], proses: ['Diproses', ''], selesai: ['Selesai', 'g'] };
function haTkView() {
  if (!HAK) { haTkLoad(); return '<div class="cd mu">Memuat…</div>'; }
  return `<div class="cd"><div class="seg" style="margin:0">${[['', 'Semua'], ['baru', 'Baru'], ['proses', 'Diproses'], ['selesai', 'Selesai']].map((x) => `<button class="${HAKF == x[0] ? 'a' : ''}" onclick="HAKF='${x[0]}';HAK=null;R()">${x[1]}</button>`).join('')}</div><small class="mu">${HAK.open || 0} terbuka · ${HAK.unread || 0} belum dibalas</small></div>`
    + (HAK.list.map((k) => `<div class="cd tkc ${k.uh ? 'nw' : ''}" onclick="haTk(${k.id})"><div class="row" style="margin:0"><b>${esc(k.sub)}</b><span class="chip ${TKST[k.st][1]}">${TKST[k.st][0]}</span></div><small class="mu">${esc(k.sname)} · ${esc(k.by)} (${esc(ROLE[k.role] || k.role)}) · ${esc((HAK.cats || {})[k.cat] || k.cat)} · ${ago2(k.upd)}${k.uh ? ' · <b class="or">menunggu balasan</b>' : ''}</small><small class="tkl">${esc((k.msgs[k.msgs.length - 1] || {}).tx || '')}</small></div>`).join('') || '<div class="cd mu c">Belum ada komplain 🎉</div>');
}
function tkThread(L) { return `<div class="tkth">${L.map((x) => `<div class="tkm ${x.f}"><small>${esc(x.n)} · ${dstr(x.t)} ${hm(x.t)}</small><div>${esc(x.tx || '').replace(/\n/g, '<br>')}</div>${x.img ? `<img src="${esc(x.img)}" alt="lampiran" onclick="window.open().document.write('<img src=&quot;'+this.src+'&quot; style=max-width:100%>')">` : ''}${x.dev ? `<small class="mu">📱 ${esc(x.dev)}</small>` : ''}</div>`).join('')}</div>`; }
function haTk(id) {
  const k = HAK.list.find((x) => x.id == id); if (!k) return;
  const m = modal(`<div class="row" style="margin:0"><span><h3 style="margin:0">${esc(k.sub)}</h3><small class="mu">${esc(k.sname)} (${esc(k.store_id)}) · ${esc(k.by)} · ${esc(TIERNM(k.tier))}${k.phone ? ' · ' + esc(k.phone) : ''}</small></span><button class="gh" id="x">✕</button></div>${tkThread(k.msgs)}
<textarea id="tr" rows="3" placeholder="Tulis balasan untuk pemilik toko…"></textarea><div class="fm2"><select id="ts">${Object.entries(TKST).map(([v, t]) => `<option value="${v}" ${k.st == v || (k.st == 'baru' && v == 'proses') ? 'selected' : ''}>${t[0]}</option>`).join('')}</select><button class="pr" id="ok">Kirim balasan</button></div>`, 'w');
  $('#x', m).onclick = () => m.close();
  $('#ok', m).onclick = async () => { try { await haApi('/api/admin/tiket/' + id, { method: 'POST', body: JSON.stringify({ tx: $('#tr', m).value, st: $('#ts', m).value }) }); m.close(); toast('Terkirim'); HAK = null; R(); } catch (e) { toast(e.message); } };
  const th = $('.tkth', m); if (th) th.scrollTop = th.scrollHeight;
}
setInterval(() => { if (typeof HT != 'undefined' && HT && MODE == 'ha' && !$('.md')) { if (HA.tab == 'tiket') haTkLoad(); else haApi('/api/admin/tiket?st=baru').then((r) => { HAK = HAK && HA.tab == 'tiket' ? HAK : { ...(HAK || {}), unread: r.unread, open: r.open, list: (HAK && HAK.list) || null }; if (!HAK.list) HAK = null; const b = $('#hatkb'); if (b) { b.textContent = r.unread || ''; b.style.display = r.unread ? '' : 'none'; } }).catch(() => { }); haPulse(); } }, 45000);

/* ---------- Pemilik toko: perpanjang paket ---------- */
let RNW = { tier: '', mo: 1 };
async function renewOpen() {
  if (!S || !S.srv) return toast('Perpanjangan butuh mode online');
  const m = modal('<div id="rnb"><p class="mu">Memuat…</p></div>', 'w');
  const load = async (body) => { try { const r = await api('/api/renew', body ? { method: 'POST', body: JSON.stringify(body) } : undefined); paint(r); if (r.inv.some((v) => v.status == 'lunas' && v.paid_t > Date.now() - 6e5)) sync().then(R); } catch (e) { toast(e.message); } };
  const paint = (r) => {
    const el = $('#rnb', m); if (!el) return; if (!RNW.tier) RNW.tier = r.pkg[S.tier] ? S.tier : 'standar';
    const pend = r.inv.find((v) => v.status == 'tunggu'), done = r.inv.find((v) => v.status == 'lunas' && v.paid_t > Date.now() - 864e5), tot = (r.pkg[RNW.tier] || {}).pr * RNW.mo;
    el.innerHTML = `<div class="row" style="margin:0"><h3 style="margin:0">💳 Perpanjang paket</h3><button class="gh" data-x>✕</button></div><small class="mu">Masa aktif sekarang: ${expTxt()} · paket ${esc(S.tn || S.tier)}</small>
${done ? `<div class="cd info" style="margin:8px 0"><b class="gr">✅ Pembayaran Rp${done.amount.toLocaleString('id-ID')} diterima</b><br><small>Paket ${esc(TIERNM(done.tier))} diperpanjang ${done.months} bulan.</small></div>` : ''}
${pend ? `<div class="rnpay"><small>Transfer <b>TEPAT</b> sejumlah</small><h2 class="sel">${rp(pend.amount)}</h2><small class="mu">termasuk kode unik <b>${pend.code}</b> ${r.auto ? 'agar terdeteksi otomatis' : 'sebagai penanda pembayaran Anda'} · ${esc(TIERNM(pend.tier))} ${pend.months} bulan · berlaku s/d ${dstr(pend.t + r.ttl)} ${hm(pend.t + r.ttl)}</small>
<div class="rnbank">${esc(r.bank).split('\n').filter(Boolean).map((l) => `<b class="sel">${l}</b>`).join('') || '<span class="rd">Rekening belum diatur Head Admin</span>'}</div>
<small>${r.auto ? '⚡ Paket aktif <b>otomatis</b> dalam ±1–15 menit setelah transfer masuk. Halaman ini memeriksa sendiri.' : '<b>Langkah:</b> 1) Transfer tepat sejumlah di atas ke rekening Head Admin · 2) Tekan tombol di bawah untuk mengirim <b>bukti transfer</b> (screenshot) lewat WhatsApp · 3) Head Admin mengaktifkan paket. Halaman ini akan memperbarui sendiri saat sudah aktif.'}</small>
<div class="fm2" style="margin-top:8px"><button class="gh" data-cp="${pend.amount}">Salin nominal</button>${r.wa ? `<a class="${r.auto ? 'gh' : 'pr'}" style="text-align:center;text-decoration:none" target="_blank" rel="noopener" href="${esc(waLink(r.wa, 'Halo Head Admin J-POS, saya mau perpanjang paket.\nToko: ' + S.name + '\nKode toko: ' + SID + '\nPaket: ' + TIERNM(pend.tier) + ' ' + pend.months + ' bulan\nSudah transfer: ' + rp(pend.amount) + '\n(bukti transfer saya lampirkan di chat ini)'))}">📷 Kirim bukti TF ke Head Admin</a>` : '<span class="rd">Nomor WhatsApp Head Admin belum diatur</span>'}<button class="gh" data-chat>💬 Follow up via Chat</button></div><button class="gh d" data-cancel="${pend.id}" style="margin-top:6px">Batalkan tagihan</button></div>` : `
<div class="rntier">${Object.entries(r.pkg).map(([t, x]) => `<button class="${RNW.tier == t ? 'a' : ''}" data-t="${t}"><b>${esc(x.n)}</b><small>${rp(x.pr)}/bulan · ${x.max} pengguna</small></button>`).join('')}</div>
<small class="mu">Lama langganan</small><div class="seg">${r.months.map((n) => `<button class="${RNW.mo == n ? 'a' : ''}" data-m="${n}">${n} bulan</button>`).join('')}</div>
<div class="row"><span>Total</span><b style="font-size:18px">${rp(tot || 0)}</b></div>
${RNW.tier != S.tier ? `<small class="or">Paket berubah dari ${esc(S.tn || S.tier)} ke ${esc(r.pkg[RNW.tier].n)} setelah pembayaran diterima.</small>` : ''}
<button class="pr" data-go ${r.bank ? '' : 'disabled'}>Buat tagihan</button>${r.bank ? '' : '<small class="rd">Rekening pembayaran belum diatur pemilik aplikasi.</small>'}`}
<small class="mu" style="display:block;margin-top:8px">Riwayat: ${r.inv.filter((v) => v.status == 'lunas').map((v) => dstr(v.paid_t) + ' ' + rp(v.amount)).slice(0, 3).join(' · ') || 'belum ada'}</small>`;
    $('[data-x]', el).onclick = () => m.close();
    $$('[data-t]', el).forEach((b) => (b.onclick = () => { RNW.tier = b.dataset.t; paint(r); }));
    $$('[data-m]', el).forEach((b) => (b.onclick = () => { RNW.mo = +b.dataset.m; paint(r); }));
    const g = $('[data-go]', el); if (g) g.onclick = () => load({ tier: RNW.tier, months: RNW.mo });
    const c = $('[data-cancel]', el); if (c) c.onclick = () => { if (confirm('Batalkan tagihan ini?')) load({ cancel: +c.dataset.cancel }); };
    const cp = $('[data-cp]', el); if (cp) cp.onclick = () => copyTx(cp.dataset.cp);
    const ch = $('[data-chat]', el); if (ch) ch.onclick = async () => { // kirim follow-up perpanjangan lewat chat tim (ruang 'tk') — ruang ini juga dibaca & dibalas Head Admin, lihat storeChatAdmin di worker/hq.js
      const pd = pend; if (!pd) return;
      const tx = 'Halo Head Admin, saya mau follow up perpanjangan paket.\nToko: ' + S.name + '\nKode toko: ' + SID + '\nPaket: ' + TIERNM(pd.tier) + ' ' + pd.months + ' bulan\nSudah transfer: ' + rp(pd.amount) + ' (kode unik ' + pd.code + ')\nBukti transfer saya kirim menyusul di chat ini.';
      try { await post('/api/chat', { room: 'tk', text: tx }); m.close(); if (typeof chatSwitch == 'function') chatSwitch('tk'); if (typeof go == 'function') go('chat'); toast('Pesan terkirim ke Head Admin lewat chat'); } catch (e) { toast(e.message); }
    };
    clearTimeout(m.tm); if (pend && document.body.contains(m)) m.tm = setTimeout(() => { if (document.body.contains(m)) load(); }, 20000);
  };
  load();
}

/* ---------- Pemilik toko: aktivasi lisensi sekali bayar (kode serial dari Head Admin) ---------- */
async function activateOpen() {
  if (!S || !S.srv) return toast('Aktivasi lisensi butuh mode online');
  const m = modal(`<div class="row" style="margin:0"><h3 style="margin:0">🔑 Aktivasi lisensi</h3><button class="gh" id="x">✕</button></div><small class="mu">Punya kode lisensi sekali bayar dari Head Admin? Masukkan di sini — paket langsung aktif <b>selamanya</b>, tanpa perlu perpanjang bulanan lagi.</small>
<input id="ac" placeholder="Contoh: JPOS-XXXX-XXXX-XXXX" style="margin-top:8px;text-transform:uppercase"><button class="pr" id="ag" style="margin-top:8px">Aktifkan</button><small class="mu" id="am"></small>`, 'w');
  $('#x', m).onclick = () => m.close();
  $('#ag', m).onclick = async () => {
    const code = $('#ac', m).value.trim(); if (!code) return toast('Masukkan kode lisensi');
    try { const r = await api('/api/activate', { method: 'POST', body: JSON.stringify({ code }) }); stApply(r); toast('✅ Lisensi aktif — paket ' + esc(r.tn) + ' selamanya'); m.close(); R(); sync(); } catch (e) { $('#am', m).textContent = e.message; }
  };
}

/* ---------- Pemilik / admin toko: komplain ke pengembang ---------- */
let TKD = null;
const imgSmall = (f) => new Promise((ok, no) => { const r = new FileReader(); r.onload = () => { const im = new Image(); im.onload = () => { const k = Math.min(1, 1000 / Math.max(im.width, im.height)), c = document.createElement('canvas'); c.width = im.width * k; c.height = im.height * k; c.getContext('2d').drawImage(im, 0, 0, c.width, c.height); let q = .75, d = c.toDataURL('image/jpeg', q); while (d.length > 250000 && q > .3) { q -= .15; d = c.toDataURL('image/jpeg', q); } ok(d); }; im.onerror = no; im.src = r.result; }; r.onerror = no; r.readAsDataURL(f); });
async function tiketOpen(view) {
  if (!S || !S.srv) return toast('Komplain butuh mode online');
  const m = modal('<div id="tkb"><p class="mu">Memuat…</p></div>', 'w'); let img = '';
  const load = async (path, body) => { try { TKD = await api(path || '/api/tiket', body ? { method: 'POST', body: JSON.stringify(body) } : undefined); paint(); } catch (e) { toast(e.message); } };
  const paint = () => {
    const el = $('#tkb', m); if (!el) return; const k = view && TKD.list.find((x) => x.id == view);
    if (k) {
      el.innerHTML = `<div class="row" style="margin:0"><button class="gh" data-b>←</button><b style="flex:1;margin:0 8px">${esc(k.sub)}</b><span class="chip ${TKST[k.st][1]}">${TKST[k.st][0]}</span></div>${tkThread(k.msgs)}<textarea id="tx" rows="2" placeholder="Tambah pesan…"></textarea><div class="fm2"><label class="gh">📎 Foto<input type="file" accept="image/*" id="ti" hidden></label><button class="pr" data-s>Kirim</button></div><small class="mu" id="tim"></small>`;
      $('[data-b]', el).onclick = () => { view = 0; paint(); };
      $('[data-s]', el).onclick = () => load('/api/tiket/' + k.id, { tx: $('#tx', el).value, img });
      if (k.us) api('/api/tiket/' + k.id, { method: 'POST', body: JSON.stringify({ read: 1 }) }).catch(() => { });
      const th = $('.tkth', el); if (th) th.scrollTop = th.scrollHeight;
    } else {
      el.innerHTML = `<div class="row" style="margin:0"><h3 style="margin:0">🛟 Bantuan & komplain</h3><button class="gh" data-x>✕</button></div><small class="mu">Sampaikan kendala pemakaian aplikasi langsung ke tim pengembang J-POS. Balasan muncul di sini.</small>
<div class="cd" style="margin:8px 0;padding:12px"><select id="tc">${Object.entries(TKD.cats).map(([k2, v]) => `<option value="${k2}">${esc(v)}</option>`).join('')}</select><input id="ts" placeholder="Judul singkat (mis. struk tidak tercetak)" maxlength="90"><textarea id="tx" rows="4" placeholder="Ceritakan kendalanya: apa yang dilakukan, apa yang terjadi, di halaman mana…"></textarea><div class="fm2"><label class="gh">📎 Lampirkan screenshot<input type="file" accept="image/*" id="ti" hidden></label><button class="pr" data-n>Kirim komplain</button></div><small class="mu" id="tim"></small></div>
${TKD.list.map((x) => `<div class="cd tkc ${x.us ? 'nw' : ''}" data-v="${x.id}"><div class="row" style="margin:0"><b>${esc(x.sub)}</b><span class="chip ${TKST[x.st][1]}">${TKST[x.st][0]}</span></div><small class="mu">${esc(TKD.cats[x.cat] || x.cat)} · ${esc(x.by)} · ${ago2(x.upd)}${x.us ? ' · <b class="gr">ada balasan baru</b>' : ''}</small></div>`).join('')}`;
      $('[data-x]', el).onclick = () => m.close();
      $('[data-n]', el).onclick = () => { const tx = $('#tx', el).value.trim(); if (tx.length < 5) return toast('Tulis keluhan dulu'); load('/api/tiket', { cat: $('#tc', el).value, sub: $('#ts', el).value, tx, img, dev: (navigator.userAgent.match(/Android [\d.]+|Windows NT [\d.]+|iPhone OS [\d_]+|Mac OS X [\d_]+/) || [''])[0] + ' · J-POS ' + (typeof APPV != 'undefined' ? 'v' + APPV : '') + ' · ' + U.r }).then(() => { img = ''; toast('Komplain terkirim ke tim J-POS'); }); };
      $$('[data-v]', el).forEach((b) => (b.onclick = () => { view = +b.dataset.v; paint(); }));
    }
    const fi = $('#ti', el); if (fi) fi.onchange = async () => { try { img = await imgSmall(fi.files[0]); $('#tim', el).textContent = '📎 Foto terlampir (' + Math.round(img.length / 1024) + ' KB)'; } catch (e) { toast('Foto tidak bisa dibaca'); } };
  };
  load();
}
// tanda balasan baru dari tim J-POS
async function tiketPoll() { try { if (!U || !S || !S.srv || !['owner', 'admin'].includes(U.r) || !canNet()) return; const r = await api('/api/tiket'); TKD = r; const n = r.list.filter((x) => x.us).length; if (n && LS.get('jpos:tkn:' + SID, 0) != n) { LS.set('jpos:tkn:' + SID, n); toast('🛟 Ada balasan dari tim J-POS untuk komplain Anda', 5000); } } catch (e) { } }
setInterval(tiketPoll, 5 * 6e4); setTimeout(tiketPoll, 20000);

/* ---------- Head Admin: pesanan dari website promo ---------- */
let HAL2 = null, HALF = '';
async function haLeadLoad() { try { HAL2 = await haApi('/api/admin/leads'); } catch (e) { HAL2 = { err: e.message, list: [] }; } if (MODE == 'ha' && HA.tab == 'lead') R(); }
const LDST = { baru: ['Baru', 'o'], dihubungi: ['Dihubungi', ''], deal: ['Deal', 'g'], batal: ['Batal', ''] };
function haLeadView() {
  if (!HAL2) { haLeadLoad(); return '<div class="cd mu">Memuat…</div>'; } if (HAL2.err) return `<div class="cd rd">${esc(HAL2.err)}</div>`;
  const L = HAL2.list.filter((x) => !HALF || x.st == HALF), pk = (HA.cfg && HA.cfg.pkg) || {};
  return kpi([['Pesanan baru', HAL2.baru, 'belum dihubungi'], ['Sedang diproses', HAL2.proses], ['Deal', HAL2.deal]])
    + `<div class="cd"><div class="seg" style="margin:0">${[['', 'Semua'], ['baru', 'Baru'], ['dihubungi', 'Dihubungi'], ['deal', 'Deal'], ['batal', 'Batal']].map((x) => `<button class="${HALF == x[0] ? 'a' : ''}" onclick="HALF='${x[0]}';R()">${x[1]}</button>`).join('')}</div><small class="mu">Pesanan masuk dari website promo J-POS. Hubungi lewat WhatsApp, lalu ubah statusnya.</small></div>`
    + (L.map((x) => { const t = pk[x.tier] || {}, tot = (t.pr || 0) * x.months;
      return `<div class="cd ${x.st == 'baru' ? 'tkc nw' : ''}"><div class="row" style="margin:0"><b>${esc(x.name)}${x.store ? ' · ' + esc(x.store) : ''}</b><span class="chip ${LDST[x.st][1]}">${LDST[x.st][0]}</span></div>
<small class="mu">${esc(t.n || x.tier)} · ${x.months} bulan${tot ? ' · ' + rp(tot) : ''} · ${esc(x.city || '-')} · ${dstr(x.t)} ${hm(x.t)}</small>${x.note ? `<small style="display:block;margin-top:4px">“${esc(x.note)}”</small>` : ''}
<div class="wrap" style="margin-top:8px"><a class="gh pri" target="_blank" rel="noopener" href="${esc(waLink(x.phone, 'Halo ' + x.name + ', terima kasih sudah memesan J-POS paket ' + (t.n || x.tier) + '. Saya dari tim J-POS, boleh kami bantu aktivasi?'))}">💬 WhatsApp ${esc(x.phone)}</a>${['baru', 'dihubungi', 'deal', 'batal'].filter((s) => s != x.st).map((s) => `<button class="gh ${s == 'batal' ? 'd' : ''}" onclick="haLeadSet(${x.id},'${s}')">→ ${LDST[s][0]}</button>`).join('')}</div></div>`; }).join('') || '<div class="cd mu c">Belum ada pesanan 🎯</div>');
}
async function haLeadSet(id, st) { try { await haApi('/api/admin/leads/' + id, { method: 'POST', body: JSON.stringify({ st }) }); HAL2 = null; R(); } catch (e) { toast(e.message); } }

/* ---------- Head Admin: permintaan projek custom (app/website/bot) dari website HomeTech ---------- */
let HAP2 = null, HAPF = '';
async function haProjLoad() { try { HAP2 = await haApi('/api/admin/projreq'); } catch (e) { HAP2 = { err: e.message, list: [], kinds: {} }; } if (MODE == 'ha' && HA.tab == 'projreq') R(); }
const PJST = { baru: ['Baru', 'o'], diproses: ['Diproses', ''], selesai: ['Selesai', 'g'], batal: ['Batal', ''] };
function haProjView() {
  if (!HAP2) { haProjLoad(); return '<div class="cd mu">Memuat…</div>'; } if (HAP2.err) return `<div class="cd rd">${esc(HAP2.err)}</div>`;
  const L = HAP2.list.filter((x) => !HAPF || x.st == HAPF), K = HAP2.kinds || {};
  return kpi([['Permintaan baru', HAP2.baru, 'belum dihubungi'], ['Sedang diproses', HAP2.proses], ['Selesai', HAP2.selesai]])
    + `<div class="cd"><div class="seg" style="margin:0">${[['', 'Semua'], ['baru', 'Baru'], ['diproses', 'Diproses'], ['selesai', 'Selesai'], ['batal', 'Batal']].map((x) => `<button class="${HAPF == x[0] ? 'a' : ''}" onclick="HAPF='${x[0]}';R()">${x[1]}</button>`).join('')}</div><small class="mu">Permintaan pembuatan aplikasi/website/bot dari website promo HomeTech. Hubungi lewat WhatsApp, lalu ubah statusnya.</small></div>`
    + (L.map((x) => `<div class="cd ${x.st == 'baru' ? 'tkc nw' : ''}"><div class="row" style="margin:0"><b>${esc(x.name)}</b><span class="chip ${PJST[x.st][1]}">${PJST[x.st][0]}</span></div>
<small class="mu">${esc(K[x.kind] || x.kind)}${x.budget ? ' · budget ' + esc(x.budget) : ''} · ${dstr(x.t)} ${hm(x.t)}</small><small style="display:block;margin-top:4px">“${esc(x.note)}”</small>${x.hnote ? `<small class="mu" style="display:block;margin-top:4px">📝 ${esc(x.hnote)}</small>` : ''}
<div class="wrap" style="margin-top:8px"><a class="gh pri" target="_blank" rel="noopener" href="${esc(waLink(x.phone, 'Halo ' + x.name + ', terima kasih sudah mengirim permintaan projek (' + (K[x.kind] || x.kind) + ') ke HomeTech. Saya dari tim HomeTech, boleh dibahas lebih lanjut kebutuhannya?'))}">💬 WhatsApp ${esc(x.phone)}</a>${['baru', 'diproses', 'selesai', 'batal'].filter((s) => s != x.st).map((s) => `<button class="gh ${s == 'batal' ? 'd' : ''}" onclick="haProjSet(${x.id},'${s}')">→ ${PJST[s][0]}</button>`).join('')}</div></div>`).join('') || '<div class="cd mu c">Belum ada permintaan projek 🧩</div>');
}
async function haProjSet(id, st) { try { await haApi('/api/admin/projreq/' + id, { method: 'POST', body: JSON.stringify({ st }) }); HAP2 = null; R(); } catch (e) { toast(e.message); } }
