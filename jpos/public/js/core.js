'use strict';
// kompatibilitas browser lama (Safari < 16, Firefox < 100)
if (typeof AbortSignal != 'undefined' && !AbortSignal.timeout) AbortSignal.timeout = (ms) => { const c = new AbortController(); setTimeout(() => c.abort(), ms); return c.signal; };
/* ============ util ============ */
const $ = (s, r = document) => r.querySelector(s), $$ = (s, r = document) => [...r.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => (n < 0 ? '−' : '') + 'Rp' + Math.abs(Math.round(n || 0)).toLocaleString('id-ID');
const num = (v) => {
  let s = String(v).trim();
  // dukung format ribuan ala Indonesia ("1.000", "12.500.000") kalau user mengetik titik sebagai pemisah ribuan —
  // titik dianggap pemisah ribuan hanya kalau tiap kelompok setelahnya persis 3 digit (desimal asli, mis. "0.5", "12.34", tidak cocok pola ini jadi tetap dianggap desimal)
  if (/^-?\d{1,3}(\.\d{3})+$/.test(s)) s = s.replace(/\./g, '');
  const n = Math.round(parseFloat(s.replace(/[^\d.-]/g, '')));
  return isNaN(n) ? 0 : n;
};
const pad = (n) => String(n).padStart(2, '0');
const dstr = (t) => { const d = new Date(t); return pad(d.getDate()) + '/' + pad(d.getMonth() + 1) + '/' + d.getFullYear(); };
const hm = (t) => { const d = new Date(t); return pad(d.getHours()) + ':' + pad(d.getMinutes()); };
const tstr = (t) => dstr(t) + ' ' + hm(t);
const dkey = (t) => { const d = new Date(t); return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate()); };
const mkey = (t) => dkey(t).slice(0, 7);
const COL = ['#27407e', '#00c2a8', '#ff9f43', '#ff5d73', '#54a0ff', '#a29bfe', '#fdcb6e'];
const uid = () => Date.now().toString(36) + Math.random().toString(36).slice(2, 6);
const sha = async (s) => [...new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(s)))].map((b) => b.toString(16).padStart(2, '0')).join('');
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch (e) { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); return true; } catch (e) { return false; } },
  del(k) { try { localStorage.removeItem(k); } catch (e) { } },
};
function toast(m, ms = 2600) { const t = document.createElement('div'); t.className = 'ts'; t.textContent = m; document.body.appendChild(t); setTimeout(() => t.remove(), ms); }
function modal(html, cls = '') {
  const m = document.createElement('div'); m.className = 'md';
  m.innerHTML = `<div class="dg ${cls}">${html}</div>`;
  m.addEventListener('mousedown', (e) => { if (e.target === m) m.close(); });
  m.close = () => { m.remove(); if (m.onclose) m.onclose(); };
  document.body.appendChild(m); return m;
}
const haversine = (a, b, c, d) => { const r = Math.PI / 180, x = (c - a) * r, y = (d - b) * r, h = Math.sin(x / 2) ** 2 + Math.cos(a * r) * Math.cos(c * r) * Math.sin(y / 2) ** 2; return 12742000 * Math.asin(Math.sqrt(h)); };
const distStr = (m) => (m < 1000 ? Math.round(m) + ' m' : (m / 1000).toFixed(1) + ' km');

/* ============ akun ============ */
const AC = { 1101: 'Kas', 1102: 'Bank & QRIS', 1103: 'Piutang Usaha', 1104: 'Uang Muka Pembelian', 1201: 'Persediaan', 2101: 'Utang PPN', 2102: 'Utang Usaha', 2103: 'Utang Pinjaman', 4201: 'Pendapatan Lain-lain', 3101: 'Modal Pemilik', 3102: 'Prive', 4101: 'Penjualan', 4102: 'Diskon Penjualan', 5101: 'Harga Pokok Penjualan', 6101: 'Beban Gaji', 6102: 'Beban Sewa', 6103: 'Beban Listrik & Air', 6104: 'Beban Lain-lain', 6105: 'Selisih Stok', 6106: 'Beban Transport & BBM', 6107: 'Komisi Sales', 6108: 'Beban Pemasaran', 6109: 'Beban Pengiriman & Dropping', 6110: 'Beban Pajak & Perizinan', 6111: 'Beban Perawatan & Perbaikan', 6112: 'Beban Pemusnahan Barang', 1202: 'Persediaan Bad Stock' };
const EXPA = ['6101', '6102', '6103', '6104', '6106', '6107', '6108', '6109', '6110', '6111', '6112'];
const ROLE = { owner: 'Pemilik (Owner)', admin: 'Admin Toko', akuntan: 'Akuntan', kasir: 'Kasir', spg: 'SPG / SPB', sales: 'Sales', kanvas: 'Sales Kanvas', dropping: 'Tim Dropping', barista: 'Barista', pelayan: 'Pelayan' };
const MGR = (r) => r == 'owner' || r == 'admin' || r == 'akuntan';
// Hak akses = (fitur peran) ∩ (fitur paket toko). Paket diatur Head Admin, matrix peran diatur Owner. Server memakai aturan yang sama.
const ALWAYS = 'dash set';
const DEFPERM = {
  admin: 'dash pos his hisAll prod prodEdit outlet onl ana lap keu abs absAll chat retur set beli tgt tgtAll tgtSet shiftSet kiosMap dnet kanvas gps meja',
  akuntan: 'dash his hisAll ana lap keu jur abs absAll chat set kas tgt tgtAll kiosMap',
  kasir: 'dash pos his prod abs chat set tgt kiosMap',
  sales: 'dash pos his prod outlet ana abs chat set cek retur tgt kiosMap',
  dropping: 'dash kirim cek terima abs chat set retur kiosMap',
  spg: 'dash pos his prod abs chat set tgt kiosMap',
  kanvas: 'dash pos his prod outlet ana abs chat set cek retur terima tgt kiosMap kanvas',
  // peran usaha coffee shop / resto (butuh "Jenis usaha: Coffee Shop" saat daftar toko — lihat S.set.biz)
  barista: 'dash pos his prod abs chat set onl tgt meja',
  pelayan: 'dash pos his meja abs chat set onl tgt',
};
const PKGHI = 'dash pos his hisAll prod prodEdit outlet abs absAll chat set usr retur lap keu kas beli xls onl backup perm ana jur kirim cek terima anti aud tgt tgtAll tgtSet shiftSet kiosMap dnet kanvas gaji gps meja tg';
// fitur baru per versi ikut aktif pada hak akses yang sudah disesuaikan sebelumnya (server memakai aturan yang sama)
const NEWR = [[25, { admin: 'tgt tgtAll tgtSet', akuntan: 'tgt tgtAll', kasir: 'tgt', sales: 'tgt' }], [30, { admin: 'shiftSet' }], [31, { admin: 'kiosMap', sales: 'kiosMap' }], [32, { admin: 'dnet' }], [37, { admin: 'kanvas' }], [39, { admin: 'gps' }], [40, { admin: 'dnet' }], [41, { akuntan: 'kiosMap', kasir: 'prod kiosMap', sales: 'prod', dropping: 'kiosMap', spg: 'kiosMap', kanvas: 'prod' }], [89, { admin: 'meja' }]];
const pmRole = (ov, r) => (typeof ov[r] == 'string' ? ov[r] + ' ' + NEWR.filter(([v]) => !(ov._v >= v)).map(([, m]) => m[r] || '').join(' ') : DEFPERM[r] || '');
const FEAT = {
  dash: 'Beranda', pos: 'Kasir / Order', his: 'Riwayat transaksi', hisAll: 'Lihat transaksi semua orang', prod: 'Lihat produk & stok', prodEdit: 'Ubah produk & stok', outlet: 'Outlet / pelanggan',
  onl: 'Pesanan Meja (QR)', ana: 'Analisa', lap: 'Laporan', keu: 'Keuangan & utang piutang', jur: 'Jurnal & biaya', abs: 'Absensi sendiri', absAll: 'Lihat absensi semua', chat: 'Chat', usr: 'Kelola pengguna',
  retur: 'Retur barang', backup: 'Backup & restore', set: 'Pengaturan', beli: 'Pembelian ke supplier', xls: 'Import / export Excel', kas: 'Buku kas', perm: 'Atur hak akses (owner)',
  kirim: 'Pengantaran / dropping', cek: 'Check-in / out outlet', terima: 'Terima pembayaran di lapangan', tgt: 'Target & insentif (milik sendiri)', tgtAll: 'Lihat target & insentif semua karyawan', tgtSet: 'Atur target, insentif & kalender kerja', shiftSet: 'Atur shift kasir & jadwal karyawan', kiosMap: 'Peta kios terdaftar (tawarkan produk)', dnet: 'Jaringan mitra: stok & SKU toko mitra', gaji: 'Gaji, lembur & izin jam kerja', gps: 'Pantau GPS tim lapangan (langsung)', kanvas: 'Sales kanvas: muat, jual dari mobil & balik barang', anti: 'Absensi anti-curang (selfie & jam server)', aud: 'Audit lapangan', meja: 'Meja & QR pesan sendiri (coffee shop)', tg: 'Notifikasi laporan via Telegram',
};
const FEATMEMO = {};
function featSet(r) {
  const k = r + '|' + ((S && S.pf) || '') + '|' + JSON.stringify((S && S.pm) || {}); if (FEATMEMO[k]) return FEATMEMO[k];
  const pf = new Set(((S && S.pf) || PKGHI).split(' ').concat(ALWAYS.split(' ')).filter(Boolean)); let rf;
  if (r == 'owner') rf = [...pf]; else { const ov = (S && S.pm) || {}; rf = pmRole(ov, r).split(' ').filter((f) => pf.has(f)); }
  return (FEATMEMO[k] = new Set(rf));
}
// fitur yang disembunyikan total sesuai jenis usaha toko (S.set.biz) — berlaku untuk semua peran termasuk owner,
// supaya toko retail tidak melihat menu coffee shop dan sebaliknya, apa pun hak akses yang diberikan.
// Toko lama (dibuat sebelum fitur jenis usaha ada) tidak punya S.set.biz tersimpan — dianggap 'retail' (bawaan),
// bukan dibiarkan tanpa filter, supaya menu coffee shop/meja tetap tersembunyi di toko retail lama.
const BIZHIDE = { cafe: new Set('outlet cek terima kirim kiosMap dnet kanvas gps ana'.split(' ')), retail: new Set(['meja', 'onl']) }; // J-POS retail/trader/distributor: Pesanan Meja (QR) tidak dipakai
const can = (f, r) => { const bh = S && S.set && BIZHIDE[S.set.biz || 'retail']; if (bh && bh.has(f)) return false; return featSet(r || (U && U.r)).has(f); };
// peran karyawan "lapangan" (selain admin/akuntan) yang relevan per jenis bisnis — retail/grosir/distributor pakai sales/kanvas/dropping,
// coffee shop/resto pakai barista/pelayan (sales keliling & kanvas/dropping tidak relevan untuk resto, fiturnya juga disembunyikan oleh BIZHIDE)
const BIZROLES = { cafe: ['kasir', 'spg', 'barista', 'pelayan'], retail: ['kasir', 'spg', 'sales', 'kanvas', 'dropping'] };
const lowRoles = () => BIZROLES[(S && S.set && S.set.biz) || 'retail'] || BIZROLES.retail;
const pkgHas = (f) => new Set(((S && S.pf) || PKGHI).split(' ')).has(f);
// Masa aktif toko (trial / langganan) — dicek juga saat offline dari data terakhir server.
const isExp = () => !!(S && S.exp && Date.now() > S.exp);
// sisa hari dihitung per HARI KALENDER (bukan pembulatan jam) supaya turun tepat tiap pergantian hari
const sodC = (t) => { const d = new Date(t); return new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); };
const calDays = (exp) => (exp ? Math.round((sodC(exp) - sodC(Date.now())) / 864e5) : null);
const daysLeft = () => (S && S.exp ? calDays(S.exp) : null);

