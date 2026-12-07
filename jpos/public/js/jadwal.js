'use strict';
/* ============ JADWAL KUNJUNGAN SALESMAN (siklus 4 minggu) — efektif & efisien ============
   EFEKTIF (mengunjungi outlet yang tepat, pada waktu yang tepat):
   1. Kelas outlet ABC (Pareto) dari nilai belanja bulanan hasil mesin Analisa Kunjungan (Croston-SBA):
      A = 80% nilai teratas, B = 15% berikutnya, C = sisanya.
   2. Frekuensi kunjungan per siklus 4 minggu = gabungan kelas & jarak order khas outlet:
      order ≤3 hari → 2×/minggu, ≤7 hari → tiap minggu, ≤14 hari → 2 minggu sekali, lebih → sebulan sekali;
      minimum A = tiap minggu, B = 2 minggu sekali. Outlet terabaikan & outlet dengan piutang lewat jatuh tempo minimal 2×/siklus
      dan dimasukkan ke minggu berjalan.
   3. Hari belanja favorit outlet (≥50% order di hari itu) didahulukan.
   EFISIEN (jarak & waktu tempuh kecil, beban tiap hari rata):
   4. Outlet dibagi ke hari kerja dengan k-means seimbang (capacitated k-means): outlet berdekatan masuk hari yang sama,
      beban kunjungan tiap hari dijaga rata (kapasitas ±15%).
   5. Outlet 2-mingguan & bulanan dibagi ke minggu berbeda per sektor arah (sudut dari pusat klaster) agar rute tiap
      minggu tetap rapat.
   6. Urutan rute harian: tetangga terdekat + 2-opt. Estimasi waktu = jarak × 1,3 (faktor jalan) ÷ kecepatan + waktu
      layanan per outlet → hari yang melebihi jam kerja ditandai "terlalu padat".
   7. Kepatuhan (28 hari): kunjungan terjadwal yang benar-benar di-check-in → umpan balik untuk evaluasi petugas. */
const JW = { u: '', hk: 6, jam: 8, svc: 15, kmh: 25, mul: 8, wk: null, d: null };
let jwMap = null, jwLast = null;
const JWD = 864e5, JWH = ['Minggu', 'Senin', 'Selasa', 'Rabu', 'Kamis', 'Jumat', 'Sabtu'];
const JW_ANCHOR = new Date('2026-01-05T00:00:00').getTime(); // Senin acuan siklus minggu 1
const jwWeekOf = (t) => { const d = new Date(t); d.setHours(0, 0, 0, 0); const mon = d.getTime() - ((d.getDay() + 6) % 7) * JWD; return ((Math.round((mon - JW_ANCHOR) / (7 * JWD)) % 4) + 4) % 4; };
const jwDays = () => (JW.hk == 5 ? [1, 2, 3, 4, 5] : [1, 2, 3, 4, 5, 6]);
const jwWho = () => (U.r == 'sales' || U.r == 'kanvas' ? U.n : JW.u || ''); // owner/admin: '' = akumulasi semua outlet
const jwCfg = () => { const s = (S.set && S.set.jwc) || {}; for (const k of ['hk', 'jam', 'svc', 'kmh', 'mul']) if (s[k] && !JW['_' + k]) JW[k] = s[k]; };

// frekuensi (kunjungan per 4 minggu) → pola minggu
// jendela jam order outlet dari riwayat (menit sejak 00:00): kuartil 25–75%, dilebarkan 30 menit, minimal 90 menit lebarnya
function jwWindow(mins) {
  if (mins.length < 3) return null;
  const s = [...mins].sort((a, b) => a - b), q = (p) => s[Math.min(s.length - 1, Math.max(0, Math.round(p * (s.length - 1))))];
  let a = q(0.25) - 30, b = q(0.75) + 30; if (b - a < 90) { const c = (a + b) / 2; a = c - 45; b = c + 45; }
  return { a: Math.max(0, Math.round(a)), b: Math.min(1439, Math.round(b)), n: mins.length, med: q(0.5) };
}
const jwHM = (m) => String(Math.floor(m / 60)).padStart(2, '0') + ':' + String(Math.round(m % 60)).padStart(2, '0');
// simulasi waktu tiba sepanjang rute: menit perjalanan (jarak × 1,3 ÷ kecepatan) + layanan; datang sebelum jendela = menunggu, sesudah = terlambat
function jwSim(list, depot) {
  let t = (JW.mul || 8) * 60, prev = depot, trav = 0, wait = 0, late = 0; const eta = [];
  for (const o of list) {
    if (prev) { const mn = ((haversine(prev.lat, prev.lng, o.c.lat, o.c.lng) * 1.3) / 1000 / (JW.kmh || 25)) * 60; t += mn; trav += mn; }
    let st = 'ok'; if (o.tw) { if (t < o.tw.a) { wait += o.tw.a - t; t = o.tw.a; st = 'tunggu'; } else if (t > o.tw.b) { late += t - o.tw.b; st = 'telat'; } }
    eta.push({ t: Math.round(t), st }); t += JW.svc; prev = { lat: o.c.lat, lng: o.c.lng };
  }
  return { eta, trav, wait, late, cost: trav + 0.4 * wait + 3 * late };
}
// urutan kunjungan dengan jendela waktu (VRPTW sederhana): mulai dari rute terpendek, lalu perbaiki dengan 2-opt + pindah-satu (or-opt)
// memakai biaya = menit perjalanan + 0,4 × menit menunggu + 3 × menit terlambat dari jam order outlet
function jwTimeRoute(list, depot) {
  let best = list.slice(), bc = jwSim(best, depot).cost;
  if (best.length > 2 && best.some((o) => o.tw)) {
    let imp = true, it = 0;
    while (imp && it++ < 40) {
      imp = false;
      for (let i = 0; i < best.length - 1; i++) for (let k = i + 1; k < best.length; k++) { const nr = best.slice(0, i).concat(best.slice(i, k + 1).reverse(), best.slice(k + 1)), c = jwSim(nr, depot).cost; if (c + 0.5 < bc) { best = nr; bc = c; imp = true; } }
      for (let i = 0; i < best.length; i++) for (let k = 0; k < best.length; k++) { if (i == k) continue; const nr = best.slice(); const [x] = nr.splice(i, 1); nr.splice(k, 0, x); const c = jwSim(nr, depot).cost; if (c + 0.5 < bc) { best = nr; bc = c; imp = true; } }
    }
  }
  const S0 = jwSim(best, depot); return { list: best, eta: S0.eta, wait: S0.wait, late: S0.late };
}
const jwWeeksFor = (f, ph) => (f >= 4 ? [0, 1, 2, 3] : f == 2 ? [ph % 2, (ph % 2) + 2] : [ph % 4]);

