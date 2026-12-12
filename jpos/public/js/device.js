/* Deteksi perangkat & pilih tata letak otomatis (dimuat paling awal, sebelum CSS digambar).
   <html data-dv="phone|tablet|laptop|desktop" data-inch="6.4" data-lay="m|t|d" data-touch="1">
   - m (mobile)  : HP — tampilan web-app HP, navigasi bawah mengambang
   - t (tablet)  : tablet — tampilan HP yang lebih lega, grid 2–3 kolom, keranjang di samping saat landscape
   - d (desktop) : laptop/komputer — sidebar kiri berkelompok, tabel & grid lebar, efek hover
   Pilihan manual (Otomatis / HP / Tablet / Komputer) disimpan di localStorage 'jpos:lay'. */
(function () {
  var H = document.documentElement, mq = function (q) { try { return matchMedia(q).matches; } catch (e) { return false; } };
  // lebar layar ASLI dalam titik CSS — tetap benar walau browser memalsukan lebar (mode "situs desktop" Chrome/Firefox/Mi/Opera):
  // bagian yang terlihat × skala zoom browser = lebar fisik layar; dibandingkan juga dengan screen & device-width, diambil yang terkecil masuk akal
  function realW() {
    var c = [screen.width], vv = window.visualViewport;
    if (vv && vv.scale && vv.width) c.push(vv.width * vv.scale);
    for (var w = 320; w <= 1100; w += 20) if (mq('(max-device-width:' + w + 'px)')) { c.push(w); break; }
    var ok = c.filter(function (x) { return x > 250; }); return ok.length ? Math.min.apply(null, ok) : window.innerWidth;
  }
  function detect() {
    var ua = navigator.userAgent || '', dpr = window.devicePixelRatio || 1, tp0 = navigator.maxTouchPoints || 0, touch0 = mq('(pointer:coarse)') || tp0 > 0;
    var rw = touch0 ? realW() : screen.width, rat = Math.max(screen.width, screen.height) / Math.max(1, Math.min(screen.width, screen.height));
    var portrait = screen.height >= screen.width, rh = touch0 ? (portrait ? rw * rat : rw / rat) : screen.height;
    var sw = Math.min(rw, rh), lw = Math.max(rw, rh);
    var coarse = mq('(pointer:coarse)'), fine = mq('(any-pointer:fine)') && !coarse, tp = navigator.maxTouchPoints || 0;
    var uaPhone = /iPhone|iPod|Android.+Mobile|Mobile Safari|Windows Phone|Opera Mini|IEMobile/i.test(ua);
    var uaTab = /iPad|Tablet|PlayBook|Silk|Kindle|SM-T|SM-X|SM-P|Lenovo Tab|MatePad|MiPad|Redmi Pad|Xiaomi Pad|Tab\b/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/.test(ua) && tp > 1);
    var dv;
    if (uaPhone && !uaTab) dv = 'phone';
    else if (uaTab) dv = 'tablet';
    else if (coarse && !fine) dv = sw < 600 ? 'phone' : 'tablet';
    else dv = lw >= 1680 ? 'desktop' : 'laptop';
    // perkiraan ukuran layar (inci): HP/tablet ±160 titik CSS per inci; laptop 112–220 piksel fisik/inci (menurut skala); monitor ±92
    var diag = Math.sqrt(rw * rw + rh * rh), inch;
    if (dv == 'phone' || dv == 'tablet') inch = diag / 160; else inch = diag * dpr / (dv == 'desktop' ? (dpr >= 1.5 ? 140 : 92) : dpr >= 1.8 ? 220 : dpr >= 1.2 ? 141 : 112);
    if (dv == 'laptop') inch = Math.max(11, Math.min(17.3, inch)); if (dv == 'desktop') inch = Math.max(19, Math.min(34, inch));
    return { dv: dv, inch: Math.round(inch * 10) / 10, touch: coarse || tp > 0, rw: rw };
  }
  function layFor(d) {
    var o = ''; try { o = localStorage.getItem('jpos:lay') || ''; } catch (e) { }
    if (o == 'm' || o == 't' || o == 'd') return o;
    var vw = EW || window.innerWidth || H.clientWidth;
    if (d.dv == 'phone') return 'm';
    if (d.dv == 'tablet') return vw < 600 ? 'm' : 't';
    return vw < 720 ? 'm' : vw < 1000 ? 't' : 'd'; // jendela browser laptop dikecilkan → ikut menyesuaikan
  }
  // HP/tablet yang membuka "situs desktop" (lebar palsu ±980px) → halaman diperkecil-ulang ke ukuran asli layar
  // supaya tampilan HP tetap rapi. CSS media query diemulasikan lewat kelas ge-N / le-N (lihat scripts/zoomcss.py — jalankan lagi bila menambah @media baru: python3 scripts/zoomcss.py public/css/app.css public/promo/index.html public/promo/jpos.html).
  var BPS = [380, 480, 520, 560, 600, 620, 760, 860, 899, 900, 940, 1000, 1199, 1400, 1560];
  function fixZoom() {
    // jangan pernah mengosongkan zoom dulu: itu membuat tinggi halaman berubah sesaat & posisi gulir melompat ke atas
    var vw = window.innerWidth, real = D.rw || screen.width, z = '';
    if ((D.dv == 'phone' || D.dv == 'tablet') && real > 200 && vw > real * 1.15) z = String(Math.round(vw / real * 100) / 100);
    if (H.style.zoom !== z) H.style.zoom = z;
    if (z) { H.classList.add('zm'); return vw / +z; }
    H.classList.remove('zm'); return vw;
  }
  function bpClass(ew) { var c = H.className.replace(/\b(ge|le)-\d+\b/g, '').trim(); if (H.classList.contains('zm')) BPS.forEach(function (n) { c += ' ' + (ew >= n ? 'ge-' : '') + (ew >= n ? n : '') + (ew <= n ? ' le-' + n : ''); }); c = c.replace(/\s+/g, ' ').trim(); if (H.className !== c) H.className = c; }
  var D = detect(), last = '', EW = 0;
  function apply() {
    EW = fixZoom(); bpClass(EW);
    var lay = layFor(D), o = H.getAttribute('data-lay');
    var set = function (k, v) { v = String(v); if (H.getAttribute(k) !== v) H.setAttribute(k, v); };
    set('data-dv', D.dv); set('data-inch', D.inch); set('data-touch', D.touch ? '1' : '0'); set('data-lay', lay);
    set('data-or', screen.width > screen.height ? 'l' : 'p');
    if (o && o != lay && last && typeof window.R == 'function') { try { window.R(); } catch (e) { } }
    last = lay;
  }
  apply();
  var tm, lastW = window.innerWidth; function later() { clearTimeout(tm); tm = setTimeout(function () { D = detect(); apply(); }, 120); }
  window.addEventListener('resize', function () { if (Math.abs(window.innerWidth - lastW) < 2) return; lastW = window.innerWidth; later(); }); window.addEventListener('orientationchange', later);
  // skala zoom browser baru pasti setelah halaman tersusun → periksa ulang sekali
  document.addEventListener('DOMContentLoaded', later); window.addEventListener('load', function () { later(); setTimeout(later, 600); });
  // dipakai halaman Pengaturan
  window.vwE = function () { return EW || window.innerWidth; }; // lebar efektif (sudah memperhitungkan koreksi zoom)
  window.devInfo = function () { return { dv: D.dv, inch: D.inch, lay: H.getAttribute('data-lay'), touch: D.touch, w: Math.round(EW || window.innerWidth), h: window.innerHeight, zoom: H.classList.contains('zm') ? H.style.zoom : '', sw: screen.width, sh: screen.height, rw: Math.round(D.rw || 0), dpr: window.devicePixelRatio || 1, ov: (function () { try { return localStorage.getItem('jpos:lay') || ''; } catch (e) { return ''; } })() }; };
  window.setLay = function (v) { try { if (v) localStorage.setItem('jpos:lay', v); else localStorage.removeItem('jpos:lay'); } catch (e) { } D = detect(); last = ''; apply(); if (typeof window.R == 'function') try { window.R(); } catch (e) { } };
})();