/* ============ state toko ============ */
let AP = '', SID = null, S = null, U = null, V = 'dash';
const REG = () => LS.get('jpos:reg', []);
const setReg = (id, n, demo) => { const r = REG().filter((x) => x.id != id); r.push({ id, n, demo: !!demo }); LS.set('jpos:reg', r); };
const TK = () => LS.get('jpos:tk:' + SID, '');
function newStore(id, name, email, srv) {
  return { v4: 1, exp: 0, plan: '', id, name, email: email || '', srv: !!srv, set: { ppn: 11, tempo: 30, addr: '', tel: '', jin: '08:00', od: false }, logo: '', p: [], c: [], sales: [], j: [], ap: [], att: [], users: [], done: {}, pend: {}, eq: [], cq: [], cs: {}, ec: 0, seq: 1, dv: Math.random().toString(36).slice(2, 5), hold: [], staff: [], sup: [], po: [], kn: [], tgt: [], ses: [], pst: [] };
}
let saveT = null;
function save() { if (!S) return; clearTimeout(saveT); saveT = setTimeout(flushSave, 400); }
// penyimpanan penuh (mis. lama offline dengan banyak foto): buang foto bukti yang SUDAH terkirim ke server, lalu simpan ulang — data & antrian belum terkirim tidak pernah dibuang
function slimStore() {
  const q = new Set((S.eq || []).map((e) => e.no)), keep = (no) => q.has(no); let n = 0;
  (S.att || []).forEach((a) => { if (a.ph && !keep(a.no)) { delete a.ph; n++; } });
  (S.sales || []).forEach((x) => { if (x.dl) x.dl.log.forEach((l) => { if (l.ph && !keep(x.no)) { delete l.ph; n++; } }); });
  (S.rtr || []).forEach((r) => { if ((r.ph || r.sig) && !keep(r.no)) { delete r.ph; delete r.sig; n++; } });
  (S.c || []).forEach((c) => { if (c.img && c.img.length > 30000) { delete c.img; n++; } });
  return n;
}
function flushSave() { clearTimeout(saveT); saveT = null; if (S && !LS.set('jpos:s:' + SID, S) && !(slimStore() && LS.set('jpos:s:' + SID, S)) && !flushSave.w) { flushSave.w = 1; toast('Penyimpanan perangkat penuh! Ekspor backup lalu kosongkan data lama.', 7000); } }
addEventListener('pagehide', flushSave); document.addEventListener('visibilitychange', () => { if (document.hidden) flushSave(); });
function loadStore(id) { const s = LS.get('jpos:s:' + id, null); if (!s) return false; SID = id; S = s; for (const k of ['p', 'c', 'sales', 'j', 'ap', 'att', 'users', 'eq', 'cq', 'hold', 'staff', 'sup', 'po', 'kn', 'rtr', 'bst', 'tgt', 'ses', 'tsk', 'kv', 'kvq', 'creq', 'pst']) S[k] = S[k] || []; S.done = S.done || {}; S.pend = S.pend || {}; S.cs = S.cs || {}; S.set = Object.assign({ ppn: 11, tempo: 30, jin: '08:00' }, S.set || {});
  { const old = Date.now() - 14 * 864e5; S.att.forEach((a) => { if (a.ph && a.t < old) delete a.ph; }); S.sales.forEach((x) => { if (x.dl) x.dl.log.forEach((l) => { if (l.ph && l.t < old) delete l.ph; }); }); } // foto bukti lama dibuang agar penyimpanan HP tidak penuh
  if (!S.v4) { const o = S.users.find((u) => u.r == 'admin'); if (o && !S.users.some((u) => u.r == 'owner')) o.r = 'owner'; S.v4 = 1; }
  S.c.forEach((c) => { if (c.lat == null || c.lng == null || (Math.abs(c.lat) < 0.01 && Math.abs(c.lng) < 0.01)) { c.lat = null; c.lng = null; } }); kdFill(); return true; }

/* ============ akuntansi (hasil putar ulang kejadian) ============ */
const prod = (id) => S.p.find((x) => x.id == id);
/* kode otomatis: outlet OT-0001, item BRG-0001 */
function nextKd(pre, arr) { let mx = 0; for (const x of arr) { const m = String(x.kd || '').match(/^([A-Z]+)-(\d+)$/); if (m && m[1] == pre) mx = Math.max(mx, +m[2]); } return pre + '-' + String(mx + 1).padStart(4, '0'); }
const kdOk = (v, arr, self) => /^[A-Za-z0-9-]{2,20}$/.test(String(v || '')) && !arr.some((x) => x !== self && String(x.kd || '').toUpperCase() == String(v).toUpperCase());
function kdFill() { for (const [arr, pre] of [[S.p, 'BRG'], [S.c, 'OT']]) for (const x of arr) if (!x.kd) x.kd = nextKd(pre, arr); }
const cust = (id) => S.c.find((x) => x.id == id);
const payAcc = (m) => (m == 'Tunai' ? '1101' : '1102');
// pemberitahuan penting untuk dashboard semua karyawan & pemilik (berubah → langsung terlihat semua orang via sinkron)
function notif(e, kind, msg) { (S.notif = S.notif || []).unshift({ no: e.no, t: e.t, u: e.u, r: e.r, kind, msg: String(msg).slice(0, 200) }); if (S.notif.length > 300) S.notif.length = 300; }
function jr(e, d, l) {
  l = l.filter((x) => x[1] || x[2]);
  const dr = l.reduce((a, x) => a + x[1], 0), cr = l.reduce((a, x) => a + x[2], 0);
  if (Math.abs(dr - cr) > 1) { console.error('Jurnal tidak seimbang', e.no, d, dr, cr); return; }
  if (l.length) S.j.push({ id: S.j.length + 1, t: e.t, d, l, k: e.k, sr: e.no, u: e.u });
}
const cfac = (s) => String(s || '').split('+').reduce((a, x) => { const v = parseFloat(x.replace(',', '.')); return a * (isNaN(v) || v <= 0 ? 1 : 1 - Math.min(v, 100) / 100); }, 1);
const tierOf = (p, q) => (p.tiers || []).filter((t) => q >= t.min).sort((a, b) => b.min - a.min)[0];
const sOut = (s) => (s.pay == 'Piutang' ? Math.max(0, s.tot - (s.rtot || 0) - (s.pa || 0)) : 0);
const outOf = (cid) => S.sales.filter((s) => s.cu == cid).reduce((a, s) => a + sOut(s), 0);
const overdue = (cid) => S.sales.filter((s) => s.cu == cid && sOut(s) > 0 && s.due < Date.now()).reduce((a, s) => a + sOut(s), 0);
const apOut = (a) => Math.max(0, a.amt - (a.pa || 0));

