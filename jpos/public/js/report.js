'use strict';
/* ============ LAPORAN: pembangun data bersama (layar, Excel, PDF) ============ */
let PF = 0, PT = 1e15, PER = 'month', RT = 'lr', LG = '1101', PSORT = 'due'; // PSORT: urutan tab "Piutang" — 'due' jatuh tempo terdekat, 'amt' piutang terbesar
const sod = (d) => new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime();
function initPer() { const n = new Date(); PF = new Date(n.getFullYear(), n.getMonth(), 1).getTime(); PT = 1e15; PER = 'month'; }
function setPer(p) {
  const n = new Date(), y = n.getFullYear(), m = n.getMonth();
  if (p == 'today') { PF = sod(n); PT = PF + 864e5 - 1; } else if (p == '7d') { PF = sod(n) - 6 * 864e5; PT = 1e15; } else if (p == 'month') { PF = new Date(y, m, 1).getTime(); PT = 1e15; }
  else if (p == 'lmonth') { PF = new Date(y, m - 1, 1).getTime(); PT = new Date(y, m, 1).getTime() - 1; } else if (p == 'year') { PF = new Date(y, 0, 1).getTime(); PT = 1e15; } else { PF = 0; PT = 1e15; }
  PER = p; R();
}
const perLabel = () => (PF ? dstr(PF) : 'awal') + ' – ' + (PT < 1e15 ? dstr(PT) : dstr(Date.now()));
function perBar() {
  const d = (v) => (v && v < 1e15 ? dkey(v) : '');
  return `<div class="cd"><h3>Periode laporan · <span class="mu">${perLabel()}</span></h3><div class="seg">${[['today', 'Hari ini'], ['7d', '7 hari'], ['month', 'Bulan ini'], ['lmonth', 'Bulan lalu'], ['year', 'Tahun ini'], ['all', 'Semua']].map((x) => `<button class="${PER == x[0] ? 'a' : ''}" onclick="setPer('${x[0]}')">${x[1]}</button>`).join('')}</div><div class="fm2"><input type="date" value="${d(PF)}" onchange="PF=this.value?new Date(this.value+'T00:00').getTime():0;PER='x';R()"><input type="date" value="${d(PT)}" onchange="PT=this.value?new Date(this.value+'T23:59:59').getTime():1e15;PER='x';R()"></div></div>`;
}
const agg = (o, k, v, h, q) => { const x = o[k] || (o[k] = { n: 0, v: 0, h: 0, q: 0 }); x.n++; x.v += v; x.h += h; x.q += q; };
function salesAgg(f, t) {
  const A = { n: 0, sub: 0, disc: 0, tax: 0, tot: 0, net: 0, hpp: 0, ret: 0, qty: 0, byP: {}, byC: {}, byU: {}, byO: {}, byD: {}, byPay: {} };
  for (const s of salesIn(f, t)) {
    const net = netSale(s), hpp = s.hpp - s.L.reduce((a, i) => a + (i.rq || 0) * i.hc, 0);
    A.n++; A.sub += s.sub; A.disc += s.disc; A.tax += s.tax; A.tot += s.tot - (s.rtot || 0); A.net += net; A.hpp += hpp; A.ret += s.rtot || 0;
    agg(A.byD, dkey(s.t), net, hpp, 1); agg(A.byU, s.u, net, hpp, 1); agg(A.byO, s.cn || '(Pelanggan umum)', net, hpp, 1); agg(A.byPay, s.pay == 'Piutang' ? 'Kredit' : s.pay, s.tot - (s.rtot || 0), 0, 1);
    for (const i of s.L) {
      const q = i.q - (i.rq || 0); if (q <= 0) continue; const p = prod(i.id), rev = Math.round((i.p * i.q - i.dd) * q / i.q);
      agg(A.byP, i.n, rev, i.hc * q, q); agg(A.byC, p ? p.c : '-', rev, i.hc * q, q); A.qty += q;
    }
  }
  A.profit = A.net - A.hpp; return A;
}
const aggRows = (o, key) => Object.entries(o).sort((a, b) => b[1].v - a[1].v).map(([k, x]) => [k, x.n, x.q, x.v, x.v - x.h]);
const ageBucket = (s, now) => { const d = Math.floor((now - s.due) / 864e5); return d <= 0 ? 0 : d <= 30 ? 1 : d <= 60 ? 2 : 3; };

