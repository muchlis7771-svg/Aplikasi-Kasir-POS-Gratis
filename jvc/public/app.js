/* JVC frontend - vanilla JS SPA (web, PWA, dan APK via Capacitor) */
'use strict';
const SERVER_KEY = 'jvc_server';
const API = () => (localStorage.getItem(SERVER_KEY) || window.JVC_SERVER || '').replace(/\/$/, '');
const isNativeApp = !!window.Capacitor || location.protocol === 'capacitor:';
const S = { token: localStorage.getItem('jvc_token'), me: null, cfg: null, socket: null, unread: 0, route: '', chatWith: null };
const $ = (s, el = document) => el.querySelector(s);
const $$ = (s, el = document) => [...el.querySelectorAll(s)];
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const rp = (n) => 'Rp ' + Number(n || 0).toLocaleString('id-ID');
const fmtNum = (n) => Number(n || 0).toLocaleString('id-ID');
const fmtTime = (t) => new Date(t).toLocaleString('id-ID', { day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' });
const fmtClock = (t) => new Date(t).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' });
const roleName = { admin: 'Headadmin', liver: 'Liver', visitor: 'Pengunjung', channel: 'Kanal video' };
const genderName = { L: 'Cowok', P: 'Cewek', '': '-' };
const TIERS = { diamond: ['💎', 'Diamond', '#7dd3fc'], gold: ['🥇', 'Gold', '#ffc53d'], silver: ['🥈', 'Silver', '#d4d4e8'], member: ['🙂', 'Member', '#a99fd0'] };
const lvBadge = (u) => (u && u.level ? `<span class="lv lv${Math.min(5, Math.ceil(u.level / 10))}">Lv${u.level}</span>` : '');
const tierBadge = (t) => (TIERS[t] ? `<span class="tier t-${t}">${TIERS[t][0]} ${TIERS[t][1]}</span>` : '');
const PROVIDERS = { bank: ['BCA', 'BRI', 'BNI', 'Mandiri', 'BSI', 'CIMB Niaga', 'Permata', 'BTN', 'Danamon', 'SeaBank', 'Jago', 'Lainnya'], ewallet: ['DANA', 'OVO', 'GoPay', 'ShopeePay', 'LinkAja', 'Lainnya'] };

function toast(msg, type = '') {
  const el = document.createElement('div'); el.className = 'toast ' + type; el.textContent = msg;
  $('#toasts').appendChild(el); setTimeout(() => el.remove(), 3800);
}
async function api(path, opts = {}) {
  const res = await fetch(API() + '/api' + path, {
    method: opts.method || (opts.body ? 'POST' : 'GET'),
    headers: { 'Content-Type': 'application/json', ...(S.token ? { Authorization: 'Bearer ' + S.token } : {}), ...(isNativeApp && window.JVC_APP_VERSION ? { 'X-JVC-App': String(window.JVC_APP_VERSION) } : {}) },
    body: opts.body ? JSON.stringify(opts.body) : undefined,
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401 && S.token) { logoutLocal(); throw new Error(data.error || 'Sesi habis'); }
  if (res.status === 426) { checkAppUpdate(); throw new Error(data.error || 'Silakan update aplikasi'); }
  if (!res.ok) throw new Error(data.error || 'Gagal terhubung ke server');
  return data;
}
// ---- Avatar ilustrasi wanita (gambar kartun buatan sendiri, bukan foto orang asli) untuk Host Hiburan & liver wanita tanpa foto
const GIRL = (() => {
  const cache = new Map();
  const skins = ['#ffe0c7', '#f9d0b0', '#f1c19b', '#e2a97f', '#c98b63', '#a86f4c'];
  const hairs = ['#2b1a12', '#4a2a1a', '#6b3b20', '#1d1d2b', '#8a4b2a', '#3a2440', '#b5653a'];
  const bgs = [['#ff9ac8', '#c86bfa'], ['#ffc38a', '#ff6f91'], ['#8fd3ff', '#a78bfa'], ['#9ef0c8', '#38bdf8'], ['#ffd1e8', '#f472b6'], ['#fde68a', '#fb7185'], ['#c4b5fd', '#f0abfc'], ['#a5f3fc', '#818cf8']];
  const lips = ['#e8577a', '#d9466f', '#f06292', '#c2185b'];
  return (seed) => {
    seed = Math.abs(seed | 0); if (cache.has(seed)) return cache.get(seed);
    let x = seed * 9301 + 49297; const r = (n) => { x = (x * 9301 + 49297) % 233280; return Math.floor((x / 233280) * n); };
    const sk = skins[r(skins.length)], hc = hairs[r(hairs.length)], [b1, b2] = bgs[r(bgs.length)], lp = lips[r(lips.length)];
    const style = r(4), acc = r(4), eye = r(2);
    const back = [
      `<path d="M22 58c-4-26 10-42 28-42s32 16 28 42c-2 16 2 28 8 34H14c6-6 10-18 8-34z" fill="${hc}"/>`, // panjang lurus
      `<path d="M20 52c-2-22 12-36 30-36s32 14 30 36c6 10 2 24-6 30 4-14-2-22-6-24H32c-4 2-10 10-6 24-8-6-12-20-6-30z" fill="${hc}"/>`, // ikal
      `<path d="M24 54c-3-22 9-38 26-38s29 16 26 38c-1 8-4 12-8 14H32c-4-2-7-6-8-14z" fill="${hc}"/>`, // bob
      `<circle cx="50" cy="14" r="12" fill="${hc}"/><path d="M24 54c-3-22 9-36 26-36s29 14 26 36c-2 6-6 8-10 8H34c-4 0-8-2-10-8z" fill="${hc}"/>`, // cepol
    ][style];
    const front = [
      `<path d="M27 46c2-16 12-24 23-24s21 8 23 24c-6-8-14-12-23-12-6 6-14 10-23 12z" fill="${hc}"/>`,
      `<path d="M27 46c0-16 11-25 23-25s23 9 23 25c-4-4-9-9-13-14-4 6-12 10-19 10-5 0-10 2-14 4z" fill="${hc}"/>`,
      `<path d="M26 44c2-14 12-22 24-22s22 8 24 22c-5-3-10-8-12-12-6 5-20 9-36 12z" fill="${hc}"/>`,
      `<path d="M28 44c2-14 11-21 22-21s20 7 22 21c-8-6-16-9-22-9s-14 3-22 9z" fill="${hc}"/>`,
    ][r(4)];
    const accessory = [
      `<path d="M66 26l8-5 1 9-9-1zM66 26l3 8-8-1z" fill="#ff4f8b"/><circle cx="66" cy="27" r="2.6" fill="#ff86b0"/>`, // pita
      `<g fill="#fff"><circle cx="31" cy="32" r="2.6"/><circle cx="35" cy="29" r="2.6"/><circle cx="28" cy="28" r="2.6"/><circle cx="32" cy="25.5" r="2.6"/></g><circle cx="31.5" cy="28.5" r="2" fill="#fbbf24"/>`, // bunga
      `<circle cx="29" cy="60" r="2.2" fill="#fcd34d"/><circle cx="71" cy="60" r="2.2" fill="#fcd34d"/>`, // anting
      `<path d="M30 30c6-8 14-11 20-11s14 3 20 11" stroke="#fff" stroke-width="3" fill="none" stroke-linecap="round" opacity=".9"/>`, // bando
    ][acc];
    const eyes = eye ? `<g fill="#2a1a1a"><ellipse cx="41" cy="52" rx="3" ry="3.6"/><ellipse cx="59" cy="52" rx="3" ry="3.6"/></g><g fill="#fff"><circle cx="42" cy="50.6" r="1.1"/><circle cx="60" cy="50.6" r="1.1"/></g><path d="M36.5 47.5l3-1.5M63.5 47.5l-3-1.5" stroke="#2a1a1a" stroke-width="1.3" stroke-linecap="round"/>`
      : `<path d="M37 52c2.5-3 6.5-3 9 0M54 52c2.5-3 6.5-3 9 0" stroke="#2a1a1a" stroke-width="2.2" fill="none" stroke-linecap="round"/><path d="M36 50.5l-1.5-1.5M64 50.5l1.5-1.5" stroke="#2a1a1a" stroke-width="1.3" stroke-linecap="round"/>`;
    const s = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 100 100"><defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${b1}"/><stop offset="1" stop-color="${b2}"/></linearGradient>
      <radialGradient id="f" cx=".45" cy=".4" r=".7"><stop offset="0" stop-color="#fff" stop-opacity=".35"/><stop offset="1" stop-color="#fff" stop-opacity="0"/></radialGradient></defs>
      <rect width="100" height="100" fill="url(#g)"/><circle cx="20" cy="18" r="10" fill="#fff" opacity=".18"/><circle cx="84" cy="80" r="16" fill="#fff" opacity=".12"/>
      ${back}<path d="M30 100c0-14 8-22 20-22s20 8 20 22z" fill="${sk}"/><path d="M26 100c2-10 10-16 24-16s22 6 24 16z" fill="${b2}" opacity=".9"/><rect x="45" y="66" width="10" height="14" rx="5" fill="${sk}"/>
      <ellipse cx="50" cy="52" rx="20" ry="23" fill="${sk}"/><ellipse cx="50" cy="52" rx="20" ry="23" fill="url(#f)"/>
      ${eyes}<ellipse cx="36" cy="60" rx="4" ry="2.4" fill="#ff7aa2" opacity=".45"/><ellipse cx="64" cy="60" rx="4" ry="2.4" fill="#ff7aa2" opacity=".45"/>
      <path d="M49 56c-.6 2 .2 3 1.6 3" stroke="#000" stroke-opacity=".18" stroke-width="1.4" fill="none" stroke-linecap="round"/><path d="M44.5 63.5c3 3.5 8 3.5 11 0" stroke="${lp}" stroke-width="2.6" fill="none" stroke-linecap="round"/>
      ${front}${accessory}</svg>`;
    const url = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(s.replace(/\s{2,}/g, ' '));
    cache.set(seed, url); return url;
  };
})();
const isGirlAcc = (u) => u && !u.avatar && (u.channel || u.role === 'channel' || u.free_watch || (u.role === 'liver' && u.gender === 'P'));
function avatar(u, cls = '') {
  if (isGirlAcc(u)) u = { ...u, avatar: GIRL(u.id) };
  const init = esc((u?.name || '?').trim()[0]?.toUpperCase() || '?');
  return `<div class="avatar ${cls}">${u?.avatar ? `<img src="${esc(u.avatar)}" alt="">` : init}</div>`;
}
function readImage(file, max = 512, q = 0.85) {
  return new Promise((ok, bad) => {
    const r = new FileReader();
    r.onload = () => {
      const img = new Image();
      img.onload = () => {
        const sc = Math.min(1, max / Math.max(img.width, img.height));
        const c = document.createElement('canvas'); c.width = img.width * sc; c.height = img.height * sc;
        c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); ok(c.toDataURL('image/jpeg', q));
      };
      img.onerror = bad; img.src = r.result;
    };
    r.onerror = bad; r.readAsDataURL(file);
  });
}
function modal(html, onMount) {
  const bg = document.createElement('div'); bg.className = 'modal-bg';
  bg.innerHTML = `<div class="modal">${html}</div>`;
  bg.addEventListener('click', (e) => { if (e.target === bg) bg.remove(); });
  document.body.appendChild(bg);
  const close = () => bg.remove();
  onMount && onMount(bg, close);
  return close;
}
function confirmBox(text) {
  return new Promise((ok) => modal(`<h3>${esc(text)}</h3><div class="row" style="justify-content:flex-end;margin-top:18px"><button class="btn ghost" data-n>Batal</button><button class="btn primary" data-y>Ya</button></div>`,
    (el, close) => { $('[data-n]', el).onclick = () => { close(); ok(false); }; $('[data-y]', el).onclick = () => { close(); ok(true); }; }));
}

// ------------------------------------------------------------------ boot
function trackSource() {
  const src = new URLSearchParams(location.search).get('src');
  if (src && !localStorage.getItem('jvc_src')) localStorage.setItem('jvc_src', src);
  const ref = new URLSearchParams(location.search).get('ref');
  if (ref && /^\d+$/.test(ref) && !localStorage.getItem('jvc_ref')) localStorage.setItem('jvc_ref', ref);
  if (!sessionStorage.getItem('jvc_hit')) {
    sessionStorage.setItem('jvc_hit', 1);
    fetch(API() + '/api/public/hit', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ src: src || localStorage.getItem('jvc_src') || (isNativeApp ? 'apk' : 'langsung'), ev: 'visit' }) }).catch(() => {});
  }
}
async function boot() {
  trackSource();
  if ('serviceWorker' in navigator && !isNativeApp && location.protocol.startsWith('http')) navigator.serviceWorker.register('sw.js').catch(() => {});
  window.addEventListener('hashchange', () => render());
  if (isNativeApp && !API()) return renderServerSetup();
  try { S.cfg = await api('/config'); } catch (e) { if (isNativeApp) return renderServerSetup(e.message); }
  if (isNativeApp) {
    if (await checkAppUpdate()) return; // wajib update dulu sebelum bisa dipakai
    // cek lagi setiap aplikasi dibuka dari latar belakang, saat online kembali, dan tiap 5 menit
    const recheck = () => { if (document.visibilityState !== 'hidden') checkAppUpdate(); };
    document.addEventListener('visibilitychange', recheck); document.addEventListener('resume', recheck);
    window.addEventListener('focus', recheck); window.addEventListener('online', recheck); window.addEventListener('pageshow', recheck);
    setInterval(recheck, 5 * 60e3);
  }
  if (S.token) {
    try { S.me = (await api('/me')).user; } catch { logoutLocal(true); }
    if (S.me && S.me.role === 'admin' && isNativeApp) { logoutLocal(true); toast('Headadmin silakan login lewat browser (web JVC).', 'err'); }
    if (S.me) connectSocket();
  }
  FX.init(); PTR.init();
  await render();
  if (S.me) setTimeout(() => Perm.onboard(), 600);
}
// APK: cek versi terbaru di server; bila ada, wajib update (unduh APK baru dari server)
async function checkAppUpdate() {
  try {
    const info = await fetch(API() + '/api/public/apps', { cache: 'no-store' }).then((r) => r.json());
    const mine = Number(window.JVC_APP_VERSION || 0);
    if (!info.code || !mine || info.code <= mine || $('#forceUpd')) return !!$('#forceUpd');
    const bg = document.createElement('div'); bg.className = 'modal-bg'; bg.style.zIndex = 999; bg.id = 'forceUpd';
    bg.innerHTML = `<div class="modal" style="text-align:center"><div style="font-size:48px">🚀</div><h2>Update tersedia</h2>
      <p class="muted">Versi baru JVC <b>v${esc(info.version)}</b> sudah tersedia. Perbarui aplikasi untuk melanjutkan.</p>
      <div class="aiprog hidden" id="updBar" style="margin:6px 0 10px"><i></i></div>
      <button class="btn primary block" id="updGo">⬇️ Update sekarang</button>
      <p class="small muted" id="updMsg" style="margin-top:12px">Unduh & pasang langsung dari aplikasi.</p>
      <a class="small" id="updAlt" href="${esc(info.downloads.android)}" target="_blank" style="display:none;color:#d6246e;font-weight:700">Unduh lewat browser</a></div>`;
    document.body.appendChild(bg);
    const up = window.Capacitor?.Plugins?.AppUpdater;
    const msg = (t) => ($('#updMsg').innerHTML = t);
    const go = $('#updGo');
    if (!up) { go.onclick = () => window.open(info.downloads.android + '?src=update', '_system'); msg('Halaman unduhan akan terbuka. Tekan <b>Unduh APK</b>, lalu buka file JVC.apk dan tekan <b>Update / Pasang</b>.'); return true; }
    let busy = false;
    go.onclick = async () => {
      if (busy) return; busy = true; go.disabled = true;
      try {
        const { allowed } = await up.canInstall();
        if (!allowed) {
          msg('Izinkan JVC memasang update: aktifkan <b>Izinkan dari sumber ini</b>, lalu kembali ke JVC.');
          await up.openInstallSettings(); busy = false; go.disabled = false; go.textContent = '⬇️ Lanjut update'; return;
        }
        const bar = $('#updBar'); bar.classList.remove('hidden');
        const h = await up.addListener('progress', (p) => { if (p.percent >= 0) { bar.firstChild.style.width = p.percent + '%'; go.textContent = `Mengunduh ${p.percent}%`; } else go.textContent = `Mengunduh ${(p.bytes / 1048576).toFixed(1)} MB`; });
        await up.download({ url: (info.downloads.apk || info.downloads.android) + '?src=update' });
        h?.remove?.();
        go.textContent = '📲 Pasang update'; msg('Unduhan selesai. Tekan <b>Pasang / Update</b> di layar Android.');
        await up.install();
        go.onclick = () => up.install();
      } catch (e) {
        msg('Gagal: ' + esc(e.message || e) + '. Coba lagi atau unduh lewat browser.'); $('#updAlt').style.display = 'inline';
        go.textContent = '⬇️ Coba lagi';
      }
      busy = false; go.disabled = false;
    };
    return true;
  } catch { return false; }
}
function renderServerSetup(err) {
  $('#app').innerHTML = `<div class="auth"><div class="panel" style="grid-column:1/-1"><div class="box">
    <div class="brand"><div class="logo">▶</div>JVC</div>
    <h2>Alamat server</h2><p class="muted small">Masukkan alamat server JVC (contoh: https://jvc.domainkamu.com)</p>
    ${err ? `<p class="small" style="color:var(--red)">${esc(err)}</p>` : ''}
    <input class="input" id="srv" placeholder="https://..." value="${esc(API())}"><br><br>
    <button class="btn primary block" id="go">Simpan & lanjut</button></div></div></div>`;
  $('#go').onclick = () => { localStorage.setItem(SERVER_KEY, $('#srv').value.trim()); location.reload(); };
}
function logoutLocal(silent) {
  localStorage.removeItem('jvc_token'); S.token = null; S.me = null;
  S.socket?.disconnect(); S.socket = null;
  if (!silent) location.hash = '#/welcome';
}
function setSession(d) {
  if (d.user.role === 'admin' && isNativeApp) { toast('Akun Headadmin hanya bisa dipakai lewat browser (web JVC).', 'err'); return; }
  S.token = d.token; S.me = d.user; localStorage.setItem('jvc_token', d.token); connectSocket(); setTimeout(() => Perm.onboard(), 1200);
  location.hash = S.me.role === 'admin' ? '#/admin' : S.me.role === 'liver' ? '#/studio' : '#/home';
  render();
}

// ------------------------------------------------------------------ socket (WebSocket + auto-reconnect)
class WSock {
  constructor(token) { this.token = token; this.h = {}; this.acks = new Map(); this.n = 0; this.q = []; this.dead = false; this.retry = 0; this.open(); }
  url() { const base = API() || location.origin; return base.replace(/^http/, 'ws') + '/ws?token=' + encodeURIComponent(this.token) + (isNativeApp && window.JVC_APP_VERSION ? '&v=' + window.JVC_APP_VERSION : ''); }
  // kembali ke aplikasi / internet kembali: cek koneksi, sambung ulang segera bila mati
  wake() {
    if (this.dead) return;
    const ws = this.ws;
    if (!ws || ws.readyState > 1 || Date.now() - (this.lastPong || 0) > 60e3) { try { ws && (ws.onclose = null, ws.close()); } catch {} clearInterval(this.ping); this.retry = 0; this.open(); }
    else if (ws.readyState === 1) ws.send('{"e":"ping"}');
  }
  open() {
    if (!this.wired) { this.wired = true; const w = () => document.visibilityState === 'visible' && this.wake(); document.addEventListener('visibilitychange', w); window.addEventListener('online', w); document.addEventListener('resume', w); }
    const ws = this.ws = new WebSocket(this.url());
    ws.onopen = () => { this.retry = 0; this.lastPong = Date.now(); const q = this.q; this.q = []; q.forEach((m) => ws.send(m)); this.fire('connect'); };
    ws.onmessage = (ev) => { let m; try { m = JSON.parse(ev.data); } catch { return; } if (m.a) { const cb = this.acks.get(m.a); this.acks.delete(m.a); cb && cb(m.d); } else this.fire(m.e, m.d); };
    ws.onclose = (ev) => {
      clearInterval(this.ping);
      if (ev.code === 4001) { this.dead = true; return this.fire('unauthorized'); }
      if (!this.dead) setTimeout(() => !this.dead && this.open(), Math.min(10000, 800 * 2 ** this.retry++));
    };
    this.ping = setInterval(() => ws.readyState === 1 && ws.send('{"e":"ping"}'), 25000);
  }
  on(e, fn) { (this.h[e] = this.h[e] || []).push(fn); }
  fire(e, d) { (this.h[e] || []).forEach((fn) => { try { fn(d); } catch (err) { console.error(err); } }); }
  emit(e, d, cb) {
    const m = { e, d }; if (cb) { m.a = ++this.n; this.acks.set(m.a, cb); }
    const s = JSON.stringify(m);
    if (this.ws.readyState === 1) this.ws.send(s); else this.q.push(s);
  }
  disconnect() { this.dead = true; clearInterval(this.ping); try { this.ws.close(); } catch {} }
}
function connectSocket() {
  if (S.socket) S.socket.disconnect();
  const sock = new WSock(S.token);
  S.socket = sock;
  sock.on('unauthorized', () => logoutLocal());
  sock.on('me', (u) => { S.me = u; updateChrome(); if (S.route === 'wallet' || S.route === 'studio') refreshMeBits(); });
  sock.on('dm', (m) => {
    const other = m.from_id === S.me.id ? m.to_id : m.from_id;
    if (S.route === 'chat' && S.chatWith === other) { appendMsg(m); if (m.from_id !== S.me.id) sock.emit('dm:read', { from: other }); }
    else if (m.from_id !== S.me.id) { S.unread++; updateChrome(); toast('💬 Pesan baru'); if (S.route === 'chats') render(); }
  });
  sock.on('dm:typing', ({ from }) => { if (S.route === 'chat' && S.chatWith === from) { const t = $('#typing'); if (t) { t.classList.remove('hidden'); clearTimeout(t._t); t._t = setTimeout(() => t.classList.add('hidden'), 2000); } } });
  sock.on('lives:changed', () => { if (['home', 'admin', 'admin-lives'].includes(S.route)) softRefresh(); });
  sock.on('presence', () => { if (['home', 'people'].includes(S.route)) softRefresh(); });
  sock.on('pong', () => { sock.lastPong = Date.now(); });
  sock.on('status:new', () => Stories.refresh());
  sock.on('status:new', (d) => { if (S.route === 'status' && d.user_id !== S.me?.id) { const t = $('.ftabs'); if (t && !$('#fpill')) { const b = document.createElement('button'); b.id = 'fpill'; b.className = 'fpill'; b.textContent = 'Status baru ↑'; b.onclick = () => VIEWS.status(Feed.tab); t.parentNode.appendChild(b); } } });
  sock.on('admin:refresh', () => { if (S.route === 'admin') softRefresh(); });
  sock.on('rtc:signal', ({ from, data }) => RTC.onSignal(from, data));
  sock.on('call:incoming', (d) => Call.incoming(d));
  sock.on('call:accepted', (d) => Call.accepted(d));
  sock.on('call:ended', (d) => Call.ended(d));
  sock.on('live:viewer-joined', (d) => Live.viewerJoined(d));
  sock.on('live:resfu', () => Live.resfu());
  let firstConn = true; sock.on('connect', () => { if (firstConn) { firstConn = false; return; } Live.reconnected().catch(() => {}); });
  sock.on('live:viewer-left', (d) => Live.viewerLeft(d));
  sock.on('live:count', (d) => { const el = $('#viewers'); if (el) el.textContent = d.viewers; });
  sock.on('live:chat', (d) => Live.chat(d));
  sock.on('live:heart', () => Live.heart());
  sock.on('gift', (d) => Gifts.show(d));
  sock.on('live:started', ({ liver, title }) => {
    const el = document.createElement('div'); el.className = 'toast ok'; el.style.pointerEvents = 'auto'; el.style.cursor = 'pointer';
    el.innerHTML = `🔴 <b>${esc(liver.name)}</b> mulai live: ${esc(title)} · <u>Tonton</u>`;
    const drop = () => el.parentNode && el.parentNode.removeChild(el);
    el.onclick = () => { location.hash = '#/live/' + liver.id; drop(); };
    $('#toasts').appendChild(el); setTimeout(drop, 12000);
    try { navigator.vibrate?.(200); } catch {}
  });
  sock.on('live:ended', () => Live.endedByHost());
  sock.on('live:kicked', ({ reason }) => Live.kicked(reason));
  sock.on('live:forced', ({ reason }) => Live.forced(reason));
  sock.on('live:chatmode', ({ off }) => Live.chatMode(off));
  sock.on('cam:request', (d) => Cam.request(d));
  sock.on('cam:cancel', (d) => Cam.cancel(d));
  sock.on('cam:accepted', (d) => Cam.accepted(d));
  sock.on('cam:declined', (d) => Cam.declined(d));
  sock.on('cam:ended', (d) => Cam.ended(d));
  sock.on('cam:signal', (d) => Cam.signal(d));
  sock.on('rb:chat', (d) => Rb.chat(d));
  sock.on('rb:count', (d) => Rb.count(d));
  sock.on('rb:ended', (d) => Rb.ended(d));
  sock.on('rb:reload', (d) => Rb.reload(d));
  sock.on('rec:stop', ({ reason }) => Rec.open && Rec.paywall(reason));
  sock.on('billing:tick', (t) => { if (t.kind === 'rec') { Rec.charged = true; Rec.info(t.free_used, t.free_left); } });
  sock.on('billing:tick', ({ free_used }) => { const el = $('#billinfo'); if (el) el.textContent = free_used ? `🎁 Gratis · sisa ${S.me.free_left} mnt` : `🪙 ${fmtNum(S.me.tokens)} token`; });
  let unreadLoaded = false;
  sock.on('connect', async () => { if (!unreadLoaded) { unreadLoaded = true; try { const { chats } = await api('/chats'); S.unread = chats.reduce((a, c) => a + c.unread, 0); updateChrome(); } catch {} } });
}
let softTimer;
function softRefresh() { clearTimeout(softTimer); softTimer = setTimeout(() => render(true), 400); }

// ------------------------------------------------------------------ router / chrome
const svg = (d, f) => `<svg viewBox="0 0 24 24" width="22" height="22" fill="${f ? 'currentColor' : 'none'}" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${d}</svg>`;
const ICO = {
  x: svg('<path d="M6 6l12 12M18 6 6 18"/>'),
  globe: svg('<circle cx="12" cy="12" r="9"/><path d="M3 12h18M12 3c2.5 2.7 3.8 5.7 3.8 9s-1.3 6.3-3.8 9c-2.5-2.7-3.8-5.7-3.8-9S9.5 5.7 12 3z"/>'),
  lock: svg('<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V8a4 4 0 0 1 8 0v3"/>'),
  smile: svg('<circle cx="12" cy="12" r="9"/><path d="M8.5 14.5c1.8 2 5.2 2 7 0"/><path d="M9 9.5h.01M15 9.5h.01" stroke-width="3"/>'),
  home: svg('<path d="M3 10.5 12 3l9 7.5V20a1 1 0 0 1-1 1h-5v-6h-6v6H4a1 1 0 0 1-1-1z"/>'),
  play: svg('<rect x="3" y="3" width="18" height="18" rx="5"/><path d="m10 8.5 5 3.5-5 3.5z" fill="currentColor"/>'),
  trophy: svg('<path d="M8 21h8M12 17v4M7 4h10v5a5 5 0 0 1-10 0z"/><path d="M17 5h3v2a3 3 0 0 1-3 3M7 5H4v2a3 3 0 0 0 3 3"/>'),
  users: svg('<circle cx="9" cy="8" r="3.5"/><path d="M2.5 20a6.5 6.5 0 0 1 13 0"/><path d="M16 4.5a3.5 3.5 0 0 1 0 7M18 14a6 6 0 0 1 3.5 6"/>'),
  chat: svg('<path d="M21 12a8 8 0 0 1-11.6 7.1L4 20.5l1.4-4.7A8 8 0 1 1 21 12z"/>'),
  coin: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v10M9.5 9.5c0-1 1-1.8 2.5-1.8s2.5.7 2.5 1.8-1 1.6-2.5 1.8-2.5.8-2.5 1.9 1 1.8 2.5 1.8 2.5-.8 2.5-1.8"/>'),
  user: svg('<circle cx="12" cy="8" r="4"/><path d="M4 21a8 8 0 0 1 16 0"/>'),
  video: svg('<rect x="2.5" y="6" width="13" height="12" rx="3"/><path d="m15.5 10 6-3.5v11l-6-3.5"/>'),
  wallet: svg('<path d="M3 7a2 2 0 0 1 2-2h13v4"/><rect x="3" y="7" width="18" height="13" rx="2"/><circle cx="16.5" cy="13.5" r="1.3" fill="currentColor"/>'),
  chart: svg('<path d="M4 20V10M10 20V4M16 20v-7M22 20H2"/>'),
  receipt: svg('<path d="M6 2h12v20l-3-2-3 2-3-2-3 2z"/><path d="M9 7h6M9 11h6M9 15h4"/>'),
  film: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><path d="M7 3v18M17 3v18M3 8h4M3 16h4M17 8h4M17 16h4"/>'),
  eye: svg('<path d="M2 12s3.5-7 10-7 10 7 10 7-3.5 7-10 7S2 12 2 12z"/><circle cx="12" cy="12" r="3"/>'),
  cash: svg('<rect x="2" y="6" width="20" height="12" rx="2"/><circle cx="12" cy="12" r="2.5"/><path d="M6 9v6M18 9v6"/>'),
  clock: svg('<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>'),
  gear: svg('<circle cx="12" cy="12" r="3"/><path d="M19.4 15a1.7 1.7 0 0 0 .3 1.8l.1.1a2 2 0 1 1-2.8 2.8l-.1-.1a1.7 1.7 0 0 0-1.8-.3 1.7 1.7 0 0 0-1 1.5V21a2 2 0 1 1-4 0v-.1a1.7 1.7 0 0 0-1.1-1.5 1.7 1.7 0 0 0-1.8.3l-.1.1a2 2 0 1 1-2.8-2.8l.1-.1a1.7 1.7 0 0 0 .3-1.8 1.7 1.7 0 0 0-1.5-1H3a2 2 0 1 1 0-4h.1a1.7 1.7 0 0 0 1.5-1.1 1.7 1.7 0 0 0-.3-1.8l-.1-.1a2 2 0 1 1 2.8-2.8l.1.1a1.7 1.7 0 0 0 1.8.3H9a1.7 1.7 0 0 0 1-1.5V3a2 2 0 1 1 4 0v.1a1.7 1.7 0 0 0 1 1.5 1.7 1.7 0 0 0 1.8-.3l.1-.1a2 2 0 1 1 2.8 2.8l-.1.1a1.7 1.7 0 0 0-.3 1.8V9a1.7 1.7 0 0 0 1.5 1H21a2 2 0 1 1 0 4h-.1a1.7 1.7 0 0 0-1.5 1z"/>'),
  heart: svg('<path d="M12 21s-7.5-4.6-9.5-9.3C1 8 3.3 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.7 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21z"/>'),
  heartF: svg('<path d="M12 21s-7.5-4.6-9.5-9.3C1 8 3.3 4.5 7 4.5c2 0 3.6 1.1 5 3 1.4-1.9 3-3 5-3 3.7 0 6 3.5 4.5 7.2C19.5 16.4 12 21 12 21z"/>', 1),
  share: svg('<circle cx="18" cy="5" r="3"/><circle cx="6" cy="12" r="3"/><circle cx="18" cy="19" r="3"/><path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4"/>'),
  plus: svg('<path d="M12 5v14M5 12h14"/>'),
  sound: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="M15.5 8.5a5 5 0 0 1 0 7M18.5 5.5a9 9 0 0 1 0 13"/>'),
  mute: svg('<path d="M11 5 6 9H3v6h3l5 4z"/><path d="m22 9-6 6M16 9l6 6"/>'),
  trash: svg('<path d="M3 6h18M8 6V4h8v2M6 6l1 15h10l1-15"/>'),
  image: svg('<rect x="3" y="3" width="18" height="18" rx="3"/><circle cx="9" cy="9" r="2"/><path d="m21 15-5-5L5 21"/>'),
  live: svg('<circle cx="12" cy="12" r="3" fill="currentColor"/><path d="M7.8 16.2a6 6 0 0 1 0-8.4M16.2 7.8a6 6 0 0 1 0 8.4M4.9 19.1a10 10 0 0 1 0-14.2M19.1 4.9a10 10 0 0 1 0 14.2"/>'),
  star: svg('<path d="m12 3 2.8 5.7 6.2.9-4.5 4.4 1 6.2L12 17.3 6.5 20.2l1-6.2L3 9.6l6.2-.9z"/>'),
  sparkle: svg('<path d="M12 3v4M12 17v4M3 12h4M17 12h4M6 6l2.5 2.5M15.5 15.5 18 18M6 18l2.5-2.5M15.5 8.5 18 6"/>'),
};
// ---- Ikon 3D: ubin gradien dengan kilap, bayangan dalam, dan bayangan jatuh. Dipakai di menu, judul, kartu statistik dan chip token.
Object.assign(ICO, {
  pin: svg('<path d="M12 21s-7-6.2-7-11.5A7 7 0 0 1 19 9.5C19 14.8 12 21 12 21z"/><circle cx="12" cy="9.5" r="2.5"/>'),
  gift: svg('<rect x="3" y="8" width="18" height="4" rx="1"/><path d="M5 12v9h14v-9M12 8v13M12 8S10.5 3 8 3.5 6.5 8 12 8zM12 8s1.5-5 4-4.5S17.5 8 12 8z"/>'),
  camera: svg('<path d="M4 8h3l2-3h6l2 3h3a1 1 0 0 1 1 1v10a1 1 0 0 1-1 1H4a1 1 0 0 1-1-1V9a1 1 0 0 1 1-1z"/><circle cx="12" cy="13.5" r="3.5"/>'),
  mic: svg('<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5.5 11a6.5 6.5 0 0 0 13 0M12 17.5V21"/>'),
  rocket: svg('<path d="M14 4c3-1.5 6-1 6-1s.5 3-1 6l-6 6-4-4 5-7zM9 11l-4 1-2 3 4 1M13 15l-1 4-3 2-1-4"/><circle cx="15.5" cy="8.5" r="1.3"/>'),
  bank: svg('<path d="M3 9.5 12 4l9 5.5M5 10v8M9.5 10v8M14.5 10v8M19 10v8M3 20h18"/>'),
  diamond: svg('<path d="M6 3h12l3 6-9 12L3 9l3-6zM3 9h18M9.5 3 8 9l4 12 4-12-1.5-6"/>'),
  crown: svg('<path d="M3 7l4.5 4L12 4l4.5 7L21 7l-2 12H5L3 7z"/>'),
  tv: svg('<rect x="3" y="6" width="18" height="13" rx="2"/><path d="m8 2 4 4 4-4"/>'),
  mega: svg('<path d="M3 10v4h3l7 4V6L6 10H3zM16.5 9a4 4 0 0 1 0 6M19 6.5a7.5 7.5 0 0 1 0 11"/>'),
  scissors: svg('<circle cx="6" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M8.5 7.5 20 18M8.5 16.5 20 6"/>'),
  upload: svg('<path d="M12 16V4M7 9l5-5 5 5M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3"/>'),
  swap: svg('<path d="M4 8h13l-3-3M20 16H7l3 3"/>'),
  tag: svg('<path d="M3 12V4h8l10 10-7 7L3 12z"/><circle cx="7.5" cy="8.5" r="1.4"/>'),
  fire: svg('<path d="M12 21c-4 0-7-2.8-7-6.5 0-3.4 2.6-5.6 4-8.5.6 2 1.8 3 3 3.5C12 6 13 4 15 3c0 4 4 6 4 11 0 4-3 7-7 7z"/>'),
  hands: svg('<path d="M7 11 3 15l5 5 3-3M17 11l4 4-5 5-3-3M7 11l4-4 3 3M17 11l-4-4M9.5 13.5l2 2M12 11l2.5 2.5"/>'),
  shield: svg('<path d="M12 3 4 6v6c0 4.5 3.4 8 8 9 4.6-1 8-4.5 8-9V6l-8-3z"/><path d="m9 12 2 2 4-4"/>'),
});
const I3 = (name, tone = 'pink', cls = '') => `<span class="i3 t-${tone} ${cls}">${ICO[name] || ''}</span>`;
const EMO3 = {
  '🪙': ['coin', 'amber'], '💰': ['wallet', 'green'], '🎥': ['video', 'pink'], '📹': ['video', 'violet'], '📍': ['pin', 'red'], '🎁': ['gift', 'pink'],
  '🏦': ['bank', 'blue'], '🔐': ['lock', 'violet'], '🏷️': ['tag', 'amber'], '🎬': ['film', 'violet'], '💎': ['diamond', 'cyan'], '🚀': ['rocket', 'orange'],
  '🤝': ['hands', 'green'], '📊': ['chart', 'blue'], '⚙️': ['gear', 'slate'], '👥': ['users', 'cyan'], '🧾': ['receipt', 'amber'], '💬': ['chat', 'cyan'],
  '🔴': ['live', 'red'], '📡': ['live', 'red'], '🏆': ['trophy', 'amber'], '📷': ['camera', 'blue'], '🎙️': ['mic', 'pink'], '✨': ['sparkle', 'violet'],
  '🔥': ['fire', 'orange'], '💸': ['cash', 'green'], '🕒': ['clock', 'blue'], '⭐': ['star', 'amber'], '🌟': ['star', 'amber'], '👑': ['crown', 'amber'],
  '📈': ['chart', 'green'], '📺': ['tv', 'violet'], '📢': ['mega', 'orange'], '💱': ['swap', 'blue'], '💝': ['heartF', 'pink'], '⬆️': ['upload', 'blue'],
  '✂️': ['scissors', 'violet'], '💞': ['heartF', 'pink'], '📝': ['image', 'cyan'], '💹': ['chart', 'green'], '🛡️': ['shield', 'green'],
};
const EMO_RE = new RegExp('^\\s*(' + Object.keys(EMO3).map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\uFE0F?\\s*');
const EMO_END = new RegExp('\\s*(' + Object.keys(EMO3).map((e) => e.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('|') + ')\\uFE0F?\\s*$');
// ganti emoji di awal judul / kartu statistik / chip token dengan ikon 3D
function deco3d(root = document) {
  root.querySelectorAll('h1').forEach((el) => { // emoji di akhir judul halaman -> ikon di depan
    const n = el.lastChild; if (!n || n.nodeType !== 3 || el.querySelector('.i3')) return;
    const m = EMO_END.exec(n.nodeValue); if (!m) return;
    n.nodeValue = n.nodeValue.slice(0, m.index); const [name, tone] = EMO3[m[1]]; el.insertAdjacentHTML('afterbegin', I3(name, tone, 'hd') + ' ');
  });
  root.querySelectorAll('h1,h2,h3,.stat .i,.chip.token,.tokchip,.earnchip,.earnchip2,.btn:not(.round),.promo b,.pkg b,.banner .small,.card>.small:first-child').forEach((el) => {
    const n = el.firstChild; if (!n || n.nodeType !== 3) return;
    const m = EMO_RE.exec(n.nodeValue); if (!m) return;
    const [name, tone] = EMO3[m[1]];
    n.nodeValue = n.nodeValue.slice(m[0].length);
    el.insertAdjacentHTML('afterbegin', I3(name, tone, el.matches('h1,h2,h3') ? 'hd' : el.matches('.stat .i') ? 'st' : 'xs') + (el.matches('.stat .i') ? '' : ' '));
  });
}
{ let q = 0; new MutationObserver(() => { if (q) return; q = requestAnimationFrame(() => { q = 0; deco3d(); }); }).observe(document.documentElement, { childList: true, subtree: true, characterData: true }); }
const ROUTE_ICO = { nearby: 'pin', dramas: 'tv', drama: 'tv', 'admin-drama': 'tv', home: 'home', status: 'play', rank: 'trophy', people: 'users', chats: 'chat', wallet: 'coin', profile: 'user', studio: 'video', earnings: 'wallet',
  admin: 'chart', 'admin-users': 'users', 'admin-orders': 'receipt', 'admin-media': 'film', 'admin-clipper': 'film', 'admin-withdrawals': 'cash', 'admin-sessions': 'clock', 'admin-settings': 'gear', 'admin-profit': 'wallet', 'admin-lives': 'live' };
const NAV = {
  visitor: [['home', '🏠', 'Beranda'], ['dramas', '🎞️', 'Drama'], ['status', '📝', 'Feed'], ['nearby', '📍', 'Terdekat'], ['rank', '🏆', 'Peringkat'], ['people', '💞', 'Cari Teman'], ['chats', '💬', 'Chat'], ['wallet', '🪙', 'Token'], ['profile', '👤', 'Profil']],
  liver: [['studio', '🎥', 'Studio'], ['home', '🏠', 'Beranda'], ['dramas', '🎞️', 'Drama'], ['status', '📝', 'Feed'], ['nearby', '📍', 'Terdekat'], ['rank', '🏆', 'Peringkat'], ['chats', '💬', 'Chat'], ['earnings', '💰', 'Pendapatan'], ['profile', '👤', 'Profil']],
  admin: [['admin', '📊', 'Dashboard'], ['admin-users', '👥', 'Pengguna'], ['admin-orders', '🧾', 'Pesanan'], ['chats', '💬', 'Chat'], ['admin-clipper', '✂️', 'Clipper'], ['admin-media', '🎬', 'Video']],
};
function shell(content) {
  const nav = NAV[S.me.role];
  const TONE = { nearby: 'red', dramas: 'violet', 'admin-drama': 'violet', home: 'pink', status: 'cyan', rank: 'amber', people: 'red', chats: 'blue', wallet: 'amber', profile: 'violet', studio: 'pink', earnings: 'green', admin: 'blue', 'admin-users': 'cyan', 'admin-orders': 'amber', 'admin-media': 'violet', 'admin-clipper': 'pink', 'admin-withdrawals': 'green', 'admin-sessions': 'slate', 'admin-settings': 'slate', 'admin-profit': 'green', 'admin-lives': 'red' };
  const link = ([r, i, t]) => `<a href="#/${r}" data-r="${r}"><span class="ico">${ICO[ROUTE_ICO[r]] ? I3(ROUTE_ICO[r], TONE[r] || 'pink', 'nv') : i}</span><span>${t}</span>${r === 'chats' ? '<span class="badge unread hidden"></span>' : ''}</a>`;
  return `<div class="topbar"><div class="brand"><div class="logo">▶</div>${esc(S.cfg?.app_name || 'JVC')}</div>
      <div class="row">${S.me.role === 'visitor' ? `<a href="#/wallet" class="chip token tokchip">🪙 ${fmtNum(S.me.tokens)}</a>` : ''}${S.me.role === 'liver' ? `<a href="#/earnings" class="chip token earnchip">💰 ${fmtNum(S.me.earnings)}</a>` : ''}<a href="#/profile">${avatar(S.me, 'sm')}</a></div></div>
    <div class="shell"><aside class="sidebar"><div class="brand"><div class="logo">▶</div>${esc(S.cfg?.app_name || 'JVC')}</div>
      <nav class="nav col" style="gap:4px">${nav.map(link).join('')}${S.me.role === 'admin' ? link(['admin-drama', '🎞️', 'Drama & Movie']) + link(['admin-profit', '💹', 'Keuntungan']) + link(['admin-lives', '🔴', 'Pantau Live']) + link(['home', ICO.eye, 'Beranda pengguna']) + link(['status', '📝', 'Feed']) + link(['rank', '🏆', 'Peringkat']) + link(['admin-withdrawals', '💸', 'Pencairan']) + link(['admin-sessions', '🕒', 'Riwayat Sesi']) + link(['admin-settings', '⚙️', 'Pengaturan']) : ''}</nav>
      <div id="installBox"></div>
      <div class="me-card">${avatar(S.me)}<div style="min-width:0;flex:1"><div style="font-weight:700;overflow:hidden;text-overflow:ellipsis">${esc(S.me.name)}</div>
        <div class="small muted">${roleName[S.me.role]}${S.me.role === 'visitor' ? ` · <span class="tokchip">🪙 ${fmtNum(S.me.tokens)}</span>` : ''}</div></div></div></aside>
    <main class="main" id="main">${content}</main></div>
    <div class="fxlayer" aria-hidden="true">${'<i></i>'.repeat(12)}</div>
    <nav class="bottomnav">${nav.filter((x) => !['people', 'rank', 'status', 'nearby'].includes(x[0]) && !(S.me.role === 'liver' && x[0] === 'earnings')).map(link).join('')}</nav>`;
}
function updateChrome() {
  $$('.nav a, .bottomnav a').forEach((a) => a.classList.toggle('active', a.dataset.r === S.route || (S.route === 'chat' && a.dataset.r === 'chats')));
  $$('.unread').forEach((b) => { b.textContent = S.unread; b.classList.toggle('hidden', !S.unread); });
  if (S.me) { $$('.tokchip').forEach((e) => (e.textContent = '🪙 ' + fmtNum(S.me.tokens))); $$('.earnchip').forEach((e) => (e.textContent = '💰 ' + fmtNum(S.me.earnings))); }
  const ib = $('#installBox'); if (ib && deferredInstall) ib.innerHTML = `<button class="btn ghost block sm" onclick="installApp()">📲 Instal Aplikasi</button>`;
}
let deferredInstall = null;
window.addEventListener('beforeinstallprompt', (e) => { e.preventDefault(); deferredInstall = e; updateChrome(); });
window.installApp = async () => { if (!deferredInstall) return; deferredInstall.prompt(); deferredInstall = null; updateChrome(); };

// Tombol back Android: tutup jendela/pemutar dulu, lalu kembali ke halaman sebelumnya; di halaman utama harus tekan 2x untuk keluar.
let backAt = 0, navDepth = 0, backing = false;
window.addEventListener('hashchange', () => { if (backing) { backing = false; navDepth = Math.max(0, navDepth - 1); } else navDepth++; });
window.jvcBack = () => {
  const sv = $('.sview'); if (sv) { sv.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' })); $('.sview [data-sx]')?.click(); return 'ok'; }
  const mb = [...$$('.modal-bg')].filter((m) => m.id !== 'forceUpd').pop(); if (mb) { mb.remove(); return 'ok'; }
  if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); return 'ok'; }
  if (typeof Call !== 'undefined' && Call.id) { toast('Tekan tombol tutup merah untuk mengakhiri panggilan'); return 'ok'; }
  if (typeof Live !== 'undefined' && Live.hosting) { confirmBox('Kamu sedang live. Akhiri live?').then((y) => y && Live.stopHost()); return 'ok'; }
  const r = (location.hash.replace(/^#\/?/, '') || '').split('/')[0];
  const def = !S.me ? 'welcome' : S.me.role === 'admin' ? 'admin' : S.me.role === 'liver' ? 'studio' : 'home';
  const top = !r || r === def || (S.me && r === 'home') || (!S.me && r === 'login');
  if (!top) { if (navDepth > 0) { backing = true; history.back(); } else location.hash = '#/' + def; return 'ok'; }
  if (Date.now() - backAt < 2000) return 'exit';
  backAt = Date.now(); toast('Tekan sekali lagi untuk keluar'); return 'ok';
};
// Usap dari atas ke bawah untuk memuat ulang (dashboard user & liver, feed, drama, dll.)
const PTR = {
  routes: ['home', 'studio', 'status', 'dramas', 'nearby', 'people', 'rank', 'earnings', 'wallet', 'chats', 'profile', 'recs', 'admin', 'admin-users', 'admin-orders', 'admin-media', 'admin-clipper', 'admin-drama', 'admin-lives', 'admin-profit'],
  init() {
    let y0 = null, dy = 0, el = null;
    const ok = () => S.me && this.routes.includes(S.route) && window.scrollY <= 0 && !$('.modal-bg') && !$('.sview') && !Live.hosting;
    document.addEventListener('touchstart', (e) => { y0 = ok() && e.touches.length === 1 ? e.touches[0].clientY : null; dy = 0; }, { passive: true });
    document.addEventListener('touchmove', (e) => {
      if (y0 == null) return; dy = e.touches[0].clientY - y0; if (dy <= 0 || window.scrollY > 0) { if (el) el.style.opacity = 0; return; }
      if (!el) { el = document.createElement('div'); el.className = 'ptr'; el.innerHTML = '<i>↻</i>'; document.body.appendChild(el); }
      const d = Math.min(110, dy * 0.5); el.style.opacity = Math.min(1, d / 60); el.style.transform = `translate(-50%, ${d}px) rotate(${d * 4}deg)`; el.classList.toggle('ready', d >= 60);
    }, { passive: true });
    document.addEventListener('touchend', async () => {
      if (y0 == null || !el) { y0 = null; return; }
      const go = Math.min(110, dy * 0.5) >= 60; y0 = null;
      if (!go) { el.remove(); el = null; return; }
      el.classList.add('spin'); el.style.transform = 'translate(-50%, 60px)'; FX.buzz?.(10);
      try { const d = await api('/me'); S.me = d.user; updateChrome(); } catch {}
      try { await render(true); } catch {}
      el.remove(); el = null;
    });
  },
};
const VIEWS = {};
async function render(soft) {
  const [r, ...args] = (location.hash.replace(/^#\/?/, '') || '').split('/');
  if (!S.me) {
    if (['drama', 'dramas'].includes(r)) { // tamu dari link TikTok: boleh nonton episode gratis tanpa daftar
      S.route = r; clearInterval(welcomeTimer);
      $('#app').innerHTML = `<div class="pubtop"><a class="brand" href="#/welcome" style="margin:0"><div class="logo">▶</div>${esc(S.cfg?.app_name || 'JVC')}</a>
        <div class="row" style="gap:8px"><a class="btn sm ghost" href="#/login">Masuk</a><a class="btn sm primary" href="#/register/visitor">Daftar gratis</a></div></div><main class="main" id="main" style="max-width:1100px"></main>`;
      try { await VIEWS[r](...args); } catch (e) { $('#main').innerHTML = `<div class="empty"><div class="big">⚠️</div>${esc(e.message)}</div>`; }
      return;
    }
    if (!['login', 'register', 'welcome'].includes(r)) { location.hash = '#/welcome'; return; }
    S.route = r; return VIEWS[r](...args);
  }
  document.body.classList.toggle('theater', r === 'drama' && Player.mode === 'wide');
  const def = S.me.role === 'admin' ? 'admin' : S.me.role === 'liver' ? 'studio' : 'home';
  const route = r && VIEWS[r] && !['login', 'register', 'welcome'].includes(r) ? r : def;
  if (route !== r) { location.hash = '#/' + route; return; }
  if (route.startsWith('admin') && S.me.role !== 'admin') { location.hash = '#/' + def; return; }
  if (Live.active && !(route === 'live' && +args[0] === Live.liverId) && route !== 'studio') Live.leave();
  if (Rec.open && route !== 'rec') Rec.close();
  if (Rb.hostId && route !== 'rb') Rb.leave();
  if (route !== 'status' || !soft) Feed.stop();
  if (Live.hosting && route !== 'studio') { if (!soft) Live.confirmLeaveStudio(); return; }
  S.route = route;
  if (!soft) $$('.modal-bg').forEach((m) => { if (m.id !== 'forceUpd') m.parentNode.removeChild(m); });
  if (route !== 'chat') S.chatWith = null;
  const main = $('#main');
  if (!main || !soft) $('#app').innerHTML = shell('<div class="empty"><div class="big">⏳</div>Memuat...</div>');
  updateChrome();
  try { await VIEWS[route](...args); } catch (e) { $('#main').innerHTML = `<div class="empty"><div class="big">⚠️</div>${esc(e.message)}</div>`; }
  if (!soft) { const m = $('#main'); if (m) { m.classList.remove('pagein'); void m.offsetWidth; m.classList.add('pagein'); } }
  updateChrome();
}

// ------------------------------------------------------------------ auth views
function authLayout(inner) {
  const c = S.cfg || {};
  $('#app').innerHTML = `<div class="auth">
    <div class="hero"><div class="orb o1"></div><div class="orb o2"></div><div class="orb o3"></div>
      <div class="floaters">${[3, 7, 11, 19, 23, 29].map((n, i) => `<img src="${GIRL(n)}" class="fl f${i}" alt="">`).join('')}</div>
      <div style="position:relative"><div class="brand"><div class="logo">▶</div>${esc(c.app_name || 'JVC')}</div>
      <h1>Live eksklusif.<br><span class="grad-text">Video call</span>, drama<br>&amp; chat instan.</h1>
      <p>Tonton live para liver favoritmu, video call privat, drama berseri, dan temukan teman baru. Semua dalam satu aplikasi.</p>
      <div class="feats"><div>${I3('gift', 'pink', 'st')}<span>${c.free_minutes || 0} menit gratis tiap hari untuk member baru</span></div><div>${I3('tv', 'violet', 'st')}<span>Drama &amp; movie, episode awal gratis</span></div><div>${I3('rocket', 'orange', 'st')}<span>Daftar 10 detik pakai email atau WA</span></div></div></div></div>
    <div class="panel"><div class="box">${inner}</div></div></div><div class="authshow" id="authshow"></div>`;
  authShowcase();
}
// Etalase di bawah form masuk/daftar: drama (episode awal gratis) + rekaman live yang sudah selesai + video. Semua mengarah ke daftar.
async function authShowcase() {
  const el = $('#authshow'); if (!el) return;
  const [h, sr] = await Promise.all([api('/public/home').catch(() => null), api('/public/series').catch(() => null)]);
  if (!$('#authshow') || S.me) return;
  const series = sr?.series || [], clips = h?.clips || [], lives = h?.lives || [];
  const recs = clips.filter((c) => c.kind === 'rekaman'), vids = clips.filter((c) => c.kind !== 'rekaman');
  const lock = (inner) => `<a class="lcard" href="#/register/visitor">${inner}<div class="lockov"><div style="font-size:30px">🔒</div><b>Daftar untuk nonton</b></div></a>`;
  if (!series.length && !clips.length && !lives.length) return;
  el.innerHTML = `<div class="as-in">
    <div class="as-head"><h2>Tonton dulu, daftar belakangan 👀</h2><p class="muted">Episode awal drama bisa langsung ditonton tanpa daftar. Daftar gratis untuk nonton rekaman live, video call, dan chat.</p>
      <div class="row" style="gap:8px;justify-content:center"><a class="btn primary" href="#/register/visitor">Daftar gratis</a><a class="btn ghost" href="#/login">Masuk</a></div></div>
    ${lives.length ? `<div class="section"><h2>🔴 Sedang live</h2><span class="muted small">${lives.length} live sekarang</span></div><div class="lgrid">${lives.slice(0, 8).map((l) => lock(`<div class="ph blurph" style="${l.avatar ? `background-image:url('${esc(l.avatar)}')` : `background:linear-gradient(135deg,hsl(${(l.id * 67) % 360},70%,45%),hsl(${(l.id * 67 + 60) % 360},70%,35%))`}"></div><div class="tl"><span class="chip live">● LIVE</span><span class="glass">👁 ${l.viewers}</span></div><div class="ov"><div class="nm">${esc(l.name)}</div><div class="small" style="opacity:.85">${esc(l.title)}</div></div>`)).join('')}</div>` : ''}
    ${series.length ? `<div class="section"><h2>🎞️ Drama &amp; Movie</h2><span class="muted small">Episode awal gratis, tanpa daftar</span></div><div class="drow">${series.map(dramaCard).join('')}</div>` : ''}
    ${recs.length ? `<div class="section"><h2>⏺ Baru selesai live</h2><span class="muted small">Rekaman siaran para liver</span></div><div class="lgrid">${recs.slice(0, 12).map((c) => lock(clipInner(c))).join('')}</div>` : ''}
    ${vids.length ? `<div class="section"><h2>🎬 Video &amp; cuplikan</h2><span class="muted small">Gratis ${h.rec_free_minutes} menit/hari</span></div><div class="lgrid">${vids.slice(0, 12).map((c) => lock(clipInner(c))).join('')}</div>` : ''}
  </div>`;
}
// Halaman awal publik: liver yang SEDANG live (nyata) + rekaman, terkunci sampai login
let welcomeTimer;
VIEWS.welcome = async () => {
  clearInterval(welcomeTimer);
  const draw = async () => {
    if (S.me || S.route !== 'welcome') return clearInterval(welcomeTimer);
    let d; try { d = await api('/public/home'); } catch (e) { d = { lives: [], clips: [], rec_free_minutes: 0, free_minutes: 0 }; }
    try { d.series = (await api('/public/series')).series; } catch { d.series = []; }
    const lock = (inner, href) => `<a class="lcard" href="${href}">${inner}<div class="lockov"><div style="font-size:30px">🔒</div><b>Masuk untuk menonton</b></div></a>`;
    $('#app').innerHTML = `<div class="pubtop"><div class="brand" style="margin:0"><div class="logo">▶</div>${esc(d.app_name || 'JVC')}</div>
      <div class="row" style="gap:8px"><a class="btn sm ghost" href="#/login">Masuk</a><a class="btn sm primary" href="#/register">Daftar</a></div></div>
      <div class="main" style="max-width:1200px">
      <section class="lhero"><div class="lh-bg"></div><div class="lh-orbs"><i></i><i></i><i></i></div>
        <div class="lh-text"><span class="lh-pill">✨ Baru: Drama &amp; Movie berseri</span>
          <h1>Hiburan <span>live</span>, video call &amp; drama dalam satu genggaman</h1>
          <p>Daftar gratis pakai email atau nomor WA. Member baru dapat <b>${d.free_minutes} menit gratis</b> tiap hari, dan episode awal drama bisa langsung ditonton.</p>
          <div class="lh-cta"><a class="btn primary lg" href="#/register/visitor">Daftar gratis</a><a class="btn lg glassbtn" href="#/login">Masuk</a></div>
          <div class="lh-roles"><a class="rolecard" href="#/register/visitor">${I3('eye', 'cyan', 'st')}<div><b>Saya Pengunjung</b><span>Nonton live, drama &amp; video call</span></div></a>
            <a class="rolecard" href="#/register/liver">${I3('video', 'pink', 'st')}<div><b>Saya Liver</b><span>Mulai live &amp; dapat penghasilan</span></div></a></div></div>
        <div class="lh-phone"><div class="ph-screen">${[5, 9, 13, 17].map((n, i) => `<div class="ph-tile t${i}" style="background-image:url('${GIRL(n)}')"><span>${i === 0 ? '● LIVE' : i === 1 ? '🎞️ Drama' : i === 2 ? '📹 Call' : '💬 Chat'}</span></div>`).join('')}</div></div>
      </section>
      ${(d.series || []).length ? `<div class="section"><h2>🎞️ Drama &amp; Movie</h2><span class="muted small">Episode awal gratis, tanpa daftar</span></div><div class="drow">${d.series.map(dramaCard).join('')}</div>` : ''}
      <div class="section"><h2>🔴 Sedang Live</h2><span class="muted small">${d.lives.length} live sekarang</span></div>
      ${d.lives.length ? `<div class="lgrid">${d.lives.map((l) => lock(`<div class="ph blurph" style="${l.avatar ? `background-image:url('${esc(l.avatar)}')` : `background:linear-gradient(135deg,hsl(${(l.id * 67) % 360},70%,45%),hsl(${(l.id * 67 + 60) % 360},70%,35%))`}">${l.avatar ? '' : esc(l.name[0]?.toUpperCase())}</div>
          <div class="tl"><span class="chip live">● LIVE</span><span class="glass">👁 ${l.viewers}</span></div>
          <div class="ov"><div class="nm">${esc(l.name)}</div><div class="small" style="opacity:.85">${esc(l.title)}</div></div>`, '#/register/visitor')).join('')}</div>`
        : `<div class="card empty"><div class="big">📡</div>Belum ada yang live saat ini. Daftar sekarang supaya bisa langsung nonton saat liver favoritmu mulai live.</div>`}
      ${(d.channels || []).some((c) => c.free) ? `<div class="section"><h2>Host Hiburan <span class="chip free">Gratis</span></h2></div>
        <div class="hero-live">${d.channels.filter((c) => c.free).map((c) => channelCard(c).replace(`href="#/channel/${c.id}"`, 'href="#/register/visitor"')).join('')}</div>` : ''}
      ${d.clips.some((c) => c.kind === 'rekaman') ? `<div class="section"><h2>⏺ Baru selesai live</h2><span class="muted small">Rekaman siaran para liver · gratis ${d.rec_free_minutes} menit/hari</span></div>
        <div class="lgrid">${d.clips.filter((c) => c.kind === 'rekaman').map((c) => lock(clipInner(c), '#/register/visitor')).join('')}</div>` : ''}
      ${d.clips.some((c) => c.kind !== 'rekaman') ? `<div class="section"><h2>🎬 Video &amp; Cuplikan</h2><span class="muted small">Gratis ${d.rec_free_minutes} menit/hari</span></div>
        <div class="lgrid">${d.clips.filter((c) => c.kind !== 'rekaman').map((c) => lock(clipInner(c), '#/register/visitor')).join('')}</div>` : ''}
      </div>`;
  };
  await draw();
  welcomeTimer = setInterval(draw, 20000);
};
function clipInner(c) {
  return `<div class="ph" style="${c.thumb ? `background-image:url('${esc(c.thumb)}')` : 'background:linear-gradient(135deg,#3b1d5a,#1d1d33)'}">${c.thumb ? '' : '🎬'}</div>
    <div class="tl"><span class="chip rec">${c.kind === 'rekaman' ? '⏺ REKAMAN' : '🎬 VIDEO'}</span><span class="glass">${fmtDur(c.duration)}</span></div>
    <div class="ov"><div class="nm">${esc(c.title)}</div><div class="small" style="opacity:.85">${c.channel ? '📺 ' : ''}${esc(c.liver_name)}</div>
    ${c.free ? `<div class="row small" style="margin-top:6px;gap:6px"><span class="chip free">🎁 GRATIS</span>${c.views ? `<span class="chip">👁 ${fmtNum(c.views)}</span>` : ''}</div>` : ''}
    ${c.rate ? `<div class="row small" style="margin-top:6px;gap:6px"><span class="chip token">🪙 ${c.rate}/mnt</span>${c.views ? `<span class="chip">👁 ${fmtNum(c.views)}</span>` : ''}</div>` : ''}</div>`;
}
const fmtDur = (s) => { s = Math.round(s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s % 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + String(x).padStart(2, '0'); };
// Akun yang pernah masuk di perangkat ini (hanya email/no WA, nama & foto; password tidak disimpan di sini)
const Accts = {
  list() { try { return JSON.parse(localStorage.getItem('jvc_accts') || '[]'); } catch { return []; } },
  add(login, u) { const l = this.list().filter((x) => x.login !== login); l.unshift({ login, name: u?.name || '', role: u?.role || '' }); localStorage.setItem('jvc_accts', JSON.stringify(l.slice(0, 5))); },
  del(login) { localStorage.setItem('jvc_accts', JSON.stringify(this.list().filter((x) => x.login !== login))); },
};
async function rememberLogin(login, password, user) {
  Accts.add(login, user);
  try { if (window.PasswordCredential) await navigator.credentials.store(new PasswordCredential({ id: login, password, name: user?.name || login })); } catch {}
}
const pwEye = () => `<button type="button" class="pweye" data-pweye aria-label="Lihat password">👁</button>`;
function bindPwEye(root = document) { $$('[data-pweye]', root).forEach((b) => (b.onclick = () => { const i = b.previousElementSibling; const sh = i.type === 'password'; i.type = sh ? 'text' : 'password'; b.textContent = sh ? '🙈' : '👁'; })); }
VIEWS.login = () => {
  const saved = Accts.list();
  authLayout(`<h2>Masuk</h2><p class="muted small">Selamat datang kembali 👋</p>
    ${saved.length ? `<div class="accts"><div class="small muted" style="margin-bottom:6px">Akun di perangkat ini</div>${saved.map((a) => `<div class="acct"><button type="button" data-acct="${esc(a.login)}">${avatar({ id: a.login.length, name: a.name || a.login })}<span><b>${esc(a.name || a.login)}</b><small>${esc(a.login)}</small></span></button><button type="button" class="ax" data-acdel="${esc(a.login)}" aria-label="Hapus">✕</button></div>`).join('')}</div>` : ''}
    ${window.PasswordCredential ? `<button type="button" class="btn block ghost" id="credpick" style="margin-bottom:12px">🔑 Pilih email yang tersimpan di perangkat</button>` : ''}
    <form id="f"><div class="field"><label>Email atau No WhatsApp</label><input class="input" name="login" id="lg" required placeholder="nama@email.com / 08xxxx" autocomplete="username email" autocapitalize="off" autocorrect="off" spellcheck="false"></div>
    <div class="field"><label>Password</label><div class="pwwrap"><input class="input" name="password" id="pw" type="password" required autocomplete="current-password" autocapitalize="off" autocorrect="off" spellcheck="false">${pwEye()}</div></div>
    <button class="btn primary block">Masuk</button></form>
    <p class="small muted" style="text-align:center;margin-top:18px">Belum punya akun? <a href="#/register" class="grad-text" style="font-weight:800">Daftar gratis</a> · <a href="#/welcome">Lihat siapa yang live</a></p>
    ${isNativeApp ? `<p class="small muted" style="text-align:center"><a href="#" id="chsrv">Ganti server</a></p>` : ''}`);
  bindPwEye();
  const doLogin = async (b) => { try { const d = await api('/login', { body: b }); await rememberLogin(String(b.login).trim(), b.password, d.user); setSession(d); } catch (err) { toast(err.message, 'err'); } };
  $('#f').onsubmit = (e) => { e.preventDefault(); doLogin(Object.fromEntries(new FormData(e.target))); };
  $$('[data-acct]').forEach((b) => (b.onclick = async () => {
    $('#lg').value = b.dataset.acct;
    try { if (window.PasswordCredential) { const c = await navigator.credentials.get({ password: true, mediation: 'optional' }); if (c && c.id === b.dataset.acct && c.password) return doLogin({ login: c.id, password: c.password }); } } catch {}
    $('#pw').focus();
  }));
  $$('[data-acdel]').forEach((b) => (b.onclick = () => { Accts.del(b.dataset.acdel); b.closest('.acct').remove(); }));
  const cp = $('#credpick'); if (cp) cp.onclick = async () => {
    try { const c = await navigator.credentials.get({ password: true, mediation: 'required' }); if (c && c.password) return doLogin({ login: c.id, password: c.password }); } catch {}
    toast('Belum ada email tersimpan. Masuk sekali, lalu pilih "Simpan" saat browser menawarkan.'); $('#lg').focus();
  };
  const ch = $('#chsrv'); if (ch) ch.onclick = (e) => { e.preventDefault(); renderServerSetup(); };
};
VIEWS.register = (pre) => {
  let role = pre === 'liver' ? 'liver' : 'visitor', gender = '';
  authLayout(`<h2>Daftar sekarang</h2><p class="muted small">Gratis, cukup email atau nomor WA.</p>
    <form id="f"><div class="field"><label>Daftar sebagai</label><div class="seg" id="role"><button type="button" data-v="visitor" class="${role === 'visitor' ? 'on' : ''}">👀 Pengunjung</button><button type="button" data-v="liver" class="${role === 'liver' ? 'on' : ''}">🎥 Liver</button></div></div>
    <div class="field"><label>Nama panggilan</label><input class="input" name="name" required maxlength="40" placeholder="Nama kamu"></div>
    <div class="field"><label>Email atau No WhatsApp</label><input class="input" name="login" required placeholder="nama@email.com / 08xxxx" autocomplete="email" autocapitalize="off" autocorrect="off" spellcheck="false"></div>
    <div class="field"><label>Password</label><div class="pwwrap"><input class="input" name="password" type="password" required minlength="6" placeholder="Minimal 6 karakter" autocomplete="new-password" autocapitalize="off" autocorrect="off" spellcheck="false">${pwEye()}</div></div>
    <div class="field"><label>Saya (opsional)</label><div class="seg" id="gender"><button type="button" data-v="L">👨 Cowok</button><button type="button" data-v="P">👩 Cewek</button></div></div>
    <button class="btn primary block">Buat akun</button></form>
    <p class="small muted" style="text-align:center;margin-top:18px">Sudah punya akun? <a href="#/login" class="grad-text" style="font-weight:800">Masuk</a> · <a href="#/welcome">Lihat siapa yang live</a></p>`);
  const seg = (id, set) => $$(`#${id} button`).forEach((b) => (b.onclick = () => { $$(`#${id} button`).forEach((x) => x.classList.remove('on')); b.classList.add('on'); set(b.dataset.v); }));
  seg('role', (v) => (role = v)); seg('gender', (v) => (gender = v));
  bindPwEye();
  $('#f').onsubmit = async (e) => {
    e.preventDefault(); const b = Object.fromEntries(new FormData(e.target));
    try { const d = await api('/register', { body: { ...b, role, gender, source: localStorage.getItem('jvc_src') || (isNativeApp ? 'apk' : ''), ref: localStorage.getItem('jvc_ref') || '' } }); await rememberLogin(String(b.login).trim(), b.password, d.user); setSession(d); toast('Akun berhasil dibuat 🎉', 'ok'); } catch (err) { toast(err.message, 'err'); }
  };
};

// ------------------------------------------------------------------ Drama / movie berseri
// Episode gratis (diatur Headadmin), sisanya dibuka per episode atau satu seri dengan token.
const DRAMA_API = (path) => (S.me ? '/series' : '/public/series') + path;
function dramaCard(x) {
  const bg = x.poster ? `background-image:url('${esc(x.poster)}')` : `background:linear-gradient(160deg,hsl(${(x.id * 53) % 360},70%,45%),#1b1036)`;
  return `<a class="dcard" href="#/drama/${x.id}"><div class="dposter" style="${bg}">${x.poster ? '' : `<span>${esc(x.title)}</span>`}</div>
    <div class="dbadges"><span class="chip free">${x.free_eps} eps gratis</span></div>
    <div class="dinfo"><b>${esc(x.title)}</b><span>${x.eps}${x.total_eps > x.eps ? '/' + x.total_eps : ''} episode${x.genre ? ' · ' + esc(x.genre) : ''}</span></div></a>`;
}
VIEWS.dramas = async () => {
  const { series } = await api(DRAMA_API(''));
  $('#main').innerHTML = `<div class="dhead"><h1>🎞️ Drama &amp; Movie</h1><p class="muted">Tonton episode awal gratis. Lanjutkan ceritanya dengan token, per episode atau satu seri sekaligus.</p></div>
    ${series.length ? `<div class="dgrid">${series.map(dramaCard).join('')}</div>` : '<div class="card empty"><div class="big">🎞️</div>Belum ada drama. Nantikan segera!</div>'}`;
};
const Player = {
  mode: localStorage.getItem('jvc_pmode') || 'normal',
  setMode(box, mode) {
    this.mode = mode; localStorage.setItem('jvc_pmode', mode === 'full' ? 'normal' : mode);
    box.classList.toggle('wide', mode === 'wide'); document.body.classList.toggle('theater', mode === 'wide');
    $$('[data-pm]', box).forEach((b) => b.classList.toggle('on', b.dataset.pm === mode));
    if (mode === 'full') {
      const req = box.requestFullscreen || box.webkitRequestFullscreen; if (req) req.call(box).then(() => { try { screen.orientation.lock('landscape').catch(() => {}); } catch {} }).catch(() => {});
      else { const v = $('video', box); v?.webkitEnterFullscreen?.(); }
    } else if (document.fullscreenElement) { document.exitFullscreen().catch(() => {}); try { screen.orientation.unlock(); } catch {} }
  },
};
document.addEventListener('fullscreenchange', () => { if (!document.fullscreenElement) { $$('.dplayer [data-pm="full"]').forEach((b) => b.classList.remove('on')); try { screen.orientation.unlock(); } catch {} } });
const DW = {
  get(id) { try { return JSON.parse(localStorage.getItem('jvc_dw_' + id)) || { last: 0, seen: [] }; } catch { return { last: 0, seen: [] }; } },
  mark(id, ep, done) { const w = this.get(id); w.last = ep; if (done && !w.seen.includes(ep)) w.seen.push(ep); localStorage.setItem('jvc_dw_' + id, JSON.stringify(w)); },
};
VIEWS.drama = async (id, epNo) => {
  const d = await api(DRAMA_API('/' + id));
  const x = d.series, eps = d.episodes;
  const cur = +epNo || 0, W = DW.get(x.id);
  if (cur) DW.mark(x.id, cur, false);
  const promo = S.me?.role === 'admin' ? `<div class="card" style="margin-top:12px"><b>📣 Link promosi TikTok</b><div class="small muted">Tempel di bio / komentar TikTok. Penonton langsung masuk ke episode gratis.</div>
    <div class="row" style="gap:8px;margin-top:8px"><input class="input" readonly value="${esc(location.origin + '/?src=tiktok#/drama/' + x.id + '/1')}"><button class="btn sm" data-copy>Salin</button></div></div>` : '';
  $('#main').innerHTML = `<div class="dwrap">
    <div class="dplayer ${Player.mode === 'wide' ? 'wide' : ''}" id="dp">${cur ? '<div class="dload">⏳ Memuat episode…</div>' : `<div class="dcover" style="${x.poster ? `background-image:url('${esc(x.poster)}')` : ''}"><button class="dplay" data-ep="${W.last || eps[0]?.ep_no || 1}">▶</button>${W.last ? `<div class="dresume">Lanjut Eps ${W.last}</div>` : ''}</div>`}${cur ? `<div class="epbadge">Eps ${cur} / ${x.total_eps || eps.length}</div><div class="swipehint">⇅ geser untuk ganti episode</div>` : ''}</div>
    <div class="pbar2"><div class="row" style="gap:6px"><button class="btn sm ghost" id="dprev">⏮</button><button class="btn sm ghost" id="dnext">⏭</button><span class="small" id="dnow">${cur ? 'Episode ' + cur : 'Pilih episode'}</span></div>
      <div class="pmodes"><button data-pm="normal" class="${Player.mode === 'normal' ? 'on' : ''}" title="Normal">▭ Normal</button><button data-pm="wide" class="${Player.mode === 'wide' ? 'on' : ''}" title="Layar lebar">⬌ Lebar</button><button data-pm="full" title="Layar penuh">⛶ Penuh</button></div></div>
    <div class="dmeta"><div class="dmposter" style="${x.poster ? `background-image:url('${esc(x.poster)}')` : ''}"></div><div style="flex:1;min-width:0"><h1 style="margin:0 0 4px">${esc(x.title)}</h1>
      <div class="row wrap" style="gap:6px;margin-bottom:8px">${x.genre ? `<span class="chip">${esc(x.genre)}</span>` : ''}<span class="chip">${x.eps}${x.total_eps > x.eps ? '/' + x.total_eps : ''} episode</span><span class="chip free">Eps 1–${x.free_eps} gratis</span><span class="chip token">🪙 ${x.ep_price}/episode</span></div>
      <p class="muted" style="margin:0;white-space:pre-line">${esc(x.synopsis)}</p>
      ${!d.owned_all && x.full_price > 0 && S.me?.role !== 'admin' ? `<button class="btn primary" id="dall" style="margin-top:10px">🔓 Buka semua episode · 🪙 ${x.full_price}</button>` : d.owned_all ? '<div class="chip on" style="margin-top:10px">✓ Semua episode sudah terbuka</div>' : ''}</div></div>
    ${promo}
    <div class="section"><h2>Episode</h2></div>
    <div class="section" style="margin-top:0"><span class="small muted">${W.seen.length ? `Sudah ditonton ${W.seen.length} dari ${eps.length} episode` : 'Belum ada episode yang ditonton'}${W.last ? ` · terakhir Eps ${W.last}` : ''}</span></div>
    <div class="epstrip" id="epstrip">${eps.map((e) => `<button class="ep ${e.ep_no === cur ? 'cur' : ''} ${e.open ? 'open' : 'lock'} ${W.seen.includes(e.ep_no) ? 'seen' : ''}" data-ep="${e.ep_no}"><b>${e.ep_no}</b><span>${W.seen.includes(e.ep_no) ? '✓ Ditonton' : e.free ? 'Gratis' : e.open ? 'Terbuka' : '🔒 ' + x.ep_price}</span></button>`).join('')}</div>
    ${!S.me ? `<div class="card promo" style="margin-top:14px;text-align:center"><b>Suka ceritanya?</b><div class="small">Daftar gratis untuk lanjut menonton episode berikutnya, live dan video call.</div><a class="btn primary" href="#/register/visitor" style="margin-top:10px">Daftar gratis</a></div>` : ''}</div>`;
  const box = $('#dp');
  $$('[data-pm]').forEach((b) => (b.onclick = () => Player.setMode(box, b.dataset.pm)));
  $$('[data-copy]').forEach((b) => (b.onclick = () => { const i = b.previousElementSibling; i.select(); navigator.clipboard?.writeText(i.value); toast('Link disalin ✓', 'ok'); }));
  const go = (n) => { location.hash = `#/drama/${x.id}/${n}`; };
  $$('[data-ep]').forEach((b) => (b.onclick = () => go(+b.dataset.ep)));
  const nos = eps.map((e) => e.ep_no), idx = nos.indexOf(cur);
  $('#dprev').onclick = () => idx > 0 && go(nos[idx - 1]);
  const strip = $('#epstrip'), curB = strip?.querySelector('.ep.cur'); if (curB) strip.scrollLeft = curB.offsetLeft - strip.clientWidth / 2 + curB.clientWidth / 2;
  // geser atas / bawah di pemutar = episode berikutnya / sebelumnya (seperti drama pendek)
  if (cur) {
    let y0 = null, t0 = 0;
    box.addEventListener('touchstart', (e) => { if (e.touches.length === 1) { y0 = e.touches[0].clientY; t0 = Date.now(); } }, { passive: true });
    box.addEventListener('touchend', (e) => { if (y0 == null) return; const dy = e.changedTouches[0].clientY - y0; y0 = null; if (Date.now() - t0 > 800 || Math.abs(dy) < 70) return;
      if (dy < 0 && idx < nos.length - 1) { box.classList.add('slideup'); setTimeout(() => go(nos[idx + 1]), 180); } else if (dy > 0 && idx > 0) { box.classList.add('slidedown'); setTimeout(() => go(nos[idx - 1]), 180); } }, { passive: true });
    let wl = 0; box.addEventListener('wheel', (e) => { if (Date.now() - wl < 900 || Math.abs(e.deltaY) < 40) return; wl = Date.now(); e.preventDefault(); if (e.deltaY > 0 && idx < nos.length - 1) go(nos[idx + 1]); else if (e.deltaY < 0 && idx > 0) go(nos[idx - 1]); }, { passive: false });
  }
  $('#dnext').onclick = () => (idx < 0 ? nos.length && go(nos[0]) : idx < nos.length - 1 && go(nos[idx + 1]));
  const unlock = async (body) => {
    try { await api(`/series/${x.id}/unlock`, { body }); toast('Episode terbuka 🎉', 'ok'); render(true); }
    catch (e) { toast(e.message, 'err'); if (/Token kurang/.test(e.message) && S.me?.role === 'visitor') location.hash = '#/wallet'; }
  };
  if ($('#dall')) $('#dall').onclick = async () => { if (await confirmBox(`Buka semua episode "${x.title}" dengan ${x.full_price} token?`)) unlock({ all: true }); };
  if (!cur) return;
  let r;
  try { r = await api(DRAMA_API(`/${x.id}/ep/${cur}`)); }
  catch (e) {
    box.innerHTML = S.me ? `<div class="dlock"><div class="big">⚠️</div><b>${esc(e.message)}</b><div class="row" style="gap:8px;justify-content:center;margin-top:12px"><button class="btn primary" id="dretry">Coba lagi</button></div></div>`
      : `<div class="dlock"><div class="big">🔒</div><b>${esc(e.message)}</b><div class="row" style="gap:8px;justify-content:center;margin-top:12px"><a class="btn primary" href="#/register/visitor">Daftar gratis</a><a class="btn ghost" href="#/login">Masuk</a></div></div>`;
    const rt = $('#dretry'); if (rt) rt.onclick = () => render(true);
    return;
  }
  if (r.missing) {
    box.innerHTML = `<div class="epbadge">Eps ${cur}</div><div class="dlock"><div class="big">🎞️</div><b>Episode ${cur} belum tersedia</b><div class="small" style="opacity:.85;margin:6px 0 12px">Videonya sedang disiapkan Headadmin.</div>
      ${r.next ? `<a class="btn primary" href="#/drama/${x.id}/${r.next}">Lanjut ke Eps ${r.next} ›</a>` : ''}</div>`;
    return;
  }
  if (r.locked) {
    box.innerHTML = `<div class="epbadge">Eps ${cur} / ${x.total_eps || eps.length}</div><div class="dlock"><div class="big">🔒</div><b>Episode ${cur} terkunci</b><div class="small" style="opacity:.85;margin:6px 0 12px">Saldo kamu 🪙 ${fmtNum(r.tokens)} token</div>
      <div class="row wrap" style="gap:8px;justify-content:center"><button class="btn primary" id="dun1">Buka episode ini · 🪙 ${r.ep_price}</button>${r.full_price > 0 ? `<button class="btn" id="dunall">Semua episode · 🪙 ${r.full_price}</button>` : ''}</div>
      ${S.me?.role === 'visitor' ? '<a class="small" href="#/wallet" style="display:inline-block;margin-top:10px;text-decoration:underline">Isi token (transfer / QRIS)</a>' : ''}</div>`;
    $('#dun1').onclick = () => unlock({ ep_no: cur }); if ($('#dunall')) $('#dunall').onclick = () => unlock({ all: true });
    return;
  }
  box.innerHTML = `<video id="dv" controls playsinline autoplay controlsList="nodownload" src="${API() + r.url}"></video><div class="epbadge">Eps ${cur} / ${x.total_eps || eps.length}</div>${eps.length > 1 ? '<div class="swipehint">⇅ geser untuk ganti episode</div>' : ''}`;
  const v = $('#dv', box); v.oncontextmenu = (e) => e.preventDefault();
  const st = r.start_s || 0, en = r.end_s > st ? r.end_s : 0;
  v.addEventListener('loadedmetadata', () => { if (st) v.currentTime = st; v.play().catch(() => {}); }, { once: true });
  let endedOnce = false;
  const onEnd = () => { if (endedOnce) return; endedOnce = true; v.pause(); DW.mark(x.id, cur, true); if (r.next) { toast(`Lanjut ke episode ${r.next}…`); setTimeout(() => go(r.next), 1200); } else toast('Episode terakhir. Terima kasih sudah menonton 💖', 'ok'); };
  let marked = false;
  v.ontimeupdate = () => { if (st && v.currentTime < st - 1) v.currentTime = st; if (!marked && (v.currentTime - st) > ((en || v.duration || 60) - st) * 0.5) { marked = true; DW.mark(x.id, cur, true); } if (en && v.currentTime >= en - 0.1) onEnd(); };
  v.onended = onEnd;
  if (Player.mode === 'wide') document.body.classList.add('theater');
};

// ---- Headadmin: kelola drama
VIEWS['admin-drama'] = async (openId) => {
  const { series } = await api('/admin/series');
  const link = (x, ep = 1) => `${location.origin}/?src=tiktok#/drama/${x.id}/${ep}`;
  $('#main').innerHTML = `<div class="row between wrap" style="gap:10px"><h1>🎞️ Drama &amp; Movie</h1><button class="btn primary" id="dnew">➕ Drama baru</button></div>
    <p class="muted">Buat judul, atur jumlah episode, episode gratis dan harga. Episode bisa dari upload baru atau dari video/klip yang sudah tersimpan.</p>
    ${series.length ? series.map((x) => `<div class="card dadmin" style="margin-bottom:14px"><div class="row" style="gap:14px;align-items:flex-start">
      <div class="dmposter" style="${x.poster ? `background-image:url('${esc(x.poster)}')` : ''}"></div>
      <div style="flex:1;min-width:0"><div class="row between wrap" style="gap:8px"><h3 style="margin:0">${esc(x.title)} ${x.published ? '<span class="chip on">Tayang</span>' : '<span class="chip draftc">Draf</span>'}</h3>
        <div class="row" style="gap:6px"><button class="btn sm" data-ded="${x.id}">✏️ Ubah</button><button class="btn sm ${x.published ? 'ghost' : 'primary'}" data-dpub="${x.id}" data-v="${x.published ? 0 : 1}">${x.published ? 'Sembunyikan' : 'Tayangkan'}</button><a class="btn sm ghost" href="#/drama/${x.id}">▶ Lihat</a><button class="btn sm red" data-ddel="${x.id}">🗑</button></div></div>
        <div class="small muted" style="margin:4px 0 8px">${x.eps}${x.total_eps ? '/' + x.total_eps : ''} episode · gratis ${x.free_eps} episode · 🪙 ${x.ep_price}/episode${x.full_price ? ` · satu seri 🪙 ${x.full_price}` : ''} · ${fmtNum(x.views)} ditonton · ${x.buyers.c} pembeli (🪙 ${fmtNum(x.buyers.t)})</div>
        <div class="row" style="gap:8px"><input class="input" readonly value="${esc(link(x))}" style="font-size:12px"><button class="btn sm" data-copy>📣 Salin link TikTok</button></div></div></div>
      <div class="tblwrap" style="margin-top:12px"><table class="tbl"><tr><th>Eps</th><th>Judul</th><th>Durasi</th><th>Status</th><th>Ditonton</th><th></th></tr>
        ${x.episodes.map((e) => `<tr><td><b>${e.ep_no}</b></td><td><input class="input" data-etitle="${x.id}:${e.id}" value="${esc(e.title)}" style="min-width:140px"></td><td>${fmtDur(e.end_s - e.start_s)}</td>
          <td>${e.ep_no <= x.free_eps ? '<span class="chip free">Gratis</span>' : `<span class="chip token">🪙 ${x.ep_price}</span>`}</td><td>${e.views}</td>
          <td class="row" style="gap:4px">${e.ep_no <= x.free_eps ? `<button class="btn sm ghost" data-elink="${esc(link(x, e.ep_no))}" title="Salin link TikTok episode ini">📣</button>` : ''}<a class="btn sm ghost" href="#/drama/${x.id}/${e.ep_no}">▶</a><button class="btn sm ghost" data-edel="${x.id}:${e.id}">✕</button></td></tr>`).join('') || '<tr><td colspan="6" class="muted small">Belum ada episode.</td></tr>'}</table></div>
      <div class="row wrap" style="gap:8px;margin-top:10px"><label class="btn primary sm" style="cursor:pointer">⬆️ Upload episode baru<input type="file" accept="video/mp4,video/webm,video/quicktime,video/3gpp,video/x-matroska,.mp4,.webm,.mov,.3gp,.mkv,.m4v" multiple data-dup="${x.id}" hidden></label>
        <button class="btn sm" data-dlib="${x.id}">🎬 Ambil dari video / klip tersimpan</button><span class="small muted" id="dupst${x.id}"></span></div></div>`).join('')
    : '<div class="card empty"><div class="big">🎞️</div>Belum ada drama. Tekan "Drama baru".</div>'}`;
  const reload = () => VIEWS['admin-drama']();
  $('#dnew').onclick = () => dramaForm({}, reload);
  $$('[data-ded]').forEach((b) => (b.onclick = () => dramaForm(series.find((x) => x.id === +b.dataset.ded), reload)));
  $$('[data-dpub]').forEach((b) => (b.onclick = async () => { const x = series.find((y) => y.id === +b.dataset.dpub); if (+b.dataset.v && !x.eps) return toast('Tambahkan minimal 1 episode dulu', 'err'); await api('/admin/series/' + x.id, { method: 'PUT', body: { published: +b.dataset.v } }); toast(+b.dataset.v ? 'Drama tayang untuk semua user' : 'Drama disembunyikan', 'ok'); reload(); }));
  $$('[data-ddel]').forEach((b) => (b.onclick = async () => { if (await confirmBox('Hapus drama ini beserta daftar episodenya? (file video tetap tersimpan)')) { await api('/admin/series/' + b.dataset.ddel, { method: 'DELETE' }); reload(); } }));
  $$('[data-copy]').forEach((b) => (b.onclick = () => { const i = b.previousElementSibling; navigator.clipboard?.writeText(i.value); i.select(); toast('Link TikTok disalin ✓', 'ok'); }));
  $$('[data-elink]').forEach((b) => (b.onclick = () => { navigator.clipboard?.writeText(b.dataset.elink); toast('Link episode disalin ✓', 'ok'); }));
  $$('[data-etitle]').forEach((i) => (i.onchange = async () => { const [sid, eid] = i.dataset.etitle.split(':'); await api(`/admin/series/${sid}/episodes/${eid}`, { method: 'PUT', body: { title: i.value } }); toast('Judul episode disimpan', 'ok'); }));
  $$('[data-edel]').forEach((b) => (b.onclick = async () => { if (!(await confirmBox('Hapus episode ini dari drama?'))) return; const [sid, eid] = b.dataset.edel.split(':'); await api(`/admin/series/${sid}/episodes/${eid}`, { method: 'DELETE' }); reload(); }));
  $$('[data-dup]').forEach((inp) => (inp.onchange = async () => {
    const sid = +inp.dataset.dup, files = [...inp.files].sort((a, b) => a.name.localeCompare(b.name, undefined, { numeric: true })), st = $('#dupst' + sid);
    for (const [i, f] of files.entries()) {
      try {
        st.textContent = `Menyiapkan ${i + 1}/${files.length}…`;
        const u = URL.createObjectURL(f);
        const dur = await new Promise((ok) => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => ok(v.duration || 0); v.onerror = () => ok(0); v.src = u; });
        const thumb = await thumbAt(u, Math.min(3, dur * 0.2), dur).catch(() => '');
        URL.revokeObjectURL(u);
        const title = f.name.replace(/\.[^.]+$/, '').slice(0, 80);
        const ui = upUI(st, `Episode ${i + 1}/${files.length}: ${f.name}`);
        const mid = await uploadMedia(f, { title, duration: dur, thumb }, (p, x) => ui.set(p, x), { ctl: ui.ctl }).finally(() => ui.remove());
        await api(`/admin/series/${sid}/episodes`, { body: { media_id: mid, title, thumb } });
      } catch (e) { toast(`${f.name}: ${e.message}`, 'err'); }
    }
    toast('Episode ditambahkan', 'ok'); reload();
  }));
  $$('[data-dlib]').forEach((b) => (b.onclick = () => dramaLibrary(+b.dataset.dlib, reload)));
};
function dramaForm(x, done) {
  modal(`<h2>${x.id ? 'Ubah drama' : 'Drama baru'}</h2>
    <div class="field"><label>Judul</label><input class="input" id="dft" maxlength="100" value="${esc(x.title || '')}" placeholder="Contoh: Cinta di Ujung Senja"></div>
    <div class="field"><label>Sinopsis</label><textarea class="input" id="dfs" rows="3" maxlength="2000" placeholder="Ceritakan singkat isi dramanya">${esc(x.synopsis || '')}</textarea></div>
    <div class="grid g2"><div class="field"><label>Genre</label><input class="input" id="dfg" maxlength="60" value="${esc(x.genre || '')}" placeholder="Romantis, Komedi…"></div>
      <div class="field"><label>Jumlah episode (rencana)</label><input class="input" type="number" min="0" id="dfn" value="${x.total_eps || ''}" placeholder="mis. 30"></div></div>
    <div class="grid g2"><div class="field"><label>Episode gratis</label><input class="input" type="number" min="0" id="dff" value="${x.free_eps ?? 3}"><div class="small muted">Episode 1 sampai angka ini gratis (saran 3–5).</div></div>
      <div class="field"><label>Harga per episode (token)</label><input class="input" type="number" min="0" id="dfp" value="${x.ep_price ?? 5}"></div></div>
    <div class="field"><label>Harga satu seri sekaligus (token, 0 = tidak dijual paket)</label><input class="input" type="number" min="0" id="dfa" value="${x.full_price ?? 0}"></div>
    <div class="field"><label>Poster (gambar tegak)</label><div id="dfpp">${x.poster ? `<div class="dmposter" style="background-image:url('${esc(x.poster)}')"></div>` : ''}</div><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,.jpg,.jpeg,.png,.webp,.gif,.heic" id="dfpf" class="input" style="margin-top:6px"></div>
    <label class="check"><input type="checkbox" id="dfr" ${x.id ? 'checked' : ''}> Saya memiliki hak / izin untuk menayangkan konten ini</label>
    <button class="btn primary block" id="dfsave" style="margin-top:12px">💾 Simpan</button>`, (el, close) => {
    let poster;
    $('#dfpf', el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; poster = await readImage(f, 600, 0.85); $('#dfpp', el).innerHTML = `<div class="dmposter" style="background-image:url('${poster}')"></div>`; };
    $('#dfsave', el).onclick = async () => {
      const body = { title: $('#dft', el).value, synopsis: $('#dfs', el).value, genre: $('#dfg', el).value, total_eps: +$('#dfn', el).value || 0, free_eps: +$('#dff', el).value, ep_price: +$('#dfp', el).value || 0, full_price: +$('#dfa', el).value || 0, rights: $('#dfr', el).checked };
      if (poster) body.poster = poster;
      if (!body.rights) return toast('Centang pernyataan hak tayang dulu', 'err');
      try { await api('/admin/series' + (x.id ? '/' + x.id : ''), { method: x.id ? 'PUT' : 'POST', body }); toast('Drama disimpan', 'ok'); close(); done(); } catch (e) { toast(e.message, 'err'); }
    };
  });
}
async function dramaLibrary(sid, done) {
  const { media } = await api('/admin/media');
  const rows = media.flatMap((m) => [...(m.archived ? [] : [{ k: 'm' + m.id, media_id: m.id, title: m.title || 'Video', dur: m.duration, kind: 'Video utuh' }]), ...m.clips.map((c) => ({ k: 'c' + c.id, clip_id: c.id, title: c.title, dur: c.end_s - c.start_s, kind: 'Klip hasil potong' }))]);
  let picked = [];
  modal(`<h2>🎬 Ambil dari video / klip tersimpan</h2><p class="small muted" style="margin-top:-6px">Centang sesuai urutan episode. Urutan centang = urutan episode.</p>
    <input class="input" id="dlq" placeholder="Cari judul…" style="margin-bottom:8px">
    <div class="dlib" id="dll">${rows.map((x) => `<label class="opick" data-q="${esc(x.title.toLowerCase())}"><input type="checkbox" value="${x.k}"><span><b>${esc(x.title)}</b><br><span class="small muted">${x.kind} · ${fmtDur(x.dur)}</span></span><i class="ord"></i></label>`).join('')}</div>
    <button class="btn primary block" id="dladd" style="margin-top:10px">➕ Tambahkan sebagai episode</button>`, (el, close) => {
    const upd = () => $$('#dll .opick', el).forEach((l) => { const i = picked.indexOf(l.querySelector('input').value); l.querySelector('.ord').textContent = i >= 0 ? 'Eps +' + (i + 1) : ''; });
    $$('#dll input', el).forEach((c) => (c.onchange = () => { picked = c.checked ? [...picked, c.value] : picked.filter((k) => k !== c.value); upd(); }));
    $('#dlq', el).oninput = (e) => { const q = e.target.value.toLowerCase(); $$('#dll .opick', el).forEach((l) => (l.style.display = l.dataset.q.includes(q) ? '' : 'none')); };
    $('#dladd', el).onclick = async () => {
      if (!picked.length) return toast('Pilih minimal satu video', 'err');
      const episodes = picked.map((k) => { const x = rows.find((y) => y.k === k); return x.clip_id ? { clip_id: x.clip_id } : { media_id: x.media_id, title: x.title }; });
      try { await api(`/admin/series/${sid}/episodes`, { body: { episodes } }); toast(`${episodes.length} episode ditambahkan`, 'ok'); close(); done(); } catch (e) { toast(e.message, 'err'); }
    };
  });
}
// Headadmin: semua klip hasil potong satu video -> episode berurutan (eps 1, 2, 3, ...)
// Centang banyak potongan lalu ubah sekaligus
function bulkClips(media, liverOpts, hostIds, rec_rate) {
  $('#bulkbar')?.remove();
  const bar = document.createElement('div'); bar.id = 'bulkbar'; bar.className = 'bulkbar hidden';
  bar.innerHTML = `<div class="bb-in"><b id="bbn">0 dipilih</b><button class="btn sm ghost" data-bb="all">Pilih semua</button><button class="btn sm ghost" data-bb="none">Batal pilih</button>
    <span class="bb-sep"></span><button class="btn sm primary" data-bb="publish">✅ Tayangkan</button><button class="btn sm" data-bb="hide">🙈 Sembunyikan</button>
    <button class="btn sm" data-bb="feed_on">📰 Bagikan ke Feed</button><button class="btn sm" data-bb="feed_off">Keluarkan dari Feed</button>
    <button class="btn sm" data-bb="edit">✏️ Ubah tampil di / tarif</button><button class="btn sm" data-bb="drama">🎞️ Jadikan drama</button><button class="btn sm danger" data-bb="delete">🗑️ Hapus</button></div>`;
  document.body.appendChild(bar);
  const sel = () => $$('[data-ck]:checked').map((x) => +x.dataset.ck);
  const sync = () => {
    const n = sel().length; $('#bbn').textContent = `${n} dipilih`; bar.classList.toggle('hidden', !n); document.body.classList.toggle('hasbulk', !!n);
    $$('[data-ckall]').forEach((a) => { const all = $$(`[data-ck][data-m="${a.dataset.ckall}"]`); const on = all.filter((x) => x.checked).length; a.checked = !!all.length && on === all.length; a.indeterminate = on > 0 && on < all.length; });
  };
  $$('[data-ck]').forEach((x) => (x.onchange = sync));
  $$('[data-ckall]').forEach((a) => (a.onchange = () => { $$(`[data-ck][data-m="${a.dataset.ckall}"]`).forEach((x) => (x.checked = a.checked)); sync(); }));
  const run = async (body, msg) => { try { const r = await api('/admin/clips/bulk', { body: { ids: sel(), ...body } }); toast(`${msg} (${r.count} potongan)`, 'ok'); bar.remove(); document.body.classList.remove('hasbulk'); render(true); } catch (e) { toast(e.message, 'err'); } };
  $$('[data-bb]', bar).forEach((b) => (b.onclick = async () => {
    const a = b.dataset.bb, ids = sel();
    if (a === 'all') { $$('[data-ck]').forEach((x) => (x.checked = true)); return sync(); }
    if (a === 'none') { $$('[data-ck]').forEach((x) => (x.checked = false)); return sync(); }
    if (!ids.length) return;
    if (a === 'publish') return run({ action: 'publish' }, 'Ditayangkan');
    if (a === 'hide') return run({ action: 'hide' }, 'Disembunyikan');
    if (a === 'feed_on') return run({ action: 'feed_on' }, 'Dibagikan ke Feed');
    if (a === 'feed_off') return run({ action: 'feed_off' }, 'Dikeluarkan dari Feed');
    if (a === 'delete') { if (await confirmBox(`Hapus ${ids.length} potongan terpilih?`)) run({ action: 'delete' }, 'Dihapus'); return; }
    if (a === 'drama') {
      const all = media.flatMap((m) => m.clips.map((c) => ({ ...c, _m: m.id })));
      const picked = ids.map((id) => all.find((c) => c.id === id)).filter(Boolean);
      const first = media.find((m) => m.id === picked[0]?._m);
      return clipsToDrama({ title: first?.title || 'Drama baru', clips: picked });
    }
    if (a === 'edit') modal(`<h2>Ubah ${ids.length} potongan</h2>
      <label class="check"><input type="checkbox" id="bo"> Ubah <b>tampil di</b></label>${liverOpts.picker('bl', [''])}
      <label class="check" style="margin-top:8px"><input type="checkbox" id="brc"> Ubah <b>tarif token/menit</b></label>
      <div class="field"><input class="input" type="number" min="1" id="br" placeholder="kosong = default ${rec_rate}"></div>
      <button class="btn primary block" id="bs">Simpan untuk ${ids.length} potongan</button>`, (el, close) => {
      bindPicker(el, 'bl', hostIds);
      $('#bs', el).onclick = () => {
        const body = { action: 'edit' };
        if ($('#bo', el).checked) body.liver_id = pickedOwners(el, 'bl')[0];
        if ($('#brc', el).checked) body.rate = +$('#br', el).value || null;
        if (!('liver_id' in body) && !('rate' in body)) return toast('Centang yang mau diubah dulu', 'err');
        close(); run(body, 'Disimpan');
      };
    });
  }));
  sync();
}
function clipsToDrama(m) {
  const clips = [...m.clips].sort((a, b) => a.start_s - b.start_s || a.id - b.id);
  const seen = new Set(), uniq = clips.filter((c) => { const k = c.start_s + '-' + c.end_s; if (seen.has(k)) return false; seen.add(k); return true; });
  modal(`<h2>🎞️ Jadikan drama berseri</h2><p class="small muted" style="margin-top:-6px">${uniq.length} klip dari "${esc(m.title)}" diurutkan sesuai waktu menjadi Eps 1–${uniq.length}.</p>
    <div class="field"><label>Judul drama</label><input class="input" id="cdt" value="${esc(m.title || '')}"></div>
    <div class="grid g2"><div class="field"><label>Episode gratis</label><input class="input" type="number" id="cdf" value="${Math.min(3, uniq.length)}"></div><div class="field"><label>Harga per episode (token)</label><input class="input" type="number" id="cdp" value="5"></div></div>
    <div class="field"><label>Harga satu seri (token, 0 = tidak dijual paket)</label><input class="input" type="number" id="cda" value="${Math.max(0, (uniq.length - 3) * 4)}"></div>
    <div class="small" style="max-height:24vh;overflow:auto;margin-bottom:10px">${uniq.map((c, i) => `<div>Eps ${i + 1} · ${esc(c.title)} · ${fmtDur(c.end_s - c.start_s)}</div>`).join('')}</div>
    <label class="check"><input type="checkbox" id="cdr"> Saya memiliki hak / izin untuk menayangkan konten ini</label>
    <label class="check"><input type="checkbox" id="cdpub" checked> Langsung tayang</label>
    <button class="btn primary block" id="cds" style="margin-top:10px">🎞️ Buat drama</button>`, (el, close) => {
    $('#cds', el).onclick = async () => {
      if (!$('#cdr', el).checked) return toast('Centang pernyataan hak tayang dulu', 'err');
      try {
        const { id } = await api('/admin/series', { body: { title: $('#cdt', el).value, total_eps: uniq.length, free_eps: +$('#cdf', el).value, ep_price: +$('#cdp', el).value || 0, full_price: +$('#cda', el).value || 0, rights: true, poster: uniq[0]?.thumb || '' } });
        await api(`/admin/series/${id}/episodes`, { body: { episodes: uniq.map((c, i) => ({ clip_id: c.id, title: `Episode ${i + 1}` })) } });
        if ($('#cdpub', el).checked) await api('/admin/series/' + id, { method: 'PUT', body: { published: 1 } });
        toast('Drama dibuat 🎉', 'ok'); close(); location.hash = '#/admin-drama';
      } catch (e) { toast(e.message, 'err'); }
    };
  });
}
// Headadmin: ganti foto / nama / bio Host Hiburan langsung dari halaman host
function hostEditForm(c, done) {
  modal(`<h2>✏️ Ubah tampilan host</h2>
    <div style="text-align:center;margin-bottom:10px" id="hep">${avatar({ ...c, role: 'channel' }, 'lg').replace('class="avatar lg"', 'class="avatar lg" style="margin:0 auto;width:110px;height:110px"')}</div>
    <div class="field"><label>Foto profil</label><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,.jpg,.jpeg,.png,.webp,.gif,.heic" id="hef" class="input"></div>
    <div class="field"><label>Nama host</label><input class="input" id="hen" maxlength="40" value="${esc(c.name)}"></div>
    <div class="field"><label>Bio</label><input class="input" id="heb" maxlength="300" value="${esc(c.bio || '')}"></div>
    <label class="check"><input type="checkbox" id="her"> Orang di foto sudah memberi izin fotonya dipakai di JVC</label>
    <button class="btn primary block" id="hes" style="margin-top:12px">💾 Simpan</button>`, (el, close) => {
    let av;
    $('#hef', el).onchange = async (e) => { const f = e.target.files[0]; if (!f) return; av = await readImage(f, 500, 0.88); $('#hep', el).innerHTML = `<img src="${av}" style="width:110px;height:110px;border-radius:50%;object-fit:cover">`; };
    $('#hes', el).onclick = async () => {
      if (av && !$('#her', el).checked) return toast('Centang pernyataan izin foto dulu', 'err');
      const body = { name: $('#hen', el).value, bio: $('#heb', el).value, free: !!c.free }; if (av) body.avatar = av;
      try { await api('/admin/channels/' + c.id, { method: 'PUT', body }); toast('Tampilan host disimpan', 'ok'); close(); done(); } catch (e) { toast(e.message, 'err'); }
    };
  });
}

// ------------------------------------------------------------------ visitor / common views
// ---- Lokasi & izin: minta izin lokasi, kamera, mikrofon saat pertama buka (dengan penjelasan).
// Lokasi dikirim ke server lalu dibulatkan (~1 km); pengguna lain hanya melihat jarak kira-kira / nama daerah.
const Geo = {
  // GPS presisi tinggi: ambil beberapa pembacaan selama maks ~12 dtk dan pakai yang paling akurat; bila gagal, coba mode biasa
  get(timeout = 12000) {
    return new Promise((ok) => {
      if (!navigator.geolocation) return ok(null);
      let best = null, done = false, id;
      const fin = () => { if (done) return; done = true; try { navigator.geolocation.clearWatch(id); } catch {} clearTimeout(t);
        if (best) return ok(best);
        navigator.geolocation.getCurrentPosition((p) => ok(p.coords), () => ok(null), { enableHighAccuracy: false, timeout: 8000, maximumAge: 5 * 60e3 }); };
      const t = setTimeout(fin, timeout);
      try {
        id = navigator.geolocation.watchPosition((p) => { if (!best || p.coords.accuracy < best.accuracy) best = p.coords; if (best.accuracy <= 50) fin(); },
          (e) => { if (e.code === 1) { done = true; clearTimeout(t); ok(null); } else fin(); }, { enableHighAccuracy: true, timeout, maximumAge: 0 });
      } catch { fin(); }
    });
  },
  // nama kecamatan / kota / provinsi dari HP (cadangan bila server tidak dapat nama daerah)
  async names(c) {
    try {
      const r = await fetch(`https://api.bigdatacloud.net/data/reverse-geocode-client?latitude=${c.latitude}&longitude=${c.longitude}&localityLanguage=id`, { signal: AbortSignal.timeout(6000) });
      const d = await r.json(); const adm = d.localityInfo?.administrative || [];
      const lv = (n) => adm.find((a) => a.adminLevel === n)?.name || '';
      return { district: lv(6) || d.locality || '', city: lv(5) || d.city || '', province: lv(4) || d.principalSubdivision || '' };
    } catch { return {}; }
  },
  async update(force) {
    if (!S.me || S.me.role === 'admin') return;
    const last = S.me.location?.at || 0;
    if (!force && Date.now() - last < 30 * 60e3 && S.me.location?.src === 'gps') return;
    if (this.busy) return; this.busy = true;
    const c = await this.get();
    const nm = c ? await this.names(c) : {};
    this.busy = false;
    try {
      const r = await api('/me/location', { body: c ? { lat: c.latitude, lng: c.longitude, ...nm } : { only_if_empty: !force } });
      if (r.user) S.me = { ...S.me, ...r.user };
      return { ok: !!c, located: r.located };
    } catch { return { ok: false }; }
  },
  label(u) { const d = u?.dist; if (!d) return ''; return d.far && d.area ? `📍 ${d.label} · ${esc(d.area)}` : `📍 ${d.label}`; },
};
const Perm = {
  KEY: 'jvc_perm_v1',
  async onboard() {
    if (!S.me || S.me.role === 'admin') return;
    if (!this.bound) { this.bound = true; document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && localStorage.getItem(this.KEY)) Geo.update(); }); }
    if (localStorage.getItem(this.KEY)) { Geo.update(); return; }
    const isL = S.me.role === 'liver';
    modal(`<div style="text-align:center"><div class="permhero">🔐</div><h2>Izinkan akses</h2><p class="muted" style="margin-top:-4px">Supaya JVC berjalan lancar, izinkan akses berikut. Kamu bisa mengubahnya kapan saja.</p></div>
      <div class="permrow"><span>📍</span><div><b>Lokasi</b><div class="small muted">Menampilkan ${isL ? 'pengunjung' : 'liver'} terdekat. Orang lain hanya melihat jarak kira-kira (± km) atau nama daerah, tidak pernah titik lokasimu.</div></div></div>
      <div class="permrow"><span>📷</span><div><b>Kamera</b><div class="small muted">${isL ? 'Untuk siaran live dan video call.' : 'Untuk video call dan cam-to-cam dengan liver.'}</div></div></div>
      <div class="permrow"><span>🎙️</span><div><b>Mikrofon</b><div class="small muted">Agar suaramu terdengar jernih saat live dan video call.</div></div></div>
      <button class="btn primary block" id="pgo" style="margin-top:14px">Izinkan semua</button><button class="btn ghost block" id="plater" style="margin-top:8px">Nanti saja</button>`, (el, close) => {
      $('#plater', el).onclick = () => { localStorage.setItem(this.KEY, 'later'); close(); Geo.update(); };
      $('#pgo', el).onclick = async () => {
        const b = $('#pgo', el); b.disabled = true; b.textContent = 'Meminta izin…';
        const g = await Geo.update(true);
        try { const st = await navigator.mediaDevices.getUserMedia({ video: true, audio: true }); st.getTracks().forEach((t) => t.stop()); } catch {}
        localStorage.setItem(this.KEY, 'done'); close();
        toast(g?.ok ? 'Izin diberikan. Lokasi aktif ✓' : 'Lokasi tidak diizinkan, memakai perkiraan kota dari jaringan', g?.ok ? 'ok' : '');
        if (S.route === 'home' || S.route === 'studio') render(true);
      };
    });
  },
};
// ---- Terdekat dengan pilihan radius. Pengunjung melihat semua liver di radius, liver melihat semua pengunjung di radius.
// Tidak pernah ada koordinat/peta: hanya "± X km" dan nama daerah bila jauh. Akun yang menyembunyikan lokasi tidak ikut tampil.
const RADII = [1, 5, 10, 25, 40];
const nearR = () => { const v = +localStorage.getItem('jvc_radius'); return RADII.includes(v) ? v : 25; };
const radiusChips = (r) => `<div class="rchips" role="group" aria-label="Radius">${RADII.map((x) => `<button type="button" data-rad="${x}" class="${x === r ? 'on' : ''}">${x} km</button>`).join('')}</div>`;
const nearCard = (u, kind) => `<a class="ncard" href="#/${kind === 'liver' ? 'user' : u.live ? 'live' : 'user'}/${u.id}">${avatar(u)}${u.live ? '<i class="flive">LIVE</i>' : u.online ? '<i class="ndot"></i>' : ''}
      <b>${esc(u.name)}</b>${kind === 'liver' ? tierBadge(u.tier) : lvBadge(u)}<span class="ndist">${esc(u.dist.label)}</span>${u.dist.far && u.dist.area ? `<span class="narea">${esc(u.dist.area)}</span>` : ''}</a>`;
async function nearbyBlock(kind, full = false) {
  const r = nearR();
  const d = await api(`/nearby?limit=${full ? 100 : 30}&radius=${r}`).catch(() => null); if (!d) return '';
  const who = kind === 'liver' ? 'pengunjung' : 'liver';
  const title = kind === 'liver' ? 'Pengunjung terdekat' : 'Liver terdekat';
  const head = (extra = '') => `<div class="section"><h2 class="sh">📍 ${title}</h2>${extra}</div>`;
  if (d.hidden) return head() + `<div class="card small muted">Lokasimu disembunyikan. Aktifkan lagi di <a href="#/profile" style="color:#d6246e;font-weight:700">Profil</a> untuk melihat ${who} terdekat.</div>`;
  if (d.needLocation) return head() + `<div class="card row between wrap" style="gap:10px"><span class="small muted">Aktifkan lokasi untuk melihat ${who} di sekitarmu.</span><button class="btn sm primary" data-geo>📍 Aktifkan lokasi</button></div>`;
  const near = d.users;
  const here = [d.me.district, d.me.city].filter(Boolean).join(', ');
  const more = !full && d.total > near.length ? `<a class="small more" href="#/nearby">Lihat semua ${d.total} ›</a>` : !full && near.length ? '<a class="small more" href="#/nearby">Semua ›</a>' : '';
  return `<div id="nearwrap" data-kind="${kind}" data-full="${full ? 1 : ''}">${head(more)}
    <div class="row between wrap" style="gap:8px;margin:-4px 0 10px">${radiusChips(r)}<span class="small muted">${d.total || 0} ${who} dalam ${r} km${here ? ` dari ${esc(here)}` : ''}</span></div>
    ${near.length ? (full ? `<div class="neargrid">${near.map((u) => nearCard(u, kind)).join('')}</div>` : `<div class="nearrow">${near.map((u) => nearCard(u, kind)).join('')}</div>`)
      : `<div class="card small muted">Belum ada ${who} dengan lokasi aktif dalam ${r} km. ${r < 40 ? 'Coba perbesar radius.' : ''}</div>`}</div>`;
}
// klik chip radius: simpan pilihan & muat ulang blok di tempat
document.addEventListener('click', async (e) => {
  const b = e.target.closest?.('[data-rad]'); if (!b) return;
  const w = b.closest('#nearwrap'); localStorage.setItem('jvc_radius', b.dataset.rad);
  if (!w) return;
  $$('[data-rad]', w).forEach((x) => x.classList.toggle('on', x === b));
  const html = await nearbyBlock(w.dataset.kind, !!w.dataset.full);
  const t = document.createElement('div'); t.innerHTML = html; const nu = t.firstElementChild; if (nu && w.isConnected) { w.replaceWith(nu); bindGeoButtons(); }
});
VIEWS.nearby = async () => {
  const kind = S.me.role === 'liver' ? 'liver' : 'visitor';
  $('#main').innerHTML = `<h1>📍 Teman Terdekat</h1><p class="muted">${kind === 'liver' ? 'Semua pengunjung' : 'Semua liver'} di sekitarmu. Pilih radius 1–40 km. Lokasi pasti tidak pernah ditampilkan, hanya perkiraan jarak.</p>${await nearbyBlock(kind, true)}`;
  bindGeoButtons();
};
function bindGeoButtons() { $$('[data-geo]').forEach((b) => (b.onclick = async () => { b.disabled = true; const r = await Geo.update(true); toast(r?.ok ? 'Lokasi aktif ✓' : 'Izin lokasi ditolak. Memakai perkiraan kota dari jaringan.', r?.ok ? 'ok' : ''); render(true); })); }

// ---- Efek tampilan "kedalaman": kartu miring 3D mengikuti jari/kursor, getar ringan saat tap, transisi halus.
// Otomatis dimatikan di HP lemah atau bila pengguna memilih "kurangi gerakan".
const FX = {
  lite: matchMedia('(prefers-reduced-motion: reduce)').matches || (navigator.hardwareConcurrency || 8) <= 3 || (navigator.deviceMemory || 4) <= 2,
  init() {
    document.body.classList.toggle('fx', !this.lite); document.body.classList.toggle('lite', this.lite);
    const sel = '.lcard,.hcard,.ncard,.stat,.quick a';
    document.addEventListener('pointermove', (e) => {
      if (this.lite || e.pointerType === 'touch') return;
      const c = e.target.closest?.(sel); if (!c) return;
      const r = c.getBoundingClientRect(), x = (e.clientX - r.left) / r.width - 0.5, y = (e.clientY - r.top) / r.height - 0.5;
      c.style.transform = `perspective(700px) rotateX(${(-y * 8).toFixed(2)}deg) rotateY(${(x * 10).toFixed(2)}deg) translateZ(6px)`;
      c.style.setProperty('--gx', `${(x + 0.5) * 100}%`); c.style.setProperty('--gy', `${(y + 0.5) * 100}%`);
    }, { passive: true });
    document.addEventListener('pointerout', (e) => { const c = e.target.closest?.(sel); if (c && !c.contains(e.relatedTarget)) c.style.transform = ''; }, { passive: true });
    document.addEventListener('pointerdown', (e) => { if (e.target.closest?.('.btn,.nav a,.bnav a,.quick a,.lcard,.hcard,.ncard,.fbtn,.st-ring')) this.buzz(8); }, { passive: true });
  },
  buzz(p) { try { if (!this.lite && navigator.vibrate) navigator.vibrate(p); } catch {} },
};

function liverCard(l) {
  if (isGirlAcc(l)) l = { ...l, avatar: GIRL(l.id) };
  const bg = l.avatar ? `background-image:url('${esc(l.avatar)}')` : `background:linear-gradient(135deg,hsl(${(l.id * 67) % 360},70%,45%),hsl(${(l.id * 67 + 60) % 360},70%,35%))`;
  return `<a class="lcard ${l.live ? 'islive' : ''}" href="#/${l.live ? 'live' : 'user'}/${l.id}"><div class="ph" style="${bg}">${l.avatar ? '' : esc(l.name[0]?.toUpperCase())}</div>
    <div class="tl">${l.live ? '<span class="chip live">● LIVE</span>' : l.online ? (l.busy ? '<span class="chip">📞 Sibuk</span>' : '<span class="chip on">● Online</span>') : '<span class="chip off">○ Offline</span>'}${l.live ? `<span class="glass">👁 ${l.viewers}</span>` : ''}</div>
    <div class="ov"><div class="nm">${esc(l.name)} ${lvBadge(l)}</div><div class="small" style="opacity:.85">${l.live ? esc(l.live_title) : esc(l.city || genderName[l.gender] || '')}</div>${l.dist ? `<div class="small ldist">${Geo.label(l)}</div>` : ''}${l.status_text ? `<div class="small stx">💭 ${esc(l.status_text)}</div>` : ''}
    <div class="row small" style="margin-top:6px;gap:6px"><span class="chip token">${l.live ? '🔴' : '📹'} 🪙 ${l.live ? l.live_rate : l.call_rate}/mnt</span>${l.views ? `<span class="chip">🔥 ${fmtNum(l.views)}</span>` : ''}</div></div>
    ${S.me?.role === 'visitor' ? `<button class="fav" data-fav="${l.id}" title="Ikuti">${l.following ? '❤️' : '🤍'}</button>` : ''}</a>`;
}
VIEWS.home = async () => {
  const [{ livers }, { clips }, { channels }] = await Promise.all([api('/livers'), api('/clips'), api('/channels').catch(() => ({ channels: [] }))]);
  const lives = livers.filter((l) => l.live);
  const flt = S.homeFilter || 'all';
  const cnt = { all: livers.length, live: lives.length, online: livers.filter((l) => l.online && !l.live).length, offline: livers.filter((l) => !l.online).length };
  const others = livers.filter((l) => (flt === 'all' ? !l.live : flt === 'live' ? l.live : flt === 'online' ? l.online && !l.live : !l.online));
  const me = S.me;
  const H = (ico, t, extra = '') => `<div class="section"><h2 class="sh">${I3(ico, { live: 'red', sparkle: 'violet', star: 'amber', video: 'pink', film: 'violet', play: 'cyan' }[ico] || 'pink', 'hd')}${t}</h2>${extra}</div>`;
  const pop = [...livers].filter((l) => l.views > 0).sort((x, y) => y.views - x.views).slice(0, 6);
  const strip = me.role === 'admin' ? '' : await Stories.strip();
  const near = me.role === 'visitor' ? await nearbyBlock('visitor') : '';
  const dramas = (await api('/series').catch(() => ({ series: [] }))).series;
  $('#main').innerHTML = `${strip}
    ${me.role === 'visitor' ? `<div class="hello">${avatar(me, 'sm')}<div class="hx"><b>Hai, ${esc(me.name)}</b><span>${me.free_access ? '♾️ Akses gratis tanpa token' : me.free_left > 0 ? `${me.free_left} menit gratis hari ini` : `${fmtNum(me.tokens)} token`}</span></div><a href="#/wallet" class="btn sm primary">${ICO.coin}Isi</a></div>` : ''}
    <div class="quick"><a href="#/status">${ICO.play}<span>Feed</span></a><a href="#/rank">${ICO.trophy}<span>Peringkat</span></a><a href="#/recs">${ICO.film}<span>Video</span></a><a href="#/dramas">${ICO.tv}<span>Drama</span></a>${me.role === 'visitor' ? `<a href="#/people">${ICO.users}<span>Teman</span></a>` : `<a href="#/chats">${ICO.chat}<span>Chat</span></a>`}</div>
    ${lives.length ? H('live', 'Sedang Live', `<span class="pill-live">${lives.length}</span>`) + `<div class="hero-live">${lives.map(liverCard).join('')}</div>` : ''}
    ${near}
    ${dramas.length ? H('film', 'Drama &amp; Movie', '<a class="small more" href="#/dramas">Semua ›</a>') + `<div class="drow">${dramas.slice(0, 12).map(dramaCard).join('')}</div>` : ''}
    ${channels.some((c) => c.free) ? H('sparkle', 'Host Hiburan', '<span class="chip free">Gratis</span>') + `<div class="hgrid">${channels.filter((c) => c.free).sort((a, b) => (b.rb - a.rb) || (b.clips - a.clips)).map(hostCard).join('')}</div>` : ''}
    ${pop.length ? H('star', 'Populer') + `<div class="hero-live">${pop.map(liverCard).join('')}</div>` : ''}
    ${H('video', 'Liver')}
    <div class="tabs" id="hf">${[['all', 'Semua'], ['live', 'Live'], ['online', 'Online'], ['offline', 'Offline']].map(([k, t]) => `<button data-hf="${k}" class="${flt === k ? 'on' : ''}">${t} <small>${cnt[k]}</small></button>`).join('')}</div>
    ${others.length ? `<div class="lgrid">${others.map(liverCard).join('')}</div>` : `<div class="card empty small">${flt === 'all' ? 'Belum ada liver.' : 'Kosong.'}</div>`}
    ${channels.some((c) => !c.free) ? H('film', 'Kanal Video') + `<div class="lgrid">${channels.filter((c) => !c.free).map(channelCard).join('')}</div>` : ''}
    ${clips.length ? H('play', 'Video', clips.length > 8 ? '<a class="small more" href="#/recs">Semua ›</a>' : '') + `<div class="lgrid">${clips.slice(0, 8).map((c) => `<a class="lcard" href="#/rec/${c.id}">${clipInner(c)}</a>`).join('')}</div>` : ''}`;
  $$('[data-hf]').forEach((b) => (b.onclick = () => { S.homeFilter = b.dataset.hf; render(true); }));
  const so = $('#stories'); if (so) Stories.bind(so, () => S.route === 'home' && render(true));
  bindGeoButtons();
  if (me.role === 'admin') $$('.lcard.islive').forEach((a) => { const b = document.createElement('button'); b.className = 'stoplive'; b.textContent = '⛔ Hentikan'; b.onclick = async (e) => { e.preventDefault(); e.stopPropagation(); if (await adminStopLive(+a.getAttribute('href').split('/').pop())) render(true); }; a.appendChild(b); });
};
function channelCard(c) {
  const bg = c.avatar ? `background-image:url('${esc(c.avatar)}')` : `background:linear-gradient(135deg,hsl(${(c.id * 41) % 360},65%,42%),#1d1d33)`;
  return `<a class="lcard" href="#/channel/${c.id}"><div class="ph" style="${bg}">${c.avatar ? '' : '📺'}</div>
    <div class="tl"><span class="chip rec">VIDEO</span><span class="glass">${c.clips}</span></div>
    <div class="ov"><div class="nm">${esc(c.name)}</div><div class="small" style="opacity:.85">${esc(c.bio || '')}</div>
    <div class="row small" style="margin-top:6px;gap:6px">${c.free ? '<span class="chip free">Gratis</span>' : ''}${c.views ? `<span class="chip">${fmtNum(c.views)} x</span>` : ''}</div></div></a>`;
}
VIEWS.channel = async (id) => {
  const { channel: c, clips } = await api('/channels/' + id);
  setTimeout(() => { const b = $('#hedit'); if (b) b.onclick = () => hostEditForm(c, () => render(true)); }, 0);
  $('#main').innerHTML = `<div class="card" style="text-align:center;max-width:620px;margin:0 auto 14px">
    ${avatar({ ...c, role: 'channel' }, 'lg').replace('class="avatar lg"', 'class="avatar lg" style="margin:0 auto 12px"')}
    <h2 style="margin-bottom:4px">📺 ${esc(c.name)}</h2><div class="row" style="justify-content:center;gap:8px;margin-bottom:8px"><span class="chip rec">${c.free ? '🎉 Host Hiburan · berisi video' : '🎬 Kanal video resmi JVC'}</span>${c.free ? '<span class="chip free">🎁 Gratis ditonton</span>' : ''}</div>
    <p class="muted">${esc(c.bio || '')}</p>${S.me?.role === 'admin' ? '<button class="btn sm" id="hedit" style="margin-bottom:8px">✏️ Ganti foto, nama &amp; bio</button> ' : ''}${c.rb ? `<a class="btn primary" href="#/rb/${c.id}" style="margin-bottom:8px">📡 Tonton siaran ulang</a>` : ''}<p class="small muted">Isi kanal ini adalah video unggahan, bukan siaran langsung dan tidak bisa di-video call.${c.free ? ' Semua video di sini gratis, tanpa token.' : S.me.role === 'visitor' ? ` Gratis ${S.cfg.rec_free_minutes} menit/hari, lalu tarif 🪙 per menit tertera di tiap video.` : ''}</p></div>
    ${clips.length ? `<div class="lgrid">${clips.map((x) => `<a class="lcard" href="#/rec/${x.id}">${clipInner(x)}</a>`).join('')}</div>` : '<div class="card empty">Belum ada video.</div>'}`;
};

// Feed status: layar penuh, geser vertikal. Untukmu = status + video Host Hiburan gratis; Mengikuti; Liver.
const BGS = ['linear-gradient(135deg,#ff2d87,#ff8a3d)', 'linear-gradient(135deg,#7c3aed,#ec4899)', 'linear-gradient(135deg,#06b6d4,#3b82f6)', 'linear-gradient(135deg,#22c55e,#14b8a6)',
  'linear-gradient(135deg,#f59e0b,#ef4444)', 'linear-gradient(135deg,#111827,#4b5563)', 'linear-gradient(135deg,#f472b6,#a78bfa)', 'linear-gradient(135deg,#0ea5e9,#22d3ee)'];
const Feed = {
  tab: 'foryou', muted: true, cur: null, obs: null,
  stop() { if (this.cur) { try { this.cur.pause(); } catch {} } this.cur = null; if (this.playing) { S.socket?.emit('rec:stop'); this.playing = null; } this.obs?.disconnect(); this.obs = null; },
};
// ---- Status & Story: pembuat status layar penuh + strip cerita + penampil cerita
const SFONTS = [
  ['Modern', "'Plus Jakarta Sans',system-ui,sans-serif", 800],
  ['Klasik', "Georgia,'Times New Roman',serif", 700],
  ['Ketik', "'Courier New',ui-monospace,monospace", 700],
  ['Santai', "'Comic Sans MS','Segoe Print','Bradley Hand',cursive", 700],
  ['Tegas', "Impact,'Arial Narrow Bold','Arial Black',sans-serif", 400],
  ['Elegan', "'Palatino Linotype',Palatino,'Book Antiqua',serif", 400],
];
const fontCss = (i) => { const f = SFONTS[i] || SFONTS[0]; return `font-family:${f[1]};font-weight:${f[2]};${i === 5 ? 'font-style:italic;' : ''}`; };
const EMOJIS = '😀 😂 🥰 😍 😘 😎 🤩 🥳 😇 😜 🤗 🤔 😴 😭 😡 👍 👏 🙌 🙏 💪 🔥 ✨ 💖 💕 💯 🎉 🎁 🌹 🌸 🌈 ☀️ 🌙 ⭐ 🎵 🎤 🎮 📸 🍕 ☕ 🍦 🏖️ ✈️ 💃 🕺 😺 🐶 🦋 ❤️ 🧡 💛 💚 💙 💜'.split(' ');
const PRIV = { public: ['Publik', ICO.globe], followers: ['Pengikut', ICO.users], private: ['Hanya saya', ICO.lock] };
const statusMediaUrl = (key) => API() + '/media/' + encodeURIComponent(key);
const uploadStatusVideo = (file, onProg) => new Promise((ok, bad) => {
  const x = new XMLHttpRequest();
  x.open('POST', API() + '/api/statuses/video');
  x.setRequestHeader('Content-Type', file.type || 'video/mp4');
  if (S.token) x.setRequestHeader('Authorization', 'Bearer ' + S.token);
  if (isNativeApp && window.JVC_APP_VERSION) x.setRequestHeader('X-JVC-App', String(window.JVC_APP_VERSION));
  x.upload.onprogress = (e) => e.lengthComputable && onProg(Math.round((e.loaded / e.total) * 100), e.loaded, e.total);
  x.onload = () => { let d = {}; try { d = JSON.parse(x.responseText); } catch {} x.status < 300 ? ok(d) : bad(new Error(d.error || 'Gagal mengunggah video')); };
  x.onerror = () => bad(new Error('Koneksi terputus saat mengunggah'));
  x.send(file);
});
const videoDuration = (file) => new Promise((ok) => { const v = document.createElement('video'); v.preload = 'metadata'; v.onloadedmetadata = () => { ok(v.duration); URL.revokeObjectURL(v.src); }; v.onerror = () => ok(0); v.src = URL.createObjectURL(file); });

const StatusComposer = {
  open(mode = 'text', onDone) {
    if ($('#scomp')) return;
    const me = S.me;
    const st = { mode, bg: Math.floor(Math.random() * 8), font: 0, privacy: 'public', image: '', file: null, url: '', busy: false };
    const el = document.createElement('div'); el.id = 'scomp'; el.className = 'scomp';
    document.body.appendChild(el); document.body.classList.add('noscroll');
    const close = () => { if (st.url) URL.revokeObjectURL(st.url); el.remove(); document.body.classList.remove('noscroll'); };
    const privOpts = me.role === 'liver' ? ['public', 'followers', 'private'] : ['public', 'private'];
    const draw = () => {
      const text = $('#sct', el)?.value ?? '';
      const cap = $('#scc', el)?.value ?? '';
      const media = st.mode === 'photo' ? st.image : st.mode === 'video' ? st.url : '';
      el.innerHTML = `
        <div class="sc-top">
          <button class="sc-ic" id="scx" aria-label="Tutup">${ICO.x}</button>
          <div class="sc-who">${avatar(me, 'sm')}<div><b>${esc(me.name)}</b><button class="sc-priv" id="scp">${PRIV[st.privacy][1]}${PRIV[st.privacy][0]} ▾</button></div></div>
          <button class="sc-share" id="scs">${st.busy ? 'Mengirim…' : 'Bagikan'}</button>
        </div>
        <div class="sc-stage" style="${st.mode === 'text' ? `background:${BGS[st.bg]}` : 'background:#0b0b12'}">
          ${st.mode === 'text' ? `<textarea id="sct" class="sc-text" maxlength="500" placeholder="Apa yang sedang kamu pikirkan?" style="${fontCss(st.font)}">${esc(text)}</textarea>`
            : media ? `${st.mode === 'photo' ? `<img class="sc-media" src="${media}" alt="">` : `<video class="sc-media" src="${media}" playsinline autoplay loop muted></video>`}
              <button class="sc-chg" id="scpick">${ICO.image} Ganti</button>
              <input id="scc" class="sc-cap" maxlength="300" placeholder="Tulis keterangan…" value="${esc(cap)}">`
            : `<button class="sc-pick" id="scpick"><span>${st.mode === 'photo' ? ICO.image : ICO.video}</span><b>${st.mode === 'photo' ? 'Pilih foto' : 'Pilih video'}</b><small>${st.mode === 'photo' ? 'Dari galeri atau kamera' : 'Maks. 60 detik · 40 MB'}</small></button>`}
          <div class="sc-prog hidden" id="scbar"><i></i></div>
        </div>
        <div class="sc-tools">
          ${st.mode === 'text' ? `<button class="sc-tool" id="scf" title="Ganti huruf"><b style="${fontCss(st.font)}">Aa</b><small>${SFONTS[st.font][0]}</small></button>
            <div class="sc-bgs">${BGS.map((g, i) => `<button data-bg="${i}" class="${i === st.bg ? 'on' : ''}" style="background:${g}"></button>`).join('')}</div>` : '<div style="flex:1"></div>'}
          <button class="sc-tool" id="sce" title="Stiker & emoji">${ICO.smile}<small>Stiker</small></button>
        </div>
        <div class="sc-emo hidden" id="scemo">${EMOJIS.map((e) => `<button>${e}</button>`).join('')}</div>
        <div class="sc-modes">${[['text', 'Teks'], ['photo', 'Foto'], ['video', 'Video']].map(([k, t]) => `<button data-mode="${k}" class="${st.mode === k ? 'on' : ''}">${t}</button>`).join('')}</div>
        <input type="file" id="scfile" hidden accept="${st.mode === 'video' ? 'video/mp4,video/webm,video/quicktime,video/3gpp,video/x-matroska,.mp4,.webm,.mov,.3gp,.mkv,.m4v' : 'image/jpeg,image/png,image/webp,image/gif,image/heic,.jpg,.jpeg,.png,.webp,.gif,.heic'}">`;
      bind();
    };
    const pick = () => $('#scfile', el).click();
    const bind = () => {
      $('#scx', el).onclick = close;
      $('#scp', el).onclick = () => { st.privacy = privOpts[(privOpts.indexOf(st.privacy) + 1) % privOpts.length]; const b = $('#scp', el); b.innerHTML = `${PRIV[st.privacy][1]}${PRIV[st.privacy][0]} ▾`; toast('Dilihat oleh: ' + PRIV[st.privacy][0]); };
      $$('[data-mode]', el).forEach((b) => (b.onclick = () => { if (st.busy) return; st.mode = b.dataset.mode; draw(); if (st.mode !== 'text' && !(st.mode === 'photo' ? st.image : st.url)) pick(); }));
      $$('[data-bg]', el).forEach((b) => (b.onclick = () => { st.bg = +b.dataset.bg; $('.sc-stage', el).style.background = BGS[st.bg]; $$('[data-bg]', el).forEach((x) => x.classList.toggle('on', x === b)); }));
      const f = $('#scf', el); if (f) f.onclick = () => { st.font = (st.font + 1) % SFONTS.length; $('#sct', el).style.cssText = fontCss(st.font); f.innerHTML = `<b style="${fontCss(st.font)}">Aa</b><small>${SFONTS[st.font][0]}</small>`; };
      $('#sce', el).onclick = () => $('#scemo', el).classList.toggle('hidden');
      $$('#scemo button', el).forEach((b) => (b.onclick = () => {
        const t = $('#sct', el) || $('#scc', el); if (!t) return toast('Pilih foto/video dulu');
        const p = t.selectionStart ?? t.value.length; t.value = t.value.slice(0, p) + b.textContent + t.value.slice(t.selectionEnd ?? p); t.focus(); t.selectionStart = t.selectionEnd = p + b.textContent.length;
      }));
      const pk = $('#scpick', el); if (pk) pk.onclick = pick;
      $('#scfile', el).onchange = async (e) => {
        const file = e.target.files[0]; if (!file) return;
        if (st.mode === 'photo') { st.image = await readImage(file, 1080, 0.85); draw(); return; }
        if (file.size > 40 * 1048576) return toast('Video maksimal 40 MB', 'err');
        const d = await videoDuration(file); if (d > 61) return toast('Video maksimal 60 detik', 'err');
        if (st.url) URL.revokeObjectURL(st.url); st.file = file; st.url = URL.createObjectURL(file); draw();
      };
      const t = $('#sct', el); if (t) setTimeout(() => t.focus(), 50);
      $('#scs', el).onclick = send;
    };
    const send = async () => {
      if (st.busy) return;
      const text = st.mode === 'text' ? $('#sct', el).value.trim() : ($('#scc', el)?.value || '').trim();
      const body = { text, bg: st.bg, font: st.mode === 'text' ? st.font : 0, privacy: st.privacy };
      if (st.mode === 'text' && !text) return toast('Tulis sesuatu dulu');
      if (st.mode === 'photo') { if (!st.image) return pick(); body.image = st.image; }
      if (st.mode === 'video' && !st.file) return pick();
      st.busy = true; const btn = $('#scs', el); btn.textContent = 'Mengirim…'; btn.disabled = true;
      try {
        if (st.mode === 'video') {
          const bar = $('#scbar', el); bar.classList.remove('hidden');
          const r = await uploadStatusVideo(st.file, (pc, l, t) => { bar.firstChild.style.width = pc + '%'; btn.textContent = `${pc}% · ${fmtBytes(l)} / ${fmtBytes(t)}`; });
          body.video = r.key;
        }
        await api('/statuses', { body });
        close(); toast('Status dibagikan', 'ok'); onDone?.();
      } catch (e) { toast(e.message, 'err'); st.busy = false; btn.textContent = 'Bagikan'; btn.disabled = false; $('#scbar', el)?.classList.add('hidden'); }
    };
    draw();
    if (mode !== 'text') pick();
  },
};

setInterval(() => { if (document.visibilityState === 'visible') Stories.refresh(); }, 60000);
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') Stories.refresh(); });
const Stories = {
  list: [],
  seen() { try { return JSON.parse(localStorage.getItem('jvc_story_seen') || '{}'); } catch { return {}; } },
  mark(uid, id) { const s = this.seen(); if ((s[uid] || 0) < id) { s[uid] = id; localStorage.setItem('jvc_story_seen', JSON.stringify(s)); } },
  async strip() {
    const { stories } = await api('/stories').catch(() => ({ stories: [] }));
    this.list = stories;
    const seen = this.seen(), me = S.me;
    const mine = stories.find((g) => g.user_id === me.id);
    const others = stories.filter((g) => g.user_id !== me.id);
    return `<div class="stories" id="stories">
      <div class="story me"><button class="st-ring ${mine ? 'has' : 'add'}" data-story="${mine ? me.id : ''}">${avatar(me)}</button><button class="st-plus" data-snew>${ICO.plus}</button><span>Ceritamu</span></div>
      ${others.map((g) => `<div class="story"><button class="st-ring ${(seen[g.user_id] || 0) >= g.last ? 'seen' : ''}" data-story="${g.user_id}">${avatar(g)}${g.live ? '<i class="flive">LIVE</i>' : ''}</button><span>${esc(g.name.split(' ')[0])}</span></div>`).join('')}
      ${others.length ? '' : `<div class="st-empty"><b>Belum ada cerita baru</b><span>Cerita dari user &amp; liver muncul di sini dan hilang otomatis setelah 24 jam.</span></div>`}
    </div>`;
  },
  async refresh() {
    const so = $('#stories'); if (!so || S.route !== 'home' || $('.sview')) return;
    const html = await this.strip(); const cur = $('#stories'); if (!cur || S.route !== 'home') return;
    const t = document.createElement('div'); t.innerHTML = html; const nu = t.firstElementChild;
    nu.scrollLeft = cur.scrollLeft; cur.replaceWith(nu); this.bind(nu, () => S.route === 'home' && render(true));
  },
  bind(root, refresh) {
    $$('[data-snew]', root).forEach((b) => (b.onclick = () => StatusComposer.open('text', refresh)));
    $$('[data-story]', root).forEach((b) => (b.onclick = () => (b.dataset.story ? this.view(+b.dataset.story, refresh) : StatusComposer.open('text', refresh))));
  },
  view(uid, refresh) {
    const order = this.list; let gi = order.findIndex((g) => g.user_id === uid); if (gi < 0) return;
    const el = document.createElement('div'); el.className = 'sview'; document.body.appendChild(el); document.body.classList.add('noscroll');
    let ii = 0, timer = 0, t0 = 0, dur = 5000, left = 5000, paused = false, vid = null;
    const g = () => order[gi];
    const seen = this.seen();
    { const k = g().items.findIndex((x) => x.id > (seen[uid] || 0)); ii = k > 0 ? k : 0; }
    const close = () => { clearTimeout(timer); vid?.pause(); el.remove(); document.body.classList.remove('noscroll'); refresh?.(); };
    const ago = (t) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'baru saja' : m < 60 ? m + ' mnt' : Math.floor(m / 60) + ' jam'; };
    const left24 = (t) => { const m = Math.max(1, Math.ceil((t + 86400e3 - Date.now()) / 60000)); return m < 60 ? `${m} mnt lagi` : `${Math.ceil(m / 60)} jam lagi`; };
    const next = () => { if (ii < g().items.length - 1) { ii++; show(); } else if (gi < order.length - 1) { gi++; ii = 0; show(); } else close(); };
    const prev = () => { if (ii > 0) { ii--; show(); } else if (gi > 0) { gi--; ii = g().items.length - 1; show(); } else show(); };
    const run = (ms) => { clearTimeout(timer); t0 = Date.now(); left = ms; timer = setTimeout(next, ms); const b = $('.sv-bars .cur i', el); if (b) { b.style.transition = 'none'; b.style.width = (100 * (1 - ms / dur)) + '%'; b.offsetWidth; b.style.transition = `width ${ms}ms linear`; b.style.width = '100%'; } };
    const pause = (on) => {
      if (on === paused) return; paused = on; const b = $('.sv-bars .cur i', el);
      if (on) { clearTimeout(timer); left -= Date.now() - t0; if (b) { b.style.width = getComputedStyle(b).width; b.style.transition = 'none'; } vid?.pause(); }
      else { vid?.play().catch(() => {}); run(Math.max(200, left)); }
    };
    const show = () => {
      clearTimeout(timer); vid?.pause(); vid = null; paused = false;
      const G = g(), x = G.items[ii]; Stories.mark(G.user_id, x.id);
      const mine = G.user_id === S.me.id || S.me.role === 'admin';
      el.innerHTML = `<div class="sv-box">
        <div class="sv-bars">${G.items.map((_, k) => `<span class="${k < ii ? 'done' : k === ii ? 'cur' : ''}"><i></i></span>`).join('')}</div>
        <div class="sv-head"><a href="#/user/${G.user_id}" class="sv-who">${avatar(G, 'sm')}<b>${esc(G.name)}</b><span>${ago(x.created_at)} · hilang ${left24(x.created_at)}${x.privacy !== 'public' ? ' · ' + PRIV[x.privacy][0] : ''}</span></a>
          ${mine ? `<button class="sc-ic" data-sdel="${x.id}" aria-label="Hapus">${ICO.trash}</button>` : ''}<button class="sc-ic" data-sx aria-label="Tutup">${ICO.x}</button></div>
        <div class="sv-stage" style="${x.image || x.video ? 'background:#000' : `background:${BGS[x.bg || 0]}`}">
          ${x.video ? `<video class="sv-media" src="${statusMediaUrl(x.video)}" playsinline autoplay></video>` : x.image ? `<img class="sv-media" src="${esc(x.image)}" alt="">` : `<div class="sv-text" style="${fontCss(x.font)}">${esc(x.text)}</div>`}
          ${(x.image || x.video) && x.text ? `<div class="sv-cap">${esc(x.text)}</div>` : ''}
          <button class="sv-tap l" data-prev></button><button class="sv-tap r" data-next></button>
        </div>
        <div class="sv-foot">${G.live ? `<a class="btn sm primary" href="#/live/${G.user_id}">${ICO.live}Tonton live</a>` : ''}<div style="flex:1"></div>
          <button class="sv-like ${x.liked ? 'on' : ''}" data-slike="${x.id}">${x.liked ? ICO.heartF : ICO.heart}<small>${x.likes || ''}</small></button></div></div>`;
      $('[data-sx]', el).onclick = close;
      $('[data-prev]', el).onclick = prev; $('[data-next]', el).onclick = next;
      const st = $('.sv-stage', el);
      st.onpointerdown = () => pause(true); st.onpointerup = st.onpointercancel = () => pause(false);
      $$('a', el).forEach((a) => a.addEventListener('click', close));
      const del = $('[data-sdel]', el); if (del) del.onclick = async () => { pause(true); if (await confirmBox('Hapus cerita ini?')) { await api('/statuses/' + x.id, { method: 'DELETE' }).catch(() => {}); G.items.splice(ii, 1); if (!G.items.length) { order.splice(gi, 1); if (!order.length || gi >= order.length) return close(); ii = 0; } else ii = Math.min(ii, G.items.length - 1); show(); } else pause(false); };
      $('[data-slike]', el).onclick = async (e) => { e.stopPropagation(); try { const r = await api(`/statuses/${x.id}/like`, { body: {} }); x.liked = r.liked; x.likes = r.likes; const b = $('[data-slike]', el); b.classList.toggle('on', r.liked); b.innerHTML = (r.liked ? ICO.heartF : ICO.heart) + `<small>${r.likes || ''}</small>`; } catch (er) { toast(er.message, 'err'); } };
      if (x.video) {
        vid = $('video', el); dur = 15000;
        vid.onloadedmetadata = () => { dur = Math.min(60, vid.duration || 15) * 1000; run(dur); };
        vid.play().catch(() => { vid.muted = true; vid.play().catch(() => {}); });
        vid.onended = next;
      } else { dur = Math.min(12000, 4500 + (x.text || '').length * 40); run(dur); }
    };
    el.addEventListener('keydown', (e) => e.key === 'Escape' && close());
    let y0 = null; el.ontouchstart = (e) => (y0 = e.touches[0].clientY); el.ontouchend = (e) => { if (y0 != null && e.changedTouches[0].clientY - y0 > 90) close(); y0 = null; };
    show();
  },
};
VIEWS.status = async (tab) => {
  Feed.stop(); Feed.tab = tab || Feed.tab;
  const { items } = await api('/feed?tab=' + Feed.tab);
  const ago = (t) => { const m = Math.floor((Date.now() - t) / 60000); return m < 1 ? 'baru saja' : m < 60 ? m + ' mnt' : m < 1440 ? Math.floor(m / 60) + ' jam' : Math.floor(m / 1440) + ' hr'; };
  const item = (x, i) => {
    if (x.type === 'clip') return `<section class="fitem" data-i="${i}" data-clip="${x.id}">
      <div class="fbg" style="${x.thumb ? `background-image:url('${esc(x.thumb)}')` : `background:${BGS[x.id % 8]}`}"></div>
      <video playsinline loop muted preload="none" ${x.thumb ? `poster="${esc(x.thumb)}"` : ''}></video>
      <span class="ftag">VIDEO</span>
      <div class="frail"><a href="#/channel/${x.liver_id}" class="fav-av">${avatar({ id: x.liver_id, name: x.liver_name, avatar: x.liver_avatar })}</a>
        <button class="fbtn" data-mute>${Feed.muted ? ICO.mute : ICO.sound}</button><button class="fbtn" data-share="${x.id}">${ICO.share}</button></div>
      <div class="finfo"><a href="#/channel/${x.liver_id}"><b>${esc(x.liver_name)}</b></a> <span class="chip free">Gratis</span><p>${esc(x.title)}</p></div></section>`;
    return `<section class="fitem" data-i="${i}" data-st="${x.id}" ${x.video ? `data-sv="${esc(x.video)}"` : ''}>
      ${x.video ? `<div class="fbg" style="background:#000"></div><video playsinline loop muted preload="none"></video>`
        : x.image ? `<div class="fbg blur" style="background-image:url('${esc(x.image)}')"></div><img class="fimg" src="${esc(x.image)}" alt="">` : `<div class="fbg" style="background:${BGS[x.bg || x.id % 8]}"></div><div class="ftext" style="${fontCss(x.font)}">${esc(x.text)}</div>`}
      <div class="frail"><a href="#/user/${x.user_id}" class="fav-av">${avatar({ id: x.user_id, name: x.name, avatar: x.avatar })}${x.live ? '<i class="flive">LIVE</i>' : ''}</a>
        <button class="fbtn ${x.liked ? 'on' : ''}" data-like="${x.id}">${x.liked ? ICO.heartF : ICO.heart}<small>${x.likes || ''}</small></button>
        ${x.video ? `<button class="fbtn" data-mute>${Feed.muted ? ICO.mute : ICO.sound}</button>` : ''}<button class="fbtn" data-share="s${x.id}">${ICO.share}</button>
        ${x.user_id === S.me.id || S.me.role === 'admin' ? `<button class="fbtn" data-del="${x.id}">${ICO.trash}</button>` : ''}</div>
      <div class="finfo"><a href="#/user/${x.user_id}"><b>${esc(x.name)}</b></a> ${lvBadge(x)} <span class="ftime">${ago(x.created_at)}</span>
        ${x.privacy && x.privacy !== 'public' ? `<span class="chip">${PRIV[x.privacy][0]}</span>` : ''}${(x.image || x.video) && x.text ? `<p>${esc(x.text)}</p>` : ''}${x.live ? `<a class="btn sm primary" href="#/live/${x.user_id}" style="margin-top:8px">${ICO.live}Tonton live</a>` : ''}</div></section>`;
  };
  $('#main').innerHTML = `<div class="feed" id="feed">
    <div class="ftabs">${[['foryou', 'Untukmu'], ['following', 'Mengikuti'], ['livers', 'Liver']].map(([k, t]) => `<button data-ft="${k}" class="${Feed.tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <button class="fnew" id="fnew" title="Buat status">${ICO.plus}</button>
    ${items.length ? items.map(item).join('') : `<section class="fitem fempty"><div class="fbg fanim"></div><div class="bubbles">${'<i></i>'.repeat(10)}</div>
      <div class="fecard"><div class="feico">${I3(Feed.tab === 'following' ? 'heartF' : Feed.tab === 'livers' ? 'video' : 'sparkle', Feed.tab === 'following' ? 'pink' : 'violet', 'big')}</div>
        <h2>${Feed.tab === 'following' ? 'Belum ada status dari yang kamu ikuti' : Feed.tab === 'livers' ? 'Liver belum membuat status' : 'Jadilah yang pertama!'}</h2>
        <p>${Feed.tab === 'following' ? 'Ikuti liver dan host favoritmu, status mereka akan muncul di sini.' : 'Bagikan momenmu lewat teks, foto atau video. Teman dan liver bisa melihat dan menyukainya.'}</p>
        <div class="feacts"><button class="btn primary" id="fnew2">${ICO.plus} Buat status</button><a class="btn ghost" href="#/home">${ICO.video} Lihat liver</a></div>
        <div class="fesug" id="fesug"></div></div></section>`}</div>`;
  const feed = $('#feed');
  $$('[data-ft]').forEach((b) => (b.onclick = () => VIEWS.status(b.dataset.ft)));
  const compose = () => StatusComposer.open('text', () => VIEWS.status(Feed.tab));
  $('#fnew').onclick = compose; const f2 = $('#fnew2'); if (f2) f2.onclick = compose;
  if ($('#fesug')) api('/channels').then(({ channels }) => { const hs = channels.filter((c) => c.free).slice(0, 6); const box = $('#fesug'); if (!box || !hs.length) return;
    box.innerHTML = `<div class="small" style="opacity:.9;margin-bottom:8px">Sambil menunggu, tonton Host Hiburan gratis:</div><div class="fesrow">${hs.map((c) => `<a href="#/${c.rb ? 'rb' : 'channel'}/${c.id}">${avatar({ ...c, role: 'channel' })}<span>${esc(c.name.split(' ')[0])}</span></a>`).join('')}</div>`; }).catch(() => {});
  $$('[data-like]', feed).forEach((b) => (b.onclick = async () => { try { const r = await api(`/statuses/${b.dataset.like}/like`, { body: {} }); b.classList.toggle('on', r.liked); b.innerHTML = (r.liked ? ICO.heartF : ICO.heart) + `<small>${r.likes || ''}</small>`; } catch (e) { toast(e.message, 'err'); } }));
  $$('[data-del]', feed).forEach((b) => (b.onclick = async () => { if (await confirmBox('Hapus status ini?')) { await api('/statuses/' + b.dataset.del, { method: 'DELETE' }); VIEWS.status(Feed.tab); } }));
  $$('[data-share]', feed).forEach((b) => (b.onclick = async () => {
    const url = (API() || location.origin) + '/'; const text = 'Yuk gabung di JVC: live, video call & video hiburan gratis!';
    try { if (navigator.share) await navigator.share({ title: 'JVC', text, url }); else { await navigator.clipboard.writeText(text + ' ' + url); toast('Link disalin', 'ok'); } } catch {}
  }));
  $$('[data-mute]', feed).forEach((b) => (b.onclick = () => { Feed.muted = !Feed.muted; $$('[data-mute]', feed).forEach((x) => (x.innerHTML = Feed.muted ? ICO.mute : ICO.sound)); if (Feed.cur) Feed.cur.muted = Feed.muted; }));
  // putar video saat item terlihat
  const playSv = (sec) => {
    const v = $('video', sec);
    if (Feed.cur && Feed.cur !== v) Feed.cur.pause();
    Feed.cur = v; v.muted = Feed.muted;
    if (!v.src) { v.preload = 'auto'; v.src = statusMediaUrl(sec.dataset.sv); }
    v.play().catch(() => { v.muted = true; v.play().catch(() => {}); });
    v.onclick = () => (v.paused ? v.play() : v.pause());
  };
  const play = (sec) => {
    const id = +sec.dataset.clip, v = $('video', sec);
    if (Feed.cur && Feed.cur !== v) Feed.cur.pause();
    Feed.cur = v; v.muted = Feed.muted;
    S.socket.emit('rec:start', { clipId: id }, (r) => {
      if (Feed.cur !== v) return;
      if (r?.error) return toast(r.error, 'err');
      Feed.playing = id;
      v.preload = 'auto'; v.src = API() + r.url;
      v.onloadedmetadata = () => { v.currentTime = r.start_s || 0; v.play().catch(() => { v.muted = true; v.play().catch(() => {}); }); };
      v.ontimeupdate = () => { if (v.currentTime >= r.end_s) v.currentTime = r.start_s || 0; };
      v.onclick = () => (v.paused ? v.play() : v.pause());
    });
  };
  Feed.obs = new IntersectionObserver((ents) => ents.forEach((e) => {
    if (e.isIntersecting && e.intersectionRatio > 0.6 && e.target.dataset.sv) playSv(e.target);
    else if (e.isIntersecting && e.intersectionRatio > 0.6 && e.target.dataset.clip) play(e.target);
    else if (!e.isIntersecting || e.intersectionRatio < 0.3) { const v = $('video', e.target); if (v && v === Feed.cur) { v.pause(); Feed.cur = null; } }
  }), { root: feed, threshold: [0.3, 0.6] });
  $$('.fitem', feed).forEach((x) => Feed.obs.observe(x));
};
VIEWS.recs = async () => {
  const { clips } = await api('/clips');
  $('#main').innerHTML = `<h1>🎬 Rekaman &amp; Cuplikan</h1><p class="muted">Bukan siaran langsung. ${S.me.role === 'visitor' ? `Gratis ${S.cfg.rec_free_minutes} menit/hari, lalu token per menit sesuai tarif di tiap video.` : ''}</p>
    ${clips.length ? `<div class="lgrid">${clips.map((c) => `<a class="lcard" href="#/rec/${c.id}">${clipInner(c)}</a>`).join('')}</div>` : '<div class="card empty">Belum ada rekaman.</div>'}`;
};
VIEWS.people = async (g = '') => {
  const { people } = await api('/people' + (g ? '?gender=' + g : ''));
  const nearHtml = S.me.role === 'visitor' || S.me.role === 'liver' ? await nearbyBlock(S.me.role === 'liver' ? 'liver' : 'visitor') : '';
  $('#main').innerHTML = `<h1>Cari Teman 💞</h1><p class="muted">Temukan teman cowok atau cewek dan mulai ngobrol.</p>${nearHtml}
    <div class="tabs"><button data-g="" class="${!g ? 'on' : ''}">Semua</button><button data-g="P" class="${g === 'P' ? 'on' : ''}">👩 Cewek</button><button data-g="L" class="${g === 'L' ? 'on' : ''}">👨 Cowok</button></div>
    ${people.length ? `<div class="grid g2 stack">${people.map((p) => `<a class="card row" href="#/user/${p.id}">${avatar(p)}<div style="flex:1;min-width:0"><div style="font-weight:700">${esc(p.name)} ${p.online ? '<span class="dot on"></span>' : ''}</div>
      <div class="small muted">${genderName[p.gender]}${p.city ? ' · ' + esc(p.city) : ''}</div><div class="small muted" style="white-space:nowrap;overflow:hidden;text-overflow:ellipsis">${esc(p.bio)}</div></div><span class="btn sm primary">Chat</span></a>`).join('')}</div>`
      : '<div class="card empty"><div class="big">🔍</div>Belum ada pengguna.</div>'}`;
  $$('.tabs button').forEach((b) => (b.onclick = () => (location.hash = '#/people' + (b.dataset.g ? '/' + b.dataset.g : ''))));
  bindGeoButtons();
};
VIEWS.user = async (id) => {
  const { user: u } = await api('/users/' + id);
  if (u.role === 'channel') { location.hash = '#/channel/' + u.id; return; }
  const isLiver = u.role === 'liver';
  $('#main').innerHTML = `<div class="card" style="text-align:center;max-width:520px;margin:0 auto">
    ${avatar(u, 'lg').replace('class="avatar lg"', 'class="avatar lg" style="margin:0 auto 12px"')}
    <h2 style="margin-bottom:4px">${esc(u.name)}</h2>
    <div class="row" style="justify-content:center;gap:8px;margin-bottom:10px"><span class="chip">${roleName[u.role]}</span>${u.online ? '<span class="chip on">● Online</span>' : '<span class="chip">Offline</span>'}${u.live ? '<span class="chip live">● LIVE</span>' : ''}</div>
    <p class="muted">${esc(u.bio || 'Belum ada bio.')}</p><p class="small muted">${genderName[u.gender]}${u.city ? ' · ' + esc(u.city) : ''}</p>
    ${isLiver ? `<div class="grid g2" style="margin:16px 0"><div class="stat"><div class="k">Nonton live</div><div class="v">🪙 ${u.live_rate}<span class="small muted">/mnt</span></div></div><div class="stat"><div class="k">Video call</div><div class="v">🪙 ${u.call_rate}<span class="small muted">/mnt</span></div></div></div>` : ''}
    <div class="col">
      ${u.live ? `<a class="btn primary block" href="#/live/${u.id}">🔴 Tonton Live</a>` : ''}
      ${isLiver && S.me.role === 'visitor' ? `<button class="btn ${u.live ? '' : 'primary'} block" id="callBtn" ${!u.online || u.busy || u.live ? 'disabled' : ''}>📹 Video Call${!u.online ? ' (offline)' : u.busy ? ' (sibuk)' : ''}</button>` : ''}
      ${isLiver && S.me.role === 'visitor' ? `<button class="btn block" data-fav="${u.id}">${u.following ? '❤️ Mengikuti' : '🤍 Ikuti'}</button>` : ''}
      <a class="btn block" href="#/chat/${u.id}">💬 Kirim Pesan</a>
      ${isLiver ? `<p class="small muted" style="margin:4px 0 0">${u.followers} pengikut</p>` : ''}</div></div>`;
  const cb = $('#callBtn'); if (cb) cb.onclick = () => Call.start(u);
};

// chat
VIEWS.chats = async () => {
  const { chats } = await api('/chats');
  S.unread = chats.reduce((a, c) => a + c.unread, 0);
  $('#main').innerHTML = `<div class="row between"><h1>Chat</h1>${S.me.role !== 'admin' ? '<button class="btn sm primary" onclick="supportChat()">🛟 Chat Headadmin</button>' : ''}</div>${chats.length ? `<div class="card list" style="padding:6px">${chats.map((c) => `<a class="li" href="#/chat/${c.user.id}">${avatar(c.user)}
    <div class="meta"><div class="t">${esc(c.user.name)} ${c.user.online ? '<span class="dot on"></span>' : ''} <span class="small muted">· ${roleName[c.user.role]}</span></div><div class="s">${c.last.from_id === S.me.id ? 'Kamu: ' : ''}${esc(c.last.body)}</div></div>
    <div style="text-align:right"><div class="small muted">${fmtClock(c.last.created_at)}</div>${c.unread ? `<span class="badge">${c.unread}</span>` : ''}</div></a>`).join('')}</div>`
    : `<div class="card empty"><div class="big">💬</div>Belum ada percakapan.<br><a class="btn primary sm" style="margin-top:12px" href="#/${S.me.role === 'visitor' ? 'people' : 'home'}">Cari teman</a></div>`}`;
};
VIEWS.chat = async (id) => {
  id = +id; S.chatWith = id;
  const [{ user: u }, { messages }] = await Promise.all([api('/users/' + id).catch(() => ({ user: { id, name: 'Headadmin', role: 'admin' } })), api('/chats/' + id)]);
  S.unread = Math.max(0, S.unread - messages.filter((m) => m.to_id === S.me.id && !m.read).length);
  $('#main').innerHTML = `<div class="chatwin"><div class="chathead"><a href="#/chats" class="btn sm ghost">←</a>${avatar(u, 'sm')}
    <div style="flex:1"><div style="font-weight:700">${esc(u.name)}</div><div class="small muted">${u.online ? 'Online' : roleName[u.role] || ''} <span id="typing" class="hidden">· mengetik...</span></div></div>
    ${u.role === 'liver' && S.me.role === 'visitor' ? `<button class="btn sm primary" id="vc">📹</button>` : ''}</div>
    <div class="msgs" id="msgs"></div>
    <form class="composer" id="cf"><input class="input" id="ci" placeholder="Tulis pesan..." autocomplete="off" maxlength="1000"><button class="btn primary">➤</button></form></div>`;
  messages.forEach(appendMsg);
  const vc = $('#vc'); if (vc) vc.onclick = () => Call.start(u);
  $('#ci').oninput = () => S.socket.emit('dm:typing', { to: id });
  $('#cf').onsubmit = (e) => {
    e.preventDefault(); const body = $('#ci').value.trim(); if (!body) return;
    S.socket.emit('dm:send', { to: id, body }, (r) => { if (r?.error) toast(r.error, 'err'); });
    $('#ci').value = '';
  };
  if (!isTouch()) $('#ci').focus();
};
document.addEventListener('click', async (e) => {
  const b = e.target.closest('[data-fav]'); if (!b) return;
  e.preventDefault(); e.stopPropagation();
  try { const r = await api('/follow/' + b.dataset.fav, { body: {} }); b.textContent = b.classList.contains('fav') ? (r.following ? '❤️' : '🤍') : (r.following ? '❤️ Mengikuti' : '🤍 Ikuti'); toast(r.following ? 'Kamu mengikuti liver ini. Kamu akan diberi tahu saat dia live 🔔' : 'Berhenti mengikuti', 'ok'); } catch (err) { toast(err.message, 'err'); }
}, true);
window.supportChat = async () => { try { const { admin } = await api('/support'); location.hash = '#/chat/' + admin.id; } catch (e) { toast(e.message, 'err'); } };
const isTouch = () => matchMedia('(pointer:coarse)').matches;
function appendMsg(m) {
  const box = $('#msgs'); if (!box) return;
  const d = document.createElement('div'); d.className = 'msg ' + (m.from_id === S.me.id ? 'mine' : 'theirs');
  d.innerHTML = `${esc(m.body)}<div class="tm">${fmtClock(m.created_at)}</div>`;
  box.appendChild(d); box.scrollTop = box.scrollHeight;
}

// wallet (pengunjung)
VIEWS.wallet = async () => {
  const c = S.cfg = await api('/config');
  const [{ orders }, { ledger }] = await Promise.all([api('/orders'), api('/ledger')]);
  let tokens = c.packages[1] || c.packages[0] || 10, method = 'transfer';
  $('#main').innerHTML = `<h1>Token 🪙</h1>
    <div class="grid g2 stack"><div class="banner"><div style="position:relative;z-index:1"><div class="small" style="opacity:.9;font-weight:700">Saldo token</div><div style="font-size:40px;font-weight:800" class="tokbig">${fmtNum(S.me.tokens)}</div>
      ${S.me.bonus_tokens ? `<div class="small" style="opacity:.9">termasuk 🎁 ${fmtNum(S.me.bonus_tokens)} token bonus (dipakai lebih dulu)</div>` : ''}<div class="small freebig" style="opacity:.9">🎁 Sisa gratis hari ini: ${S.me.free_left} menit</div></div></div>
      <div class="card"><div class="k muted small">Harga</div><div style="font-size:26px;font-weight:800">${rp(c.token_price)} <span class="small muted">/ token</span></div><div class="small muted" style="margin-top:6px">Token dipakai per menit untuk nonton live & video call. Pembayaran dikonfirmasi Headadmin.</div></div></div>
    <div class="section"><h2>Beli token</h2></div>
    ${c.first_topup_bonus > 0 && !orders.some((o) => o.status === 'approved') ? `<div class="card promo"><b>🎁 Bonus ${c.first_topup_bonus}% untuk pembelian pertamamu!</b><div class="small">Beli 🪙 100 token, dapat tambahan 🪙 ${Math.floor(100 * c.first_topup_bonus / 100)} token gratis.</div></div>` : ''}
    <div class="card"><div class="grid g4" id="pkgs">${c.packages.map((p) => `<div class="pkg ${p === tokens ? 'on' : ''}" data-t="${p}"><b>🪙 ${fmtNum(p)}</b><span class="small muted">${rp(p * c.token_price)}</span></div>`).join('')}</div>
      <div class="field" style="margin-top:14px"><label>Atau jumlah lain (min ${c.min_custom})</label><input class="input" id="custom" type="number" min="${c.min_custom}" placeholder="Jumlah token"></div>
      <div class="field"><label>Metode pembayaran</label><div class="seg" id="method"><button type="button" class="on" data-v="transfer">🏦 Transfer Bank</button><button type="button" data-v="qris">📱 QRIS</button></div></div>
      <div class="row between" style="margin:16px 0"><span class="muted">Total bayar</span><span style="font-size:24px;font-weight:800" id="total"></span></div>
      <button class="btn primary block" id="order">Pesan token</button>
      <button class="btn ghost block" style="margin-top:10px" onclick="supportChat()">💬 Tanya / pesan langsung ke Headadmin</button></div>
    <div class="section"><h2>Riwayat pesanan</h2></div>
    <div class="card tblwrap">${orders.length ? `<table class="tbl"><tr><th>#</th><th>Token</th><th>Total</th><th>Status</th><th></th></tr>${orders.map((o) => `<tr><td>${o.id}<div class="small muted">${fmtTime(o.created_at)}</div></td><td>🪙 ${fmtNum(o.tokens)}</td><td>${rp(o.amount)}<div class="small muted">${o.method.toUpperCase()}</div></td>
      <td><span class="status ${o.status}">${{ pending: 'Menunggu', approved: 'Berhasil', rejected: 'Ditolak' }[o.status]}</span>${o.note ? `<div class="small muted">${esc(o.note)}</div>` : ''}</td>
      <td>${o.status === 'pending' ? `<button class="btn sm" data-pay="${o.id}" data-amt="${o.amount}" data-m="${o.method}">${o.has_proof ? 'Lihat' : 'Bayar / Upload'}</button>` : ''}</td></tr>`).join('')}</table>` : '<div class="empty">Belum ada pesanan.</div>'}</div>
    <div class="section"><h2>Mutasi token</h2></div>
    <div class="card list">${ledger.length ? ledger.map((l) => `<div class="li" style="cursor:default"><div class="meta"><div class="t">${esc(l.note || l.kind)}</div><div class="s">${fmtTime(l.created_at)}</div></div><b style="color:${l.amount > 0 ? 'var(--green)' : 'var(--text)'}">${l.amount > 0 ? '+' : ''}${fmtNum(l.amount)}</b></div>`).join('') : '<div class="empty">Belum ada mutasi.</div>'}</div>`;
  const upd = () => { const t = parseInt($('#custom').value) || tokens; $('#total').textContent = rp(t * c.token_price); };
  $$('.pkg').forEach((p) => (p.onclick = () => { $$('.pkg').forEach((x) => x.classList.remove('on')); p.classList.add('on'); tokens = +p.dataset.t; $('#custom').value = ''; upd(); }));
  $('#custom').oninput = () => { $$('.pkg').forEach((x) => x.classList.remove('on')); upd(); };
  $$('#method button').forEach((b) => (b.onclick = () => { $$('#method button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); method = b.dataset.v; }));
  upd();
  $('#order').onclick = async () => {
    const t = parseInt($('#custom').value) || tokens;
    try { const { order } = await api('/orders', { body: { tokens: t, method } }); payModal(order.id, order.amount, method); } catch (e) { toast(e.message, 'err'); }
  };
  $$('[data-pay]').forEach((b) => (b.onclick = () => payModal(+b.dataset.pay, +b.dataset.amt, b.dataset.m)));
};
function payModal(id, amount, method) {
  const c = S.cfg;
  modal(`<h2>Pembayaran #${id}</h2><p class="muted small">Transfer tepat sejumlah:</p><div style="font-size:30px;font-weight:800" class="grad-text">${rp(amount)}</div>
    ${method === 'qris' ? (c.qris_image ? `<p class="muted small">Scan QRIS berikut:</p><div class="qris"><img src="${esc(c.qris_image)}" alt="QRIS"></div>` : '<p class="muted">QRIS belum diatur oleh Headadmin. Silakan pakai transfer bank.</p>') : ''}
    <div class="card" style="margin:14px 0;background:var(--bg2)"><div class="small muted">Bank</div><b>${esc(c.bank_name)}</b>
      <div class="small muted" style="margin-top:8px">No rekening</div><b class="copy" id="acc">${esc(c.bank_account)}</b> <span class="small muted">(ketuk untuk salin)</span>
      <div class="small muted" style="margin-top:8px">Atas nama</div><b>${esc(c.bank_holder)}</b></div>
    <label>Upload bukti transfer</label><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,.jpg,.jpeg,.png,.webp,.gif,.heic" id="proof" class="input">
    <div class="col" style="margin-top:16px"><button class="btn primary block" id="send">Kirim bukti</button>
    ${c.admin_wa ? `<a class="btn block" target="_blank" href="https://wa.me/${esc(c.admin_wa.replace(/\D/g, ''))}?text=${encodeURIComponent(`Halo Headadmin, saya sudah transfer ${rp(amount)} untuk pesanan token #${id} (akun: ${S.me.email || S.me.phone}).`)}">💬 Konfirmasi via WhatsApp</a>` : ''}
    <button class="btn block" onclick="supportChat()">🛟 Chat Headadmin di aplikasi</button>
    <button class="btn ghost block" data-close>Nanti saja</button></div>`, (el, close) => {
    $('#acc', el).onclick = () => { navigator.clipboard?.writeText(c.bank_account); toast('Nomor rekening disalin', 'ok'); };
    $('[data-close]', el).onclick = close;
    $('#send', el).onclick = async () => {
      const f = $('#proof', el).files[0]; if (!f) return toast('Pilih foto bukti transfer dulu', 'err');
      try { const proof = await readImage(f, 1400, 0.8); await api(`/orders/${id}/proof`, { method: 'PUT', body: { proof } }); toast('Bukti terkirim. Token masuk setelah dikonfirmasi Headadmin.', 'ok'); close(); render(true); } catch (e) { toast(e.message, 'err'); }
    };
  });
}
function refreshMeBits() {
  const t = $('.tokbig'); if (t) t.textContent = fmtNum(S.me.tokens);
  const f = $('.freebig'); if (f) f.textContent = `🎁 Sisa gratis hari ini: ${S.me.free_left} menit`;
  const e = $('#earnVal'); if (e) e.textContent = fmtNum(S.me.earnings);
}

// profile
VIEWS.profile = async () => {
  const u = S.me; let av = u.avatar;
  const lvl = u.level || 1, need = (n) => 5 * (n - 1) * (n - 1), xp = u.xp || 0;
  $('#main').innerHTML = `<h1>Profil</h1>${u.role !== 'admin' ? `<div class="banner" style="margin-bottom:14px"><div style="position:relative;z-index:1"><div class="row between"><b style="font-size:18px">${lvBadge(u)} Level ${lvl}</b>${u.role === 'visitor' ? tierBadge(u.tier) : ''}</div>
    <div class="xpbar"><i style="width:${Math.min(100, ((xp - need(lvl)) / Math.max(1, need(lvl + 1) - need(lvl))) * 100)}%"></i></div>
    <div class="small" style="opacity:.92">${fmtNum(xp)} XP · ${fmtNum(Math.max(0, need(lvl + 1) - xp))} XP lagi ke Level ${lvl + 1}. ${u.role === 'liver' ? 'XP naik dari token & gift yang kamu terima.' : 'XP naik setiap kamu menonton, video call & kirim gift.'}</div></div></div>` : ''}
    <div class="grid g2 stack"><div class="card"><form id="pf">
    <div class="row" style="margin-bottom:16px"><div id="avp">${avatar(u, 'lg')}</div><div><label class="btn sm" style="margin:0">📷 Ganti foto<input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,.jpg,.jpeg,.png,.webp,.gif,.heic" id="avf" hidden></label><div class="small muted" style="margin-top:6px">${roleName[u.role]} · ${esc(u.email || '+' + u.phone)}</div></div></div>
    <div class="field"><label>Nama</label><input class="input" name="name" value="${esc(u.name)}" maxlength="40"></div>
    <div class="grid g2"><div class="field"><label>Gender</label><select name="gender"><option value="">-</option><option value="L" ${u.gender === 'L' ? 'selected' : ''}>Cowok</option><option value="P" ${u.gender === 'P' ? 'selected' : ''}>Cewek</option></select></div>
    <div class="field"><label>Kota</label><input class="input" name="city" value="${esc(u.city)}" maxlength="40"></div></div>
    <div class="field"><label>Bio</label><textarea name="bio" maxlength="300">${esc(u.bio)}</textarea></div>
    ${u.role === 'liver' ? `<div class="grid g2"><div class="field"><label>Tarif live (token/menit)</label><input class="input" type="number" min="1" max="${S.cfg.max_rate}" name="live_rate" value="${u.live_rate}"></div>
      <div class="field"><label>Tarif video call (token/menit)</label><input class="input" type="number" min="1" max="${S.cfg.max_rate}" name="call_rate" value="${u.call_rate}"></div></div>
      <div class="card" style="background:var(--bg2);margin-bottom:14px"><h3>🏦 Rekening / e-wallet pencairan</h3><p class="small muted" style="margin-top:-4px">Token pendapatanmu ditukar ke Rupiah dan ditransfer Headadmin ke sini.</p>
        <div class="field"><div class="seg" id="pom"><button type="button" data-v="bank" class="${u.payout.method !== 'ewallet' ? 'on' : ''}">🏦 Bank</button><button type="button" data-v="ewallet" class="${u.payout.method === 'ewallet' ? 'on' : ''}">📱 E-wallet</button></div></div>
        <div class="field"><label id="pol">${u.payout.method === 'ewallet' ? 'E-wallet' : 'Bank'}</label><select id="pop"></select></div>
        <div class="field"><label>Nomor rekening / nomor HP e-wallet</label><input class="input" id="pon" inputmode="numeric" value="${esc(u.payout.number)}" placeholder="contoh: 1234567890 / 0812xxxx"></div>
        <div class="field" style="margin:0"><label>Nama pemilik (sesuai rekening)</label><input class="input" id="poa" value="${esc(u.payout.name)}" placeholder="Nama lengkap"></div></div>` : ''}
    <div class="field"><label>Password baru (opsional)</label><input class="input" type="password" name="new_password" minlength="6" autocomplete="new-password"></div>
    <button class="btn primary block">Simpan</button></form></div>
    <div class="col">${u.role !== 'admin' && S.cfg?.referral_bonus > 0 ? `<div class="card promo"><h3>🤝 Ajak teman, dapat token</h3>
      <p class="small" style="margin-top:-4px">Kamu dan temanmu masing-masing dapat <b>🪙 ${S.cfg.referral_bonus} token</b> setelah temanmu membeli token pertama kali.${u.role === 'liver' ? ' Untuk liver, bonus masuk ke pendapatan.' : ''}</p>
      <div class="row" style="gap:8px"><input class="input" id="reflink" readonly value="${esc((API() || location.origin) + '/?ref=' + u.id + '#/register')}"><button class="btn primary" id="refshare">Bagikan</button></div></div>` : ''}
      ${u.role !== 'admin' ? `<div class="card"><h3>📍 Lokasi</h3>
      <p class="small muted" style="margin-top:-4px">${u.location?.set ? `Daerahmu: <b>${esc([u.location.district, u.location.city, u.location.province].filter(Boolean).join(', ') || 'terdeteksi')}</b>${u.location.src === 'ip' ? ' (perkiraan dari jaringan)' : ''}` : 'Lokasi belum aktif.'}
      Orang lain hanya melihat jarak kira-kira (± km), atau nama kecamatan/kota/provinsi bila jauh. Titik lokasimu tidak pernah ditampilkan.</p>
      <label class="check"><input type="checkbox" id="lochide" ${u.location?.hidden ? 'checked' : ''}> Sembunyikan lokasi saya</label>
      <button class="btn block" data-geo style="margin-top:8px">📍 Perbarui lokasi</button></div>` : ''}
      <div class="card"><h3>Akun</h3><p class="small muted">Terdaftar sejak ${new Date(u.created_at).toLocaleDateString('id-ID')}</p>
      ${deferredInstall ? '<button class="btn block" onclick="installApp()" style="margin-bottom:10px">📲 Instal Aplikasi</button>' : ''}
      ${u.role !== 'admin' ? '<button class="btn block" style="margin-bottom:10px" onclick="supportChat()">🛟 Chat Headadmin</button>' : ''}
      <button class="btn red block" id="lo">Keluar</button></div></div></div>`;
  bindGeoButtons();
  const rs = $('#refshare'); if (rs) rs.onclick = async () => { const url = $('#reflink').value, text = `Yuk gabung ${S.cfg.app_name || 'JVC'}! Nonton live & video call, dapat bonus token 🎁`;
    try { if (navigator.share) await navigator.share({ title: 'JVC', text, url }); else { await navigator.clipboard.writeText(url); toast('Link ajakan disalin ✓', 'ok'); } } catch {} };
  const lh = $('#lochide'); if (lh) lh.onchange = async () => { try { const r = await api('/me/location', { body: { hidden: lh.checked, only_if_empty: true } }); if (r.user) S.me = { ...S.me, ...r.user }; toast(lh.checked ? 'Lokasimu disembunyikan' : 'Lokasimu ditampilkan sebagai jarak kira-kira', 'ok'); } catch (e) { toast(e.message, 'err'); } };
  let poMethod = u.payout?.method === 'ewallet' ? 'ewallet' : 'bank';
  const fillProv = () => { const sel = $('#pop'); if (!sel) return; sel.innerHTML = PROVIDERS[poMethod].map((x) => `<option ${x === u.payout.provider ? 'selected' : ''}>${x}</option>`).join(''); $('#pol').textContent = poMethod === 'ewallet' ? 'E-wallet' : 'Bank'; };
  fillProv();
  $$('#pom button').forEach((b) => (b.onclick = () => { $$('#pom button').forEach((x) => x.classList.remove('on')); b.classList.add('on'); poMethod = b.dataset.v; fillProv(); }));
  $('#avf').onchange = async (e) => { const f = e.target.files[0]; if (!f) return; av = await readImage(f, 400); $('#avp').innerHTML = avatar({ ...u, avatar: av }, 'lg'); };
  $('#pf').onsubmit = async (e) => {
    e.preventDefault(); const b = Object.fromEntries(new FormData(e.target)); b.avatar = av;
    if (u.role === 'liver') b.payout = { method: poMethod, provider: $('#pop').value, number: $('#pon').value, name: $('#poa').value };
    try { S.me = (await api('/me', { method: 'PUT', body: b })).user; toast('Profil disimpan', 'ok'); render(); } catch (err) { toast(err.message, 'err'); }
  };
  $('#lo').onclick = async () => { await api('/logout', { body: {} }).catch(() => {}); logoutLocal(); render(); };
};

// ------------------------------------------------------------------ liver views
let audTimer;
VIEWS.studio = async () => {
  if (S.me.role !== 'liver') { location.hash = '#/home'; return; }
  const u = S.me;
  const sm = await api('/liver/summary').catch(() => ({ today: 0, week: 0, followers: 0, minutes_today: 0, recordings: 0 }));
  $('#main').innerHTML = `<h1>Studio 🎥</h1>
    <div class="banner" style="margin-bottom:14px"><div style="position:relative;z-index:1"><div class="small" style="font-weight:700;opacity:.9">Hai ${esc(u.name)} ✨</div>
      <h2 style="margin:6px 0">Hari ini: +${fmtNum(sm.today)} token</h2><div class="small" style="opacity:.92">7 hari: +${fmtNum(sm.week)} token · ${sm.minutes_today} menit ditonton hari ini · ${sm.followers} pengikut · ${sm.recordings} rekaman</div></div></div>
    <div class="grid g3"><div class="stat"><span class="i">💰</span><div class="k">Pendapatan (token)</div><div class="v" id="earnVal">${fmtNum(u.earnings)}</div></div>
      <div class="stat"><span class="i">🔴</span><div class="k">Tarif live (token/menit)</div><div class="row" style="gap:6px;margin-top:6px"><input class="input" type="number" min="1" max="${S.cfg.max_rate || 1000}" id="rLive" value="${u.live_rate}" style="max-width:110px"></div></div>
      <div class="stat"><span class="i">📹</span><div class="k">Tarif video call (token/menit)</div><div class="row" style="gap:6px;margin-top:6px"><input class="input" type="number" min="1" max="${S.cfg.max_rate || 1000}" id="rCall" value="${u.call_rate}" style="max-width:110px"></div></div>
      <div class="stat"><span class="i">📷</span><div class="k">Cam-to-cam saat live (token/menit, 0 = tutup)</div><div class="row" style="gap:6px;margin-top:6px"><input class="input" type="number" min="0" max="${S.cfg.max_rate || 1000}" id="rCam" value="${u.cam_rate || 0}" style="max-width:110px"><button class="btn sm primary" id="rSave">Simpan</button></div></div></div>
    <p class="small muted" style="margin:6px 0 0">Cam-to-cam: penonton membayar token tambahan untuk menyalakan kameranya. Kamu dan penonton itu saling melihat; penonton lain tidak bisa melihat kamera penonton tersebut. Kamu bisa menerima, menolak, atau menutupnya kapan saja.</p>
    <p class="small muted" style="margin:6px 0 0">1 menit = tarif di atas. Pengunjung bayar per menit dari token mereka; kamu dapat ${100 - S.cfg.commission}%.</p>
    <div class="section"><h2>Mulai live tertutup</h2></div>
    <div class="card"><p class="muted small">Hanya pengunjung yang punya token (atau menit gratis) yang bisa menonton. Kamu mendapat ${100 - S.cfg.commission}% dari token yang dibayar.</p>
      <div class="field"><label>Judul live</label><input class="input" id="lt" maxlength="80" placeholder="Contoh: Ngobrol santai malam minggu 🌙"></div>
      <label class="row" style="gap:10px;margin-bottom:14px;color:var(--text);cursor:pointer"><input type="checkbox" id="rec" checked style="width:20px;height:20px"> Simpan rekaman live (pengunjung bisa nonton ulang, kamu tetap dapat token)</label>
      <button class="btn primary block" id="go">🔴 Mulai Live</button></div>
    <div class="section"><h2>Video call</h2></div>
    <div class="card"><p class="muted small" style="margin:0">Biarkan aplikasi tetap terbuka saat online. Pengunjung bisa langsung menelepon kamu, dan kamu akan menerima notifikasi panggilan masuk di sini.</p></div>
    <div class="section"><h2>👥 Penonton aktif</h2><div class="tabs" style="margin:0"><button data-sc="online" class="on">Online sekarang</button><button data-sc="24h">Aktif 24 jam</button></div></div>
    <div class="card" id="aud"><div class="empty small">Memuat...</div></div>
    ${await nearbyBlock('liver')}
    ${await myRecsCard()}
    <div class="section"><h2>Bantuan</h2></div><button class="btn block" onclick="supportChat()">🛟 Chat Headadmin</button>`;
  bindMyRecs(); bindGeoButtons();
  $('#go').onclick = () => Live.host($('#lt').value, $('#rec').checked);
  $('#rSave').onclick = async () => {
    try { const r = await api('/me', { method: 'PUT', body: { live_rate: +$('#rLive').value, call_rate: +$('#rCall').value, cam_rate: +$('#rCam').value } }); if (r.user) S.me = r.user; toast('Tarif disimpan', 'ok'); } catch (e) { toast(e.message, 'err'); }
  };
  let scope = 'online';
  const loadAud = async () => {
    const box = $('#aud'); if (!box || S.route !== 'studio') return clearInterval(audTimer);
    const d = await api('/liver/audience?scope=' + scope).catch(() => null); if (!d) return;
    box.innerHTML = `<div class="grid g4" style="margin-bottom:12px">${['diamond', 'gold', 'silver', 'member'].map((t) => `<div class="stat" style="padding:12px"><div class="k">${TIERS[t][0]} ${TIERS[t][1]}</div><div class="v" style="font-size:22px">${d.counts[t]}</div></div>`).join('')}</div>
      <p class="small muted" style="margin-top:0">Diurutkan dari tier tertinggi. Tier dihitung dari saldo token pengunjung (saldo &amp; kontak tidak ditampilkan demi privasi).</p>
      ${d.users.length ? `<div class="list">${d.users.map((x) => `<div class="li">${avatar(x, 'sm')}<div class="meta"><div class="t">${esc(x.name)} ${tierBadge(x.tier)}</div>
        <div class="s">${x.online ? '<span class="dot on"></span> online' : 'aktif 24 jam'}${x.watching_me ? ' · 👀 sedang menonton live kamu' : x.watching ? ' · sedang menonton live lain' : ''}${x.city ? ' · ' + esc(x.city) : ''}</div></div>
        <a class="btn sm" href="#/chat/${x.id}">💬 Sapa</a></div>`).join('')}</div>` : '<div class="empty small">Belum ada pengunjung aktif.</div>'}`;
  };
  $$('[data-sc]').forEach((b) => (b.onclick = () => { $$('[data-sc]').forEach((x) => x.classList.toggle('on', x === b)); scope = b.dataset.sc; loadAud(); }));
  clearInterval(audTimer); loadAud(); audTimer = setInterval(loadAud, 15000);
};
VIEWS.earnings = async () => {
  const c = S.cfg = await api('/config');
  const [{ withdrawals }, { ledger }] = await Promise.all([api('/withdrawals'), api('/ledger')]);
  $('#main').innerHTML = `<h1>Pendapatan 💰</h1>
    <div class="grid g2 stack"><div class="banner"><div style="position:relative;z-index:1"><div class="small" style="opacity:.9;font-weight:700">Token bisa dicairkan</div><div style="font-size:40px;font-weight:800" id="earnVal">${fmtNum(S.me.earnings)}</div>
      <div class="small" style="opacity:.9">≈ ${rp(S.me.earnings * c.liver_payout_price)} (${rp(c.liver_payout_price)}/token)</div>${S.me.bonus_earnings ? `<div class="small" style="opacity:.9;margin-top:6px">⭐ Poin bonus: <b>${fmtNum(S.me.bonus_earnings)}</b> · dari penonton yang memakai token bonus. Tidak bisa dicairkan, tapi tetap dihitung untuk level &amp; peringkat.</div>` : ''}</div></div>
      <div class="card"><h3>💱 Tukar token ke Rupiah</h3><p class="small muted" style="margin-top:-4px">1 token = <b>${rp(c.liver_payout_price)}</b> · minimal ${c.min_withdraw} token. Headadmin mentransfer ke rekening/e-wallet kamu.</p>
      <div class="field"><label>Jumlah token</label><input class="input" id="wt" type="number" min="${c.min_withdraw}" value="${S.me.earnings}"></div>
      <div class="row between" style="margin-bottom:12px"><span class="muted">Kamu terima</span><b style="font-size:22px" id="wrp">${rp(S.me.earnings * c.liver_payout_price)}</b></div>
      <div class="card" style="background:var(--bg2);padding:12px;margin-bottom:12px">${S.me.payout.number ? `<div class="small muted">Dikirim ke</div><b>${esc(S.me.bank_info)}</b>` : '<b style="color:var(--amber)">Belum ada rekening / e-wallet.</b>'} <a href="#/profile" class="small grad-text" style="font-weight:800;display:block;margin-top:4px">${S.me.payout.number ? 'Ubah' : 'Tambahkan'} di Profil →</a></div>
      <button class="btn primary block" id="wd" ${S.me.payout.number ? '' : 'disabled'}>Ajukan pencairan</button></div></div>
    <div class="section"><h2>Riwayat pencairan</h2></div>
    <div class="card tblwrap">${withdrawals.length ? `<table class="tbl"><tr><th>Tanggal</th><th>Token</th><th>Rupiah</th><th>Status</th></tr>${withdrawals.map((w) => `<tr><td>${fmtTime(w.created_at)}</td><td>${fmtNum(w.tokens)}</td><td>${rp(w.amount)}</td><td><span class="status ${w.status}">${{ pending: 'Diproses', paid: 'Dibayar', rejected: 'Ditolak' }[w.status]}</span></td></tr>`).join('')}</table>` : '<div class="empty">Belum ada pencairan.</div>'}</div>
    <div class="section"><h2>Mutasi</h2></div>
    <div class="card list">${ledger.length ? ledger.map((l) => `<div class="li" style="cursor:default"><div class="meta"><div class="t">${esc(l.note || l.kind)}</div><div class="s">${fmtTime(l.created_at)}</div></div><b style="color:${l.amount > 0 ? 'var(--green)' : 'var(--text)'}">${l.amount > 0 ? '+' : ''}${fmtNum(l.amount)}</b></div>`).join('') : '<div class="empty">Belum ada mutasi.</div>'}</div>`;
  $('#wt').oninput = () => ($('#wrp').textContent = rp((parseInt($('#wt').value) || 0) * c.liver_payout_price));
  $('#wd').onclick = async () => {
    try { S.me = (await api('/withdrawals', { body: { tokens: +$('#wt').value } })).user; toast('Pencairan diajukan ke Headadmin', 'ok'); render(); } catch (e) { toast(e.message, 'err'); }
  };
};

// ------------------------------------------------------------------ WebRTC core
async function getMedia() {
  try {
    const st = await navigator.mediaDevices.getUserMedia({
      video: { facingMode: 'user', width: { ideal: 1280 }, height: { ideal: 720 }, frameRate: { ideal: 30, max: 30 } },
      audio: { echoCancellation: true, noiseSuppression: true, autoGainControl: true, channelCount: 1, sampleRate: 48000 } });
    st.getVideoTracks().forEach((t) => { try { t.contentHint = 'motion'; } catch {} });
    st.getAudioTracks().forEach((t) => { try { t.contentHint = 'speech'; } catch {} });
    return st;
  } catch (e) { toast('Izinkan akses kamera & mikrofon untuk melanjutkan', 'err'); throw e; }
}
const RTC = {
  peers: new Map(), localStream: null, onRemote: null,
  create(sid, { send }) {
    this.close(sid);
    const pc = new RTCPeerConnection({ iceServers: S.cfg.ice });
    this.peers.set(sid, pc);
    if (send && this.localStream) this.localStream.getTracks().forEach((t) => pc.addTrack(t, this.localStream));
    else if (send !== 'answer') { pc.addTransceiver('video', { direction: 'recvonly' }); pc.addTransceiver('audio', { direction: 'recvonly' }); }
    pc.onicecandidate = (e) => e.candidate && S.socket.emit('rtc:signal', { to: sid, data: { ice: e.candidate } });
    pc.ontrack = (e) => {
      // buffer kecil supaya suara & gambar mulus tanpa jeda panjang
      try { if ('jitterBufferTarget' in e.receiver) e.receiver.jitterBufferTarget = e.track.kind === 'audio' ? 80 : 120; } catch {}
      this.onRemote && this.onRemote(e.streams[0] || new MediaStream([e.track]), sid);
    };
    pc.onconnectionstatechange = () => {
      const st = pc.connectionState;
      clearTimeout(pc._dc);
      if (st === 'connected') { pc._retries = 0; this.tune(); }
      // sambung ulang otomatis (hanya sisi yang membuat offer) bila jaringan putus sebentar
      if (pc._offerer && (st === 'failed' || st === 'disconnected')) {
        pc._dc = setTimeout(() => {
          if (this.peers.get(sid) !== pc || pc.connectionState === 'connected') return;
          const n = (pc._retries || 0) + 1;
          if (n > 4) return toast('Koneksi video terputus. Cek jaringan internet.', 'err');
          this.offer(sid, true).then(() => { const np = this.peers.get(sid); if (np) np._retries = n; }).catch(() => {});
        }, st === 'failed' ? 300 : 2500);
      }
    };
    return pc;
  },
  // Atur bitrate pengirim: suara diprioritaskan, video dibagi rata sesuai jumlah penonton (upload liver terbatas)
  tune() {
    const senders = [...this.peers.values()].filter((p) => p._offerer || this.localStream).map((p) => p.getSenders()).flat();
    const n = Math.max(1, [...this.peers.values()].length);
    const vBit = Math.round(Math.max(250e3, Math.min(1.6e6, 3.2e6 / n)));
    for (const sd of senders) {
      if (!sd.track) continue;
      try {
        const prm = sd.getParameters(); if (!prm.encodings || !prm.encodings.length) prm.encodings = [{}];
        if (sd.track.kind === 'audio') { prm.encodings[0].maxBitrate = 96000; prm.encodings[0].priority = 'high'; prm.encodings[0].networkPriority = 'high'; }
        else { prm.encodings[0].maxBitrate = vBit; prm.encodings[0].maxFramerate = 30; prm.encodings[0].priority = 'medium'; prm.degradationPreference = 'balanced'; }
        sd.setParameters(prm).catch(() => {});
      } catch {}
    }
  },
  async offer(sid, send = true) {
    const pc = this.create(sid, { send });
    pc._offerer = true;
    await pc.setLocalDescription(await pc.createOffer());
    S.socket.emit('rtc:signal', { to: sid, data: { sdp: pc.localDescription } });
  },
  async onSignal(from, data) {
    let pc = this.peers.get(from);
    if (data.sdp?.type === 'offer') {
      pc = this.create(from, { send: this.localStream ? true : 'answer' });
      await pc.setRemoteDescription(data.sdp);
      await pc.setLocalDescription(await pc.createAnswer());
      S.socket.emit('rtc:signal', { to: from, data: { sdp: pc.localDescription } });
      (pc._q || []).forEach((c) => pc.addIceCandidate(c).catch(() => {})); pc._q = [];
    } else if (data.sdp?.type === 'answer' && pc) {
      await pc.setRemoteDescription(data.sdp);
    } else if (data.ice) {
      if (pc && pc.remoteDescription) pc.addIceCandidate(data.ice).catch(() => {});
      else if (pc) (pc._q = pc._q || []).push(data.ice);
      else (this._early = this._early || []).push({ from, ice: data.ice });
    }
  },
  close(sid) { const pc = this.peers.get(sid); if (pc) { clearTimeout(pc._dc); pc.close(); this.peers.delete(sid); this.tune(); } },
  closeAll() { for (const sid of [...this.peers.keys()]) this.close(sid); this.localStream?.getTracks().forEach((t) => t.stop()); this.localStream = null; this.onRemote = null; },
};
function stageEl(html) {
  $('.stage')?.remove();
  const el = document.createElement('div'); el.className = 'stage'; el.innerHTML = html; document.body.appendChild(el); return el;
}
function mediaControls(stream) {
  return {
    mic(btn) { const t = stream.getAudioTracks()[0]; if (!t) return; t.enabled = !t.enabled; btn.classList.toggle('off', !t.enabled); btn.textContent = t.enabled ? '🎙️' : '🔇'; },
    cam(btn) { const t = stream.getVideoTracks()[0]; if (!t) return; t.enabled = !t.enabled; btn.classList.toggle('off', !t.enabled); },
    async flip(video) {
      const cur = stream.getVideoTracks()[0]; const mode = cur?.getSettings().facingMode === 'environment' ? 'user' : 'environment';
      try {
        const ns = await navigator.mediaDevices.getUserMedia({ video: { facingMode: mode } }); const nt = ns.getVideoTracks()[0];
        for (const pc of RTC.peers.values()) pc.getSenders().find((s) => s.track?.kind === 'video')?.replaceTrack(nt);
        stream.removeTrack(cur); cur.stop(); stream.addTrack(nt); video.srcObject = stream; video.classList.toggle('mirror', mode === 'user');
      } catch { toast('Tidak bisa ganti kamera', 'err'); }
    },
  };
}

// ------------------------------------------------------------------ Live
// Cloudflare Realtime SFU (WebRTC real-time, tanpa jeda): liver kirim sekali, penonton menarik dari SFU terdekat.
const emitAck = (ev, d) => new Promise((ok) => S.socket.emit(ev, d, (r) => ok(r || {})));
const waitIce = (pc, ms = 1500) => new Promise((ok) => {
  if (pc.iceGatheringState === 'complete') return ok();
  const t = setTimeout(ok, ms); pc.addEventListener('icegatheringstatechange', () => { if (pc.iceGatheringState === 'complete') { clearTimeout(t); ok(); } });
});
const SFU = {
  async publish(stream) {
    const old = RTC.peers.get('sfu'); if (old) { RTC.peers.delete('sfu'); old.close(); }
    const pc = new RTCPeerConnection({ iceServers: S.cfg.ice, bundlePolicy: 'max-bundle' });
    const trs = stream.getTracks().map((t) => pc.addTransceiver(t, { direction: 'sendonly', streams: [stream] }));
    RTC.peers.set('sfu', pc);
    await pc.setLocalDescription(await pc.createOffer()); await waitIce(pc);
    const r = await emitAck('sfu:publish', { sdp: pc.localDescription.sdp, tracks: trs.map((t) => ({ mid: t.mid, trackName: t.sender.track.kind })) });
    if (r.error) { RTC.peers.delete('sfu'); pc.close(); throw new Error(r.error); }
    await pc.setRemoteDescription({ type: 'answer', sdp: r.sdp });
    RTC.tune();
    pc.onconnectionstatechange = () => {
      clearTimeout(pc._dc);
      const st = pc.connectionState;
      if ((st === 'failed' || st === 'disconnected') && Live.hosting && RTC.peers.get('sfu') === pc)
        pc._dc = setTimeout(() => { if (Live.hosting && RTC.peers.get('sfu') === pc && pc.connectionState !== 'connected') SFU.publish(stream).catch(() => {}); }, st === 'failed' ? 1000 : 6000);
    };
    return pc;
  },
  async pull(liverId, tries = 0) {
    const old = RTC.peers.get('sfu'); if (old) { RTC.peers.delete('sfu'); old.close(); }
    const pc = new RTCPeerConnection({ iceServers: S.cfg.ice, bundlePolicy: 'max-bundle' });
    RTC.peers.set('sfu', pc);
    const ms = new MediaStream();
    pc.ontrack = (e) => {
      try { if ('jitterBufferTarget' in e.receiver) e.receiver.jitterBufferTarget = e.track.kind === 'audio' ? 60 : 100; } catch {}
      ms.addTrack(e.track); RTC.onRemote && RTC.onRemote(ms, 'sfu');
    };
    const r = await emitAck('sfu:pull', { liverId });
    if (r.error) throw new Error(r.error);
    await pc.setRemoteDescription({ type: 'offer', sdp: r.sdp });
    await pc.setLocalDescription(await pc.createAnswer()); await waitIce(pc);
    const a = await emitAck('sfu:answer', { liverId, sessionId: r.sessionId, sdp: pc.localDescription.sdp });
    if (a.error) throw new Error(a.error);
    pc.onconnectionstatechange = () => {
      if (!Live.active || Live.liverId !== liverId || RTC.peers.get('sfu') !== pc) return;
      clearTimeout(pc._dc);
      if (pc.connectionState === 'connected') tries = 0;
      if (pc.connectionState === 'failed' || pc.connectionState === 'disconnected') pc._dc = setTimeout(() => {
        if (!Live.active || RTC.peers.get('sfu') !== pc || pc.connectionState === 'connected') return;
        if (tries < 5) SFU.pull(liverId, tries + 1).catch(() => Live.meshFallback()); else Live.meshFallback();
      }, pc.connectionState === 'failed' ? 1000 : 5000);
    };
    return pc;
  },
};
// layar tetap menyala selama live / menonton (kamera tidak terputus karena HP tidur)
const Wake = {
  lock: null,
  async on() { this.want = true; try { if ('wakeLock' in navigator && !this.lock) { this.lock = await navigator.wakeLock.request('screen'); this.lock.addEventListener('release', () => (this.lock = null)); } } catch {} },
  off() { this.want = false; try { this.lock?.release(); } catch {} this.lock = null; },
};
document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible' && Wake.want) Wake.on(); });
const Live = {
  active: false, hosting: false, liverId: null, timer: null,
  // dipanggil saat koneksi ke server tersambung lagi
  async reconnected() {
    if (this.hosting) {
      const r = await emitAck('live:resume', {});
      if (r?.error) { // server dimulai ulang: lanjutkan live otomatis dengan judul yang sama
        const s2 = await emitAck('live:start', { title: this.title, chatOff: this.chatOff });
        if (s2?.error) { toast('Live terputus: ' + s2.error, 'err'); return this.stopHost(); }
        this.sys('Koneksi tersambung lagi, live dilanjutkan');
        if (S.cfg.sfu) SFU.publish(RTC.localStream).then(() => { this.sfu = true; }).catch(() => {});
        return;
      }
      const pc = RTC.peers.get('sfu');
      if (S.cfg.sfu && (!pc || pc.connectionState !== 'connected')) SFU.publish(RTC.localStream).then(() => { this.sfu = true; }).catch(() => {});
    } else if (this.active && this.liverId) {
      const id = this.liverId;
      for (let i = 0; i < 4; i++) {
        const r = await emitAck('live:join', { liverId: id, resume: true });
        if (!this.active || this.liverId !== id) return;
        if (!r?.error) { const pc = RTC.peers.get('sfu'); if (r.sfu && (!r.resumed || !pc || pc.connectionState !== 'connected')) SFU.pull(id).catch(() => this.meshFallback()); return; }
        if (r.needTokens) return this.kicked(r.error);
        await new Promise((ok) => setTimeout(ok, 4000)); // tunggu liver tersambung lagi
      }
      this.endedByHost();
    }
  },
  async host(title, record) {
    let stream; try { stream = await getMedia(); } catch { return; }
    this.title = title || 'Rekaman live'; this.rec = null;
    RTC.closeAll(); RTC.localStream = stream;
    S.socket.emit('live:start', { title }, (r) => {
      if (r?.error) { toast(r.error, 'err'); RTC.closeAll(); return; }
      this.hosting = true; this.liverId = S.me.id;
      if (record && window.MediaRecorder) {
        try {
          const mime = ['video/webm;codecs=vp8,opus', 'video/webm', 'video/mp4'].find((m) => MediaRecorder.isTypeSupported(m));
          const mr = new MediaRecorder(stream, { mimeType: mime, videoBitsPerSecond: 900000 });
          this.rec = { mr, chunks: [], t0: Date.now(), mime: mr.mimeType || mime };
          mr.ondataavailable = (e) => { if (!e.data.size || !this.rec) return; this.rec.chunks.push(e.data); this.rec.bytes = (this.rec.bytes || 0) + e.data.size;
            if (this.rec.bytes > 1.5e9 && mr.state === 'recording') { mr.stop(); this.sys('Rekaman mencapai batas ukuran dan disimpan sampai di sini. Live tetap berjalan.'); } };
          mr.start(5000);
        } catch (e) { console.warn('rekam gagal', e); this.rec = null; }
      }
      const st = stageEl(`<video autoplay playsinline muted class="mirror" id="lv"></video>
        <div class="top"><span class="chip live">● LIVE</span><span class="glass">👁 <span id="viewers">0</span></span><span class="glass" id="ltime">00:00</span><span style="flex:1"></span><span class="glass">💰 <span class="earnchip2">${fmtNum(S.me.earnings)}</span></span></div>
        <div class="bottom"><div class="livechat" id="lchat"></div><form class="row" id="lcf"><input class="input" id="lci" placeholder="Sapa penontonmu..." style="border-radius:99px;background:rgba(0,0,0,.4)"><button class="btn primary">➤</button></form>
        <div class="controls"><button class="btn round" id="mic">🎙️</button><button class="btn round" id="flip">🔄</button><button class="btn round" id="cam">📷</button><button class="btn round" id="chatt" title="Nyalakan / matikan komentar">💬</button><button class="btn round red" id="end">⏹</button></div></div>`);
      $('#chatt', st).onclick = () => S.socket.emit('live:chatmode', { off: !this.chatOff }, (r) => { if (r?.ok) { this.chatOff = r.off; toast(r.off ? 'Komentar penonton dimatikan' : 'Komentar penonton dinyalakan', 'ok'); } });
      this.chatOff = false;
      const v = $('#lv', st); v.srcObject = stream;
      const mc = mediaControls(stream);
      $('#mic', st).onclick = (e) => mc.mic(e.currentTarget); $('#cam', st).onclick = (e) => mc.cam(e.currentTarget); $('#flip', st).onclick = () => mc.flip(v);
      $('#end', st).onclick = async () => { if (await confirmBox('Akhiri live sekarang?')) this.stopHost(); };
      this.bindChat(st, S.me.id);
      this.sfu = false;
      if (S.cfg.sfu) SFU.publish(stream).then(() => { this.sfu = true; }).catch((e) => console.warn('SFU gagal, pakai mode langsung', e));
      Wake.on();
      const t0 = Date.now(); this.timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000), tl = $('#ltime'); if (tl) tl.textContent = `${s >= 3600 ? Math.floor(s / 3600) + ':' : ''}${String(Math.floor((s % 3600) / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; const e = $('.earnchip2'); if (e) e.textContent = fmtNum(S.me.earnings); }, 1000);
    });
  },
  async viewerJoined({ socketId, user, sfu, quiet }) { if (!this.hosting) return; if (sfu) { if (!quiet) this.sys(`${user.name} bergabung 👋`); return; } if (!quiet) this.sys(`${user.tier && TIERS[user.tier] && user.tier !== 'member' ? TIERS[user.tier][0] + ' ' + TIERS[user.tier][1] + ' · ' : ''}${user.name} bergabung 👋`); try { await RTC.offer(socketId, true); } catch (e) { console.error(e); } },
  viewerLeft({ socketId }) { RTC.close(socketId); },
  async stopHost() {
    S.socket.emit('live:stop'); this.hosting = false;
    const rec = this.rec; this.rec = null;
    let thumb = '';
    try { const v = $('#lv'); const c = document.createElement('canvas'); c.width = 320; c.height = 320 * (v.videoHeight / v.videoWidth || 1.33); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); thumb = c.toDataURL('image/jpeg', 0.7); } catch {}
    if (rec) await new Promise((ok) => { rec.mr.onstop = ok; try { rec.mr.stop(); } catch { ok(); } });
    this.cleanup(); toast('Live diakhiri'); render();
    if (rec && rec.chunks.length) {
      const blob = new Blob(rec.chunks, { type: rec.mime.split(';')[0] });
      const dur = (Date.now() - rec.t0) / 1000;
      if (dur < 5) return;
      const t = document.createElement('div'); t.className = 'toast'; t.style.position = 'fixed'; t.style.bottom = '90px'; t.style.left = '50%'; t.style.transform = 'translateX(-50%)'; t.style.zIndex = 300;
      document.body.appendChild(t);
      try {
        await uploadMedia(blob, { title: this.title, duration: dur, thumb }, (pct) => (t.textContent = `⏫ Menyimpan rekaman live... ${pct}%`));
        t.remove(); toast('Rekaman live tersimpan ✅', 'ok');
      } catch (e) { t.remove(); toast('Gagal menyimpan rekaman: ' + e.message, 'err'); }
    }
  },
  confirmLeaveStudio() { confirmBox('Kamu sedang live. Akhiri live dan pindah halaman?').then((y) => { if (y) this.stopHost(); else history.back(); }); },
  async watch(liverId) {
    RTC.closeAll(); this.liverId = liverId; this.active = true; Wake.on();
    const st = stageEl(`<div class="remote"><video autoplay playsinline id="rv"></video></div><div class="center" id="wait"><div><div class="ring"><div class="avatar lg">⏳</div></div><b>Menghubungkan ke live...</b></div></div>
      <div class="top"><a href="#/home" class="btn sm" style="background:rgba(0,0,0,.4)">✕</a><div id="lhost" class="row" style="gap:8px"></div><span style="flex:1"></span><span class="chip live">● LIVE</span><span class="glass">👁 <span id="viewers">0</span></span></div>
      <div class="bottom"><div class="glass" id="billinfo" style="display:inline-block;margin-bottom:8px"></div><div class="livechat" id="lchat"></div>
      <form class="row" id="lcf"><input class="input" id="lci" placeholder="Kirim komentar..." style="border-radius:99px;background:rgba(0,0,0,.4)"><button class="btn primary">➤</button><button type="button" class="btn" id="mute" style="background:rgba(0,0,0,.4)">🔊</button><button type="button" class="btn" id="love" style="background:rgba(255,45,135,.75)">❤️</button>${S.me.role === 'visitor' ? '<button type="button" class="btn giftbtn" id="gift">🎁</button>' : ''}</form></div>`);
    RTC.onRemote = (stream) => { const v = $('#rv', st); v.srcObject = stream; v.play().catch(() => { v.muted = true; v.play(); toast('Ketuk 🔇 untuk menyalakan suara'); $('#mute', st).textContent = '🔇'; }); $('#wait', st)?.remove(); };
    $('#love', st).onclick = () => S.socket.emit('live:heart', { liverId });
    const gb = $('#gift', st); if (gb) gb.onclick = () => Gifts.panel(liverId);
    $('#mute', st).onclick = (e) => { const v = $('#rv', st); v.muted = !v.muted; e.currentTarget.textContent = v.muted ? '🔇' : '🔊'; };
    S.socket.emit('live:join', { liverId }, (r) => {
      if (r?.error) { this.cleanup(); toast(r.error, 'err'); location.hash = r.needTokens ? '#/wallet' : '#/home'; return; }
      $('#lhost', st).innerHTML = `${avatar(r.liver, 'sm')}<div><b>${esc(r.liver.name)}</b><div class="small" style="opacity:.8">${esc(r.title)}</div></div>`;
      $('#viewers', st).textContent = r.viewers;
      $('#billinfo', st).textContent = S.me.role === 'admin' ? '👑 Gratis untuk Headadmin · mode pantau' : `🪙 ${r.liver.live_rate} token/menit`;
      if (S.me.role === 'admin') { const b = document.createElement('button'); b.className = 'btn sm red'; b.textContent = '⛔ Hentikan live'; b.onclick = async () => { if (await adminStopLive(liverId)) { this.cleanup(); location.hash = '#/home'; } }; $('.top', st).appendChild(b); }
      if (S.me.role === 'visitor' && r.liver.cam_rate > 0) {
        const b = document.createElement('button'); b.type = 'button'; b.className = 'btn'; b.id = 'cambtn'; b.style.background = 'rgba(0,0,0,.4)'; b.title = `Cam-to-cam · ${r.liver.cam_rate} token/menit`; b.textContent = '📷';
        b.onclick = () => Cam.ask(liverId, r.liver.cam_rate); $('#lcf', st).appendChild(b);
      }
      if (r.chat_off) this.chatMode(true);
      if (r.sfu) {
        SFU.pull(liverId).catch(() => this.meshFallback());
        clearTimeout(this.sfuGuard); this.sfuGuard = setTimeout(() => { if (this.active && $('#wait', st)) this.meshFallback(); }, 9000);
      }
      this.bindChat(st, liverId);
    });
  },
  bindChat(st, liverId) {
    $('#lcf', st).onsubmit = (e) => { e.preventDefault(); const b = $('#lci', st).value.trim(); if (!b) return; S.socket.emit('live:chat', { liverId, body: b }, (r) => r?.error && toast(r.error, 'err')); $('#lci', st).value = ''; };
  },
  chat({ from, body }) { const box = $('#lchat'); if (!box) return; const d = document.createElement('div'); d.innerHTML = `${from.level ? lvBadge(from) + ' ' : ''}<b>${from.tier && TIERS[from.tier] && from.tier !== 'member' ? TIERS[from.tier][0] + ' ' : ''}${esc(from.name)}${from.role === 'liver' ? ' 🎥' : ''}</b>${esc(body)}`; box.appendChild(d); box.scrollTop = box.scrollHeight; while (box.children.length > 60) box.firstChild.remove(); },
  sys(t) { this.chat({ from: { name: '✨' }, body: t }); },
  heart() {
    const st = $('.stage'); if (!st) return;
    let h = $('.hearts', st); if (!h) { h = document.createElement('div'); h.className = 'hearts'; st.appendChild(h); }
    const i = document.createElement('i'); i.textContent = ['❤️', '💖', '💕', '💗', '🔥', '😍'][Math.floor(Math.random() * 6)];
    i.style.right = Math.random() * 40 + 'px'; h.appendChild(i); setTimeout(() => i.parentNode && i.parentNode.removeChild(i), 2300);
  },
  meshFallback() {
    if (!this.active || this.meshAsked) return; this.meshAsked = true;
    const p = RTC.peers.get('sfu'); if (p) { RTC.peers.delete('sfu'); p.close(); }
    S.socket.emit('live:mesh', { liverId: this.liverId });
  },
  resfu() { if (this.active && !this.meshAsked) SFU.pull(this.liverId).catch(() => this.meshFallback()); },
  leave() { if (this.active) S.socket.emit('live:leave', { liverId: this.liverId }); this.cleanup(); },
  endedByHost() { if (!this.active) return; this.cleanup(); toast('Live telah berakhir'); location.hash = '#/home'; },
  kicked(reason) { this.cleanup(); toast(reason, 'err'); location.hash = S.me.role === 'visitor' ? '#/wallet' : '#/home'; },
  forced(reason) { if (!this.hosting) return; toast(reason || 'Live dihentikan oleh Headadmin', 'err'); this.stopHost(); },
  chatMode(off) {
    this.chatOff = off; const st = $('.stage'); if (!st) return;
    const b = $('#chatt', st); if (b) { b.textContent = off ? '🚫' : '💬'; b.classList.toggle('red', off); }
    if (!this.hosting) { const f = $('#lci', st); if (f) { f.disabled = off; f.placeholder = off ? 'Komentar dimatikan liver' : 'Kirim komentar...'; } $('#lchat', st)?.classList.toggle('hidden', off); }
    this.sys(off ? 'Komentar dimatikan oleh liver' : 'Komentar dinyalakan lagi');
  },
  cleanup() { Wake.off(); Cam.reset(); $('#camtiles')?.remove(); $('#camreq')?.remove(); this.active = false; this.meshAsked = false; clearTimeout(this.sfuGuard); clearInterval(this.timer); RTC.closeAll(); $('.stage')?.remove(); },
};
VIEWS.live = async (id) => {
  id = +id;
  if (S.me.role === 'liver' && id === S.me.id) { location.hash = '#/studio'; return; }
  await VIEWS.home().catch(() => {});
  if (!(Live.active && Live.liverId === id)) Live.watch(id);
};

// ---- Cam-to-cam: penonton menyalakan kamera ke liver (bayar token tambahan per menit, tarif dari liver).
// Video penonton dikirim langsung ke liver saja (WebRTC P2P), penonton lain tidak pernah menerimanya.
const Cam = {
  pcs: new Map(), // socketId -> RTCPeerConnection
  stream: null, liverId: null, liverSocket: null, pending: false,
  // --- sisi penonton
  async ask(liverId, rate) {
    if (this.stream || this.pending) return this.stop(true);
    if (!(await confirmBox(`Nyalakan kameramu ke liver? Biaya tambahan 🪙 ${rate} token/menit selama kamera menyala. Hanya liver yang bisa melihat wajahmu, penonton lain tidak.`))) return;
    let st; try { st = await navigator.mediaDevices.getUserMedia({ video: { facingMode: 'user', width: { ideal: 640 }, height: { ideal: 480 } }, audio: { echoCancellation: true, noiseSuppression: true } }); }
    catch { return toast('Izinkan kamera & mikrofon untuk cam-to-cam', 'err'); }
    this.stream = st; this.liverId = liverId; this.pending = true; this.pip();
    S.socket.emit('cam:request', { liverId }, (r) => {
      if (r?.error) { toast(r.error, 'err'); this.stop(true, true); if (r.needTokens) location.hash = '#/wallet'; return; }
      this.status('⏳ Menunggu persetujuan liver…');
    });
  },
  async accepted({ liverSocket, rate }) {
    if (!this.stream) return S.socket.emit('cam:stop', { liverId: this.liverId });
    this.pending = false; this.liverSocket = liverSocket;
    this.status(`🟢 Kamera tersambung ke liver · 🪙 ${rate}/mnt`);
    const pc = this.pc(liverSocket);
    this.stream.getTracks().forEach((t) => pc.addTrack(t, this.stream));
    const offer = await pc.createOffer(); await pc.setLocalDescription(offer);
    S.socket.emit('cam:signal', { to: liverSocket, data: { sdp: pc.localDescription } });
  },
  pip() {
    $('#campip')?.remove();
    const st = $('.stage'); if (!st) return;
    const d = document.createElement('div'); d.id = 'campip'; d.className = 'campip';
    d.innerHTML = `<video autoplay playsinline muted class="mirror"></video><div class="cs" id="camst">Menyiapkan kamera…</div><button class="cx" title="Matikan kamera">✕</button>`;
    st.appendChild(d); $('video', d).srcObject = this.stream; $('.cx', d).onclick = () => this.stop();
  },
  status(t) { const el = $('#camst'); if (el) el.textContent = t; },
  stop(silent, noEmit) {
    if (!noEmit && this.liverId) S.socket?.emit(this.pending ? 'cam:cancel' : 'cam:stop', { liverId: this.liverId });
    this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.pending = false;
    for (const pc of this.pcs.values()) pc.close(); this.pcs.clear();
    $('#campip')?.remove(); const b = $('#cambtn'); if (b) b.classList.remove('on');
    if (!silent) toast('Kamera dimatikan');
  },
  // --- sisi liver
  requests: new Map(),
  request(d) {
    if (!Live.hosting) return;
    const box = $('#camreq') || (() => { const x = document.createElement('div'); x.id = 'camreq'; x.className = 'camreq'; $('.stage')?.appendChild(x); return x; })();
    const card = document.createElement('div'); card.className = 'creq'; card.dataset.u = d.userId;
    card.innerHTML = `<div><b>${esc(d.name)}</b> ${d.tier && TIERS[d.tier] ? TIERS[d.tier][0] : ''}<div class="small">ingin cam-to-cam · 🪙 ${d.rate}/mnt</div></div><button class="btn sm primary" data-a="1">Terima</button><button class="btn sm" data-a="0">Tolak</button>`;
    box.appendChild(card);
    $$('[data-a]', card).forEach((b) => (b.onclick = () => {
      card.remove();
      S.socket.emit('cam:answer', { userId: d.userId, accept: b.dataset.a === '1' }, (r) => { if (r?.error) toast(r.error, 'err'); else if (b.dataset.a === '1') this.tile(d.userId, d.name, r.socketId); });
    }));
    setTimeout(() => { if (card.isConnected) { card.remove(); S.socket.emit('cam:answer', { userId: d.userId, accept: false }); } }, 60000);
  },
  cancel({ userId }) { $(`#camreq [data-u="${userId}"]`)?.remove(); },
  tile(userId, name, socketId) {
    const wrap = $('#camtiles') || (() => { const x = document.createElement('div'); x.id = 'camtiles'; x.className = 'camtiles'; $('.stage')?.appendChild(x); return x; })();
    const t = document.createElement('div'); t.className = 'ctile'; t.dataset.u = userId; t.dataset.s = socketId;
    t.innerHTML = `<video autoplay playsinline></video><span>${esc(name)}</span><button title="Tutup kamera">✕</button>`;
    wrap.appendChild(t); $('button', t).onclick = () => S.socket.emit('cam:stop', { liverId: S.me.id, userId });
    this.pc(socketId, (stream) => { const v = $('video', t); v.srcObject = stream; v.play().catch(() => {}); });
  },
  pc(socketId, onTrack) {
    let pc = this.pcs.get(socketId); if (pc) return pc;
    pc = new RTCPeerConnection({ iceServers: S.cfg.ice });
    pc.onicecandidate = (e) => e.candidate && S.socket.emit('cam:signal', { to: socketId, data: { ice: e.candidate } });
    if (onTrack) pc.ontrack = (e) => onTrack(e.streams[0]);
    this.pcs.set(socketId, pc); return pc;
  },
  async signal({ from, data }) {
    const pc = this.pcs.get(from) || (Live.hosting ? this.pc(from) : null); if (!pc) return;
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp);
      if (data.sdp.type === 'offer') { const a = await pc.createAnswer(); await pc.setLocalDescription(a); S.socket.emit('cam:signal', { to: from, data: { sdp: pc.localDescription } }); }
    } else if (data.ice) { try { await pc.addIceCandidate(data.ice); } catch {} }
  },
  ended(d) {
    if (Live.hosting) { const t = $(`#camtiles [data-u="${d.userId}"]`); t?.remove(); const pc = this.pcs.get(d.socketId); pc?.close(); this.pcs.delete(d.socketId); return; }
    const had = !!this.stream; this.stop(true, true); if (had) toast(d.reason || 'Cam-to-cam selesai', d.reason ? 'err' : '');
  },
  declined(d) { this.stop(true, true); toast(d.reason || 'Liver belum menerima cam-to-cam kamu', 'err'); },
  reset() { for (const pc of this.pcs.values()) pc.close(); this.pcs.clear(); this.stream?.getTracks().forEach((t) => t.stop()); this.stream = null; this.pending = false; },
};

// ---- Host Hiburan: kartu kecil dalam grid (banyak host terlihat sekaligus)
function hostCard(c) {
  if (!c.avatar) c = { ...c, avatar: GIRL(c.id) };
  const bg = c.avatar ? `background-image:url('${esc(c.avatar)}')` : `background:linear-gradient(135deg,hsl(${(c.id * 41) % 360},70%,55%),hsl(${(c.id * 41 + 50) % 360},70%,40%))`;
  return `<a class="hcard ${c.rb ? 'rb' : ''}" href="#/${c.rb ? 'rb' : 'channel'}/${c.id}"><div class="hph" style="${bg}">${c.avatar ? '' : esc((c.name || '?')[0].toUpperCase())}</div>
    ${c.rb ? `<span class="hbadge rbb">📡 SIARAN ULANG</span>` : c.clips ? `<span class="hbadge">${c.clips} video</span>` : ''}
    <div class="hnm">${esc(c.name)}</div>${c.rb ? `<div class="hsub">👁 ${c.rb_viewers || 0} menonton</div>` : `<div class="hsub">${esc(c.bio || 'Host Hiburan')}</div>`}</a>`;
}

// ---- Siaran ulang Host Hiburan: video diputar serentak (semua penonton di detik yang sama) + obrolan. Bukan live.
const Rb = {
  hostId: null, info: null, v: null, t0: 0, base: 0, drift: null,
  join(hostId) {
    this.leave(true); this.hostId = hostId;
    const st = stageEl(`<div class="remote"><video playsinline id="rbv" style="object-fit:contain"></video></div>
      <div class="center" id="rbwait"><div><div class="ring"><div class="avatar lg">📡</div></div><b>Memuat siaran ulang…</b></div></div>
      <div class="top"><a href="#/home" class="btn sm" style="background:rgba(0,0,0,.4)">✕</a><div id="rbhost" class="row" style="gap:8px"></div><span style="flex:1"></span><span class="chip rbchip">📡 SIARAN ULANG</span><span class="glass">👁 <span id="rbcount">0</span></span></div>
      <div class="bottom"><div style="text-align:center;margin-bottom:6px"><span class="glass" id="rbnow"></span></div><div class="livechat" id="lchat"></div>
        <form class="row" id="rbf"><input class="input" id="rbi" placeholder="Ngobrol bareng penonton…" maxlength="300" style="border-radius:99px;background:rgba(0,0,0,.4)"><button class="btn primary">➤</button><button type="button" class="btn" id="rbm" style="background:rgba(0,0,0,.4)">🔇</button></form></div>`);
    $('#rbf', st).onsubmit = (e) => { e.preventDefault(); const b = $('#rbi', st).value.trim(); if (!b) return; S.socket.emit('rb:chat', { hostId, body: b }); $('#rbi', st).value = ''; };
    const v = $('#rbv', st); this.v = v; v.crossOrigin = 'anonymous'; v.muted = true;
    $('#rbm', st).onclick = (e) => { v.muted = !v.muted; e.currentTarget.textContent = v.muted ? '🔇' : '🔊'; if (!v.muted) v.play().catch(() => {}); };
    v.addEventListener('playing', () => $('#rbwait', st)?.remove());
    v.addEventListener('timeupdate', () => { const it = this.cur; if (it && v.currentTime >= it.end_s - 0.05) this.sync(true); });
    S.socket.emit('rb:join', { hostId }, (r) => {
      if (this.hostId !== hostId) return;
      if (r?.error) { toast(r.error, 'err'); this.leave(); location.hash = '#/channel/' + hostId; return; }
      this.info = r; this.base = r.server_now - r.started_at; this.t0 = performance.now();
      $('#rbhost', st).innerHTML = `${avatar(r.host, 'sm')}<div><b>${esc(r.host.name)}</b><div class="small" style="opacity:.8">${esc(r.title)}</div></div>`;
      $('#rbcount', st).textContent = r.viewers;
      Live.sys('Selamat datang! Ini siaran ulang video Host Hiburan, ditonton bareng-bareng. Gratis 🎁');
      this.sync(true);
      this.drift = setInterval(() => this.sync(false), 8000);
      toast('Ketuk 🔇 untuk menyalakan suara');
    });
  },
  where() {
    const pl = this.info.playlist, lens = pl.map((c) => Math.max(1, c.end_s - c.start_s)), total = lens.reduce((a, b) => a + b, 0);
    let pos = ((this.base + performance.now() - this.t0) / 1000) % total, i = 0;
    while (pos >= lens[i]) { pos -= lens[i]; i++; }
    return { i, off: pos };
  },
  sync(force) {
    if (!this.info || !this.v) return;
    const { i, off } = this.where(), it = this.info.playlist[i], v = this.v;
    const target = it.start_s + off;
    $('#rbnow') && ($('#rbnow').textContent = `🎬 ${it.title}`);
    if (this.cur !== it || !v.src) {
      const same = this.cur && this.cur.url.split('?')[0] === it.url.split('?')[0];
      this.cur = it;
      if (!same) { v.src = API() + it.url; v.addEventListener('loadedmetadata', () => { v.currentTime = it.start_s + this.where().off; v.play().catch(() => {}); }, { once: true }); return; }
      v.currentTime = target; v.play().catch(() => {}); return;
    }
    if (force || Math.abs(v.currentTime - target) > 2.5) v.currentTime = target;
    if (v.paused) v.play().catch(() => {});
  },
  chat(d) { if (d.hostId === this.hostId) Live.chat(d); },
  count(d) { if (d.hostId === this.hostId) { const el = $('#rbcount'); if (el) el.textContent = d.viewers; } },
  ended(d) { if (d.hostId !== this.hostId) return; toast('Siaran ulang selesai'); this.leave(); location.hash = '#/home'; },
  reload(d) { if (d.hostId === this.hostId) this.join(this.hostId); },
  leave(silent) {
    if (this.hostId) S.socket?.emit('rb:leave', { hostId: this.hostId });
    clearInterval(this.drift); this.hostId = null; this.info = null; this.cur = null;
    if (this.v) { this.v.pause(); this.v.removeAttribute('src'); this.v.load(); this.v = null; }
    if (!silent) $('.stage')?.remove();
  },
};
VIEWS.rb = async (id) => { await VIEWS.home().catch(() => {}); Rb.join(+id); };

// ---- Headadmin: atur siaran ulang
async function rbAdminCard(channels, allClips) {
  const hosts = channels.filter((c) => c.free);
  const { items } = await api('/admin/rebroadcast').catch(() => ({ items: [] }));
  return `<div class="card" style="margin-bottom:14px" id="rbadm"><div class="row between wrap"><h3 style="margin:0">📡 Siaran ulang Host Hiburan</h3>${items.length ? '<button class="btn sm ghost" id="rbstopall">Hentikan semua</button>' : ''}</div>
    <p class="small muted">Putar video yang sudah diupload secara serentak di host pilihan, seperti saluran TV: semua penonton menonton detik yang sama dan bisa ngobrol. Tampil dengan label <b>SIARAN ULANG</b> (bukan LIVE), gratis ditonton.</p>
    ${items.length ? `<div class="tblwrap"><table class="tbl"><tr><th>Host</th><th>Judul</th><th>Video</th><th>Penonton</th><th>Mulai</th><th></th></tr>${items.map((x) => `<tr><td>📡 ${esc(x.name)}</td><td>${esc(x.title)}</td><td>${x.clip_ids.length}</td><td>${x.viewers}</td><td>${fmtTime(x.started_at)}</td><td><button class="btn sm ghost" data-rbstop="${x.host_id}">Hentikan</button></td></tr>`).join('')}</table></div>` : ''}
    <div class="opicker" id="rbh"><div class="row between" style="gap:8px"><b class="small">1. Pilih host</b><span class="small"><a href="javascript:void 0" data-oall>Semua host</a> · <a href="javascript:void 0" data-onone>Kosongkan</a></span></div>
      <div class="ogrp">${hosts.map((c) => `<label class="opick"><input type="checkbox" value="${c.id}"><span>${esc(c.name)}</span>${c.rb ? ' <small>📡</small>' : ''}</label>`).join('') || '<span class="small muted">Belum ada Host Hiburan.</span>'}</div></div>
    <div class="opicker" id="rbc"><b class="small">2. Pilih video yang diputar</b> <span class="small muted">(kosongkan = putar video milik masing-masing host)</span>
      <div class="ogrp" style="max-height:180px;overflow:auto">${allClips.filter((c) => c.published).map((c) => `<label class="opick"><input type="checkbox" value="${c.id}"><span>${esc(c.title)} · ${fmtDur(c.end_s - c.start_s)}</span></label>`).join('') || '<span class="small muted">Belum ada video.</span>'}</div></div>
    <div class="row wrap" style="gap:8px"><input class="input" id="rbt" placeholder="Judul siaran, mis. Nonton bareng malam ini" maxlength="80" style="flex:1;min-width:200px"><button class="btn primary" id="rbgo">📡 Mulai siaran ulang</button></div></div>`;
}
function bindRbAdmin(root) {
  const el = $('#rbadm', root); if (!el) return;
  bindPicker(root, 'rbh', $$('#rbh input', root).map((i) => +i.value));
  $('#rbc', root).addEventListener('change', () => $$('#rbc label.opick', root).forEach((l) => l.classList.toggle('on', $('input', l).checked)));
  $('#rbgo', el).onclick = async () => {
    const host_ids = $$('#rbh input:checked', root).map((i) => +i.value), clip_ids = $$('#rbc input:checked', root).map((i) => +i.value);
    if (!host_ids.length) return toast('Pilih minimal satu host', 'err');
    try { const r = await api('/admin/rebroadcast', { body: { host_ids, clip_ids, title: $('#rbt', el).value } }); toast(`Siaran ulang berjalan di ${r.started} host`, 'ok'); render(true); } catch (e) { toast(e.message, 'err'); }
  };
  $$('[data-rbstop]', el).forEach((b) => (b.onclick = async () => { await api('/admin/rebroadcast/' + b.dataset.rbstop, { method: 'DELETE' }); toast('Siaran ulang dihentikan', 'ok'); render(true); }));
  const sa = $('#rbstopall', el); if (sa) sa.onclick = async () => { if (await confirmBox('Hentikan semua siaran ulang?')) { await api('/admin/rebroadcast/all', { method: 'DELETE' }); render(true); } };
}
async function adminStopLive(id) {
  if (!(await confirmBox('Hentikan live ini sekarang? Liver dan semua penonton akan keluar.'))) return false;
  try { await api(`/admin/live/${id}/stop`, { body: {} }); toast('Live dihentikan', 'ok'); return true; } catch (e) { toast(e.message, 'err'); return false; }
}

// ---- Studio liver: tarif per video rekaman
async function myRecsCard() {
  const d = await api('/liver/clips').catch(() => null); if (!d) return '';
  return `<div class="section"><h2>🎬 Rekaman saya</h2></div><div class="card" id="myrecs"><p class="small muted" style="margin-top:0">Penonton dapat <b>30 detik pertama gratis</b>, lalu membayar tarif token/menit yang kamu tentukan per video. Kamu dapat ${100 - S.cfg.commission}%.</p>
    ${d.clips.length ? `<div class="tblwrap"><table class="tbl"><tr><th>Video</th><th>Durasi</th><th>Ditonton</th><th>🪙/menit</th><th></th></tr>${d.clips.map((c) => `<tr><td>${esc(c.title)}${c.published ? '' : ' <span class="chip draftc">Disembunyikan</span>'}</td><td>${fmtDur(c.duration)}</td><td>${c.views}</td>
      <td><input class="input" type="number" min="1" max="${d.max_rate}" value="${c.rate || d.default_rate}" data-rr="${c.id}" style="width:90px;padding:8px"></td><td class="row" style="gap:4px"><button class="btn sm primary" data-rs="${c.id}">Simpan</button><button class="btn sm ghost" data-rd="${c.id}">Hapus</button></td></tr>`).join('')}</table></div>`
      : '<div class="empty small">Belum ada rekaman. Centang "Simpan rekaman live" saat mulai live.</div>'}</div>`;
}
function bindMyRecs() {
  $$('[data-rs]').forEach((b) => (b.onclick = async () => { try { await api('/liver/clips/' + b.dataset.rs, { method: 'PUT', body: { rate: +$(`[data-rr="${b.dataset.rs}"]`).value } }); toast('Tarif video disimpan', 'ok'); } catch (e) { toast(e.message, 'err'); } }));
  $$('[data-rd]').forEach((b) => (b.onclick = async () => { if (await confirmBox('Hapus rekaman ini?')) { await api('/liver/clips/' + b.dataset.rd, { method: 'DELETE' }); render(true); } }));
}

// ------------------------------------------------------------------ Upload video (multipart ke R2, per 10 MB)
const fmtBytes = (b) => (b >= 1073741824 ? (b / 1073741824).toFixed(2) + ' GB' : b >= 1048576 ? (b / 1048576).toFixed(1) + ' MB' : Math.max(1, Math.round(b / 1024)) + ' KB');
const fmtEta = (s) => (!isFinite(s) || s <= 0 ? '' : s < 60 ? Math.ceil(s) + ' dtk' : s < 3600 ? Math.ceil(s / 60) + ' mnt' : Math.floor(s / 3600) + ' j ' + Math.round((s % 3600) / 60) + ' mnt');
// Kotak progres upload: bar, persen, ukuran terkirim/total, kecepatan, sisa waktu, tombol batal.
function upUI(host, label = 'Mengupload') {
  const el = document.createElement('div'); el.className = 'upbox';
  el.innerHTML = `<div class="uprow"><b class="uppct">0%</b><span class="uplbl">${esc(label)}</span><button type="button" class="btn sm ghost upx">Batal</button></div><div class="upbar"><i></i></div><div class="upinfo small muted">Menyiapkan…</div>`;
  host.innerHTML = ''; host.appendChild(el);
  const ctl = { cancelled: false, xhrs: new Set() };
  $('.upx', el).onclick = async () => { if (!(await confirmBox('Batalkan upload ini?'))) return; ctl.cancelled = true; ctl.xhrs.forEach((x) => x.abort()); };
  const warn = (e) => { e.preventDefault(); e.returnValue = ''; };
  window.addEventListener('beforeunload', warn);
  return {
    ctl, el,
    set(p, i = {}) {
      $('.uppct', el).textContent = p + '%'; $('.upbar i', el).style.width = p + '%';
      if (i.total) $('.upinfo', el).textContent = `${fmtBytes(i.loaded)} / ${fmtBytes(i.total)}${i.speed ? ' · ' + fmtBytes(i.speed) + '/dtk' : ''}${i.eta ? ' · sisa ±' + fmtEta(i.eta) : ''}${i.note ? ' · ' + i.note : ''}`;
    },
    label(t) { $('.uplbl', el).textContent = t; },
    note(t) { $('.upinfo', el).textContent = t; },
    done(t) { window.removeEventListener('beforeunload', warn); $('.upx', el)?.remove(); if (t) { $('.uplbl', el).textContent = t; } },
    remove() { window.removeEventListener('beforeunload', warn); el.remove(); },
  };
}
// Upload video bertahap (multipart R2). Tiap bagian dikirim dengan progres per byte, 3 bagian sekaligus.
// Bila koneksi putus: dicoba ulang otomatis; bila tetap gagal, pilih file yang sama lagi -> upload dilanjutkan dari bagian terakhir.
async function uploadMedia(blob, meta, onProgress, opts = {}) {
  const ctl = opts.ctl || { cancelled: false, xhrs: new Set() };
  const total = blob.size, MB = 1048576;
  const PART = Math.min(90 * MB, Math.max(10 * MB, Math.ceil(total / 9000 / MB) * MB));
  const n = Math.max(1, Math.ceil(total / PART));
  const rkey = blob.name ? `jvc_up_${blob.name}_${total}_${blob.lastModified || 0}` : '';
  let st = null; try { st = rkey ? JSON.parse(localStorage.getItem(rkey) || 'null') : null; } catch {}
  if (st && (st.part !== PART || !(await api(`/media/upload/${st.media_id}/status`).then(() => true).catch(() => false)))) st = null;
  const resumed = !!st;
  if (!st) { const { media_id } = await api('/media/upload/start', { body: { title: meta.title, size: total, type: blob.type || 'video/mp4' } }); st = { media_id, part: PART, done: {} }; }
  const save = () => { if (rkey) try { localStorage.setItem(rkey, JSON.stringify(st)); } catch {} };
  save();
  const psize = (k) => Math.min(PART, total - (k - 1) * PART);
  const inflight = {}, hist = []; let note = resumed ? 'melanjutkan upload sebelumnya' : '';
  const report = () => {
    let l = 0; for (const k in st.done) l += psize(+k); for (const k in inflight) l += inflight[k];
    const t = Date.now(); hist.push([t, l]); while (hist.length > 2 && t - hist[0][0] > 8000) hist.shift();
    const dt = (t - hist[0][0]) / 1000, speed = dt > 0.8 ? Math.max(0, (l - hist[0][1]) / dt) : 0;
    onProgress && onProgress(Math.min(100, Math.floor((l / Math.max(1, total)) * 100)), { loaded: l, total, speed, eta: speed > 0 ? (total - l) / speed : 0, note });
  };
  const sendPart = (k) => new Promise((ok, bad) => {
    const x = new XMLHttpRequest(); ctl.xhrs.add(x);
    x.open('PUT', `${API()}/api/media/upload/${st.media_id}/part?n=${k}`);
    x.setRequestHeader('Authorization', 'Bearer ' + S.token); x.setRequestHeader('Content-Type', 'application/octet-stream');
    if (isNativeApp && window.JVC_APP_VERSION) x.setRequestHeader('X-JVC-App', String(window.JVC_APP_VERSION));
    x.upload.onprogress = (e) => { inflight[k] = e.loaded; report(); };
    x.onload = () => { ctl.xhrs.delete(x); let d = {}; try { d = JSON.parse(x.responseText); } catch {} x.status < 300 && d.part ? ok(d.part.etag) : bad(Object.assign(new Error(d.error || 'Upload gagal'), { http: x.status })); };
    x.onerror = x.ontimeout = () => { ctl.xhrs.delete(x); bad(new Error('Koneksi terputus')); };
    x.onabort = () => { ctl.xhrs.delete(x); bad(new Error('Upload dibatalkan')); };
    x.timeout = 10 * 60e3;
    x.send(blob.slice((k - 1) * PART, (k - 1) * PART + psize(k)));
  });
  const waitOnline = () => (navigator.onLine ? Promise.resolve() : new Promise((r) => window.addEventListener('online', r, { once: true })));
  const todo = []; for (let k = 1; k <= n; k++) if (!st.done[k]) todo.push(k);
  let failed = null;
  const worker = async () => {
    while (todo.length && !failed && !ctl.cancelled) {
      const k = todo.shift();
      for (let tries = 0; ; tries++) {
        try { st.done[k] = await sendPart(k); delete inflight[k]; save(); report(); note = ''; break; }
        catch (e) {
          delete inflight[k];
          if (ctl.cancelled) return;
          if ((e.http && e.http < 500 && e.http !== 408 && e.http !== 429) || tries >= 12) { failed = e; return; }
          note = 'koneksi terputus, mencoba lagi…'; report();
          await waitOnline(); await new Promise((r) => setTimeout(r, Math.min(30000, 1500 * 2 ** tries)));
          note = '';
        }
      }
    }
  };
  report();
  await Promise.all([worker(), worker(), worker()]);
  if (ctl.cancelled) { api(`/media/upload/${st.media_id}/abort`, { body: {} }).catch(() => {}); if (rkey) localStorage.removeItem(rkey); throw new Error('Upload dibatalkan'); }
  if (failed) throw new Error(failed.message + '. Pilih file yang sama lagi untuk melanjutkan upload dari bagian terakhir.');
  const info = meta.info ? await meta.info : meta;
  const parts = Object.keys(st.done).map(Number).sort((a, b) => a - b).map((k) => ({ partNumber: k, etag: st.done[k] }));
  await api(`/media/upload/${st.media_id}/complete`, { body: { parts, duration: info.duration, thumb: info.thumb } });
  if (rkey) localStorage.removeItem(rkey);
  return st.media_id;
}

// ------------------------------------------------------------------ Nonton rekaman / cuplikan (gratis X menit, lalu token per menit)
// Penjernih saat diputar: sedikit kontras/saturasi/ketajaman untuk gambar; untuk suara: EQ kejelasan vokal + kompresor
// lembut supaya suara pelan terdengar jelas tanpa pecah. File asli tidak diubah.
const Enhance = {
  ac: null, nodes: null, on: true,
  attach(v) {
    try {
      if (!(navigator.userActivation?.hasBeenActive ?? true)) return;
      const ac = new (window.AudioContext || window.webkitAudioContext)();
      ac.resume().then(() => {
        if (ac.state !== 'running') { ac.close(); return; }
        const src = ac.createMediaElementSource(v);
        const hp = ac.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 70;
        const pres = ac.createBiquadFilter(); pres.type = 'peaking'; pres.frequency.value = 3000; pres.Q.value = 0.9; pres.gain.value = 3.5;
        const air = ac.createBiquadFilter(); air.type = 'highshelf'; air.frequency.value = 9000; air.gain.value = 2;
        const comp = ac.createDynamicsCompressor(); comp.threshold.value = -24; comp.knee.value = 12; comp.ratio.value = 3; comp.attack.value = 0.005; comp.release.value = 0.2;
        const out = ac.createGain(); out.gain.value = 1.15;
        src.connect(hp); hp.connect(pres); pres.connect(air); air.connect(comp); comp.connect(out); out.connect(ac.destination);
        this.ac = ac; this.nodes = { src, hp, pres, air, comp, out }; this.set(this.on);
      }).catch(() => {});
    } catch {}
  },
  set(on) {
    this.on = on; const n = this.nodes; if (!n) return;
    n.pres.gain.value = on ? 3.5 : 0; n.air.gain.value = on ? 2 : 0; n.hp.frequency.value = on ? 70 : 10;
    n.comp.ratio.value = on ? 3 : 1; n.out.gain.value = on ? 1.15 : 1;
  },
  close() { try { this.ac?.close(); } catch {} this.ac = null; this.nodes = null; },
};
const Rec = {
  open: false,
  play(id) {
    this.close(true); this.open = true;
    const st = stageEl(`<div class="remote"><video playsinline id="recv" style="object-fit:contain"></video></div>
      <div class="top"><a href="#/home" class="btn sm" style="background:rgba(0,0,0,.4)">✕</a><div id="rhost" class="row" style="gap:8px"></div><span style="flex:1"></span><span class="chip rec" id="rkind">⏺ REKAMAN</span></div>
      <div class="center" id="rwait"><div><div class="ring"><div class="avatar lg">🎬</div></div><b>Memuat video...</b></div></div>
      <div class="bottom"><div style="text-align:center;margin-bottom:8px"><span class="glass" id="rinfo"></span></div>
        <input type="range" id="rseek" min="0" max="100" value="0" style="width:100%">
        <div class="controls"><button class="btn round" id="rplay">⏸</button><button class="btn round" id="rmute">🔊</button><button class="btn round" id="rfs">⛶</button><button class="btn round on" id="renh" title="Video & suara jernih">HD</button></div></div>`);
    $('#renh', st).onclick = (e) => { const on = !e.currentTarget.classList.contains('on'); e.currentTarget.classList.toggle('on', on); $('#recv', st)?.classList.toggle('enh', on); Enhance.set(on); };
    S.socket.emit('rec:start', { clipId: +id }, (r) => {
      if (!this.open) return S.socket.emit('rec:stop');
      if (r?.error) { this.paywall(r.error); return; }
      const v = $('#recv', st); this.v = v; this.clip = r; this.t0 = Date.now(); this.charged = false;
      $('#rkind', st).textContent = r.kind === 'rekaman' ? '⏺ REKAMAN' : '🎬 VIDEO';
      $('#rhost', st).innerHTML = `${avatar(r.liver, 'sm')}<div><b>${esc(r.title)}</b><div class="small" style="opacity:.8">${esc(r.liver.name)} · bukan siaran langsung</div></div>`;
      this.info(r.using_free, r.free_left);
      v.crossOrigin = 'anonymous'; v.classList.add('enh'); v.src = API() + r.url;
      Enhance.attach(v);
      v.addEventListener('loadedmetadata', () => { if (r.start_s) v.currentTime = r.start_s; v.play().catch(() => { v.muted = true; v.play(); $('#rmute', st).textContent = '🔇'; }); }, { once: true });
      v.addEventListener('playing', () => $('#rwait', st)?.remove());
      v.addEventListener('timeupdate', () => {
        const len = r.end_s - r.start_s, pos = v.currentTime - r.start_s;
        $('#rseek', st).value = Math.max(0, Math.min(100, (pos / len) * 100));
        if (v.currentTime >= r.end_s) { v.pause(); this.close(); toast('Video selesai'); history.back(); }
      });
      v.addEventListener('error', () => toast('Video gagal diputar', 'err'));
      $('#rseek', st).oninput = (e) => { v.currentTime = r.start_s + (e.target.value / 100) * (r.end_s - r.start_s); };
      $('#rplay', st).onclick = (e) => { if (v.paused) { v.play(); e.currentTarget.textContent = '⏸'; } else { v.pause(); e.currentTarget.textContent = '▶'; } };
      $('#rmute', st).onclick = (e) => { v.muted = !v.muted; e.currentTarget.textContent = v.muted ? '🔇' : '🔊'; };
      $('#rfs', st).onclick = () => (document.fullscreenElement ? document.exitFullscreen() : st.requestFullscreen?.());
    });
  },
  info(usingFree, freeLeft) {
    const el = $('#rinfo'); if (!el || !this.clip) return;
    if (this.clip.preview_s && S.me.role === 'visitor' && !this.charged) {
      const left = Math.max(0, Math.ceil(this.clip.preview_s - (Date.now() - this.t0) / 1000));
      el.textContent = left > 0 ? `🎁 Gratis ${left} detik lagi · lalu 🪙 ${this.clip.rate} token/menit` : `🪙 ${this.clip.rate} token/menit · saldo ${fmtNum(S.me.tokens)}`;
      clearTimeout(this.pt); if (left > 0) this.pt = setTimeout(() => this.info(), 1000);
      return;
    }
    el.textContent = this.clip.free_host ? '🎁 Gratis · video Host Hiburan' : S.me.role === 'admin' ? '👑 Gratis untuk Headadmin' : S.me.role !== 'visitor' ? '🎬 Video' : usingFree ? `🎁 Menit gratis · sisa ${freeLeft} mnt lagi hari ini` : `🪙 ${this.clip.rate} token/menit · saldo ${fmtNum(S.me.tokens)}`;
  },
  paywall(reason) {
    this.v?.pause();
    modal(`<div style="text-align:center"><div style="font-size:44px">⏳</div><h2>Lanjut nonton?</h2><p class="muted">${esc(reason)}</p>
      <div class="col" style="margin-top:14px"><a class="btn primary block" href="#/wallet" data-c>🪙 Beli token</a><button class="btn ghost block" data-x>Tutup</button></div></div>`, (el, close) => {
      $('[data-c]', el).onclick = () => { close(); this.close(); };
      $('[data-x]', el).onclick = () => { close(); this.close(); history.back(); };
    });
  },
  close(silent) { Enhance.close(); if (this.open) S.socket?.emit('rec:stop'); this.open = false; if (this.v) { this.v.pause(); this.v.removeAttribute('src'); this.v.load(); } this.v = null; this.clip = null; if (!silent) $('.stage')?.remove(); },
};
VIEWS.rec = async (id) => { await VIEWS.home().catch(() => {}); Rec.play(id); };

// ------------------------------------------------------------------ 1-on-1 Call
const Call = {
  id: null, peerSid: null, timer: null, ringEl: null,
  async start(liver) {
    if (this.id) return toast('Kamu sedang dalam panggilan', 'err');
    let stream; try { stream = await getMedia(); } catch { return; }
    RTC.closeAll(); RTC.localStream = stream; this.liverId = liver.id;
    const st = this.ui(liver, stream, `Memanggil ${esc(liver.name)}...`);
    S.socket.emit('call:request', { liverId: liver.id }, (r) => {
      if (r?.error) { this.cleanup(); toast(r.error, 'err'); if (r.needTokens) location.hash = '#/wallet'; return; }
      this.id = r.callId; $('#billinfo', st).textContent = `🪙 ${liver.call_rate} token/menit${S.me.free_left > 0 ? ` · 🎁 ${S.me.free_left} mnt gratis` : ''}`;
    });
  },
  ui(other, stream, status) {
    const st = stageEl(`<div class="remote"><video autoplay playsinline id="rv"></video></div>
      <div class="center" id="wait"><div><div class="ring">${avatar(other, 'lg')}</div><h2>${esc(other.name)}</h2><p class="muted" id="cstat">${status}</p></div></div>
      <div class="pip"><video autoplay playsinline muted id="lv" class="mirror"></video></div>
      <div class="top"><div class="row" style="gap:8px">${avatar(other, 'sm')}<b>${esc(other.name)}</b></div><span style="flex:1"></span><span class="glass" id="ctime">00:00</span></div>
      <div class="bottom"><div style="text-align:center"><span class="glass" id="billinfo"></span></div>
      <div class="controls"><button class="btn round" id="mic">🎙️</button><button class="btn round" id="flip">🔄</button><button class="btn round" id="cam">📷</button>${S.me.role === 'visitor' ? '<button class="btn round giftbtn" id="cgift">🎁</button>' : ''}<button class="btn round red" id="hang">📞</button></div></div>`);
    const cg = $('#cgift', st); if (cg) cg.onclick = () => (this.id ? Gifts.panel(this.liverId) : toast('Tunggu panggilan tersambung'));
    const lv = $('#lv', st); lv.srcObject = stream;
    const mc = mediaControls(stream);
    $('#mic', st).onclick = (e) => mc.mic(e.currentTarget); $('#cam', st).onclick = (e) => mc.cam(e.currentTarget); $('#flip', st).onclick = () => mc.flip(lv);
    $('#hang', st).onclick = () => { if (this.id) S.socket.emit('call:end', { callId: this.id }); this.cleanup(); };
    RTC.onRemote = (s) => { const v = $('#rv', st); v.srcObject = s; v.play().catch(() => {}); $('#wait', st)?.remove(); this.startTimer(); };
    return st;
  },
  startTimer() { if (this.timer) return; const t0 = Date.now(); this.timer = setInterval(() => { const s = Math.floor((Date.now() - t0) / 1000); const el = $('#ctime'); if (el) el.textContent = `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }, 1000); },
  async accepted({ callId, liverSocket }) { if (callId !== this.id) return; this.peerSid = liverSocket; const c = $('#cstat'); if (c) c.textContent = 'Tersambung, menyiapkan video...'; await RTC.offer(liverSocket, true); },
  incoming({ callId, from, rate }) {
    if (this.id || Live.hosting) return;
    this.ringEl = modal(`<div style="text-align:center"><div class="ring">${avatar(from, 'lg')}</div><h2>${esc(from.name)}</h2><p class="muted">📹 Video call masuk · 🪙 ${rate}/menit untukmu</p>
      <div class="row" style="justify-content:center;gap:30px;margin-top:20px"><button class="btn round red" id="rej">✕</button><button class="btn round green" id="acc">📹</button></div></div>`, (el, close) => {
      $('#rej', el).onclick = () => { S.socket.emit('call:reject', { callId }); close(); this.ringEl = null; };
      $('#acc', el).onclick = async () => {
        close(); this.ringEl = null;
        let stream; try { stream = await getMedia(); } catch { S.socket.emit('call:reject', { callId }); return; }
        RTC.closeAll(); RTC.localStream = stream; this.id = callId;
        const st = this.ui(from, stream, 'Menyambungkan...');
        S.socket.emit('call:accept', { callId }, (r) => {
          if (r?.error) { toast(r.error, 'err'); this.cleanup(); return; }
          this.peerSid = r.callerSocket; $('#billinfo', st).textContent = `💰 +${rate} token/menit (dipotong komisi)`;
        });
      };
    });
    try { navigator.vibrate?.([400, 200, 400, 200, 400]); } catch {}
  },
  ended({ callId, reason }) {
    if (this.ringEl) { this.ringEl(); this.ringEl = null; }
    if (callId !== this.id && this.id) return;
    if (this.id || $('.stage')) { toast(reason || 'Panggilan berakhir'); this.cleanup(); }
  },
  cleanup() { clearInterval(this.timer); this.timer = null; this.id = null; this.peerSid = null; RTC.closeAll(); $('.stage')?.remove(); },
};

// ------------------------------------------------------------------ Headadmin views
const statCard = (i, k, v, href) => `<a class="stat" ${href ? `href="${href}"` : ''}><span class="i">${i}</span><div class="k">${k}</div><div class="v">${v}</div></a>`;
VIEWS.admin = async () => {
  const s = await api('/admin/stats');
  const days = [...Array(14)].map((_, i) => new Date(Date.now() + 7 * 3600e3 - (13 - i) * 86400e3).toISOString().slice(0, 10));
  const by = (d, r) => s.signups.find((x) => x.d === d && x.role === r)?.c || 0;
  const max = Math.max(1, ...days.map((d) => by(d, 'liver') + by(d, 'visitor')));
  $('#main').innerHTML = `<h1>Dashboard Headadmin</h1><p class="muted">Ringkasan sistem secara real-time.</p>
    <a href="#/admin-lives" class="card row between" style="margin-bottom:10px"><div><b style="font-size:17px">🔴 Pantau Live</b><div class="small muted">Liver yang sedang live & riwayat live · tonton gratis</div></div><span style="font-size:22px">›</span></a>
    <a href="#/admin-profit" class="card row between" style="margin-bottom:14px;background:linear-gradient(135deg,#ff2d87,#a855f7);color:#fff;border:0"><div><b style="font-size:17px">💹 Keuntungan Headadmin</b><div class="small" style="opacity:.9">Komisi token, penjualan, pencairan &amp; laba bersih</div></div><span style="font-size:22px">›</span></a>
    <div class="grid g4">${statCard('🎥', 'Total Liver', fmtNum(s.livers), '#/admin-users/liver')}${statCard('👀', 'Total Pengunjung', fmtNum(s.visitors), '#/admin-users/visitor')}
      ${statCard('🟢', 'Liver online', fmtNum(s.online_livers), '#/admin-users/liver/online')}${statCard('🟢', 'Pengunjung online', fmtNum(s.online_visitors), '#/admin-users/visitor/online')}
      ${statCard('🔴', 'Sedang live', s.live_now)}${statCard('📹', 'Video call aktif', s.calls_now)}
      ${statCard('🧾', 'Pesanan menunggu', s.pending_orders, '#/admin-orders')}${statCard('💸', 'Pencairan menunggu', s.pending_withdrawals, '#/admin-withdrawals')}
      ${statCard('📅', 'Daftar hari ini', s.new_today)}${statCard('💵', 'Pemasukan hari ini', rp(s.revenue_today))}${statCard('🏦', 'Total pemasukan', rp(s.revenue_total))}${statCard('🪙', 'Token terpakai hari ini', fmtNum(s.tokens_spent_today), '#/admin-sessions')}</div>
    <div class="grid g2 stack" style="margin-top:14px">
      <div class="card"><h3>Pendaftar 14 hari terakhir</h3><div class="bars" style="margin:16px 0 22px">${days.map((d) => `<div title="${d}: ${by(d, 'liver')} liver, ${by(d, 'visitor')} pengunjung" style="height:${((by(d, 'liver') + by(d, 'visitor')) / max) * 100}%"><span>${d.slice(8)}</span></div>`).join('')}</div></div>
      <div class="card"><h3>🔴 Live berjalan <span class="small muted">· klik untuk pantau gratis</span></h3>${s.live_rooms.length ? `<div class="list">${s.live_rooms.map((r) => `<a class="li" href="#/live/${r.liver.id}">${avatar(r.liver, 'sm')}<div class="meta"><div class="t">${esc(r.liver.name)}</div><div class="s">${esc(r.title)} · mulai ${fmtClock(r.startedAt)}</div></div><span class="glass">👁 ${r.viewers}</span></a>`).join('')}</div>` : '<div class="empty small">Tidak ada live.</div>'}
      <h3 style="margin-top:14px">📹 Video call aktif</h3>${s.active_calls.length ? s.active_calls.map((c) => `<div class="li" style="cursor:default"><div class="meta"><div class="t">${esc(c.caller)} ↔ ${esc(c.liver)}</div><div class="s">mulai ${fmtClock(c.startedAt)}</div></div></div>`).join('') : '<div class="empty small">Tidak ada panggilan.</div>'}</div></div><div id="adminExtras"></div>`;
  adminExtras();
};
async function adminExtras() {
  const box = $('#adminExtras'); if (!box) return;
  const { sources } = await api('/admin/sources').catch(() => ({ sources: [] }));
  box.innerHTML = `<div class="grid g2 stack" style="margin-top:14px"><div class="card"><h3>📈 Sumber pengunjung (30 hari)</h3>
    <p class="small muted">Link promosi: <b class="copy" data-cp="${location.origin}/tiktok">${location.origin}/tiktok</b> · <b class="copy" data-cp="${location.origin}/telegram">${location.origin}/telegram</b></p>
    ${sources.length ? `<div class="tblwrap"><table class="tbl"><tr><th>Sumber</th><th>Kunjungan</th><th>Unduh APK</th><th>Daftar pengunjung</th><th>Daftar liver</th></tr>${sources.map((x) => `<tr><td><b>${esc(x.src)}</b></td><td>${fmtNum(x.visit)}</td><td>${fmtNum(x.download)}</td><td>${fmtNum(x.signup_visitor)}</td><td>${fmtNum(x.signup_liver)}</td></tr>`).join('')}</table></div>` : '<div class="empty small">Belum ada data.</div>'}</div>
    <div class="card"><h3>📢 Kirim pengumuman</h3><p class="small muted">Masuk ke chat setiap pengguna sebagai pesan dari Headadmin.</p>
      <div class="field"><label>Kepada</label><select id="bcr"><option value="">Semua pengguna</option><option value="visitor">Pengunjung saja</option><option value="liver">Liver saja</option></select></div>
      <div class="field"><label>Isi pengumuman</label><textarea id="bct" maxlength="1000" placeholder="Contoh: Promo malam ini! Beli 100 token bonus 20 token 🎉"></textarea></div>
      <button class="btn primary block" id="bcs">Kirim</button></div></div>`;
  $$('[data-cp]', box).forEach((e) => (e.onclick = () => { navigator.clipboard?.writeText(e.dataset.cp); toast('Link disalin', 'ok'); }));
  $('#bcs', box).onclick = async () => { if (!(await confirmBox('Kirim pengumuman ini?'))) return; try { const r = await api('/admin/broadcast', { body: { text: $('#bct').value, role: $('#bcr').value } }); toast(`Terkirim ke ${r.sent} pengguna`, 'ok'); $('#bct').value = ''; } catch (e) { toast(e.message, 'err'); } };
}
VIEWS['admin-users'] = async (role = '', online = '') => {
  const q = new URLSearchParams({ role, online: online === 'online' ? '1' : '', q: S._uq || '' });
  const { users } = await api('/admin/users?' + q);
  $('#main').innerHTML = `<h1>Pengguna</h1>
    <div class="tabs">${[['', 'Semua'], ['liver', '🎥 Liver'], ['visitor', '👀 Pengunjung']].map(([v, t]) => `<button data-r="${v}" class="${role === v ? 'on' : ''}">${t}</button>`).join('')}
      <button data-o class="${online ? 'on' : ''}">🟢 Hanya yang online</button></div>
    <div class="row" style="margin-bottom:14px"><input class="input" id="uq" placeholder="Cari nama, email, atau no WA..." value="${esc(S._uq || '')}"><button class="btn" id="us">Cari</button></div>
    <div class="card tblwrap"><p class="small muted" style="margin-top:0">${users.length} pengguna</p>${users.length ? `<table class="tbl"><tr><th>Pengguna</th><th>Kontak</th><th>Role</th><th>Token</th><th>Status</th><th></th></tr>
      ${users.map((u) => `<tr><td><div class="row" style="gap:10px">${avatar(u, 'sm')}<div><b>${esc(u.name)}</b><div class="small muted">${genderName[u.gender]} · daftar ${new Date(u.created_at).toLocaleDateString('id-ID')}</div></div></div></td>
      <td class="small">${u.email ? `📧 ${esc(u.email)}<br>` : ''}${u.phone ? `<a href="https://wa.me/${esc(u.phone)}" target="_blank">📱 +${esc(u.phone)}</a>` : ''}</td>
      <td><span class="chip">${roleName[u.role]}</span></td>
      <td>${u.role === 'liver' ? `💰 ${fmtNum(u.earnings)}<div class="small muted">pendapatan</div>` : `🪙 ${fmtNum(u.tokens)}`}</td>
      <td>${u.banned ? '<span class="status rejected">Diblokir</span>' : u.live ? '<span class="chip live">LIVE</span>' : u.online ? '<span class="chip on">● Online</span>' : `<span class="small muted">${u.last_seen ? fmtTime(u.last_seen) : '-'}</span>`}</td>
      <td><div class="row" style="gap:6px"><button class="btn sm primary" data-bonus="${u.id}">🎁 Bonus</button><a class="btn sm" href="#/chat/${u.id}">💬</a>${u.role === 'visitor' ? `<button class="btn sm ${u.free_access ? 'primary' : 'ghost'}" data-free="${u.id}" data-v="${u.free_access ? 0 : 1}" title="Akses semua fitur tanpa token">${u.free_access ? '✅ Akses gratis' : '♾️ Beri akses gratis'}</button>` : ''}<button class="btn sm ghost" data-ban="${u.id}" data-b="${u.banned ? 0 : 1}">${u.banned ? 'Buka' : 'Blokir'}</button></div></td></tr>`).join('')}</table>` : '<div class="empty">Tidak ada data.</div>'}</div>`;
  $$('.tabs [data-r]').forEach((b) => (b.onclick = () => (location.hash = `#/admin-users/${b.dataset.r}${online ? '/online' : ''}`)));
  $('.tabs [data-o]').onclick = () => (location.hash = `#/admin-users/${role}${online ? '' : '/online'}`);
  const search = () => { S._uq = $('#uq').value; render(true); };
  $('#us').onclick = search; $('#uq').onkeydown = (e) => e.key === 'Enter' && search();
  $$('[data-bonus]').forEach((b) => (b.onclick = () => bonusModal(users.find((u) => u.id === +b.dataset.bonus))));
  $$('[data-free]').forEach((b) => (b.onclick = async () => { const on = b.dataset.v === '1'; if (!(await confirmBox(on ? 'Beri akses gratis? Akun ini bisa memakai semua fitur tanpa token, dan liver tidak mendapat pendapatan dari akun ini.' : 'Cabut akses gratis akun ini?'))) return; await api(`/admin/users/${b.dataset.free}/free`, { body: { on } }); render(true); }));
  $$('[data-ban]').forEach((b) => (b.onclick = async () => { if (!(await confirmBox(b.dataset.b === '1' ? 'Blokir pengguna ini?' : 'Buka blokir?'))) return; await api(`/admin/users/${b.dataset.ban}/ban`, { body: { banned: b.dataset.b === '1' } }); render(true); }));
};
function bonusModal(u) {
  modal(`<h2>🎁 Bonus untuk ${esc(u.name)}</h2><p class="muted small">${roleName[u.role]} · ${u.role === 'liver' ? `pendapatan ${fmtNum(u.earnings)}` : `saldo ${fmtNum(u.tokens)}`} token</p>
    ${u.role === 'liver' ? `<div class="field"><label>Masukkan ke</label><select id="tg"><option value="earnings">Pendapatan (bisa dicairkan)</option><option value="tokens">Saldo token</option></select></div>` : ''}
    <div class="field"><label>Jumlah token (pakai minus untuk mengurangi)</label><input class="input" id="bt" type="number" value="10"></div>
    <div class="field"><label>Catatan</label><input class="input" id="bn" value="Bonus dari Headadmin"></div>
    <button class="btn primary block" id="bs">Kirim bonus</button>`, (el, close) => {
    $('#bs', el).onclick = async () => {
      try { await api(`/admin/users/${u.id}/bonus`, { body: { tokens: +$('#bt', el).value, note: $('#bn', el).value, target: $('#tg', el)?.value } }); toast('Bonus terkirim', 'ok'); close(); render(true); } catch (e) { toast(e.message, 'err'); }
    };
  });
}
VIEWS['admin-orders'] = async (status = 'pending') => {
  const { orders } = await api('/admin/orders?status=' + status);
  $('#main').innerHTML = `<h1>Pesanan Token</h1>
    <div class="tabs">${[['pending', '⏳ Menunggu'], ['approved', '✅ Berhasil'], ['rejected', '❌ Ditolak'], ['all', 'Semua']].map(([v, t]) => `<button data-s="${v}" class="${status === v ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="card tblwrap">${orders.length ? `<table class="tbl"><tr><th>#</th><th>Pembeli</th><th>Token</th><th>Total</th><th>Bukti</th><th>Status</th></tr>${orders.map((o) => `<tr>
      <td>${o.id}<div class="small muted">${fmtTime(o.created_at)}</div></td><td><b>${esc(o.name)}</b><div class="small muted">${esc(o.email || '+' + o.phone)}</div></td>
      <td>🪙 ${fmtNum(o.tokens)}</td><td>${rp(o.amount)}<div class="small muted">${o.method.toUpperCase()}</div></td>
      <td>${o.proof ? `<img src="${esc(o.proof)}" style="width:54px;height:54px;object-fit:cover;border-radius:8px;cursor:pointer" data-img="${o.id}">` : '<span class="small muted">belum</span>'}</td>
      <td>${o.status === 'pending' ? `<div class="row" style="gap:6px"><button class="btn sm green" data-ok="${o.id}">Setujui</button><button class="btn sm ghost" data-no="${o.id}">Tolak</button></div>` : `<span class="status ${o.status}">${o.status}</span>`}</td></tr>`).join('')}</table>` : '<div class="empty">Tidak ada pesanan.</div>'}</div>`;
  $$('.tabs button').forEach((b) => (b.onclick = () => (location.hash = '#/admin-orders/' + b.dataset.s)));
  $$('[data-img]').forEach((i) => (i.onclick = () => modal(`<img src="${i.src}" style="width:100%;border-radius:12px">`)));
  $$('[data-ok]').forEach((b) => (b.onclick = async () => { if (!(await confirmBox('Setujui pesanan & tambahkan token?'))) return; await api('/admin/orders/' + b.dataset.ok, { body: { action: 'approve' } }); toast('Token ditambahkan', 'ok'); render(true); }));
  $$('[data-no]').forEach((b) => (b.onclick = () => modal(`<h3>Tolak pesanan #${b.dataset.no}</h3><div class="field"><label>Alasan (opsional)</label><input class="input" id="rn" placeholder="Bukti transfer tidak valid"></div><button class="btn red block" id="rs">Tolak pesanan</button>`, (el, close) => {
    $('#rs', el).onclick = async () => { await api('/admin/orders/' + b.dataset.no, { body: { action: 'reject', note: $('#rn', el).value } }); close(); render(true); };
  })));
};
VIEWS['admin-withdrawals'] = async () => {
  const { withdrawals } = await api('/admin/withdrawals');
  $('#main').innerHTML = `<h1>Pencairan Liver</h1><p class="muted">Transfer manual ke rekening liver, lalu tandai sudah dibayar.</p>
    <div class="card tblwrap">${withdrawals.length ? `<table class="tbl"><tr><th>Tanggal</th><th>Liver</th><th>Token</th><th>Transfer</th><th>Rekening</th><th>Status</th></tr>${withdrawals.map((w) => `<tr>
      <td>${fmtTime(w.created_at)}</td><td><b>${esc(w.name)}</b><div class="small muted">${esc(w.email || '+' + w.phone)}</div></td><td>${fmtNum(w.tokens)}</td><td><b>${rp(w.amount)}</b></td><td class="small">${esc(w.bank_info)}</td>
      <td>${w.status === 'pending' ? `<div class="row" style="gap:6px"><button class="btn sm green" data-paid="${w.id}">Sudah dibayar</button><button class="btn sm ghost" data-rej="${w.id}">Tolak</button></div>` : `<span class="status ${w.status}">${w.status}</span>`}</td></tr>`).join('')}</table>` : '<div class="empty">Belum ada pengajuan.</div>'}</div>`;
  $$('[data-paid]').forEach((b) => (b.onclick = async () => { if (!(await confirmBox('Tandai sudah ditransfer?'))) return; await api('/admin/withdrawals/' + b.dataset.paid, { body: { action: 'paid' } }); render(true); }));
  $$('[data-rej]').forEach((b) => (b.onclick = async () => { if (!(await confirmBox('Tolak & kembalikan token ke liver?'))) return; await api('/admin/withdrawals/' + b.dataset.rej, { body: { action: 'reject' } }); render(true); }));
};
VIEWS['admin-sessions'] = async () => {
  const { sessions } = await api('/admin/sessions');
  $('#main').innerHTML = `<h1>Riwayat Sesi</h1><div class="card tblwrap">${sessions.length ? `<table class="tbl"><tr><th>Waktu</th><th>Jenis</th><th>Liver</th><th>Penonton/Penelepon</th><th>Menit</th><th>Gratis</th><th>Token</th></tr>${sessions.map((s) => `<tr>
    <td>${fmtTime(s.started_at)}</td><td>${s.kind === 'call' ? '📹 Call' : '🔴 Live'}</td><td>${esc(s.liver_name)}</td><td>${esc(s.payer_name || '-')}</td><td>${s.minutes}</td><td>${s.free_minutes}</td><td>🪙 ${s.tokens}</td></tr>`).join('')}</table>` : '<div class="empty">Belum ada sesi.</div>'}</div>`;
};
// Headadmin: upload video panjang/sedang, potong jadi beberapa cuplikan (tanpa re-encode: cuplikan = rentang waktu)
VIEWS['admin-media'] = (openId) => adminMediaPage(openId, false);
VIEWS['admin-clipper'] = (openId) => adminMediaPage(openId, true);
// simpan potongan dalam beberapa kiriman (server menerima 2000 per kiriman), lalu hapus video asli
async function saveClips(mediaId, clips, onProg) {
  for (let i = 0; i < clips.length; i += 2000) { onProg?.(i, clips.length); await api('/admin/clips', { body: { media_id: mediaId, clips: clips.slice(i, i + 2000) } }); }
  if (clips.length) await api(`/admin/media/${mediaId}/archive`, { body: {} }).catch(() => {});
}
async function adminMediaPage(openId, clipper) {
  const route = clipper ? 'admin-clipper' : 'admin-media';
  const res = await api('/admin/media'), { livers, channels = [], rec_rate } = res;
  const media = clipper ? res.media : res.media.filter((m) => m.clips.length);
  const sources = res.media.filter((m) => !m.archived);
  const liverOpts = (sel) => `<option value="">JVC (resmi)</option>${channels.length ? `<optgroup label="📺 Kanal video">${channels.map((l) => `<option value="${l.id}" ${+sel === l.id ? 'selected' : ''}>📺 ${esc(l.name)}${l.hidden ? ' (disembunyikan)' : ''}</option>`).join('')}</optgroup>` : ''}
    <optgroup label="🎥 Liver (dapat token)">${livers.map((l) => `<option value="${l.id}" ${+sel === l.id ? 'selected' : ''}>${esc(l.name)}</option>`).join('')}</optgroup>`;
  liverOpts.rate = rec_rate;
  liverOpts.picker = (id, sel = []) => ownerPicker(id, channels, livers, sel);
  liverOpts.hostIds = channels.filter((c) => c.free).map((c) => c.id);
  const clipRows = (m) => m.clips.length ? `<div class="tblwrap" style="margin-top:10px"><table class="tbl"><tr><th class="ckcol"><input type="checkbox" class="ck" data-ckall="${m.id}" title="Pilih semua"></th><th>Potongan</th><th>Rentang</th><th>Durasi</th><th>Tampil di</th><th>🪙/mnt</th><th>Ditonton</th><th>Status</th><th></th></tr>${m.clips.map((c) => `<tr class="${c.published ? '' : 'draft'}"><td class="ckcol"><input type="checkbox" class="ck" data-ck="${c.id}" data-m="${m.id}"></td><td>${esc(c.title)}</td><td>${fmtDur(c.start_s)} – ${fmtDur(c.end_s)}</td><td>${fmtDur(c.end_s - c.start_s)}</td><td>${esc(c.liver_name || 'JVC')}</td><td>${c.rate || `<span class="muted">${rec_rate}</span>`}</td><td>${c.views}</td><td><div class="row" style="gap:4px;flex-wrap:wrap">${c.published ? '<span class="chip pub">Tayang</span>' : '<span class="chip draftc">Disembunyikan</span>'}${c.published && c.in_feed ? '<span class="chip feedc">Di Feed</span>' : ''}</div></td>
      <td class="row" style="gap:4px;flex-wrap:wrap"><button class="btn sm ${c.published ? 'ghost' : 'primary'}" data-pub="${c.id}" data-v="${c.published ? 0 : 1}">${c.published ? 'Sembunyikan' : 'Tampilkan'}</button>
      ${c.published ? `<button class="btn sm ghost" data-feed="${c.id}" data-v="${c.in_feed ? 0 : 1}">${c.in_feed ? 'Keluarkan dari Feed' : 'Bagikan ke Feed'}</button>` : ''}<button class="btn sm ghost" data-edc="${c.id}">Ubah</button><button class="btn sm ghost" data-delc="${c.id}">Hapus</button></td></tr>`).join('')}</table></div>` : '<div class="small muted" style="margin-top:8px">Belum ada potongan.</div>';
  const resultCards = (list) => list.map((m) => `<div class="card" style="margin-bottom:12px"><div class="row between wrap"><div><b>${esc(m.title || 'Tanpa judul')}</b>
      <div class="small muted">${m.archived ? '✂️ Hasil clipper' : m.kind === 'live' ? '⏺ Rekaman live' : '⬆️ Upload'} · ${m.clips.length} potongan · total ${fmtDur(m.duration)}${m.archived ? '' : ` · ${(m.size / 1048576).toFixed(1)} MB`} · ${fmtTime(m.created_at)}</div></div>
      <div class="row" style="gap:6px">${clipper && !m.archived ? `<button class="btn sm primary" data-cut="${m.id}">✂️ Potong lagi</button>` : ''}${m.clips.length ? `<button class="btn sm" data-mkdrama="${m.id}">🎞️ Jadikan drama</button>` : ''}<button class="btn sm ghost" data-delm="${m.id}">Hapus semua</button></div></div>
      ${clipRows(m)}</div>`).join('');
  if (clipper) {
    const waiting = sources.filter((m) => !m.clips.length), done = res.media.filter((m) => m.clips.length);
    $('#main').innerHTML = `<h1>✂️ Clipper</h1>
    <p class="muted">Pilih video dari file manager, potong per detik / per menit, dengan AI, atau manual. Hasil potongan langsung bisa ditampilkan, disembunyikan, dihapus, dijadikan drama, atau diposting di kanal / Host Hiburan / liver. Video ini selalu berlabel <b>REKAMAN/CUPLIKAN</b>, bukan siaran langsung. Setelah dipotong, <b>video asli dihapus dari daftar</b>: filenya hanya disimpan selama masih ada potongan / episode yang memakainya, dan terhapus otomatis begitu potongan terakhir dihapus.</p>
    <div class="card"><h3>1. Pilih video</h3>
      <div class="field"><label>File video dari file manager (mp4/webm/mov/mkv)</label><input type="file" accept="video/mp4,video/webm,video/quicktime,video/3gpp,video/x-matroska,.mp4,.webm,.mov,.3gp,.mkv,.m4v" id="vf" class="input"></div>
      <div class="field"><label>Judul</label><input class="input" id="vt" placeholder="Judul video"></div>
      <h3 style="margin-top:6px">2. Cara memotong</h3>
      <div class="cutmode" id="vmode" style="grid-template-columns:repeat(3,1fr)"><button type="button" class="on" data-vm="auto">⏱ Detik/menit</button><button type="button" data-vm="ai">✨ AI</button><button type="button" data-vm="man">✂️ Manual</button></div>
      <div class="field" id="vauto"><label>Potong tiap</label><div class="row" style="gap:6px"><input class="input" type="number" id="va" min="1" value="30"><select id="vau" class="unitsel"><option value="1" selected>detik</option><option value="60">menit</option></select></div><div class="small muted" id="vprev"></div></div>
      <div class="small muted hidden" id="vmhint" style="margin:6px 0 10px">Setelah upload selesai, editor potong terbuka otomatis.</div>
      <div id="vopts"><h3 style="margin-top:6px">3. Tampilkan di mana</h3>
      ${liverOpts.picker('vl', [''])}
      <div class="field"><label>Tarif token/menit (kosong = default ${rec_rate}; Host Hiburan selalu gratis)</label><input class="input" type="number" id="vr" min="1" placeholder="default ${rec_rate}"></div>
      <div class="pubopts"><label class="check"><input type="checkbox" id="vpub" checked> <b>Langsung tampil</b> untuk semua user (hapus centang = disembunyikan dulu)</label>
      <label class="check"><input type="checkbox" id="vfeed"> Bagikan juga ke <b>Feed</b></label></div></div>
      <button class="btn primary block" id="vu" style="margin-top:10px">⬆️ Upload &amp; potong</button><div class="small muted" id="vp" style="margin-top:8px"></div></div>
    ${waiting.length ? `<div class="section"><h2>Menunggu dipotong</h2></div>${waiting.map((m) => `<div class="card row between wrap" style="margin-bottom:10px"><div><b>${esc(m.title || 'Tanpa judul')}</b><div class="small muted">${m.kind === 'live' ? '⏺ Rekaman live' : '⬆️ Upload'} · ${fmtDur(m.duration)} · ${(m.size / 1048576).toFixed(1)} MB</div></div>
      <div class="row" style="gap:6px"><button class="btn sm primary" data-cut="${m.id}">✂️ Potong</button><button class="btn sm ghost" data-delm="${m.id}">Hapus</button></div></div>`).join('')}` : ''}
    <div class="section"><h2>Hasil potongan</h2></div>
    ${done.length ? resultCards(done) : '<div class="card empty"><div class="big">✂️</div>Belum ada hasil potongan.</div>'}`;
  } else $('#main').innerHTML = `<h1>Video &amp; Kanal</h1>
    <div class="card" style="margin-bottom:14px"><div class="row between wrap"><h3 style="margin:0">📺 Kanal video resmi</h3><button class="btn sm primary" id="chNew">+ Kanal baru</button></div>
      <p class="small muted">Centang <b>Host Hiburan</b> agar video kanal gratis ditonton (tampil di bagian "Host Hiburan" di Beranda). Kanal adalah akun resmi berisi video unggahan Headadmin (nama samaran boleh). Di aplikasi kanal selalu berlabel <b>KANAL VIDEO</b>, tidak pernah tampil online/live dan tidak bisa di-video call atau dichat. Token dari video kanal masuk ke Headadmin.</p>
      ${channels.length ? `<div class="tblwrap"><table class="tbl"><tr><th>Kanal</th><th>Video</th><th>Ditonton</th><th>Status</th><th></th></tr>${channels.map((c) => `<tr><td>📺 ${esc(c.name)}</td><td>${c.clips}</td><td>${c.views}</td><td>${c.hidden ? 'Disembunyikan' : 'Tampil'}${c.free ? ' · 🎁 Gratis' : ''}</td><td><button class="btn sm ghost" data-ched="${c.id}">Ubah</button></td></tr>`).join('')}</table></div>` : '<div class="small muted">Belum ada kanal. Buat misalnya "JVC Pilihan".</div>'}</div>
    ${await rbAdminCard(channels, media.flatMap((m) => m.clips))}
    <div class="row between wrap" style="margin:6px 0"><p class="muted" style="margin:0">Upload dan potong video sekarang ada di menu <b>✂️ Clipper</b>. Di sini daftar video yang sudah tayang / disembunyikan.</p><a class="btn sm primary" href="#/admin-clipper">✂️ Buka Clipper</a></div>
    <div class="section"><h2>Daftar video</h2></div>
    ${media.length ? resultCards(media) : '<div class="card empty"><div class="big">🎬</div>Belum ada video. Upload &amp; potong di ✂️ Clipper.</div>'}`;
  if (clipper) {
    let vmode = 'auto';
    const prev = () => { const ev = +$('#va').value * +$('#vau').value, f = $('#vf').files[0]; $('#vprev').textContent = ev > 0 ? `Setiap potongan tepat ${fmtDur(ev)}${f && f._dur ? ` → ${splitRanges(f._dur, ev).length} potongan (sisa terakhir ${fmtDur(f._dur - splitRanges(f._dur, ev).slice(-1)[0][0])})` : ''}.` : 'Isi panjang tiap potongan.'; };
    $('#va').oninput = prev; $('#vau').onchange = prev;
    $('#vf').onchange = async () => { const f = $('#vf').files[0]; if (!f) return; if (!$('#vt').value) $('#vt').value = f.name.replace(/\.[^.]+$/, ''); f._meta = videoMeta(f); f._dur = (await f._meta).duration; prev(); };
    prev();
    $$('[data-vm]').forEach((bt) => (bt.onclick = () => { vmode = bt.dataset.vm; $$('[data-vm]').forEach((x) => x.classList.toggle('on', x === bt)); $('#vauto').classList.toggle('hidden', vmode !== 'auto'); $('#vopts').classList.toggle('hidden', vmode !== 'auto'); $('#vmhint').classList.toggle('hidden', vmode === 'auto'); }));
    $('#vu').onclick = async () => {
      const f = $('#vf').files[0]; if (!f) return toast('Pilih file video dulu', 'err');
      const every = +$('#va').value * +$('#vau').value;
      if (vmode === 'auto' && !(every >= 1)) return toast('Isi panjang tiap potongan (minimal 1 detik)', 'err');
      const btn = $('#vu'); btn.disabled = true; btn.textContent = 'Sedang mengupload…';
      const ui = upUI($('#vp'), `Mengupload ${f.name}`);
      try {
        const metaP = f._meta || videoMeta(f);
        const title = $('#vt').value || f.name.replace(/\.[^.]+$/, '');
        const id = await uploadMedia(f, { title, info: metaP }, (p, i) => ui.set(p, i), { ctl: ui.ctl });
        const meta = await metaP; ui.done('Upload selesai ✓');
        if (vmode !== 'auto' || !(meta.duration > 0)) {
          if (vmode === 'auto') toast('Durasi video tidak terbaca, potong manual ya', 'err');
          location.hash = `#/admin-clipper/${id}?m=${vmode === 'auto' ? 'man' : vmode}`; return;
        }
        const owners = pickedOwners(document, 'vl'), rate = +$('#vr').value || null, published = $('#vpub').checked, in_feed = published && $('#vfeed').checked;
        const parts = splitRanges(meta.duration, every);
        const clips = parts.flatMap(([a, b], i, arr) => owners.map((liver_id) => ({ title: arr.length > 1 ? `${title} (bagian ${i + 1})` : title, start_s: a, end_s: b, liver_id, rate, published, in_feed, thumb: i === 0 ? meta.thumb : '' })));
        btn.textContent = 'Menyimpan potongan…';
        await saveClips(id, clips, (i, n) => (btn.textContent = `Menyimpan potongan ${i}/${n}…`));
        toast(`Selesai: ${parts.length} potongan × ${fmtDur(every)}${owners.length > 1 ? ` di ${owners.length} tempat` : ''}. Video asli dihapus dari daftar.`, 'ok');
        render(true);
      } catch (e) { toast(e.message, 'err'); ui.remove(); btn.disabled = false; btn.textContent = '⬆️ Upload & potong'; }
    };
  }
  const hostIds = channels.filter((c) => c.free).map((c) => c.id);
  if (clipper) bindPicker(document, 'vl', hostIds); else bindRbAdmin(document);
  // isi thumbnail yang masih kosong/hitam dari frame video asli (di latar belakang)
  (async () => {
    const all = media.flatMap((m) => m.clips.map((c) => ({ m, c }))), todo = [];
    for (const x of all) { if (todo.length >= 30) break; if (!x.c.has_thumb || (await thumbIsDark(x.c.thumb))) todo.push(x); }
    const urls = {};
    for (const { m, c } of todo) {
      if (S.route !== route) return;
      try {
        urls[m.id] = urls[m.id] || API() + (await api(`/admin/media/${m.id}/ticket`)).url;
        const th = await thumbAt(urls[m.id], c.start_s + Math.min(2, (c.end_s - c.start_s) * 0.3), c.end_s);
        if (th) await api('/admin/clips/' + c.id, { method: 'PUT', body: { thumb: th } });
      } catch {}
    }
  })();
  $$('[data-mkdrama]').forEach((b) => (b.onclick = () => clipsToDrama(media.find((m) => m.id === +b.dataset.mkdrama))));
  bulkClips(media, liverOpts, hostIds, rec_rate);
  $$('[data-delm]').forEach((b) => (b.onclick = async () => {
    if (!(await confirmBox('Hapus video ini beserta semua cuplikannya?'))) return;
    try { await api('/admin/media/' + b.dataset.delm, { method: 'DELETE' }); }
    catch (e) { if (!/drama/.test(e.message) || !(await confirmBox(e.message + '. Episode itu juga akan dihapus dari drama. Lanjutkan?'))) return toast(e.message, 'err'); await api('/admin/media/' + b.dataset.delm + '?force=1', { method: 'DELETE' }); }
    render(true);
  }));
  $$('[data-pub]').forEach((b) => (b.onclick = async () => { try { await api('/admin/clips/' + b.dataset.pub, { method: 'PUT', body: { published: +b.dataset.v } }); toast(+b.dataset.v ? 'Video tayang untuk semua user' : 'Video disembunyikan (draf)', 'ok'); render(true); } catch (e) { toast(e.message, 'err'); } }));
  $$('[data-feed]').forEach((b) => (b.onclick = async () => { try { await api('/admin/clips/' + b.dataset.feed, { method: 'PUT', body: { in_feed: +b.dataset.v } }); toast(+b.dataset.v ? 'Muncul di Feed semua user' : 'Dikeluarkan dari Feed', 'ok'); render(true); } catch (e) { toast(e.message, 'err'); } }));
  $$('[data-delc]').forEach((b) => (b.onclick = async () => { if (await confirmBox('Hapus cuplikan ini?')) { await api('/admin/clips/' + b.dataset.delc, { method: 'DELETE' }); render(true); } }));
  $$('[data-cut]').forEach((b) => (b.onclick = () => cutEditor(media.find((m) => m.id === +b.dataset.cut), liverOpts)));
  const allClips = media.flatMap((m) => m.clips);
  $$('[data-edc]').forEach((b) => (b.onclick = () => {
    const c = allClips.find((x) => x.id === +b.dataset.edc);
    modal(`<h2>Ubah video</h2><div class="field"><label>Judul</label><input class="input" id="et" value="${esc(c.title)}"></div>
      ${liverOpts.picker('el', [c.liver_id ?? ''])}
      <div class="field"><label>Tarif token/menit (kosong = default ${rec_rate})</label><input class="input" type="number" min="1" id="er" value="${c.rate || ''}"></div>
      <label class="check"><input type="checkbox" id="epub" ${c.published ? 'checked' : ''}> Tayang untuk semua user</label>
      <label class="check"><input type="checkbox" id="efeed" ${c.in_feed ? 'checked' : ''}> Bagikan juga ke Feed</label>
      <button class="btn primary block" id="es">Simpan</button>`, (el, close) => {
      bindPicker(el, 'el', hostIds);
      $('#es', el).onclick = async () => { try {
        const [first, ...more] = pickedOwners(el, 'el');
        await api('/admin/clips/' + c.id, { method: 'PUT', body: { title: $('#et', el).value, liver_id: first, rate: +$('#er', el).value || null, published: $('#epub', el).checked, in_feed: $('#efeed', el).checked } });
        if (more.length) await api(`/admin/clips/${c.id}/copy`, { body: { liver_ids: more } }); toast('Disimpan', 'ok'); close(); render(true); } catch (e) { toast(e.message, 'err'); } };
    });
  }));
  const chForm = (c = {}) => modal(`<h2>${c.id ? 'Ubah kanal' : 'Kanal video baru'}</h2>
    <div class="field"><label>Nama kanal (boleh nama samaran)</label><input class="input" id="cn" maxlength="40" value="${esc(c.name || '')}" placeholder="JVC Pilihan"></div>
    <div class="field"><label>Deskripsi</label><input class="input" id="cb" maxlength="300" value="${esc(c.bio || '')}" placeholder="Kumpulan video pilihan"></div>
    <div class="field"><label>Foto kanal</label><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,.jpg,.jpeg,.png,.webp,.gif,.heic" id="ca" class="input"></div>
    <label class="row" style="gap:10px;margin-bottom:12px;cursor:pointer"><input type="checkbox" id="cfree" ${c.free ? 'checked' : ''} style="width:20px;height:20px"> 🎉 Host Hiburan: semua videonya GRATIS ditonton (tanpa token)</label>
    ${c.id ? `<label class="row" style="gap:10px;margin-bottom:12px;cursor:pointer"><input type="checkbox" id="ch" ${c.hidden ? 'checked' : ''} style="width:20px;height:20px"> Sembunyikan kanal</label>` : ''}
    <button class="btn primary block" id="cs">Simpan</button>`, (el, close) => {
    let av;
    $('#ca', el).onchange = async (e) => { const f = e.target.files[0]; if (f) av = await readImage(f, 400, 0.85); };
    $('#cs', el).onclick = async () => {
      const body = { name: $('#cn', el).value, bio: $('#cb', el).value, hidden: $('#ch', el)?.checked, free: $('#cfree', el).checked }; if (av) body.avatar = av;
      try { await api('/admin/channels' + (c.id ? '/' + c.id : ''), { method: c.id ? 'PUT' : 'POST', body }); toast('Kanal disimpan', 'ok'); close(); render(true); } catch (e) { toast(e.message, 'err'); }
    };
  });
  if (!clipper) { $('#chNew').onclick = () => chForm(); $$('[data-ched]').forEach((b) => (b.onclick = () => chForm(channels.find((c) => c.id === +b.dataset.ched)))); }
  if (openId) { const [idp, qs] = String(openId).split('?'); const m = sources.find((x) => x.id === +idp); if (clipper && m) cutEditor(m, liverOpts, new URLSearchParams(qs || '').get('m')); }
}
function videoMeta(file) {
  return new Promise((ok) => {
    const v = document.createElement('video'); v.preload = 'metadata'; v.muted = true; v.src = URL.createObjectURL(file);
    const done = (thumb) => { ok({ duration: isFinite(v.duration) ? v.duration : 0, thumb }); URL.revokeObjectURL(v.src); };
    v.onloadedmetadata = () => { v.currentTime = Math.min(3, (v.duration || 0) / 3); };
    v.onseeked = () => done(grabThumb(v));
    v.onerror = () => done('');
    setTimeout(() => done(''), 15000);
  });
}
// Pilih banyak tujuan tayang (centang): JVC resmi, host/kanal, liver. Satu potongan per tujuan.
function ownerPicker(id, channels, livers, sel = []) {
  const ss = new Set(sel.map((x) => String(x ?? '')));
  const box = (v, label, extra = '') => `<label class="opick ${ss.has(String(v)) ? 'on' : ''}"><input type="checkbox" value="${v}" ${ss.has(String(v)) ? 'checked' : ''}><span>${label}</span>${extra}</label>`;
  const hosts = channels.filter((c) => c.free), ch = channels.filter((c) => !c.free);
  return `<div class="opicker" id="${id}">
    <div class="row between" style="gap:8px"><b class="small">Tayangkan di (bisa pilih lebih dari satu)</b><span class="small"><a href="javascript:void 0" data-oall>Semua host</a> · <a href="javascript:void 0" data-onone>Kosongkan</a></span></div>
    <div class="ogrp">${box('', 'JVC (resmi)')}</div>
    ${hosts.length ? `<div class="olbl">🎉 Host Hiburan (gratis)</div><div class="ogrp">${hosts.map((c) => box(c.id, esc(c.name), c.hidden ? ' <small>(disembunyikan)</small>' : '')).join('')}</div>` : ''}
    ${ch.length ? `<div class="olbl">📺 Kanal video</div><div class="ogrp">${ch.map((c) => box(c.id, esc(c.name), c.hidden ? ' <small>(disembunyikan)</small>' : '')).join('')}</div>` : ''}
    ${livers.length ? `<div class="olbl">🎥 Liver (dapat token)</div><div class="ogrp">${livers.map((l) => box(l.id, esc(l.name))).join('')}</div>` : ''}</div>`;
}
function bindPicker(root, id, hostIds) {
  const el = $('#' + id, root); if (!el) return;
  const sync = () => $$('label.opick', el).forEach((l) => l.classList.toggle('on', $('input', l).checked));
  el.addEventListener('change', sync);
  $('[data-oall]', el).onclick = () => { $$('input', el).forEach((i) => { if (hostIds.includes(+i.value)) i.checked = true; }); sync(); };
  $('[data-onone]', el).onclick = () => { $$('input', el).forEach((i) => (i.checked = false)); sync(); };
}
const pickedOwners = (root, id) => { const v = $$(`#${id} input:checked`, root).map((i) => (i.value ? +i.value : null)); return v.length ? v : [null]; };
// Thumbnail dari frame asli video: lompat ke detik t, lewati frame hitam/gelap.
function thumbAt(src, t, end) {
  const pts = [t]; if (end > t) { const len = end - t; pts.push(t + len * 0.35, t + len * 0.65, t + len * 0.15, t + len * 0.85); }
  return new Promise((ok) => {
    const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.preload = 'auto'; v.playsInline = true;
    let i = 0, best = '', bestL = -1, done = false;
    const fin = () => { if (done) return; done = true; try { v.pause(); v.src = ''; } catch {} ok(bestL >= 18 ? best : ''); };
    const shot = () => {
      try {
        const c = document.createElement('canvas'); c.width = 360; c.height = Math.round(360 * (v.videoHeight / v.videoWidth || 1.33));
        const g = c.getContext('2d'); g.drawImage(v, 0, 0, c.width, c.height);
        const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0, n = 0;
        for (let k = 0; k < d.length; k += 40) { sum += d[k] + d[k + 1] + d[k + 2]; n++; }
        const L = sum / n / 3; if (L > bestL) { bestL = L; best = c.toDataURL('image/jpeg', 0.78); }
        if (L > 45 || ++i >= pts.length) return fin();
        v.currentTime = Math.min(Math.max(0, pts[i]), Math.max(0, (v.duration || pts[i]) - 0.2));
      } catch { fin(); }
    };
    // tunggu sampai frame benar-benar tergambar (di HP, frame tepat setelah seek sering masih hitam)
    const after = () => {
      if ('requestVideoFrameCallback' in v) v.play().then(() => v.requestVideoFrameCallback(() => { v.pause(); setTimeout(shot, 30); })).catch(() => setTimeout(shot, 300));
      else setTimeout(shot, 300);
    };
    v.onloadedmetadata = () => { v.currentTime = Math.min(Math.max(0, pts[0]), Math.max(0, (v.duration || pts[0]) - 0.2)); };
    v.onseeked = after;
    v.onerror = () => fin();
    setTimeout(fin, 25000);
    v.src = src;
  });
}
// thumbnail gelap/hitam -> dianggap tidak ada
function thumbIsDark(url) {
  return new Promise((ok) => {
    if (!url) return ok(true);
    const im = new Image();
    im.onload = () => { try { const c = document.createElement('canvas'); c.width = 32; c.height = 32; const g = c.getContext('2d'); g.drawImage(im, 0, 0, 32, 32); const d = g.getImageData(0, 0, 32, 32).data; let s2 = 0; for (let k = 0; k < d.length; k += 4) s2 += d[k] + d[k + 1] + d[k + 2]; ok(s2 / (d.length / 4) / 3 < 14); } catch { ok(false); } };
    im.onerror = () => ok(true); im.src = url;
  });
}
function thumbAtOld(src, t) {
  return new Promise((ok) => {
    const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.muted = true; v.preload = 'auto'; v.playsInline = true;
    let tries = 0, best = '', done = false;
    const fin = (x) => { if (done) return; done = true; v.removeAttribute('src'); v.load(); ok(x); };
    const shot = () => {
      try {
        const c = document.createElement('canvas'); c.width = 360; c.height = Math.round(360 * (v.videoHeight / v.videoWidth || 1.33));
        const g = c.getContext('2d'); g.drawImage(v, 0, 0, c.width, c.height);
        const d = g.getImageData(0, 0, c.width, c.height).data; let sum = 0, n = 0;
        for (let i = 0; i < d.length; i += 40) { sum += d[i] + d[i + 1] + d[i + 2]; n++; }
        const img = c.toDataURL('image/jpeg', 0.75); if (!best) best = img;
        if (sum / n / 3 > 28 || ++tries >= 4) return fin(sum / n / 3 > 28 ? img : best);
        v.currentTime = Math.min((v.duration || t + 10) - 0.2, v.currentTime + 2);
      } catch { fin(best); }
    };
    v.onloadedmetadata = () => { v.currentTime = Math.min(Math.max(0, t), Math.max(0, (v.duration || t) - 0.2)); };
    v.onseeked = () => setTimeout(shot, 60);
    v.onerror = () => fin('');
    setTimeout(() => fin(best), 20000);
    v.src = src;
  });
}
function grabThumb(v) { try { const c = document.createElement('canvas'); c.width = 320; c.height = Math.round(320 * (v.videoHeight / v.videoWidth || 1.33)); c.getContext('2d').drawImage(v, 0, 0, c.width, c.height); return c.toDataURL('image/jpeg', 0.7); } catch { return ''; } }
function splitRanges(total, every) {
  const out = []; let a = 0;
  every = Math.max(1, every);
  while (total - a >= 1 || (!out.length && total > 0)) { let b = Math.min(total, a + every); if (total - b < 1) b = total; out.push([+a.toFixed(3), +b.toFixed(3)]); a = b; }
  return out;
}
// ---- Pemotong pintar (AI di browser): putar video cepat tanpa suara keluar, ukur tiap detik:
// energi & perubahan suara (bicara, tawa, musik), gerakan gambar, pergantian adegan, warna. Lalu pilih
// rentang paling menarik dan rapikan titik potong ke jeda suara / pergantian adegan supaya tidak memotong kalimat.
async function aiAnalyze(url, onProg, abort, refresh) {
  const v = document.createElement('video'); v.crossOrigin = 'anonymous'; v.preload = 'auto'; v.playsInline = true;
  const load = (u) => new Promise((ok, err) => { v.onloadedmetadata = ok; v.onerror = () => err(new Error('Video gagal dimuat untuk dianalisis')); v.src = u; });
  await load(url);
  const dur = v.duration; if (!isFinite(dur) || dur <= 0) throw new Error('Durasi video tidak terbaca');
  const ac = new (window.AudioContext || window.webkitAudioContext)(); const an = ac.createAnalyser(); an.fftSize = 2048;
  const gain = ac.createGain(); gain.gain.value = 0; ac.createMediaElementSource(v).connect(an); an.connect(gain); gain.connect(ac.destination);
  const cv = document.createElement('canvas'); cv.width = 64; cv.height = 36; const cx = cv.getContext('2d', { willReadFrequently: true });
  const B = Array.from({ length: Math.ceil(dur) }, () => ({ a: 0, m: 0, c: 0, n: 0, cut: 0 }));
  const buf = new Float32Array(an.fftSize); let prev = null, reached = 0;
  try { await ac.resume(); } catch {}
  const sample = () => {
    const b = B[Math.min(B.length - 1, Math.floor(v.currentTime))];
    an.getFloatTimeDomainData(buf); let e = 0; for (let i = 0; i < buf.length; i += 2) e += buf[i] * buf[i];
    let diff = 0, sat = 0;
    try {
      cx.drawImage(v, 0, 0, 64, 36); const d = cx.getImageData(0, 0, 64, 36).data;
      for (let i = 0; i < d.length; i += 4) { sat += Math.max(d[i], d[i + 1], d[i + 2]) - Math.min(d[i], d[i + 1], d[i + 2]); if (prev) diff += Math.abs(d[i] - prev[i]) + Math.abs(d[i + 1] - prev[i + 1]) + Math.abs(d[i + 2] - prev[i + 2]); }
      prev = d;
    } catch {}
    const px = 64 * 36, md = diff / px / 3;
    b.a += Math.sqrt(e / (buf.length / 2)); b.m += md; b.c += sat / px; b.n++; if (md > 35) b.cut = 1;
    reached = Math.max(reached, v.currentTime);
  };
  // koneksi/tiket putus: ambil link baru lalu lanjut dari posisi terakhir
  const recover = async (t) => { try { await load(await refresh()); v.currentTime = t; await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 15000); }); } catch {} };
  const stopped = () => abort.stop || abort.partial;
  const LONG = dur > 6 * 3600;
  if (!LONG) {
    v.playbackRate = dur > 1200 ? 16 : 8; v.volume = 1;
    await v.play().catch(() => {});
    await new Promise((ok) => {
      let lastT = -1, still = 0;
      const tick = async () => {
        if (stopped() || v.ended || v.currentTime >= dur - 0.15) return ok();
        if (v.currentTime === lastT) { if (++still > 240) { still = 0; prev = null; await recover(v.currentTime); v.playbackRate = dur > 1200 ? 16 : 8; v.play().catch(() => {}); } }
        else { still = 0; lastT = v.currentTime; sample(); }
        onProg(v.currentTime / dur, v.currentTime, dur); setTimeout(tick, 50);
      };
      tick();
    });
  } else {
    // Video sangat panjang: ambil cuplikan pendek tiap S detik di seluruh video (waktu analisis tetap ±30-60 menit berapa pun panjangnya)
    const S = Math.max(10, Math.ceil(dur / 2000)); v.volume = 1;
    for (let t = 0; t < dur - 1 && !stopped(); t += S) {
      v.currentTime = t;
      const ok = await new Promise((r) => { const to = setTimeout(() => r(false), 12000); v.onseeked = () => { clearTimeout(to); r(true); }; });
      if (!ok) await recover(t);
      prev = null; v.playbackRate = 4;
      await v.play().catch(() => {});
      for (let k = 0; k < 9 && !stopped(); k++) { await new Promise((r) => setTimeout(r, 50)); sample(); }
      v.pause();
      onProg(t / dur, t, dur);
    }
  }
  v.pause(); v.removeAttribute('src'); v.load(); ac.close().catch(() => {});
  const upto = abort.partial ? Math.max(30, Math.ceil(reached) + 1) : B.length;
  // isi detik yang tidak tersampel dengan nilai tetangga
  let last = { a: 0, m: 0, c: 0 };
  const sec = B.slice(0, upto).map((b) => (b.n ? (last = { a: b.a / b.n, m: b.m / b.n, c: b.c / b.n, cut: b.cut }) : { ...last, cut: 0 }));
  return { dur: Math.min(dur, upto), sec, audio: sec.some((x) => x.a > 0.002), long: LONG, partial: !!abort.partial };
}
function aiPick({ dur, sec, audio }, len, count) {
  const q = (arr, p) => { const s2 = [...arr].sort((x, y) => x - y); return s2[Math.floor((s2.length - 1) * p)] || 1e-9; };
  const A = sec.map((x) => x.a), M = sec.map((x) => x.m), C = sec.map((x) => x.c);
  const na = q(A, 0.95) || 1e-9, nm = q(M, 0.95) || 1e-9, nc = q(C, 0.95) || 1e-9;
  const score = sec.map((x, i) => {
    const a = Math.min(1.5, x.a / na), m = Math.min(1.5, x.m / nm), c = Math.min(1.5, x.c / nc);
    const va = i ? Math.min(1.5, Math.abs(x.a - sec[i - 1].a) / na) : 0; // suara naik-turun (tawa, teriak, musik)
    return (audio ? 0.4 * a + 0.15 * va : 0) + (audio ? 0.3 : 0.7) * m + 0.1 * c + 0.05 * x.cut - (x.a < na * 0.05 && x.m < nm * 0.05 ? 0.5 : 0);
  });
  len = Math.min(len, Math.floor(dur));
  const pre = [0]; score.forEach((v2) => pre.push(pre[pre.length - 1] + v2));
  const win = []; for (let st = 0; st + len <= sec.length; st++) win.push({ st, v: (pre[st + len] - pre[st]) / len });
  win.sort((x, y) => y.v - x.v);
  const taken = [];
  for (const w of win) {
    if (taken.length >= count) break;
    if (taken.some((t) => w.st < t.st + len + 3 && t.st < w.st + len + 3)) continue;
    taken.push(w);
  }
  for (const w of win) { // video pendek: izinkan klip lebih rapat agar jumlah klip terpenuhi
    if (taken.length >= count) break;
    if (taken.some((t) => w.st < t.st + len && t.st < w.st + len)) continue;
    taken.push(w);
  }
  // rapikan: mulai & selesai di jeda suara / pergantian adegan terdekat
  const quiet = (from, to) => { let best = from, bv = 1e9; for (let t = Math.max(0, from); t <= Math.min(sec.length - 1, to); t++) { const v2 = sec[t].cut ? -1 : sec[t].a; if (v2 < bv) { bv = v2; best = t; } } return best; };
  const out0 = taken.map((w) => {
    let st = quiet(w.st - 3, w.st + 1), en = quiet(w.st + len - 1, w.st + len + 3) + 1;
    en = Math.min(dur, Math.max(en, st + Math.max(5, len * 0.6)));
    let peak = st; for (let t = st; t < en && t < sec.length; t++) if (score[t] > score[peak]) peak = t;
    return { start_s: st, end_s: +en.toFixed(2), peak, score: w.v };
  });
  const best = Math.max(...out0.map((x) => x.score), 0);
  const out = out0.slice().sort((x, y) => x.start_s - y.start_s);
  for (let i = 1; i < out.length; i++) if (out[i].start_s < out[i - 1].end_s) out[i].start_s = Math.ceil(out[i - 1].end_s);
  return out.filter((x) => x.end_s - x.start_s >= 4).sort((x, y) => y.score - x.score);
}
// "1:02:03.5" / "62:03" / "3723" -> detik
function parseTime(t) {
  t = String(t || '').trim().replace(',', '.'); if (!t) return NaN;
  return t.split(':').reduce((acc, x) => acc * 60 + parseFloat(x || 0), 0);
}
const fmtPrec = (s) => { s = Math.max(0, s || 0); const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), x = s - h * 3600 - m * 60; return (h ? h + ':' + String(m).padStart(2, '0') : m) + ':' + x.toFixed(1).padStart(4, '0'); };
// Potong presisi: hasil potongan = rentang waktu dari file asli (tanpa re-encode), jadi gambar, teks di video dan suara tidak berubah sama sekali.
async function cutEditor(m, liverOpts, startMode) {
  const { url } = await api(`/admin/media/${m.id}/ticket`);
  let dur = m.duration || 0, a = 0, b = Math.min(dur || 60, 300), pending = [];
  modal(`<h2>✂️ Potong: ${esc(m.title)}</h2>
    <p class="small muted" style="margin-top:-6px">Durasi ${fmtDur(dur)}. Potongan memakai file asli tanpa diubah: teks di video, gambar dan suara tetap utuh.</p>
    <video id="ce" src="${API() + url}" controls playsinline preload="metadata" style="width:100%;border-radius:12px;background:#000;max-height:42vh"></video>
    <div class="cutmode"><button type="button" class="on" data-cm="ai">✨ Potong dengan AI</button><button type="button" data-cm="man">✂️ Potong manual</button></div>
    <div class="aibox" id="modeAi"><div class="small muted" style="margin-bottom:6px">AI memutar video dengan cepat, menilai suara, gerakan dan pergantian adegan, lalu memilih bagian paling menarik. Tidak ada batas durasi: video puluhan jam juga bisa (video di atas 6 jam dianalisis per bagian, ±30–60 menit). Hasilnya masuk ke daftar potongan di bawah dan bisa diubah sebelum disimpan.</div>
      <div class="row wrap" style="gap:8px;margin-top:8px"><select id="ail" style="flex:1;min-width:110px">${[15, 30, 45, 60, 90].map((x) => `<option value="${x}" ${x === 30 ? 'selected' : ''}>${x} detik/klip</option>`).join('')}</select>
        <select id="ain" style="flex:1;min-width:90px">${[3, 5, 8, 12, 20].map((x) => `<option value="${x}" ${x === 5 ? 'selected' : ''}>${x} klip</option>`).join('')}</select>
        <button class="btn primary sm" id="aigo">✨ Mulai potong AI</button><button class="btn sm hidden" id="aistop">⏹ Hentikan &amp; pakai hasil sejauh ini</button></div>
      <div class="aiprog hidden" id="aip"><i></i></div><div class="small muted" id="ait"></div></div>
    <div id="modeMan" class="hidden"><div class="small muted" style="margin-top:8px">Putar video, tekan "⏺ Di sini" di titik mulai dan titik selesai, lalu "➕ Tambah ke daftar potongan". Ulangi untuk potongan berikutnya.</div>
    <div class="row wrap" style="gap:6px;margin-top:8px;justify-content:center">${[-10, -1, -0.1, 0.1, 1, 10].map((d) => `<button class="btn sm ghost" data-nu="${d}">${d > 0 ? '+' : ''}${d}s</button>`).join('')}<span class="chip" id="cur">0:00.0</span></div>
    <div class="grid g2" style="margin-top:10px">
      <div class="field"><label>Mulai (j:mm:dd.d)</label><div class="row" style="gap:6px"><input class="input" id="ia"><button class="btn sm" id="ma" title="Pakai posisi video">⏺ Di sini</button><button class="btn sm ghost" id="pa" title="Putar dari titik mulai">▶</button></div></div>
      <div class="field"><label>Selesai (j:mm:dd.d)</label><div class="row" style="gap:6px"><input class="input" id="ib"><button class="btn sm" id="mb">⏺ Di sini</button><button class="btn sm ghost" id="pb" title="Putar 3 detik terakhir">▶</button></div></div></div>
    <p class="small" id="rg"></p>
    <div class="grid g2"><div class="field"><label>Judul</label><input class="input" id="ct" value="${esc(m.title)}"></div>
      <div class="field"><label>Tarif token/menit (kosong = default ${liverOpts.rate || ''})</label><input class="input" type="number" min="1" id="cr"></div></div>
    ${liverOpts.picker('cl', [''])}
    <div class="grid g2"><button class="btn block" id="cadd">➕ Tambah ke daftar potongan</button>
      <div class="row" style="gap:6px"><input class="input" type="number" min="1" id="cev" placeholder="tiap ..." style="max-width:100px"><select id="ceu" class="unitsel"><option value="1" selected>detik</option><option value="60">menit</option></select><button class="btn block" id="csplit">Bagi rata</button></div></div></div>
    <div id="cpl" style="margin-top:10px"></div>
    <div class="pubopts"><label class="check"><input type="checkbox" id="cpub" checked> <b>Langsung tayang</b> untuk semua user</label>
      <label class="check"><input type="checkbox" id="cfeed" checked> Bagikan juga ke <b>Feed</b></label>
      <div class="small muted">Hapus centang "Langsung tayang" untuk menyimpan sebagai draf. Bisa diubah kapan saja di Daftar video.</div></div>
    <button class="btn primary block" id="cs" style="margin-top:10px">💾 Simpan semua potongan</button>`, (el, close) => {
    bindPicker(el, 'cl', liverOpts.hostIds || []);
    const v = $('#ce', el);
    if (startMode === 'man') setTimeout(() => $('[data-cm="man"]', el)?.click());
    $$('[data-cm]', el).forEach((bt) => (bt.onclick = () => { $$('[data-cm]', el).forEach((x) => x.classList.toggle('on', x === bt)); $('#modeAi', el).classList.toggle('hidden', bt.dataset.cm !== 'ai'); $('#modeMan', el).classList.toggle('hidden', bt.dataset.cm !== 'man'); }));
    const show = () => {
      $('#ia', el).value = fmtPrec(a); $('#ib', el).value = fmtPrec(b);
      $('#rg', el).innerHTML = `Rentang: <b>${fmtPrec(a)} – ${fmtPrec(b)}</b> (${fmtPrec(b - a)})`;
      $('#cpl', el).innerHTML = pending.length ? `<div class="tblwrap"><table class="tbl"><tr><th>#</th><th>Judul</th><th>Rentang</th><th>Durasi</th><th></th></tr>${pending.map((p, i) => `<tr><td>${i + 1}</td><td><input class="input" data-pt="${i}" value="${esc(p.title)}" style="min-width:140px"></td><td>${fmtPrec(p.start_s)} – ${fmtPrec(p.end_s)}</td><td>${fmtDur(p.end_s - p.start_s)}</td><td><button class="btn sm ghost" data-pv="${i}">▶</button><button class="btn sm ghost" data-px="${i}">✕</button></td></tr>`).join('')}</table></div>` : '<div class="small muted" style="text-align:center;padding:8px">Daftar potongan masih kosong. Pakai "Potong dengan AI" atau "Potong manual". Bila tetap kosong, rentang Mulai–Selesai yang akan disimpan.</div>';
      $$('[data-pt]', el).forEach((x) => (x.oninput = () => (pending[+x.dataset.pt].title = x.value)));
      $$('[data-px]', el).forEach((x) => (x.onclick = () => { pending.splice(+x.dataset.px, 1); show(); }));
      $$('[data-pv]', el).forEach((x) => (x.onclick = () => { const p = pending[+x.dataset.pv]; v.currentTime = p.start_s; v.play(); }));
    };
    show();
    v.onloadedmetadata = () => { if (isFinite(v.duration) && v.duration > 0) { dur = v.duration; if (!m.duration) b = Math.min(dur, 300); } show(); };
    const abort = { stop: false }; const oldClose = close; close = () => { abort.stop = true; oldClose(); };
    $('#aigo', el).onclick = async () => {
      const btn = $('#aigo', el); btn.disabled = true; abort.stop = false; abort.partial = false;
      const stopB = $('#aistop', el); stopB.classList.remove('hidden'); stopB.onclick = () => { abort.partial = true; stopB.disabled = true; };
      const bar = $('#aip', el); bar.classList.remove('hidden'); const t0 = Date.now();
      const refresh = async () => API() + (await api(`/admin/media/${m.id}/ticket`)).url;
      try {
        const res = await aiAnalyze(API() + url, (f, at, total) => { bar.firstChild.style.width = (f * 100).toFixed(1) + '%'; const el2 = (Date.now() - t0) / 1000; $('#ait', el).textContent = `Menganalisis ${(f * 100).toFixed(1)}% · posisi ${fmtDur(at)} dari ${fmtDur(total)} · sisa ±${fmtEta(el2 / Math.max(f, 0.001) - el2) || '…'}`; }, abort, refresh);
        if (abort.stop) return;
        const picks = aiPick(res, +$('#ail', el).value, +$('#ain', el).value);
        const base = $('#ct', el).value || m.title || 'Video';
        for (const [i, pk] of picks.entries()) {
          v.currentTime = pk.peak + 0.5; await new Promise((ok) => { v.onseeked = ok; setTimeout(ok, 2500); });
          pending.push({ title: `${base} · Sorotan ${i + 1}`, start_s: pk.start_s, end_s: pk.end_s, thumb: grabThumb(v) });
        }
        v.onseeked = null; show();
        $('#ait', el).textContent = `Selesai: ${picks.length} klip terbaik ditemukan${res.partial ? ` dari ${fmtDur(res.dur)} pertama` : ''}${res.audio ? '' : ' (video tanpa suara: dinilai dari gerakan)'}. Cek ▶, ubah judul, lalu Simpan.`;
      } catch (e) { toast(e.message, 'err'); $('#ait', el).textContent = ''; }
      btn.disabled = false; bar.classList.add('hidden'); stopB.classList.add('hidden'); stopB.disabled = false;
    };
    v.ontimeupdate = () => ($('#cur', el).textContent = fmtPrec(v.currentTime));
    $$('[data-nu]', el).forEach((x) => (x.onclick = () => { v.pause(); v.currentTime = Math.max(0, Math.min(dur || 1e9, v.currentTime + +x.dataset.nu)); }));
    const clampAB = () => { a = Math.max(0, a); if (dur) b = Math.min(dur, b); };
    $('#ia', el).onchange = () => { const t = parseTime($('#ia', el).value); if (isFinite(t)) { a = t; clampAB(); v.currentTime = a; } show(); };
    $('#ib', el).onchange = () => { const t = parseTime($('#ib', el).value); if (isFinite(t)) { b = t; clampAB(); v.currentTime = b; } show(); };
    $('#ma', el).onclick = () => { a = v.currentTime; if (b <= a) b = Math.min(dur || a + 60, a + 60); show(); };
    $('#mb', el).onclick = () => { if (v.currentTime <= a) return toast('Titik selesai harus setelah titik mulai', 'err'); b = v.currentTime; show(); };
    $('#pa', el).onclick = () => { v.currentTime = a; v.play(); };
    $('#pb', el).onclick = () => { v.currentTime = Math.max(a, b - 3); v.play(); const stop = () => { if (v.currentTime >= b) { v.pause(); v.removeEventListener('timeupdate', stop); } }; v.addEventListener('timeupdate', stop); };
    const base = () => $('#ct', el).value || m.title || 'Video';
    $('#cadd', el).onclick = () => {
      if (!(b > a)) return toast('Rentang tidak valid', 'err');
      pending.push({ title: `${base()}${pending.length ? ` (bagian ${pending.length + 1})` : ''}`, start_s: +a.toFixed(3), end_s: +b.toFixed(3), thumb: grabThumb(v) });
      const len = b - a; a = b; b = Math.min(dur || a + len, a + len); show();
    };
    $('#csplit', el).onclick = () => {
      const ev = +$('#cev', el).value * +$('#ceu', el).value; if (!(ev > 0) || !dur) return toast('Isi panjang tiap bagian', 'err');
      pending = splitRanges(dur, ev).map(([s0, e0], i, arr) => ({ title: arr.length > 1 ? `${base()} (bagian ${i + 1})` : base(), start_s: s0, end_s: e0, thumb: m.thumb || '' })); show();
      toast(`Dibagi jadi ${pending.length} bagian`, 'ok');
    };
    $('#cs', el).onclick = async () => {
      const list = pending.length ? pending : [{ title: base(), start_s: a, end_s: b, thumb: grabThumb(v) }];
      const owners = pickedOwners(el, 'cl'), rate = +$('#cr', el).value || null;
      const sb = $('#cs', el); sb.disabled = true;
      for (const [i, x] of list.entries()) { sb.textContent = `Membuat thumbnail ${i + 1}/${list.length}…`; const th = await thumbAt(API() + url, x.start_s + Math.min(2, (x.end_s - x.start_s) * 0.3), x.end_s); if (th) x.thumb = th; }
      sb.textContent = '💾 Menyimpan…';
      const published = $('#cpub', el).checked, in_feed = published && $('#cfeed', el).checked;
      try { await saveClips(m.id, list.flatMap((x) => owners.map((liver_id) => ({ ...x, liver_id, rate, published, in_feed }))), (i, n) => (sb.textContent = `💾 Menyimpan ${i}/${n}…`)); toast(`${list.length * owners.length} potongan ${published ? 'tayang' + (in_feed ? ' & masuk Feed' : '') : 'disimpan (disembunyikan)'}. Video asli dihapus dari daftar.`, 'ok'); close(); if (/^#\/admin-(media|clipper)\/\d+/.test(location.hash)) location.hash = '#/admin-clipper'; else render(true); } catch (e) { toast(e.message, 'err'); sb.disabled = false; sb.textContent = '💾 Simpan semua potongan'; }
    };
  });
}
VIEWS['admin-settings'] = async () => {
  const { settings: s, growth: G } = await api('/admin/settings');
  let qris = s.qris_image;
  const GL = { welcome_bonus: ['Bonus daftar pengunjung', ' token'], free_minutes: ['Menit gratis live & call / hari', ' mnt'], free_days_new: ['Lama menit gratis untuk pengguna baru', ' hari'], rec_free_minutes: ['Menit gratis nonton rekaman / hari', ' mnt'],
    commission: ['Komisi Headadmin umum', '%'], liver_new_days: ['Masa liver baru', ' hari'], liver_new_commission: ['Komisi untuk liver baru', '%'], first_topup_bonus: ['Bonus beli token pertama', '%'], referral_bonus: ['Bonus ajak teman (masing-masing)', ' token'], min_withdraw: ['Minimal pencairan liver', ' token'] };
  const onGrowth = Object.keys(G).every((k) => String(s[k]) === String(G[k]));
  const growthCard = `<div class="card promo" style="margin-bottom:16px"><div class="row between wrap" style="gap:10px"><div><h3 style="margin:0">🚀 Mode Pertumbuhan ${onGrowth ? '<span class="chip on">Aktif</span>' : ''}</h3>
      <div class="small" style="margin-top:4px">Pengaturan rekomendasi agar liver dan pengguna betah dan cepat bertambah. Semua angka tetap bisa diubah di bawah.</div></div>
      <div class="row" style="gap:8px">${onGrowth ? '' : '<button type="button" class="btn primary" id="pgrow">✨ Pakai pengaturan rekomendasi</button>'}${s.preset_backup ? '<button type="button" class="btn ghost" id="prest">↩ Kembalikan pengaturan sebelumnya</button>' : ''}</div></div>
    <div class="tblwrap" style="margin-top:12px"><table class="tbl"><tr><th>Pengaturan</th><th>Sekarang</th><th>Rekomendasi</th></tr>${Object.keys(G).map((k) => `<tr><td>${GL[k][0]}</td><td>${esc(s[k])}${GL[k][1]}</td><td><b>${G[k]}${GL[k][1]}</b></td></tr>`).join('')}</table></div>
    <details style="margin-top:10px"><summary class="small" style="cursor:pointer;font-weight:700">Dampak ke keuntungan Headadmin</summary><ul class="small" style="margin:8px 0 0;padding-left:18px;line-height:1.6">
      <li><b>Liver baru</b> (${G.liver_new_days} hari pertama) memberi komisi ${G.liver_new_commission}% saja, bukan ${G.commission}%. Keuntungan Anda dari liver baru lebih kecil sementara, tapi tetap untung dan liver lebih semangat live.</li>
      <li><b>Anda tidak pernah keluar uang pribadi.</b> Bonus daftar, bonus beli pertama ${G.first_topup_bonus}%, bonus ajak teman dan bonus dari Headadmin masuk sebagai <b>token bonus</b>. Saat dipakai, bagian liver menjadi <b>poin bonus</b> yang tidak bisa dicairkan (tetap dihitung untuk level &amp; peringkat). Menit gratis juga tidak dibayar ke liver.</li>
      <li>Liver hanya bisa mencairkan pendapatan dari token yang benar-benar dibeli. Ada pengaman tambahan: total pencairan tidak bisa melebihi total uang pembelian token yang sudah Anda konfirmasi.</li>
      <li>Pantau hasilnya di <a href="#/admin-profit" style="color:#d6246e;font-weight:700">Keuntungan</a>. Bila keuntungan terlalu turun, tekan "Kembalikan pengaturan sebelumnya".</li></ul></details></div>`;
  const f = (k, label, type = 'text', hint = '') => `<div class="field"><label>${label}</label><input class="input" name="${k}" type="${type}" value="${esc(s[k])}">${hint ? `<div class="small muted" style="margin-top:4px">${hint}</div>` : ''}</div>`;
  $('#main').innerHTML = `<h1>Pengaturan</h1>${growthCard}<form id="sf"><div class="grid g2 stack">
    <div class="card"><h3>🚀 Pertumbuhan</h3>${f('first_topup_bonus', 'Bonus beli token pertama (%)', 'number', 'Token tambahan saat pembelian pertama dikonfirmasi. 0 = mati.')}${f('referral_bonus', 'Bonus ajak teman (token, masing-masing)', 'number', 'Diberikan ke pengajak & teman setelah teman membeli token pertama kali. 0 = mati.')}
      <div class="grid g2">${f('liver_new_days', 'Masa liver baru (hari)', 'number')}${f('liver_new_commission', 'Komisi liver baru (%)', 'number')}</div><div class="small muted" style="margin-top:-6px">Selama masa ini komisi Headadmin dari liver baru maksimal sebesar angka di atas.</div></div>
    <div class="card"><h3>🪙 Token & harga</h3>${f('token_price', 'Harga 1 token (Rupiah)', 'number')}${f('packages', 'Paket token (pisahkan koma)', 'text', 'Contoh: 10,50,100,250,500')}${f('min_custom', 'Minimal beli token', 'number')}${f('welcome_bonus', 'Bonus token saat daftar (pengunjung)', 'number')}</div>
    <div class="card"><h3>🎁 Gratis untuk pengunjung baru</h3>${f('free_minutes', 'Menit gratis per hari', 'number', 'Berlaku untuk nonton live & video call.')}${f('free_days_new', 'Berlaku berapa hari sejak daftar', 'number', '0 = selamanya untuk semua pengunjung.')}</div>
    <div class="card"><h3>💎 Tier pengunjung (berdasarkan saldo token)</h3>${f('tier_diamond', 'Diamond minimal (token)', 'number')}${f('tier_gold', 'Gold minimal (token)', 'number')}${f('tier_silver', 'Silver minimal (token)', 'number', 'Di bawah Silver = Member.')}</div>
    <div class="card"><h3>🎬 Nonton rekaman &amp; cuplikan</h3>${f('rec_free_minutes', 'Menit gratis per hari', 'number', 'Untuk semua pengunjung.')}${f('rec_rate', 'Token per menit setelah gratis habis', 'number')}</div>
    <div class="card"><h3>🎥 Liver</h3>${f('commission', 'Komisi Headadmin umum (%)', 'number', 'Dipotong dari token yang dibayar penonton ke liver.')}
      <div class="small muted" style="margin:-4px 0 8px">Komisi per jenis (kosongkan = pakai komisi umum):</div>
      <div class="grid g2">${f('commission_live', 'Nonton live (%)', 'number')}${f('commission_call', 'Video call (%)', 'number')}${f('commission_gift', 'Gift (%)', 'number')}${f('commission_rec', 'Rekaman liver (%)', 'number')}${f('commission_cam', 'Cam-to-cam (%)', 'number')}</div>${f('default_live_rate', 'Tarif live default (token/menit)', 'number')}${f('default_call_rate', 'Tarif video call default (token/menit)', 'number')}${f('max_rate', 'Tarif maksimal yang boleh diset liver', 'number')}${f('liver_payout_price', 'Nilai pencairan liver (Rupiah/token)', 'number')}${f('min_withdraw', 'Minimal pencairan (token)', 'number')}</div>
    <div class="card"><h3>🏦 Rekening Headadmin</h3>${f('bank_name', 'Nama bank')}${f('bank_account', 'Nomor rekening')}${f('bank_holder', 'Atas nama')}${f('admin_wa', 'No WhatsApp Headadmin (untuk konfirmasi)', 'text', 'Format 628xxxx')}
      <div class="field"><label>Gambar QRIS</label><div id="qp">${qris ? `<div class="qris"><img src="${esc(qris)}"></div>` : '<span class="small muted">Belum ada</span>'}</div><input type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/heic,.jpg,.jpeg,.png,.webp,.gif,.heic" id="qf" class="input" style="margin-top:8px"></div></div>
    <div class="card"><h3>🏷️ Umum</h3>${f('app_name', 'Nama aplikasi')}</div>
    <div class="card"><h3>🔐 Akun Headadmin</h3><div class="field"><label>Password baru</label><input class="input" type="password" id="np" minlength="6" autocomplete="new-password"></div><button type="button" class="btn block" id="cp">Ganti password</button></div>
    </div><button class="btn primary block" style="margin-top:16px">💾 Simpan pengaturan</button></form>`;
  const pre = async (action) => { try { await api('/admin/settings/preset', { body: { action } }); S.cfg = await api('/config'); toast(action === 'growth' ? 'Mode Pertumbuhan aktif 🚀' : 'Pengaturan sebelumnya dikembalikan', 'ok'); VIEWS['admin-settings'](); } catch (e) { toast(e.message, 'err'); } };
  if ($('#pgrow')) $('#pgrow').onclick = () => pre('growth');
  if ($('#prest')) $('#prest').onclick = async () => { if (await confirmBox('Kembalikan pengaturan sebelum Mode Pertumbuhan?')) pre('restore'); };
  $('#qf').onchange = async (e) => { const fl = e.target.files[0]; if (!fl) return; qris = await readImage(fl, 900, 0.92); $('#qp').innerHTML = `<div class="qris"><img src="${qris}"></div>`; };
  $('#sf').onsubmit = async (e) => {
    e.preventDefault(); const b = Object.fromEntries(new FormData(e.target)); b.qris_image = qris;
    try { await api('/admin/settings', { method: 'PUT', body: b }); S.cfg = await api('/config'); toast('Pengaturan disimpan', 'ok'); } catch (err) { toast(err.message, 'err'); }
  };
  $('#cp').onclick = async () => { try { await api('/me', { method: 'PUT', body: { new_password: $('#np').value } }); toast('Password diganti', 'ok'); $('#np').value = ''; } catch (e) { toast(e.message, 'err'); } };
};

// ------------------------------------------------------------------ Headadmin: Pantau Live (sedang live & riwayat), tonton gratis
VIEWS['admin-lives'] = async (tab) => {
  tab = ['now', 'hist', 'recs'].includes(tab) ? tab : S.ltab || 'now'; S.ltab = tab;
  const d = await api('/admin/lives');
  const dur = (a, b) => { const s = Math.max(0, Math.round(((b || Date.now()) - a) / 1000)); return `${Math.floor(s / 3600) ? Math.floor(s / 3600) + 'j ' : ''}${Math.floor((s % 3600) / 60)}m ${s % 60}d`; };
  const tabs = [['now', `Sedang live (${d.live.length})`], ['hist', `Riwayat live (${d.history.length})`], ['recs', `Rekaman (${d.recordings.length})`]];
  let body = '';
  if (tab === 'now') body = d.live.length ? `<div class="grid g2 stack">${d.live.map((x) => `<div class="card"><div class="row" style="gap:10px">${avatar(x.liver)}<div style="flex:1;min-width:0"><b>${esc(x.liver.name)}</b> <span class="chip live">● LIVE</span><div class="small muted">${esc(x.title)}</div></div></div>
      <div class="grid g3" style="margin:10px 0;gap:8px"><div class="stat" style="padding:10px"><div class="k">Penonton</div><div class="v" style="font-size:20px">${x.viewers}</div><div class="small muted">puncak ${x.peak} · unik ${x.unique_viewers}</div></div>
        <div class="stat" style="padding:10px"><div class="k">Durasi</div><div class="v" style="font-size:20px" data-since="${x.started_at}">${dur(x.started_at)}</div><div class="small muted">mulai ${fmtClock(x.started_at)}</div></div>
        <div class="stat" style="padding:10px"><div class="k">Token</div><div class="v" style="font-size:20px">${fmtNum(x.tokens)}</div><div class="small muted">komisi ${fmtNum(x.admin_cut)}</div></div></div>
      <div class="small muted" style="margin-bottom:8px">${x.sfu ? 'Jalur SFU' : 'Mode langsung'} · ${x.cams ? x.cams + ' cam-to-cam aktif · ' : ''}komentar ${x.chat_off ? 'dimatikan' : 'aktif'}</div>
      <div class="row" style="gap:8px"><a class="btn primary" href="#/live/${x.liver.id}" style="flex:1">▶ Tonton gratis</a><button class="btn red" data-stop="${x.liver.id}">⛔ Hentikan</button></div></div>`).join('')}</div>`
    : '<div class="card empty"><div class="big">📡</div>Tidak ada liver yang sedang live.</div>';
  if (tab === 'hist') body = d.history.length ? `<div class="card"><div class="tblwrap"><table class="tbl"><tr><th>Liver</th><th>Judul</th><th>Mulai</th><th>Durasi</th><th>Penonton puncak / unik</th><th>Token</th><th>Komisi</th><th></th></tr>
      ${d.history.map((h) => `<tr><td>${esc(h.name)}</td><td>${esc(h.title)}${h.ended_by === 'admin' ? ' <span class="chip draftc">dihentikan Headadmin</span>' : ''}</td><td>${fmtTime(h.started_at)}</td><td>${dur(h.started_at, h.ended_at)}</td><td>${h.peak} / ${h.unique_viewers}</td><td>${fmtNum(h.tokens)}</td><td>${fmtNum(h.admin_cut)}</td>
        <td>${h.rec_id ? `<a class="btn sm primary" href="#/rec/${h.rec_id}">▶ Rekaman</a>` : '<span class="small muted">tanpa rekaman</span>'}</td></tr>`).join('')}</table></div></div>`
    : '<div class="card empty">Belum ada riwayat live.</div>';
  if (tab === 'recs') body = d.recordings.length ? `<div class="card"><div class="tblwrap"><table class="tbl"><tr><th>Liver</th><th>Judul</th><th>Durasi</th><th>Ditonton</th><th>Dibuat</th><th></th></tr>
      ${d.recordings.map((c) => `<tr><td>${esc(c.name)}</td><td>${esc(c.title)}</td><td>${fmtDur(c.duration)}</td><td>${c.views}</td><td>${fmtTime(c.created_at)}</td><td><a class="btn sm primary" href="#/rec/${c.id}">▶ Tonton gratis</a></td></tr>`).join('')}</table></div></div>`
    : '<div class="card empty">Belum ada rekaman live.</div>';
  $('#main').innerHTML = `<h1>Pantau Live</h1><p class="muted">Headadmin menonton live dan rekaman liver <b>gratis tanpa token</b>.</p>
    <div class="tabs">${tabs.map(([k, t]) => `<button data-lt="${k}" class="${tab === k ? 'on' : ''}">${t}</button>`).join('')}</div>${body}`;
  $$('[data-lt]').forEach((b) => (b.onclick = () => VIEWS['admin-lives'](b.dataset.lt)));
  $$('[data-stop]').forEach((b) => (b.onclick = async () => { if (await adminStopLive(+b.dataset.stop)) VIEWS['admin-lives'](tab); }));
  clearInterval(VIEWS._lt); VIEWS._lt = setInterval(() => { if (S.route !== 'admin-lives') return clearInterval(VIEWS._lt); $$('[data-since]').forEach((e) => (e.textContent = dur(+e.dataset.since))); }, 1000);
};

// ------------------------------------------------------------------ Headadmin: Keuntungan
const PROFIT_KIND = { live: ['🔴', 'Nonton live'], call: ['📹', 'Video call'], gift: ['🎁', 'Gift'], rec: ['🎬', 'Rekaman & video'], cam: ['📷', 'Cam-to-cam'], movie: ['🎞️', 'Drama / movie'] };
VIEWS['admin-profit'] = async (per = 'month') => {
  const d = await api('/admin/profit?days=30');
  const R = d[per] || d.month;
  const per_t = { today: 'Hari ini', week: '7 hari', month: '30 hari', all: 'Semua' };
  const kpi = (k, v, sub = '') => `<div class="stat"><div class="k">${k}</div><div class="v" style="font-size:24px">${v}</div>${sub ? `<div class="small muted">${sub}</div>` : ''}</div>`;
  const max = Math.max(1, ...d.series.map((x) => x.commission));
  const W = 720, H = 200, bw = W / d.series.length;
  const bars = d.series.map((x, i) => { const h = Math.round((x.commission / max) * (H - 24)); return `<g class="pbar"><rect x="${i * bw}" y="0" width="${bw}" height="${H}" fill="transparent"/><rect x="${i * bw + 1}" y="${H - h}" width="${Math.max(2, bw - 2)}" height="${Math.max(h, x.commission ? 2 : 0)}" rx="3" fill="#d6246e"/>
    <title>${x.day}: komisi ${fmtNum(x.commission)} token (${rp(x.commission * d.token_price)}) · penjualan ${rp(x.sales_rp)} · pencairan ${rp(x.payouts_rp)}</title></g>`; }).join('');
  $('#main').innerHTML = `<h1>Keuntungan Headadmin</h1>
    <div class="row between wrap" style="gap:8px"><div class="tabs" style="margin:0">${Object.entries(per_t).map(([k, t]) => `<button data-per="${k}" class="${per === k ? 'on' : ''}">${t}</button>`).join('')}</div>
      <button class="btn sm ghost" id="pcsv">⬇️ Ekspor CSV</button></div>
    <div class="grid g4" style="margin-top:12px">
      ${kpi('Komisi dari token', `${fmtNum(R.commission_tokens)} 🪙`, `≈ ${rp(R.commission_rp)} · dari ${fmtNum(R.spent_tokens)} token terpakai`)}
      ${kpi('Penjualan token', rp(R.sales_rp), `${fmtNum(R.sales_count)} pesanan · ${fmtNum(R.sales_tokens)} token`)}
      ${kpi('Pencairan ke liver', rp(R.payouts_rp), `${fmtNum(R.payouts_count)} pencairan`)}
      ${kpi('Kas bersih', rp(R.net_cash_rp), 'penjualan − pencairan')}</div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Komisi per hari (30 hari)</h3>
      <svg viewBox="0 0 ${W} ${H + 18}" style="width:100%;height:auto;display:block" role="img" aria-label="Komisi Headadmin per hari">
        <line x1="0" y1="${H}" x2="${W}" y2="${H}" stroke="#e9d5e6"/>${bars}
        <text x="0" y="${H + 14}" font-size="11" fill="#8a6f9e">${d.series[0].day}</text><text x="${W}" y="${H + 14}" font-size="11" fill="#8a6f9e" text-anchor="end">${d.series[d.series.length - 1].day}</text></svg>
      <div class="small muted">Tertinggi ${fmtNum(max)} token/hari. Arahkan atau ketuk batang untuk detail.</div></div>
    <div class="grid g2 stack" style="margin-top:14px">
      <div class="card"><h3 style="margin-top:0">Sumber keuntungan · ${per_t[per]}</h3><div class="tblwrap"><table class="tbl"><tr><th>Sumber</th><th>Komisi</th><th>Dibayar penonton</th><th>Ke liver</th><th>Untuk Anda</th></tr>
        ${Object.entries(PROFIT_KIND).map(([k, [e, t]]) => { const x = R.by_kind[k] || { gross: 0, cut: 0, share: 0 }; return `<tr><td>${e} ${t}</td><td>${d.commission_by_kind[k]}%</td><td>${fmtNum(x.gross)}</td><td>${fmtNum(x.share)}</td><td><b>${fmtNum(x.cut)}</b> <span class="small muted">${rp(x.cut * d.token_price)}</span></td></tr>`; }).join('')}
        </table></div><p class="small muted">Video kanal resmi &amp; JVC: 100% untuk Anda (${fmtNum(R.channel_video_cut)} token, sudah termasuk di "Rekaman &amp; video"). Nilai Rp = token × ${rp(d.token_price)}. Atur persentase di <a href="#/admin-settings" style="color:#d6246e;font-weight:700">Pengaturan</a>.</p></div>
      <div class="card"><h3 style="margin-top:0">Kewajiban berjalan</h3>
        <div class="row between"><span>Token pengunjung belum dipakai</span><b>${fmtNum(d.liabilities.visitor_tokens)} 🪙</b></div>
        <div class="row between"><span>Pendapatan liver belum dicairkan</span><b>${rp(d.liabilities.liver_unpaid_rp)}</b></div>
        <div class="row between"><span>Pengajuan pencairan menunggu</span><b>${rp(d.liabilities.pending_withdrawals_rp)} (${d.liabilities.pending_withdrawals})</b></div>
        <h3>Liver penyumbang komisi terbesar (30 hari)</h3>
        ${d.top_livers.length ? d.top_livers.map((l, i) => `<div class="row between"><span>${i + 1}. ${esc(l.name)}</span><b>${fmtNum(l.cut)} 🪙</b></div>`).join('') : '<div class="small muted">Belum ada data.</div>'}</div></div>
    <div class="card" style="margin-top:14px"><h3 style="margin-top:0">Rincian harian</h3><div class="tblwrap" style="max-height:320px;overflow:auto"><table class="tbl"><tr><th>Tanggal</th><th>Komisi (token)</th><th>Komisi (Rp)</th><th>Penjualan</th><th>Pencairan</th></tr>
      ${[...d.series].reverse().map((x) => `<tr><td>${x.day}</td><td>${fmtNum(x.commission)}</td><td>${rp(x.commission * d.token_price)}</td><td>${rp(x.sales_rp)}</td><td>${rp(x.payouts_rp)}</td></tr>`).join('')}</table></div></div>`;
  $$('[data-per]').forEach((b) => (b.onclick = () => VIEWS['admin-profit'](b.dataset.per)));
  $('#pcsv').onclick = () => {
    const rows = [['tanggal', 'komisi_token', 'komisi_rp', 'token_terpakai', 'penjualan_rp', 'pencairan_rp'], ...d.series.map((x) => [x.day, x.commission, x.commission * d.token_price, x.spent, x.sales_rp, x.payouts_rp]),
      [], ['sumber', 'komisi_persen', 'dibayar_token', 'ke_liver_token', 'untuk_headadmin_token', 'untuk_headadmin_rp', 'periode=' + per_t[per]],
      ...Object.entries(PROFIT_KIND).map(([k, [, t]]) => { const x = R.by_kind[k] || { gross: 0, cut: 0, share: 0 }; return [t, d.commission_by_kind[k], x.gross, x.share, x.cut, x.cut * d.token_price]; })];
    const csv = rows.map((r) => r.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(',')).join('\n');
    const a = document.createElement('a'); a.href = URL.createObjectURL(new Blob(['﻿' + csv], { type: 'text/csv' })); a.download = `keuntungan-jvc-${d.series[d.series.length - 1].day}.csv`; a.click();
    toast('CSV diunduh', 'ok');
  };
};

// ------------------------------------------------------------------ Gift animasi
const Gifts = {
  panel(liverId) {
    const gifts = S.cfg.gifts || [];
    let qty = 1, sel = gifts[0]?.id;
    modal(`<h2>🎁 Kirim gift</h2><p class="small muted" style="margin-top:-6px">Saldo 🪙 <b id="gbal">${fmtNum(S.me.tokens)}</b> · liver menerima ${100 - S.cfg.commission}% nilai gift</p>
      <div class="giftgrid">${gifts.map((g, i) => `<button class="gitem ${i ? '' : 'on'}" data-g="${g.id}"><span>${g.e}</span><b>${esc(g.n)}</b><small>🪙 ${g.c}</small></button>`).join('')}</div>
      <div class="row between" style="margin-top:12px"><div class="seg" id="gq" style="flex:1">${[1, 5, 10, 99].map((n) => `<button type="button" data-q="${n}" class="${n === 1 ? 'on' : ''}">x${n}</button>`).join('')}</div></div>
      <button class="btn primary block" id="gsend" style="margin-top:12px">Kirim</button>`, (el, close) => {
      const upd = () => { const g = gifts.find((x) => x.id === sel); $('#gsend', el).textContent = `Kirim ${g.e} x${qty} · 🪙 ${g.c * qty}`; };
      $$('[data-g]', el).forEach((b) => (b.onclick = () => { $$('[data-g]', el).forEach((x) => x.classList.remove('on')); b.classList.add('on'); sel = b.dataset.g; upd(); }));
      $$('[data-q]', el).forEach((b) => (b.onclick = () => { $$('[data-q]', el).forEach((x) => x.classList.remove('on')); b.classList.add('on'); qty = +b.dataset.q; upd(); }));
      upd();
      $('#gsend', el).onclick = () => FX.buzz([15, 40, 25]) || S.socket.emit('gift:send', { liverId, gift: sel, qty }, (r) => {
        if (r?.error) { toast(r.error, 'err'); if (r.needTokens) { close(); Gifts.buy(); } return; }
        $('#gbal', el).textContent = fmtNum(r.tokens);
      });
    });
  },
  buy() { confirmBox('Token kamu kurang. Beli token sekarang? (Live/panggilan akan ditutup)').then((y) => { if (y) location.hash = '#/wallet'; }); },
  show({ gift: g, qty, from, liverId }) {
    const host = $('.stage') || document.body;
    const big = g.c * qty >= 100;
    const el = document.createElement('div'); el.className = 'giftfx' + (big ? ' big' : '');
    el.innerHTML = `<div class="gbanner">${lvBadge(from)} <b>${esc(from.name)}</b> mengirim ${esc(g.n)} <span class="gq">x${qty}</span></div><div class="gemoji">${g.e}</div>${big ? '<div class="burst"></div>' : ''}`;
    host.appendChild(el); setTimeout(() => el.parentNode && el.parentNode.removeChild(el), big ? 3600 : 2600);
    if (Live.active || $('#lchat')) Live.chat({ from: { name: '🎁 ' + from.name, level: from.level }, body: `mengirim ${g.e} ${g.n} x${qty}` });
    if (S.me.role === 'liver' && S.me.id === liverId) toast(`🎁 ${from.name} mengirim ${g.e} x${qty}`, 'ok');
  },
};

// ------------------------------------------------------------------ Papan peringkat
VIEWS.rank = async (period = 'day') => {
  const r = await api('/rank?period=' + period);
  const medal = (i) => ['🥇', '🥈', '🥉'][i] || `<span class="rk">${i + 1}</span>`;
  const row = (u, i, extra) => `<a class="li" href="#/user/${u.id}">${medal(i)}${avatar(u, 'sm')}<div class="meta"><div class="t">${esc(u.name)} ${lvBadge(u)} ${u.role === 'visitor' ? tierBadge(u.tier) : ''}</div><div class="s">${extra}</div></div>${u.live ? '<span class="chip live">● LIVE</span>' : u.online ? '<span class="dot on"></span>' : ''}</a>`;
  $('#main').innerHTML = `<h1>🏆 Papan Peringkat</h1>
    <div class="tabs">${[['day', 'Hari ini'], ['week', '7 hari'], ['all', 'Sepanjang masa']].map(([k, t]) => `<button data-p="${k}" class="${r.period === k ? 'on' : ''}">${t}</button>`).join('')}</div>
    <div class="grid g2 stack">
      <div class="card rankcard"><h3>🌟 Liver terpopuler</h3>${r.livers.length ? `<div class="list">${r.livers.map((u, i) => row(u, i, `🔥 ${fmtNum(u.points)} poin`)).join('')}</div>` : '<div class="empty small">Belum ada data. Jadilah yang pertama!</div>'}</div>
      <div class="card rankcard"><h3>💝 Pendukung teratas</h3>${r.fans.length ? `<div class="list">${r.fans.map((u, i) => row(u, i, 'Pendukung setia')).join('')}</div>` : '<div class="empty small">Belum ada data.</div>'}
        ${r.gifts.length ? `<h3 style="margin-top:16px">🎁 Paling banyak dapat gift</h3><div class="list">${r.gifts.map((u, i) => row(u, i, `${u.gifts}x menerima gift`)).join('')}</div>` : ''}</div></div>
    <p class="small muted">Poin liver = token yang diterima. Pendukung diurutkan dari dukungan mereka tanpa menampilkan saldo.</p>`;
  $$('[data-p]').forEach((b) => (b.onclick = () => VIEWS.rank(b.dataset.p)));
};

boot();