const Ap = {
  sale(e) {
    if (S.sales.some((x) => x.no == e.no)) return;
    let paid = e.pay == 'Piutang' ? Math.min(e.dpay || 0, e.tot) : e.tot;
    const ar = e.tot - paid;
    S.sales.push({ ...e, pa: paid });
    for (const i of e.L) {
      const p = prod(i.id), hasRcp = p && Array.isArray(p.rcp) && p.rcp.length;
      // menu dengan resep: stoknya sendiri tidak dilacak manual lagi (otomatis dari bahan baku — lihat pStock()), jadi p.st tidak dikurangi di sini
      if (p && !hasRcp) p.st -= i.q;
      if (e.r == 'kanvas') vanAdd(e.u, i.id, -i.q);
      // resep bahan baku (coffee shop): tiap menu terjual otomatis memotong stok bahan bakunya sesuai takaran
      if (hasRcp) for (const r of p.rcp) { const bk = prod(r.id); if (bk) bk.st -= r.q * i.q; }
    }
    jr(e, 'Penjualan ' + e.no + ' (' + e.pay + ')', [[payAcc(e.pay == 'Piutang' ? e.dpm || 'Tunai' : e.pay), paid, 0], ['1103', ar, 0], ['4102', e.disc, 0], ['4101', 0, e.sub], ['2101', 0, e.tax]]);
    jr(e, 'HPP ' + e.no, [['5101', e.hpp, 0], ['1201', 0, e.hpp]]);
    (S.pend[e.no] || []).forEach((x) => { delete S.done[x.no]; apply(x); S.done[x.no] = 1; }); delete S.pend[e.no];
  },
  pay(e) {
    const s = S.sales.find((x) => x.no == e.sale);
    if (!s) { (S.pend[e.sale] = S.pend[e.sale] || []).push(e); return; }
    const amt = Math.min(e.amt, sOut(s)); if (amt <= 0) return;
    s.pa = (s.pa || 0) + amt; (s.pays = s.pays || []).push({ t: e.t, amt, m: e.m || 'Tunai', u: e.u });
    jr(e, 'Pelunasan ' + s.no + (s.cn ? ' · ' + s.cn : ''), [[payAcc(e.m || 'Tunai'), amt, 0], ['1103', 0, amt]]);
  },
  retur(e) {
    const s = S.sales.find((x) => x.no == e.sale);
    if (!s) { (S.pend[e.sale] = S.pend[e.sale] || []).push(e); return; }
    const net0 = s.L.reduce((a, i) => a + i.p * i.q - i.dd, 0), cdA = s.cdA || 0;
    let g = 0, dd = 0, hc = 0; const rl = [];
    for (const r of e.L) {
      const i = s.L.find((x) => x.id == r.id); if (!i) continue;
      const q = Math.min(r.q, i.q - (i.rq || 0)); if (q <= 0) continue;
      g += i.p * q; dd += Math.round(i.dd * q / i.q); hc += i.hc * q; i.rq = (i.rq || 0) + q; rl.push({ id: i.id, n: i.n, q, p: i.p });
      const p = prod(i.id); if (p) { if (e.bad) { p.bad = (p.bad || 0) + q; p.bv = (p.bv || 0) + i.hc * q; } else { p.st += q; if (e.r == 'kanvas') vanAdd(e.u, i.id, q); } } // expired / rusak → bad stock, bukan stok layak jual
    }
    if (!g) return;
    const lnet = g - dd, cs = net0 ? Math.round(cdA * lnet / net0) : 0, tr = net0 - cdA ? Math.round(s.tax * (lnet - cs) / (net0 - cdA)) : 0;
    const discr = dd + cs, tot = g - discr + tr, before = s.rtot || 0;
    s.rtot = before + tot; s.rn = (s.rn || 0) + (g - discr);
    let ar = 0;
    if (s.pay == 'Piutang') ar = Math.min(tot, Math.max(0, s.tot - before - (s.pa || 0)));
    const cash = tot - ar, acc = payAcc(s.pay == 'Piutang' ? e.m || 'Tunai' : s.pay);
    jr(e, 'Retur ' + s.no, [['4101', g, 0], ['2101', tr, 0], ['4102', 0, discr], ['1103', 0, ar], [acc, 0, cash]]);
    jr(e, (e.bad ? 'Retur bad stock ' : 'HPP retur ') + s.no, [[e.bad ? '1202' : '1201', hc, 0], ['5101', 0, hc]]);
    (S.rtr = S.rtr || []).push({ no: e.no, t: e.t, u: e.u, sale: s.no, st: s.t, su: s.u, cu: s.cu, cn: s.cn, why: e.why || '', bad: !!e.bad, L: rl, val: tot, note: e.note || '', ph: e.ph, sig: e.sig, sn: e.sn, lat: e.lat, lng: e.lng, dist: e.dist, grp: e.grp || e.no });
  },
  // edit nota penjualan (piutang ataupun kes) — hanya pemilik, & hanya nota yang belum ada retur/pembayaran cicilan terpisah
  // (supaya tidak merusak jejak pelunasan/retur yang sudah terjadi). Jurnal lama TIDAK diubah/dihapus — dibalik via jurnal
  // koreksi baru lalu diposting ulang versi barunya, jadi jejak audit tetap lengkap & neraca tetap seimbang.
  saleEdit(e) {
    if (e.r != 'owner') return;
    const s = S.sales.find((x) => x.no == e.sale); if (!s) return;
    if ((s.rtot || 0) > 0 || (s.pays && s.pays.length)) { notif(e, 'nota', '❌ Edit nota ' + s.no + ' gagal — sudah ada retur/pembayaran cicilan tersendiri, tidak bisa diedit lagi.'); return; }
    const items = (e.items || []).filter((i) => i && prod(i.id) && +i.q > 0).slice(0, 200).map((i) => ({ id: i.id, q: Math.max(1, Math.round(+i.q) || 1), pp: i.free ? 0 : (+i.pp > 0 ? Math.round(+i.pp) : 0), ld: i.ld || '', free: !!i.free }));
    if (!items.length) return;
    const cid = e.cu !== undefined ? e.cu : s.cu, c = cid ? cust(cid) : null, pay = e.pay || s.pay;
    if (pay == 'Piutang' && (!c || c.term != 'kredit')) { notif(e, 'nota', '❌ Edit nota ' + s.no + ' gagal — outlet belum punya fasilitas kredit.'); return; }
    // balikkan stok/van versi lama dulu, supaya pengecekan stok versi baru akurat; batalkan semua jika stok ternyata tidak cukup
    const undo = [];
    for (const i of s.L) {
      const p = prod(i.id), hasRcp = p && Array.isArray(p.rcp) && p.rcp.length;
      if (p && !hasRcp) { p.st += i.q; undo.push(() => { p.st -= i.q; }); }
      if (s.r == 'kanvas') { vanAdd(s.u, i.id, i.q); undo.push(() => vanAdd(s.u, i.id, -i.q)); }
      if (hasRcp) for (const r of p.rcp) { const bk = prod(r.id); if (bk) { bk.st += r.q * i.q; undo.push(() => { bk.st -= r.q * i.q; }); } }
    }
    for (const i of items) {
      const p = prod(i.id);
      if (p.st < i.q || (s.r == 'kanvas' && vanQ(s.u, i.id) < i.q)) { undo.forEach((f) => f()); notif(e, 'nota', '❌ Edit nota ' + s.no + ' gagal — stok ' + p.n + ' tidak cukup.'); return; }
    }
    const r = calc(items, e.cd || '', e.cdRp || 0);
    // jurnal pembalik (koreksi) versi lama — jurnal asli tetap apa adanya demi jejak audit
    const oldPaid = s.pa || 0, oldAr = s.tot - oldPaid;
    jr(e, 'Koreksi (pembalik) ' + s.no, [[payAcc(s.pay == 'Piutang' ? s.dpm || 'Tunai' : s.pay), 0, oldPaid], ['1103', 0, oldAr], ['4102', 0, s.disc], ['4101', s.sub, 0], ['2101', s.tax, 0]]);
    jr(e, 'Koreksi HPP (pembalik) ' + s.no, [['5101', 0, s.hpp], ['1201', s.hpp, 0]]);
    // terapkan versi baru: kurangi stok lagi sesuai isi baru
    for (const i of items) {
      const p = prod(i.id), hasRcp = p && Array.isArray(p.rcp) && p.rcp.length;
      if (!hasRcp) p.st -= i.q;
      if (s.r == 'kanvas') vanAdd(s.u, i.id, -i.q);
      if (hasRcp) for (const rr of p.rcp) { const bk = prod(rr.id); if (bk) bk.st -= rr.q * i.q; }
    }
    const newPaid = pay == 'Piutang' ? Math.min(Math.max(0, +e.dpay || 0), r.tot) : r.tot;
    Object.assign(s, { L: r.lines, sub: r.sub, ldt: r.ldt, disc: r.disc, cdA: r.cdA, cd: e.cd || '', cdRp: r.cdFlat || 0, tax: r.tax, hpp: r.hpp, tot: r.tot, pay, cu: cid || '', cn: c ? c.n : '', dpay: newPaid, dpm: e.dpm || s.dpm || 'Tunai', due: pay == 'Piutang' ? s.t + ((c && c.tempo) || S.set.tempo || 30) * 864e5 : 0, note: e.note != null ? String(e.note).slice(0, 300) : s.note, pa: newPaid, edited: (s.edited || 0) + 1, editU: e.u, editT: e.t });
    jr(e, 'Penjualan (diedit) ' + s.no, [[payAcc(pay == 'Piutang' ? (e.dpm || 'Tunai') : pay), newPaid, 0], ['1103', r.tot - newPaid, 0], ['4102', r.disc, 0], ['4101', 0, r.sub], ['2101', 0, r.tax]]);
    jr(e, 'HPP (diedit) ' + s.no, [['5101', r.hpp, 0], ['1201', 0, r.hpp]]);
    notif(e, 'nota', '✏️ Nota ' + s.no + ' diedit oleh pemilik (' + e.u + ') — total jadi ' + rp(s.tot));
  },
  // hapus nota penjualan (piutang ataupun kes) — hanya pemilik, & hanya nota yang belum ada retur/pembayaran cicilan terpisah.
  // Stok (gudang/van/bahan baku) dikembalikan seperti semula, jurnal asli dibalik via jurnal koreksi (TIDAK dihapus, demi jejak
  // audit & neraca tetap seimbang), baru nota-nya sendiri dibuang dari daftar — otomatis hilang dari semua laporan & stok ter-update.
  saleDelete(e) {
    if (e.r != 'owner') return;
    const i = S.sales.findIndex((x) => x.no == e.sale); if (i < 0) return;
    const s = S.sales[i];
    if ((s.rtot || 0) > 0 || (s.pays && s.pays.length)) { notif(e, 'nota', '❌ Hapus nota ' + s.no + ' gagal — sudah ada retur/pembayaran cicilan tersendiri, tidak bisa dihapus.'); return; }
    for (const li of s.L) {
      const p = prod(li.id), hasRcp = p && Array.isArray(p.rcp) && p.rcp.length;
      if (p && !hasRcp) p.st += li.q;
      if (s.r == 'kanvas') vanAdd(s.u, li.id, li.q);
      if (hasRcp) for (const r of p.rcp) { const bk = prod(r.id); if (bk) bk.st += r.q * li.q; }
    }
    const oldPaid = s.pa || 0, oldAr = s.tot - oldPaid;
    jr(e, 'Hapus nota ' + s.no, [[payAcc(s.pay == 'Piutang' ? s.dpm || 'Tunai' : s.pay), 0, oldPaid], ['1103', 0, oldAr], ['4102', 0, s.disc], ['4101', s.sub, 0], ['2101', s.tax, 0]]);
    jr(e, 'Hapus HPP ' + s.no, [['5101', 0, s.hpp], ['1201', s.hpp, 0]]);
    S.sales.splice(i, 1);
    notif(e, 'nota', '🗑️ Nota ' + s.no + ' dihapus oleh pemilik (' + e.u + ') — stok & laporan otomatis disesuaikan.');
  },
  stk(e) {
    // keputusan pemilik atas restok admin yang tertahan menunggu persetujuan (lihat di bawah) — kind 'stk' dipakai ulang,
    // bukan kind baru, supaya tidak perlu ubah aturan server untuk tenant lain
    if (e.decide) {
      const i = (S.pst || []).findIndex((x) => x.no == e.ref); if (i < 0) return;
      const pd = S.pst[i]; S.pst.splice(i, 1);
      if (e.decide == 'reject') { notif(e, 'harga', '❌ Restok ' + pd.pn + ' ×' + pd.qty + ' (harga ' + rp(pd.cost) + ') ditolak pemilik — stok TIDAK bertambah.'); return; }
      const p2 = prod(pd.p); if (!p2) return;
      const v2 = Math.round(pd.qty * pd.cost), base2 = Math.max(p2.st, 0);
      p2.co = pd.avg == 'new' ? Math.round(pd.cost) : Math.round((base2 * p2.co + v2) / (base2 + pd.qty)); p2.st += pd.qty;
      if (pd.cr) S.ap.push({ id: pd.no, t: e.t, sup: pd.sup || '-', d: 'Restok ' + p2.n + ' ×' + pd.qty, amt: v2, pa: 0, due: e.t + (pd.tempo || 30) * 864e5 });
      jr(e, 'Restok ' + p2.n + ' ×' + pd.qty + (pd.sup ? ' · ' + pd.sup : '') + (pd.ship ? ' · termasuk ongkir ' + rp(pd.ship) : '') + ' (disetujui pemilik, diajukan ' + pd.u + ')', [['1201', v2, 0], [pd.cr ? '2102' : payAcc(pd.m || 'Tunai'), 0, v2]]);
      return;
    }
    const p = prod(e.p); if (!p || !(e.qty > 0)) return;
    // admin (bukan owner) menaikkan harga beli di atas HPP rata-rata sekarang → tahan dulu (stok & HPP BELUM berubah),
    // menunggu pemilik menyetujui dari daftar "Restok menunggu persetujuan"
    if (e.r && e.r != 'owner' && p.co > 0 && e.cost > p.co) {
      (S.pst = S.pst || []).push({ no: e.no, t: e.t, u: e.u, p: e.p, pn: p.n, qty: e.qty, cost: e.cost, ship: e.ship || 0, cr: e.cr, m: e.m, sup: e.sup, tempo: e.tempo, avg: e.avg, oldCo: p.co });
      notif(e, 'harga', '⏳ Restok ' + p.n + ' ×' + e.qty + ' oleh ' + e.u + ' menunggu persetujuan pemilik (harga naik dari ' + rp(p.co) + ' jadi ' + rp(e.cost) + (e.ship ? ', termasuk ongkir ' + rp(e.ship) : '') + ')');
      return;
    }
    const v = Math.round(e.qty * e.cost), base = Math.max(p.st, 0);
    p.co = e.avg == 'new' ? Math.round(e.cost) : Math.round((base * p.co + v) / (base + e.qty)); p.st += e.qty;
    if (e.cr) S.ap.push({ id: e.no, t: e.t, sup: e.sup || '-', d: 'Restok ' + p.n + ' ×' + e.qty, amt: v, pa: 0, due: e.t + (e.tempo || 30) * 864e5 });
    jr(e, 'Restok ' + p.n + ' ×' + e.qty + (e.sup ? ' · ' + e.sup : '') + (e.ship ? ' · termasuk ongkir ' + rp(e.ship) : ''), [['1201', v, 0], [e.cr ? '2102' : payAcc(e.m || 'Tunai'), 0, v]]);
  },
  apay(e) {
    const a = S.ap.find((x) => x.id == e.ap); if (!a) return;
    const amt = Math.min(e.amt, apOut(a)); if (amt <= 0) return;
    a.pa = (a.pa || 0) + amt;
    (a.ph = a.ph || []).push({ no: e.no, t: e.t, u: e.u, amt, m: e.m || 'Tunai' }); // riwayat pembayaran utang (tampil di Pembelian & Keuangan)
    jr(e, 'Bayar utang ' + a.sup + (a.d ? ' · ' + a.d : ''), [['2102', amt, 0], [payAcc(e.m || 'Tunai'), 0, amt]]);
  },
  opn(e) {
    const p = prod(e.p); if (!p || !e.delta) return;
    p.st += e.delta; const v = Math.abs(Math.round(e.delta * p.co)), why = String(e.why || '').slice(0, 80);
    jr(e, 'Opname ' + p.n + ' (' + (e.delta > 0 ? '+' : '') + e.delta + ')' + (why ? ' · ' + why : ''), e.delta < 0 ? [['6105', v, 0], ['1201', 0, v]] : [['1201', v, 0], ['6105', 0, v]]);
    (S.opn = S.opn || []).push({ no: e.no, t: e.t, u: e.u, id: p.id, n: p.n, delta: e.delta, v, why });
    if (S.opn.length > 2000) S.opn = S.opn.slice(-2000);
    if (v >= 50000 || Math.abs(e.delta) >= 10) notif(e, 'stok', (e.delta < 0 ? '📤 Stok keluar' : '📥 Stok masuk (opname)') + ' ' + p.n + ' ' + (e.delta > 0 ? '+' : '') + e.delta + ' (' + rp(v) + ')' + (why ? ' · ' + why : '') + ' oleh ' + e.u);
  },
  exp(e) { if (!AC[e.a] || !(e.amt > 0)) return; jr(e, e.d || AC[e.a], [[e.a, e.amt, 0], [payAcc(e.m || 'Tunai'), 0, e.amt]]); },
  cap(e) {
    if (!(e.amt > 0)) return;
    if (e.t2 == 'prive') jr(e, e.d || 'Prive', [['3102', e.amt, 0], [payAcc(e.m || 'Tunai'), 0, e.amt]]);
    else jr(e, e.d || 'Setoran modal', [[payAcc(e.m || 'Tunai'), e.amt, 0], ['3101', 0, e.amt]]);
  },
  jm(e) { if (!Array.isArray(e.l) || !e.l.every((x) => AC[x[0]])) return; jr(e, e.d || 'Jurnal manual', e.l.map((x) => [String(x[0]), Math.abs(+x[1] || 0), Math.abs(+x[2] || 0)])); },
  // reset buku akuntansi & kas (tutup buku): jurnal, buku kas, laba rugi, neraca, piutang & utang usaha dinolkan ulang.
  // produk, stok fisik, pelanggan/outlet, dan histori NOTA PENJUALAN tidak dihapus — hanya status pelunasannya ditandai lunas (bukan nilainya diubah),
  // supaya nota lama tetap bisa dilihat/dicetak apa adanya. Nilai persediaan fisik yang masih ada diposting ulang sebagai saldo awal modal
  // supaya neraca tetap mencerminkan kenyataan (stok tidak ikut hilang, cuma pembukuannya yang dimulai ulang).
  rst(e) {
    for (const s of S.sales) { const out = sOut(s); if (out > 0) { s.pa = (s.pa || 0) + out; (s.pays = s.pays || []).push({ t: e.t, amt: out, m: 'Reset buku', u: e.u }); } }
    S.j = []; S.ap = [];
    const invVal = stockValue(), badVal = badValue(), open = [];
    if (invVal > 0) open.push(['1201', invVal, 0]); if (badVal > 0) open.push(['1202', badVal, 0]);
    { const dpv = (S.po || []).reduce((a, x) => a + Math.max(0, x.dpBal || 0), 0); if (dpv > 0) open.push(['1104', dpv, 0]); }
    if (open.length) { const eq = open.reduce((a, x) => a + x[1], 0); S.j.push({ id: S.j.length + 1, t: e.t, d: 'Saldo awal persediaan (reset buku)', l: [...open, ['3101', 0, eq]], k: e.k, sr: e.no, u: e.u }); }
    notif(e, 'reset', '🔄 Reset buku akuntansi & kas oleh ' + e.u + ' — jurnal, kas/bank, piutang & utang usaha dinolkan ulang. Produk, stok & histori nota tetap ada.');
    S.lastRst = e.t;
  },
  // reset TOTAL data operasional (lebih dalam dari reset buku): stok fisik semua produk dinolkan, dan seluruh histori transaksi
  // (penjualan, retur, jurnal, kas, piutang/utang, PO/restok, mutasi kanvas, notifikasi) dihapus bersih — toko mulai dari nol.
  // Produk (nama/harga), pelanggan/outlet, pengguna/karyawan, pemasok, target, dan pengaturan toko TIDAK dihapus — supaya tidak perlu setup ulang dari awal.
  // Hanya pemilik (sudah diverifikasi PIN di sisi UI sebelum kejadian ini dikirim) yang boleh melakukan ini.
  rstAll(e) {
    S.sales = []; S.rtr = []; S.j = []; S.ap = []; S.kn = []; S.po = []; S.bst = []; S.kv = []; S.kvq = []; S.notif = []; S.pend = {}; S.van = {};
    for (const p of S.p) { p.st = 0; p.bad = 0; p.bv = 0; }
    S.lastRst = e.t; S.lastRstAll = e.t;
    notif(e, 'reset', '🧹 RESET TOTAL DATA oleh ' + e.u + ' — stok, penjualan, retur, piutang/utang, jurnal, kas & mutasi kanvas semua dimulai dari nol. Produk, pelanggan & pengguna tetap ada.');
  },
  // reset data PILIHAN (owner memilih bagian mana yang dinolkan): akun | stok | piutang | utang | penjualan | po | kanvas.
  // Bagian yang tidak dipilih tidak disentuh. Urutan: transaksi dulu, baru stok, terakhir jurnal (agar saldo awal persediaan memakai stok terbaru).
  rstSel(e) {
    const OK = ['akun', 'stok', 'piutang', 'utang', 'penjualan', 'po', 'kanvas'], P = new Set((Array.isArray(e.parts) ? e.parts : []).filter((x) => OK.includes(x)));
    if (!P.size) return;
    if (P.has('penjualan')) { S.sales = []; S.rtr = []; }
    else if (P.has('piutang')) for (const s of S.sales) { const out = sOut(s); if (out > 0) { s.pa = (s.pa || 0) + out; (s.pays = s.pays || []).push({ t: e.t, amt: out, m: 'Reset piutang', u: e.u }); } }
    if (P.has('utang')) S.ap = [];
    if (P.has('po')) S.po = [];
    if (P.has('kanvas')) { S.kv = []; S.kvq = []; S.van = {}; }
    if (P.has('stok')) { for (const p of S.p) { p.st = 0; p.bad = 0; p.bv = 0; } S.bst = []; }
    if (P.has('akun')) {
      // jurnal & kas dimulai dari nol; stok, piutang & utang yang MASIH ADA (tidak ikut direset) dilaporkan sebagai saldo awal
      // supaya neraca tetap mencerminkan kenyataan; selisihnya masuk Modal Pemilik.
      S.j = []; S.kn = [];
      const invVal = stockValue(), badVal = badValue(), ar = e.rv >= 2 ? S.sales.reduce((a, x) => a + sOut(x), 0) : 0, ap = e.rv >= 2 ? S.ap.reduce((a, x) => a + apOut(x), 0) : 0, open = []; // rv>=2: piutang & utang ikut saldo awal (kejadian lama tanpa rv tetap diputar ulang seperti dulu agar semua perangkat sama)
      if (ar > 0) open.push(['1103', Math.round(ar), 0]); if (invVal > 0) open.push(['1201', Math.round(invVal), 0]); if (badVal > 0) open.push(['1202', Math.round(badVal), 0]);
      if (ap > 0) open.push(['2102', 0, Math.round(ap)]);
      if (e.rv >= 2 && !P.has('po')) { const dpv = (S.po || []).reduce((a, x) => a + Math.max(0, x.dpBal || 0), 0); if (dpv > 0) open.push(['1104', Math.round(dpv), 0]); }
      if (open.length) {
        const dr = open.reduce((a, x) => a + x[1], 0), cr = open.reduce((a, x) => a + x[2], 0), eq = dr - cr;
        open.push(eq >= 0 ? ['3101', 0, eq] : ['3101', -eq, 0]);
        S.j.push({ id: 1, t: e.t, d: 'Saldo awal (reset laporan akuntansi): persediaan, piutang & utang berjalan', l: open, k: e.k, sr: e.no, u: e.u });
      }
      S.lastRst = e.t;
    }
    S.lastRstSel = e.t;
    const NM = { akun: 'laporan akuntansi & kas', stok: 'stok', piutang: 'piutang', utang: 'utang', penjualan: 'histori penjualan & retur', po: 'PO/restok', kanvas: 'mutasi kanvas' };
    notif(e, 'reset', '🔄 Reset data oleh ' + e.u + ': ' + [...P].map((x) => NM[x]).join(', ') + ' dinolkan ulang.');
  },
  pu(e) {
    const q = e.p || {}; if (!/^[\w-]{1,40}$/.test(String(q.id))) return; let p = prod(q.id);
    const isNew = !p, prevPr = p ? p.pr : null;
    if (!p) {
      p = { id: q.id, n: '', c: 'Umum', pr: 0, co: 0, st: 0, sku: '', tiers: [], min: 10, ing: !!q.ing }; p.kd = kdOk(q.kd, S.p, p) ? String(q.kd).toUpperCase() : nextKd('BRG', S.p); S.p.push(p);
      const s0 = Math.max(0, Math.round(+q.s0 || 0)); p.co = Math.round(+q.co) || 0;
      if (s0 > 0) { p.st = s0; jr(e, 'Saldo awal persediaan ' + q.n, [['1201', s0 * p.co, 0], ['3101', 0, s0 * p.co]]); }
    } else if ('co' in q) p.co = Math.round(+q.co) || 0;
    for (const f of ['n', 'c', 'b', 'pr', 'sku', 'img', 'tiers', 'min', 'x', 'opr', 'u', 'on', 'sup', 'unit']) if (f in q) p[f] = q[f];
    // resep (bahan baku + takaran per 1 unit terjual) — hanya untuk menu (bukan bahan baku itu sendiri), dipakai Ap.sale memotong stok bahan baku otomatis
    if ('rcp' in q && !p.ing) p.rcp = (Array.isArray(q.rcp) ? q.rcp : []).filter((r) => r && prod(r.id) && +r.q > 0).slice(0, 20).map((r) => ({ id: r.id, q: +r.q }));
    if (isNew) notif(e, 'produk', '🆕 Produk baru "' + p.n + '" ditambahkan ' + e.u);
    else if ('pr' in q && prevPr != null && prevPr != p.pr) notif(e, 'harga', '💲 Harga ' + p.n + ' diubah ' + e.u + ': ' + rp(prevPr) + ' → ' + rp(p.pr));
  },
  cu(e) {
    const q = e.c || {}; if (!/^[\w-]{1,40}$/.test(String(q.id))) return; let c = cust(q.id);
    if (!c) { c = { id: q.id, n: '', ph: '', ad: '', lat: null, lng: null, term: 'cash', lim: 0, tempo: S.set.tempo || 30, sl: e.r == 'sales' ? e.u : '', note: '', t: e.t, by: e.u, tbl: !!q.tbl }; c.kd = kdOk(q.kd, S.c, c) ? String(q.kd).toUpperCase() : nextKd('OT', S.c); S.c.push(c); } // tbl = meja (coffee shop), bukan outlet/pelanggan sungguhan
    if ('lat' in q && q.lat != null && !(Math.abs(+q.lat) <= 90 && Math.abs(+q.lng) <= 180 && !(Math.abs(+q.lat) < 0.01 && Math.abs(+q.lng) < 0.01))) { q.lat = null; q.lng = null; } // titik 0,0 = GPS belum terkunci → abaikan
    if (c.lat == null || c.lng == null || (Math.abs(c.lat) < 0.01 && Math.abs(c.lng) < 0.01)) { c.lat = null; c.lng = null; } // titik tidak lengkap / 0,0 = belum punya titik
    const lock = c.lat != null && !MGR(e.r); // titik outlet yang sudah ada hanya bisa diubah owner/admin/akuntan
    for (const f of ['n', 'ph', 'ad', 'ch', 'xp', 'lat', 'lng', 'note']) { if ((f == 'lat' || f == 'lng') && lock) continue; if (f in q) c[f] = q[f]; }
    if (q.img && /^data:image\//.test(q.img)) c.img = q.img; // foto outlet dari kamera (ph = telepon)
    if (c.lat == null || c.lng == null) { c.lat = null; c.lng = null; } // titik outlet yang sudah ada hanya bisa diubah owner/admin/akuntan
    if (MGR(e.r) && 'sl' in q) c.sl = q.sl;
    if (e.r == 'owner') for (const f of ['term', 'lim', 'tempo', 'x']) if (f in q) c[f] = q[f]; // hanya pemilik yang mengatur kredit
  },
  // shift kasir: jadwal (shiftSet) & sesi buka / tutup kasir (closing)
  shs(e) { const x = e.x || {}; S.shs = { defs: (x.defs || []).filter((d) => d && /^[\w-]{1,20}$/.test(d.id) && /^\d\d:\d\d$/.test(d.s) && /^\d\d:\d\d$/.test(d.e)).slice(0, 12), as: x.as && typeof x.as == 'object' ? x.as : {}, req: x.req !== false, dt: (() => { const o = {}, D = x.dt && typeof x.dt == 'object' ? x.dt : {}; for (const u in D) { const m = {}; for (const k in D[u]) if (/^\d{4}-\d\d-\d\d$/.test(k) && /^([\w-]{1,20}|off)$/.test(String(D[u][k]))) m[k] = String(D[u][k]); o[u] = m; } return o; })(), tasks: (Array.isArray(x.tasks) ? x.tasks : []).filter((t) => t && /^[\w-]{1,20}$/.test(t.id) && t.n).slice(0, 20).map((t) => ({ id: t.id, n: String(t.n).slice(0, 80), ph: !!t.ph })), by: e.u, t: e.t }; },
  // sales kanvas: muat barang gudang → mobil, balik barang mobil → gudang (stok total tidak berubah)
  // permintaan muat / balik dari sales kanvas → menunggu persetujuan admin
  kvr(e) { S.kvq = S.kvq || []; if (e.op == 'tolak' || e.op == 'batal') { const q = S.kvq.find((x) => x.no == e.ref); if (q && q.st == 'tunggu') Object.assign(q, { st: e.op == 'tolak' ? 'ditolak' : 'batal', oleh: e.u, tt: e.t, why: e.why || '' }); return; } S.kvq.push({ no: e.no, t: e.t, u: e.u, op: e.op == 'balik' ? 'balik' : 'muat', L: (e.L || []).filter((i) => i.q > 0), note: e.note || '', st: 'tunggu' }); },
  kvl(e) { if (e.ref) { const q = (S.kvq || []).find((x) => x.no == e.ref); if (q) Object.assign(q, { st: 'ok', oleh: e.u, tt: e.t }); } const by = String(e.to || e.u); (S.kv = S.kv || []).push({ no: e.no, k: 'muat', t: e.t, u: by, oleh: e.u, L: (e.L || []).filter((i) => i.q > 0) }); for (const i of e.L || []) { const p = prod(i.id); if (!p || !(i.q > 0)) continue; const free = p.st - vanAll(i.id); vanAdd(by, i.id, Math.min(i.q, Math.max(0, free))); } },
  kvb(e) { if (e.ref) { const q = (S.kvq || []).find((x) => x.no == e.ref); if (q) Object.assign(q, { st: 'ok', oleh: e.u, tt: e.t }); } const by = String(e.to || e.u); const L = []; for (const i of e.L || []) { const q = Math.min(i.q, vanQ(by, i.id)); if (q > 0) { vanAdd(by, i.id, -q); L.push({ id: i.id, q }); } } (S.kv = S.kv || []).push({ no: e.no, k: 'balik', t: e.t, u: by, oleh: e.u, L, note: e.note || '' }); },
  // tugas harian SPG / SPB (centang + foto bukti)
  gji(e) {
    const G = (S.gj = S.gj || { cfg: {}, req: [], paid: {} }); G.req = G.req || []; G.paid = G.paid || {};
    if (e.op == 'cfg') { const c = e.cfg || {}, ct = c.telat && typeof c.telat == 'object' ? c.telat : {}; G.cfg = { lv: (Array.isArray(c.lv) ? c.lv : []).filter((l) => l && /^[\w-]{1,20}$/.test(l.id)).slice(0, 20).map((l) => ({ id: l.id, n: String(l.n || '').slice(0, 40), g: Math.max(0, +l.g || 0), ot: Math.max(0, +l.ot || 0) })), emp: c.emp && typeof c.emp == 'object' ? c.emp : {}, lock: c.lock !== false, since: /^\d{4}-\d\d-\d\d$/.test(c.since) ? c.since : (G.cfg && G.cfg.since) || dkey(e.t), hol: (Array.isArray(c.hol) ? c.hol : []).filter((d) => /^\d{4}-\d\d-\d\d$/.test(d)).slice(0, 400), telat: { on: !!ct.on, tol: Math.max(0, +ct.tol || 0) || 10, jam: Math.max(0.5, +ct.jam || 0) || 8 } }; return; }
    if (e.op == 'izin') { if (!/^\d{4}-\d\d-\d\d$/.test(e.d) || G.req.some((r) => r.u == e.u && r.d == e.d && r.st == 'tunggu')) return; G.req.push({ no: e.no, t: e.t, u: e.u, d: e.d, kind: e.kind == 'lembur' ? 'lembur' : 'luar', note: String(e.note || '').slice(0, 120), st: 'tunggu' }); if (G.req.length > 600) G.req = G.req.slice(-600); return; }
    if (e.op == 'ok' || e.op == 'tolak') { const r = G.req.find((x) => x.no == e.ref); if (r && r.st == 'tunggu') Object.assign(r, { st: e.op, oleh: e.u, tt: e.t, why: String(e.why || '').slice(0, 120), amt: e.op == 'ok' && e.amt != null ? Math.max(0, +e.amt || 0) : undefined }); return; }
    if (e.op == 'paid' && /^\d{4}-\d\d$/.test(e.m)) G.paid[String(e.u || '').toLowerCase() + '|' + e.m] = e.t;
  },
  tsk(e) { S.tsk = S.tsk || []; if (!/^\d{4}-\d\d-\d\d$/.test(e.d) || S.tsk.some((x) => x.u == e.u && x.d == e.d && x.id == e.id)) return; S.tsk.push({ no: e.no, u: e.u, t: e.t, d: e.d, id: String(e.id || ''), n: String(e.n || '').slice(0, 80), ph: e.ph }); },
  // paket bundling / bonus barang antar produk (diatur pemilik, dipakai cepat saat jual)
  // promo / paket bundling / bonus barang / trade promo: admin mengajukan (pending, butuh persetujuan pemilik), pemilik langsung aktif.
  // POS mendeteksi & menerapkan otomatis dari isi keranjang — tidak ada tombol manual lagi.
  bdl(e) {
    if (e.r != 'owner' && e.r != 'admin') return;
    S.bundle = S.bundle || [];
    if (e.op == 'del') { const b = S.bundle.find((x) => x.id == e.id); if (!b) return; if (e.r != 'owner' && !(e.r == 'admin' && b.st == 'pending' && b.by == e.u)) return; S.bundle = S.bundle.filter((x) => x.id != e.id); return; }
    if (e.op == 'approve' || e.op == 'reject') {
      if (e.r != 'owner') return; const b = S.bundle.find((x) => x.id == e.id); if (!b || b.st != 'pending') return;
      if (e.op == 'reject') { S.bundle = S.bundle.filter((x) => x.id != e.id); notif(e, 'promo', '❌ Promo "' + b.n + '" diajukan ' + b.by + ' ditolak pemilik'); return; }
      b.st = 'ok'; notif(e, 'promo', '✅ Promo "' + b.n + '" disetujui pemilik, sekarang aktif'); return;
    }
    const d = e.bundle || {}; if (!String(d.n || '').trim() || !Array.isArray(d.items) || !d.items.length) return;
    const items = d.items.filter((i) => i && prod(i.id)).slice(0, 10).map((i) => ({ id: i.id, q: Math.max(1, Math.round(+i.q) || 1) })); if (!items.length) return;
    const bonus = (Array.isArray(d.bonus) ? d.bonus : []).filter((i) => i && prod(i.id)).slice(0, 5).map((i) => ({ id: i.id, q: Math.max(1, Math.round(+i.q) || 1) }));
    const id = /^[\w-]{1,20}$/.test(d.id) ? d.id : 'bd' + uid().slice(0, 8), existing = S.bundle.find((x) => x.id == id);
    const b = { id, n: String(d.n).slice(0, 60), items, bonus, mode: d.mode == 'pct' ? 'pct' : 'rp', val: Math.max(0, Math.round(+d.val) || 0), on: d.on !== false, st: e.r == 'owner' ? 'ok' : 'pending', by: existing ? existing.by : e.u };
    if (S.bundle.length >= 60 && !existing) return;
    if (existing) Object.assign(existing, b); else S.bundle.push(b);
    if (e.r == 'owner') notif(e, 'promo', '🎁 Promo "' + b.n + '" dibuat/diubah pemilik, langsung aktif');
    else notif(e, 'promo', '⏳ ' + e.u + ' mengajukan promo "' + b.n + '" — menunggu persetujuan pemilik');
  },
  // pengajuan fasilitas kredit outlet oleh sales/kanvas ke pemilik (owner tetap bisa memberi kredit langsung lewat form outlet)
  cred(e) {
    if (!['owner', 'sales', 'kanvas'].includes(e.r)) return;
    S.creq = S.creq || [];
    if (e.op == 'approve' || e.op == 'reject') {
      if (e.r != 'owner') return; const q = S.creq.find((x) => x.id == e.id); if (!q || q.st != 'pending') return; const c = cust(q.cid);
      if (e.op == 'reject') { q.st = 'no'; q.oleh = e.u; q.tt = e.t; notif(e, 'kredit', '❌ Pengajuan kredit ' + (c ? c.n : q.cid) + ' dari ' + q.by + ' ditolak pemilik'); return; }
      q.st = 'ok'; q.oleh = e.u; q.tt = e.t; q.lim = Math.max(0, Math.round(+e.lim) || q.sugg || 0);
      if (c) { c.term = 'kredit'; c.lim = q.lim; c.tempo = Math.max(1, Math.round(+e.tempo) || c.tempo || S.set.tempo || 30); }
      notif(e, 'kredit', '✅ Kredit ' + (c ? c.n : q.cid) + ' disetujui pemilik, limit ' + rp(q.lim));
      return;
    }
    if (e.r != 'sales' && e.r != 'kanvas') return;
    const cid = e.cid, c = cid ? cust(cid) : null; if (!c) return;
    if (c.term == 'kredit') return; // sudah kredit, tidak perlu diajukan lagi
    if (S.creq.some((x) => x.cid == cid && x.st == 'pending')) return; // sudah ada pengajuan menunggu
    const id = 'cr' + uid().slice(0, 8);
    S.creq.push({ id, cid, by: e.u, t: e.t, sugg: Math.max(0, Math.round(+e.sugg) || 0), note: String(e.note || '').slice(0, 200), st: 'pending' });
    if (S.creq.length > 500) S.creq = S.creq.slice(-500);
    notif(e, 'kredit', '⏳ ' + e.u + ' mengajukan kredit outlet "' + c.n + '" — menunggu persetujuan pemilik');
  },
  shf(e) {
    S.ses = S.ses || [];
    if (e.op == 'open') { if (!S.ses.some((x) => x.no == e.no)) S.ses.push({ no: e.no, u: e.u, t: e.t, sh: e.sh || '', sn: e.sn || '', c0: Math.max(0, +e.c0 || 0) }); return; }
    if (e.op == 'close') { const x = S.ses.find((y) => y.no == e.ref) || S.ses.filter((y) => y.u == e.u && !y.tc).pop(); if (!x || x.tc) return; Object.assign(x, { tc: e.t, cash: +e.cash || 0, exp: +e.exp || 0, dif: +e.dif || 0, omz: +e.omz || 0, n: +e.n || 0, M: e.M || {}, note: e.note || '', cu: e.u }); }
  },
  // target & insentif (butuh fitur tgtSet; server juga memeriksa)
  tgt(e) {
    S.tgt = S.tgt || []; S.tcal = S.tcal || {};
    if (e.op == 'cal') { if (/^\d{4}-\d{2}$/.test(e.m)) S.tcal[e.m] = { wd: (e.wd || []).filter((d) => d >= 0 && d <= 6), off: (e.off || []).filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d)) }; return; }
    if (e.op == 'del') { S.tgt = S.tgt.filter((x) => x.id != e.id); return; }
    const x = e.x || {}; if (!/^[\w-]{1,40}$/.test(String(x.id)) || !/^\d{4}-\d{2}$/.test(x.m) || !TGT[x.ty]) return;
    const o = { id: x.id, m: x.m, u: String(x.u || ''), ty: x.ty, ref: String(x.ref || ''), v: Math.max(0, +x.v || 0), im: ['flat', 'pct', 'unit', 'none'].includes(x.im) ? x.im : 'none', iv: Math.max(0, +x.iv || 0), min: Math.max(0, Math.min(200, +x.min || 100)), by: e.u, t: e.t };
    const i = S.tgt.findIndex((y) => y.id == o.id); if (i >= 0) S.tgt[i] = o; else S.tgt.push(o);
  },
  set(e) { if (e.r != 'owner') return; Object.assign(S.set, e.set || {}); if (e.name) S.name = e.name; if ('logo' in e) S.logo = e.logo; },
  in(e) { trailAdd(e); S.att.push({ no: e.no, k: 'in', t: e.t, u: e.u, lat: e.lat, lng: e.lng, acc: e.acc, note: e.note, ph: e.ph, fl: e.fl, fx: e.fx, sk: e.sk, rt: e.rt, fm: e.fm }); },
  out(e) { trailAdd(e); S.att.push({ no: e.no, k: 'out', t: e.t, u: e.u, lat: e.lat, lng: e.lng, acc: e.acc, note: e.note, ph: e.ph, fl: e.fl, fx: e.fx, sk: e.sk, rt: e.rt, fm: e.fm }); },
  visit(e) { trailAdd(e); S.att.push({ no: e.no, k: 'visit', t: e.t, u: e.u, cid: e.cid, cn: e.cn, lat: e.lat, lng: e.lng, dist: e.dist, acc: e.acc, note: e.note, ph: e.ph, fl: e.fl, fx: e.fx, sk: e.sk, why: e.why }); },
  vout(e) { S.att.push({ no: e.no, k: 'vout', t: e.t, u: e.u, cid: e.cid, cn: e.cn, lat: e.lat, lng: e.lng, dist: e.dist, acc: e.acc, note: e.note, fl: e.fl, fx: e.fx, sk: e.sk, why: e.why }); },
  // produk yang diminta outlet saat kunjungan tapi belum ada / belum dijual — bahan evaluasi pemilik untuk mengadakan barang
  preq(e) {
    S.preq = S.preq || [];
    if (e.op == 'done') { const r = S.preq.find((x) => x.no == e.ref); if (r) { r.done = !!e.v; r.doneBy = e.v ? e.u : undefined; r.doneT = e.v ? e.t : undefined; } return; }
    const items = (Array.isArray(e.items) ? e.items : []).filter((i) => i && String(i.n || '').trim()).slice(0, 20).map((i) => ({ n: String(i.n).slice(0, 80), cat: String(i.cat || '').slice(0, 40), warna: String(i.warna || '').slice(0, 30), ukuran: String(i.ukuran || '').slice(0, 30) }));
    if (!items.length) return;
    S.preq.push({ no: e.no, t: e.t, u: e.u, cid: e.cid || '', cn: String(e.cn || '').slice(0, 80), items, note: String(e.note || '').slice(0, 200), done: false });
    if (S.preq.length > 2000) S.preq = S.preq.slice(-2000);
  },
  // bad stock: pindah (layak jual → bad), layak (bad → layak jual setelah sortir), musnah (dari bad / layak jual). Hanya pemilik & admin.
  bst(e) {
    if (e.r != 'owner' && e.r != 'admin') return; const p = prod(e.id), q = Math.round(+e.q || 0); if (!p || q <= 0) return;
    const avgB = () => (p.bad > 0 ? Math.round((p.bv || 0) / p.bad) : p.co); let v = 0;
    if (e.act == 'pindah') { if (q > p.st) return; v = q * p.co; p.st -= q; p.bad = (p.bad || 0) + q; p.bv = (p.bv || 0) + v; jr(e, 'Pindah ke bad stock: ' + p.n + ' ×' + q, [['1202', v, 0], ['1201', 0, v]]); }
    else if (e.act == 'layak') { if (q > (p.bad || 0)) return; v = q * avgB(); p.bad -= q; p.bv = Math.max(0, (p.bv || 0) - v); p.st += q; jr(e, 'Bad stock layak jual kembali: ' + p.n + ' ×' + q, [['1201', v, 0], ['1202', 0, v]]); }
    else if (e.act == 'musnah') {
      if (e.src == 'good') { if (q > p.st) return; v = q * p.co; p.st -= q; jr(e, 'Pemusnahan (stok layak jual) ' + p.n + ' ×' + q, [['6112', v, 0], ['1201', 0, v]]); }
      else { if (q > (p.bad || 0)) return; v = q * avgB(); p.bad -= q; p.bv = Math.max(0, (p.bv || 0) - v); jr(e, 'Pemusnahan bad stock ' + p.n + ' ×' + q, [['6112', v, 0], ['1202', 0, v]]); }
    } else return;
    (S.bst = S.bst || []).push({ no: e.no, t: e.t, u: e.u, act: e.act, src: e.src || 'bad', id: p.id, n: p.n, q, v, why: e.why || '', saksi: e.saksi || '', ph: e.ph });
  },
  face(e) { S.face = S.face || {}; const u = e.fu; if (!u || (e.r != 'owner' && u != e.u)) return; if (e.x) { delete S.face[u]; return; } if (!Array.isArray(e.d) || e.d.length != 128) return; if (S.face[u] && e.r != 'owner') return; S.face[u] = { d: e.d, ph: e.ph, t: e.t, by: e.u }; },
  sec(e) { (S.sec = S.sec || []).push({ t: e.t, u: e.u, w: e.w, d: e.d }); if (S.sec.length > 300) S.sec.shift(); },
  sup(e) {
    const q = e.s || {}; if (!/^[\w-]{1,40}$/.test(String(q.id))) return; S.sup = S.sup || []; let x = S.sup.find((y) => y.id == q.id);
    if (!x) { x = { id: q.id, n: '', ph: '', ad: '', note: '', t: e.t }; S.sup.push(x); }
    for (const f of ['n', 'ph', 'ad', 'note', 'x', 'tempo']) if (f in q) x[f] = q[f];
  },
  po(e) {
    const q = e.po || {}; if (!/^[\w-]{1,40}$/.test(String(q.id))) return; S.po = S.po || []; let x = S.po.find((y) => y.id == q.id);
    // uang muka / bayar di depan ke supplier (sebelum barang datang): Dr Uang Muka Pembelian / Cr Kas-Bank.
    // Saat barang diterima, uang muka dipotong otomatis dari tagihan. Pengembalian uang muka (PO batal / sisa lebih): Dr Kas-Bank / Cr Uang Muka.
    if (q.dp || q.dpr) {
      if (!x) return; const m = q.m || 'Tunai';
      if (q.dp) { const amt = Math.round(+q.dp) || 0; if (amt <= 0 || x.st == 'batal') return; x.dpBal = (x.dpBal || 0) + amt; (x.dps = x.dps || []).push({ no: e.no, t: e.t, u: e.u, amt, m }); jr(e, 'Uang muka PO ' + x.no + (x.sn ? ' · ' + x.sn : ''), [['1104', amt, 0], [payAcc(m), 0, amt]]); }
      else { const amt = Math.min(x.dpBal || 0, Math.round(+q.dpr) || 0); if (amt <= 0) return; x.dpBal -= amt; (x.dps = x.dps || []).push({ no: e.no, t: e.t, u: e.u, amt: -amt, m }); jr(e, 'Pengembalian uang muka PO ' + x.no + (x.sn ? ' · ' + x.sn : ''), [[payAcc(m), amt, 0], ['1104', 0, amt]]); }
      return;
    }
    const mk = (L) => (L || []).map((l) => ({ p: l.p, n: String(l.n || '').slice(0, 80), q: Math.max(0, Math.round(+l.q) || 0), c: Math.max(0, Math.round(+l.c) || 0), rq: 0 })).filter((l) => l.q > 0);
    if (!x) { S.po.push({ id: q.id, no: q.no || q.id, t: e.t, u: e.u, sup: q.sup || '', sn: String(q.sn || '').slice(0, 80), L: mk(q.L), st: 'dipesan', note: q.note || '', tempo: +q.tempo || 30, eta: q.eta || 0 }); return; }
    if (q.st == 'batal') { if (x.st == 'dipesan') x.st = 'batal'; return; }
    if (x.st == 'dipesan') { if (q.L) x.L = mk(q.L); for (const f of ['sup', 'sn', 'note', 'tempo', 'eta']) if (f in q) x[f] = q[f]; }
  },
  rcv(e) {
    const po = (S.po || []).find((x) => x.id == e.po); if (!po || po.st == 'batal') return;
    let sub = 0; const got = [];
    for (const r of e.L || []) {
      const l = po.L.find((x) => x.p == r.p), p = prod(r.p); if (!l || !p) continue;
      const q = Math.min(Math.max(0, Math.round(+r.q) || 0), l.q - l.rq); if (q <= 0) continue;
      const c = +r.c >= 0 && r.c !== '' && r.c != null ? Math.round(+r.c) : l.c; got.push({ p: r.p, q, c, l, pr: p }); sub += q * c;
    }
    if (!got.length) return;
    // diskon dari supplier (% dan/atau Rp atas subtotal) — dibagi ke tiap barang proporsional sesuai nilai, menurunkan HPP efektif sebelum dihitung rata-rata
    const discPct = Math.max(0, Math.min(100, +e.discPct || 0)), discRpIn = Math.max(0, Math.round(+e.discRp) || 0);
    const disc = Math.min(sub, Math.round(sub * discPct / 100) + discRpIn);
    got.forEach((g) => { const w = sub ? (g.q * g.c) / sub : 0; g.cEff = g.c - (disc * w) / g.q; });
    const subEff = sub - disc, ship = Math.max(0, Math.round(+e.ship) || 0), tot = subEff + ship;
    // biaya kirim/ongkir dibebankan ke HPP, dibagi antar SKU yang diterima — bobot lebih besar ke SKU bermargin besar (selisih harga jual − harga beli, setelah diskon supplier),
    // supaya SKU bermargin tipis tidak ikut terbebani berat dan harga jualnya tetap kompetitif; SKU tanpa margin (rugi/harga jual belum diisi) tetap kebagian porsi kecil via bobot qty.
    const wQ = got.reduce((a, g) => a + g.q, 0), wM = got.reduce((a, g) => a + g.q * Math.max(0, (g.pr.pr || 0) - g.cEff), 0);
    got.forEach((g) => { const w = wM ? (g.q * Math.max(0, (g.pr.pr || 0) - g.cEff)) / wM : wQ ? g.q / wQ : 0, share = ship * w, unit = g.cEff + share / g.q, base = Math.max(g.pr.st, 0); g.pr.co = e.avg == 'new' ? Math.round(unit) : Math.round((base * g.pr.co + g.q * unit) / (base + g.q)); g.pr.st += g.q; g.l.rq += g.q; });
    // bonus barang dari supplier: unit gratis (boleh produk lain di luar PO) — HPP rata-rata turun otomatis karena dilusi, tanpa menambah biaya
    let nBonus = 0; for (const b of e.bonus || []) { const p = prod(b.p), q = Math.max(0, Math.round(+b.q) || 0); if (!p || q <= 0) continue; const base = Math.max(p.st, 0); p.co = Math.round((base * p.co) / (base + q)); p.st += q; nBonus++; }
    const use = Math.min(Math.max(0, po.dpBal || 0), tot), rest = tot - use; if (use) po.dpBal -= use; // uang muka yang sudah dibayar dipotong dulu
    const kredit = e.pay == 'Kredit', paid = kredit ? Math.min(Math.max(0, Math.round(+e.dp) || 0), rest) : rest, ar = rest - paid;
    (po.rc = po.rc || []).push({ no: e.no, t: e.t, u: e.u, tot, inv: e.inv || '', pay: e.pay || 'Tunai', ship, disc, bonus: nBonus, dpUse: use, paid });
    po.st = po.L.every((l) => l.rq >= l.q) ? 'diterima' : 'sebagian';
    if (ar > 0) S.ap.push({ id: e.no, t: e.t, sup: po.sn || '-', d: 'PO ' + po.no + (e.inv ? ' · faktur ' + e.inv : ''), amt: ar, pa: 0, due: e.t + (+e.tempo || po.tempo || 30) * 864e5, po: po.id, inv: e.inv || '' });
    jr(e, 'Terima barang PO ' + po.no + ' · ' + (po.sn || '') + (disc ? ' (diskon supplier ' + disc.toLocaleString('id-ID') + ')' : ''), [['1201', tot, 0], ['1104', 0, use], [payAcc(e.m || 'Tunai'), 0, paid], ['2102', 0, ar]]);
    if (disc || nBonus) notif(e, 'beli', '📥 Terima PO ' + po.no + (po.sn ? ' · ' + po.sn : '') + (disc ? ' · diskon supplier ' + rp(disc) : '') + (nBonus ? ' · ' + nBonus + ' bonus barang' : '') + ' oleh ' + e.u);
  },
  dlv(e) {
    const s = S.sales.find((x) => x.no == e.sale);
    if (!s) { (S.pend[e.sale] = S.pend[e.sale] || []).push(e); return; }
    // kirim ganda (mis. ditekan dari 2 perangkat / tombol muncul sebelum status tersinkron): sekali pengantaran sudah berjalan, 'baru' susulan diabaikan total — tidak boleh me-reset status mundur
    if (e.st == 'baru') { if (s.kirim && s.dl && s.dl.st != 'baru') return; if (!s.kirim) { if (s.rtot >= s.tot) return; s.kirim = 1; } }
    const d = (s.dl = s.dl || { st: 'baru', log: [] });
    if (d.st == 'selesai' && e.st != 'selesai') return;
    d.st = e.st; d.t = e.t; if (e.as) d.by = e.as; else if (e.st != 'baru' && !d.by) d.by = e.u;
    d.log.push({ t: e.t, st: e.st, u: e.u, lat: e.lat, lng: e.lng, dist: e.dist, lok: e.lok, acc: e.acc, note: e.note, cash: e.cash, fl: e.fl, fx: e.fx, ph: e.ph, sig: e.sig, sn: e.sn });
    if (e.st == 'selesai' || e.st == 'gagal') d.end = e.t;
  },
  kas(e) {
    const amt = Math.round(+e.amt); if (!(amt > 0)) return; const m = payAcc(e.m || 'Tunai'), d = e.d || '';
    if (e.dir == 'in' && ['4201', '3101', '2103'].includes(String(e.a))) jr(e, d || 'Kas masuk · ' + AC[e.a], [[m, amt, 0], [String(e.a), 0, amt]]);
    else if (e.dir == 'out' && (EXPA.includes(String(e.a)) || ['3102', '2103'].includes(String(e.a)))) jr(e, d || 'Kas keluar · ' + AC[e.a], [[String(e.a), amt, 0], [m, 0, amt]]);
    else if (e.dir == 'tf' && payAcc(e.m || 'Tunai') != payAcc(e.m2 || 'Transfer')) jr(e, d || 'Pindah dana ' + (e.m || 'Tunai') + ' → ' + (e.m2 || 'Transfer'), [[payAcc(e.m2 || 'Transfer'), amt, 0], [m, 0, amt]]);
    else return;
    (S.kn = S.kn || []).push({ no: e.no, t: e.t, u: e.u, dir: e.dir, a: e.a, amt, m: e.m, d, cat: e.cat || '' });
  },
  loc(e) { if (e.lat == null) return; S.locs = S.locs || {}; const p = S.locs[e.u]; if (!p || e.t >= p.t) S.locs[e.u] = { u: e.u, r: e.r, lat: e.lat, lng: e.lng, acc: e.acc || null, page: e.pg || '', t: e.t }; trailAdd(e); },
};
// jejak GPS 24 jam terakhir per karyawan lapangan (untuk pantauan pemilik)
function trailAdd(e) {
  if (e.lat == null || e.lng == null || Date.now() - e.t > 864e5) return; const T = (S.trail = S.trail || {}), L = (T[e.u] = T[e.u] || []);
  L.push([e.t, +e.lat, +e.lng, e.k == 'loc' ? 0 : e.k]); if (L.length > 1 && L[L.length - 2][0] > e.t) L.sort((a, b) => a[0] - b[0]);
  const cut = Date.now() - 864e5; while (L.length && (L[0][0] < cut || L.length > 500)) L.shift();
}
function apply(e) {
  if (!e || S.done[e.no]) return false;
  S.done[e.no] = 1;
  if ((e.k == 'cap' || e.k == 'set' || e.k == 'rst' || e.k == 'rstAll' || e.k == 'rstSel') && e.r && e.r != 'owner') return false; // reset buku (rst) & reset total (rstAll) hanya boleh oleh pemilik
  if (e.k == 'gji' && e.r && ((['cfg', 'paid'].includes(e.op) && e.r != 'owner') || (['ok', 'tolak'].includes(e.op) && e.r != 'owner' && e.r != 'admin'))) return false;
  if ((e.k == 'kvl' || e.k == 'kvb') && e.r && e.r != 'owner' && e.r != 'admin') return false; // muat / balik kanvas wajib lewat persetujuan admin // kejadian lain sudah divalidasi server saat diterima
  try { (Ap[e.k] || (() => { }))(e); } catch (x) { console.error('apply gagal', e && e.no, x); }
  return true;
}
function emit(k, data, t, by) {
  const a = by || U;
  if (!by && isExp()) { toast('Masa aktif toko habis — data hanya bisa dilihat. Hubungi pemilik aplikasi untuk perpanjangan.', 6000); throw new Error('Masa aktif toko habis'); }
  if (k == 'pu' && data.p && !prod(data.p.id) && !kdOk(data.p.kd, S.p)) data = { ...data, p: { ...data.p, kd: nextKd('BRG', S.p) } };
  if (k == 'cu' && data.c && !cust(data.c.id) && !kdOk(data.c.kd, S.c)) data = { ...data, c: { ...data.c, kd: nextKd('OT', S.c) } };
  const e = { no: k + '-' + S.dv + '-' + (S.seq++), k, t: t || Date.now(), u: a.n, r: a.r, ...data };
  apply(e); if (typeof tmark == 'function') tmark(e.t);
  if (S.srv) S.eq.push(e);
  save(); if (typeof kick == 'function') kick();
  return e;
}

