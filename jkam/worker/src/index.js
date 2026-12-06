// JKam API — Head Admin / Owner / User
// File audio disimpan di R2, data akun/lisensi/rekaman di D1.
import { PANEL_HTML } from "./panel.js";
import { GUIDE_HTML } from "./guide.js";
import { FLYER_HTML } from "./flyer.js";
import { ONLINE_HTML } from "./online.js";
import { LOGO_SVG } from "./logo.js";
import { sendPush } from "./fcm.js";

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET,POST,PATCH,DELETE,OPTIONS",
  "Access-Control-Allow-Headers":
    "Authorization,Content-Type,X-Session-Id,X-Seq,X-Started-At,X-Duration-Ms,X-Enhanced,X-Device,Range",
  "Access-Control-Expose-Headers": "Content-Range,Accept-Ranges,Content-Length",
};
const DAY = 86400000;
const MAX_UPLOAD = 100 * 1024 * 1024;

class HttpError extends Error {
  constructor(status, msg) { super(msg); this.status = status; }
}
const json = (data, status = 200) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json", ...CORS } });
const fail = (status, msg) => { throw new HttpError(status, msg); };

// ---------- kripto ----------
const enc = new TextEncoder();
const hex = (buf) => [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, "0")).join("");
const randHex = (n) => hex(crypto.getRandomValues(new Uint8Array(n)));
async function sha256(s) { return hex(await crypto.subtle.digest("SHA-256", enc.encode(s))); }
async function hashPassword(password, salt) {
  const key = await crypto.subtle.importKey("raw", enc.encode(password), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits(
    { name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: 100000 }, key, 256);
  return hex(bits);
}
function sameStr(a, b) {
  if (a.length !== b.length) return false;
  let d = 0; for (let i = 0; i < a.length; i++) d |= a.charCodeAt(i) ^ b.charCodeAt(i);
  return d === 0;
}

// ---------- util ----------
const cleanUser = (u) => String(u || "").trim().toLowerCase();
function validUsername(u) { return /^[a-z0-9_.-]{3,32}$/.test(u); }
function validPassword(p) { return typeof p === "string" && p.length >= 6 && p.length <= 128; }
async function body(req) { try { return await req.json(); } catch { return {}; } }
const dayKey = (ms) => new Date(ms + 8 * 3600 * 1000).toISOString().slice(0, 10);
function dayRange(date) {
  if (!date || !/^\d{4}-\d{2}-\d{2}$/.test(date)) return null;
  const s = Date.parse(date + "T00:00:00+08:00"); return [s, s + DAY];
}

let bootstrapped = false;
async function bootstrap(env) {
  if (bootstrapped) return;
  const r = await env.DB.prepare("SELECT id FROM accounts WHERE role='headadmin' LIMIT 1").first();
  if (!r) {
    let salt, hash;
    const m = /^pbkdf2\$100000\$([0-9a-f]+)\$([0-9a-f]{64})$/.exec(env.HEADADMIN_PASS_HASH || "");
    if (m) { salt = m[1]; hash = m[2]; }
    else if (env.HEADADMIN_PASSWORD) { salt = randHex(16); hash = await hashPassword(env.HEADADMIN_PASSWORD, salt); }
    if (hash) await env.DB.prepare(
      "INSERT INTO accounts (role, username, pass_hash, pass_salt, name, created_at) VALUES ('headadmin', ?1, ?2, ?3, 'Head Admin', ?4)"
    ).bind(cleanUser(env.HEADADMIN_USER || "headadmin"), hash, salt, Date.now()).run();
  }
  bootstrapped = true;
}

async function createSession(env, accountId, days) {
  const token = randHex(32);
  const now = Date.now();
  await env.DB.prepare("INSERT INTO sessions (token_hash, account_id, created_at, expires_at) VALUES (?1, ?2, ?3, ?4)")
    .bind(await sha256(token), accountId, now, now + days * DAY).run();
  return token;
}

async function auth(req, env, url) {
  const h = req.headers.get("Authorization") || "";
  const token = h.startsWith("Bearer ") ? h.slice(7) : url.searchParams.get("token") || "";
  if (!token) fail(401, "Silakan login");
  const acc = await env.DB.prepare(
    `SELECT a.* FROM sessions s JOIN accounts a ON a.id = s.account_id
     WHERE s.token_hash = ?1 AND s.expires_at > ?2`
  ).bind(await sha256(token), Date.now()).first();
  if (!acc) fail(401, "Sesi habis, silakan login lagi");
  if (acc.status !== "active") fail(403, "Akun dinonaktifkan");
  return acc;
}
const need = (acc, ...roles) => { if (!roles.includes(acc.role)) fail(403, "Akses ditolak"); };

async function activeLicense(env, ownerId) {
  return env.DB.prepare(
    `SELECT l.*, p.name AS package_name, p.max_users, p.storage_gb
     FROM licenses l JOIN packages p ON p.id = l.package_id
     WHERE l.owner_id = ?1 AND l.status = 'active' AND l.expires_at > ?2
     ORDER BY l.expires_at DESC LIMIT 1`
  ).bind(ownerId, Date.now()).first();
}
async function ownerUsage(env, ownerId) {
  return env.DB.prepare(
    "SELECT COUNT(*) AS files, COALESCE(SUM(size),0) AS bytes, COALESCE(SUM(duration_ms),0) AS ms FROM recordings WHERE owner_id = ?1"
  ).bind(ownerId).first();
}
const publicAcc = (a) => ({
  id: a.id, role: a.role, username: a.username, name: a.name, phone: a.phone, owner_id: a.owner_id,
  status: a.status, last_seen: a.last_seen, is_recording: a.is_recording, device_info: a.device_info, created_at: a.created_at,
});

// ---------- AUTH ----------
async function login(req, env) {
  const b = await body(req);
  const username = cleanUser(b.username);
  const acc = await env.DB.prepare("SELECT * FROM accounts WHERE username = ?1").bind(username).first();
  const ok = acc && sameStr(await hashPassword(String(b.password || ""), acc.pass_salt), acc.pass_hash);
  if (!ok) fail(401, "Username atau password salah");
  if (b.app && b.app !== acc.role) fail(403, `Akun ini bukan untuk aplikasi JKam ${b.app}`);
  if (acc.status !== "active") fail(403, "Akun dinonaktifkan");
  if (acc.role === "user") {
    const owner = await env.DB.prepare("SELECT status FROM accounts WHERE id = ?1").bind(acc.owner_id).first();
    if (!owner || owner.status !== "active") fail(403, "Owner Anda dinonaktifkan");
  }
  const token = await createSession(env, acc.id, acc.role === "user" ? 365 : 30);
  return json({ token, account: publicAcc(acc) });
}

async function registerOwner(req, env) {
  const b = await body(req);
  const username = cleanUser(b.username);
  if (!validUsername(username)) fail(400, "Username 3-32 karakter: huruf kecil, angka, titik, garis bawah");
  if (!validPassword(b.password)) fail(400, "Password minimal 6 karakter");
  if (!String(b.name || "").trim()) fail(400, "Nama wajib diisi");
  const pkg = await env.DB.prepare("SELECT id FROM packages WHERE id = ?1 AND active = 1").bind(b.package_id | 0).first();
  if (!pkg) fail(400, "Pilih paket");
  const exists = await env.DB.prepare("SELECT 1 FROM accounts WHERE username = ?1").bind(username).first();
  if (exists) fail(409, "Username sudah dipakai");
  const salt = randHex(16); const now = Date.now();
  const r = await env.DB.prepare(
    "INSERT INTO accounts (role, username, pass_hash, pass_salt, name, phone, created_at) VALUES ('owner', ?1, ?2, ?3, ?4, ?5, ?6)"
  ).bind(username, await hashPassword(b.password, salt), salt, String(b.name).trim().slice(0, 80), String(b.phone || "").slice(0, 30), now).run();
  const ownerId = r.meta.last_row_id;
  await env.DB.prepare("INSERT INTO licenses (owner_id, package_id, status, requested_at) VALUES (?1, ?2, 'pending', ?3)")
    .bind(ownerId, pkg.id, now).run();
  const token = await createSession(env, ownerId, 30);
  const acc = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1").bind(ownerId).first();
  return json({ token, account: publicAcc(acc) });
}

async function changePassword(req, env, acc) {
  const b = await body(req);
  if (!sameStr(await hashPassword(String(b.old_password || ""), acc.pass_salt), acc.pass_hash)) fail(400, "Password lama salah");
  if (!validPassword(b.new_password)) fail(400, "Password baru minimal 6 karakter");
  const salt = randHex(16);
  await env.DB.prepare("UPDATE accounts SET pass_hash = ?1, pass_salt = ?2 WHERE id = ?3")
    .bind(await hashPassword(b.new_password, salt), salt, acc.id).run();
  return json({ ok: true });
}

async function setPassword(env, id, password) {
  if (!validPassword(password)) fail(400, "Password minimal 6 karakter");
  const salt = randHex(16);
  await env.DB.prepare("UPDATE accounts SET pass_hash = ?1, pass_salt = ?2 WHERE id = ?3")
    .bind(await hashPassword(password, salt), salt, id).run();
  await env.DB.prepare("DELETE FROM sessions WHERE account_id = ?1").bind(id).run();
}

async function me(env, acc) {
  const out = { account: publicAcc(acc) };
  const ownerId = acc.role === "owner" ? acc.id : acc.role === "user" ? acc.owner_id : null;
  if (ownerId) out.license = await activeLicense(env, ownerId);
  return json(out);
}

// ---------- OWNER ----------
async function ownerSummary(env, acc) {
  const license = await activeLicense(env, acc.id);
  const pending = await env.DB.prepare(
    `SELECT l.*, p.name AS package_name, p.price FROM licenses l JOIN packages p ON p.id = l.package_id
     WHERE l.owner_id = ?1 AND l.status = 'pending' ORDER BY l.requested_at DESC LIMIT 1`).bind(acc.id).first();
  const users = await env.DB.prepare(
    "SELECT COUNT(*) AS total, SUM(CASE WHEN is_recording>0 AND last_seen > ?2 THEN 1 ELSE 0 END) AS recording FROM accounts WHERE owner_id = ?1"
  ).bind(acc.id, Date.now() - 10 * 60000).first();
  const history = await env.DB.prepare(
    `SELECT l.*, p.name AS package_name, p.price FROM licenses l JOIN packages p ON p.id = l.package_id
     WHERE l.owner_id = ?1 ORDER BY l.requested_at DESC LIMIT 20`).bind(acc.id).all();
  return json({ account: publicAcc(acc), license, pending, usage: await ownerUsage(env, acc.id), users, history: history.results });
}

async function ownerRequestLicense(req, env, acc) {
  const b = await body(req);
  const pkg = await env.DB.prepare("SELECT id FROM packages WHERE id = ?1 AND active = 1").bind(b.package_id | 0).first();
  if (!pkg) fail(400, "Paket tidak ditemukan");
  const pend = await env.DB.prepare("SELECT id FROM licenses WHERE owner_id = ?1 AND status = 'pending'").bind(acc.id).first();
  if (pend) {
    await env.DB.prepare("UPDATE licenses SET package_id = ?1, requested_at = ?2 WHERE id = ?3").bind(pkg.id, Date.now(), pend.id).run();
  } else {
    await env.DB.prepare("INSERT INTO licenses (owner_id, package_id, status, requested_at) VALUES (?1, ?2, 'pending', ?3)")
      .bind(acc.id, pkg.id, Date.now()).run();
  }
  return json({ ok: true });
}

async function ownerUsers(env, ownerId) {
  const r = await env.DB.prepare(
    `SELECT a.*, (SELECT COUNT(*) FROM recordings r WHERE r.user_id = a.id) AS files,
            (SELECT COALESCE(SUM(duration_ms),0) FROM recordings r WHERE r.user_id = a.id) AS ms,
            (SELECT MAX(started_at) FROM recordings r WHERE r.user_id = a.id) AS last_rec
     FROM accounts a WHERE a.owner_id = ?1 ORDER BY a.created_at DESC`).bind(ownerId).all();
  return r.results.map((u) => ({ ...publicAcc(u), files: u.files, ms: u.ms, last_rec: u.last_rec }));
}

async function ownerCreateUser(req, env, acc) {
  const lic = await activeLicense(env, acc.id);
  if (!lic) fail(402, "Lisensi belum aktif. Tunggu persetujuan Head Admin.");
  const count = await env.DB.prepare("SELECT COUNT(*) AS n FROM accounts WHERE owner_id = ?1").bind(acc.id).first();
  if (count.n >= lic.max_users) fail(402, `Batas paket ${lic.package_name}: maksimal ${lic.max_users} user`);
  const b = await body(req);
  const username = cleanUser(b.username);
  if (!validUsername(username)) fail(400, "Username 3-32 karakter: huruf kecil, angka, titik, garis bawah");
  if (!validPassword(b.password)) fail(400, "Password minimal 6 karakter");
  if (await env.DB.prepare("SELECT 1 FROM accounts WHERE username = ?1").bind(username).first()) fail(409, "Username sudah dipakai");
  const salt = randHex(16);
  await env.DB.prepare(
    "INSERT INTO accounts (role, username, pass_hash, pass_salt, name, owner_id, created_at) VALUES ('user', ?1, ?2, ?3, ?4, ?5, ?6)"
  ).bind(username, await hashPassword(b.password, salt), salt, String(b.name || username).slice(0, 80), acc.id, Date.now()).run();
  return json({ ok: true });
}

async function getUserOf(env, acc, id) {
  const u = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1 AND role = 'user'").bind(id).first();
  if (!u) fail(404, "User tidak ditemukan");
  if (acc.role === "owner" && u.owner_id !== acc.id) fail(403, "Bukan user Anda");
  return u;
}

async function updateUser(req, env, acc, id) {
  const u = await getUserOf(env, acc, id);
  const b = await body(req);
  if (b.status === "active" || b.status === "suspended") {
    await env.DB.prepare("UPDATE accounts SET status = ?1 WHERE id = ?2").bind(b.status, u.id).run();
    if (b.status === "suspended") await env.DB.prepare("DELETE FROM sessions WHERE account_id = ?1").bind(u.id).run();
  }
  if (typeof b.name === "string" && b.name.trim()) await env.DB.prepare("UPDATE accounts SET name = ?1 WHERE id = ?2").bind(b.name.trim().slice(0, 80), u.id).run();
  if (b.password) await setPassword(env, u.id, b.password);
  return json({ ok: true });
}

async function deleteUser(env, acc, id) {
  const u = await getUserOf(env, acc, id);
  await env.DB.prepare("DELETE FROM sessions WHERE account_id = ?1").bind(u.id).run();
  await env.DB.prepare("DELETE FROM accounts WHERE id = ?1").bind(u.id).run();
  return json({ ok: true, note: "Rekaman user tetap tersimpan" });
}

async function listRecordings(env, url, filter) {
  const where = []; const args = [];
  const add = (sql, v) => { args.push(v); where.push(sql.replace("?", "?" + args.length)); };
  if (filter.owner_id) add("r.owner_id = ?", filter.owner_id);
  const uid = url.searchParams.get("user_id"); if (uid) add("r.user_id = ?", uid | 0);
  const oid = url.searchParams.get("owner_id"); if (oid && !filter.owner_id) add("r.owner_id = ?", oid | 0);
  const rng = dayRange(url.searchParams.get("date"));
  if (rng) { add("r.started_at >= ?", rng[0]); add("r.started_at < ?", rng[1]); }
  const limit = Math.min(parseInt(url.searchParams.get("limit") || "500", 10) || 500, 2000);
  args.push(limit);
  const { results } = await env.DB.prepare(
    `SELECT r.id, r.owner_id, r.user_id, r.session_id, r.seq, r.started_at, r.duration_ms, r.size, r.enhanced, r.mime,
            u.name AS user_name, u.username AS user_username, o.name AS owner_name
     FROM recordings r LEFT JOIN accounts u ON u.id = r.user_id LEFT JOIN accounts o ON o.id = r.owner_id
     ${where.length ? "WHERE " + where.join(" AND ") : ""} ORDER BY r.started_at DESC LIMIT ?${args.length}`
  ).bind(...args).all();
  return json({ recordings: results });
}

// ---------- USER (perekam) ----------
// Kecepatan kirim per potongan sangat berpengaruh ke "antrean" yang dirasakan Owner, jadi
// jalur ini dipangkas jadi: (1) 3 cek awal dijalankan BERSAMAAN (bukan berurutan), dan
// (2) tulis metadata (INSERT recordings + UPDATE accounts) digabung jadi SATU batch D1
// (1 round trip, bukan 2) — tapi tetap DITUNGGU (await) sebelum membalas "ok" ke HP, supaya
// kalau penulisan metadata gagal, HP tahu dan mencoba kirim ulang alih-alih menghapus file
// yang videonya ternyata tidak pernah tercatat.
async function upload(req, env, acc, ctx) {
  need(acc, "user");
  const [owner, lic, usage] = await Promise.all([
    env.DB.prepare("SELECT status FROM accounts WHERE id = ?1").bind(acc.owner_id).first(),
    activeLicense(env, acc.owner_id),
    ownerUsage(env, acc.owner_id),
  ]);
  if (!owner || owner.status !== "active") fail(403, "Owner dinonaktifkan");
  if (!lic) fail(402, "Lisensi owner tidak aktif");
  if (usage.bytes > lic.storage_gb * 1e9) fail(507, "Kuota penyimpanan owner penuh");

  const session = String(req.headers.get("X-Session-Id") || "").replace(/[^a-zA-Z0-9\-]/g, "").slice(0, 40);
  const seq = parseInt(req.headers.get("X-Seq") || "", 10);
  const startedAt = parseInt(req.headers.get("X-Started-At") || "", 10);
  const durationMs = parseInt(req.headers.get("X-Duration-Ms") || "0", 10) || 0;
  const enhanced = req.headers.get("X-Enhanced") === "0" ? 0 : 1;
  const mime = (req.headers.get("Content-Type") || "audio/mp4").split(";")[0];
  if (!session || !Number.isFinite(seq) || !Number.isFinite(startedAt)) fail(400, "Header rekaman tidak lengkap");
  const isVideo = mime.startsWith("video/");
  if (!mime.startsWith("audio/") && !isVideo) fail(415, "Harus file audio atau video");
  if (parseInt(req.headers.get("Content-Length") || "0", 10) > MAX_UPLOAD) fail(413, "File terlalu besar");
  const data = await req.arrayBuffer();
  if (!data.byteLength) fail(400, "File kosong");

  const ext = isVideo ? "mp4" : "m4a";
  const id = `u${acc.id}-${session}-${String(seq).padStart(5, "0")}`;
  const key = `o${acc.owner_id}/u${acc.id}/${dayKey(startedAt)}/${id}.${ext}`;
  await env.AUDIO.put(key, data, { httpMetadata: { contentType: mime } });

  const dev = String(req.headers.get("X-Device") || "").slice(0, 80);
  // PENTING: metadata ini WAJIB ditunggu (await), bukan "tembak lalu lupa". HP perekam hanya
  // menghapus file lokal & menganggap sukses kalau respons di sini 200-an — kalau INSERT
  // recordings gagal tapi kita sudah terlanjur bilang "ok" ke HP, videonya hilang (terhapus
  // dari HP) padahal tidak pernah tercatat untuk Owner. Satu batch (bukan 2 query terpisah)
  // sudah cukup untuk pemangkasan latensi; kegagalan di sini harus balik error supaya HP
  // perekam menyimpan ulang filenya dan mencoba kirim lagi otomatis.
  await env.DB.batch([
    env.DB.prepare(
      `INSERT OR REPLACE INTO recordings (id, owner_id, user_id, session_id, seq, started_at, duration_ms, size, mime, r2_key, enhanced, created_at)
       VALUES (?1, ?2, ?3, ?4, ?5, ?6, ?7, ?8, ?9, ?10, ?11, ?12)`
    ).bind(id, acc.owner_id, acc.id, session, seq, startedAt, durationMs, data.byteLength, mime, key, enhanced, Date.now()),
    env.DB.prepare("UPDATE accounts SET last_seen = ?1, device_info = CASE WHEN ?2 = '' THEN device_info ELSE ?2 END WHERE id = ?3")
      .bind(Date.now(), dev, acc.id),
  ]);
  return json({ ok: true, id });
}

async function heartbeat(req, env, acc) {
  need(acc, "user");
  const b = await body(req);
  // is_recording: 0 = diam, 1 = rekam suara, 2 = rekam kamera (dipakai panel untuk
  // menampilkan hanya tombol stop yang relevan, mencegah kirim perintah ganda).
  const recVal = b.recording ? (String(b.mode || "audio") === "cam" ? 2 : 1) : 0;
  await env.DB.prepare("UPDATE accounts SET last_seen = ?1, is_recording = ?2, device_info = ?3 WHERE id = ?4")
    .bind(Date.now(), recVal, String(b.device || acc.device_info || "").slice(0, 80), acc.id).run();
  const lic = await activeLicense(env, acc.owner_id);
  return json({ ok: true, license_active: !!lic, expires_at: lic ? lic.expires_at : null });
}

// ---------- perintah mulai/stop dari Owner ----------
async function setCommand(req, env, acc, userId) {
  const u = await getUserOf(env, acc, userId); // cek user ini milik owner (admin lolos)
  const b = await body(req);
  const action = ["start", "stop", "release", "cam_front", "cam_back", "cam_stop"].includes(b.action) ? b.action : null;
  if (!action) fail(400, "Perintah tidak dikenal");
  const ts = Date.now();
  await env.DB.prepare(
    "INSERT OR REPLACE INTO commands (user_id, action, created_at, acked) VALUES (?1, ?2, ?3, 0)"
  ).bind(u.id, action, ts).run();
  // Push instan via Firebase (best-effort; jika tidak ada token/secret, user memakai polling)
  let pushed = false;
  try {
    const t = await env.DB.prepare("SELECT token FROM fcm_tokens WHERE user_id = ?1").bind(u.id).first();
    if (t && t.token) pushed = await sendPush(env, t.token, { type: "command", action, created_at: String(ts) });
  } catch (_) {}
  return json({ ok: true, pushed });
}

async function saveFcmToken(req, env, acc) {
  need(acc, "user");
  const b = await body(req);
  const token = String(b.token || "").slice(0, 300);
  if (token) await env.DB.prepare(
    "INSERT OR REPLACE INTO fcm_tokens (user_id, token, updated_at) VALUES (?1, ?2, ?3)"
  ).bind(acc.id, token, Date.now()).run();
  return json({ ok: true });
}

async function getCommand(env, acc) {
  need(acc, "user");
  const c = await env.DB.prepare("SELECT action, created_at FROM commands WHERE user_id = ?1 AND acked = 0").bind(acc.id).first();
  return json({ command: c || null });
}

async function ackCommand(req, env, acc) {
  need(acc, "user");
  const b = await body(req);
  const ts = Number(b.created_at) || 0; // timestamp ms > 32-bit, jangan pakai | 0
  await env.DB.prepare("UPDATE commands SET acked = 1 WHERE user_id = ?1 AND created_at = ?2").bind(acc.id, ts).run();
  return json({ ok: true });
}

// ---------- rekaman: putar / hapus ----------
async function recordingFor(env, acc, id) {
  const r = await env.DB.prepare("SELECT * FROM recordings WHERE id = ?1").bind(id).first();
  if (!r) fail(404, "Rekaman tidak ditemukan");
  if (acc.role === "owner" && r.owner_id !== acc.id) fail(403, "Akses ditolak");
  if (acc.role === "user") fail(403, "Akses ditolak");
  return r;
}

async function streamAudio(req, env, acc, id) {
  const row = await recordingFor(env, acc, id);
  const range = req.headers.get("Range");
  const m = range && /bytes=(\d*)-(\d*)/.exec(range);
  if (m && (m[1] || m[2])) {
    const head = await env.AUDIO.head(row.r2_key);
    if (!head) fail(404, "File hilang");
    const size = head.size;
    let start, end;
    if (m[1]) { start = parseInt(m[1], 10); end = m[2] ? parseInt(m[2], 10) : size - 1; }
    else { start = size - parseInt(m[2], 10); end = size - 1; }
    start = Math.max(0, start); end = Math.min(size - 1, end);
    const obj = await env.AUDIO.get(row.r2_key, { range: { offset: start, length: end - start + 1 } });
    return new Response(obj.body, { status: 206, headers: {
      "Content-Type": row.mime, "Content-Range": `bytes ${start}-${end}/${size}`,
      "Content-Length": String(end - start + 1), "Accept-Ranges": "bytes", ...CORS } });
  }
  const obj = await env.AUDIO.get(row.r2_key);
  if (!obj) fail(404, "File hilang");
  return new Response(obj.body, { headers: {
    "Content-Type": row.mime, "Content-Length": String(obj.size), "Accept-Ranges": "bytes",
    "Content-Disposition": `inline; filename="JKam-${row.id}.m4a"`, ...CORS } });
}

async function deleteRecording(env, acc, id) {
  const r = await recordingFor(env, acc, id);
  await env.AUDIO.delete(r.r2_key);
  await env.DB.prepare("DELETE FROM recordings WHERE id = ?1").bind(id).run();
  return json({ ok: true });
}

// Hapus massal: pilihan (ids), satu sesi, satu user/tanggal, atau lebih lama dari N hari.
async function bulkDelete(req, env, acc) {
  const b = await body(req);
  const where = []; const args = [];
  const add = (cond, v) => { args.push(v); where.push(cond.replace("?", "?" + args.length)); };
  if (acc.role === "owner") add("owner_id = ?", acc.id);
  else if (b.owner_id) add("owner_id = ?", b.owner_id | 0);

  if (Array.isArray(b.ids) && b.ids.length) {
    const ids = b.ids.slice(0, 3000).map(String);
    where.push("id IN (" + ids.map((_, i) => "?" + (args.length + i + 1)).join(",") + ")");
    args.push(...ids);
  } else {
    const rng = dayRange(b.date);
    if (b.user_id) add("user_id = ?", b.user_id | 0);
    if (b.session_id) add("session_id = ?", String(b.session_id));
    if (rng) { add("started_at >= ?", rng[0]); add("started_at < ?", rng[1]); }
    if (b.before_days) add("started_at < ?", Date.now() - (b.before_days | 0) * DAY);
    if (!(b.user_id || b.session_id || rng || b.before_days)) fail(400, "Pilih rekaman atau filter dulu");
  }
  const { results } = await env.DB.prepare(
    "SELECT id, r2_key FROM recordings WHERE " + where.join(" AND ") + " ORDER BY started_at LIMIT 5000"
  ).bind(...args).all();
  if (!results.length) return json({ ok: true, deleted: 0 });
  const keys = results.map((r) => r.r2_key);
  for (let i = 0; i < keys.length; i += 1000) await env.AUDIO.delete(keys.slice(i, i + 1000));
  const ids = results.map((r) => r.id);
  for (let i = 0; i < ids.length; i += 50) {
    const chunk = ids.slice(i, i + 50);
    await env.DB.prepare("DELETE FROM recordings WHERE id IN (" + chunk.map((_, k) => "?" + (k + 1)).join(",") + ")").bind(...chunk).run();
  }
  return json({ ok: true, deleted: results.length });
}

// ---------- HEAD ADMIN ----------
async function adminSummary(env) {
  const now = Date.now();
  const q = (sql, ...a) => env.DB.prepare(sql).bind(...a).first();
  const [owners, users, rec, pending, activeLic, recording] = await Promise.all([
    q("SELECT COUNT(*) AS n FROM accounts WHERE role='owner'"),
    q("SELECT COUNT(*) AS n FROM accounts WHERE role='user'"),
    q("SELECT COUNT(*) AS files, COALESCE(SUM(size),0) AS bytes, COALESCE(SUM(duration_ms),0) AS ms FROM recordings"),
    q("SELECT COUNT(*) AS n FROM licenses WHERE status='pending'"),
    q("SELECT COUNT(DISTINCT owner_id) AS n FROM licenses WHERE status='active' AND expires_at > ?1", now),
    q("SELECT COUNT(*) AS n FROM accounts WHERE role='user' AND is_recording>0 AND last_seen > ?1", now - 10 * 60000),
  ]);
  const revenue = await q(
    "SELECT COALESCE(SUM(p.price),0) AS total FROM licenses l JOIN packages p ON p.id=l.package_id WHERE l.status='active' AND l.starts_at > ?1",
    now - 30 * DAY);
  return json({ owners: owners.n, users: users.n, recordings: rec, pending: pending.n, active_owners: activeLic.n,
    recording_now: recording.n, revenue_30d: revenue.total });
}

/**
 * Siapa saja yang sedang aktif & kapan terakhir aktif (owner + user), untuk dashboard
 * Head Admin. HANYA identitas akun & waktu — TIDAK ADA data lokasi/GPS/alamat orang yang
 * direkam di sini maupun di manapun pada aplikasi ini.
 */
async function adminActivity(env) {
  const now = Date.now();
  const { results } = await env.DB.prepare(
    `SELECT a.id, a.role, a.username, a.name, a.status, a.last_seen, a.is_recording, a.device_info,
            a.owner_id, o.name AS owner_name, o.username AS owner_username
     FROM accounts a LEFT JOIN accounts o ON o.id = a.owner_id
     WHERE a.role IN ('owner','user')
     ORDER BY (a.last_seen IS NULL), a.last_seen DESC`
  ).all();
  return json({
    now,
    activity: results.map((r) => ({
      id: r.id, role: r.role, username: r.username, name: r.name, status: r.status,
      last_seen: r.last_seen, is_recording: r.is_recording, device_info: r.device_info,
      owner_id: r.owner_id, owner_name: r.owner_name, owner_username: r.owner_username,
      online: !!(r.last_seen && now - r.last_seen < 10 * 60000),
    })),
  });
}

// ---------- PESAN / INBOX (Head Admin <-> Owner) ----------
async function listMessages(env, ownerId, markReadFor) {
  const { results } = await env.DB.prepare(
    "SELECT id, owner_id, sender, body, created_at FROM messages WHERE owner_id = ?1 ORDER BY created_at ASC LIMIT 200"
  ).bind(ownerId).all();
  if (markReadFor === "owner") {
    await env.DB.prepare("UPDATE messages SET read_by_owner = 1 WHERE owner_id = ?1 AND sender = 'admin' AND read_by_owner = 0").bind(ownerId).run();
  } else if (markReadFor === "admin") {
    await env.DB.prepare("UPDATE messages SET read_by_admin = 1 WHERE owner_id = ?1 AND sender = 'owner' AND read_by_admin = 0").bind(ownerId).run();
  }
  return json({ messages: results });
}

async function sendMessage(env, ownerId, sender, body) {
  const text = String(body || "").trim().slice(0, 2000);
  if (!text) fail(400, "Pesan kosong");
  await env.DB.prepare(
    "INSERT INTO messages (owner_id, sender, body, created_at, read_by_admin, read_by_owner) VALUES (?1, ?2, ?3, ?4, ?5, ?6)"
  ).bind(ownerId, sender, text, Date.now(), sender === "admin" ? 1 : 0, sender === "owner" ? 1 : 0).run();
  return json({ ok: true });
}

/** Owner mana saja yang punya pesan belum dibaca Head Admin -> untuk lencana di daftar Owner. */
async function adminUnreadMessages(env) {
  const { results } = await env.DB.prepare(
    "SELECT owner_id, COUNT(*) AS n FROM messages WHERE sender = 'owner' AND read_by_admin = 0 GROUP BY owner_id"
  ).all();
  return json({ unread: results });
}

async function adminOwners(env) {
  const now = Date.now();
  const { results } = await env.DB.prepare(
    `SELECT a.*,
      (SELECT COUNT(*) FROM accounts u WHERE u.owner_id = a.id) AS user_count,
      (SELECT COUNT(*) FROM accounts u WHERE u.owner_id = a.id AND u.is_recording>0 AND u.last_seen > ?1) AS recording_now,
      (SELECT COALESCE(SUM(size),0) FROM recordings r WHERE r.owner_id = a.id) AS bytes,
      (SELECT p.name FROM licenses l JOIN packages p ON p.id=l.package_id WHERE l.owner_id=a.id AND l.status='active' AND l.expires_at > ?2 ORDER BY l.expires_at DESC LIMIT 1) AS package_name,
      (SELECT l.expires_at FROM licenses l WHERE l.owner_id=a.id AND l.status='active' ORDER BY l.expires_at DESC LIMIT 1) AS expires_at,
      (SELECT COUNT(*) FROM licenses l WHERE l.owner_id=a.id AND l.status='pending') AS pending
     FROM accounts a WHERE a.role = 'owner' ORDER BY a.created_at DESC`).bind(now - 10 * 60000, now).all();
  return json({ owners: results.map((o) => ({ ...publicAcc(o), user_count: o.user_count, recording_now: o.recording_now,
    bytes: o.bytes, package_name: o.package_name, expires_at: o.expires_at, pending: o.pending })) });
}

async function adminUpdateOwner(req, env, id) {
  const o = await env.DB.prepare("SELECT * FROM accounts WHERE id = ?1 AND role = 'owner'").bind(id).first();
  if (!o) fail(404, "Owner tidak ditemukan");
  const b = await body(req);
  if (b.status === "active" || b.status === "suspended") {
    await env.DB.prepare("UPDATE accounts SET status = ?1 WHERE id = ?2").bind(b.status, id).run();
    // Sesi owner diputus; HP user tetap login tapi upload ditahan (rekaman antre di HP) sampai owner aktif lagi.
    if (b.status === "suspended") await env.DB.prepare("DELETE FROM sessions WHERE account_id = ?1").bind(id).run();
  }
  if (b.password) await setPassword(env, id, b.password);
  return json({ ok: true });
}

async function adminDeleteOwner(env, id) {
  const o = await env.DB.prepare("SELECT id FROM accounts WHERE id = ?1 AND role = 'owner'").bind(id).first();
  if (!o) fail(404, "Owner tidak ditemukan");
  // hapus file R2 milik owner (bertahap)
  let cursor;
  do {
    const list = await env.AUDIO.list({ prefix: `o${id}/`, cursor });
    if (list.objects.length) await env.AUDIO.delete(list.objects.map((x) => x.key));
    cursor = list.truncated ? list.cursor : undefined;
  } while (cursor);
  await env.DB.batch([
    env.DB.prepare("DELETE FROM recordings WHERE owner_id = ?1").bind(id),
    env.DB.prepare("DELETE FROM sessions WHERE account_id IN (SELECT id FROM accounts WHERE owner_id = ?1 OR id = ?1)").bind(id),
    env.DB.prepare("DELETE FROM licenses WHERE owner_id = ?1").bind(id),
    env.DB.prepare("DELETE FROM accounts WHERE owner_id = ?1").bind(id),
    env.DB.prepare("DELETE FROM accounts WHERE id = ?1").bind(id),
  ]);
  return json({ ok: true });
}

async function adminLicenses(env, url) {
  const status = url.searchParams.get("status");
  const { results } = await env.DB.prepare(
    `SELECT l.*, p.name AS package_name, p.price, p.duration_days, a.name AS owner_name, a.username AS owner_username, a.phone AS owner_phone
     FROM licenses l JOIN packages p ON p.id = l.package_id JOIN accounts a ON a.id = l.owner_id
     ${status ? "WHERE l.status = ?1" : ""} ORDER BY l.requested_at DESC LIMIT 200`
  ).bind(...(status ? [status] : [])).all();
  return json({ licenses: results });
}

async function adminApprove(req, env, acc, id, approve) {
  const l = await env.DB.prepare(
    "SELECT l.*, p.duration_days FROM licenses l JOIN packages p ON p.id = l.package_id WHERE l.id = ?1").bind(id).first();
  if (!l) fail(404, "Lisensi tidak ditemukan");
  if (l.status !== "pending") fail(400, "Lisensi sudah diproses");
  const b = await body(req);
  if (!approve) {
    await env.DB.prepare("UPDATE licenses SET status='rejected', note=?1, approved_by=?2 WHERE id=?3")
      .bind(String(b.note || "").slice(0, 200), acc.id, id).run();
    return json({ ok: true });
  }
  const days = (b.days | 0) > 0 ? b.days | 0 : l.duration_days;
  const cur = await activeLicense(env, l.owner_id);
  const start = cur ? cur.expires_at : Date.now(); // perpanjangan ditambahkan setelah masa aktif sekarang
  await env.DB.prepare("UPDATE licenses SET status='active', starts_at=?1, expires_at=?2, approved_by=?3, note=?4 WHERE id=?5")
    .bind(start, start + days * DAY, acc.id, String(b.note || "").slice(0, 200), id).run();
  return json({ ok: true });
}

// ---------- INTEGRASI OTOMATIS lynk.id (webhook pembayaran) ----------
// Saat pembeli bayar di lynk.id, lynk mengirim notifikasi (refId, amount, message_id)
// ke sini. Kita verifikasi tanda tangannya, lalu otomatis buat kode lisensi untuk paket
// yang harganya cocok. Pembeli mengambil kodenya di halaman /klaim pakai Nomor Order (refId).
//
// Tanda tangan lynk.id: SHA-256 hex dari (amount + refId + message_id + MERCHANT_KEY).
// MERCHANT_KEY disimpan sebagai secret Cloudflare "LYNK_MERCHANT_KEY".
// Cari nilai field berdasarkan nama di mana pun letaknya dalam objek bersarang.
function deepFind(obj, names, depth) {
  if (!obj || typeof obj !== "object" || (depth || 0) > 6) return undefined;
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (names.includes(k.toLowerCase()) && (typeof v === "string" || typeof v === "number") && v !== "") return v;
  }
  for (const k of Object.keys(obj)) {
    const v = obj[k];
    if (v && typeof v === "object") { const r = deepFind(v, names, (depth || 0) + 1); if (r !== undefined) return r; }
  }
  return undefined;
}

