// Uji beban live JVC: 1 liver + N penonton (Chromium headless, kamera palsu berupa kanvas berisi jam).
// Mengukur: berapa penonton dapat video & suara, jalur (SFU / langsung), jumlah koneksi upload liver,
// dan jeda kamera-ke-layar (glass-to-glass) memakai cap waktu yang digambar di video.
// Pakai: B=http://localhost:8787 N=12 node live-load.js
const { chromium } = require('playwright-core');
const B = process.env.B || 'http://localhost:8787';
const N = +(process.env.N || 12);
const CHROME = process.env.CHROME || '/usr/bin/google-chrome';
const post = async (p, body) => { const r = await fetch(B + '/api' + p, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) }); const j = await r.json(); if (!r.ok) throw new Error(p + ': ' + j.error); return j; };

(async () => {
  const sfx = Date.now() % 1e6;
  const browser = await chromium.launch({ executablePath: CHROME, args: ['--no-sandbox', '--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream', '--autoplay-policy=no-user-gesture-required'] });
  const page = async (tok) => {
    const c = await browser.newContext({ viewport: { width: 480, height: 800 }, permissions: ['camera', 'microphone'] });
    await c.addInitScript((t) => { localStorage.setItem('jvc_token', t); localStorage.setItem('jvc_perm_v1', 'done'); }, tok);
    const p = await c.newPage(); p.on('pageerror', (e) => console.log('PAGEERR', e.message)); return p;
  };
  const liver = await post('/register', { name: 'Uji Liver', login: `ujiliver${sfx}@uji.id`, password: 'rahasia1', role: 'liver' });
  const L = await page(liver.token);
  await L.goto(B + '/#/studio'); await L.waitForSelector('#go');
  // kamera palsu: kanvas 640x480 berisi 16 kotak = bit jam (ms mod 65536) + nada 440 Hz
  await L.evaluate(() => {
    getMedia = async () => {
      const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d');
      const draw = () => { const t = Date.now() % 65536; g.fillStyle = '#808080'; g.fillRect(0, 0, 640, 480);
        for (let i = 0; i < 16; i++) { g.fillStyle = (t >> i) & 1 ? '#fff' : '#000'; g.fillRect((i % 4) * 160, Math.floor(i / 4) * 120, 160, 120); } requestAnimationFrame(draw); };
      draw();
      const ac = new AudioContext(); const o = ac.createOscillator(); o.frequency.value = 440; const d = ac.createMediaStreamDestination(); o.connect(d); o.start();
      const st = c.captureStream(30); st.addTrack(d.stream.getAudioTracks()[0]); return st;
    };
  });
  await L.fill('#lt', 'Uji beban'); await L.click('#go'); await L.waitForSelector('.stage #viewers');
  await L.waitForTimeout(3000);
  console.log('SFU aktif di server:', await L.evaluate(() => !!S.cfg.sfu), '| liver publish ke SFU:', await L.evaluate(() => !!Live.sfu));

  const V = [];
  for (let i = 0; i < N; i++) {
    const v = await post('/register', { name: 'Penonton ' + (i + 1), login: `ujipen${sfx}x${i}@uji.id`, password: 'rahasia1', role: 'visitor' });
    const p = await page(v.token); await p.goto(B + '/#/live/' + liver.user.id); V.push(p);
  }
  const t0 = Date.now();
  const ok = await Promise.all(V.map((p) => p.waitForFunction(() => { const v = document.querySelector('#rv'); return v && v.videoWidth > 0 && v.currentTime > 0; }, null, { timeout: 30000 }).then(() => true, () => false)));
  console.log(`Penonton dapat video: ${ok.filter(Boolean).length}/${N} (semua tersambung dalam ${((Date.now() - t0) / 1000).toFixed(1)} dtk)`);
  await L.waitForTimeout(6000);
  const paths = await Promise.all(V.map((p) => p.evaluate(() => (RTC.peers.has('sfu') ? 'sfu' : 'langsung'))));
  console.log('Jalur penonton:', JSON.stringify(paths.reduce((a, x) => ((a[x] = (a[x] || 0) + 1), a), {})));
  console.log('Koneksi upload liver:', await L.evaluate(() => RTC.peers.size), '(SFU = 1, mode langsung = jumlah penonton)');

  // jeda kamera-ke-layar: baca kotak bit dari video penonton
  const lat = [];
  for (const p of V) {
    const r = await p.evaluate(async () => {
      const v = document.querySelector('#rv'); if (!v || !v.videoWidth) return null;
      const c = document.createElement('canvas'); c.width = 640; c.height = 480; const g = c.getContext('2d'); const out = [];
      for (let k = 0; k < 10; k++) {
        await new Promise((ok) => (v.requestVideoFrameCallback ? v.requestVideoFrameCallback(() => ok()) : setTimeout(ok, 40)));
        g.drawImage(v, 0, 0, 640, 480); let t = 0;
        for (let i = 0; i < 16; i++) { const d = g.getImageData((i % 4) * 160 + 80, Math.floor(i / 4) * 120 + 60, 1, 1).data; if (d[0] > 128) t |= 1 << i; }
        out.push((Date.now() % 65536 - t + 65536) % 65536);
      }
      out.sort((a, b) => a - b); return out[Math.floor(out.length / 2)];
    });
    if (r != null && r < 10000) lat.push(r);
  }
  lat.sort((a, b) => a - b);
  if (lat.length) console.log(`Jeda kamera→layar penonton: median ${lat[Math.floor(lat.length / 2)]} ms, terburuk ${lat[lat.length - 1]} ms (n=${lat.length})`);

  // kualitas: fps, frame hilang, jitter suara, bitrate
  const stats = await Promise.all(V.map((p) => p.evaluate(async () => {
    const pc = RTC.peers.get('sfu') || [...RTC.peers.values()][0]; if (!pc) return null;
    const a = {}; (await pc.getStats()).forEach((s) => { if (s.type === 'inbound-rtp') a[s.kind] = s; });
    return { fps: a.video?.framesPerSecond || 0, lost: (a.video?.packetsLost || 0) + (a.audio?.packetsLost || 0), ajit: Math.round((a.audio?.jitter || 0) * 1000),
      abuf: a.audio?.jitterBufferEmittedCount ? Math.round((a.audio.jitterBufferDelay / a.audio.jitterBufferEmittedCount) * 1000) : 0,
      audio: (a.audio?.totalSamplesReceived || 0) > 0 };
  })));
  const good = stats.filter(Boolean);
  const avg = (k) => (good.reduce((x, s) => x + s[k], 0) / Math.max(1, good.length)).toFixed(1);
  console.log(`Kualitas rata-rata: ${avg('fps')} fps, paket hilang ${avg('lost')}, jitter suara ${avg('ajit')} ms, buffer suara ${avg('abuf')} ms, suara diterima ${good.filter((s) => s.audio).length}/${good.length}`);
  const up = await L.evaluate(async () => { let b = 0; for (const pc of RTC.peers.values()) (await pc.getStats()).forEach((s) => { if (s.type === 'outbound-rtp') b += s.bytesSent || 0; }); return b; });
  console.log(`Total upload liver: ${(up / 1048576).toFixed(1)} MB`);
  await browser.close();
  if (ok.filter(Boolean).length < N) process.exitCode = 1;
})().catch((e) => { console.error('GAGAL', e); process.exit(1); });
