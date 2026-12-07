'use strict';
let oKr = '';
/* ============ OUTLET / TOKO LANGGANAN (peta, kredit/tunai, kunjungan) ============ */
let oQ = '', oMap = false, oSort = 'name', MYPOS = null, omap = null;
let oCi = false, oScope = LS.get('jpos:oscope', 'near'), oRad = +LS.get('jpos:orad', 15000) || 15000, posAsk = 0, oLocBusy = false;
const dTo = (c) => (MYPOS && c.lat != null ? haversine(MYPOS.lat, MYPOS.lng, c.lat, c.lng) : null);
// ambil lokasi saat ini (sekali tiap 2 menit) lalu gambar ulang — untuk daftar outlet terdekat
function needPos(cb) { if (MYPOS && Date.now() - (MYPOS.t || 0) < 12e4) return; if (Date.now() - posAsk < 15000) return; posAsk = Date.now(); getPos().then((p) => { if (p) { p.t = Date.now(); MYPOS = p; } (cb || R)(); }); }
// tombol "Perbarui lokasi saya" di peta outlet: paksa ambil titik GPS baru (fresh), tidak menunggu cache 2 menit
async function updMyLoc() { if (oLocBusy) return; oLocBusy = true; R(); const p = await getPos(true); oLocBusy = false; if (p) { p.t = Date.now(); MYPOS = p; } else toast('Lokasi tidak terbaca. Aktifkan GPS & izin lokasi.'); R(); }
const DEF_POS = [-5.1477, 119.4327];
const mapsUrl = (c) => 'https://www.google.com/maps/dir/?api=1&destination=' + c.lat + ',' + c.lng;
const salesNames = () => { const a = new Set(); (S.staff || []).forEach((u) => u.role == 'sales' && a.add(u.name)); (S.users || []).forEach((u) => u.r == 'sales' && a.add(u.n)); S.c.forEach((c) => c.sl && a.add(c.sl)); return [...a].sort(); };
// channel / saluran outlet — daftar baku dipakai di form & dicocokkan otomatis saat impor Excel (lihat chNorm di xls.js)
const OCHAN = ['', 'General Trade', 'Modern Trade', 'HORECA', 'Grosir', 'Online', 'Lainnya'];
let oSel = null; // mode pilih-untuk-hapus di daftar outlet: null = nonaktif, Set berisi id outlet terpilih
function outlets() {
  const t = oQ.toLowerCase();
  let L = S.c.filter((c) => !c.x && (!t || (c.n + ' ' + (c.kd || '') + ' ' + (c.ad || '') + ' ' + (c.sl || '')).toLowerCase().includes(t)));
  if ((U.r == 'sales' || U.r == 'kanvas') && !t) L = L.slice().sort((a, b) => (b.sl == U.n) - (a.sl == U.n));
  const d = (c) => (MYPOS && c.lat != null ? haversine(MYPOS.lat, MYPOS.lng, c.lat, c.lng) : 1e12);
  const OPEN = openCIAll(); if (oCi) L = L.filter((c) => OPEN[c.id]);
  if (oKr == 'kr') L = L.filter((c) => c.term == 'kredit' || outOf(c.id) > 0); else if (oKr == 'ar') L = L.filter((c) => outOf(c.id) > 0);
  if (oScope == 'near' && MYPOS && !t && !oCi && !oKr) L = L.filter((c) => c.lat != null && haversine(MYPOS.lat, MYPOS.lng, c.lat, c.lng) <= oRad);
  if (oSort == 'near' || (oScope == 'near' && MYPOS && oSort == 'name')) L = L.slice().sort((a, b) => d(a) - d(b)); else if (oSort == 'debt') L = L.slice().sort((a, b) => outOf(b.id) - outOf(a.id)); else L = L.slice().sort((a, b) => a.n.localeCompare(b.n));
  const me = openCI(U.n); if (me || Object.keys(OPEN).length) L = L.slice().sort((a, b) => (b.id == (me && me.cid)) - (a.id == (me && me.cid)) || !!OPEN[b.id] - !!OPEN[a.id]); // outlet yang sedang check-in di paling atas
  return L;
}
VW.outlet = () => {
  const L = outlets(), tot = S.c.filter((c) => !c.x).reduce((a, c) => a + outOf(c.id), 0);
  const nKr = S.c.filter((c) => !c.x && (c.term == 'kredit' || outOf(c.id) > 0)).length, nAr = S.c.filter((c) => !c.x && outOf(c.id) > 0).length;
  return `${kpi([['Outlet', S.c.filter((c) => !c.x).length, oKr ? 'ketuk untuk semua' : '', "oKr='';R()", !oKr], ['Kredit aktif', nKr, 'ketuk untuk lihat outlet', "oKr=oKr=='kr'?'':'kr';oSort='debt';R()", oKr == 'kr'], ['Total piutang', rp(tot), nAr + ' outlet', "oKr=oKr=='ar'?'':'ar';oSort='debt';R()", oKr == 'ar'], ['Kunjungan hari ini', S.att.filter((a) => a.k == 'visit' && dkey(a.t) == dkey(Date.now())).length]])}
${oKr ? `<div class="cd fbar"><b>${oKr == 'kr' ? '💳 Outlet kredit' : '🧾 Outlet dengan piutang'} · ${L.length} outlet</b><small class="mu">Total piutang ${rp(L.reduce((a, c) => a + outOf(c.id), 0))} · diurutkan dari piutang terbesar</small><button class="gh" onclick="oKr='';R()">✕ Tampilkan semua outlet</button></div>` : ''}<div class="cd"><div class="wrap" style="margin-bottom:10px"><button class="gh pri" onclick="outletForm()">+ Outlet</button><button class="gh ${oMap ? 'a' : ''}" onclick="oMap=!oMap;R()">🗺 Peta</button><button class="gh" onclick="nearMe()">📍 Outlet terdaftar terdekat</button><button class="gh ${oSort == 'debt' ? 'a' : ''}" onclick="oSort=oSort=='debt'?'name':'debt';R()">Piutang terbesar</button>${pkgHas('xls') && can('xls') ? '<button class="gh" onclick="xlsMenu(\'outlet\')">📊 Excel</button>' : ''}${U.r == 'owner' ? `${MGR(U.r) && typeof pjOpen == 'function' ? '<button class="gh" onclick="pjOpen()">👥 Penanggung jawab</button>' : ''}<button class="gh ${oSel ? 'a' : ''}" onclick="oSelToggle()">🗑 Kelola hapus</button>` : ''}</div>
${oSel ? `<div class="cd fbar" style="margin-bottom:10px"><b>🗑 Mode hapus outlet · ${oSel.size} dipilih</b><div class="wrap" style="margin-top:6px"><button class="gh" onclick="oSelAll()">${oSel.size && oSel.size >= L.length ? 'Batalkan pilih semua' : 'Pilih semua (' + L.length + ')'}</button><button class="gh d" onclick="oDelSel()">Hapus terpilih</button><button class="gh d" onclick="oDelAll()">Hapus SEMUA outlet</button><button class="gh" onclick="oSelToggle()">Batal</button></div></div>` : ''}
${(() => { const n = Object.keys(openCIAll()).length; return `<button class="gh ${oCi ? 'a' : ''}" style="width:100%;margin-bottom:8px;border-color:#10b981" onclick="oCi=!oCi;R()">🟢 Sedang check-in${MGR(U.r) ? ' (semua petugas)' : ''}: <b>${n}</b> outlet${oCi ? ' · tampilkan semua' : ''}</button>`; })()}<div class="seg" style="margin:0 0 8px"><button class="${oScope == 'near' ? 'a' : ''}" onclick="oScope='near';LS.set('jpos:oscope','near');needPos();R()">📍 Terdekat ≤ ${oRad / 1000} km</button><button class="${oScope == 'all' ? 'a' : ''}" onclick="oScope='all';LS.set('jpos:oscope','all');R()">🗂️ Semua outlet (${S.c.filter((c) => !c.x).length})</button></div>
${oScope == 'near' ? `<div class="row" style="margin:0 0 8px"><small class="mu">${MYPOS ? '<b>' + L.length + ' outlet</b> dalam radius ' + oRad / 1000 + ' km dari lokasi Anda' : '📡 Mengambil lokasi Anda…'}</small><select style="width:auto;padding:5px 8px" onchange="oRad=+this.value;LS.set('jpos:orad',oRad);R()">${[5000, 10000, 15000, 20000].map((r) => `<option value="${r}" ${oRad == r ? 'selected' : ''}>${r / 1000} km</option>`).join('')}</select></div>` : ''}
<input placeholder="Cari nama / kode / alamat / sales (semua outlet)" value="${esc(oQ)}" oninput="oQ=this.value;clearTimeout(window.oqT);window.oqT=setTimeout(()=>{R();const i=document.querySelector('#oqi');if(i){i.focus();i.setSelectionRange(i.value.length,i.value.length)}},300)" id="oqi">${oMap ? `<div class="row" style="margin:10px 0 0"><small class="mu">${MYPOS ? '📍 Lokasi saya ' + (MYPOS.acc ? '± ' + Math.round(MYPOS.acc) + ' m' : '') + (MYPOS.t ? ' · ' + agoTxt(MYPOS.t) : '') : '📡 Mencari lokasi…'}</small><button class="gh" id="obtnloc" ${oLocBusy ? 'disabled' : ''} onclick="updMyLoc()">${oLocBusy ? '📡 Mencari…' : '🧭 Perbarui lokasi saya'}</button></div><div class="map" id="omap" style="margin-top:6px;height:400px"></div>` + mapLegend() : ''}</div>
${L.map((c) => { const out = outOf(c.id), od = overdue(c.id), d = MYPOS && c.lat != null ? haversine(MYPOS.lat, MYPOS.lng, c.lat, c.lng) : null; const st = outStat(c), ci = openCIAll()[c.id]; return `<div class="cd ${ci ? 'cihl' : ''}">${ci ? `<div class="cibadge">🟢 SEDANG CHECK-IN · ${ci.map((x) => esc(x.u == U.n ? 'Anda' : x.u) + ' sejak ' + hm(x.t)).join(', ')}</div>` : ''}${oSel ? `<label class="row" style="margin:0 0 6px;gap:8px"><input type="checkbox" style="width:auto" ${oSel.has(c.id) ? 'checked' : ''} onchange="oSel.has('${c.id}')?oSel.delete('${c.id}'):oSel.add('${c.id}');R()"> Pilih outlet ini</label>` : ''}${c.img ? `<img src="${c.img}" class="othumb" alt="">` : ''}<div class="row"><b><i class="odot" title="${esc(st.vis)}" style="background:${st.fill};box-shadow:0 0 0 ${st.ring == '#ffffff' ? 1 : 3}px ${st.ring == '#ffffff' ? '#0002' : st.ring}"></i>${esc(c.n)}</b>${c.kd ? ' <small class="kd">' + esc(c.kd) + '</small>' : ''}<span>${c.ch ? '<span class="chip">' + esc(c.ch) + '</span> ' : ''}${c.term == 'kredit' ? '<span class="chip g">Kredit</span>' : '<span class="chip">Tunai</span>'}${od ? ' <span class="chip r">Jatuh tempo</span>' : ''}</span></div><small>${esc(c.ad || 'Alamat belum diisi')}${c.ph ? ' · ' + esc(c.ph) : ''}${c.sl ? ' · Sales: ' + esc(c.sl) : ''}${d != null ? ' · ' + distStr(d) : ''}<br><span style="color:${st.fill}">● ${st.days == null ? 'belum pernah dikunjungi' : st.days + ' hari sejak kunjungan terakhir'}</span>${st.kr ? ' · <b style="color:' + st.ring + '">' + esc(st.kr) + '</b>' : ''}</small><br>${c.term == 'kredit' ? `<div class="row"><small>Limit ${rp(c.lim)} · Piutang ${rp(out)}</small><b class="${c.lim - out < 0 ? 'rd' : 'gr'}">Sisa ${rp(c.lim - out)}</b></div>` : out ? `<small class="or">Piutang ${rp(out)}</small>` : ''}<div class="wrap" style="margin-top:8px"><button class="gh a" onclick="orderFor('${c.id}')">Order</button><button class="gh" onclick="visitOutlet('${c.id}')">${pkgHas('cek') && can('cek') && (openCI(U.n) || {}).cid == c.id ? 'Check-out' : 'Check-in'}</button>${c.lat != null ? `<a class="gh" style="text-decoration:none;color:inherit" href="${esc(mapsUrl(c))}" target="_blank" rel="noopener">Navigasi</a>` : ''}<button class="gh" onclick="outletDetail('${c.id}')">Detail</button></div></div>`; }).join('') || '<div class="cd mu">Belum ada outlet. Tambahkan toko langganan pertama Anda.</div>'}`;
};
VW.outlet.after = () => { if (oMap) drawMap(); needPos(); }; // langsung (bukan setTimeout) agar tidak ada jeda yang bisa balapan dengan render berikutnya (penyebab peta kadang blank) — lokasi saya selalu disegarkan agar tampil di peta & jarak ke outlet akurat
async function nearMe() { toast('Mencari lokasi…', 1500); MYPOS = await getPos(); if (MYPOS) MYPOS.t = Date.now(); if (!MYPOS) return toast('Lokasi tidak tersedia. Aktifkan GPS & izin lokasi.'); oSort = 'near'; R(); }
function orderFor(id) { cCu = id; const c = cust(id); cPay = c && c.term == 'kredit' ? 'Piutang' : 'Tunai'; V = 'pos'; R(); }
// hapus outlet massal/terpilih (soft-delete, sama seperti hapus satuan — owner saja, outlet dengan piutang berjalan dilewati)
function oSelToggle() { oSel = oSel ? null : new Set(); R(); }
function oSelAll() { const L = outlets(); if (oSel.size && oSel.size >= L.length) oSel.clear(); else L.forEach((c) => oSel.add(c.id)); R(); }
function oDelMany(ids) {
  let del = 0, skip = 0; for (const id of ids) { if (outOf(id) > 0) { skip++; continue; } emit('cu', { c: { id, x: 1 } }); del++; }
  toast(del + ' outlet dihapus' + (skip ? ', ' + skip + ' dilewati (masih ada piutang)' : ''), 4500); R();
}
function oDelSel() { if (!oSel || !oSel.size) return toast('Pilih outlet dulu'); if (!confirm('Hapus ' + oSel.size + ' outlet terpilih? Outlet dengan piutang berjalan akan dilewati.')) return; const ids = [...oSel]; oSel = null; oDelMany(ids); }
function oDelAll() { const L = S.c.filter((c) => !c.x); if (!L.length) return toast('Tidak ada outlet'); if (!confirm('Hapus SEMUA ' + L.length + ' outlet? Outlet dengan piutang berjalan akan dilewati. Tindakan ini tidak bisa dibatalkan.')) return; oSel = null; oDelMany(L.map((c) => c.id)); }
function leafletOk() { return typeof L !== 'undefined' && L.map; }
const mapPin = () => L.divIcon({ className: '', html: '<div style="width:22px;height:22px;border-radius:50% 50% 50% 0;transform:rotate(-45deg);background:#27407e;border:3px solid #fff;box-shadow:0 2px 6px #0006"></div>', iconSize: [22, 22], iconAnchor: [11, 22] });
// tile.openstreetmap.org (server resmi OSM) sering menolak/blokir trafik dari aplikasi (muncul abu-abu/putih kosong,
// bukan error) karena kebijakan mereka melarang penggunaan bulk dari aplikasi tanpa pengaturan khusus. Pakai CARTO
// (basemaps.cartocdn.com) sebagai gantinya — gratis, boleh dipakai aplikasi, dan datanya tetap dari OpenStreetMap.
// Catatan riwayat: tile.openstreetmap.org (server resmi OSM) memblokir trafik aplikasi (peta kosong/putih,
// v1.86), lalu diganti ke CARTO (basemaps.cartocdn.com) — tapi CARTO sekarang mewajibkan API key untuk
// tile basemap mereka juga (muncul watermark "API KEY REQUIRED" di peta, v1.87). Pakai Esri World Street Map
// sebagai gantinya — gratis, tanpa API key, dan jadi standar fallback umum untuk aplikasi yang kena blokir OSM.
function tiles(m) { if (!navigator.onLine && !tiles.w) { tiles.w = 1; toast('Offline: gambar peta dasar butuh internet. Titik outlet, jarak & check-in tetap berfungsi.', 4500); } try { window.L.tileLayer('https://server.arcgisonline.com/ArcGIS/rest/services/World_Street_Map/MapServer/tile/{z}/{y}/{x}', { maxZoom: 19, attribution: 'Tiles © Esri — Source: Esri, HERE, Garmin, FAO, NOAA, USGS, © OpenStreetMap contributors, GIS User Community' }).addTo(m); } catch (e) { } mapFix(m); }
// Peta Leaflet kadang tampil kosong/putih kalau ukuran kontainernya belum pasti saat peta dibuat (baru disisipkan ke layar),
// atau ubin lambat termuat di sinyal lemah. Dipanggil sesudah SETIAP peta dibuat di seluruh aplikasi, mencoba beberapa kali.
function mapFix(map) { if (!map) return; [150, 450, 1200].forEach((ms) => setTimeout(() => { try { if (map && document.body.contains(map._container)) map.invalidateSize(); } catch (e) { } }, ms)); }
/* status titik outlet di peta: isi = lama tidak dikunjungi, cincin = status kredit */
function lastAct(cid) { let t = 0; for (const a of S.att) if (a.k == 'visit' && a.cid == cid && a.t > t) t = a.t; for (const s of S.sales) if (s.cu == cid && s.t > t) t = s.t; return t; }
const OSTAT = [['ok', '#10b981', 'Dikunjungi ≤ 7 hari'], ['d7', '#facc15', 'Tidak dikunjungi > 7 hari'], ['d14', '#f97316', 'Tidak dikunjungi > 14 hari'], ['d30', '#6b7280', 'Tidak dikunjungi > 30 hari / belum pernah']];
function outStat(c) {
  const t = lastAct(c.id), d = t ? (Date.now() - t) / 864e5 : 999, v = d <= 7 ? OSTAT[0] : d <= 14 ? OSTAT[1] : d <= 30 ? OSTAT[2] : OSTAT[3];
  let open = 0, late = 0; for (const s of S.sales) { if (s.cu != c.id || s.cod) continue; const o = sOut(s); if (o > 0) { open += o; if (s.due && s.due < Date.now()) late += o; } } // nota kredit (bukan bayar-di-tempat)
  const od = late > 0, kr = !od && open > 0;
  return { fill: v[1], vis: v[2], days: t ? Math.floor(d) : null, ring: od ? '#dc2626' : kr ? '#2a4890' : '#ffffff', kr: od ? 'Kredit lewat jatuh tempo ' + rp(late) : kr ? 'Ada nota kredit belum lunas ' + rp(open) : '' };
}
const mapLegend = () => `<div class="mlg">${OSTAT.map((x) => `<span><i style="background:${x[1]}"></i>${x[2]}</span>`).join('')}<span><i style="background:#fff;box-shadow:0 0 0 3px #2a4890"></i>Cincin ungu: ada nota kredit</span><span><i style="background:#fff;box-shadow:0 0 0 3px #dc2626"></i>Cincin merah: kredit overdue</span></div>`;
function drawMap() {
  const el = $('#omap'); if (!el) return;
  if (!leafletOk()) { el.innerHTML = '<p class="mu" style="padding:14px">Peta tidak tersedia.</p>'; return; }
  if (omap) { try { omap.remove(); } catch (e) { } omap = null; }
  const L2 = S.c.filter((c) => !c.x && c.lat != null);
  omap = L.map(el).setView(L2.length ? [L2[0].lat, L2[0].lng] : (MYPOS || DEF_POS), 12); tiles(omap);
  const g = L.featureGroup(L2.map((c) => {
    const st = outStat(c), d = MYPOS ? Math.round(haversine(MYPOS.lat, MYPOS.lng, c.lat, c.lng)) : null, inRange = d != null && d <= CIR();
    const ciLbl = pkgHas('cek') && can('cek') && (openCI(U.n) || {}).cid == c.id ? 'Check-out' : '📍 Check-in di sini';
    return L.circleMarker([c.lat, c.lng], { radius: 10, color: st.ring, weight: st.ring == '#ffffff' ? 2 : 4, fillColor: st.fill, fillOpacity: 1 }).bindPopup(() => `<div class="jwp"><b>${esc(c.n)}</b>${c.kd ? ' <span class="m">' + esc(c.kd) + '</span>' : ''}
<div class="m">${st.days == null ? 'Belum pernah dikunjungi' : 'Dikunjungi ' + st.days + ' hr lalu'}${d != null ? ' · ' + distStr(d) + (inRange ? ' <span style="color:#059669">✓ radius</span>' : '') : ''}</div>${st.kr ? `<div style="color:#7c3aed">${st.kr}</div>` : ''}
${typeof kjOutletSugH == 'function' ? kjOutletSugH(c) : ''}
<div class="bt"><button class="gh a" onclick="visitOutlet('${esc(c.id)}')">${ciLbl.replace('Check-in di sini', 'Check-in')}</button>${typeof kjOrderC == 'function' && can('pos') && kjOutletModel().by[c.id] && kjOutletModel().by[c.id].items.length ? `<button class="gh" onclick="kjOrderC('${esc(c.id)}')">🛒 Order</button>` : ''}<a class="gh" href="${esc(mapsUrl(c))}" target="_blank" rel="noopener">🧭</a></div></div>`, { maxWidth: 230, minWidth: 190, maxHeight: 175, autoPanPaddingTopLeft: [50, 10], autoPanPaddingBottomRight: [10, 10], className: 'jwpop' });
  }).concat(MYPOS ? [L.circleMarker([MYPOS.lat, MYPOS.lng], { radius: 8, color: '#fff', weight: 3, fillColor: '#2563eb', fillOpacity: 1 }).bindTooltip('📍 Lokasi saya', { permanent: true, direction: 'top', className: 'tmt' }).bindPopup('Lokasi saya saat ini' + (MYPOS.acc ? ' · akurasi ±' + Math.round(MYPOS.acc) + ' m' : ''))] : [])).addTo(omap);
  if (g.getLayers().length) omap.fitBounds(g.getBounds().pad(0.2), { maxZoom: 15 });
  setTimeout(() => { try { omap && document.body.contains(omap._container) && omap.invalidateSize(); } catch (e) { } }, 200);
}
function outletForm(id, cb) {
  const c = id ? cust(id) : null, boss = U.r == 'owner';
  let loc = c && c.lat != null ? { lat: c.lat, lng: c.lng } : null;
  const m = modal(`<h3>${c ? 'Edit' : 'Tambah'} outlet / toko langganan</h3>

<input id="on" placeholder="Nama toko *" value="${esc(c ? c.n : '')}"><div class="fm2"><input id="op" type="tel" placeholder="Telepon / WA" value="${esc(c ? c.ph || '' : '')}"><input id="oa" placeholder="Alamat" value="${esc(c ? c.ad || '' : '')}"></div><div class="fm2"><select id="och">${OCHAN.map((x) => `<option value="${esc(x)}" ${c && c.ch == x ? 'selected' : ''}>${x || 'Channel outlet'}</option>`).join('')}</select><input id="oc" placeholder="Catatan" value="${esc(c ? c.note || '' : '')}"></div>
${c && c.xp ? `<small class="mu">Riwayat pembelian di distributor lain (dari impor): <b>${rp(c.xp)}</b> — dipakai sebagai acuan limit kredit.</small>` : ''}
<div class="row" style="margin:0;gap:10px"><button class="gh a" id="oph" style="flex:1">📸 ${c && c.img ? 'Foto ulang outlet' : 'Foto outlet (kamera)'}${c || !['sales', 'kanvas', 'dropping'].includes(U.r) ? '' : ' *'}</button><img id="opi" src="${c && c.img ? c.img : ''}" style="width:70px;height:70px;object-fit:cover;border-radius:12px;${c && c.img ? '' : 'display:none'}"></div><small class="mu">Foto diambil langsung dari kamera (tidak bisa dari galeri), diberi stempel waktu.</small>
<div><b>Titik lokasi</b> <small class="mu">ketuk peta atau geser pin</small></div><div class="map" id="fmap"></div>
<div class="fm2"><input id="ola" type="number" step="any" placeholder="Latitude" value="${loc ? loc.lat : ''}"><input id="oln" type="number" step="any" placeholder="Longitude" value="${loc ? loc.lng : ''}"></div><button class="gh a" id="gps">📍 Ambil titik GPS outlet (akurat)</button><small id="gacc" class="mu">Berdiri tepat di depan pintu outlet saat mengambil titik. Pin bisa digeser bila perlu.</small>
${boss ? `<div class="seg"><button data-t="cash" class="${!c || c.term != 'kredit' ? 'a' : ''}">Tunai saja</button><button data-t="kredit" class="${c && c.term == 'kredit' ? 'a' : ''}">Boleh kredit</button></div><div class="fm2" id="kr"><input id="ol" type="number" placeholder="Limit kredit (Rp)" value="${c ? c.lim || '' : ''}"><input id="ot" type="number" placeholder="Tempo (hari)" value="${c ? c.tempo || S.set.tempo : S.set.tempo || 30}"></div>` : `<small class="mu">${c ? '' : 'Outlet baru dimulai sebagai tunai saja. '}Fasilitas kredit & limit hanya diatur oleh pemilik toko (owner).</small>`}${MGR(U.r) ? `<select id="os"><option value="">— sales penanggung jawab —</option>${salesNames().map((n) => `<option ${c && c.sl == n ? 'selected' : ''}>${esc(n)}</option>`).join('')}</select>` : ''}
<button class="pr" id="ok">Simpan</button>${c && boss ? '<button class="gh d" id="del">Hapus outlet</button>' : ''}`, 'w');
  let term = c ? c.term : 'cash', mk = null, mp = null;
  const setLoc = (la, ln, ctr) => { loc = { lat: +(+la).toFixed(6), lng: +(+ln).toFixed(6) }; $('#ola', m).value = loc.lat; $('#oln', m).value = loc.lng; if (mp) { if (mk) mk.setLatLng([loc.lat, loc.lng]); else { mk = L.marker([loc.lat, loc.lng], { icon: mapPin(), draggable: true }).addTo(mp); mk.on('dragend', () => { const p = mk.getLatLng(); setLoc(p.lat, p.lng); }); } if (ctr) mp.setView([loc.lat, loc.lng], Math.max(mp.getZoom(), 16)); } };
  if (leafletOk()) { mp = L.map($('#fmap', m)).setView(loc ? [loc.lat, loc.lng] : MYPOS ? [MYPOS.lat, MYPOS.lng] : DEF_POS, loc ? 16 : 12); tiles(mp); mp.on('click', (e) => setLoc(e.latlng.lat, e.latlng.lng)); if (loc) setLoc(loc.lat, loc.lng); setTimeout(() => mp.invalidateSize(), 250); } else $('#fmap', m).outerHTML = '<small class="mu">Peta tidak tersedia — isi koordinat manual.</small>';
  const sync2 = () => { const la = parseFloat($('#ola', m).value), ln = parseFloat($('#oln', m).value); if (!isNaN(la) && !isNaN(ln)) setLoc(la, ln, true); };
  $('#ola', m).onchange = sync2; $('#oln', m).onchange = sync2;
  let from = '', sugLy = null, SG = [];
  const fillAddr = async (p) => { if ($('#oa', m).value.trim()) return; const a = await revGeo(p); if (a && !$('#oa', m).value.trim()) $('#oa', m).value = a; };
  let gpsBusy = false, gAcc = null;
  const gpsNow = async (quiet) => {
    if (gpsBusy) return; gpsBusy = true; const b = $('#gps', m); if (b) { b.disabled = true; b.textContent = '📡 Mengunci GPS… tetap diam di depan outlet'; }
    const p = await precisePos(15, 20000, (x, n) => { const bb = $('#gps', m); if (bb) bb.textContent = '📡 Akurasi ±' + Math.round(x.acc || 0) + ' m · ' + n + ' pembacaan…'; if (!loc || (x.acc || 1e9) < (gAcc || 1e9)) setLoc(x.lat, x.lng, true); });
    gpsBusy = false; const bb = $('#gps', m);
    if (!p) { if (bb) { bb.disabled = false; bb.textContent = '📍 Ambil titik GPS outlet (akurat)'; } if (!quiet) toast('GPS tidak terbaca. Nyalakan Lokasi (mode akurasi tinggi) & izinkan aplikasi, lalu coba di luar ruangan.', 6000); return null; }
    gAcc = Math.round(p.acc || 0); MYPOS = p; setLoc(p.lat, p.lng, true); fillAddr(p);
    if (bb) { bb.disabled = false; bb.innerHTML = (gAcc <= 25 ? '✅' : gAcc <= 60 ? '⚠️' : '❌') + ' Titik terkunci · akurasi ±' + gAcc + ' m · <u>ulangi</u>'; }
    const h = $('#gacc', m); if (h) h.innerHTML = gAcc <= 25 ? '<span class="gr">Akurasi sangat baik.</span>' : gAcc <= 60 ? '<span class="or">Akurasi cukup. Untuk lebih tepat, berdiri di luar bangunan lalu ulangi.</span>' : '<span class="rd">Akurasi buruk (±' + gAcc + ' m). Keluar ruangan / dekati jalan, nyalakan mode akurasi tinggi, lalu ulangi.</span>';
    return p;
  };
  $('#gps', m).onclick = () => gpsNow();
  let oPh = null; $('#oph', m).onclick = async () => { const ph = await selfie((($('#on', m).value || 'Outlet').trim()) + ' · ' + U.n + ' · ' + tstr(Date.now()), 'environment'); if (ph) { oPh = ph; const i = $('#opi', m); i.src = ph; i.style.display = 'block'; } };
  const pick = (i) => { const x = SG[i]; if (!x) return; $('#on', m).value = x.n; if (x.ph) $('#op', m).value = x.ph; $('#oa', m).value = x.ad || ''; from = 'Dari peta: ' + (SHOPT[x.type] || x.type || 'toko'); if (!$('#oc', m).value) $('#oc', m).value = from; setLoc(x.lat, x.lng, true); if (!x.ad) fillAddr(x); $$('#sug button', m).forEach((b) => b.classList.toggle('on', +b.dataset.i == i)); toast('Diisi dari peta: ' + x.n); };
  const loadSug = async () => {
    const el = $('#sug', m); if (!el) return; SCAN.fr = +$('#srad', m).value;
    let p = MYPOS && Date.now() - (MYPOS.t || 0) < 3e5 ? MYPOS : null; if (!p) { el.innerHTML = '<p class="mu">📡 Mengambil lokasi GPS…</p>'; p = await gpsNow(true); if (p) p.t = Date.now(); } else if (!loc) setLoc(p.lat, p.lng, true), fillAddr(p);
    if (!p) { el.innerHTML = '<p class="rd">GPS tidak terbaca. Aktifkan lokasi (GPS) & izinkan aplikasi, lalu <a onclick="this.closest(\'.md\').querySelector(\'#srad\').dispatchEvent(new Event(\'change\'))">coba lagi</a>.</p>'; return; }
    el.innerHTML = `<p class="mu">🔎 Mencari toko di peta dalam radius ${distStr(SCAN.fr)}…</p>`;
    try { SG = (await osmShops(p, SCAN.fr, false)).filter((x) => !x.dup).slice(0, 60); } catch (e) { el.innerHTML = '<p class="rd">' + esc(e.message) + '</p>'; return; }
    if (!$('#sug', m)) return;
    el.innerHTML = SG.length ? `<small class="mu">${SG.length} potensi outlet · terdekat lebih dulu</small>` + SG.map((x, i) => `<button data-i="${i}"><i>🏪</i><span><b>${esc(x.n)}</b><small class="mu">${esc(SHOPT[x.type] || x.type || 'Toko')} · ${distStr(x.d)}${x.ad ? ' · ' + esc(x.ad) : ''}</small></span><small class="gh a" style="flex:none">Pakai</small></button>`).join('') + `<button class="gh" id="sgall" style="justify-content:center">📋 Tambah banyak sekaligus…</button>` : '<p class="mu">Belum ada toko tercatat di peta pada radius ini. Coba radius lebih besar, atau isi manual.</p>';
    $$('#sug [data-i]', m).forEach((b) => (b.onclick = () => pick(+b.dataset.i)));
    const ga = $('#sgall', m); if (ga) ga.onclick = () => { m.close(); SCAN.r = SCAN.fr; scanOutlets(true); };
    if (mp) { if (sugLy) mp.removeLayer(sugLy); sugLy = window.L.featureGroup(SG.map((x, i) => window.L.circleMarker([x.lat, x.lng], { radius: 6, color: '#fff', weight: 2, fillColor: '#ff5d73', fillOpacity: 0.9 }).bindTooltip(esc(x.n)).on('click', () => pick(i)))).addTo(mp); }
  };
  if (!c && !loc) gpsNow(true); // outlet baru: langsung ambil titik GPS akurat
  $$('.seg button', m).forEach((b) => (b.onclick = () => { term = b.dataset.t; $$('.seg button', m).forEach((x) => x.classList.toggle('a', x == b)); $('#kr', m).style.display = term == 'kredit' ? 'grid' : 'none'; }));
  if (boss) $('#kr', m).style.display = term == 'kredit' ? 'grid' : 'none';
  $('#ok', m).onclick = () => {
    const n = $('#on', m).value.trim(); if (!n) return toast('Nama toko wajib diisi');
    if (!c && !oPh && ['sales', 'kanvas', 'dropping'].includes(U.r)) return toast('Ambil foto outlet dulu (tombol 📸)');
    if (loc && !posOk(loc)) return toast('Titik GPS tidak valid (0,0). Ambil ulang titik GPS outlet.');
    if (!c && !loc && !confirm('Outlet belum punya titik GPS. Check-in dan pengantaran butuh titik. Simpan tanpa titik?')) return;
    if (gAcc > 60 && !confirm('Akurasi titik GPS masih ±' + gAcc + ' m (kurang tepat). Tetap simpan?')) return;
    const d = { id: c ? c.id : 'c' + uid(), n, ph: $('#op', m).value.trim(), ad: $('#oa', m).value.trim(), ch: $('#och', m).value, note: $('#oc', m).value.trim(), lat: loc ? loc.lat : null, lng: loc ? loc.lng : null }; if (oPh) d.img = oPh;
    if (boss) { d.term = term; d.lim = term == 'kredit' ? num($('#ol', m).value) : 0; d.tempo = num($('#ot', m).value) || 30; }
    if (MGR(U.r) && $('#os', m)) d.sl = $('#os', m).value;
    emit('cu', { c: d }); m.close(); toast('Outlet disimpan'); if (typeof cb == 'function') cb(d.id); else R();
  };
  const del = $('#del', m); if (del) del.onclick = () => { if (outOf(c.id)) return toast('Masih ada piutang ' + rp(outOf(c.id)) + ', lunasi dulu'); if (confirm('Hapus outlet ' + c.n + '?')) { emit('cu', { c: { id: c.id, x: 1 } }); m.close(); R(); } };
  if (MGR(U.r) && !(S.staff || []).length && S.srv && canNet()) api('/api/staff').then((r) => { S.staff = r.staff; save(); const sel = $('#os', m); if (sel) { const cur = sel.value; sel.innerHTML = '<option value="">— sales penanggung jawab —</option>' + salesNames().map((n) => `<option ${cur == n ? 'selected' : ''}>${esc(n)}</option>`).join(''); } }).catch(() => { });
}
async function visitOutlet(id) {
  if (pkgHas('cek') && can('cek')) { const cur = openCI(U.n); return cur && cur.cid == id ? checkOut() : checkIn(id); }
  const c = cust(id); toast('Mengambil lokasi…', 1500); const p = await getPos(); MYPOS = p || MYPOS;
  const dist = p && c.lat != null ? Math.round(haversine(p.lat, p.lng, c.lat, c.lng)) : null;
  const canSetLL = p && c.lat == null; // outlet belum punya titik — tawarkan isi otomatis dari lokasi saat kunjungan ini
  const m = modal(`<h3>Check-in kunjungan</h3><b>${esc(c.n)}</b><small>${p ? (dist != null ? 'Jarak Anda ke outlet: <b class="' + (dist > 200 ? 'rd' : 'gr') + '">' + distStr(dist) + '</b>' + (dist > 200 ? ' (jauh dari titik outlet)' : '') : 'Outlet belum punya titik lokasi') : '<span class="rd">Lokasi GPS tidak tersedia — kunjungan dicatat tanpa lokasi</span>'}</small>${canSetLL ? '<label class="row" style="margin:6px 0;gap:8px"><input type="checkbox" id="vsetll" checked style="width:auto"> Simpan lokasi saya sekarang sebagai titik outlet ini</label>' : ''}<input id="vn" placeholder="Catatan kunjungan (stok, keluhan, janji bayar)"><button class="pr" id="ok">Simpan check-in</button>`);
  $('#ok', m).onclick = () => { if (canSetLL && $('#vsetll', m) && $('#vsetll', m).checked) emit('cu', { c: { id: c.id, lat: p.lat, lng: p.lng } }); emit('visit', { cid: id, cn: c.n, lat: p ? p.lat : null, lng: p ? p.lng : null, dist, note: $('#vn', m).value.trim() }); m.close(); toast('Kunjungan dicatat' + (canSetLL && $('#vsetll', m) && $('#vsetll', m).checked ? ' · titik outlet tersimpan' : ''), 2600); R(); };
}
// ---------- produk yang diminta outlet tapi belum ada / belum dijual (bahan evaluasi pemilik mengadakan barang) ----------
const PREQCAT = ['', '< Rp25rb', 'Rp25rb–50rb', 'Rp50rb–100rb', 'Rp100rb–250rb', 'Rp250rb–500rb', '> Rp500rb'];
function preqForm(cid, cn) {
  const m = modal(`<h3>📝 Barang diminta outlet</h3><small class="mu">${esc(cn)} · dicatat sebagai bahan evaluasi pemilik untuk mengadakan barang baru.</small>
${[0, 1, 2, 3].map((i) => `<div class="shrow" style="grid-template-columns:1fr 1fr" id="pr${i}"><input id="pn${i}" placeholder="Nama barang${i ? ' (opsional)' : ' *'}"><select id="pc${i}">${PREQCAT.map((c) => `<option value="${esc(c)}">${c || 'Kategori harga'}</option>`).join('')}</select><input id="pw${i}" placeholder="Warna (opsional)"><input id="pu${i}" placeholder="Ukuran (opsional)"></div>`).join('<hr style="border:none;border-top:1px solid #0001;margin:4px 0">')}
<input id="pnote" placeholder="Catatan tambahan (opsional)">
<button class="pr" id="ok">Simpan</button>`, 'w');
  $('#ok', m).onclick = () => {
    const items = [0, 1, 2, 3].map((i) => ({ n: $('#pn' + i, m).value.trim(), cat: $('#pc' + i, m).value, warna: $('#pw' + i, m).value.trim(), ukuran: $('#pu' + i, m).value.trim() })).filter((x) => x.n);
    if (!items.length) return toast('Isi minimal 1 nama barang');
    emit('preq', { cid: cid || '', cn: cn || '', items, note: $('#pnote', m).value.trim() });
    m.close(); toast('Permintaan barang dicatat — akan direview pemilik'); R();
  };
}
function preqDone(no, v) { emit('preq', { op: 'done', ref: no, v: !!v }); toast(v ? 'Ditandai sudah diadakan' : 'Ditandai belum diadakan'); R(); }
const odSkuTxt = (s) => s.L.map((i) => { const p = prod(i.id), kd = p && (p.kd || p.sku); return (kd ? kd + ' ' : '') + i.n + ' ×' + i.q; }).join(', ');
const odDueTxt = (due) => { const d = Math.ceil((due - Date.now()) / 864e5); return d < 0 ? 'lewat ' + (-d) + ' hari' : d == 0 ? 'jatuh tempo hari ini' : d + ' hari lagi'; };
function outletDetail(id) {
  const c = cust(id); if (!c) return; const inv = S.sales.filter((s) => s.cu == id && sOut(s) > 0).sort((a, b) => a.due - b.due), out = outOf(id);
  const ss = S.sales.filter((s) => s.cu == id).slice(-8).reverse(), vs = S.att.filter((a) => a.k == 'visit' && a.cid == id).slice(-5).reverse();
  const pq = (S.preq || []).filter((x) => x.cid == id).slice(-8).reverse();
  const pendCr = (S.creq || []).find((x) => x.cid == id && x.st == 'pending');
  const m = modal(`${c.img ? `<img src="${c.img}" style="width:100%;max-height:220px;object-fit:cover;border-radius:14px" alt="">` : ''}<h3>${esc(c.n)}</h3>${c.kd ? '<small class="kd">Kode outlet: ' + esc(c.kd) + '</small>' : ''}<small>${esc(c.ad || '')}${c.ph ? ' · ' + esc(c.ph) : ''}${c.sl ? ' · Sales: ' + esc(c.sl) : ''}</small>${c.ch ? `<small>Channel: <span class="chip">${esc(c.ch)}</span></small>` : ''}${c.note ? `<small>Catatan: ${esc(c.note)}</small>` : ''}${c.xp ? `<small>Riwayat pembelian distributor lain: ${rp(c.xp)}</small>` : ''}
${c.term == 'kredit' ? row('Limit kredit', rp(c.lim)) + row('Piutang berjalan', rp(out)) + row('Sisa limit', rp(c.lim - out), c.lim - out < 0 ? 'rd bo' : 'gr bo') + row('Tempo', (c.tempo || 30) + ' hari') : '<small>Outlet tunai (tanpa kredit)</small>'}
${pendCr ? `<div class="cd" style="margin:8px 0;border-color:#c9a24a88"><b>💳 Pengajuan kredit menunggu persetujuan</b><br><small>Diajukan ${esc(pendCr.by)} · usulan limit ${rp(pendCr.sugg)}${pendCr.note ? ' · ' + esc(pendCr.note) : ''}</small>${U.r == 'owner' ? `<div class="wrap" style="margin-top:8px"><button class="gh a" onclick="creditDecide('${pendCr.id}',1)">✅ Setujui</button><button class="gh" onclick="creditDecide('${pendCr.id}',0)">❌ Tolak</button></div>` : ''}</div>` : (U.r == 'sales' || U.r == 'kanvas') && c.term != 'kredit' ? `<button class="gh" style="width:100%;margin:8px 0" onclick="creditReqForm('${id}')">💳 Ajukan kredit outlet ini</button>` : ''}
<b>Faktur belum lunas</b>${inv.map((s) => `<div class="row" style="align-items:flex-start;cursor:pointer" onclick="this.closest('.md').close();receipt(S.sales.find((x)=>x.no=='${esc(s.no)}'))"><span style="min-width:0"><b>${esc(s.no)}</b> · ${dstr(s.t)}<br><small class="mu">${esc(odSkuTxt(s))}</small><br><small class="${s.due < Date.now() ? 'rd bo' : ''}">${s.due < Date.now() ? '⚠️ ' : ''}${odDueTxt(s.due)} (tempo ${dstr(s.due)})</small></span><span style="text-align:right"><b>${rp(sOut(s))}</b><br><button class="gh" onclick="event.stopPropagation();this.closest('.md').close();payModal('${esc(s.no)}')">Terima</button>${U.r == 'owner' && !(s.rtot > 0) && !(s.pays && s.pays.length) ? ` <button class="gh" onclick="event.stopPropagation();this.closest('.md').close();editModal('${esc(s.no)}')">✏️</button>` : ''}</span></div>`).join('') || '<small class="mu">Tidak ada</small>'}
<b>Transaksi terakhir</b> <small class="mu">(ketuk utk detail per barang)</small>${ss.map((s) => `<div class="row" style="align-items:flex-start;cursor:pointer" onclick="this.closest('.md').close();receipt(S.sales.find((x)=>x.no=='${esc(s.no)}'))"><span style="min-width:0"><small>${dstr(s.t)} · ${esc(s.no)}</small><br><small class="mu">${esc(odSkuTxt(s))}</small></span><span style="text-align:right;white-space:nowrap">${rp(s.tot)}</span></div>`).join('') || '<small class="mu">Belum ada</small>'}
${vs.length ? `<b>Kunjungan terakhir</b><div class="row" style="margin:2px 0"><span class="gr">✅ Terakhir dikunjungi oleh <b>${esc(vs[0].u)}</b></span></div><div class="row" style="margin:0 0 6px"><small class="mu">${esc(new Date(vs[0].t).toLocaleDateString('id-ID', { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }))} · pukul ${hm(vs[0].t)}</small></div>` + vs.map((v) => `<div class="row"><small>${tstr(v.t)} · ${esc(v.u)}${v.note ? ' · ' + esc(v.note) : ''}</small></div>`).join('') : '<b>Kunjungan terakhir</b><small class="mu" style="display:block">⚠️ Outlet ini belum pernah dikunjungi / check-in.</small>'}
<b>📝 Barang diminta outlet</b>${pq.length ? pq.map((r) => `<div class="row" style="align-items:flex-start"><span><small class="mu">${dstr(r.t)} · ${esc(r.u)}</small><br>${r.items.map((i) => esc(i.n) + (i.cat ? ' (' + esc(i.cat) + ')' : '') + (i.warna ? ' · ' + esc(i.warna) : '') + (i.ukuran ? ' · ' + esc(i.ukuran) : '')).join('<br>')}${r.note ? '<br><small class="mu">' + esc(r.note) + '</small>' : ''}</span>${MGR(U.r) ? `<button class="gh" style="padding:4px 8px" onclick="preqDone('${r.no}',${!r.done})">${r.done ? '✅ Sudah diadakan' : 'Tandai diadakan'}</button>` : r.done ? '<span class="chip g">✅ Diadakan</span>' : ''}</div>`).join('') : '<small class="mu" style="display:block">Belum ada permintaan barang dicatat.</small>'}
<div class="wrap"><button class="gh a" id="e1">Order</button><button class="gh" id="e4">📝 Barang diminta</button>${can('retur') ? '<button class="gh" id="e9">↩️ Retur</button>' : ''}${MGR(U.r) || (U.r == 'sales' || U.r == 'kanvas') ? '<button class="gh" id="e2">Edit</button>' : ''}${out > 0 ? '<button class="gh" id="e3">Kirim tagihan</button>' : ''}</div>`);
  { const e9 = $('#e9', m); if (e9) e9.onclick = () => { m.close(); RTO.cu = id; RTO.L = []; RTO.tab = 'baru'; go('retur'); }; }
  $('#e1', m).onclick = () => { m.close(); orderFor(id); };
  $('#e4', m).onclick = () => { m.close(); preqForm(id, c.n); };
  const e2 = $('#e2', m); if (e2) e2.onclick = () => { m.close(); outletForm(id); };
  const e3 = $('#e3', m); if (e3) e3.onclick = () => {
    const txt = 'Yth. ' + c.n + ',\nRincian tagihan ' + (S.name || '') + ':\n' + inv.map((s) => s.no + ' (' + dstr(s.t) + ') ' + rp(sOut(s)) + ' — tempo ' + dstr(s.due)).join('\n') + '\nTotal: ' + rp(out) + '\nMohon konfirmasi pembayaran. Terima kasih 🙏';
    if (c.ph) window.open(waLink(c.ph, txt), '_blank'); else shareText('Tagihan ' + c.n, txt);
  };
}