async function lynkWebhook(req, env) {
  const key = env.LYNK_MERCHANT_KEY;
  const raw = await req.text();
  let b = {}; try { b = JSON.parse(raw) || {}; } catch (_) {}
  // Penangkap diagnosa AMAN PRIVASI: hanya nama field + tipe (rekursif), plus nilai field
  // non-pribadi (nominal/no-order) utk verifikasi tanda tangan. Email/nama/telepon tak disimpan.
  try {
    const SAFE = /^(amount|grand_?total|total|gross_amount|nominal|ref_?id|reference_id|invoice\w*|inv_?number|trx_?id|transaction_id|order_?id|message_?id|event_?id|event)$/i;
    const walk = (o, pre, out, depth) => {
      if (!o || typeof o !== "object" || depth > 5) return;
      for (const k of Object.keys(o)) {
        const v = o[k], path = pre ? pre + "." + k : k;
        out.keys.push(path + ":" + (v === null ? "null" : typeof v));
        if (SAFE.test(k) && (typeof v === "string" || typeof v === "number")) out.safe[path] = v;
        if (v && typeof v === "object") walk(v, path, out, depth + 1);
      }
    };
    const out = { keys: [], safe: {} }; walk(b, "", out, 0);
    await env.AUDIO.put("lynk-debug.json", JSON.stringify({
      ts: Date.now(),
      sigPresent: !!(req.headers.get("x-lynk-signature") || req.headers.get("X-Lynk-Signature")),
      keys: out.keys.slice(0, 120),
      safeValues: out.safe,
    }));
  } catch (_) {}
  if (!key) fail(503, "Integrasi lynk.id belum dikonfigurasi (LYNK_MERCHANT_KEY kosong)");

  const refId = String(deepFind(b, ["refid", "ref_id", "reference_id", "invoice", "invoicenumber", "inv_number", "invnumber", "trxid", "trx_id", "transaction_id", "order_id", "orderid"]) ?? "");
  const amountRaw = deepFind(b, ["amount", "grandtotal", "grand_total", "total", "gross_amount", "totalamount", "nominal"]);
  const msgId = String(deepFind(b, ["message_id", "messageid", "msg_id"]) ?? "");

  // Bukan event transaksi (mis. Test URL / ping tanpa data transaksi): balas 200 agar lynk.id
  // menandai tersambung, tanpa membuat kode apa pun.
  if (!refId || amountRaw === "" || amountRaw === undefined) {
    return json({ ok: true, received: true, transaction: false, event: String(b.event || "") });
  }
  if (!msgId) fail(400, "message_id tidak ada");

  // Verifikasi tanda tangan: SHA256(amount + refId + message_id + merchant_key).
  // Coba beberapa bentuk penulisan nominal karena format bisa berbeda (angka/teks/desimal).
  const sig = (req.headers.get("X-Lynk-Signature") || req.headers.get("x-lynk-signature") || "").toLowerCase();
  const amtInt = String(parseInt(String(amountRaw).replace(/[^0-9]/g, ""), 10) || 0);
  const variants = [String(amountRaw), amtInt, Number(amountRaw).toString()];
  let okSig = false;
  for (const a of variants) { if ((await sha256(a + refId + msgId + key)).toLowerCase() === sig) { okSig = true; break; } }
  if (!sig || !okSig) fail(401, "Tanda tangan tidak sah");

  // Idempoten: order yang sama tidak membuat kode dobel.
  const tag = "lynk:" + refId;
  const existing = await env.DB.prepare("SELECT code FROM license_codes WHERE note = ?1 LIMIT 1").bind(tag).first();
  if (existing) return json({ ok: true, code: existing.code, duplicate: true });

  // Cocokkan nominal bayar -> paket. Utama: harga sama persis. Cadangan: harga tertinggi yang <= nominal
  // (mis. bila ada biaya admin ditambahkan ke pembeli).
  const amount = parseInt(String(amountRaw).replace(/[^0-9]/g, ""), 10) || 0;
  let pkg = await env.DB.prepare("SELECT id,name FROM packages WHERE active=1 AND price = ?1 ORDER BY id LIMIT 1").bind(amount).first();
  if (!pkg) pkg = await env.DB.prepare("SELECT id,name FROM packages WHERE active=1 AND price <= ?1 ORDER BY price DESC LIMIT 1").bind(amount).first();
  if (!pkg) {
    // Nominal tak dikenali: simpan jejak agar Head Admin bisa tindak lanjut manual.
    await env.DB.prepare("INSERT INTO license_codes (code, package_id, status, created_at, created_by, note) VALUES (?1, (SELECT id FROM packages ORDER BY price LIMIT 1), 'unused', ?2, 0, ?3)")
      .bind("TANPA-PAKET-" + refId.slice(0, 16), Date.now(), "lynk-nominal-tak-cocok:" + refId + ":Rp" + amount).run();
    return json({ ok: true, matched: false });
  }

  // Buat kode unik untuk order ini.
  let code = "";
  for (let tries = 0; tries < 8; tries++) {
    const c = genLicenseCode();
    try {
      await env.DB.prepare("INSERT INTO license_codes (code, package_id, status, created_at, created_by, note) VALUES (?1, ?2, 'unused', ?3, 0, ?4)")
        .bind(c, pkg.id, Date.now(), tag).run();
      code = c; break;
    } catch (_) { /* tabrakan kode -> coba lagi */ }
  }
  if (!code) fail(500, "Gagal membuat kode");
  return json({ ok: true, code, package: pkg.name });
}

