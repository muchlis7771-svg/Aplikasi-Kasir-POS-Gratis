export const FLYER_HTML = String.raw`<!doctype html>
<html lang="id"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>JKam — Rekam Suara & Video Jernih 24 Jam</title>
<meta name="description" content="JKam: rekam suara & video jernih 24 jam otomatis. Pantau anak, keluarga & area kerja dari HP kamu. Mulai Rp50.000/bln.">
<meta property="og:title" content="JKam — Rekam Suara & Video Jernih 24 Jam">
<meta property="og:description" content="Rekam otomatis 24 jam, suara jernih, kamera depan & belakang, pantau dari mana saja. Mulai Rp50.000/bln.">
<style>
  *{box-sizing:border-box}
  body{margin:0;background:#EEE9F7;font-family:'Segoe UI',system-ui,-apple-system,Roboto,sans-serif;padding:18px 0 40px}
  .stage{width:100%;max-width:1080px;margin:0 auto}
  .flyer{width:1080px;height:1350px;transform-origin:top left;position:relative;overflow:hidden;border-radius:28px;
    background:linear-gradient(160deg,#FFFFFF 0%, #F6F1FF 55%, #FDF2F8 100%);color:#211B35;box-shadow:0 20px 60px rgba(90,60,160,.18)}
  .blob{position:absolute;border-radius:50%;filter:blur(8px);opacity:.5}
  .chip{display:inline-flex;align-items:center;gap:8px;background:#F1EBFF;color:#6D28D9;border-radius:999px;padding:9px 18px;font-size:19px;font-weight:700}
  .card{background:#fff;border:1px solid #efeafc;border-radius:22px;padding:26px 24px;box-shadow:0 10px 26px rgba(90,60,160,.08)}
  .ic{width:66px;height:66px;border-radius:18px;display:flex;align-items:center;justify-content:center;margin-bottom:16px}
  .card h3{margin:0 0 6px;font-size:25px;font-weight:800;letter-spacing:.2px}
  .card p{margin:0;font-size:18px;line-height:1.35;color:#6B6680}
  .new{display:inline-block;background:#FEF3C7;color:#B45309;font-size:14px;font-weight:800;border-radius:999px;padding:2px 10px;margin-left:8px;vertical-align:middle}
  .cta{display:block;max-width:1080px;margin:22px auto 0;text-align:center}
  .cta a{display:inline-block;background:#6D28D9;color:#fff;text-decoration:none;font-weight:800;font-size:19px;padding:15px 30px;border-radius:14px;box-shadow:0 10px 24px rgba(109,40,217,.28)}
  .cta a.ghost{background:#fff;color:#6D28D9;border:1px solid #d9ccf5;box-shadow:none;margin-left:8px}
  .foot{text-align:center;color:#8b84a0;font-size:14px;margin-top:16px;padding:0 16px}
</style></head><body>
<div class="stage" id="stage">
<div class="flyer" id="flyer">
  <div class="blob" style="width:360px;height:360px;background:#DDD6FE;top:-120px;right:-80px"></div>
  <div class="blob" style="width:300px;height:300px;background:#FBCFE8;bottom:120px;left:-120px;opacity:.45"></div>
  <div class="blob" style="width:220px;height:220px;background:#CFFAFE;top:520px;right:-70px;opacity:.5"></div>
  <div style="position:relative;z-index:1;padding:72px 70px 0;display:flex;flex-direction:column;height:100%">
    <div style="display:flex;align-items:center;justify-content:space-between">
      <div style="display:flex;align-items:center;gap:16px">
        <div style="width:66px;height:66px;border-radius:19px;background:linear-gradient(135deg,#A78BFA,#7C3AED);display:flex;align-items:center;justify-content:center;box-shadow:0 8px 22px rgba(124,58,237,.3)">
          <svg width="34" height="34" viewBox="0 0 24 24" fill="none" aria-hidden="true">
            <path d="M12 15a3 3 0 0 0 3-3V6a3 3 0 1 0-6 0v6a3 3 0 0 0 3 3Z" stroke="#fff" stroke-width="1.8"/>
            <path d="M5 10.5v1a7 7 0 0 0 14 0v-1M12 18.5V22" stroke="#fff" stroke-width="1.8" stroke-linecap="round"/>
          </svg>
        </div>
        <div style="font-size:34px;font-weight:900;letter-spacing:.5px;color:#2E1065">JKam</div>
      </div>
      <span class="chip">Android &amp; Web</span>
    </div>
    <div style="margin-top:44px">
      <div style="font-size:66px;line-height:1.05;font-weight:900;letter-spacing:-1px;color:#211B35">
        Rekam Suara &amp;<br>Video Jernih<br><span style="color:#7C3AED">24 Jam Nonstop</span>
      </div>
      <div style="margin-top:20px;font-size:25px;color:#55506B;line-height:1.4;max-width:820px">
        Pantau anak, keluarga &amp; area kerjamu — hasil rekaman langsung masuk ke HP kamu, dari mana saja.
      </div>
    </div>
    <div style="margin-top:40px;display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:22px">
      <div class="card">
        <div class="ic" style="background:#EDE9FE"><svg width="32" height="32" viewBox="0 0 24 24" fill="none"><path d="M12 2a3 3 0 0 0-3 3v6a3 3 0 0 0 6 0V5a3 3 0 0 0-3-3Z" stroke="#7C3AED" stroke-width="1.8"/><path d="M5 11a7 7 0 0 0 14 0M12 18v4" stroke="#7C3AED" stroke-width="1.8" stroke-linecap="round"/></svg></div>
        <h3>Otomatis 24 Jam</h3><p>Jalan sendiri di latar belakang — tak perlu disentuh.</p>
      </div>
      <div class="card">
        <div class="ic" style="background:#CCFBF1"><svg width="32" height="32" viewBox="0 0 24 24" fill="none"><path d="M4 12v0M8 8v8M12 5v14M16 8v8M20 12v0" stroke="#0D9488" stroke-width="2" stroke-linecap="round"/></svg></div>
        <h3>Suara Jernih</h3><p>Bising diredam, suara pelan dikuatkan jadi jelas.</p>
      </div>
      <div class="card">
        <div class="ic" style="background:#FEF3C7"><svg width="32" height="32" viewBox="0 0 24 24" fill="none"><rect x="3" y="7" width="13" height="10" rx="2" stroke="#D97706" stroke-width="1.8"/><path d="m16 10 5-3v10l-5-3" stroke="#D97706" stroke-width="1.8" stroke-linejoin="round"/></svg></div>
        <h3>Kamera + Suara<span class="new">BARU</span></h3><p>Rekam kamera depan &amp; belakang, bukan cuma suara.</p>
      </div>
      <div class="card">
        <div class="ic" style="background:#FCE7F3"><svg width="32" height="32" viewBox="0 0 24 24" fill="none"><path d="M3 12s3.5-7 9-7 9 7 9 7-3.5 7-9 7-9-7-9-7Z" stroke="#DB2777" stroke-width="1.8"/><circle cx="12" cy="12" r="2.6" stroke="#DB2777" stroke-width="1.8"/></svg></div>
        <h3>Pantau dari HP</h3><p>Dengar &amp; lihat hasil tiap perangkat, kapan saja.</p>
      </div>
    </div>
    <div style="margin-top:auto;padding-bottom:58px">
      <div style="display:flex;align-items:center;justify-content:space-between;gap:20px;background:linear-gradient(135deg,#7C3AED,#6D28D9);border-radius:24px;padding:26px 30px;box-shadow:0 14px 30px rgba(109,40,217,.28)">
        <div>
          <div style="font-size:17px;color:#E9D5FF;font-weight:600">Paket mulai</div>
          <div style="font-size:42px;font-weight:900;color:#fff;line-height:1.05">Rp50.000<span style="font-size:20px;font-weight:600;color:#E9D5FF">/bln</span></div>
        </div>
        <div style="display:inline-flex;align-items:center;gap:10px;background:#fff;color:#6D28D9;border-radius:999px;padding:16px 26px;font-size:22px;font-weight:800">
          Coba Gratis
          <svg width="22" height="22" viewBox="0 0 24 24" fill="none"><path d="M5 12h14M13 6l6 6-6 6" stroke="#6D28D9" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
        </div>
      </div>
      <div style="margin-top:18px;text-align:center;font-size:17px;color:#7C7690">jkam-api.muchlis7771.workers.dev &nbsp;·&nbsp; Transparan — notifikasi rekaman selalu tampil</div>
    </div>
  </div>
</div>
</div>
<div class="cta">
  <a href="/?app=owner">Coba Gratis via Web</a>
  <a class="ghost" href="/promo/">Unduh Aplikasi</a>
</div>
<div class="foot">JKam — rekam suara &amp; kamera jernih 24 jam. Transparan: notifikasi rekaman selalu tampil; pastikan kamu berhak memantau perangkat tersebut.</div>
<script>
  function fit(){ var s=document.getElementById('stage'), f=document.getElementById('flyer');
    var k=Math.min(1, s.clientWidth/1080); f.style.transform='scale('+k+')'; s.style.height=(1350*k)+'px'; }
  fit(); window.addEventListener('resize', fit);
</script>
</body></html>`;