const RPT = {
  lr(f, t) { const L = lr(f, t); return [{ title: 'Laporan Laba Rugi · ' + perLabel(), head: ['Pos', 'Jumlah'], fmt: ['t', 'm'], rows: [['Penjualan', L.rev], ['Diskon penjualan', -L.dc], ['Penjualan bersih', L.net, 'b'], ['Harga pokok penjualan', -L.hpp], ['Laba kotor', L.gp, 'b'], ['BEBAN OPERASIONAL', '', 'h'], ...L.ex.map((x) => [x[1], -x[2]]), ['Total beban', -L.te, 'b'], ...(L.oi ? [['Pendapatan lain-lain', L.oi]] : []), ['LABA (RUGI) BERSIH', L.laba, 'b']] }]; },
  neraca(f, t) { const N = neraca(t); return [{ title: 'Neraca per ' + (t < 1e15 ? dstr(t) : dstr(Date.now())), head: ['Akun', 'Jumlah'], fmt: ['t', 'm'], rows: [['ASET', '', 'h'], ...N.as.map((x) => [x[0] + ' ' + x[1], x[2]]), ['Total aset', N.ta, 'b'], ['KEWAJIBAN', '', 'h'], ...N.li.map((x) => [x[0] + ' ' + x[1], x[2]]), ['Total kewajiban', N.tl, 'b'], ['EKUITAS', '', 'h'], ...N.eq.map((x) => [(x[0] ? x[0] + ' ' : '') + x[1], x[2]]), ['Total ekuitas', N.te, 'b'], ['Total kewajiban + ekuitas', N.tl + N.te, 'b'], [N.ok ? '✓ Neraca seimbang' : '✗ Neraca tidak seimbang', '', 'b']] }]; },
  cf(f, t) { const C = cashflow(f, t); return [{ title: 'Arus Kas (Kas & Bank) · ' + perLabel(), head: ['Keterangan', 'Jumlah'], fmt: ['t', 'm'], rows: [['Saldo awal', C.open, 'b'], ...C.rows.map((r) => [r[0], r[1]]), ['Kenaikan (penurunan) kas', C.inn + C.out, 'b'], ['Saldo akhir', C.close, 'b']] }]; },
  ns(f, t) { const R2 = neracaSaldo(f, t), d = R2.reduce((a, x) => a + x[2], 0), c = R2.reduce((a, x) => a + x[3], 0); return [{ title: 'Neraca Saldo · ' + perLabel(), head: ['Akun', 'Debit', 'Kredit'], fmt: ['t', 'm', 'm'], rows: [...R2.map((x) => [x[0] + ' ' + x[1], x[2], x[3]]), ['TOTAL', d, c, 'b']] }]; },
  gl(f, t, a) { const G = ledger(a, f, t); return [{ title: 'Buku Besar ' + a + ' ' + AC[a], head: ['Tanggal', 'Keterangan', 'Debit', 'Kredit', 'Saldo'], fmt: ['d', 't', 'm', 'm', 'm'], rows: [[f || 0, 'Saldo awal', '', '', G.open, 'b'], ...G.rows.map((r) => [r.e.t, r.e.d, r.dr, r.cr, r.sd]), [t < 1e15 ? t : Date.now(), 'Saldo akhir', '', '', G.close, 'b']] }]; },
  glAll(f, t) { return Object.keys(AC).filter((a) => ledger(a, f, t).rows.length || bal(a, 0, f - 1)).flatMap((a) => RPT.gl(f, t, a)); },
  jurnal(f, t) { const rows = []; S.j.filter((e) => e.t >= f && e.t <= t).forEach((e) => e.l.forEach((x, i) => rows.push([i ? '' : e.t, i ? '' : '#' + e.id, i ? '' : e.d, x[0] + ' ' + AC[x[0]], x[1], x[2]]))); return [{ title: 'Jurnal Umum · ' + perLabel(), head: ['Tanggal', 'No', 'Keterangan', 'Akun', 'Debit', 'Kredit'], fmt: ['d', 't', 't', 't', 'm', 'm'], rows }]; },
  jual(f, t) {
    const A = salesAgg(f, t), days2 = Object.entries(A.byD).sort().map(([k, x]) => [k, x.n, x.v, x.v - x.h]);
    return [
      { title: 'Ringkasan Penjualan · ' + perLabel(), head: ['Keterangan', 'Nilai'], fmt: ['t', 'm'], rows: [['Jumlah transaksi', A.n + ' transaksi'], ['Penjualan kotor', A.sub], ['Diskon', -A.disc], ['Retur', -(A.ret - 0)], ['Penjualan bersih (sebelum PPN)', A.net, 'b'], ['HPP', -A.hpp], ['Laba kotor', A.profit, 'b'], ['PPN dipungut', A.tax], ['Total diterima/ditagih (setelah retur)', A.tot, 'b']] },
      { title: 'Penjualan per Hari', head: ['Tanggal', 'Transaksi', 'Penjualan bersih', 'Laba kotor'], fmt: ['t', 'q', 'm', 'm'], rows: days2 },
      { title: 'Per Produk', head: ['Produk', 'Transaksi', 'Qty', 'Penjualan', 'Laba kotor'], fmt: ['t', 'q', 'q', 'm', 'm'], rows: aggRows(A.byP) },
      { title: 'Per Kategori', head: ['Kategori', 'Transaksi', 'Qty', 'Penjualan', 'Laba kotor'], fmt: ['t', 'q', 'q', 'm', 'm'], rows: aggRows(A.byC) },
      { title: 'Per Outlet / Pelanggan', head: ['Outlet', 'Transaksi', 'Qty', 'Penjualan', 'Laba kotor'], fmt: ['t', 'q', 'q', 'm', 'm'], rows: aggRows(A.byO) },
      { title: 'Per Kasir / Sales', head: ['Petugas', 'Transaksi', 'Qty', 'Penjualan', 'Laba kotor'], fmt: ['t', 'q', 'q', 'm', 'm'], rows: aggRows(A.byU) },
      { title: 'Per Metode Pembayaran', head: ['Metode', 'Transaksi', 'Qty', 'Nilai', ''], fmt: ['t', 'q', 'q', 'm', 't'], rows: aggRows(A.byPay).map((r) => [r[0], r[1], 0, r[3], '']) },
    ];
  },
  fakturDetail(f, t) { const rows = []; salesIn(f, t).forEach((s) => s.L.forEach((i, n) => rows.push([n ? '' : s.no, n ? '' : s.t, n ? '' : s.u, n ? '' : s.cn || '', n ? '' : s.pay, i.n, i.q, i.p, i.dd, i.p * i.q - i.dd]))); return [{ title: 'Detail Penjualan per Item', head: ['No', 'Tanggal', 'Petugas', 'Outlet', 'Bayar', 'Produk', 'Qty', 'Harga', 'Diskon', 'Subtotal'], fmt: ['t', 'd', 't', 't', 't', 't', 'q', 'm', 'm', 'm'], rows }]; },
  piutang() {
    const now = Date.now(), g = {}, byDue = PSORT == 'due';
    S.sales.filter((s) => sOut(s) > 0).forEach((s) => { const k = s.cn || '(Umum)', x = g[k] || (g[k] = [k, 0, 0, 0, 0, 0, Infinity]); x[1 + ageBucket(s, now)] += sOut(s); x[5] += sOut(s); if (s.due < x[6]) x[6] = s.due; });
    // kolom ke-7 (nearest due, indeks array 6) tersembunyi — hanya dipakai untuk sortir, tidak ditampilkan (di luar head)
    const rows = Object.values(g).sort(byDue ? (a, b) => a[6] - b[6] : (a, b) => b[5] - a[5]);
    const kredOutlets = (S.c || []).filter((c) => !c.x && c.term == 'kredit').map((c) => {
      const out = outOf(c.id), due = Math.min(Infinity, ...S.sales.filter((s) => s.cu == c.id && sOut(s) > 0).map((s) => s.due));
      return [c.n, c.lim, out, c.lim - out, (c.tempo || 30) + ' hari', due];
    }).sort(byDue ? (a, b) => a[5] - b[5] : (a, b) => b[2] - a[2]);
    const skuTxt = (s) => s.L.map((i) => { const p = prod(i.id), kd = p && (p.kd || p.sku); return (kd ? kd + ' ' : '') + i.n + ' ×' + i.q; }).join(', ');
    const dueTxt = (due) => { const d = Math.ceil((due - now) / 864e5); return d < 0 ? 'Lewat ' + (-d) + ' hari' : d == 0 ? 'Jatuh tempo hari ini' : d + ' hari lagi'; };
    const faktur = S.sales.filter((s) => sOut(s) > 0).sort(byDue ? (a, b) => a.due - b.due : (a, b) => sOut(b) - sOut(a));
    return [
      { title: 'Status Kredit per Outlet · diurutkan ' + (byDue ? 'jatuh tempo terdekat' : 'piutang terbesar'), head: ['Outlet', 'Piutang berjalan', 'Sisa hari jatuh tempo'], fmt: ['t', 'm', 't'], rows: kredOutlets.length ? kredOutlets.map((r) => [r[0], r[2], r[2] > 0 ? dueTxt(r[5]) : '-']) : [['Belum ada outlet berstatus kredit (semua tunai)', '', '']] },
      { title: 'Umur Piutang per Outlet · diurutkan ' + (byDue ? 'jatuh tempo terdekat' : 'piutang terbesar'), head: ['Outlet', 'Belum jatuh tempo', '1–30 hari', '31–60 hari', '> 60 hari', 'Total'], fmt: ['t', 'm', 'm', 'm', 'm', 'm'], rows: [...rows.map((r) => r.slice(0, 6)), ['TOTAL', ...[1, 2, 3, 4, 5].map((i) => rows.reduce((a, r) => a + r[i], 0)), 'b']] },
      { title: 'Faktur Belum Lunas — Barang (SKU) & Sisa Jatuh Tempo · diurutkan ' + (byDue ? 'jatuh tempo terdekat' : 'piutang terbesar'), head: ['No', 'Outlet', 'Tanggal', 'Barang (SKU) ×qty', 'Jatuh tempo', 'Sisa hari', 'Total', 'Sisa tagihan'], fmt: ['t', 't', 'd', 't', 'd', 't', 'm', 'm'], rows: faktur.map((s) => [s.no, s.cn || '', s.t, skuTxt(s), s.due, dueTxt(s.due), s.tot, sOut(s)]) },
    ];
  },
  utang() { return [{ title: 'Utang Usaha', head: ['Supplier', 'Keterangan', 'Tanggal', 'Jatuh tempo', 'Total', 'Sisa'], fmt: ['t', 't', 'd', 'd', 'm', 'm'], rows: S.ap.filter((a) => apOut(a) > 0).map((a) => [a.sup, a.d, a.t, a.due, a.amt, apOut(a)]) }]; },
  stok(f, t) {
    const L = actProds().sort((a, b) => a.c.localeCompare(b.c) || a.n.localeCompare(b.n)), bv = (p) => (p.bad > 0 ? p.bv || p.bad * p.co : 0);
    const mut = [...(S.rtr || []).filter((r) => r.bad && r.t >= f && r.t <= t).flatMap((r) => r.L.map((l) => [r.t, 'Retur masuk bad stock (' + ((typeof RWHY != 'undefined' && RWHY[r.why]) ? RWHY[r.why][1] : r.why) + ')', l.n, r.cn || '', l.q, ''])),
      ...(S.bst || []).filter((b) => b.t >= f && b.t <= t).map((b) => [b.t, { pindah: 'Pindah layak jual → bad stock', layak: 'Bad stock → layak jual (sortir)', musnah: 'Pemusnahan' + (b.src == 'good' ? ' (dari stok layak jual)' : '') }[b.act], b.n, b.u + (b.saksi ? ', saksi ' + b.saksi : ''), b.act == 'layak' ? -b.q : b.q, b.v]),
      ...(S.opn || []).filter((o) => o.t >= f && o.t <= t).map((o) => [o.t, 'Penyesuaian stok (opname/restok keluar)' + (o.why ? ' · ' + o.why : ''), o.n, o.u, o.delta, o.v])].sort((a, b) => a[0] - b[0]);
    return [{ title: 'Stok Layak Jual (Good Stock) & Bad Stock', head: ['Kode', 'Produk', 'Kategori', 'Layak jual', 'HPP', 'Nilai layak jual', 'Bad stock', 'Nilai bad stock'], fmt: ['t', 't', 't', 'q', 'm', 'm', 'q', 'm'],
      rows: [...L.map((p) => [p.kd || p.sku || '', p.n, p.c, p.st, p.co, Math.max(0, p.st) * p.co, p.bad || 0, bv(p)]), ['', 'TOTAL', '', L.reduce((a, p) => a + p.st, 0), '', stockValue(), badUnits(), badValue(), 'b']] },
      ...(Object.keys(S.van || {}).some((k) => Object.keys(S.van[k]).length) ? [{ title: 'Stok per Lokasi (Gudang & Mobil Kanvas)', head: ['Produk', 'Gudang', ...Object.keys(S.van).map((k) => 'Mobil ' + k), 'Total'], fmt: ['t', 'q', ...Object.keys(S.van).map(() => 'q'), 'q'], rows: L.filter((p) => vanAll(p.id) || p.st).map((p) => [p.n, p.st - vanAll(p.id), ...Object.keys(S.van).map((k) => S.van[k][p.id] || 0), p.st]) }] : []),
      { title: 'Mutasi Bad Stock, Pemusnahan & Penyesuaian Stok · ' + perLabel(), head: ['Tanggal', 'Kejadian', 'Produk', 'Outlet / petugas', 'Qty', 'Nilai'], fmt: ['d', 't', 't', 't', 'q', 'm'], rows: mut.length ? mut : [['', 'Tidak ada mutasi pada periode ini', '', '', '', '']] }];
  },
  outlet() { return [{ title: 'Daftar Outlet', head: ['Outlet', 'Alamat', 'Telepon', 'Sales', 'Fasilitas', 'Limit', 'Piutang'], fmt: ['t', 't', 't', 't', 't', 'm', 'm'], rows: S.c.filter((c) => !c.x).map((c) => [c.n, c.ad || '', c.ph || '', c.sl || '', c.term == 'kredit' ? 'Kredit ' + (c.tempo || 30) + ' hr' : 'Tunai', c.lim || 0, outOf(c.id)]) }]; },
  kanvas(f, t) {
    const us = typeof kvUsers == 'function' ? kvUsers() : [], rows = [], mv = [];
    for (const u of us) { const sales = S.sales.filter((s) => s.u == u && s.t >= f && s.t <= t); let tun = 0, kr = 0, nonT = 0; for (const s of sales) { if (s.pay == 'Piutang') { kr += s.tot - (s.dpay || 0); tun += s.dpm == 'Tunai' || !s.dpm ? s.dpay || 0 : 0; } else if (s.pay == 'Tunai') tun += s.tot; else nonT += s.tot; }
      const q = (k) => (S.kv || []).filter((x) => x.u == u && x.k == k && x.t >= f && x.t <= t).reduce((a, x) => a + x.L.reduce((b, i) => b + i.q, 0), 0), jq = sales.reduce((a, s) => a + s.L.reduce((b, i) => b + i.q, 0), 0);
      rows.push([u, sales.length, sales.reduce((a, s) => a + s.tot, 0), tun, nonT, kr, q('muat'), jq, q('balik'), Object.values((S.van || {})[vanKey(u)] || {}).reduce((a, v) => a + v, 0)]); }
    for (const x of (S.kv || []).filter((x) => x.t >= f && x.t <= t)) for (const i of x.L) { const p = prod(i.id); mv.push([x.t, x.k == 'muat' ? 'Muat ke mobil' : 'Balik ke gudang', x.u, p ? p.n : i.id, i.q, p ? i.q * p.co : 0, x.oleh || '']); }
    return [{ title: 'Rekap Sales Kanvas · ' + perLabel(), head: ['Sales', 'Nota', 'Omzet', 'Tunai', 'QRIS/TF', 'Kredit', 'Muat', 'Terjual', 'Balik', 'Sisa mobil'], fmt: ['t', 'q', 'm', 'm', 'm', 'm', 'q', 'q', 'q', 'q'], rows: rows.length ? rows : [['Belum ada sales kanvas', '', '', '', '', '', '', '', '', '']] },
      { title: 'Mutasi Barang Kanvas · ' + perLabel(), head: ['Tanggal', 'Kejadian', 'Sales', 'Produk', 'Qty', 'Nilai HPP', 'Disetujui'], fmt: ['d', 't', 't', 't', 'q', 'm', 't'], rows: mv.length ? mv.sort((a, b) => a[0] - b[0]) : [['', 'Tidak ada mutasi', '', '', '', '', '']] }];
  },
  absen(f, t) { return [{ title: 'Rekap Absensi · ' + perLabel(), head: ['Karyawan', 'Hari hadir', 'Terlambat', 'Total jam', 'Kunjungan'], fmt: ['t', 'q', 'q', 'q', 'q'], rows: attRecap(f, t).map((r) => [r.u, r.days, r.late, +r.hours.toFixed(1), r.visits]) }]; },
  kpi(f, t) {
    const byU = {}, byP = {};
    for (const s of salesIn(f, t)) {
      const net = netSale(s);
      const u = byU[s.u] || (byU[s.u] = { ec: 0, ao: new Set(), omz: 0 });
      u.ec++; u.omz += net; if (s.cu && net > 0) u.ao.add(s.cu);
      for (const i of s.L) {
        const left = i.q - (i.rq || 0); if (left <= 0) continue;
        const x = byP[i.id] || (byP[i.id] = { n: i.n, ao: new Set(), qty: 0, omz: 0 });
        x.qty += left; x.omz += (i.p * i.q - i.dd) * (left / i.q); if (s.cu) x.ao.add(s.cu);
      }
    }
    const salesRows = Object.entries(byU).sort((a, b) => b[1].omz - a[1].omz).map(([u, x]) => [u, x.ec, x.ao.size, Math.round(x.omz)]);
    // kolom ke-5 (pid) tersembunyi — dipakai untuk drill-down per produk, tidak ditampilkan (lihat tblH: kolom di luar head diperlakukan sebagai metadata)
    const skuRows = Object.entries(byP).sort((a, b) => b[1].ao.size - a[1].ao.size).map(([id, x]) => [x.n, x.ao.size, Math.round(x.qty), Math.round(x.omz), id]);
    return [
      { title: 'EC, AO & Omset per Salesman · ' + perLabel(), head: ['Salesman', 'EC (Effective Call)', 'AO (Outlet Aktif)', 'Omset'], fmt: ['t', 'q', 'q', 'm'], rows: salesRows.length ? salesRows : [['Belum ada data pada periode ini', '', '', '']], rowFn: salesRows.length ? (r) => `kpiSalesDetail('${esc(r[0]).replace(/'/g, '')}')` : null },
      { title: 'AO by SKU — Distribusi Outlet per Produk · ' + perLabel(), head: ['Produk', 'AO (Outlet Aktif)', 'Qty terjual', 'Omset'], fmt: ['t', 'q', 'q', 'm'], rows: skuRows.length ? skuRows : [['Belum ada data pada periode ini', '', '', '']], rowFn: skuRows.length ? (r) => `kpiSkuDetail('${esc(r[4]).replace(/'/g, '')}')` : null },
    ];
  },
  preq(f, t) {
    const L = (S.preq || []).filter((x) => x.t >= f && x.t <= t), g = {};
    for (const r of L) for (const i of r.items) { const k = i.n.toLowerCase(); const x = g[k] || (g[k] = { n: i.n, n2: 0, out: new Set(), cat: {}, done: 0 }); x.n2++; x.out.add(r.cn); if (i.cat) x.cat[i.cat] = (x.cat[i.cat] || 0) + 1; if (r.done) x.done++; }
    const top = Object.values(g).sort((a, b) => b.n2 - a.n2);
    return [
      { title: 'Produk Paling Sering Diminta Outlet · ' + perLabel(), head: ['Produk', 'Diminta', 'Outlet berbeda', 'Kategori harga terbanyak', 'Sudah diadakan'], fmt: ['t', 'q', 'q', 't', 't'], rows: top.map((x) => { const tc = Object.entries(x.cat).sort((a, b) => b[1] - a[1])[0]; return [x.n, x.n2, x.out.size, tc ? tc[0] : '-', x.done + ' / ' + x.n2]; }) },
      { title: 'Rincian Permintaan per Kunjungan', head: ['Tanggal', 'Outlet', 'Dicatat oleh', 'Barang', 'Status'], fmt: ['d', 't', 't', 't', 't'], rows: L.slice().reverse().map((r) => [r.t, r.cn || '-', r.u, r.items.map((i) => i.n + (i.cat ? ' (' + i.cat + ')' : '') + (i.warna ? ' · ' + i.warna : '') + (i.ukuran ? ' · ' + i.ukuran : '')).join(', '), r.done ? '✅ Diadakan' : '⏳ Belum']) },
    ];
  },
};
RPT.akt = (f, t) => [...RPT.lr(f, t), ...RPT.neraca(f, t), ...RPT.cf(f, t), ...RPT.ns(f, t)];
const RTABS = [['lr', 'Laba Rugi'], ['neraca', 'Neraca'], ['cf', 'Arus Kas'], ['ns', 'Neraca Saldo'], ['gl', 'Buku Besar'], ['jual', 'Penjualan'], ['kpi', 'EC/AO/Omset Sales'], ['piutang', 'Piutang'], ['utang', 'Utang'], ['stok', 'Stok'], ['kanvas', 'Kanvas'], ['absen', 'Absensi'], ['preq', 'Diminta outlet']];
// grafik untuk tab "EC/AO/Omset Sales": s = section (judul+rows mentah), i = indeks section (0: per salesman, 1: AO by SKU)
function kpiChartH(s, i) {
  const clkU = (x) => `kpiSalesDetail('${esc(x.l).replace(/'/g, '')}')`;
  if (i == 0) {
    const rows = s.rows.filter((r) => typeof r[3] == 'number'); if (!rows.length) return '';
    return `<div class="cd"><h3>📊 Omset per Salesman</h3>${bars(rows.map((r) => ({ l: r[0], v: r[3] })), rp, clkU)}</div>
<div class="cd"><h3>🏪 AO (Outlet Aktif) per Salesman</h3>${bars(rows.map((r) => ({ l: r[0], v: r[2] })), (v) => v + ' outlet', clkU)}</div>
<div class="cd"><h3>🧾 EC (Effective Call) per Salesman</h3>${bars(rows.map((r) => ({ l: r[0], v: r[1] })), (v) => v + ' nota', clkU)}</div>`;
  }
  if (i == 1) {
    const rows = s.rows.filter((r) => typeof r[1] == 'number').slice(0, 15); if (!rows.length) return '';
    return `<div class="cd"><h3>📦 AO by SKU — Top 15 Produk</h3>${bars(rows.map((r) => ({ l: r[0], v: r[1], pid: r[4] })), (v) => v + ' outlet', (x) => `kpiSkuDetail('${esc(x.pid).replace(/'/g, '')}')`)}</div>`;
  }
  return '';
}
const cellH = (v, f) => (v === '' || v == null ? '' : typeof v == 'string' ? esc(v) : f == 'm' ? rp(v) : f == 'q' ? Number(v).toLocaleString('id-ID') : f == 'd' ? dstr(v) : esc(v));
// cari outlet dari namanya persis seperti yang tampil di laporan (laporan hanya menyimpan nama, bukan id)
const outletByName = (n) => (S.c || []).find((c) => c.n === n);
function tblH(s) {
  const fm = s.fmt || s.head.map((_, i) => (i ? 'm' : 't')), nh = s.head.length, outCol = s.head[0] == 'Outlet';
  return `<div class="ov"><table><tr>${s.head.map((h, i) => `<th class="${fm[i] != 't' ? 'n' : ''}">${esc(h)}</th>`).join('')}</tr>${s.rows.map((r, idx) => {
    const fl = r.length > nh ? r[nh] : ''; if (fl == 'h') return `<tr><td colspan="${nh}" class="mu bo">${esc(r[0])}</td></tr>`;
    const oc = outCol && fl != 'b' ? outletByName(r[0]) : null;
    const click = s.rowFn && fl != 'b' ? s.rowFn(r, idx) : '';
    return `<tr class="${fl == 'b' ? 'bo' : ''}${click ? ' clk' : ''}"${click ? ` onclick="${click}"` : ''}>${s.head.map((_, i) => i == 0 && oc ? `<td><a href="#" class="olk" onclick="outletDetail('${esc(oc.id)}');return false">${esc(r[0])}</a></td>` : `<td class="${fm[i] != 't' ? 'n' : ''}">${cellH(r[i], fm[i])}</td>`).join('')}</tr>`;
  }).join('') || `<tr><td colspan="${nh}" class="mu">Tidak ada data</td></tr>`}</table></div>`;
}
// drill-down: detail outlet (EC & AO) untuk satu salesman, dari tab "EC/AO/Omset Sales"
function kpiSalesDetail(u) {
  const byO = {};
  for (const s of salesIn(PF, PT)) {
    if (s.u != u) continue; const net = netSale(s);
    const o = byO[s.cu] || (byO[s.cu] = { ec: 0, omz: 0, last: 0 });
    o.ec++; o.omz += net; if (s.t > o.last) o.last = s.t;
  }
  const list = Object.entries(byO).map(([cid, x]) => { const c = cust(cid); return { id: cid, n: c ? c.n : '(outlet dihapus)', ok: !!c, ec: x.ec, omz: x.omz, last: x.last }; }).sort((a, b) => b.omz - a.omz);
  const ao = list.filter((x) => x.omz > 0).length, ec = list.reduce((a, x) => a + x.ec, 0);
  modal(`<h3>${esc(u)}</h3><small>EC ${ec} · AO ${ao} outlet · ${perLabel()}</small><div class="ov" style="margin-top:8px"><table><tr><th>Outlet</th><th class="n">EC</th><th class="n">Omset</th><th class="n">Terakhir</th></tr>${list.map((x) => `<tr><td>${x.ok ? `<a href="#" class="olk" onclick="outletDetail('${esc(x.id)}');return false">${esc(x.n)}</a>` : esc(x.n)}</td><td class="n">${x.ec}</td><td class="n">${rp(x.omz)}</td><td class="n">${dstr(x.last)}</td></tr>`).join('') || `<tr><td colspan="4" class="mu">Tidak ada data</td></tr>`}</table></div>`);
}
// drill-down: detail outlet pembeli satu SKU, dari tab "EC/AO/Omset Sales"
function kpiSkuDetail(pid) {
  const p = prod(pid), byO = {};
  for (const s of salesIn(PF, PT)) for (const i of s.L) {
    if (i.id != pid) continue; const left = i.q - (i.rq || 0); if (left <= 0) continue;
    const o = byO[s.cu] || (byO[s.cu] = { qty: 0, omz: 0, u: new Set() });
    o.qty += left; o.omz += (i.p * i.q - i.dd) * (left / i.q); if (s.u) o.u.add(s.u);
  }
  const list = Object.entries(byO).map(([cid, x]) => { const c = cust(cid); return { id: cid, n: c ? c.n : '(outlet dihapus)', ok: !!c, qty: x.qty, omz: x.omz, sales: [...x.u].join(', ') }; }).sort((a, b) => b.omz - a.omz);
  modal(`<h3>${esc(p ? p.n : '?')}</h3><small>AO ${list.length} outlet · ${perLabel()}</small><div class="ov" style="margin-top:8px"><table><tr><th>Outlet</th><th class="n">Qty</th><th class="n">Omset</th><th>Sales</th></tr>${list.map((x) => `<tr><td>${x.ok ? `<a href="#" class="olk" onclick="outletDetail('${esc(x.id)}');return false">${esc(x.n)}</a>` : esc(x.n)}</td><td class="n">${Math.round(x.qty).toLocaleString('id-ID')}</td><td class="n">${rp(x.omz)}</td><td>${esc(x.sales)}</td></tr>`).join('') || `<tr><td colspan="4" class="mu">Tidak ada data</td></tr>`}</table></div>`);
}
const secH = (s) => `<div class="cd"><h3>${esc(s.title)}</h3>${tblH(s)}</div>`;
VW.lap = () => {
  const secs = RT == 'gl' ? RPT.gl(PF, PT, LG) : RPT[RT](PF, PT);
  return `${perBar()}<div class="cd"><div class="seg" style="margin-top:0">${RTABS.map((x) => `<button class="${RT == x[0] ? 'a' : ''}" onclick="RT='${x[0]}';R()">${x[1]}</button>`).join('')}</div>${RT == 'gl' ? `<select onchange="LG=this.value;R()">${Object.keys(AC).map((a) => `<option value="${a}" ${a == LG ? 'selected' : ''}>${a} ${AC[a]}</option>`).join('')}</select>` : ''}${RT == 'piutang' ? `<div class="seg" style="margin-top:8px">${[['due', '📅 Jatuh tempo terdekat'], ['amt', '💰 Piutang terbesar']].map((x) => `<button class="${PSORT == x[0] ? 'a' : ''}" onclick="PSORT='${x[0]}';R()">${x[1]}</button>`).join('')}</div>` : ''}
<div class="wrap" style="margin-top:8px"><button class="gh a" onclick="expXlsx('all')">⬇ Laporan lengkap (Excel)</button><button class="gh" onclick="expXlsx('cur')">Excel: tab ini</button><button class="gh" onclick="expPdf('akt')">PDF akuntansi lengkap</button><button class="gh" onclick="expPdf('cur')">PDF: tab ini</button></div></div>${secs.map((s, i) => secH(s) + (RT == 'kpi' ? kpiChartH(s, i) : '')).join('')}`;
};