// Halaman klaim memanggil ini dengan Nomor Order -> kembalikan kodenya.
async function lynkClaim(env, url) {
  const order = String(url.searchParams.get("order") || "").trim().replace(/[^A-Za-z0-9\-_]/g, "");
  if (!order) fail(400, "Masukkan Nomor Order");
  const row = await env.DB.prepare(
    "SELECT c.code, c.status, p.name AS package_name FROM license_codes c JOIN packages p ON p.id = c.package_id WHERE c.note = ?1 LIMIT 1"
  ).bind("lynk:" + order).first();
  if (!row) fail(404, "Order belum ditemukan. Jika baru saja bayar, tunggu 1-2 menit lalu coba lagi.");
  return json({ ok: true, code: row.code, package_name: row.package_name, status: row.status });
}

// ---------- KODE LISENSI (voucher untuk dijual, mis. di lynk.id) ----------
// Alfabet tanpa huruf/angka yang mirip (0/O, 1/I) supaya kode gampang disalin pembeli.
const CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
function genLicenseCode() {
  const b = crypto.getRandomValues(new Uint8Array(12));
  let s = "";
  for (let i = 0; i < 12; i++) { s += CODE_ALPHABET[b[i] % CODE_ALPHABET.length]; if (i === 3 || i === 7) s += "-"; }
  return "JKAM-" + s; // JKAM-XXXX-XXXX-XXXX
}