/* ============ penjualan ============ */
// promo aktif (mode rp/pct) yang terpenuhi oleh isi keranjang saat ini — otomatis terdeteksi dari produk+qty, tanpa tombol manual
function bundleAutoDisc(items) {
  const qty = {}; items.forEach((i) => { if (!i.free) qty[i.id] = (qty[i.id] || 0) + i.q; });
  let disc = 0; const applied = [];
  for (const b of S.bundle || []) {
    if (b.on === false || b.st != 'ok' || !(b.val > 0)) continue;
    let mult = Infinity; for (const it of b.items) { const have = qty[it.id] || 0; mult = Math.min(mult, Math.floor(have / it.q)); }
    if (!isFinite(mult) || mult <= 0) continue;
    const normTot = b.items.reduce((a, it) => { const p = prod(it.id); return a + (p ? p.pr * it.q : 0); }, 0) * mult;
    const d = b.mode == 'pct' ? Math.round(normTot * b.val / 100) : b.val * mult;
    if (d > 0) { disc += d; applied.push({ n: b.n, mult, d }); }
  }
  return { disc, applied };
}
function calc(items, cd, cdRp) {
  let sub = 0, ldt = 0, net = 0;
  const lines = items.map((i) => {
    const p = prod(i.id), q = i.q;
    if (i.free) return { id: p.id, n: p.n, q, p: 0, dd: 0, hc: p.co, tier: '', ld: '', free: 1 }; // bonus barang: gratis, HPP tetap mengurangi stok/laba
    const price = i.pp > 0 ? i.pp : p.pr, gross = price * q, tr = i.pp > 0 ? null : tierOf(p, q);
    const dd = Math.round(gross * (1 - cfac(tr && tr.d) * cfac(i.ld)));
    sub += gross; ldt += dd; net += gross - dd;
    return { id: p.id, n: p.n, q, p: price, dd, hc: p.co, tier: tr ? tr.d : '', ld: i.ld || '' };
  });
  const cdPct = Math.round(net * (1 - cfac(cd))), bd = bundleAutoDisc(items), cdFlat = Math.max(0, Math.min((Math.round(+cdRp) || 0) + bd.disc, net - cdPct)), cdA = cdPct + cdFlat, disc = ldt + cdA, tax = Math.round((net - cdA) * (S.set.ppn || 0) / 100);
  return { lines, sub, ldt, cdA, cdPct, cdFlat, bdlApplied: bd.applied, bdlDisc: bd.disc, disc, tax, tot: sub - disc + tax, hpp: lines.reduce((a, l) => a + l.hc * l.q, 0) };
}
const vanKey = (u) => String(u || '').toLowerCase();
function vanAdd(u, id, q) { S.van = S.van || {}; const m = (S.van[vanKey(u)] = S.van[vanKey(u)] || {}); m[id] = Math.max(0, (m[id] || 0) + q); if (!m[id]) delete m[id]; }
const vanQ = (u, id) => ((S.van || {})[vanKey(u)] || {})[id] || 0;
const vanAll = (id) => Object.values(S.van || {}).reduce((a, m) => a + (m[id] || 0), 0);
function mkSale(o, t, by) { // o: {items,cd,pay,cu,dpay,dpm,note,kirim}; melempar Error(pesan) bila ditolak
  const a = by || U;
  if (!by && o.kirim && !o.cu) throw new Error('Penjualan kasir tanpa outlet / pelanggan tidak perlu dikirim. Pilih outlet tujuan dulu, atau matikan "Diantar tim dropping" untuk penjualan langsung.'); // pengiriman wajib punya tujuan
  if (!by && o.kirim && o.pay != 'Piutang') { o = { ...o, cm: o.pay, pay: 'Piutang', cod: 1, dpay: 0 }; } // tagih saat barang diantar
  if (!o.items.length) throw new Error('Keranjang kosong');
  for (const i of o.items) { const p = prod(i.id); if (!p) throw new Error('Produk tidak ditemukan'); if (p.st < i.q) throw new Error('Stok ' + p.n + ' kurang (sisa ' + p.st + ')'); if (a.r == 'kanvas' && vanQ(a.n, i.id) < i.q) throw new Error('Stok ' + p.n + ' di mobil kurang (sisa ' + vanQ(a.n, i.id) + '). Muat barang dulu di menu Kanvas.'); }
  if (a.r == 'kanvas') o = { ...o, kirim: false };
  const c = o.cu ? cust(o.cu) : null, r = calc(o.items, o.cd, o.cdRp);
  if ((a.r == 'sales' || a.r == 'kanvas' || a.r == 'dropping') && !c) throw new Error('Pilih outlet pelanggan dulu');
  let ci = '';
  if (!by && a.r == 'kasir' && typeof shReq == 'function' && shReq() && !mySes()) throw new Error('Buka kasir (mulai shift) dulu di halaman Kasir');
  if (!by && typeof ciNeeded == 'function' && c && (a.r == 'sales' || a.r == 'kanvas' || a.r == 'dropping')) { const cur = openCI(a.n); if (ciNeeded() && (!cur || cur.cid != c.id)) throw new Error('Check-in dulu di outlet ' + c.n + ' (radius ' + distStr(CIR()) + ') sebelum membuat order'); if (cur && cur.cid == c.id) ci = cur.no; }
  if (o.pay == 'Piutang' && !o.cod) {
    if (!c) throw new Error('Pilih outlet untuk penjualan kredit');
    if (c.term != 'kredit') throw new Error('Outlet ini hanya boleh bayar tunai (belum diberi fasilitas kredit oleh pemilik)');
    const dp = Math.min(o.dpay || 0, r.tot), newAr = r.tot - dp, out = outOf(c.id);
    if (out + newAr > (c.lim || 0)) {
      const msg = 'Melebihi limit kredit ' + c.n + ': limit ' + rp(c.lim) + ', piutang ' + rp(out) + ' + transaksi ini ' + rp(newAr);
      if (a.r != 'owner') throw new Error(msg);
      if (!confirm(msg + '\n\nSebagai pemilik, tetap lanjutkan?')) throw new Error('Dibatalkan');
    }
    if (S.set.od && overdue(c.id) > 0) {
      const msg = c.n + ' punya tagihan jatuh tempo ' + rp(overdue(c.id));
      if (a.r != 'owner') throw new Error(msg + ' — lunasi dulu');
      if (!confirm(msg + '\n\nLanjutkan?')) throw new Error('Dibatalkan');
    }
  }
  const tm = t || Date.now();
  // pemilik bisa menginput penjualan atas nama sendiri tapi memberikan omzetnya ke sales/kanvas pilihan (mis. membetulkan kesalahan order karyawan) — hanya berlaku bila pemilik yang menginput
  const asg = !by && a.r == 'owner' && o.asu && typeof tgtUsers == 'function' ? tgtUsers().find((u) => u.n == o.asu && ['sales', 'kanvas'].includes(u.r)) : null;
  const ev = emit('sale', { tot: r.tot, sub: r.sub, disc: r.disc, cdA: r.cdA, cd: o.cd || '', cdRp: r.cdFlat || 0, tax: r.tax, hpp: r.hpp, L: r.lines, pay: o.pay, cu: c ? c.id : '', cn: c ? c.n : '', dpay: o.pay == 'Piutang' ? Math.min(o.dpay || 0, r.tot) : 0, dpm: o.dpm || 'Tunai', due: o.pay == 'Piutang' ? tm + (o.cod ? 864e5 : (c.tempo || 30) * 864e5) : 0, note: o.note || '', ppn: S.set.ppn || 0, ...(o.kirim ? { kirim: 1 } : {}), ...(o.cod ? { cod: 1, cm: o.cm } : {}), ...(ci ? { ci } : {}), ...(asg ? { asu: asg.n, asr: asg.r } : {}) }, tm, by);
  return S.sales.find((x) => x.no == ev.no);
}
// edit nota penjualan yang sudah tercatat (piutang ataupun kes) — khusus pemilik, utk membetulkan kesalahan input
// (barang/qty/harga salah, metode bayar salah, dll). Ditolak jika nota sudah ada retur/pembayaran cicilan terpisah.
function editSale(no, o) { // o: {items,cd,cdRp,pay,cu,dpay,dpm,note}
  if (U.r != 'owner') throw new Error('Hanya pemilik yang bisa mengedit nota penjualan');
  const s = S.sales.find((x) => x.no == no); if (!s) throw new Error('Nota tidak ditemukan');
  if ((s.rtot || 0) > 0) throw new Error('Nota ini sudah ada retur — tidak bisa diedit lagi');
  if (s.pays && s.pays.length) throw new Error('Nota ini sudah ada pembayaran cicilan terpisah — tidak bisa diedit lagi');
  if (!o.items || !o.items.length) throw new Error('Minimal 1 barang harus tersisa di nota (gunakan Retur untuk membatalkan seluruhnya)');
  for (const i of o.items) {
    if (i.free) continue;
    const p = prod(i.id); if (!p) throw new Error('Produk tidak ditemukan');
    const old = s.L.find((x) => x.id == i.id), avail = (typeof pStock == 'function' ? pStock(p) : p.st) + (old ? old.q : 0);
    if (avail < i.q) throw new Error('Stok ' + p.n + ' tidak cukup untuk edit ini (tersedia ' + avail + ')');
  }
  const c = o.cu ? cust(o.cu) : null;
  if (o.pay == 'Piutang') { if (!c) throw new Error('Pilih outlet untuk penjualan kredit'); if (c.term != 'kredit') throw new Error('Outlet ini belum diberi fasilitas kredit oleh pemilik'); }
  return emit('saleEdit', { sale: no, items: o.items, cd: o.cd || '', cdRp: o.cdRp || 0, pay: o.pay, cu: o.cu || '', dpay: o.dpay || 0, dpm: o.dpm || 'Tunai', note: o.note || '' });
}
function deleteSale(no) {
  if (U.r != 'owner') throw new Error('Hanya pemilik yang bisa menghapus nota penjualan');
  const s = S.sales.find((x) => x.no == no); if (!s) throw new Error('Nota tidak ditemukan');
  if ((s.rtot || 0) > 0) throw new Error('Nota ini sudah ada retur — tidak bisa dihapus');
  if (s.pays && s.pays.length) throw new Error('Nota ini sudah ada pembayaran cicilan terpisah — tidak bisa dihapus');
  return emit('saleDelete', { sale: no });
}
const netSale = (s) => s.sub - s.disc - (s.rn || 0); // penjualan bersih (tanpa PPN) setelah retur