/* ============ pengajuan fasilitas kredit outlet (sales/kanvas → owner) dengan analisa limit otomatis ============ */
// syarat: rutin transaksi ≥1 bulan, frekuensi cukup 90 hari terakhir, tidak pernah retur/menolak barang pesanan
function creditAnalyze(cid) {
  const c = cust(cid); if (!c) return { eligible: false, reason: 'Outlet tidak ditemukan' };
  const sl = S.sales.filter((s) => s.cu == cid);
  if (!sl.length) return { eligible: false, reason: 'Outlet belum pernah bertransaksi' };
  const first = Math.min(...sl.map((s) => s.t)), days = (Date.now() - first) / 864e5;
  if (days < 30) return { eligible: false, reason: 'Transaksi belum rutin 1 bulan (baru ' + Math.floor(days) + ' hari sejak transaksi pertama)' };
  const w = sl.filter((s) => s.t > Date.now() - 90 * 864e5);
  if (w.length < 3) return { eligible: false, reason: 'Frekuensi transaksi masih rendah (' + w.length + 'x dalam 90 hari terakhir)' };
  const returN = (S.rtr || []).filter((r) => r.cu == cid).length;
  if (returN > 0) return { eligible: false, reason: 'Outlet pernah menolak/retur barang pesanan (' + returN + 'x) — belum layak kredit' };
  const lateN = sl.filter((s) => s.due && s.due < Date.now() && sOut(s) > 0).length;
  const monthsSpan = Math.max(1, Math.min(3, days / 30));
  const avgMonth = w.reduce((a, s) => a + (s.tot || 0), 0) / monthsSpan;
  const sugg = Math.max(100000, Math.round(avgMonth * (lateN > 0 ? 0.5 : 1) / 50000) * 50000);
  return { eligible: true, avgMonth, lateN, txCount: w.length, days: Math.floor(days), sugg };
}
function creditReqForm(id) {
  const c = cust(id); if (!c) return;
  if (c.term == 'kredit') return toast('Outlet ini sudah punya fasilitas kredit');
  if ((S.creq || []).some((x) => x.cid == id && x.st == 'pending')) return toast('Sudah ada pengajuan kredit menunggu persetujuan untuk outlet ini');
  const a = creditAnalyze(id);
  if (!a.eligible) return toast('Belum layak diajukan: ' + a.reason, 5000);
  if (!confirm('Analisa kredit ' + c.n + ':\nRata-rata transaksi/bulan ' + rp(a.avgMonth) + '\nTransaksi 90 hari terakhir: ' + a.txCount + 'x' + (a.lateN ? '\n⚠️ ' + a.lateN + ' nota pernah telat bayar (limit usulan dikurangi)' : '') + '\n\nUsulan limit kredit: ' + rp(a.sugg) + '\n\nAjukan ke pemilik untuk persetujuan?')) return;
  emit('cred', { cid: id, sugg: a.sugg, note: a.lateN ? 'Riwayat: ' + a.lateN + 'x telat bayar' : '' });
  toast('Pengajuan kredit dikirim, menunggu persetujuan pemilik'); R();
}
function creditDecide(id, approve) {
  const q = (S.creq || []).find((x) => x.id == id); if (!q || q.st != 'pending') return;
  if (!approve) { emit('cred', { op: 'reject', id }); toast('Pengajuan kredit ditolak'); R(); return; }
  const lim = num(prompt('Limit kredit yang disetujui (Rp):', q.sugg || 0)); if (!lim) return;
  const tempo = num(prompt('Tempo pembayaran (hari):', S.set.tempo || 30)) || 30;
  emit('cred', { op: 'approve', id, lim, tempo });
  toast('Fasilitas kredit disetujui'); R();
}
// dipanggil dari notifGo() saat owner menekan notifikasi pengajuan kredit — tampilkan semua yang menunggu
function creditApproveGo() {
  const pend = (S.creq || []).filter((x) => x.st == 'pending'); if (!pend.length) return;
  modal('<h3>💳 Pengajuan kredit menunggu persetujuan</h3>' + pend.map((q) => { const c = cust(q.cid) || { n: q.cid }; return `<div class="cd" style="margin:6px 0"><b>${esc(c.n)}</b><br><small>Diajukan ${esc(q.by)} · usulan limit ${rp(q.sugg)}${q.note ? ' · ' + esc(q.note) : ''}</small><div class="wrap" style="margin-top:6px"><button class="gh a" onclick="creditDecide('${q.id}',1);this.closest('.md').close()">✅ Setujui</button><button class="gh" onclick="creditDecide('${q.id}',0);this.closest('.md').close()">❌ Tolak</button></div></div>`; }).join(''));
}