// Head Admin membuat sejumlah kode untuk satu paket.
async function adminGenCodes(req, env, acc) {
  const b = await body(req);
  const pkg = await env.DB.prepare("SELECT id, name FROM packages WHERE id = ?1").bind(b.package_id | 0).first();
  if (!pkg) fail(400, "Paket tidak ditemukan");
  const count = Math.max(1, Math.min(100, (b.count | 0) || 1));
  const note = String(b.note || "").slice(0, 80);
  const now = Date.now();
  const made = [];
  for (let i = 0; i < count; i++) {
    for (let tries = 0; tries < 6; tries++) {
      const code = genLicenseCode();
      try {
        await env.DB.prepare(
          "INSERT INTO license_codes (code, package_id, status, created_at, created_by, note) VALUES (?1, ?2, 'unused', ?3, ?4, ?5)"
        ).bind(code, pkg.id, now, acc.id, note).run();
        made.push(code); break;
      } catch (_) { /* tabrakan UNIQUE (sangat jarang) -> coba kode lain */ }
    }
  }
  return json({ ok: true, codes: made, package_name: pkg.name });
}

// Daftar kode + ringkasan terpakai/belum (untuk monitoring).
async function adminCodes(env, url) {
  const status = url.searchParams.get("status");
  const pkgId = url.searchParams.get("package_id");
  const where = [], args = [];
  if (status === "unused" || status === "used") { where.push("c.status = ?" + (args.length + 1)); args.push(status); }
  if (pkgId) { where.push("c.package_id = ?" + (args.length + 1)); args.push(pkgId | 0); }
  const w = where.length ? "WHERE " + where.join(" AND ") : "";
  const { results } = await env.DB.prepare(
    `SELECT c.id, c.code, c.status, c.created_at, c.used_at, c.note, p.name AS package_name, p.price,
            a.name AS used_by_name, a.username AS used_by_username
     FROM license_codes c JOIN packages p ON p.id = c.package_id
     LEFT JOIN accounts a ON a.id = c.used_by
     ${w} ORDER BY c.created_at DESC, c.id DESC LIMIT 500`
  ).bind(...args).all();
  const perPkg = await env.DB.prepare(
    `SELECT p.id, p.name, COUNT(c.id) AS total, SUM(CASE WHEN c.status='used' THEN 1 ELSE 0 END) AS used
     FROM license_codes c JOIN packages p ON p.id = c.package_id GROUP BY p.id ORDER BY p.name`
  ).all();
  const sum = await env.DB.prepare(
    "SELECT COUNT(*) AS total, SUM(CASE WHEN status='used' THEN 1 ELSE 0 END) AS used FROM license_codes"
  ).first();
  const total = sum.total || 0, used = sum.used || 0;
  return json({ codes: results, total, used, unused: total - used, per_package: perPkg.results });
}

