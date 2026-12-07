'use strict';
/* ============ ANALISA KUNJUNGAN: outlet berpotensi order, timing, SKU, stok gudang/kanvas & rute kunjungan ============
   Mesin analisa (semua dari data toko sendiri, tidak ada angka karangan):
   1. Pola order outlet & per SKU memakai metode Croston-SBA (Syntetos–Boylan) — metode peramalan permintaan
      terputus-putus (intermittent demand) yang teruji & dipakai luas di distribusi barang: ukuran order dan jarak antar
      order dihaluskan terpisah, laju permintaan = (1 − α/2) × ukuran ÷ jarak. Nilai α dipilih otomatis per outlet
      (0,1 / 0,2 / 0,3) yang paling kecil galatnya pada riwayat outlet itu → makin banyak data makin pas.
   2. Timing: jatuh tempo order berikut = order terakhir + jarak order khas outlet; hari belanja favorit dari riwayat.
   3. Peluang order saat dikunjungi = strike rate Bayesian (Beta): prior dari strike rate seluruh toko, diperbarui
      oleh kunjungan & order outlet itu sendiri, dikali faktor timing (logistik) dan faktor performa petugasnya.
   4. AKTIVITAS ROLE sebagai parameter: jeda order yang terjadi karena outlet TIDAK DIKUNJUNGI siapa pun
      (owner/sales/kanvas tidak jalan) tidak dianggap sebagai permintaan kecil — jeda itu dipotong (censored) ke jarak
      normal, lalu permintaan yang tertahan ditampilkan sebagai "potensi tertahan".
   5. Stok dibandingkan sesuai role: kanvas → stok mobilnya, sales → stok gudang bebas (dikurangi muatan kanvas),
      owner/admin → bisa pilih gudang / kanvas tertentu / gabungan.
   6. Rute: outlet prioritas diurutkan tetangga-terdekat lalu diperbaiki 2-opt (heuristik rute kendaraan standar). */
const KJ = { sl: '', ch: '', src: '', n: 12, only: 'pot', sort: 'skor' };
let kjMap = null, kjLast = null;
const KJD = 864e5, kjDay = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); return d.getTime(); };
const kjMed = (a) => { if (!a.length) return null; const b = [...a].sort((x, y) => x - y), m = b.length >> 1; return b.length % 2 ? b[m] : (b[m - 1] + b[m]) / 2; };
const HARI7 = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];

// Croston-SBA: sz = ukuran tiap kejadian, gp = jarak (hari) sebelum kejadian berikutnya. Kembalikan laju/hari & jarak ramalan.
function crostonSBA(sz, gp, a) {
  if (!sz.length) return null;
  let z = sz[0], p = gp.length ? gp[0] : null;
  for (let i = 1; i < sz.length; i++) { z = z + a * (sz[i] - z); if (i < gp.length && p != null) p = p + a * (gp[i] - p); }
  return { z, p, rate: p ? ((1 - a / 2) * z) / p : null };
}
// pilih α terbaik dari riwayat jarak (galat ramalan satu langkah ke depan)
function kjAlpha(gp) {
  if (gp.length < 4) return 0.2;
  let best = 0.2, be = Infinity;
  for (const a of [0.1, 0.2, 0.3]) { let p = gp[0], e = 0; for (let i = 1; i < gp.length; i++) { e += Math.abs(gp[i] - p); p = p + a * (gp[i] - p); } if (e < be) { be = e; best = a; } }
  return best;
}

// stok tersedia untuk sumber terpilih
function kjSrc() { if (U.r == 'kanvas') return 'van:' + U.n; if (U.r == 'sales') return 'gudang'; return KJ.src || 'gudang'; }
function kjAvail(id, src) {
  const p = prod(id); if (!p) return 0;
  if (src == 'gudang') return typeof whFree == 'function' ? whFree(id) : Math.max(0, p.st);
  if (src == 'semua') return Math.max(0, p.st);
  if (src.startsWith('van:')) return vanQ(src.slice(4), id);
  return Math.max(0, p.st);
}
const kjSrcName = (s) => (s == 'gudang' ? 'gudang (bebas)' : s == 'semua' ? 'gudang + semua mobil kanvas' : 'mobil kanvas ' + s.slice(4));