/* ============ KEUANGAN: piutang, utang, kas ============ */
function apayModal(id) {
  const a = S.ap.find((x) => x.id == id); if (!a) return; const out = apOut(a);
  const m = modal(`<h3>Bayar utang usaha</h3><small>${esc(a.sup)} · ${esc(a.d)} · sisa <b>${rp(out)}</b></small><input id="pa" type="number" value="${out}"><select id="pm"><option value="Tunai">Dari kas tunai</option><option value="Transfer">Dari bank / transfer</option></select><small id="pbal" class="mu"></small>${(a.ph || []).length ? '<b>Riwayat pembayaran</b>' + a.ph.map((x) => row(`<small>${tstr(x.t)} · ${esc(x.u || '')} · ${esc(x.m)}</small>`, rp(x.amt))).join('') : ''}<button class="pr" id="ok">Bayar</button>`);
  const upd = () => { const ac = payAcc($('#pm', m).value), b = bal(ac), v = num($('#pa', m).value); $('#pbal', m).innerHTML = `Saldo ${ac == '1101' ? 'kas tunai' : 'bank'} sekarang <b>${rp(b)}</b> → setelah bayar <b class="${b - v < 0 ? 'rd' : ''}">${rp(b - v)}</b>${b - v < 0 ? ' · saldo tidak cukup, periksa kembali' : ''}. Otomatis tercatat di Buku Kas, Jurnal, Neraca & Arus Kas.`; };
  m.addEventListener('input', upd); m.addEventListener('change', upd); upd();
  $('#ok', m).onclick = () => { const v = num($('#pa', m).value), pm = $('#pm', m).value; if (v <= 0 || v > out) return toast('Jumlah tidak valid'); emit('apay', { ap: id, amt: v, m: pm }); m.close(); R(); toast('Pembayaran ' + rp(v) + ' dicatat — ' + (pm == 'Tunai' ? 'kas tunai' : 'saldo bank') + ' berkurang otomatis & masuk laporan akuntansi', 4500); };
}
VW.keu = () => {
  const now = Date.now(), inv = S.sales.filter((s) => sOut(s) > 0).sort((a, b) => a.due - b.due), apl = S.ap.filter((a) => apOut(a) > 0).sort((a, b) => a.due - b.due);
  const totAr = inv.reduce((a, s) => a + sOut(s), 0), totAp = apl.reduce((a, x) => a + apOut(x), 0), od = inv.filter((s) => s.due < now).reduce((a, s) => a + sOut(s), 0), C = cashflow(sod(new Date(new Date().getFullYear(), new Date().getMonth(), 1)), 1e15);
  return `${kpi([['Kas', rp(bal('1101')), 'lihat buku kas', "go('kas')"], ['Bank & QRIS', rp(bal('1102')), 'lihat buku kas', "go('kas')"], ['Piutang usaha', rp(totAr), od ? 'jatuh tempo ' + rp(od) : 'lihat rincian', "RT='piutang';go('lap')"], ['Utang usaha', rp(totAp), 'lihat rincian', "RT='utang';go('lap')"], ['Nilai persediaan', rp(stockValue()), 'lihat rincian', "RT='stok';go('lap')"]])}
<div class="cd"><h3>Piutang per outlet (umur)</h3>${tblH(RPT.piutang()[0])}</div>
<div class="cd"><h3>Faktur belum lunas</h3>${inv.map((s) => `<div class="row"><span><b>${esc(s.cn || 'Umum')}</b><br><small>${esc(s.no)} · tempo ${dstr(s.due)}${s.due < now ? ' <b class="rd">lewat ' + Math.floor((now - s.due) / 864e5) + ' hr</b>' : ''}</small></span><span><b>${rp(sOut(s))}</b> <button class="gh" onclick="payModal('${esc(s.no)}')">Terima</button></span></div>`).join('') || '<small class="mu">Semua faktur lunas 🎉</small>'}</div>
<div class="cd"><h3>Utang usaha</h3>${apl.map((a) => `<div class="row"><span><b>${esc(a.sup)}</b><br><small>${esc(a.d)} · tempo ${dstr(a.due)}${a.due < now ? ' <b class="rd">lewat</b>' : ''}</small></span><span><b>${rp(apOut(a))}</b> <button class="gh" onclick="apayModal('${esc(a.id)}')">Bayar</button></span></div>`).join('') || '<small class="mu">Tidak ada utang</small>'}</div>
<div class="cd"><h3>Arus kas bulan ini</h3>${row('Saldo awal', rp(C.open))}${C.rows.map((r) => row(esc(r[0]), rp(r[1]), r[1] < 0 ? 'rd' : '')).join('')}${row('Saldo akhir', rp(C.close), 'bo')}</div>`;
};