async function adminDeleteCode(env, id) {
  const c = await env.DB.prepare("SELECT status FROM license_codes WHERE id = ?1").bind(id).first();
  if (!c) fail(404, "Kode tidak ditemukan");
  if (c.status === "used") fail(400, "Kode sudah dipakai, tidak bisa dihapus");
  await env.DB.prepare("DELETE FROM license_codes WHERE id = ?1").bind(id).run();
  return json({ ok: true });
}

// Owner menukar kode -> paket langsung aktif (ditambahkan setelah masa aktif sekarang).
async function ownerRedeem(req, env, acc) {
  const b = await body(req);
  const norm = String(b.code || "").toUpperCase().replace(/[^A-Z0-9]/g, "");
  if (!norm) fail(400, "Masukkan kode lisensi");
  const row = await env.DB.prepare(
    `SELECT c.*, p.name AS package_name, p.duration_days FROM license_codes c JOIN packages p ON p.id = c.package_id
     WHERE REPLACE(UPPER(c.code), '-', '') = ?1`
  ).bind(norm).first();
  if (!row) fail(404, "Kode lisensi tidak ditemukan");
  if (row.status === "used") fail(409, "Kode ini sudah pernah dipakai");
  // Klaim atomik: hanya berhasil bila masih 'unused' (cegah tukar ganda).
  const claim = await env.DB.prepare(
    "UPDATE license_codes SET status='used', used_by=?1, used_at=?2 WHERE id=?3 AND status='unused'"
  ).bind(acc.id, Date.now(), row.id).run();
  if (!claim.meta.changes) fail(409, "Kode ini baru saja dipakai");
  const cur = await activeLicense(env, acc.id);
  const start = cur ? cur.expires_at : Date.now(); // perpanjangan ditumpuk di atas masa aktif
  const exp = start + row.duration_days * DAY;
  await env.DB.prepare(
    "INSERT INTO licenses (owner_id, package_id, status, requested_at, starts_at, expires_at, approved_by, note) VALUES (?1, ?2, 'active', ?3, ?3, ?4, 0, ?5)"
  ).bind(acc.id, row.package_id, start, exp, ("Kode " + row.code).slice(0, 200)).run();
  return json({ ok: true, package_name: row.package_name, expires_at: exp });
}