const kjMine = (c, touched) => (c.sl ? c.sl == U.n : touched.has(c.id));
function kjModel() {
  const now = Date.now(), today = kjDay(now), mine = U.r == 'sales' || U.r == 'kanvas', src = kjSrc();
  // --- indeks: order per outlet (digabung per hari), kunjungan per outlet ---
  const ordC = {}, visC = {}, ordDayU = {};
  for (const s of S.sales) {
    if (!s.cu) continue; const d = kjDay(s.t), o = (ordC[s.cu] = ordC[s.cu] || {}), e = (o[d] = o[d] || { t: s.t, v: 0, L: {}, u: s.u });
    e.t = Math.max(e.t, s.t); e.v += netSale(s);
    for (const i of s.L) { const q = i.q - (i.rq || 0); if (q > 0) e.L[i.id] = (e.L[i.id] || 0) + q; }
    ordDayU[s.cu + '|' + d] = 1;
  }
  for (const a of S.att || []) if (a.k == 'visit' && a.cid) (visC[a.cid] = visC[a.cid] || []).push(a);
  // piutang outlet yang sudah lewat jatuh tempo → alasan kunjungan (penagihan)
  const odC = {};
  for (const s of S.sales) { if (!s.cu) continue; const o = sOut(s); if (o > 0 && s.due && s.due < now) { const x = (odC[s.cu] = odC[s.cu] || { amt: 0, n: 0, days: 0 }); x.amt += o; x.n++; x.days = Math.max(x.days, Math.floor((now - s.due) / KJD)); } }
  // --- strike rate global & per petugas (kunjungan yang menghasilkan order di hari yang sama), 120 hari terakhir ---
  let gV = 0, gW = 0; const uV = {}, uW = {};
  for (const cid in visC) for (const a of visC[cid]) {
    if (now - a.t > 120 * KJD) continue; const w = ordDayU[cid + '|' + kjDay(a.t)] ? 1 : 0;
    gV++; gW += w; uV[a.u] = (uV[a.u] || 0) + 1; uW[a.u] = (uW[a.u] || 0) + w;
  }
  // outlet tanggung jawab akun sales/kanvas: yang ditugaskan ke dia, atau (bila belum ditugaskan ke siapa pun) yang pernah dia kunjungi / jual
  const touched = new Set(); if (mine) { for (const s of S.sales) if (s.cu && s.u == U.n) touched.add(s.cu); for (const a of S.att || []) if (a.k == 'visit' && a.u == U.n) touched.add(a.cid); }
  const gStrike = gV >= 10 ? gW / gV : 0.45, PK = 4; // prior Beta setara 4 kunjungan
  const uFac = (u) => { if (!u || !uV[u] || uV[u] < 8) return 1; return Math.max(0.75, Math.min(1.25, ((uW[u] + PK * gStrike) / (uV[u] + PK)) / (gStrike || 0.45))); };
  // jarak order khas seluruh outlet (untuk outlet yang baru 1x order)
  const allGap = [];
  for (const cid in ordC) { const ds = Object.keys(ordC[cid]).map(Number).sort((a, b) => a - b); for (let i = 1; i < ds.length; i++) allGap.push((ds[i] - ds[i - 1]) / KJD); }
  const gGap = Math.max(3, kjMed(allGap) || 14);

  const out = [], back = [];
  for (const c of S.c) {
    if (c.x || c.tbl) continue;
    if (mine && !kjMine(c, touched)) continue;
    if (!mine && KJ.sl && (c.sl || '') != KJ.sl) continue;
    if (KJ.ch && (c.ch || '') != KJ.ch) continue;
    const O = Object.values(ordC[c.id] || {}).sort((a, b) => a.t - b.t), V = (visC[c.id] || []).sort((a, b) => a.t - b.t);
    const od = odC[c.id] || null;
    if (!O.length && !V.length && !od) continue;
    const lastO = O.length ? O[O.length - 1].t : null, lastV = V.length ? V[V.length - 1].t : null;
    const lastAct = Math.max(lastO || 0, lastV || 0), sinceO = lastO ? (now - lastO) / KJD : null;
    // jarak antar order, dengan sensor: jeda panjang TANPA kunjungan siapa pun = outlet tidak didatangi, bukan permintaan kecil
    const rawGap = []; for (let i = 1; i < O.length; i++) rawGap.push((kjDay(O[i].t) - kjDay(O[i - 1].t)) / KJD);
    const medG = kjMed(rawGap) || gGap, gaps = [];
    let uncov = 0;
    for (let i = 0; i < rawGap.length; i++) {
      const g = rawGap[i], t0 = O[i].t, t1 = O[i + 1].t, visited = V.some((a) => a.t > t0 + KJD / 2 && a.t < t1 - KJD / 2);
      if (g > 1.5 * medG && !visited) { gaps.push(medG); uncov++; } else gaps.push(Math.max(1, g));
    }
    const a = kjAlpha(gaps), og = gaps.length ? crostonSBA(O.slice(1).map((x) => x.v), gaps, a) : null, P0 = og && og.p ? og.p : gGap;
    // backtest (untuk akurasi model): ramal jarak order terakhir dari data sebelumnya
    if (gaps.length >= 4) { const pr = crostonSBA(O.slice(1, -1).map((x) => x.v), gaps.slice(0, -1), a); if (pr && pr.p) back.push(Math.abs(pr.p - gaps[gaps.length - 1])); }
    // --- per SKU ---
    const sk = {};
    O.forEach((e, k) => { for (const id in e.L) (sk[id] = sk[id] || []).push({ t: e.t, q: e.L[id], k }); });
    const items = [];
    for (const id in sk) {
      const p = prod(id); if (!p || p.x) continue;
      const h = sk[id], g = []; for (let i = 1; i < h.length; i++) { const gg = (kjDay(h[i].t) - kjDay(h[i - 1].t)) / KJD, vis = V.some((v) => v.t > h[i - 1].t + KJD / 2 && v.t < h[i].t - KJD / 2); g.push(gg > 1.5 * (kjMed(g) || P0) && !vis ? kjMed(g) || P0 : Math.max(1, gg)); }
      const f = g.length ? crostonSBA(h.slice(1).map((x) => x.q), g, a) : null;
      const pS = f && f.p ? f.p : P0, zS = f ? f.z : h[h.length - 1].q, rate = f && f.rate ? f.rate : zS / pS;
      const lastS = h[h.length - 1].t, sinceS = (now - lastS) / KJD, dueIn = pS - sinceS;
      if (dueIn > Math.max(3, pS * 0.35)) continue; // belum waktunya dibeli lagi
      // qty = permintaan terkumpul sejak beli terakhir, dibatasi pola pengambilan outlet (maks 1,5× median 6 order terakhir) agar realistis
      const medQ = kjMed(h.slice(-6).map((x) => x.q)) || 1, q = Math.max(1, Math.min(Math.round(medQ * 1.5), Math.round(rate * Math.min(Math.max(sinceS, pS * 0.8), pS * 2))));
      const av = kjAvail(id, src), hrg = p.pr || 0;
      items.push({ id, n: p.n, kd: p.kd || p.sku || '', q, av, ok: Math.min(q, av), due: Math.round(dueIn), int: Math.round(pS), val: q * hrg, valOk: Math.min(q, av) * hrg, times: h.length });
    }
    items.sort((x, y) => x.due - y.due || y.val - x.val);
    // --- timing & peluang ---
    const r = sinceO != null ? sinceO / P0 : null, dueDate = lastO ? lastO + P0 * KJD : null;
    const tim = r == null ? 'baru' : r < 0.7 ? 'belum' : r <= 1.3 ? 'waktunya' : 'telat';
    const nV = V.filter((v) => now - v.t < 120 * KJD).length, nW = V.filter((v) => now - v.t < 120 * KJD && ordDayU[c.id + '|' + kjDay(v.t)]).length;
    const strike = (nW + PK * gStrike) / (nV + PK), tf = r == null ? 0.5 : 1 / (1 + Math.exp(-5 * (r - 0.75)));
    const who = c.sl || (V.length ? V[V.length - 1].u : ''), prob = Math.max(0.03, Math.min(0.97, strike * (0.35 + 0.95 * tf) * uFac(who)));
    // hari belanja favorit
    const dow = new Array(7).fill(0); O.forEach((e) => dow[new Date(e.t).getDay()]++);
    const fav = O.length >= 3 ? dow.indexOf(Math.max(...dow)) : null, favShare = fav != null ? dow[fav] / O.length : 0;
    // aktivitas & potensi tertahan (outlet terabaikan)
    const noAct = (now - lastAct) / KJD, neglected = lastO != null && noAct > 1.5 * P0 && !(lastV && lastV > lastO);
    const rate$ = og && og.rate ? og.rate : O.length ? O.reduce((s, e) => s + e.v, 0) / Math.max(P0, (now - O[0].t) / KJD) : 0;
    const latent = neglected ? Math.round(rate$ * Math.min(noAct - P0, P0 * 3)) : 0;
    const val = items.reduce((s, i) => s + i.val, 0), valOk = items.reduce((s, i) => s + i.valOk, 0);
    const pot = Math.max(val, O.length ? (og && og.z ? og.z : O[O.length - 1].v) * (tim == 'belum' ? 0.4 : 1) : 0);
    // penagihan: makin lama lewat tempo makin mendesak (bobot 0,6–1,2 dari nilai tunggakan); order baru disarankan setelah tunggakan dibayar
    const odW = od ? Math.min(1.2, 0.6 + od.days / 60) : 0, credBlock = !!(od && c.term == 'kredit' && od.days > 7);
    const score = Math.round(prob * pot * (credBlock ? 0.5 : 1) + latent * 0.5 + (od ? od.amt * odW : 0));
    const cov = O.length ? Math.min(1, (V.filter((v) => now - v.t < 60 * KJD).length + O.filter((e) => now - e.t < 60 * KJD).length) / Math.max(1, 60 / P0)) : null;
    out.push({ c, items, val, valOk, pot, prob, score, od, credBlock, tim, r, dueDate, P0: Math.round(P0), sinceO: sinceO != null ? Math.floor(sinceO) : null, noAct: Math.max(0, Math.floor(noAct)), neglected, latent, uncov, fav, favShare, who, nO: O.length, nV, strike, cov, a, dist: MYPOS && c.lat != null ? haversine(MYPOS.lat, MYPOS.lng, c.lat, c.lng) : null });
  }
  const acc = back.length ? { mae: Math.round(kjMed(back) * 10) / 10, n: back.length } : null;
  kjLast = { out, gStrike, gGap, acc, src, uV, uW, nVis: gV };
  return kjLast;
}