/* ============ JURNAL & input akuntansi ============ */
let jQ = '';
VW.jur = () => {
  const t = jQ.toLowerCase(), L = S.j.filter((e) => e.t >= PF && e.t <= PT && (!t || e.d.toLowerCase().includes(t) || e.l.some((x) => (x[0] + AC[x[0]]).toLowerCase().includes(t)))).slice(-80).reverse();
  return `${perBar()}${U.r == 'owner' ? `<div class="cd warn" style="border:2px solid #e74c3c"><div class="row" style="align-items:center;flex-wrap:wrap;gap:8px"><span style="min-width:0"><h3 style="margin:0">⚠️ Reset data</h3><small class="mu">Pilih sendiri: laporan akuntansi &amp; kas, stok, piutang, utang, dan lainnya. Tutup buku periode baru = centang akuntansi, piutang &amp; utang.${S.lastRst ? '<br>Terakhir direset: ' + tstr(S.lastRst) : ''}</small></span><button class="pr d" style="white-space:nowrap" onclick="resetOpen('akun,piutang,utang')">🔄 Reset data</button></div></div>` : ''}
<div class="two"><div class="cd"><h3>Catat beban</h3><div class="fm"><select id="ja">${EXPA.map((a) => `<option value="${a}">${AC[a]}</option>`).join('')}</select><input id="jn" type="number" placeholder="Jumlah"><input id="jk" placeholder="Keterangan"><select id="jm"><option>Tunai</option><option>Transfer</option></select><button class="pr" onclick="addExp()">Simpan beban</button></div></div>
${U.r == 'owner' ? `<div class="cd"><h3>Modal / prive</h3><div class="fm"><select id="ct"><option value="modal">Setoran modal</option><option value="prive">Prive (ambil pemilik)</option></select><input id="cn" type="number" placeholder="Jumlah"><select id="cm"><option>Tunai</option><option>Transfer</option></select><input id="ck" placeholder="Keterangan"><button class="pr" onclick="addCap()">Simpan</button></div></div>` : ''}</div>
<div class="cd"><div class="wrap"><button class="gh a" onclick="manualJournal()">+ Jurnal manual (debit/kredit)</button><button class="gh" onclick="expXlsx('jurnal')">⬇ Jurnal Excel</button><button class="gh" onclick="expPdf('jurnal')">Jurnal PDF</button></div><input style="margin-top:10px" placeholder="Cari keterangan / akun" value="${esc(jQ)}" onchange="jQ=this.value;R()"></div>
<div class="cd"><h3>Jurnal umum (${L.length} terbaru)</h3>${L.map((e) => `<div class="je"><small>#${e.id} · ${tstr(e.t)} · ${esc(e.d)}</small>${e.l.map((x) => `<p class="${x[2] ? 'ind' : ''}"><span>${x[0]} ${AC[x[0]]}</span><b>${rp(x[1] || x[2])}</b></p>`).join('')}</div>`).join('') || '<small class="mu">Tidak ada jurnal pada periode ini</small>'}</div>`;
};
const addExp = () => { const a = $('#ja').value, n = num($('#jn').value); if (n <= 0) return toast('Isi jumlah'); emit('exp', { a, amt: n, d: $('#jk').value.trim() || AC[a], m: $('#jm').value }); toast('Beban dicatat'); R(); };
const addCap = () => { const n = num($('#cn').value); if (n <= 0) return toast('Isi jumlah'); emit('cap', { t2: $('#ct').value, amt: n, d: $('#ck').value.trim(), m: $('#cm').value }); toast('Tersimpan'); R(); };
function manualJournal() {
  const opts = Object.keys(AC).map((a) => `<option value="${a}">${a} ${AC[a]}</option>`).join('');
  const m = modal(`<h3>Jurnal manual</h3><input id="md" placeholder="Keterangan"><div id="ml"></div><button class="gh" id="madd">+ Baris</button><div class="row"><span>Total debit</span><b id="td">0</b></div><div class="row"><span>Total kredit</span><b id="tc">0</b></div><button class="pr" id="ok">Simpan jurnal</button>`, 'w');
  const add = () => { const d = document.createElement('div'); d.className = 'fm2'; d.style.gridTemplateColumns = '1.6fr 1fr 1fr'; d.style.margin = '6px 0'; d.innerHTML = `<select>${opts}</select><input type="number" placeholder="Debit"><input type="number" placeholder="Kredit">`; $('#ml', m).appendChild(d); };
  add(); add(); $('#madd', m).onclick = add;
  const tot = () => { let a = 0, b = 0; $$('#ml .fm2', m).forEach((r) => { const i = $$('input', r); a += num(i[0].value); b += num(i[1].value); }); $('#td', m).textContent = rp(a); $('#tc', m).textContent = rp(b); $('#tc', m).className = a == b && a ? 'gr' : 'rd'; return [a, b]; };
  m.addEventListener('input', tot);
  $('#ok', m).onclick = () => { const [a, b] = tot(); if (!a || a != b) return toast('Total debit harus sama dengan kredit'); const l = $$('#ml .fm2', m).map((r) => { const i = $$('input', r); return [$('select', r).value, num(i[0].value), num(i[1].value)]; }).filter((x) => x[1] || x[2]); emit('jm', { d: $('#md', m).value.trim() || 'Jurnal manual', l }); m.close(); R(); toast('Jurnal tersimpan'); };
}