async function adminGrant(req, env, acc, ownerId) {
  const b = await body(req);
  const pkg = await env.DB.prepare("SELECT * FROM packages WHERE id = ?1").bind(b.package_id | 0).first();
  if (!pkg) fail(400, "Paket tidak ditemukan");
  const days = (b.days | 0) > 0 ? b.days | 0 : pkg.duration_days;
  const cur = await activeLicense(env, ownerId);
  const start = cur ? cur.expires_at : Date.now();
  await env.DB.prepare(
    "INSERT INTO licenses (owner_id, package_id, status, requested_at, starts_at, expires_at, approved_by, note) VALUES (?1, ?2, 'active', ?3, ?3, ?4, ?5, 'Diberikan Head Admin')"
  ).bind(ownerId, pkg.id, start, start + days * DAY, acc.id).run();
  return json({ ok: true });
}

async function adminPackages(req, env, id) {
  if (req.method === "GET") {
    const { results } = await env.DB.prepare("SELECT * FROM packages ORDER BY price").all();
    return json({ packages: results });
  }
  const b = await body(req);
  const f = {
    name: String(b.name || "").trim().slice(0, 40), max_users: b.max_users | 0, storage_gb: b.storage_gb | 0,
    duration_days: b.duration_days | 0, price: b.price | 0, description: String(b.description || "").slice(0, 120),
    active: b.active === false || b.active === 0 ? 0 : 1,
  };
  if (!f.name || f.max_users < 1 || f.storage_gb < 1 || f.duration_days < 1) fail(400, "Data paket tidak lengkap");
  if (id) {
    await env.DB.prepare("UPDATE packages SET name=?1,max_users=?2,storage_gb=?3,duration_days=?4,price=?5,description=?6,active=?7 WHERE id=?8")
      .bind(f.name, f.max_users, f.storage_gb, f.duration_days, f.price, f.description, f.active, id).run();
  } else {
    await env.DB.prepare("INSERT INTO packages (name,max_users,storage_gb,duration_days,price,description,active) VALUES (?1,?2,?3,?4,?5,?6,?7)")
      .bind(f.name, f.max_users, f.storage_gb, f.duration_days, f.price, f.description, f.active).run();
  }
  return json({ ok: true });
}