// ---------- rute: tetangga terdekat + 2-opt ----------
function kjRoute(pts, start) {
  if (!pts.length) return { list: [], km: 0 };
  const d = (a, b) => haversine(a.lat, a.lng, b.lat, b.lng), rest = [...pts], route = [];
  let cur = start || rest[0];
  if (!start) route.push(rest.shift());
  while (rest.length) { let bi = 0, bd = Infinity; rest.forEach((p, i) => { const x = d(cur, p); if (x < bd) { bd = x; bi = i; } }); cur = rest.splice(bi, 1)[0]; route.push(cur); }
  const len = (R0) => { let s = start ? d(start, R0[0]) : 0; for (let i = 1; i < R0.length; i++) s += d(R0[i - 1], R0[i]); return s; };
  let best = route, bl = len(best), imp = true, it = 0;
  while (imp && it++ < 60) {
    imp = false;
    for (let i = 0; i < best.length - 1; i++) for (let k = i + 1; k < best.length; k++) {
      const nr = best.slice(0, i).concat(best.slice(i, k + 1).reverse(), best.slice(k + 1)), nl = len(nr);
      if (nl + 1 < bl) { best = nr; bl = nl; imp = true; }
    }
  }
  return { list: best, km: bl / 1000 };
}

const KJT = { telat: ['Telat order', 'r'], waktunya: ['Waktunya order', 'o'], belum: ['Belum waktunya', ''], baru: ['Data baru', ''] };
const kjPct = (x) => Math.round(x * 100) + '%';
const kjDate = (t) => { if (!t) return '-'; const d = Math.round((kjDay(t) - kjDay(Date.now())) / KJD); return d < 0 ? 'lewat ' + -d + ' hari' : d == 0 ? 'hari ini' : d == 1 ? 'besok' : d + ' hari lagi'; };