/* ============ CARI OUTLET OTOMATIS dari peta (OpenStreetMap) di sekitar titik GPS, radius s/d 10 km ============ */
const SHOPT = { convenience: 'Toko kelontong/minimarket', supermarket: 'Supermarket', grocery: 'Toko sembako', general: 'Toko serba ada', kiosk: 'Kios', wholesale: 'Grosir', variety_store: 'Toko serba ada', beverages: 'Toko minuman', bakery: 'Toko roti', greengrocer: 'Sayur & buah', butcher: 'Daging', deli: 'Makanan', frozen_food: 'Makanan beku', confectionery: 'Toko kue', tobacco: 'Rokok', chemist: 'Toko kebutuhan', cosmetics: 'Kosmetik', houseware: 'Perabot', hardware: 'Toko bangunan', stationery: 'ATK', department_store: 'Toserba', mall: 'Mal', water: 'Depot air', rice: 'Toko beras', seafood: 'Ikan', dairy: 'Susu', farm: 'Hasil tani', pastry: 'Kue', spices: 'Bumbu', tea: 'Teh', coffee: 'Kopi' };
const SCAN = { r: 10000, all: false, list: [], at: null };
async function scanOutlets(auto) {
  const m = modal(`<h3>🔎 Cari outlet di sekitar</h3><small class="mu">Mengambil toko/warung dari peta OpenStreetMap di sekitar lokasi GPS Anda. Data peta dibuat komunitas — tidak semua warung tercatat.</small>
<label><small class="mu">Radius pencarian</small><select id="sr">${[1000, 3000, 5000, 10000].map((r) => `<option value="${r}" ${SCAN.r == r ? 'selected' : ''}>${r >= 1000 ? r / 1000 + ' km' : r + ' m'}</option>`).join('')}</select></label>
<label class="row"><span>Tampilkan semua jenis toko (bukan hanya kelontong/grosir)</span><input type="checkbox" id="sa" ${SCAN.all ? 'checked' : ''}></label>
<button class="pr" id="go">📍 Ambil GPS & cari</button><div id="sres"></div>`, 'w');
  $('#go', m).onclick = async () => {
    SCAN.r = +$('#sr', m).value; SCAN.all = $('#sa', m).checked; const out = $('#sres', m); out.innerHTML = '<p class="mu">Mengambil lokasi GPS…</p>';
    const p = await getPos(); if (!p) { out.innerHTML = '<p class="rd">Lokasi tidak tersedia. Aktifkan GPS & izin lokasi.</p>'; return; }
    SCAN.at = p; out.innerHTML = '<p class="mu">Mencari toko di peta (radius ' + distStr(SCAN.r) + ')… bisa sampai 20 detik.</p>';
    try { SCAN.list = await osmShops(p, SCAN.r, SCAN.all); } catch (e) { out.innerHTML = '<p class="rd">' + esc(e.message) + '</p>'; return; }
    scanList(out, m);
  };
  if (auto) $('#go', m).click();
}
const OSMC = LS.get('jpos:osmc', null);
async function osmShops(p, r, all) {
  const C = OSMC_get(p, r, all); if (C) return markDup(C, p);
  const types = all ? '' : '["shop"~"^(' + ['convenience', 'supermarket', 'grocery', 'general', 'kiosk', 'wholesale', 'variety_store', 'beverages', 'bakery', 'greengrocer', 'deli', 'frozen_food', 'confectionery', 'tobacco', 'chemist', 'water', 'rice', 'department_store', 'dairy', 'spices', 'butcher', 'seafood', 'cosmetics', 'houseware', 'stationery'].join('|') + ')$"]';
  const ar = `(around:${r},${p.lat},${p.lng})`;
  const q = `[out:json][timeout:25];(node["shop"]${types}${ar};way["shop"]${types}${ar};${all ? `node["amenity"~"^(marketplace|cafe|restaurant|fast_food)$"]${ar};` : ''});out center 800;`;
  let js = null;
  for (const ep of ['https://overpass-api.de/api/interpreter', 'https://overpass.kumi.systems/api/interpreter', 'https://maps.mail.ru/osm/tools/overpass/api/interpreter', 'https://overpass.private.coffee/api/interpreter']) {
    try { const res = await fetch(ep, { method: 'POST', body: 'data=' + encodeURIComponent(q), headers: { 'Content-Type': 'application/x-www-form-urlencoded' }, signal: AbortSignal.timeout ? AbortSignal.timeout(30000) : undefined }); if (res.ok) { js = await res.json(); break; } } catch (e) { }
  }
  if (!js) throw new Error('Server peta tidak bisa dihubungi. Periksa internet lalu coba lagi.');
  const seen = new Set();
  const list = js.elements.map((e) => { const t = e.tags || {}, lat = e.lat ?? (e.center && e.center.lat), lng = e.lon ?? (e.center && e.center.lon); return { id: e.type + e.id, n: t.name || t['name:id'] || t.brand || '', type: t.shop || t.amenity, lat, lng, ad: [t['addr:street'], t['addr:housenumber'], t['addr:suburb'] || t['addr:village'], t['addr:city']].filter(Boolean).join(' '), ph: t.phone || t['contact:phone'] || t['contact:whatsapp'] || '' }; })
    .filter((x) => x.lat != null && x.n && !seen.has(x.n.toLowerCase() + Math.round(x.lat * 1e3)) && seen.add(x.n.toLowerCase() + Math.round(x.lat * 1e3)));
  try { LS.set('jpos:osmc', { lat: p.lat, lng: p.lng, r, all, t: Date.now(), list: list.slice(0, 600) }); } catch (e) { }
  return markDup(list, p);
}
function OSMC_get(p, r, all) { const c = LS.get('jpos:osmc', null); return c && c.r >= r && c.all == all && Date.now() - c.t < 6 * 36e5 && haversine(c.lat, c.lng, p.lat, p.lng) < 300 ? c.list.filter((x) => haversine(p.lat, p.lng, x.lat, x.lng) <= r) : null; }
function markDup(list, p) { return list.map((x) => ({ ...x, d: haversine(p.lat, p.lng, x.lat, x.lng), dup: S.c.find((c) => !c.x && ((c.lat != null && haversine(c.lat, c.lng, x.lat, x.lng) < 60) || c.n.toLowerCase() == x.n.toLowerCase())) })).sort((a, b) => a.d - b.d); }
// Alamat dari koordinat: lewat server kami dulu (dicache + User-Agent benar, jadi tidak mudah diblokir Nominatim),
// baru jika itu gagal (server semua down) panggil Nominatim langsung dari HP sebagai cadangan.
async function revGeo(p) {
  if (S.srv && canNet()) { try { const r = await api('/api/geo/reverse?lat=' + p.lat + '&lng=' + p.lng); if (r && r.addr) return r.addr; } catch (e) { } }
  try { const r = await fetch(`https://nominatim.openstreetmap.org/reverse?format=jsonv2&zoom=18&accept-language=id&lat=${p.lat}&lon=${p.lng}`, { signal: AbortSignal.timeout ? AbortSignal.timeout(12000) : undefined }); if (!r.ok) return ''; const j = await r.json(), a = j.address || {}; return [a.road, a.house_number, a.neighbourhood || a.hamlet, a.village || a.suburb, a.city_district, a.city || a.town || a.county].filter(Boolean).join(', ') || (j.display_name || '').split(',').slice(0, 4).join(','); } catch (e) { return ''; }
}
function scanList(out, m) {
  const L = SCAN.list, nw = L.filter((x) => !x.dup);
  out.innerHTML = `<div class="row"><b>${L.length} toko ditemukan · ${nw.length} belum jadi outlet</b><label class="row" style="margin:0;gap:6px"><small>Pilih semua</small><input type="checkbox" id="sall"></label></div><div id="smap" class="map" style="height:220px"></div>
${MGR(U.r) ? `<label><small class="mu">Sales penanggung jawab (opsional)</small><select id="ssl"><option value="">—</option>${salesNames().map((n) => `<option>${esc(n)}</option>`).join('')}</select></label>` : ''}
<div style="max-height:40vh;overflow:auto">${L.map((x, i) => `<label class="row sitem" style="${x.dup ? 'opacity:.55' : ''}"><span><b>${esc(x.n)}</b><br><small class="mu">${esc(SHOPT[x.type] || x.type || 'Toko')} · ${distStr(x.d)}${x.ad ? ' · ' + esc(x.ad) : ''}${x.ph ? ' · ' + esc(x.ph) : ''}${x.dup ? ' · <b>sudah ada: ' + esc(x.dup.n) + '</b>' : ''}</small></span>${x.dup ? '' : `<input type="checkbox" data-i="${i}">`}</label>`).join('') || '<p class="mu">Tidak ada toko bernama di radius ini. Coba radius lebih besar.</p>'}</div>
<button class="pr" id="sadd">Tambahkan outlet terpilih</button>`;
  $('#sall', m).onchange = (e) => $$('[data-i]', m).forEach((c) => (c.checked = e.target.checked));
  $('#sadd', m).onclick = () => {
    const pick = $$('[data-i]', m).filter((c) => c.checked).map((c) => SCAN.list[+c.dataset.i]); if (!pick.length) return toast('Centang toko yang mau ditambahkan');
    const sl = ($('#ssl', m) || {}).value || ((U.r == 'sales' || U.r == 'kanvas') ? U.n : '');
    pick.forEach((x) => emit('cu', { c: { id: 'c' + uid(), n: x.n, ph: x.ph, ad: x.ad, lat: x.lat, lng: x.lng, note: 'Dari peta: ' + (SHOPT[x.type] || x.type || 'toko'), ...(sl ? { sl } : {}) } }));
    m.close(); toast(pick.length + ' outlet ditambahkan ✓'); R();
  };
  setTimeout(() => {
    if (!window.L || !$('#smap', m)) return; const mp = window.L.map($('#smap', m)).setView([SCAN.at.lat, SCAN.at.lng], SCAN.r > 3000 ? 12 : 14);
    tiles(mp);
    window.L.circle([SCAN.at.lat, SCAN.at.lng], { radius: SCAN.r, color: '#27407e', weight: 1, fillOpacity: 0.05 }).addTo(mp);
    window.L.circleMarker([SCAN.at.lat, SCAN.at.lng], { radius: 7, color: '#fff', fillColor: '#27407e', fillOpacity: 1, weight: 3 }).addTo(mp).bindPopup('Posisi Anda');
    SCAN.list.slice(0, 400).forEach((x) => window.L.circleMarker([x.lat, x.lng], { radius: 5, color: x.dup ? '#999' : '#ff5d73', fillOpacity: 0.8, weight: 1 }).addTo(mp).bindPopup(esc(x.n)));
  }, 80);
}