function jwPlan(name) {
  jwCfg();
  const sv = { sl: KJ.sl, ch: KJ.ch, src: KJ.src }, U0 = U;
  KJ.ch = ''; if (MGR(U.r)) KJ.sl = name;
  let M; try { M = kjModel(); } finally { Object.assign(KJ, sv); }
  const byId = {}; M.out.forEach((x) => (byId[x.c.id] = x));
  const role = U.r == 'sales' || U.r == 'kanvas', touched = new Set(); if (role) { for (const s of S.sales) if (s.cu && s.u == U.n) touched.add(s.cu); for (const a of S.att || []) if (a.k == 'visit' && a.u == U.n) touched.add(a.cid); }
  const mine = S.c.filter((c) => !c.x && !c.tbl && (role ? kjMine(c, touched) : !name || c.sl == name));
  // nilai bulanan & kelas ABC
  const L = mine.map((c) => { const x = byId[c.id]; const mv = x ? (x.pot / Math.max(1, x.P0)) * 28 : 0; return { c, x, mv }; }).sort((a, b) => b.mv - a.mv);
  const tot = L.reduce((s, o) => s + o.mv, 0); let cum = 0;
  L.forEach((o) => { cum += o.mv; const sh = tot ? cum / tot : 1; o.k = !o.mv ? 'C' : sh <= 0.8 || o === L[0] ? 'A' : sh <= 0.95 ? 'B' : 'C';
    const P = o.x ? o.x.P0 : 30; let f = P <= 3 ? 8 : P <= 7 ? 4 : P <= 14 ? 2 : 1;
    if (o.k == 'A') f = Math.max(f, 4); if (o.k == 'B') f = Math.max(f, 2); if (o.x && o.x.neglected) f = Math.max(f, 2); if (!o.x) f = 1; if (o.x && o.x.od) f = Math.max(f, 2);
    o.f = f; o.load = Math.min(f, 4) / 4; /* kunjungan ke-2 (2×/minggu) dibagi terpisah ke hari berbeban terendah */ o.fav = o.x && o.x.favShare >= 0.5 ? o.x.fav : null; o.why = !o.x ? 'Prospek / belum ada order' : 'Order tiap ±' + o.x.P0 + ' hari · kelas ' + o.k + (o.x.neglected ? ' · terabaikan' : '') + (o.x.od ? ' · tagih ' + rp(o.x.od.amt) + ' (lewat ' + o.x.od.days + ' hr)' : ''); });
  // jam order khas tiap outlet (kapan pemilik ada & biasa belanja): kuartil-25 s/d 75 jam order, dari order pertama tiap hari
  const firstT = {}; for (const s of S.sales) { if (!s.cu) continue; const k = s.cu + '|' + new Date(s.t).toDateString(); if (!firstT[k] || s.t < firstT[k]) firstT[k] = s.t; }
  const tmin = {}; for (const k in firstT) { const id = k.split('|')[0], d = new Date(firstT[k]); (tmin[id] = tmin[id] || []).push(d.getHours() * 60 + d.getMinutes()); }
  L.forEach((o) => { o.tw = jwWindow(tmin[o.c.id] || []); });
  const geo = L.filter((o) => o.c.lat != null), nogeo = L.filter((o) => o.c.lat == null), D = jwDays(), lock = ((S.set && S.set.jdw) || {})[name || '*'];
  // ---- bagi ke hari kerja: k-means seimbang ----
  const K = Math.min(D.length, Math.max(1, geo.length)), loadTot = geo.reduce((s, o) => s + o.load, 0), cap = (loadTot / K) * 1.15 + 0.5;
  let C0 = [];
  if (geo.length) {
    const cx = geo.reduce((s, o) => s + o.c.lat, 0) / geo.length, cy = geo.reduce((s, o) => s + o.c.lng, 0) / geo.length;
    const srt = [...geo].sort((a, b) => Math.atan2(a.c.lat - cx, a.c.lng - cy) - Math.atan2(b.c.lat - cx, b.c.lng - cy));
    for (let i = 0; i < K; i++) { const o = srt[Math.floor(((i + 0.5) * srt.length) / K)]; C0.push({ lat: o.c.lat, lng: o.c.lng }); } // inisialisasi deterministik per sektor
    for (let it = 0; it < 12; it++) {
      const ld = new Array(K).fill(0);
      geo.forEach((o) => (o.dk = null));
      // outlet terkunci / hari favorit dulu
      geo.forEach((o) => { const lk = lock && lock.m && lock.m[o.c.id]; if (lk) { const di = D.indexOf(+lk.split(':')[0]); if (di >= 0 && di < K) { o.dk = di; ld[di] += o.load; } } });
      // hari favorit hanya dipakai bila klaster hari itu tidak jauh (≤1,6× klaster terdekat + 1,5 km) → efektif tanpa mengorbankan efisiensi rute
      geo.filter((o) => o.dk == null && o.fav != null && D.indexOf(o.fav) >= 0 && D.indexOf(o.fav) < K).forEach((o) => { const di = D.indexOf(o.fav), dd = C0.map((c) => haversine(o.c.lat, o.c.lng, c.lat, c.lng)); if (ld[di] + o.load <= cap && dd[di] <= 1.6 * Math.min(...dd) + 1500) { o.dk = di; ld[di] += o.load; } });
      // sisanya: urut "penyesalan" (selisih jarak klaster terdekat ke-2 vs ke-1) terbesar dulu, masuk klaster terdekat yang masih muat
      const rest = geo.filter((o) => o.dk == null).map((o) => { const ds = C0.map((c, i) => [haversine(o.c.lat, o.c.lng, c.lat, c.lng), i]).sort((a, b) => a[0] - b[0]); return { o, ds, rg: ds.length > 1 ? ds[1][0] - ds[0][0] : 0 }; }).sort((a, b) => b.rg - a.rg);
      for (const r of rest) { const pick = r.ds.find(([, i]) => ld[i] + r.o.load <= cap) || r.ds[0]; r.o.dk = pick[1]; ld[pick[1]] += r.o.load; }
      const nc = C0.map((c, i) => { const m = geo.filter((o) => o.dk == i); return m.length ? { lat: m.reduce((s, o) => s + o.c.lat, 0) / m.length, lng: m.reduce((s, o) => s + o.c.lng, 0) / m.length } : c; });
      const mv = nc.reduce((s, c, i) => s + haversine(c.lat, c.lng, C0[i].lat, C0[i].lng), 0); C0 = nc; if (mv < 5) break;
    }
  }
  // ---- outlet 2×/minggu: hari kedua = hari kerja berjarak ±3 hari ----
  const slots = {}; // key w-d → list
  const put = (w, d, o) => (slots[w + '-' + d] = slots[w + '-' + d] || []).push(o);
  const dl = {}; geo.forEach((o) => { if (o.dk != null) dl[o.dk] = (dl[o.dk] || 0) + o.load; });
  for (let di = 0; di < K; di++) {
    const m = geo.filter((o) => o.dk == di), c = C0[di];
    // sektor arah untuk outlet 2-mingguan & bulanan → minggu yang berbeda tetap rapat
    const ang = (o) => Math.atan2(o.c.lat - c.lat, o.c.lng - c.lng);
    const f2 = m.filter((o) => o.f == 2).sort((a, b) => ang(a) - ang(b)), f1 = m.filter((o) => o.f == 1).sort((a, b) => ang(a) - ang(b));
    f2.forEach((o, i) => (o.ph = Math.floor((i * 2) / Math.max(1, f2.length))));
    f1.forEach((o, i) => (o.ph = Math.floor((i * 4) / Math.max(1, f1.length))));
    for (const o of m) {
      const lk = lock && lock.m && lock.m[o.c.id];
      let wks = lk ? lk.split(':')[1].split('').map(Number) : jwWeeksFor(o.f, o.ph || 0);
      if (!lk && o.x && (o.x.neglected || o.x.od) && o.f <= 2) { const cw = jwWeekOf(Date.now()); wks = o.f == 2 ? [cw % 2, (cw % 2) + 2] : [cw]; } // terabaikan / ada tunggakan: masuk minggu berjalan // terabaikan: segera di minggu berjalan
      const d1 = D[di]; o.day = d1; o.wks = wks;
      wks.forEach((w) => put(w, d1, o));
      if (o.f >= 8) { // hari ke-2: berjarak ≥2 hari dari hari pertama, pilih yang bebannya paling ringan
        const cand = D.map((d, i) => i).filter((i) => i < K && Math.abs(i - di) >= 2 && Math.abs(i - di) <= D.length - 2), i2 = (cand.length ? cand : D.map((d, i) => i).filter((i) => i != di && i < K)).sort((a, b) => (dl[a] || 0) - (dl[b] || 0))[0];
        if (i2 != null) { dl[i2] = (dl[i2] || 0) + 1; o.day2 = D[i2]; wks.forEach((w) => put(w, D[i2], o)); } }
    }
  }
  // ---- rute & waktu tiap hari ----
  const days = {}, depot = S.set && S.set.glat != null ? { lat: +S.set.glat, lng: +S.set.glng } : null; // berangkat & pulang ke toko/gudang bila lokasinya diisi
  for (let w = 0; w < 4; w++) for (const d of D) {
    const m = slots[w + '-' + d] || [], R0 = kjRoute(m.map((o) => ({ lat: o.c.lat, lng: o.c.lng, o })), depot);
    const T = jwTimeRoute(R0.list.map((p) => p.o), depot), list = T.list, last = list[list.length - 1], back = depot && last ? haversine(last.c.lat, last.c.lng, depot.lat, depot.lng) / 1000 : 0;
    let km = 0; for (let i = 0; i < list.length; i++) { const a = i ? list[i - 1].c : depot; if (a) km += haversine(a.lat, a.lng, list[i].c.lat, list[i].c.lng) / 1000; }
    km = (km + back) * 1.3; const jam = km / JW.kmh + (list.length * JW.svc) / 60 + T.wait / 60;
    days[w + '-' + d] = { w, d, list, eta: T.eta, late: T.late, wait: T.wait, km, jam, over: jam > JW.jam, val: m.reduce((s, o) => s + (o.x ? o.x.pot * (o.x.prob || 0.3) : 0), 0) };
  }
  // ---- kepatuhan 28 hari: kunjungan terjadwal yang di-check-in ----
  const vis = {}; (S.att || []).forEach((a) => { if (a.k == 'visit' && (!name || a.u == name)) vis[a.cid + '|' + new Date(a.t).toDateString()] = 1; });
  let sch = 0, done = 0; const today = new Date(); today.setHours(0, 0, 0, 0);
  for (let i = 1; i <= 28; i++) { const t = today.getTime() - i * JWD, dd = days[jwWeekOf(t) + '-' + new Date(t).getDay()]; if (!dd) continue; for (const o of dd.list) { sch++; if (vis[o.c.id + '|' + new Date(t).toDateString()]) done++; } }
  const visTot = L.reduce((s, o) => s + o.f, 0), act = Object.values(days).filter((d) => d.list.length);
  jwLast = { name, depot, L, geo, nogeo, days, D, visTot, avgDay: act.length ? visTot / act.length : 0, avgKm: act.length ? act.reduce((s, d) => s + d.km, 0) / act.length : 0, over: act.filter((d) => d.over).length, comp: sch ? done / sch : null, sch, done, vis, lock };
  return jwLast;
}