// ---------- router ----------
async function route(req, env, url, ctx) {
  const p = url.pathname; const M = req.method;
  let m;
  if (p === "/api/health") return json({ ok: true, app: "JKam" });
  if (p === "/api/packages" && M === "GET") {
    const { results } = await env.DB.prepare("SELECT id,name,max_users,storage_gb,duration_days,price,description FROM packages WHERE active=1 ORDER BY price").all();
    return json({ packages: results });
  }
  if (p === "/api/lynk/webhook" && M === "GET")
    return json({ ok: true, service: "JKam lynk.id webhook", info: "Endpoint ini hanya menerima notifikasi POST dari lynk.id. Pesan ini tandanya endpoint aktif.", configured: !!env.LYNK_MERCHANT_KEY });
  if (p === "/api/lynk/webhook" && M === "POST") return lynkWebhook(req, env);
  if (p === "/api/lynk/claim" && M === "GET") return lynkClaim(env, url);
  if (p === "/api/lynk/debug" && M === "GET") {
    const o = await env.AUDIO.get("lynk-debug.json");
    return json(o ? await o.json() : { empty: true, info: "Belum ada payload lynk.id yang masuk." });
  }
  if (p === "/api/auth/login" && M === "POST") return login(req, env);
  if (p === "/api/auth/register" && M === "POST") return registerOwner(req, env);

  const acc = await auth(req, env, url);
  if (p === "/api/me") return me(env, acc);
  if (p === "/api/auth/logout" && M === "POST") {
    const h = req.headers.get("Authorization") || "";
    await env.DB.prepare("DELETE FROM sessions WHERE token_hash = ?1").bind(await sha256(h.slice(7))).run();
    return json({ ok: true });
  }
  if (p === "/api/auth/password" && M === "POST") return changePassword(req, env, acc);

  // user
  if (p === "/api/upload" && M === "POST") return upload(req, env, acc, ctx);
  if (p === "/api/user/heartbeat" && M === "POST") return heartbeat(req, env, acc);
  if (p === "/api/user/command" && M === "GET") return getCommand(env, acc);
  if (p === "/api/user/command/ack" && M === "POST") return ackCommand(req, env, acc);
  if (p === "/api/user/fcm-token" && M === "POST") return saveFcmToken(req, env, acc);

  // rekaman
  if ((m = /^\/api\/rec\/([A-Za-z0-9\-]+)\/audio$/.exec(p)) && M === "GET") return streamAudio(req, env, acc, m[1]);
  if ((m = /^\/api\/rec\/([A-Za-z0-9\-]+)$/.exec(p)) && M === "DELETE") { need(acc, "owner", "headadmin"); return deleteRecording(env, acc, m[1]); }

  // owner
  if (p.startsWith("/api/owner/")) {
    need(acc, "owner");
    if (p === "/api/owner/summary") return ownerSummary(env, acc);
    if (p === "/api/owner/license" && M === "POST") return ownerRequestLicense(req, env, acc);
    if (p === "/api/owner/redeem" && M === "POST") return ownerRedeem(req, env, acc);
    if (p === "/api/owner/users" && M === "GET") return json({ users: await ownerUsers(env, acc.id) });
    if (p === "/api/owner/users" && M === "POST") return ownerCreateUser(req, env, acc);
    if ((m = /^\/api\/owner\/users\/(\d+)\/command$/.exec(p)) && M === "POST") return setCommand(req, env, acc, m[1] | 0);
    if ((m = /^\/api\/owner\/users\/(\d+)$/.exec(p))) {
      if (M === "PATCH") return updateUser(req, env, acc, m[1] | 0);
      if (M === "DELETE") return deleteUser(env, acc, m[1] | 0);
    }
    if (p === "/api/owner/recordings" && M === "GET") return listRecordings(env, url, { owner_id: acc.id });
    if (p === "/api/owner/recordings/delete" && M === "POST") return bulkDelete(req, env, acc);
    if (p === "/api/owner/messages" && M === "GET") return listMessages(env, acc.id, "owner");
    if (p === "/api/owner/messages" && M === "POST") return sendMessage(env, acc.id, "owner", (await body(req)).body);
  }

  // head admin
  if (p.startsWith("/api/admin/")) {
    need(acc, "headadmin");
    if (p === "/api/admin/summary") return adminSummary(env);
    if (p === "/api/admin/owners") return adminOwners(env);
    if (p === "/api/admin/activity") return adminActivity(env);
    if (p === "/api/admin/messages" && M === "GET") return listMessages(env, +url.searchParams.get("owner_id"), "admin");
    if (p === "/api/admin/messages" && M === "POST") { const b = await body(req); return sendMessage(env, +b.owner_id, "admin", b.body); }
    if (p === "/api/admin/messages/unread") return adminUnreadMessages(env);
    if ((m = /^\/api\/admin\/owners\/(\d+)$/.exec(p))) {
      if (M === "PATCH") return adminUpdateOwner(req, env, m[1] | 0);
      if (M === "DELETE") return adminDeleteOwner(env, m[1] | 0);
    }
    if ((m = /^\/api\/admin\/owners\/(\d+)\/users$/.exec(p))) return json({ users: await ownerUsers(env, m[1] | 0) });
    if ((m = /^\/api\/admin\/owners\/(\d+)\/grant$/.exec(p)) && M === "POST") return adminGrant(req, env, acc, m[1] | 0);
    if ((m = /^\/api\/admin\/users\/(\d+)\/command$/.exec(p)) && M === "POST") return setCommand(req, env, acc, m[1] | 0);
    if ((m = /^\/api\/admin\/users\/(\d+)$/.exec(p))) {
      if (M === "PATCH") return updateUser(req, env, acc, m[1] | 0);
      if (M === "DELETE") return deleteUser(env, acc, m[1] | 0);
    }
    if (p === "/api/admin/licenses") return adminLicenses(env, url);
    if ((m = /^\/api\/admin\/licenses\/(\d+)\/(approve|reject)$/.exec(p)) && M === "POST")
      return adminApprove(req, env, acc, m[1] | 0, m[2] === "approve");
    if (p === "/api/admin/codes" && M === "GET") return adminCodes(env, url);
    if (p === "/api/admin/codes/generate" && M === "POST") return adminGenCodes(req, env, acc);
    if ((m = /^\/api\/admin\/codes\/(\d+)$/.exec(p)) && M === "DELETE") return adminDeleteCode(env, m[1] | 0);
    if (p === "/api/admin/packages") return adminPackages(req, env, null);
    if ((m = /^\/api\/admin\/packages\/(\d+)$/.exec(p)) && M === "PATCH") return adminPackages(req, env, m[1] | 0);
    if (p === "/api/admin/recordings" && M === "GET") return listRecordings(env, url, {});
    if (p === "/api/admin/recordings/delete" && M === "POST") return bulkDelete(req, env, acc);
  }
  fail(404, "Tidak ditemukan");
}