function kunjView() {
  const M = kjModel(), mgr = MGR(U.r);
  let L = M.out;
  if (KJ.only == 'pot') L = L.filter((x) => x.tim == 'telat' || x.tim == 'waktunya' || x.neglected || x.items.length || x.od);
  if (KJ.only == 'tagih') L = L.filter((x) => x.od);
  if (KJ.only == 'abai') L = L.filter((x) => x.neglected);
  L = [...L].sort(KJ.sort == 'jarak' ? (a, b) => (a.dist ?? 9e9) - (b.dist ?? 9e9) : KJ.sort == 'waktu' ? (a, b) => (a.dueDate || 0) - (b.dueDate || 0) : (a, b) => b.score - a.score);
  const top = L.filter((x) => x.c.lat != null).slice(0, KJ.n), R0 = kjRoute(top.map((x) => ({ lat: x.c.lat, lng: x.c.lng, x })), MYPOS ? { lat: MYPOS.lat, lng: MYPOS.lng } : null);
  kjLast.route = R0; kjLast.list = L;
  const ab = M.out.filter((x) => x.neglected), totPot = L.reduce((s, x) => s + x.pot, 0), totLat = ab.reduce((s, x) => s + x.latent, 0);
  // ringkasan SKU di rute vs stok
  const SK = {};
  for (const p of R0.list || []) for (const it of p.x.items) { const s = (SK[it.id] = SK[it.id] || { n: it.n, kd: it.kd, q: 0, out: 0, val: 0 }); s.q += it.q; s.out++; s.val += it.val; }
  const skL = Object.entries(SK).map(([id, s]) => ({ id, ...s, av: kjAvail(id, M.src), gd: kjAvail(id, 'gudang') })).sort((a, b) => b.val - a.val);
  const kurang = skL.filter((s) => s.av < s.q);
  const vanU = typeof kvUsers == 'function' ? kvUsers() : [], sales = typeof salesNames == 'function' ? salesNames() : [], chs = [...new Set(S.c.filter((c) => !c.x && c.ch).map((c) => c.ch))].sort();
  let h = kpi([['Outlet berpotensi order', L.length], ['Potensi nilai order', rp(totPot)], ['Outlet terabaikan', ab.length, ab.length ? 'potensi tertahan ' + rp(totLat) : 'semua terkunjungi'], ['Piutang lewat tempo', rp(M.out.reduce((s, x) => s + (x.od ? x.od.amt : 0), 0)), M.out.filter((x) => x.od).length + ' outlet perlu ditagih'], ['Akurasi timing', M.acc ? '±' + M.acc.mae + ' hari' : '—', M.acc ? 'dari ' + M.acc.n + ' outlet' : 'butuh ≥5 order/outlet']]);
  h += `<div class="cd"><div class="fm2">${mgr ? `<select onchange="KJ.sl=this.value;R()"><option value="">Semua sales / area</option>${sales.map((n) => `<option ${KJ.sl == n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}${chs.length ? `<select onchange="KJ.ch=this.value;R()"><option value="">Semua channel</option>${chs.map((n) => `<option ${KJ.ch == n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
${mgr ? `<select onchange="KJ.src=this.value;R()"><option value="gudang" ${M.src == 'gudang' ? 'selected' : ''}>Bandingkan: stok gudang (bebas)</option><option value="semua" ${M.src == 'semua' ? 'selected' : ''}>Bandingkan: gudang + semua kanvas</option>${vanU.map((u) => `<option value="van:${esc(u)}" ${M.src == 'van:' + u ? 'selected' : ''}>Bandingkan: mobil kanvas ${esc(u)}</option>`).join('')}</select>` : ''}
<select onchange="KJ.only=this.value;R()"><option value="pot" ${KJ.only == 'pot' ? 'selected' : ''}>Tampilkan: berpotensi order</option><option value="abai" ${KJ.only == 'abai' ? 'selected' : ''}>Tampilkan: outlet terabaikan</option><option value="tagih" ${KJ.only == 'tagih' ? 'selected' : ''}>Tampilkan: piutang lewat tempo</option><option value="all" ${KJ.only == 'all' ? 'selected' : ''}>Tampilkan: semua outlet aktif</option></select>
<select onchange="KJ.sort=this.value;R()"><option value="skor" ${KJ.sort == 'skor' ? 'selected' : ''}>Urut: skor potensi</option><option value="waktu" ${KJ.sort == 'waktu' ? 'selected' : ''}>Urut: jatuh tempo order</option><option value="jarak" ${KJ.sort == 'jarak' ? 'selected' : ''}>Urut: jarak dari saya</option></select>
<select onchange="KJ.n=+this.value;R()">${[6, 8, 10, 12, 15, 20].map((n) => `<option value="${n}" ${KJ.n == n ? 'selected' : ''}>Rute: ${n} outlet teratas</option>`).join('')}</select></div>
${MGR(U.r) ? '<button class="gh" style="margin:6px 0" onclick="pjOpen(KJ.sl)">👥 Atur penanggung jawab outlet</button><br>' : ''}<small class="mu">Stok dibandingkan dengan <b>${esc(kjSrcName(M.src))}</b>${U.r == 'kanvas' ? ' (mobil Anda)' : U.r == 'sales' ? ' — barang Anda dikirim dari gudang' : ''}. ${U.r == 'sales' || U.r == 'kanvas' ? 'Hanya outlet tanggung jawab akun Anda (' + esc(U.n) + ').' : 'Akumulasi semua outlet' + (KJ.sl ? ' milik ' + esc(KJ.sl) : '') + '.'}</small></div>`;
  // peta rute
  h += `<div class="cd"><div class="row" style="margin:0"><h3 style="margin:0">🗺️ Rute kunjungan potensial</h3><span>${(R0.list || []).length ? `<b>${R0.list.length} outlet · ±${R0.km.toFixed(1)} km</b>` : ''}</span></div>
<div class="map" id="kjmap" style="height:360px;margin-top:8px"></div>
<div class="wrap" style="margin-top:8px"><button class="gh a" onclick="kjMyPos()">📍 ${MYPOS ? 'Perbarui lokasi saya' : 'Mulai rute dari lokasi saya'}</button>${(R0.list || []).length ? `<a class="gh" target="_blank" rel="noopener" href="${kjNavUrl(R0.list)}">🧭 Navigasi rute (Google Maps)</a>` : ''}</div>
<small class="mu">Urutan rute: tetangga terdekat lalu diperbaiki 2-opt${MYPOS ? ', mulai dari lokasi Anda' : ''}. Garis = jarak lurus; rute jalan sebenarnya dari tombol Navigasi. Warna: ungu ada piutang lewat tempo · <span class="rd">merah telat order</span> · <span class="or">oranye waktunya</span> · abu-abu terabaikan.</small></div>`;
  // tabel outlet
  const rk = {}; (R0.list || []).forEach((p, i) => (rk[p.x.c.id] = i + 1));
  h += `<div class="cd"><h3>📋 Outlet berpotensi order</h3><div class="ov"><table style="min-width:880px"><tr><th>Rute<th>Outlet<th>Timing order<th class="n">Peluang<th class="n">Potensi<th>SKU saran (qty · stok)<th>Aktivitas<th></tr>${L.slice(0, 80).map((x, i) => `<tr><td>${rk[x.c.id] ? '<b>' + rk[x.c.id] + '</b>' : '-'}<td><b>${esc(x.c.n)}</b><br><small class="mu">${x.c.sl ? 'sales ' + esc(x.c.sl) : 'tanpa sales'}${x.c.ch ? ' · ' + esc(x.c.ch) : ''}${x.dist != null ? ' · ' + distStr(x.dist) : ''}</small>
<td><span class="chip ${KJT[x.tim][1]}">${KJT[x.tim][0]}</span>${x.od ? `<br><span class="chip r">Tagih ${rp(x.od.amt)}</span><br><small class="rd">lewat ${x.od.days} hari · ${x.od.n} nota${x.credBlock ? ' · order baru setelah lunas' : ''}</small>` : ''}<br><small class="mu">${x.dueDate ? 'jatuh tempo ' + kjDate(x.dueDate) : 'belum ada pola'}${x.P0 ? ' · tiap ±' + x.P0 + ' hr' : ''}${x.fav != null && x.favShare >= 0.4 ? ' · biasa order ' + HARI7[x.fav] : ''}</small>
<td class="n"><b>${kjPct(x.prob)}</b><br><small class="mu">strike ${kjPct(x.strike)}</small><td class="n"><b>${rp(x.pot)}</b>${x.latent ? `<br><small class="rd">tertahan ${rp(x.latent)}</small>` : ''}${x.val && x.valOk < x.val ? `<br><small class="or">bisa dipenuhi ${rp(x.valOk)}</small>` : ''}
<td>${x.items.slice(0, 4).map((it) => `<small>${esc(it.n)} <b>×${it.q}</b> <span class="${it.av >= it.q ? 'gr' : it.av ? 'or' : 'rd'}">(${it.av >= it.q ? 'stok ' + it.av : it.av ? 'kurang ' + (it.q - it.av) : 'kosong'})</span></small>`).join('<br>') || '<small class="mu">tawarkan produk baru</small>'}${x.items.length > 4 ? `<br><small class="mu">+${x.items.length - 4} SKU lain</small>` : ''}
<td><small class="${x.neglected ? 'rd' : 'mu'}">${x.neglected ? '⚠️ tidak didatangi ' + x.noAct + ' hari' : 'aktivitas ' + x.noAct + ' hari lalu'}</small><br><small class="mu">${x.nO} order · ${x.nV} kunjungan/120 hr${x.uncov ? ' · ' + x.uncov + ' jeda tanpa kunjungan dikoreksi' : ''}</small>
<td>${x.items.length && can('pos') ? `<button class="gh a" onclick="kjOrder(${i})">🛒 Order</button>` : ''}${x.c.lat != null ? `<a class="gh" target="_blank" rel="noopener" href="${mapsUrl(x.c)}">🧭</a>` : ''}</tr>`).join('') || '<tr><td colspan="8"><small class="mu">Belum ada outlet berpotensi. Data akan terbentuk dari riwayat order & kunjungan.</small></tr>'}</table></div></div>`;
  // SKU rute vs stok
  h += `<div class="cd"><h3>📦 Potensi SKU di rute vs stok ${esc(kjSrcName(M.src))}</h3>${kurang.length ? `<div class="cd info" style="margin:6px 0"><small><b>${kurang.length} SKU kurang</b> untuk memenuhi rute ini${U.r == 'kanvas' || M.src.startsWith('van:') ? ' — muat tambahan dari gudang sebelum berangkat.' : ' — siapkan pengadaan / PO.'}</small></div>` : ''}<div class="ov"><table style="min-width:560px"><tr><th>SKU<th class="n">Potensi qty<th class="n">Outlet<th class="n">Stok tersedia<th class="n">Kurang<th class="n">Stok gudang<th class="n">Nilai</tr>${skL.map((s) => `<tr><td>${s.kd ? '<small class="mu">' + esc(s.kd) + '</small> ' : ''}${esc(s.n)}<td class="n"><b>${s.q}</b><td class="n">${s.out}<td class="n">${s.av}<td class="n ${s.av < s.q ? 'rd' : 'gr'}"><b>${s.av < s.q ? s.q - s.av : '✓'}</b><td class="n">${s.gd}<td class="n">${rp(s.val)}</tr>`).join('') || '<tr><td colspan="7"><small class="mu">Belum ada SKU saran di rute.</small></tr>'}</table></div></div>`;
  // aktivitas role (parameter mesin)
  if (mgr) {
    const us = Object.keys(M.uV).sort((a, b) => M.uV[b] - M.uV[a]);
    h += `<div class="cd"><h3>👣 Aktivitas petugas (parameter analisa)</h3><small class="mu">Strike rate = kunjungan yang menghasilkan order di hari yang sama (120 hari). Dipakai sebagai faktor peluang outlet yang dipegang petugas itu. Outlet yang lama tidak didatangi tidak dinilai berpotensi kecil — jedanya dikoreksi dan dihitung sebagai potensi tertahan.</small>
<div class="ov"><table><tr><th>Petugas<th class="n">Kunjungan<th class="n">Jadi order<th class="n">Strike rate<th class="n">Outlet terabaikan</tr>${us.map((u) => `<tr><td>${esc(u)}<td class="n">${M.uV[u]}<td class="n">${M.uW[u] || 0}<td class="n"><b>${kjPct((M.uW[u] || 0) / M.uV[u])}</b><td class="n">${M.out.filter((x) => x.neglected && x.c.sl == u).length}</tr>`).join('') || '<tr><td colspan="5"><small class="mu">Belum ada check-in kunjungan.</small></tr>'}</table></div>${row('Strike rate seluruh toko', kjPct(M.gStrike))}${row('Jarak order khas outlet', '±' + Math.round(M.gGap) + ' hari')}</div>`;
  }
  h += `<div class="cd info"><small><b>Cara mesin menghitung:</b> pola order tiap outlet & SKU memakai metode Croston-SBA (khusus permintaan yang tidak terjadi tiap hari); α dipilih otomatis per outlet dari galat riwayatnya. Peluang order = strike rate Bayesian outlet × faktor timing × performa petugas. Piutang lewat jatuh tempo menaikkan prioritas kunjungan (penagihan, makin lama makin mendesak); outlet kredit yang tunggakannya lewat 7 hari disarankan bayar dulu sebelum order baru. Jeda order tanpa kunjungan siapa pun dipotong ke jarak normal, jadi outlet yang tidak didatangi owner/sales/kanvas tidak terbaca potensinya kecil. Makin banyak order & check-in tercatat, makin tajam hasilnya (lihat "Akurasi timing").</small></div>`;
  return h;
}
function kjNavUrl(list) {
  const pts = list.map((p) => p.lat + ',' + p.lng), dest = pts[pts.length - 1], way = pts.slice(0, -1).slice(0, 9);
  return 'https://www.google.com/maps/dir/?api=1' + (MYPOS ? '&origin=' + MYPOS.lat + ',' + MYPOS.lng : '') + '&destination=' + dest + (way.length ? '&waypoints=' + encodeURIComponent(way.join('|')) : '') + '&travelmode=driving';
}
async function kjMyPos() { toast('Mencari lokasi…', 1500); const p = await getPos(true); if (p) { p.t = Date.now(); MYPOS = p; } else toast('Lokasi tidak terbaca. Aktifkan GPS & izin lokasi.'); R(); }
function kjOrder(i) {
  const x = kjLast && kjLast.list && kjLast.list[i]; if (!x) return;
  if (x.credBlock && !confirm(x.c.n + ' punya piutang lewat tempo ' + rp(x.od.amt) + ' (' + x.od.days + ' hari). Tetap buat order baru?')) return;
  if (cart.length && !confirm('Keranjang kasir saat ini akan diganti. Lanjut?')) return;
  const its = x.items.filter((it) => it.av > 0);
  if (!its.length) return toast('Stok ' + kjSrcName(kjLast.src) + ' untuk SKU saran sedang kosong');
  cart = its.map((it) => ({ id: it.id, q: Math.min(it.q, it.av), ld: '' })); cCu = x.c.id;
  go('pos'); setTimeout(() => cartOpen(true), 100); toast('Order untuk ' + x.c.n + ' disiapkan — periksa jumlah lalu simpan');
}
function kjDraw() {
  const el = $('#kjmap'); if (!el) return;
  if (!leafletOk()) { el.innerHTML = '<p class="mu" style="padding:14px">Peta tidak tersedia.</p>'; return; }
  if (kjMap) { try { kjMap.remove(); } catch (e) { } kjMap = null; }
  const R0 = (kjLast && kjLast.route) || {}, list = R0.list || [];
  kjMap = L.map(el).setView(MYPOS ? [MYPOS.lat, MYPOS.lng] : list.length ? [list[0].lat, list[0].lng] : DEF_POS, 12); tiles(kjMap);
  const lay = [];
  const col = (x) => (x.od ? '#7c3aed' : x.neglected ? '#6b7280' : x.tim == 'telat' ? '#dc2626' : x.tim == 'waktunya' ? '#f97316' : '#27407e');
  list.forEach((p, i) => {
    const x = p.x, ic = L.divIcon({ className: '', html: `<div style="width:26px;height:26px;border-radius:50%;background:${col(x)};color:#fff;border:3px solid #fff;box-shadow:0 2px 6px #0006;display:grid;place-items:center;font:700 12px system-ui">${i + 1}</div>`, iconSize: [26, 26], iconAnchor: [13, 13] });
    lay.push(L.marker([p.lat, p.lng], { icon: ic }).bindPopup(`<b>${i + 1}. ${esc(x.c.n)}</b><br>${KJT[x.tim][0]}${x.dueDate ? ' · ' + kjDate(x.dueDate) : ''}<br>Peluang order <b>${kjPct(x.prob)}</b> · potensi <b>${rp(x.pot)}</b>${x.od ? '<br><b>Tagih ' + rp(x.od.amt) + '</b> (lewat ' + x.od.days + ' hari)' : ''}${x.latent ? '<br>Potensi tertahan ' + rp(x.latent) : ''}${x.items.length ? '<br>' + x.items.slice(0, 4).map((it) => esc(it.n) + ' ×' + it.q).join('<br>') : ''}<br><a target="_blank" rel="noopener" href="${mapsUrl(x.c)}">Navigasi</a>`));
  });
  const line = (MYPOS ? [[MYPOS.lat, MYPOS.lng]] : []).concat(list.map((p) => [p.lat, p.lng]));
  if (line.length > 1) lay.push(L.polyline(line, { color: '#27407e', weight: 3, opacity: 0.75, dashArray: '6 6' }));
  if (MYPOS) lay.push(L.circleMarker([MYPOS.lat, MYPOS.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('📍 Saya', { permanent: true, direction: 'top', className: 'tmt' }));
  // outlet terabaikan di luar rute tetap ditampilkan samar agar terlihat
  ((kjLast && kjLast.out) || []).filter((x) => x.neglected && x.c.lat != null && !list.some((p) => p.x === x)).forEach((x) => lay.push(L.circleMarker([x.c.lat, x.c.lng], { radius: 6, color: '#6b7280', weight: 2, fillColor: '#fff', fillOpacity: 1 }).bindPopup(`<b>${esc(x.c.n)}</b><br>Tidak didatangi ${x.noAct} hari<br>Potensi tertahan ${rp(x.latent)}`)));
  const g = L.featureGroup(lay).addTo(kjMap);
  if (lay.length) kjMap.fitBounds(g.getBounds().pad(0.15), { maxZoom: 15 });
  mapFix(kjMap);
}

/* ---------- saran order per outlet (untuk popup peta di menu Outlet): saran mesin vs riwayat pengambilan vs stok ready ---------- */
let kjOM = null;
function kjOutletModel(fresh) {
  if (!fresh && kjOM && Date.now() - kjOM.t < 60000) return kjOM;
  const sv = { sl: KJ.sl, ch: KJ.ch }; KJ.sl = ''; KJ.ch = '';
  let M; try { M = kjModel(); } finally { Object.assign(KJ, sv); }
  const by = {}; M.out.forEach((x) => (by[x.c.id] = x));
  return (kjOM = { t: Date.now(), by, src: M.src });
}
function kjHist(cid) {
  const O = S.sales.filter((s) => s.cu == cid).sort((a, b) => b.t - a.t), H = {};
  for (const s of O) for (const i of s.L) { const q = i.q - (i.rq || 0); if (q <= 0) continue; const h = (H[i.id] = H[i.id] || { n: i.n, qs: [], last: s.t }); if (h.qs.length < 6) h.qs.push(q); }
  return { last: O[0] ? O[0].t : null, n: O.length, H };
}
function kjOutletSugH(c) {
  const M = kjOutletModel(), x = M.by[c.id], hs = kjHist(c.id), src = M.src, days = (t) => Math.floor((Date.now() - t) / 864e5);
  const st = (q, av) => `<span style="color:${av >= q ? '#059669' : av ? '#d97706' : '#dc2626'}">${av >= q ? '✓' + av : av ? 'ada ' + av : 'kosong'}</span>`;
  const avg = (id) => { const h = hs.H[id]; return h ? Math.round(h.qs.reduce((a, b) => a + b, 0) / h.qs.length) : null; };
  if (!hs.n) return '<div class="sk">🎯 Belum ada riwayat order — tawarkan produk unggulan</div>';
  const items = x ? x.items : [];
  let h = `<div class="sk"><b>🎯 Saran order</b> <span class="m">· stok ${src == 'gudang' ? 'gudang' : src == 'semua' ? 'gudang+kanvas' : 'mobil'}</span><div class="m">${hs.n}× order · terakhir ${days(hs.last)} hr${x && x.dueDate ? ' · berikut ' + kjDate(x.dueDate) : ''}</div>`;
  if (items.length) h += items.slice(0, 4).map((it) => `${esc(it.n)} <b>×${it.q}</b> <span class="m">(biasa ${avg(it.id) ?? '-'})</span> ${st(it.q, it.av)}`).join('<br>') + (items.length > 4 ? `<br><span class="m">+${items.length - 4} SKU lain</span>` : '');
  else h += '<span class="m">Belum waktunya order. Biasa ambil:</span><br>' + Object.entries(hs.H).sort((a, b) => b[1].qs.length - a[1].qs.length).slice(0, 3).map(([id, v]) => { const a = avg(id); return `${esc(v.n)} ±${a} ${st(a, kjAvail(id, src))}`; }).join('<br>');
  if (x && x.od) h += `<br><span style="color:#7c3aed">💳 Tagih ${rp(x.od.amt)} (${x.od.days} hr)</span>`;
  return h + '</div>';
}
function kjOrderC(cid) { const M = kjOutletModel(), x = M.by[cid]; if (!x) return; kjLast = kjLast || { src: M.src, list: [] }; kjLast.list = kjLast.list || []; kjLast.src = M.src; kjLast.list.push(x); kjOrder(kjLast.list.length - 1); }
