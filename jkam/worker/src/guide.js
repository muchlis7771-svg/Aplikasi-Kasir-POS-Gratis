export const GUIDE_HTML = String.raw`
<!doctype html>
<html lang="id">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Panduan JKam — Cara Pakai Kode Lisensi</title>
<style>
  *{box-sizing:border-box;margin:0;padding:0}
  body{font-family:system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;background:#F4F2FB;color:#1e1b2e;line-height:1.55;padding:0 0 48px}
  .wrap{max-width:560px;margin:0 auto;padding:0 18px}

  /* header */
  .hero{background:radial-gradient(900px 500px at 15% -10%,#8B5CF6,#5B21B6 45%,#2E1065);color:#fff;padding:40px 0 54px;text-align:center;border-radius:0 0 28px 28px;box-shadow:0 12px 40px rgba(60,30,120,.25)}
  .logo{width:66px;height:66px;border-radius:19px;background:linear-gradient(135deg,#C4B5FD,#7C3AED);display:inline-flex;align-items:center;justify-content:center;margin-bottom:12px;box-shadow:0 8px 24px rgba(0,0,0,.25)}
  .hero h1{font-size:25px;font-weight:800;letter-spacing:.3px}
  .hero p{opacity:.9;font-size:15px;margin-top:6px}

  .intro{background:#fff;border-radius:18px;padding:18px 18px;margin:-30px auto 22px;box-shadow:0 8px 30px rgba(60,40,120,.1);font-size:15px;color:#4b4860}
  .intro b{color:#1e1b2e}

  .step{background:#fff;border-radius:20px;padding:22px 20px 20px;margin-bottom:16px;box-shadow:0 6px 24px rgba(60,40,120,.08);position:relative;overflow:hidden}
  .step .num{position:absolute;top:-14px;right:-6px;font-size:96px;font-weight:900;color:#F1ECFB;line-height:1;z-index:0}
  .step .inner{position:relative;z-index:1}
  .badge{display:inline-flex;align-items:center;gap:7px;background:#F1ECFB;color:#6D28D9;font-weight:700;font-size:13px;padding:5px 12px;border-radius:999px;margin-bottom:12px}
  .step h2{font-size:19px;font-weight:750;margin-bottom:6px}
  .step p{font-size:15px;color:#4b4860}
  .illus{width:100%;height:132px;background:#F7F5FD;border:1px solid #ece7f9;border-radius:14px;display:flex;align-items:center;justify-content:center;margin:14px 0 4px}

  .pill-link{display:inline-flex;align-items:center;gap:8px;background:#6D28D9;color:#fff;text-decoration:none;font-weight:700;font-size:14px;padding:11px 16px;border-radius:12px;margin-top:12px}
  .codebox{font-family:ui-monospace,Menlo,Consolas,monospace;font-weight:700;letter-spacing:1px;color:#6D28D9;background:#F4F2FB;border:1px dashed #b8a8e8;border-radius:10px;padding:11px 14px;text-align:center;margin-top:12px;font-size:16px}
  .tip{background:#ecfdf3;border:1px solid #abefc6;color:#067647;border-radius:12px;padding:12px 14px;font-size:14px;margin-top:14px}
  .tip b{color:#05603a}

  .done{background:linear-gradient(135deg,#7C3AED,#5B21B6);color:#fff;text-align:center;border-radius:20px;padding:26px 20px;margin-top:8px;box-shadow:0 10px 30px rgba(60,30,120,.25)}
  .done h2{font-size:21px;font-weight:800;margin-bottom:6px}
  .done p{opacity:.92;font-size:15px}

  .foot{text-align:center;color:#8b88a0;font-size:13px;margin-top:24px;line-height:1.7}
  .foot a{color:#6D28D9;text-decoration:none;font-weight:600}
  .help{background:#fff;border-radius:16px;padding:16px;margin-top:18px;text-align:center;font-size:14px;color:#4b4860;box-shadow:0 6px 24px rgba(60,40,120,.08)}
</style>
</head>
<body>

<div class="hero">
  <div class="logo">
    <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
      <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Z" stroke="#2E1065" stroke-width="1.8"/>
      <path d="M5 10.5v1a7 7 0 0 0 14 0v-1M12 18.5V22" stroke="#2E1065" stroke-width="1.8" stroke-linecap="round"/>
    </svg>
  </div>
  <h1>Panduan Pemakaian JKam</h1>
  <p>Cara mengaktifkan kode lisensimu — mudah, 4 langkah</p>
</div>

<div class="wrap">

  <div class="intro">
    Terima kasih sudah membeli <b>JKam</b> 🎉 Ikuti 4 langkah di bawah ini untuk mengaktifkan paketmu. Prosesnya cuma butuh beberapa menit.
  </div>

  <!-- STEP 1 -->
  <div class="step">
    <div class="num">1</div>
    <div class="inner">
      <span class="badge">🧾 LANGKAH 1</span>
      <h2>Siapkan Nomor Order</h2>
      <p>Setelah bayar di lynk.id, kamu dapat <b>Nomor Order</b> (Invoice) di struk atau email pembelian. Simpan nomor itu.</p>
      <div class="illus">
        <svg width="120" height="92" viewBox="0 0 120 92" fill="none">
          <rect x="30" y="10" width="60" height="78" rx="8" fill="#fff" stroke="#c9bdf0" stroke-width="2"/>
          <rect x="40" y="22" width="40" height="6" rx="3" fill="#ddd3f5"/>
          <rect x="40" y="36" width="30" height="5" rx="2.5" fill="#ece7f9"/>
          <rect x="40" y="48" width="40" height="8" rx="4" fill="#6D28D9"/>
          <rect x="40" y="64" width="24" height="5" rx="2.5" fill="#ece7f9"/>
          <circle cx="95" cy="70" r="16" fill="#10B981"/>
          <path d="m88 70 5 5 9-10" stroke="#fff" stroke-width="2.6" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
    </div>
  </div>

  <!-- STEP 2 -->
  <div class="step">
    <div class="num">2</div>
    <div class="inner">
      <span class="badge">🔑 LANGKAH 2</span>
      <h2>Ambil Kode Lisensi</h2>
      <p>Buka halaman <b>Ambil Kode</b>, masukkan Nomor Order tadi, lalu kode lisensimu langsung muncul. Tekan <b>Salin</b>.</p>
      <div class="illus">
        <svg width="150" height="92" viewBox="0 0 150 92" fill="none">
          <rect x="18" y="20" width="80" height="34" rx="8" fill="#fff" stroke="#c9bdf0" stroke-width="2"/>
          <rect x="26" y="31" width="48" height="12" rx="6" fill="#F4F2FB" stroke="#b8a8e8" stroke-width="1.5" stroke-dasharray="3 3"/>
          <rect x="30" y="35" width="30" height="4" rx="2" fill="#6D28D9"/>
          <rect x="104" y="27" width="28" height="20" rx="6" fill="#6D28D9"/>
          <path d="M112 37h12M119 32v10" stroke="#fff" stroke-width="2" stroke-linecap="round"/>
          <path d="M70 66h34" stroke="#10B981" stroke-width="2.4" stroke-linecap="round"/>
          <path d="m98 60 8 6-8 6" stroke="#10B981" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
        </svg>
      </div>
      <a class="pill-link" href="https://jkam-api.muchlis7771.workers.dev/klaim" target="_blank" rel="noopener">👉 Buka Halaman Ambil Kode</a>
      <div class="codebox">JKAM-XXXX-XXXX-XXXX</div>
    </div>
  </div>

  <!-- STEP 3 -->
  <div class="step">
    <div class="num">3</div>
    <div class="inner">
      <span class="badge">👤 LANGKAH 3</span>
      <h2>Masuk / Daftar Akun Owner</h2>
      <p>Buka JKam Owner, lalu <b>daftar</b> akun baru (atau <b>masuk</b> kalau sudah punya). Owner adalah akun untuk memantau rekaman.</p>
      <div class="illus">
        <svg width="120" height="92" viewBox="0 0 120 92" fill="none">
          <rect x="34" y="12" width="52" height="68" rx="9" fill="#fff" stroke="#c9bdf0" stroke-width="2"/>
          <circle cx="60" cy="38" r="12" fill="#ede8fb"/>
          <circle cx="60" cy="34" r="5" fill="#6D28D9"/>
          <path d="M51 46a9 9 0 0 1 18 0Z" fill="#6D28D9"/>
          <rect x="44" y="60" width="32" height="9" rx="4.5" fill="#6D28D9"/>
        </svg>
      </div>
      <a class="pill-link" href="https://jkam-api.muchlis7771.workers.dev/?app=owner" target="_blank" rel="noopener">👉 Buka JKam Owner</a>
    </div>
  </div>

  <!-- STEP 4 -->
  <div class="step">
    <div class="num">4</div>
    <div class="inner">
      <span class="badge">✅ LANGKAH 4</span>
      <h2>Tempel Kode &amp; Aktifkan</h2>
      <p>Di halaman <b>Beranda</b>, cari kolom <b>"Punya Kode Lisensi?"</b>. Tempel kode tadi, tekan <b>Aktifkan</b>. Paketmu langsung aktif!</p>
      <div class="illus">
        <svg width="150" height="92" viewBox="0 0 150 92" fill="none">
          <rect x="24" y="24" width="70" height="20" rx="6" fill="#F4F2FB" stroke="#b8a8e8" stroke-width="1.5" stroke-dasharray="3 3"/>
          <rect x="30" y="31" width="40" height="6" rx="3" fill="#6D28D9"/>
          <rect x="100" y="24" width="30" height="20" rx="6" fill="#10B981"/>
          <path d="m107 34 4 4 8-8" stroke="#fff" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/>
          <path d="M40 60h58" stroke="#ddd3f5" stroke-width="2"/>
          <text x="75" y="80" font-size="12" fill="#10B981" font-weight="700" text-anchor="middle" font-family="system-ui">AKTIF ✓</text>
        </svg>
      </div>
      <div class="tip">💡 <b>Sudah aktif?</b> Pasang aplikasi <b>JKam Perekam</b> di HP yang mau dipantau, lalu login dengan user yang kamu buat di akun Owner. Rekaman otomatis mulai jalan.</div>
      <a class="pill-link" href="https://aplikasi-kasir-pos-gratis--apk.muchlis7771.workers.dev/promo/" target="_blank" rel="noopener">👉 Unduh Aplikasi JKam</a>
    </div>
  </div>

  <div class="done">
    <h2>Selesai! 🎉</h2>
    <p>Paket JKam kamu aktif dan siap merekam 24 jam. Suara jernih, otomatis, bisa dipantau dari mana saja.</p>
  </div>

  <div class="help">
    Ada kendala? Hubungi admin lewat <a href="https://lynk.id/mucus" target="_blank" rel="noopener" style="color:#6D28D9;font-weight:600">lynk.id/mucus</a>
  </div>

  <div class="foot">
    JKam — Rekam suara &amp; kamera jernih 24 jam<br>
    ⚠️ JKam transparan: notifikasi rekaman selalu tampil di HP perekam. Pastikan kamu berhak memantau perangkat tersebut.
  </div>

</div>
</body>
</html>
`;