// Halaman klaim kode untuk pembeli lynk.id (dibuka dari teks produk / email lynk.id).
const CLAIM_HTML = String.raw`<!doctype html>
<html lang="id"><head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>Ambil Kode Lisensi JKam</title>
<style>
  *{box-sizing:border-box}body{margin:0;font-family:system-ui,-apple-system,Segoe UI,Roboto,sans-serif;background:#F4F2FB;color:#1e1b2e;display:flex;justify-content:center;padding:20px}
  .card{background:#fff;max-width:460px;width:100%;border-radius:20px;padding:26px 22px;box-shadow:0 10px 40px rgba(60,40,120,.12);margin-top:14px}
  h1{font-size:21px;margin:0 0 4px}.sub{color:#6b6880;font-size:14px;margin:0 0 18px}
  label{font-size:13px;font-weight:600;color:#4b4860}
  input{width:100%;padding:13px 14px;border:1px solid #e3e0ef;border-radius:12px;font-size:16px;margin-top:6px;text-transform:uppercase}
  button{width:100%;padding:14px;border:none;border-radius:12px;background:#6D28D9;color:#fff;font-size:16px;font-weight:700;margin-top:14px;cursor:pointer}
  button.sec{background:#efeafc;color:#6D28D9}
  .code{font-family:ui-monospace,Menlo,Consolas,monospace;font-size:22px;font-weight:700;letter-spacing:1px;background:#F4F2FB;border:1px dashed #b8a8e8;border-radius:12px;padding:16px;text-align:center;margin:8px 0;word-break:break-all}
  .ok{background:#ecfdf3;border:1px solid #abefc6;color:#067647;padding:12px;border-radius:12px;font-size:14px}
  .err{background:#fef3f2;border:1px solid #fecdca;color:#b42318;padding:12px;border-radius:12px;font-size:14px;margin-top:12px}
  ol{padding-left:20px;line-height:1.6;font-size:14px;color:#3b3850}.hide{display:none}
  .pk{display:inline-block;background:#f0ebff;color:#6D28D9;border-radius:999px;padding:3px 10px;font-size:13px;font-weight:600;margin-bottom:8px}
</style></head><body>
<div class="card">
  <h1>Ambil Kode Lisensi JKam</h1>
  <p class="sub">Masukkan Nomor Order dari struk / email pembelian lynk.id kamu.</p>
  <div id="form">
    <label for="o">Nomor Order</label>
    <input id="o" placeholder="mis. INV-xxxxxxxx" autocomplete="off">
    <button id="go">Ambil Kode Saya</button>
    <div id="err" class="err hide"></div>
  </div>
  <div id="result" class="hide">
    <div id="pk" class="pk"></div>
    <div class="ok">Kode lisensi kamu siap. Salin lalu aktifkan di aplikasi JKam.</div>
    <div class="code" id="code"></div>
    <button class="sec" id="copy">Salin Kode</button>
    <p style="font-size:14px;font-weight:600;margin:18px 0 6px">Cara mengaktifkan:</p>
    <ol>
      <li>Buka JKam Owner: <a id="ownerlink" href="#">daftar / masuk di sini</a></li>
      <li>Di halaman <b>Beranda</b>, isi kolom <b>"Punya Kode Lisensi?"</b></li>
      <li>Tempel kode di atas, tekan <b>Aktifkan</b>. Paket langsung aktif.</li>
    </ol>
    <button id="openowner">Buka JKam Owner</button>
  </div>
</div>
<script>
  var base = location.origin;
  document.getElementById("ownerlink").href = base + "/?app=owner";
  var qOrder = new URLSearchParams(location.search).get("order");
  if (qOrder) document.getElementById("o").value = qOrder;
  function showErr(m){ var e=document.getElementById("err"); e.textContent=m; e.classList.remove("hide"); }
  async function claim(){
    var order=document.getElementById("o").value.trim();
    if(!order){ showErr("Isi Nomor Order dulu ya."); return; }
    document.getElementById("err").classList.add("hide");
    try{
      var r=await fetch(base+"/api/lynk/claim?order="+encodeURIComponent(order));
      var d=await r.json();
      if(!r.ok) throw new Error(d.error||"Gagal");
      document.getElementById("code").textContent=d.code;
      document.getElementById("pk").textContent="Paket "+d.package_name;
      document.getElementById("form").classList.add("hide");
      document.getElementById("result").classList.remove("hide");
    }catch(e){ showErr(e.message||"Order tidak ditemukan."); }
  }
  document.getElementById("go").onclick=claim;
  document.getElementById("o").addEventListener("keydown",function(e){ if(e.key==="Enter") claim(); });
  document.getElementById("copy").onclick=function(){
    var t=document.getElementById("code").textContent;
    try{ navigator.clipboard.writeText(t); this.textContent="Tersalin ✓"; }catch(e){ this.textContent="Salin manual: "+t; }
  };
  document.getElementById("openowner").onclick=function(){ location.href=base+"/?app=owner"; };
</script>
</body></html>`;

export default {
  async fetch(req, env, ctx) {
    const url = new URL(req.url);
    if (url.pathname === "/klaim")
      return new Response(CLAIM_HTML, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "no-cache" } });
    if (url.pathname === "/panduan")
      return new Response(GUIDE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    if (url.pathname === "/flyer")
      return new Response(FLYER_HTML, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    if (url.pathname === "/online")
      return new Response(ONLINE_HTML, { headers: { "Content-Type": "text/html; charset=utf-8", "Cache-Control": "public, max-age=3600" } });
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    // Unduhan APK (diunggah ke R2 oleh workflow build) — dipakai halaman promo HomeTech
    const dl = /^\/download\/(jkam-(?:user|owner|headadmin)\.apk)$/.exec(url.pathname);
    if (dl) {
      const obj = await env.AUDIO.get("apk/" + dl[1]);
      if (!obj) return new Response("APK belum tersedia", { status: 404 });
      return new Response(obj.body, { headers: {
        "Content-Type": "application/vnd.android.package-archive", "Content-Length": String(obj.size),
        "Content-Disposition": `attachment; filename="${dl[1]}"`, "Cache-Control": "no-cache" } });
    }
    if (url.pathname === "/api/public/apps") {
      const v = await env.AUDIO.get("apk/version.json");
      const info = v ? await v.json().catch(() => ({})) : {};
      const base = url.origin + "/download/";
      return json({ app: "JKam", version: info.version || null, built_at: info.built_at || null,
        downloads: { owner: base + "jkam-owner.apk", user: base + "jkam-user.apk" }, register: url.origin + "/?app=owner" });
    }
    if (url.pathname === "/logo.svg")
      return new Response(LOGO_SVG, { headers: { "Content-Type": "image/svg+xml", "Cache-Control": "public, max-age=86400" } });
    if (!url.pathname.startsWith("/api/"))
      // no-store: panel ini sering diperbarui (perbaikan bug dsb.) — tanpa ini, WebView di
      // app Owner/HeadAdmin bisa menyimpan versi lama dan tidak ambil perbaikan terbaru.
      return new Response(PANEL_HTML, { headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Cache-Control": "no-store, no-cache, must-revalidate",
        "Pragma": "no-cache" } });
    try {
      await bootstrap(env);
      return await route(req, env, url, ctx);
    } catch (e) {
      if (e instanceof HttpError) return json({ error: e.message }, e.status);
      return json({ error: "Server error: " + (e && e.message || e) }, 500);
    }
  },
};