/* ============ laporan (dari jurnal) ============ */
function bal(a, f = 0, t = 1e15) { let s = 0; for (const e of S.j) if (e.t >= f && e.t <= t) for (const x of e.l) if (x[0] == a) s += x[1] - x[2]; return s; }
function lr(f = 0, t = 1e15) {
  const b = (a) => bal(a, f, t), rev = -b('4101'), dc = b('4102'), hpp = b('5101'), oi = -b('4201');
  const ex = [...EXPA, '6105'].map((a) => [a, AC[a], b(a)]).filter((x) => x[2]), te = ex.reduce((a, x) => a + x[2], 0);
  return { rev, dc, hpp, ex, oi, net: rev - dc, gp: rev - dc - hpp, te, laba: rev - dc - hpp - te + oi };
}
function neraca(t = 1e15) {
  const b = (a) => bal(a, 0, t), L = lr(0, t);
  const as = ['1101', '1102', '1103', '1104', '1201', '1202'].map((a) => [a, AC[a], b(a)]), ta = as.reduce((a, x) => a + x[2], 0);
  const li = ['2101', '2102', '2103'].map((a) => [a, AC[a], -b(a)]), tl = li.reduce((a, x) => a + x[2], 0);
  const eq = [['3101', AC['3101'], -b('3101')], ['3102', AC['3102'], -b('3102')], ['', 'Laba (rugi) berjalan', L.laba]], te = eq.reduce((a, x) => a + x[2], 0);
  return { as, ta, li, tl, eq, te, ok: Math.round(ta) == Math.round(tl + te) };
}
function neracaSaldo(f = 0, t = 1e15) { return Object.keys(AC).map((a) => { const s = bal(a, f, t); return [a, AC[a], s > 0 ? s : 0, s < 0 ? -s : 0]; }).filter((x) => x[2] || x[3]); }
function ledger(a, f = 0, t = 1e15) {
  let sd = bal(a, 0, f - 1); const rows = [];
  for (const e of S.j) if (e.t >= f && e.t <= t) for (const x of e.l) if (x[0] == a) { sd += x[1] - x[2]; rows.push({ e, dr: x[1], cr: x[2], sd }); }
  return { open: bal(a, 0, f - 1), rows, close: sd };
}
const CASHK = { sale: 'Penerimaan penjualan', pay: 'Penerimaan piutang', retur: 'Retur penjualan', stk: 'Pembelian stok', apay: 'Pembayaran utang usaha', exp: 'Beban operasional', cap: 'Modal / prive', kas: 'Kas manual (catatan owner)', rcv: 'Pembelian stok (PO)', po: 'Uang muka pembelian (PO)', opn: 'Lain-lain', jm: 'Lain-lain', pu: 'Saldo awal / lain-lain' };
function cashflow(f = 0, t = 1e15) {
  const g = {}; let open = 0;
  for (const e of S.j) {
    const d = e.l.reduce((a, x) => (x[0] == '1101' || x[0] == '1102' ? a + x[1] - x[2] : a), 0); if (!d) continue;
    if (e.t < f) open += d; else if (e.t <= t) { const k = CASHK[e.k] || 'Lain-lain'; g[k] = (g[k] || 0) + d; }
  }
  const rows = Object.entries(g).map(([k, v]) => [k, v]), inn = rows.filter((r) => r[1] > 0).reduce((a, r) => a + r[1], 0), out = rows.filter((r) => r[1] < 0).reduce((a, r) => a + r[1], 0);
  return { open, rows, inn, out, close: open + inn + out };
}
const stockValue = () => S.p.reduce((a, p) => a + Math.max(0, typeof pStock == 'function' ? pStock(p) : p.st) * p.co, 0); // pStock(p): untuk produk resep (coffee shop) stoknya dihitung dari bahan baku, bukan p.st mentah (lihat pos.js)
const badValue = () => S.p.reduce((a, p) => a + (p.bad > 0 ? p.bv || p.bad * p.co : 0), 0);
const badUnits = () => S.p.reduce((a, p) => a + (p.bad > 0 ? p.bad : 0), 0);
const salesIn = (f = 0, t = 1e15) => S.sales.filter((s) => s.t >= f && s.t <= t);