function jadwalView() {
  const mgr = MGR(U.r), name = jwWho();
  const P = jwPlan(name);
  if (!P.L.length) return `<div class="cd mu">${mgr ? '<button class="gh a" onclick="pjOpen(JW.u)">👥 Atur penanggung jawab outlet</button><br>' : ''}${mgr ? (name ? 'Belum ada outlet dengan sales penanggung jawab ' + esc(name) + '.' : 'Belum ada outlet. Tambahkan outlet (dengan titik GPS) di menu Outlet.') : 'Belum ada outlet yang menjadi tanggung jawab akun ' + esc(U.n) + '. Minta owner mengisi "sales penanggung jawab" di data outlet.'}</div>`;
  const now = Date.now(), tw = jwWeekOf(now), td = new Date().getDay();
  if (JW.wk == null || !P.days[JW.wk + '-' + JW.d]) { JW.wk = tw; JW.d = P.D.includes(td) ? td : P.D[0]; }
  const sel = P.days[JW.wk + '-' + JW.d], isToday = JW.wk == tw && JW.d == td;
  const names = [...new Set([...(typeof salesNames == 'function' ? salesNames() : []), ...(typeof kvUsers == 'function' ? kvUsers() : [])])].sort();
  let h = '';
  if (mgr) h += `<div class="cd"><div class="fm2"><select onchange="JW.u=this.value;JW.wk=null;R()"><option value="">Semua outlet (akumulasi)</option>${names.map((n) => `<option ${n == name ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>
<select onchange="JW.hk=+this.value;JW._hk=1;JW.wk=null;R()"><option value="6" ${JW.hk == 6 ? 'selected' : ''}>Hari kerja Senin–Sabtu</option><option value="5" ${JW.hk == 5 ? 'selected' : ''}>Hari kerja Senin–Jumat</option></select>
<select onchange="JW.jam=+this.value;JW._jam=1;R()">${[6, 7, 8, 9, 10].map((n) => `<option value="${n}" ${JW.jam == n ? 'selected' : ''}>Jam kerja ${n} jam/hari</option>`).join('')}</select>
<select onchange="JW.svc=+this.value;JW._svc=1;R()">${[10, 15, 20, 30].map((n) => `<option value="${n}" ${JW.svc == n ? 'selected' : ''}>${n} menit per outlet</option>`).join('')}</select>
<select onchange="KJ.src=this.value;R()"><option value="gudang" ${(KJ.src || 'gudang') == 'gudang' ? 'selected' : ''}>Stok dibanding: gudang (bebas)</option><option value="semua" ${KJ.src == 'semua' ? 'selected' : ''}>Stok dibanding: gudang + semua kanvas</option>${(typeof kvUsers == 'function' ? kvUsers() : []).map((u) => `<option value="van:${esc(u)}" ${KJ.src == 'van:' + u ? 'selected' : ''}>Stok dibanding: mobil kanvas ${esc(u)}</option>`).join('')}</select><select onchange="JW.mul=+this.value;JW._mul=1;JW.wk=JW.wk;R()">${[6, 7, 8, 9, 10].map((n) => `<option value="${n}" ${(JW.mul || 8) == n ? 'selected' : ''}>Mulai kunjungan ${String(n).padStart(2, '0')}:00</option>`).join('')}</select><select onchange="JW.kmh=+this.value;JW._kmh=1;R()">${[15, 20, 25, 30, 40].map((n) => `<option value="${n}" ${JW.kmh == n ? 'selected' : ''}>Kecepatan rata-rata ${n} km/jam</option>`).join('')}</select></div>
<small class="mu">${P.lock ? '🔒 Jadwal ' + esc(name || 'semua outlet') + ' dikunci sejak ' + dstr(P.lock.t) + '. Outlet baru otomatis disisipkan. ' : 'Jadwal dihitung otomatis dari data terbaru. '}<button class="gh a" onclick="pjOpen(JW.u)">👥 Atur penanggung jawab outlet</button> ${U.r == 'owner' ? `<button class="gh" onclick="jwLock('${esc(name)}')">${P.lock ? '🔓 Hitung ulang & kunci lagi' : '🔒 Kunci jadwal ini'}</button>${P.lock ? ` <button class="gh" onclick="jwUnlock('${esc(name)}')">Buka kunci</button>` : ''}` : ''}</small></div>`;
  h += kpi([['Outlet dijadwalkan', P.L.length, P.nogeo.length ? P.nogeo.length + ' tanpa titik GPS' : 'semua punya titik'], ['Kunjungan / 4 minggu', P.visTot, '±' + P.avgDay.toFixed(1) + ' outlet/hari'], ['Jarak rata-rata / hari', '±' + P.avgKm.toFixed(1) + ' km', P.over ? P.over + ' hari terlalu padat' : 'semua muat jam kerja'], ['Kepatuhan 28 hari', P.comp == null ? '—' : Math.round(P.comp * 100) + '%', P.sch ? P.done + ' dari ' + P.sch + ' terjadwal' : 'belum ada jadwal lalu']]);
  // grid 4 minggu
  h += `<div class="cd"><h3>📅 Jadwal siklus 4 minggu · ${esc(name || 'semua outlet')}</h3><small class="mu">Sekarang minggu ke-${tw + 1}. Ketuk sel untuk melihat rute hari itu. ${P.depot ? 'Jarak dihitung pulang-pergi dari lokasi toko/gudang.' : 'Isi lokasi toko di Pengaturan agar jarak dihitung pulang-pergi dari gudang.'}</small><div class="ov"><table style="min-width:560px"><tr><th>Hari${[0, 1, 2, 3].map((w) => `<th class="n">Minggu ${w + 1}${w == tw ? ' •' : ''}`).join('')}</tr>${P.D.map((d) => `<tr><td><b>${JWH[d]}</b>${[0, 1, 2, 3].map((w) => { const x = P.days[w + '-' + d], on = w == JW.wk && d == JW.d, now2 = w == tw && d == td; return `<td class="n" style="cursor:pointer;${on ? 'background:#27407e14;' : ''}${now2 ? 'box-shadow:inset 0 0 0 2px #27407e;' : ''}" onclick="JW.wk=${w};JW.d=${d};JW.go=1;R()"><b>${x.list.length}</b> <small class="mu">outlet</small><br><small class="${x.over ? 'rd' : 'mu'}">${x.km.toFixed(1)} km · ${x.jam.toFixed(1)} jam${x.over ? ' ⚠' : ''}</small>`; }).join('')}</tr>`).join('')}</table></div></div>`;
  // hari terpilih
  const vt = jwVisToday(), doneT = (o) => isToday && vt.has(o.c.id), src = kjSrc();
  const short = {}; sel.list.forEach((o) => (o.x ? o.x.items : []).forEach((it) => { const s = (short[it.id] = short[it.id] || { id: it.id, n: it.n, need: 0, av: it.av, out: 0 }); s.need += it.q; s.out++; })); // total kebutuhan semua outlet di rute vs stok
  const shortL = Object.values(short).map((s) => ({ ...s, kur: Math.max(0, s.need - s.av) })).filter((s) => s.kur > 0).sort((a, b) => b.kur - a.kur);
  h += `<div class="cd" id="jwday"><div class="row" style="margin:0"><h3 style="margin:0">${isToday ? '🚩 Hari ini · ' : ''}${JWH[JW.d]}, minggu ke-${JW.wk + 1}</h3><b>${sel.list.length} outlet · ±${sel.km.toFixed(1)} km · ±${sel.jam.toFixed(1)} jam</b></div>${sel.list.length ? `<small class="mu">Mulai ${jwHM((JW.mul || 8) * 60)} · selesai ±${jwHM(sel.eta[sel.eta.length - 1].t + JW.svc)}${sel.wait > 5 ? ' · menunggu outlet buka ±' + Math.round(sel.wait) + ' menit' : ''}${sel.late > 5 ? ' · <span class="rd">' + sel.eta.filter((e) => e.st == 'telat').length + ' outlet tiba lewat jam order biasanya</span>' : ''}</small>` : ''}
${sel.over ? `<div class="cd info" style="margin:6px 0"><small class="rd">Melebihi ${JW.jam} jam kerja. Pertimbangkan menambah hari kerja, mengurangi menit per outlet, atau membagi outlet ke sales lain.</small></div>` : ''}
<div class="cd info" id="jwnav" style="margin:8px 0">${jwNavHtml(sel)}</div>
<div class="map" id="jwmap" style="height:340px;margin-top:8px"></div>
<small class="mu" style="font-size:11.5px">Hijau ✓ sudah dikunjungi · merah ada SKU kosong · ketuk titik untuk detail (stok ${esc(kjSrcName(src))}).</small>
<div class="jwbt">${isToday && sel.list.length ? `<button class="gh a" onclick="${JWN.on ? 'jwNavStop()' : 'jwNavStart()'}">${JWN.on ? '⏹ Stop live' : '▶ Navigasi live'}</button>` : ''}${sel.list.length ? `<a class="gh" target="_blank" rel="noopener" href="${jwNav(sel.list)}">🧭 Google Maps</a>` : ''}<button class="gh" onclick="jwShare()">💬 Kirim WA</button></div>
${shortL.length ? `<div class="cd jwsh" style="margin:8px 0;border-color:#dc262655"><b class="rd">⚠ ${shortL.length} SKU kurang / kosong untuk rute ini</b> <small class="mu">(dibanding stok ${esc(kjSrcName(src))})</small>${shortL.slice(0, 12).map((s) => row(`${esc(s.n)} <small class="mu">· ${s.out} outlet</small>`, `<span class="rd">kurang ${s.kur}</span> <small class="mu">(perlu ${s.need}, ada ${s.av})</small>`)).join('')}${MGR(U.r) && typeof poForm == 'function' && can('beli') ? `<button class="gh a" style="margin-top:6px" onclick="jwPO()">🛒 Buat PO untuk SKU kurang</button>` : U.r == 'kanvas' ? '<small class="mu">Minta muat tambahan dari gudang sebelum berangkat.</small>' : ''}</div>` : ''}
<small class="mu">Ketuk baris outlet untuk memfokuskan titiknya di peta. Urutan rute memperhitungkan jam order biasa tiap outlet (mulai ${jwHM((JW.mul || 8) * 60)}).</small>
<div class="ov"><table style="min-width:760px"><tr><th>#<th>Outlet & jam tiba<th class="n">Jarak<th>Kelas<th>SKU potensi (qty · stok)<th class="n">Potensi<th>${isToday ? 'Status' : ''}<th></tr>${sel.list.map((o, i) => `<tr style="cursor:pointer" onclick="jwFocus(${i},event)"><td><b>${i + 1}</b><td><b>${esc(o.c.n)}</b><br>${jwEtaH(o, sel.eta && sel.eta[i])}<small class="mu">${esc(o.why)} · ${o.f >= 8 ? '2× seminggu' : o.f == 4 ? 'tiap minggu' : o.f == 2 ? '2 minggu sekali' : 'sebulan sekali'}${o.fav != null ? ' · biasa order ' + JWH[o.fav] : ''}</small><td class="n" id="jwd${i}"><small class="mu">${MYPOS && o.c.lat != null ? jwDist(haversine(MYPOS.lat, MYPOS.lng, o.c.lat, o.c.lng)) : '-'}</small><td><span class="chip ${o.k == 'A' ? 'g' : o.k == 'B' ? '' : 'o'}">${o.k}</span><td>${jwSkuH(o, 4)}<td class="n">${o.x ? rp(o.x.pot) + `<br><small class="mu">peluang ${Math.round(o.x.prob * 100)}%</small>` : '-'}<td>${isToday ? (doneT(o) ? '<span class="chip g">✓ dikunjungi</span>' : `<button class="gh" onclick="visitOutlet('${esc(o.c.id)}')">📍 Check-in</button>`) : ''}<td>${o.c.lat != null ? `<a class="gh" target="_blank" rel="noopener" href="${mapsUrl(o.c)}">🧭</a>` : ''}</tr>`).join('') || '<tr><td colspan="8"><small class="mu">Tidak ada kunjungan terjadwal.</small></tr>'}</table></div></div>`;
  if (P.nogeo.length) h += `<div class="cd"><h3>📍 Belum punya titik GPS (${P.nogeo.length})</h3><small class="mu">Tidak bisa masuk rute. Ambil titik lokasi saat kunjungan berikutnya lewat menu Outlet.</small><br>${P.nogeo.slice(0, 30).map((o) => `<span class="chip">${esc(o.c.n)}</span>`).join(' ')}</div>`;
  h += `<div class="cd info"><small><b>Cara jadwal disusun:</b> outlet dikelompokkan kelas ABC dari nilai belanja; frekuensi kunjungan mengikuti jarak order outlet (A minimal tiap minggu, B 2 minggu sekali, outlet terabaikan & yang punya piutang lewat jatuh tempo minimal 2× sebulan, dimulai minggu ini). Outlet berdekatan dijadikan satu hari dengan k-means seimbang agar beban tiap hari rata, hari belanja favorit outlet didahulukan, lalu urutan rute harian dioptimalkan (tetangga terdekat + 2-opt). Kepatuhan dihitung dari check-in kunjungan yang sesuai jadwal.</small></div>`;
  return h;
}
function jwNav(list) { return kjNavUrl(list.filter((o) => o.c.lat != null).map((o) => ({ lat: o.c.lat, lng: o.c.lng }))); }
function jwShare() {
  const P = jwLast; if (!P) return; const tw = jwWeekOf(Date.now());
  const txt = `*Jadwal kunjungan ${P.name || 'semua outlet'}* — minggu ke-${tw + 1}\n` + P.D.map((d) => { const x = P.days[tw + '-' + d]; return `\n*${JWH[d]}* (${x.list.length} outlet · ±${x.km.toFixed(1)} km)\n` + (x.list.map((o, i) => `${i + 1}. ${o.c.n}`).join('\n') || '-'); }).join('\n');
  shareText('Jadwal kunjungan', txt);
}
function jwLock(name) {
  const P = jwPlan(name), m = {};
  P.geo.forEach((o) => { if (o.day != null) m[o.c.id] = o.day + ':' + o.wks.join(''); });
  const jdw = { ...((S.set && S.set.jdw) || {}) }; jdw[name || '*'] = { t: Date.now(), m };
  emit('set', { set: { jdw, jwc: { hk: JW.hk, jam: JW.jam, svc: JW.svc, kmh: JW.kmh, mul: JW.mul } } }); toast('Jadwal ' + (name || 'semua outlet') + ' dikunci — semua HP tim memakai jadwal yang sama'); R();
}
function jwUnlock(name) { const jdw = { ...((S.set && S.set.jdw) || {}) }; delete jdw[name || '*']; emit('set', { set: { jdw } }); toast('Kunci jadwal dibuka — jadwal kembali dihitung otomatis'); R(); }
// ---------- navigasi live di dalam J-POS ----------
const JWN = { on: false, id: null, w: null };
(function () { if (document.getElementById('jwcss')) return; const s = document.createElement('style'); s.id = 'jwcss';
  s.textContent = '.jwpop .leaflet-popup-content,.jwpop .leaflet-popup-content *{font-size:12px!important;line-height:1.4!important}.jwpop .leaflet-popup-content b{font-size:12.5px!important}.jwpop .leaflet-popup-content .gh{padding:5px 9px!important;min-height:0!important;border-radius:9px!important}.jwpop .leaflet-popup-content{margin:8px 10px!important}.jwpop .leaflet-popup-content-wrapper{border-radius:12px}.jwp b{font-size:13px}.jwp .m{color:#64748b;font-size:11.5px}.jwp .sk{margin-top:4px;font-size:11.5px}.jwp .bt,.jwnv .bt,#jwnav .bt{display:flex;gap:5px;flex-wrap:wrap;margin-top:6px}.jwp .gh,#jwnav .gh{padding:5px 9px!important;font-size:12px!important;min-height:0!important;line-height:1.3!important;border-radius:9px!important;margin:0!important;width:auto!important;flex:0 0 auto!important}#jwnav{padding:10px 12px!important;font-size:13px}#jwnav b{font-size:14px}#jwnav .dd{font-size:17px}.jwsh .row{margin:3px 0!important;font-size:12.5px}.jwsh h3,.jwsh>b{font-size:14px}.jwbt{display:flex;gap:6px;flex-wrap:wrap;margin-top:8px}.jwbt .gh{padding:7px 11px!important;font-size:13px!important;min-height:0!important;width:auto!important;flex:0 0 auto!important;margin:0!important}';
  document.head.appendChild(s); })();
let jwMk = [], jwMe = null, jwAcc = null;
function jwVisToday() { const d = new Date().toDateString(), name = jwLast ? jwLast.name : ''; const s = new Set(); (S.att || []).forEach((a) => { if (a.k == 'visit' && new Date(a.t).toDateString() == d && (U.r == 'sales' || U.r == 'kanvas' ? a.u == U.n : !name || a.u == name)) s.add(a.cid); }); return s; }
const jwDist = (m) => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(m < 10000 ? 2 : 1) + ' km');
const jwEta = (m) => { const min = Math.max(1, Math.round(((m * 1.3) / 1000 / (JW.kmh || 25)) * 60)); return min < 60 ? min + ' menit' : Math.floor(min / 60) + ' jam ' + (min % 60) + ' menit'; };
function jwSkuH(o, lim) {
  const it = o.x ? o.x.items : []; if (!it.length) return '<small class="mu">belum ada pola SKU — tawarkan produk</small>';
  return it.slice(0, lim || 99).map((s) => `<small>${esc(s.n)} <b>×${s.q}</b> <span class="${s.av >= s.q ? 'gr' : s.av ? 'or' : 'rd'}">(${s.av >= s.q ? 'stok ' + s.av : s.av ? 'kurang ' + (s.q - s.av) + ', ada ' + s.av : 'KOSONG'})</span></small>`).join('<br>') + (lim && it.length > lim ? `<br><small class="mu">+${it.length - lim} SKU lain</small>` : '');
}
function jwEtaH(o, e) {
  const w = o.tw ? `jam order biasa <b>${jwHM(o.tw.a)}–${jwHM(o.tw.b)}</b>` : '<span class="mu">jam order belum terbaca (&lt;3 order)</span>';
  const a = e ? ` · tiba ±<b>${jwHM(e.t)}</b>${e.st == 'telat' ? ' <span class="rd">lewat jam order</span>' : e.st == 'tunggu' ? ' <span class="or">(datang lebih awal, tunggu)</span>' : o.tw ? ' <span class="gr">✓ pas</span>' : ''}` : '';
  return `<small>🕘 ${w}${a}</small><br>`;
}
// fokus ke titik outlet di peta (zoom dekat + buka detail)
function jwFocus(i, ev) {
  if (ev && ev.target.closest('button,a')) return;
  const x = jwMk.find((m) => m.i == i); if (!x || !jwMap) return toast('Outlet ini belum punya titik GPS');
  const el = $('#jwmap'); if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
  jwMap.flyTo(x.m.getLatLng(), 18, { duration: 0.8 }); setTimeout(() => x.m.openPopup(), 850);
}
function jwSel() { return jwLast && jwLast.days[JW.wk + '-' + JW.d]; }
// rute tersisa dihitung dari lokasi saya: outlet belum dikunjungi, urutan rute dipertahankan
function jwNavCalc(sel) {
  const vt = jwVisToday(), rem = sel.list.filter((o) => o.c.lat != null && !vt.has(o.c.id)), done = sel.list.length - rem.length;
  if (!MYPOS || !rem.length) return { rem, done, next: rem[0] || null };
  const legs = []; let prev = MYPOS, tot = 0;
  for (const o of rem) { const d = haversine(prev.lat, prev.lng, o.c.lat, o.c.lng); legs.push(d); tot += d; prev = { lat: o.c.lat, lng: o.c.lng }; }
  return { rem, done, next: rem[0], dNext: legs[0], tot, legs };
}
function jwNavHtml(sel) {
  if (!sel || !sel.list.length) return '<small class="mu">Tidak ada kunjungan di hari ini.</small>';
  const N = jwNavCalc(sel), pos = MYPOS ? `Lokasi saya ±${Math.round(MYPOS.acc || 0)} m · diperbarui ${new Date(MYPOS.t || Date.now()).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}` : 'Lokasi saya belum terbaca — tekan "Mulai navigasi live"';
  if (!N.rem.length) return `<b class="gr">✓ Semua ${sel.list.length} outlet hari ini sudah dikunjungi</b><br><small class="mu">${pos}</small>`;
  const o = N.next, i = sel.list.indexOf(o) + 1;
  const e = sel.eta && sel.eta[i - 1];
  return `<div class="jwnv"><div class="row" style="margin:0;align-items:flex-start"><span style="min-width:0"><small class="mu">Berikutnya</small><br><b>#${i} ${esc(o.c.n)}</b><br><small class="mu">${o.tw ? 'order ' + jwHM(o.tw.a) + '–' + jwHM(o.tw.b) + ' · ' : ''}${e ? 'tiba ' + jwHM(e.t) : ''}</small></span><span style="text-align:right;white-space:nowrap">${N.dNext != null ? `<b class="dd">${jwDist(N.dNext)}</b><br><small class="mu">±${jwEta(N.dNext)}</small>` : ''}</span></div>
<small class="mu">${N.done}/${sel.list.length} selesai${N.tot != null ? ` · sisa ±${jwDist(N.tot * 1.3)}` : ''} · ${JWN.on ? '🟢 live' : 'GPS ±' + Math.round((MYPOS && MYPOS.acc) || 0) + ' m'}</small></div><div class="bt">${N.dNext != null && N.dNext <= ((typeof CIR == 'function' && CIR()) || 100) ? `<button class="gh a" onclick="visitOutlet('${esc(o.c.id)}')">📍 Check-in sekarang</button>` : `<a class="gh" target="_blank" rel="noopener" href="${mapsUrl(o.c)}">🧭 Arahkan ke #${i}</a>`}<button class="gh" onclick="jwFocus(${i - 1})">🎯 Lihat di peta</button></div>`;
}
function jwOnPos(p) {
  if (!posOk(p)) return; p.t = Date.now(); MYPOS = p;
  if (!document.getElementById('jwmap')) { jwNavStop(true); return; }
  const sel = jwSel(); const nv = $('#jwnav'); if (nv && sel) nv.innerHTML = jwNavHtml(sel);
  if (sel) sel.list.forEach((o, i) => { const el = document.getElementById('jwd' + i); if (el && o.c.lat != null) el.innerHTML = '<small><b>' + jwDist(haversine(p.lat, p.lng, o.c.lat, o.c.lng)) + '</b></small>'; });
  if (jwMap) {
    if (!jwMe) { jwMe = L.circleMarker([p.lat, p.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('📍 Saya', { permanent: true, direction: 'top', className: 'tmt' }).addTo(jwMap); jwAcc = L.circle([p.lat, p.lng], { radius: p.acc || 20, color: '#2563eb', weight: 1, fillOpacity: 0.08 }).addTo(jwMap); }
    else { jwMe.setLatLng([p.lat, p.lng]); jwAcc.setLatLng([p.lat, p.lng]); jwAcc.setRadius(p.acc || 20); }
    if (JWN.on && !JWN.w) { JWN.w = 1; const N = sel && jwNavCalc(sel); if (N && N.next) jwMap.fitBounds(L.latLngBounds([[p.lat, p.lng], [N.next.c.lat, N.next.c.lng]]).pad(0.3), { maxZoom: 17 }); else jwMap.panTo([p.lat, p.lng]); }
    jwPaintMk();
  }
}
async function jwNavStart() {
  JWN.on = true; JWN.w = null; toast('Navigasi live aktif — lokasi Anda diperbarui terus saat bergerak', 3000);
  const G = typeof plug == 'function' && plug('Geolocation');
  try {
    if (typeof isNative == 'function' && isNative() && G && G.watchPosition) { if (G.requestPermissions) await G.requestPermissions(); JWN.id = { n: await G.watchPosition({ enableHighAccuracy: true, timeout: 20000, maximumAge: 3000 }, (pos) => { if (pos) jwOnPos({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }); }) }; }
    else if (navigator.geolocation) JWN.id = { w: navigator.geolocation.watchPosition((pos) => jwOnPos({ lat: pos.coords.latitude, lng: pos.coords.longitude, acc: pos.coords.accuracy }), () => toast('Lokasi tidak terbaca. Aktifkan GPS & izin lokasi.'), { enableHighAccuracy: true, maximumAge: 3000, timeout: 20000 }) };
    else return toast('Perangkat tidak mendukung GPS');
  } catch (e) { toast('Gagal menyalakan GPS: ' + (e.message || e)); }
  JWN.tick = setInterval(() => { if (!document.getElementById('jwmap')) return jwNavStop(true); const s = jwSel(), nv = $('#jwnav'); if (s && nv) nv.innerHTML = jwNavHtml(s); jwPaintMk(); }, 15000); // status check-in tim ikut segar
  R();
}
function jwNavStop(quiet) {
  const G = typeof plug == 'function' && plug('Geolocation');
  try { if (JWN.id && JWN.id.n != null && G && G.clearWatch) G.clearWatch({ id: JWN.id.n }); if (JWN.id && JWN.id.w != null) navigator.geolocation.clearWatch(JWN.id.w); } catch (e) { }
  clearInterval(JWN.tick); JWN.on = false; JWN.id = null; if (!quiet) R();
}
function jwIcon(o, i, done) {
  const kos = o.x && o.x.items.some((s) => s.av < s.q), bg = done ? '#10b981' : kos ? '#dc2626' : ({ A: '#27407e', B: '#4f46e5', C: '#f97316' })[o.k];
  return L.divIcon({ className: '', html: `<div style="width:28px;height:28px;border-radius:50%;background:${bg};color:#fff;border:3px solid #fff;box-shadow:0 2px 6px #0006;display:grid;place-items:center;font:700 12px system-ui">${done ? '✓' : i + 1}</div>`, iconSize: [28, 28], iconAnchor: [14, 14] });
}
function jwPop(o, i) {
  const done = jwVisToday().has(o.c.id), it = o.x ? o.x.items : [], kos = it.filter((s) => s.av < s.q), d = MYPOS ? haversine(MYPOS.lat, MYPOS.lng, o.c.lat, o.c.lng) : null;
  const s = jwSel(), e = s && s.eta ? s.eta[s.list.indexOf(o)] : null;
  const sku = it.slice(0, 5).map((x) => `${esc(x.n)} ×${x.q} <span style="color:${x.av >= x.q ? '#059669' : x.av ? '#d97706' : '#dc2626'}">${x.av >= x.q ? '✓' : x.av ? 'kurang ' + (x.q - x.av) : 'kosong'}</span>`).join('<br>') + (it.length > 5 ? `<br><span class="m">+${it.length - 5} SKU lain</span>` : '');
  return `<div class="jwp"><b>${i + 1}. ${esc(o.c.n)}</b>${done ? ' <span style="color:#059669">✓</span>' : ''}
<div class="m">Kelas ${o.k}${o.tw ? ' · order ' + jwHM(o.tw.a) + '–' + jwHM(o.tw.b) : ''}${e ? ' · tiba ' + jwHM(e.t) + (e.st == 'telat' ? ' (lewat)' : '') : ''}</div>
<div class="m">${d != null ? jwDist(d) + ' · ±' + jwEta(d) : ''}${o.x ? (d != null ? ' · ' : '') + rp(o.x.pot) + ' · ' + Math.round(o.x.prob * 100) + '%' : ''}</div>
${it.length ? `<div class="sk">${sku}</div>` : '<div class="m">Belum ada pola SKU</div>'}
${kos.length ? `<div style="color:#dc2626;margin-top:3px">⚠ ${kos.length} SKU kurang/kosong</div>` : ''}
<div class="bt">${!done ? `<button class="gh a" onclick="visitOutlet('${esc(o.c.id)}')">📍 Check-in</button>` : ''}${it.length && can('pos') ? `<button class="gh" onclick="jwOrder('${esc(o.c.id)}')">🛒 Order</button>` : ''}${kos.length && MGR(U.r) && can('beli') ? `<button class="gh" onclick="jwPO('${esc(o.c.id)}')">📦 PO</button>` : ''}<a class="gh" target="_blank" rel="noopener" href="${mapsUrl(o.c)}">🧭</a></div></div>`;
}
function jwPaintMk() { const vt = jwVisToday(); jwMk.forEach((x) => { const done = vt.has(x.o.c.id); if (done !== x.done) { x.done = done; x.m.setIcon(jwIcon(x.o, x.i, done)); } }); }
function jwDraw() {
  const el = $('#jwmap'); if (!el || !jwLast) return;
  if (!leafletOk()) { el.innerHTML = '<p class="mu" style="padding:14px">Peta tidak tersedia.</p>'; return; }
  if (jwMap) { try { jwMap.remove(); } catch (e) { } jwMap = null; }
  jwMk = []; jwMe = null; jwAcc = null;
  const x = jwLast.days[JW.wk + '-' + JW.d], list = (x ? x.list : []).filter((o) => o.c.lat != null), vt = jwVisToday();
  jwMap = L.map(el).setView(list.length ? [list[0].c.lat, list[0].c.lng] : DEF_POS, 12); tiles(jwMap);
  const lay = [];
  (x ? x.list : []).forEach((o, i) => { if (o.c.lat == null) return; const done = vt.has(o.c.id), m = L.marker([o.c.lat, o.c.lng], { icon: jwIcon(o, i, done) }).bindPopup(() => jwPop(o, i), { maxWidth: 250, minWidth: 200, maxHeight: 290, autoPanPadding: [20, 20], className: 'jwpop' }); jwMk.push({ o, i, m, done }); lay.push(m); });
  const dp = jwLast.depot, pts = list.map((o) => [o.c.lat, o.c.lng]), line = dp && pts.length ? [[dp.lat, dp.lng], ...pts, [dp.lat, dp.lng]] : pts;
  if (line.length > 1) lay.push(L.polyline(line, { color: '#27407e', weight: 3, opacity: 0.75, dashArray: '6 6' }));
  if (dp) lay.push(L.circleMarker([dp.lat, dp.lng], { radius: 9, color: '#fff', weight: 3, fillColor: '#111827', fillOpacity: 1 }).bindTooltip('🏠 Toko / gudang', { permanent: true, direction: 'top', className: 'tmt' }));
  const g = L.featureGroup(lay).addTo(jwMap); if (lay.length) jwMap.fitBounds(g.getBounds().pad(0.15), { maxZoom: 15 });
  if (MYPOS) jwOnPos(MYPOS);
  mapFix(jwMap);
  if (JW.go) { JW.go = 0; const d = $('#jwday'); if (d) setTimeout(() => d.scrollIntoView({ behavior: 'smooth', block: 'start' }), 60); }
}
function jwOrder(cid) { const o = (jwSel() || { list: [] }).list.find((x) => x.c.id == cid); if (!o || !o.x) return; if (!kjLast.list) kjLast.list = []; const i = kjLast.list.indexOf(o.x); if (i >= 0) return kjOrder(i); kjLast.list.push(o.x); kjOrder(kjLast.list.length - 1); }
// PO ke supplier untuk SKU yang kosong/kurang (satu outlet, atau seluruh rute hari ini)
function jwPO(cid) {
  const sel = jwSel(); if (!sel) return; const need = {};
  sel.list.filter((o) => !cid || o.c.id == cid).forEach((o) => (o.x ? o.x.items : []).forEach((s) => { need[s.id] = need[s.id] || { q: 0, av: s.av }; need[s.id].q += s.q; }));
  const lines = Object.entries(need).map(([id, v]) => ({ id, k: Math.max(0, v.q - v.av) })).filter((x) => x.k > 0).map((x) => { const p = prod(x.id); return p ? { p: p.id, n: p.n, q: x.k, c: p.co || 0, rq: 0 } : null; }).filter(Boolean);
  if (!lines.length) return toast('Tidak ada SKU yang kurang');
  if (!supList().length) { toast('Tambahkan supplier dulu, lalu ulangi'); return supForm(); }
  const m = poForm(); if (!m || typeof POD == 'undefined' || !POD) return;
  lines.forEach((l) => { const e = POD.L.find((x) => x.p == l.p); if (e) e.q += l.q; else POD.L.push(l); }); POD.note = 'Untuk kebutuhan rute kunjungan ' + JWH[JW.d] + (cid ? ' · ' + ((sel.list.find((o) => o.c.id == cid) || { c: { n: '' } }).c.n) : ''); poPaint(m);
  toast(lines.length + ' SKU kurang dimasukkan ke PO — pilih supplier lalu simpan');
}

/* ---------- owner/admin: atur penanggung jawab outlet ke salesman dengan centang (tambah & hapus sekaligus) ---------- */
const PJ = { u: '', q: '', f: 'semua', sel: null };
const pjNames = () => [...new Set([...(typeof salesNames == 'function' ? salesNames() : []), ...(typeof kvUsers == 'function' ? kvUsers() : [])])].filter(Boolean).sort();
function pjOpen(name) {
  if (!MGR(U.r)) return toast('Hanya owner/admin yang bisa mengatur penanggung jawab outlet');
  const N = pjNames(); if (!N.length) return toast('Belum ada pengguna Sales/Kanvas. Tambahkan dulu di menu Pengguna.');
  PJ.u = name && N.includes(name) ? name : PJ.u && N.includes(PJ.u) ? PJ.u : N[0]; PJ.q = ''; PJ.f = 'semua';
  PJ.sel = new Set(S.c.filter((c) => !c.x && !c.tbl && c.sl == PJ.u).map((c) => c.id));
  const m = modal('<div id="pjb"></div>', 'w'); pjPaint(m);
}
function pjPaint(m) {
  const scEl = $('#pjlist', m), sc = scEl ? scEl.scrollTop : 0;
  const N = pjNames(), all = S.c.filter((c) => !c.x && !c.tbl).sort((a, b) => a.n.localeCompare(b.n, 'id')), q = PJ.q.toLowerCase();
  const L = all.filter((c) => (!q || (c.n + ' ' + (c.ad || '') + ' ' + (c.kd || '')).toLowerCase().includes(q)) && (PJ.f == 'semua' || (PJ.f == 'kosong' ? !c.sl : PJ.f == 'ini' ? PJ.sel.has(c.id) : c.sl && c.sl != PJ.u)));
  const add = all.filter((c) => PJ.sel.has(c.id) && c.sl != PJ.u), rem = all.filter((c) => !PJ.sel.has(c.id) && c.sl == PJ.u), mv = add.filter((c) => c.sl);
  $('#pjb', m).innerHTML = `<h3>👥 Penanggung jawab outlet</h3><small class="mu">Centang outlet untuk ditugaskan ke salesman, hapus centang untuk melepas tanggung jawabnya. Outlet yang dicentang hanya muncul di analisa & jadwal akun salesman itu.</small>
<div class="fm2" style="margin-top:8px"><select id="pju">${N.map((n) => `<option ${n == PJ.u ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select><select id="pjf">${[['semua', 'Semua outlet'], ['ini', 'Milik salesman ini'], ['kosong', 'Belum ada penanggung jawab'], ['lain', 'Milik salesman lain']].map((x) => `<option value="${x[0]}" ${PJ.f == x[0] ? 'selected' : ''}>${x[1]}</option>`).join('')}</select></div>
<input id="pjq" placeholder="🔍 Cari nama / alamat / kode outlet" value="${esc(PJ.q)}">
<div class="wrap" style="margin:6px 0"><button class="gh" id="pja">☑ Centang semua yang tampil (${L.length})</button><button class="gh" id="pjn">☐ Hapus centang yang tampil</button></div>
<div id="pjlist" style="max-height:46vh;overflow:auto;border:1px solid var(--ln,#e3e8f3);border-radius:12px">${L.map((c) => `<label style="display:flex;gap:10px;align-items:center;padding:10px 12px;border-bottom:1px solid var(--ln,#eef1f6);cursor:pointer"><input type="checkbox" data-pj="${esc(c.id)}" ${PJ.sel.has(c.id) ? 'checked' : ''} style="width:20px;height:20px;flex:0 0 auto"><span style="flex:1"><b>${esc(c.n)}</b>${c.kd ? ' <small class="mu">' + esc(c.kd) + '</small>' : ''}<br><small class="mu">${c.sl ? (c.sl == PJ.u ? 'milik ' + esc(c.sl) : '<span class="or">sekarang milik ' + esc(c.sl) + '</span>') : 'belum ada penanggung jawab'}${c.lat == null ? ' · belum ada titik GPS' : ''}${c.ad ? ' · ' + esc(c.ad) : ''}</small></span></label>`).join('') || '<p class="mu" style="padding:12px">Tidak ada outlet yang cocok.</p>'}</div>
<div class="row"><span>Salesman <b>${esc(PJ.u)}</b>: ${PJ.sel.size} outlet</span><small>${add.length ? '<span class="gr">+' + add.length + ' ditambah</span>' : ''}${mv.length ? ' <span class="or">(' + mv.length + ' pindah dari sales lain)</span>' : ''}${rem.length ? ' <span class="rd">−' + rem.length + ' dilepas</span>' : ''}</small></div>
<button class="pr" id="pjok" ${add.length || rem.length ? '' : 'disabled'}>Simpan perubahan</button><button class="gh" id="pjx">Tutup</button>`;
  { const l = $('#pjlist', m); if (l) l.scrollTop = sc; }
  $('#pju', m).onchange = (e) => { if ((add.length || rem.length) && !confirm('Perubahan untuk ' + PJ.u + ' belum disimpan. Pindah salesman dan buang perubahan?')) { e.target.value = PJ.u; return; } PJ.u = e.target.value; PJ.sel = new Set(S.c.filter((c) => !c.x && !c.tbl && c.sl == PJ.u).map((c) => c.id)); pjPaint(m); };
  $('#pjf', m).onchange = (e) => { PJ.f = e.target.value; pjPaint(m); };
  $('#pjq', m).oninput = (e) => { PJ.q = e.target.value; clearTimeout(pjPaint.t); pjPaint.t = setTimeout(() => { pjPaint(m); const i = $('#pjq', m); if (i) { i.focus(); i.setSelectionRange(i.value.length, i.value.length); } }, 250); };
  $$('[data-pj]', m).forEach((x) => (x.onchange = () => { if (x.checked) PJ.sel.add(x.dataset.pj); else PJ.sel.delete(x.dataset.pj); pjPaint(m); }));
  $('#pja', m).onclick = () => { L.forEach((c) => PJ.sel.add(c.id)); pjPaint(m); };
  $('#pjn', m).onclick = () => { L.forEach((c) => PJ.sel.delete(c.id)); pjPaint(m); };
  $('#pjx', m).onclick = () => m.close();
  $('#pjok', m).onclick = () => {
    if (mv.length && !confirm(mv.length + ' outlet saat ini milik salesman lain (' + [...new Set(mv.map((c) => c.sl))].join(', ') + ') dan akan dipindah ke ' + PJ.u + '. Lanjut?')) return;
    add.forEach((c) => emit('cu', { c: { id: c.id, sl: PJ.u } })); rem.forEach((c) => emit('cu', { c: { id: c.id, sl: '' } }));
    toast(PJ.u + ': ' + (add.length ? add.length + ' outlet ditambahkan' : '') + (add.length && rem.length ? ', ' : '') + (rem.length ? rem.length + ' outlet dilepas' : ''), 4000);
    if (typeof JW != 'undefined') JW.wk = null; pjPaint(m); R();
  };
}
