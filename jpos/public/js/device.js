/* Deteksi perangkat & pilih tata letak otomatis (dimuat paling awal, sebelum CSS digambar).
   <html data-dv="phone|tablet|laptop|desktop" data-inch="6.4" data-lay="m|t|d" data-touch="1">
   - m (mobile)  : HP — tampilan web-app HP, navigasi bawah mengambang
   - t (tablet)  : tablet — tampilan HP yang lebih lega, grid 2–3 kolom, keranjang di samping saat landscape
   - d (desktop) : laptop/komputer — sidebar kiri berkelompok, tabel & grid lebar, efek hover
   Pilihan manual (Otomatis / HP / Tablet / Komputer) disimpan di localStorage 'jpos:lay'. */
(function () {
  var H = document.documentElement, mq = function (q) { try { return matchMedia(q).matches; } catch (e) { return false; } };
  function detect() {
    var ua = navigator.userAgent || '', sw = Math.min(screen.width, screen.height), lw = Math.max(screen.width, screen.height), dpr = window.devicePixelRatio || 1;
    var coarse = mq('(pointer:coarse)'), fine = mq('(any-pointer:fine)') && !coarse, tp = navigator.maxTouchPoints || 0;
    var uaPhone = /iPhone|iPod|Android.+Mobile|Mobile Safari|Windows Phone|Opera Mini|IEMobile/i.test(ua);
    var uaTab = /iPad|Tablet|PlayBook|Silk|Kindle|SM-T|SM-X|SM-P|Lenovo Tab|MatePad|MiPad|Redmi Pad|Xiaomi Pad|Tab\b/i.test(ua) || (/Android/i.test(ua) && !/Mobile/i.test(ua)) || (/Macintosh/.test(ua) && tp > 1);
    var dv;
    if (uaPhone && !uaTab) dv = 'phone';
    else if (uaTab) dv = 'tablet';
    else if (coarse && !fine) dv = sw < 600 ? 'phone' : 'tablet';
    else dv = lw >= 1680 ? 'desktop' : 'laptop';
    // perkiraan ukuran layar (inci): HP/tablet ±160 titik CSS per inci; laptop 112–220 piksel fisik/inci (menurut skala); monitor ±92
    var diag = Math.sqrt(screen.width * screen.width + screen.height * screen.height), inch;
    if (dv == 'phone' || dv == 'tablet') inch = diag / 160; else inch = diag * dpr / (dv == 'desktop' ? (dpr >= 1.5 ? 140 : 92) : dpr >= 1.8 ? 220 : dpr >= 1.2 ? 141 : 112);
    if (dv == 'laptop') inch = Math.max(11, Math.min(17.3, inch)); if (dv == 'desktop') inch = Math.max(19, Math.min(34, inch));
    return { dv: dv, inch: Math.round(inch * 10) / 10, touch: coarse || tp > 0 };
  }
  function layFor(d) {
    var o = ''; try { o = localStorage.getItem('jpos:lay') || ''; } catch (e) { }
    if (o == 'm' || o == 't' || o == 'd') return o;
    var vw = window.innerWidth || H.clientWidth;
    if (d.dv == 'phone') return 'm';
    if (d.dv == 'tablet') return vw < 600 ? 'm' : 't';
    return vw < 720 ? 'm' : vw < 1000 ? 't' : 'd'; // jendela browser laptop dikecilkan → ikut menyesuaikan
  }
  var D = detect(), last = '';
  function apply() {
    var lay = layFor(D), o = H.getAttribute('data-lay');
    H.setAttribute('data-dv', D.dv); H.setAttribute('data-inch', D.inch); H.setAttribute('data-touch', D.touch ? '1' : '0'); H.setAttribute('data-lay', lay);
    H.setAttribute('data-or', (window.innerWidth > window.innerHeight) ? 'l' : 'p');
    if (o && o != lay && last && typeof window.R == 'function') { try { window.R(); } catch (e) { } }
    last = lay;
  }
  apply();
  var tm; function later() { clearTimeout(tm); tm = setTimeout(function () { D = detect(); apply(); }, 120); }
  window.addEventListener('resize', later); window.addEventListener('orientationchange', later);
  // dipakai halaman Pengaturan
  window.devInfo = function () { return { dv: D.dv, inch: D.inch, lay: H.getAttribute('data-lay'), touch: D.touch, w: window.innerWidth, h: window.innerHeight, sw: screen.width, sh: screen.height, dpr: window.devicePixelRatio || 1, ov: (function () { try { return localStorage.getItem('jpos:lay') || ''; } catch (e) { return ''; } })() }; };
  window.setLay = function (v) { try { if (v) localStorage.setItem('jpos:lay', v); else localStorage.removeItem('jpos:lay'); } catch (e) { } D = detect(); last = ''; apply(); if (typeof window.R == 'function') try { window.R(); } catch (e) { } };
})();