/* ============ MEJA & QR PESAN SENDIRI (coffee shop) ============
   Meja disimpan sebagai entri S.c (sama seperti outlet) dengan tbl:true, lewat event 'cu' yang sudah ada —
   bukan entitas/endpoint baru. QR berisi link ke toko online yang sudah ada (bOpenStore + metode "Ambil sendiri"),
   jadi pelanggan tinggal pindai dengan kamera HP tanpa instal aplikasi. */
function tables() { return S.c.filter((c) => c.tbl && !c.x).sort((a, b) => a.n.localeCompare(b.n, 'id', { numeric: true })); }
function mejaUrl(c) { const base = (typeof AP == 'string' && AP) || location.origin; const u = new URL(base); u.search = ''; u.hash = ''; u.searchParams.set('s', S.id); u.searchParams.set('meja', c.n); return u.toString(); }
VW.meja = () => {
  const L = tables(), boss = U.r == 'owner' || U.r == 'admin';
  return `<div class="cd">${boss ? `<div class="wrap" style="margin-bottom:10px"><button class="gh pri" onclick="mejaForm()">+ Meja</button></div>` : '<small class="mu">Mode lihat saja</small>'}
<small class="mu">Pelanggan memindai kode QR di meja memakai kamera HP (tidak perlu instal aplikasi) lalu masuk ke tampilan pesan-sendiri toko ini, dengan catatan nomor meja otomatis terisi. ${!S.srv ? '⚠️ Toko belum terhubung ke server — hubungkan ke server & aktifkan fitur Pesanan Meja dulu agar QR ini berfungsi saat dipindai pelanggan.' : 'Pastikan fitur Pesanan Meja sudah diaktifkan (menu Pesanan Meja → Pengaturan) agar QR berfungsi.'}</small>
<div class="plist" style="margin-top:10px">${L.map((c) => `<div class="pitem"><div class="ph1"><b>🪑 ${esc(c.n)}</b></div>${c.note ? `<small class="mu">${esc(c.note)}</small>` : ''}
<div class="pact"><button class="gh pri" onclick="mejaQR('${c.id}')">▣ Lihat QR</button>${boss ? `<button class="gh" onclick="mejaForm('${c.id}')">✏️ Ubah</button><button class="gh d" onclick="mejaDel('${c.id}')">🗑️</button>` : ''}</div></div>`).join('') || '<div class="mu c" style="padding:20px">Belum ada meja. Tambahkan meja pertama (mis. Meja 1).</div>'}</div></div>`;
};
function mejaForm(id) {
  const c = id ? cust(id) : null;
  const m = modal(`<h3>${c ? 'Ubah' : 'Tambah'} meja</h3><input id="mn" placeholder="Nomor / nama meja * (mis. Meja 5, VIP 2)" value="${esc(c ? c.n : '')}"><input id="mc" placeholder="Catatan (opsional)" value="${esc(c ? c.note || '' : '')}"><button class="pr" id="ok">Simpan</button>`);
  $('#ok', m).onclick = () => {
    const n = $('#mn', m).value.trim(); if (!n) return toast('Nomor / nama meja wajib diisi');
    if (S.c.some((x) => !x.x && x.tbl && x.n.toLowerCase() == n.toLowerCase() && x.id != (c && c.id))) return toast('Nama meja ini sudah dipakai');
    emit('cu', { c: { id: c ? c.id : 'c' + uid(), n, note: $('#mc', m).value.trim(), tbl: true } }); m.close(); R(); toast('Meja disimpan');
  };
}
function mejaDel(id) { const c = cust(id); if (confirm('Hapus meja ' + c.n + '?')) { emit('cu', { c: { id, x: 1 } }); R(); } }
function mejaQR(id) {
  const c = cust(id), url = mejaUrl(c);
  const m = modal(`<h3>🪑 ${esc(c.n)}</h3><div class="c" style="margin:10px 0">${qrSvg(url, 220)}</div><small class="mu" style="overflow-wrap:anywhere;display:block;text-align:center">${esc(url)}</small><div class="fm2" style="margin-top:10px"><button class="gh" id="mprint">🖨️ Cetak kartu meja</button><button class="gh" id="mshare">↗️ Bagikan tautan</button></div>`);
  // di laptop/browser: dialog cetak sistem. Di APK Android (tanpa dialog cetak) → buat PDF yang bisa dibagikan/dicetak lewat aplikasi printer
  $('#mprint', m).onclick = () => { if (sysPrint()) printHtml(`<!doctype html><html><head><meta charset="utf-8"><title>QR ${esc(c.n)}</title><style>@page{size:80mm 110mm;margin:6mm}body{font-family:sans-serif;text-align:center}h1{font-size:20px;margin:4px 0}p{font-size:11px;color:#555}svg{width:60mm;height:60mm}</style></head><body><h1>${esc(S.name || 'Scan untuk pesan')}</h1><h2>${esc(c.n)}</h2>${qrSvg(url, 300)}<p>Pindai dengan kamera HP untuk pesan langsung dari meja ini</p></body></html>`); else mejaPdf(c, url); };
  $('#mshare', m).onclick = () => shareText('Pesan di ' + c.n, url);
}
function mejaPdf(c, url) {
  const J = window.jspdf && window.jspdf.jsPDF; if (!J) return toast('Pustaka PDF belum termuat');
  const w = 80, h = 110, doc = new J({ unit: 'mm', format: [w, h] });
  doc.setFont('helvetica', 'bold'); doc.setFontSize(14); doc.text(pdfT(S.name || 'Scan untuk pesan'), w / 2, 13, { align: 'center', maxWidth: w - 12 });
  doc.setFontSize(19); doc.text(pdfT(c.n), w / 2, 23, { align: 'center', maxWidth: w - 12 });
  try {
    const q = window.qrcode(0, 'M'); q.addData(String(url)); q.make();
    const n = q.getModuleCount(), qs = 60, qx = (w - qs) / 2, qy = 29, cell = qs / n;
    doc.setFillColor(255, 255, 255); doc.rect(qx, qy, qs, qs, 'F'); doc.setFillColor(0, 0, 0);
    for (let r = 0; r < n; r++) for (let cc = 0; cc < n; cc++) if (q.isDark(r, cc)) doc.rect(qx + cc * cell, qy + r * cell, cell, cell, 'F');
  } catch (e) { doc.setFontSize(9); doc.text('QR gagal dibuat', w / 2, 60, { align: 'center' }); }
  doc.setFont('helvetica', 'normal'); doc.setFontSize(8.5); doc.setTextColor(90);
  doc.text(pdfT('Pindai dengan kamera HP untuk pesan langsung dari meja ini'), w / 2, 96, { align: 'center', maxWidth: w - 10 });
  saveFile(FNAME(S.name) + '-meja-' + String(c.n).replace(/[^a-z0-9]+/gi, '-') + '.pdf', doc.output('blob'));
  toast('PDF kartu meja siap — pilih aplikasi printer atau "Cetak" di menu bagikan', 5000);
}
