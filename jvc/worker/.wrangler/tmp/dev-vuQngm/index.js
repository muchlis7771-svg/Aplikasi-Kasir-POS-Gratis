var __defProp = Object.defineProperty;
var __name = (target, value) => __defProp(target, "name", { value, configurable: true });

// src/index.js
import { DurableObject } from "cloudflare:workers";
var CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "Content-Type, Authorization",
  "Access-Control-Allow-Methods": "GET,POST,PUT,DELETE,OPTIONS"
};
var json = /* @__PURE__ */ __name((d, status = 200) => new Response(JSON.stringify(d), { status, headers: { "Content-Type": "application/json", ...CORS } }), "json");
var src_default = {
  async fetch(req, env) {
    const url = new URL(req.url);
    if (req.method === "OPTIONS") return new Response(null, { headers: CORS });
    if (url.pathname === "/download/jvc.apk") {
      const obj = await env.APK.get("apk/jvc.apk");
      if (!obj) return new Response("APK belum tersedia, coba lagi beberapa menit lagi.", { status: 404 });
      return new Response(obj.body, { headers: {
        "Content-Type": "application/vnd.android.package-archive",
        "Content-Length": String(obj.size),
        "Content-Disposition": 'attachment; filename="JVC.apk"',
        "Cache-Control": "no-cache"
      } });
    }
    if (url.pathname === "/api/public/apps") {
      const v = await env.APK.get("apk/version.json");
      const info = v ? await v.json().catch(() => ({})) : {};
      return json({
        app: "JVC",
        version: info.version || null,
        code: info.code || 0,
        built_at: info.built_at || null,
        downloads: { android: url.origin + "/download/jvc.apk" },
        web: url.origin + "/"
      });
    }
    if (url.pathname.startsWith("/api/") || url.pathname === "/ws") {
      const stub = env.HUB.get(env.HUB.idFromName("global"));
      return stub.fetch(req);
    }
    return env.ASSETS.fetch(req);
  }
};
var DEFAULT_SETTINGS = {
  app_name: "JVC",
  token_price: "1000",
  packages: "10,50,100,250,500",
  min_custom: "5",
  free_minutes: "5",
  free_days_new: "7",
  commission: "20",
  default_live_rate: "2",
  default_call_rate: "5",
  max_rate: "100",
  liver_payout_price: "800",
  min_withdraw: "50",
  bank_name: "BCA",
  bank_account: "-",
  bank_holder: "Headadmin JVC",
  qris_image: "",
  admin_wa: "",
  welcome_bonus: "0"
};
var now = /* @__PURE__ */ __name(() => Date.now(), "now");
var today = /* @__PURE__ */ __name(() => new Date(Date.now() + 7 * 36e5).toISOString().slice(0, 10), "today");
var enc = new TextEncoder();
var b64 = /* @__PURE__ */ __name((buf) => btoa(String.fromCharCode(...new Uint8Array(buf))), "b64");
var randHex = /* @__PURE__ */ __name((n) => [...crypto.getRandomValues(new Uint8Array(n))].map((b) => b.toString(16).padStart(2, "0")).join(""), "randHex");
async function pbkdf2(pass, salt, iter = 1e5) {
  const key = await crypto.subtle.importKey("raw", enc.encode(pass), "PBKDF2", false, ["deriveBits"]);
  return b64(await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: enc.encode(salt), iterations: iter }, key, 256));
}
__name(pbkdf2, "pbkdf2");
async function hashPass(p) {
  const salt = randHex(16);
  return `pbkdf2$100000$${salt}$${await pbkdf2(p, salt)}`;
}
__name(hashPass, "hashPass");
async function checkPass(p, h) {
  const [k, it, salt, hash] = String(h).split("$");
  if (k !== "pbkdf2" || !salt) return false;
  const got = await pbkdf2(p, salt, +it);
  if (got.length !== hash.length) return false;
  let d = 0;
  for (let i = 0; i < got.length; i++) d |= got.charCodeAt(i) ^ hash.charCodeAt(i);
  return d === 0;
}
__name(checkPass, "checkPass");
function normPhone(p) {
  if (!p) return null;
  let s = String(p).replace(/[^0-9+]/g, "");
  if (s.startsWith("+")) s = s.slice(1);
  if (s.startsWith("0")) s = "62" + s.slice(1);
  if (s.startsWith("8")) s = "62" + s;
  return s.length >= 9 ? s : null;
}
__name(normPhone, "normPhone");
var normEmail = /* @__PURE__ */ __name((e) => e && /.+@.+\..+/.test(e) ? String(e).trim().toLowerCase() : null, "normEmail");
var HttpError = class extends Error {
  static {
    __name(this, "HttpError");
  }
  constructor(msg, status = 400, extra) {
    super(msg);
    this.status = status;
    this.extra = extra;
  }
};
var fail = /* @__PURE__ */ __name((m, s = 400) => {
  throw new HttpError(m, s);
}, "fail");
var SCHEMA = `
CREATE TABLE IF NOT EXISTS users(
  id INTEGER PRIMARY KEY AUTOINCREMENT, role TEXT NOT NULL, name TEXT NOT NULL, email TEXT UNIQUE, phone TEXT UNIQUE,
  pass_hash TEXT NOT NULL, gender TEXT DEFAULT '', city TEXT DEFAULT '', bio TEXT DEFAULT '', avatar TEXT DEFAULT '',
  tokens INTEGER NOT NULL DEFAULT 0, earnings INTEGER NOT NULL DEFAULT 0, live_rate INTEGER NOT NULL DEFAULT 0,
  call_rate INTEGER NOT NULL DEFAULT 0, bank_info TEXT DEFAULT '', banned INTEGER NOT NULL DEFAULT 0,
  created_at INTEGER NOT NULL, last_seen INTEGER);
CREATE TABLE IF NOT EXISTS sessions(token TEXT PRIMARY KEY, user_id INTEGER NOT NULL, created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS settings(key TEXT PRIMARY KEY, value TEXT);
CREATE TABLE IF NOT EXISTS orders(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, tokens INTEGER NOT NULL,
  amount INTEGER NOT NULL, method TEXT NOT NULL, proof TEXT DEFAULT '', status TEXT NOT NULL DEFAULT 'pending', note TEXT DEFAULT '',
  created_at INTEGER NOT NULL, processed_at INTEGER);
CREATE TABLE IF NOT EXISTS ledger(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, kind TEXT NOT NULL,
  amount INTEGER NOT NULL, note TEXT DEFAULT '', created_at INTEGER NOT NULL);
CREATE TABLE IF NOT EXISTS free_usage(user_id INTEGER NOT NULL, day TEXT NOT NULL, minutes INTEGER NOT NULL DEFAULT 0, PRIMARY KEY(user_id, day));
CREATE TABLE IF NOT EXISTS messages(id INTEGER PRIMARY KEY AUTOINCREMENT, from_id INTEGER NOT NULL, to_id INTEGER NOT NULL,
  body TEXT NOT NULL, created_at INTEGER NOT NULL, read INTEGER NOT NULL DEFAULT 0);
CREATE INDEX IF NOT EXISTS idx_msg_pair ON messages(from_id, to_id);
CREATE TABLE IF NOT EXISTS withdrawals(id INTEGER PRIMARY KEY AUTOINCREMENT, user_id INTEGER NOT NULL, tokens INTEGER NOT NULL,
  amount INTEGER NOT NULL, bank_info TEXT NOT NULL, status TEXT NOT NULL DEFAULT 'pending', created_at INTEGER NOT NULL, processed_at INTEGER);
CREATE TABLE IF NOT EXISTS sessions_log(id INTEGER PRIMARY KEY AUTOINCREMENT, kind TEXT NOT NULL, liver_id INTEGER NOT NULL,
  payer_id INTEGER, minutes INTEGER NOT NULL DEFAULT 0, free_minutes INTEGER NOT NULL DEFAULT 0, tokens INTEGER NOT NULL DEFAULT 0,
  started_at INTEGER NOT NULL, ended_at INTEGER);`;
var Hub = class extends DurableObject {
  static {
    __name(this, "Hub");
  }
  constructor(ctx, env) {
    super(ctx, env);
    this.env = env;
    this.sqlApi = ctx.storage.sql;
    for (const stmt of SCHEMA.split(";").map((s) => s.trim()).filter(Boolean)) this.sqlApi.exec(stmt);
    this.sockets = /* @__PURE__ */ new Map();
    this.presence = /* @__PURE__ */ new Map();
    this.liveRooms = /* @__PURE__ */ new Map();
    this.busy = /* @__PURE__ */ new Set();
    this.calls = /* @__PURE__ */ new Map();
    this.billing = /* @__PURE__ */ new Map();
    this.ready = ctx.blockConcurrencyWhile(() => this.seedAdmin());
  }
  // --- sql helpers
  all(sql, ...p) {
    return this.sqlApi.exec(sql, ...p).toArray();
  }
  one(sql, ...p) {
    return this.all(sql, ...p)[0];
  }
  run(sql, ...p) {
    this.sqlApi.exec(sql, ...p);
  }
  insert(sql, ...p) {
    return this.one(sql + " RETURNING id", ...p).id;
  }
  setting(k) {
    const r = this.one("SELECT value FROM settings WHERE key=?", k);
    return r ? r.value : DEFAULT_SETTINGS[k];
  }
  num(k) {
    return Number(this.setting(k)) || 0;
  }
  allSettings() {
    const o = { ...DEFAULT_SETTINGS };
    for (const r of this.all("SELECT key,value FROM settings")) o[r.key] = r.value;
    return o;
  }
  getUser(id) {
    return this.one("SELECT * FROM users WHERE id=?", id);
  }
  ledger(uid, kind, amount, note = "") {
    this.run("INSERT INTO ledger(user_id,kind,amount,note,created_at) VALUES(?,?,?,?,?)", uid, kind, amount, note, now());
  }
  freeLeft(u) {
    if (!u || u.role !== "visitor") return 0;
    const days = this.num("free_days_new");
    if (days > 0 && now() - u.created_at > days * 864e5) return 0;
    const used = this.one("SELECT minutes FROM free_usage WHERE user_id=? AND day=?", u.id, today());
    return Math.max(0, this.num("free_minutes") - (used ? used.minutes : 0));
  }
  publicUser(u, extra = {}) {
    if (!u) return null;
    return {
      id: u.id,
      role: u.role,
      name: u.name,
      gender: u.gender,
      city: u.city,
      bio: u.bio,
      avatar: u.avatar,
      live_rate: u.live_rate,
      call_rate: u.call_rate,
      online: this.presence.has(u.id),
      live: this.liveRooms.has(u.id),
      busy: this.busy.has(u.id),
      ...extra
    };
  }
  selfUser(u) {
    return {
      ...this.publicUser(u),
      email: u.email,
      phone: u.phone,
      tokens: u.tokens,
      earnings: u.earnings,
      bank_info: u.bank_info,
      created_at: u.created_at,
      free_left: this.freeLeft(u)
    };
  }
  async seedAdmin() {
    if (this.one("SELECT id FROM users WHERE role='admin'")) return;
    const email = normEmail(this.env.ADMIN_EMAIL || "headadmin@jvc.id");
    const hash = this.env.ADMIN_PASS_HASH || await hashPass("admin12345");
    this.run("INSERT INTO users(role,name,email,pass_hash,created_at) VALUES('admin','Headadmin',?,?,?)", email, hash, now());
  }
  iceServers() {
    const list = [{ urls: ["stun:stun.l.google.com:19302", "stun:stun1.l.google.com:19302", "stun:stun.cloudflare.com:3478"] }];
    if (this.env.TURN_URL) list.push({ urls: this.env.TURN_URL.split(","), username: this.env.TURN_USER, credential: this.env.TURN_PASS });
    return list;
  }
  newSession(uid) {
    const t = randHex(32);
    this.run("INSERT INTO sessions(token,user_id,created_at) VALUES(?,?,?)", t, uid, now());
    return t;
  }
  userByToken(t) {
    const s = t && this.one("SELECT user_id FROM sessions WHERE token=?", t);
    return s ? this.getUser(s.user_id) : null;
  }
  // --- realtime helpers
  send(sid, ev, d) {
    const s = this.sockets.get(sid);
    if (s) try {
      s.ws.send(JSON.stringify({ e: ev, d }));
    } catch {
    }
  }
  emitUser(uid, ev, d) {
    for (const sid of this.presence.get(uid) || []) this.send(sid, ev, d);
  }
  emitAll(ev, d) {
    for (const sid of this.sockets.keys()) this.send(sid, ev, d);
  }
  emitAdmin(what) {
    for (const s of this.sockets.values()) if (s.role === "admin") this.send(s.id, "admin:refresh", what);
  }
  emitRoom(liverId, ev, d) {
    const r = this.liveRooms.get(liverId);
    if (!r) return;
    this.send(r.liverSocket, ev, d);
    for (const sid of r.viewers.values()) this.send(sid, ev, d);
  }
  pushUser(uid) {
    const u = this.getUser(uid);
    if (u) this.emitUser(uid, "me", this.selfUser(u));
  }
  kickUser(uid) {
    for (const sid of [...this.presence.get(uid) || []]) {
      try {
        this.sockets.get(sid)?.ws.close(4001, "unauthorized");
      } catch {
      }
      this.onClose(sid);
    }
  }
  notify(uid, text) {
    const admin = this.one("SELECT id FROM users WHERE role='admin' ORDER BY id LIMIT 1");
    if (!admin) return;
    const m = this.one("INSERT INTO messages(from_id,to_id,body,created_at) VALUES(?,?,?,?) RETURNING *", admin.id, uid, text, now());
    this.emitUser(uid, "dm", m);
  }
  // --- billing (dibayar di awal tiap menit)
  startBilling(key, { kind, payerId, liverId, rate, onStop }) {
    const logId = this.insert("INSERT INTO sessions_log(kind,liver_id,payer_id,started_at) VALUES(?,?,?,?)", kind, liverId, payerId, now());
    const b = { key, kind, payerId, liverId, rate, onStop, logId, timer: null };
    this.billing.set(key, b);
    if (!this.chargeMinute(b)) {
      this.stopBilling(key, "Token tidak cukup. Silakan beli token.");
      return false;
    }
    b.timer = setInterval(() => {
      if (!this.chargeMinute(b)) this.stopBilling(key, "Token / menit gratis kamu habis. Silakan beli token untuk melanjutkan.");
    }, 6e4);
    return true;
  }
  chargeMinute(b) {
    const payer = this.getUser(b.payerId);
    if (!payer) return false;
    const free = this.freeLeft(payer);
    if (free > 0) {
      this.run("INSERT INTO free_usage(user_id,day,minutes) VALUES(?,?,1) ON CONFLICT(user_id,day) DO UPDATE SET minutes=minutes+1", payer.id, today());
      this.run("UPDATE sessions_log SET minutes=minutes+1, free_minutes=free_minutes+1 WHERE id=?", b.logId);
    } else {
      if (payer.tokens < b.rate) return false;
      const share = Math.floor(b.rate * (100 - this.num("commission")) / 100);
      this.run("UPDATE users SET tokens=tokens-? WHERE id=?", b.rate, payer.id);
      this.run("UPDATE users SET earnings=earnings+? WHERE id=?", share, b.liverId);
      this.run("UPDATE sessions_log SET minutes=minutes+1, tokens=tokens+? WHERE id=?", b.rate, b.logId);
      const lname = this.getUser(b.liverId)?.name || "";
      this.ledger(payer.id, b.kind, -b.rate, `${b.kind === "call" ? "Video call" : "Nonton live"} ${lname}`);
      this.ledger(b.liverId, "earn", share, `${b.kind === "call" ? "Video call" : "Live"} dari ${payer.name}`);
      this.pushUser(b.liverId);
    }
    this.pushUser(payer.id);
    this.emitUser(payer.id, "billing:tick", { key: b.key, free_used: free > 0 });
    return true;
  }
  stopBilling(key, reason) {
    const b = this.billing.get(key);
    if (!b) return;
    clearInterval(b.timer);
    this.billing.delete(key);
    this.run("UPDATE sessions_log SET ended_at=? WHERE id=?", now(), b.logId);
    if (reason && b.onStop) b.onStop(reason);
  }
  leaveLive(liverId, viewerId, reason) {
    const room = this.liveRooms.get(liverId);
    if (!room) return;
    const sid = room.viewers.get(viewerId);
    if (!sid) return;
    room.viewers.delete(viewerId);
    this.stopBilling(`live:${liverId}:${viewerId}`);
    if (reason) this.send(sid, "live:kicked", { liverId, reason });
    this.send(room.liverSocket, "live:viewer-left", { socketId: sid, userId: viewerId });
    this.emitRoom(liverId, "live:count", { liverId, viewers: room.viewers.size });
  }
  endLive(liverId) {
    const room = this.liveRooms.get(liverId);
    if (!room) return;
    for (const sid of room.viewers.values()) this.send(sid, "live:ended", { liverId });
    for (const vid of [...room.viewers.keys()]) this.leaveLive(liverId, vid);
    this.liveRooms.delete(liverId);
    this.emitAll("lives:changed");
    this.emitAdmin("live");
  }
  endCall(callId, reason) {
    const c = this.calls.get(callId);
    if (!c) return;
    this.calls.delete(callId);
    this.stopBilling(`call:${callId}`);
    this.busy.delete(c.liverId);
    this.busy.delete(c.callerId);
    this.send(c.callerSocket, "call:ended", { callId, reason });
    if (c.liverSocket) this.send(c.liverSocket, "call:ended", { callId, reason });
    this.emitAll("lives:changed");
    this.emitAdmin("call");
  }
  // ---------------------------------------------------------------- HTTP
  async fetch(req) {
    await this.ready;
    const url = new URL(req.url);
    if (url.pathname === "/ws") return this.acceptWs(req, url);
    try {
      return json(await this.route(req, url));
    } catch (e) {
      if (!(e instanceof HttpError)) console.error(e);
      return json({ error: e.message || "Terjadi kesalahan", ...e.extra || {} }, e.status || 400);
    }
  }
  async route(req, url) {
    const p = url.pathname.replace(/^\/api/, ""), m = req.method;
    const body = m === "GET" ? {} : await req.json().catch(() => ({}));
    const q = Object.fromEntries(url.searchParams);
    if (p === "/config" && m === "GET") return this.config();
    if (p === "/register" && m === "POST") return this.register(body);
    if (p === "/login" && m === "POST") return this.login(body);
    const token = (req.headers.get("authorization") || "").replace(/^Bearer /, "");
    const me = this.userByToken(token);
    if (!me) fail("Silakan login dulu", 401);
    if (me.banned) fail("Akun diblokir. Hubungi Headadmin.", 403);
    let r;
    if (p === "/logout") {
      this.run("DELETE FROM sessions WHERE token=?", token);
      return { ok: 1 };
    }
    if (p === "/me" && m === "GET") return { user: this.selfUser(me) };
    if (p === "/me" && m === "PUT") return this.updateMe(me, body);
    if (p === "/livers") return this.livers();
    if (p === "/people") return this.people(me, q.gender);
    if (r = /^\/users\/(\d+)$/.exec(p)) {
      const u = this.getUser(+r[1]);
      if (!u || u.role === "admin") fail("Tidak ditemukan", 404);
      return { user: this.publicUser(u) };
    }
    if (p === "/chats") return this.chats(me);
    if (r = /^\/chats\/(\d+)$/.exec(p)) {
      const o = +r[1];
      const rows = this.all("SELECT * FROM messages WHERE (from_id=? AND to_id=?) OR (from_id=? AND to_id=?) ORDER BY id DESC LIMIT 200", me.id, o, o, me.id).reverse();
      this.run("UPDATE messages SET read=1 WHERE from_id=? AND to_id=?", o, me.id);
      return { messages: rows };
    }
    if (p === "/orders" && m === "POST") return this.createOrder(me, body);
    if (p === "/orders" && m === "GET") return { orders: this.all("SELECT id,tokens,amount,method,status,note,created_at,processed_at, proof<>'' has_proof FROM orders WHERE user_id=? ORDER BY id DESC LIMIT 50", me.id) };
    if ((r = /^\/orders\/(\d+)\/proof$/.exec(p)) && m === "PUT") {
      const o = this.one("SELECT * FROM orders WHERE id=? AND user_id=?", +r[1], me.id);
      if (!o || o.status !== "pending") fail("Pesanan tidak bisa diubah");
      const proof = String(body.proof || "");
      if (proof.length > 19e5) fail("Foto terlalu besar");
      this.run("UPDATE orders SET proof=? WHERE id=?", proof, o.id);
      this.emitAdmin("order");
      return { ok: 1 };
    }
    if (p === "/ledger") return { ledger: this.all("SELECT * FROM ledger WHERE user_id=? ORDER BY id DESC LIMIT 100", me.id) };
    if (p === "/withdrawals" && m === "POST") return this.withdraw(me, body);
    if (p === "/withdrawals") return { withdrawals: this.all("SELECT * FROM withdrawals WHERE user_id=? ORDER BY id DESC LIMIT 50", me.id) };
    if (p.startsWith("/admin/")) {
      if (me.role !== "admin") fail("Khusus Headadmin", 403);
      return this.adminRoute(p.slice(6), m, body, q);
    }
    fail("Tidak ditemukan", 404);
  }
  config() {
    const s = this.allSettings();
    return {
      app_name: s.app_name,
      token_price: +s.token_price,
      packages: s.packages.split(",").map(Number).filter(Boolean),
      min_custom: +s.min_custom,
      free_minutes: +s.free_minutes,
      free_days_new: +s.free_days_new,
      bank_name: s.bank_name,
      bank_account: s.bank_account,
      bank_holder: s.bank_holder,
      qris_image: s.qris_image,
      admin_wa: s.admin_wa,
      max_rate: +s.max_rate,
      min_withdraw: +s.min_withdraw,
      liver_payout_price: +s.liver_payout_price,
      commission: +s.commission,
      ice: this.iceServers()
    };
  }
  async register({ name, login, password, role, gender } = {}) {
    if (!name || String(name).trim().length < 2) fail("Nama minimal 2 huruf");
    if (!password || String(password).length < 6) fail("Password minimal 6 karakter");
    if (!["liver", "visitor"].includes(role)) fail("Pilih daftar sebagai Liver atau Pengunjung");
    const email = normEmail(login), phone = email ? null : normPhone(login);
    if (!email && !phone) fail("Masukkan email atau nomor WhatsApp yang valid");
    if (this.one("SELECT id FROM users WHERE email=? OR phone=?", email, phone)) fail("Email / No WA sudah terdaftar, silakan login");
    const hash = await hashPass(String(password));
    const bonus = role === "visitor" ? this.num("welcome_bonus") : 0;
    const uid = this.insert(
      `INSERT INTO users(role,name,email,phone,pass_hash,gender,tokens,live_rate,call_rate,created_at,last_seen)
      VALUES(?,?,?,?,?,?,?,?,?,?,?)`,
      role,
      String(name).trim().slice(0, 40),
      email,
      phone,
      hash,
      ["L", "P"].includes(gender) ? gender : "",
      bonus,
      this.num("default_live_rate"),
      this.num("default_call_rate"),
      now(),
      now()
    );
    if (bonus) this.ledger(uid, "bonus", bonus, "Bonus pendaftaran");
    this.emitAdmin("stats");
    return { token: this.newSession(uid), user: this.selfUser(this.getUser(uid)) };
  }
  async login({ login, password } = {}) {
    const email = normEmail(login), phone = email ? null : normPhone(login);
    const u = this.one("SELECT * FROM users WHERE (email IS NOT NULL AND email=?) OR (phone IS NOT NULL AND phone=?)", email, phone);
    if (!u || !await checkPass(String(password || ""), u.pass_hash)) fail("Email/No WA atau password salah");
    if (u.banned) fail("Akun diblokir. Hubungi Headadmin.");
    return { token: this.newSession(u.id), user: this.selfUser(u) };
  }
  async updateMe(u, b) {
    const maxRate = this.num("max_rate");
    const clamp = /* @__PURE__ */ __name((v, d) => Math.max(1, Math.min(maxRate, parseInt(v) || d)), "clamp");
    this.run(
      "UPDATE users SET name=?, gender=?, city=?, bio=?, avatar=?, live_rate=?, call_rate=?, bank_info=? WHERE id=?",
      String(b.name ?? u.name).trim().slice(0, 40) || u.name,
      ["L", "P", ""].includes(b.gender) ? b.gender : u.gender,
      String(b.city ?? u.city).slice(0, 40),
      String(b.bio ?? u.bio).slice(0, 300),
      typeof b.avatar === "string" && b.avatar.length < 15e5 ? b.avatar : u.avatar,
      u.role === "liver" ? clamp(b.live_rate, u.live_rate) : u.live_rate,
      u.role === "liver" ? clamp(b.call_rate, u.call_rate) : u.call_rate,
      String(b.bank_info ?? u.bank_info).slice(0, 200),
      u.id
    );
    if (b.new_password) {
      if (String(b.new_password).length < 6) fail("Password baru minimal 6 karakter");
      this.run("UPDATE users SET pass_hash=? WHERE id=?", await hashPass(String(b.new_password)), u.id);
    }
    return { user: this.selfUser(this.getUser(u.id)) };
  }
  livers() {
    const list = this.all("SELECT * FROM users WHERE role='liver' AND banned=0 ORDER BY last_seen DESC LIMIT 200").map((u) => {
      const room = this.liveRooms.get(u.id);
      return this.publicUser(u, room ? { live_title: room.title, viewers: room.viewers.size } : {});
    }).sort((a, b) => b.live - a.live || b.online - a.online);
    return { livers: list };
  }
  people(me, g) {
    const gf = g === "L" || g === "P";
    const rows = this.all(`SELECT * FROM users WHERE role='visitor' AND banned=0 AND id<>? ${gf ? "AND gender=?" : ""} ORDER BY last_seen DESC LIMIT 200`, ...gf ? [me.id, g] : [me.id]);
    return { people: rows.map((u) => this.publicUser(u)) };
  }
  chats(me) {
    const rows = this.all(`SELECT m.* FROM messages m JOIN (SELECT MAX(id) mid FROM messages WHERE from_id=? OR to_id=?
      GROUP BY CASE WHEN from_id=? THEN to_id ELSE from_id END) x ON m.id=x.mid ORDER BY m.id DESC`, me.id, me.id, me.id);
    return { chats: rows.map((m) => {
      const other = this.getUser(m.from_id === me.id ? m.to_id : m.from_id);
      if (!other) return null;
      const unread = this.one("SELECT COUNT(*) c FROM messages WHERE from_id=? AND to_id=? AND read=0", other.id, me.id).c;
      return { user: other.role === "admin" ? { id: other.id, name: "Headadmin", role: "admin", avatar: "" } : this.publicUser(other), last: m, unread };
    }).filter(Boolean) };
  }
  createOrder(me, b) {
    const tokens = parseInt(b.tokens);
    if (!tokens || tokens < this.num("min_custom")) fail(`Minimal pembelian ${this.num("min_custom")} token`);
    const method = b.method === "qris" ? "qris" : "transfer";
    const proof = typeof b.proof === "string" && b.proof.length < 19e5 ? b.proof : "";
    const order = this.one(
      "INSERT INTO orders(user_id,tokens,amount,method,proof,created_at) VALUES(?,?,?,?,?,?) RETURNING id,tokens,amount,method,status,created_at",
      me.id,
      tokens,
      tokens * this.num("token_price"),
      method,
      proof,
      now()
    );
    this.emitAdmin("order");
    return { order };
  }
  withdraw(u, b) {
    if (u.role !== "liver") fail("Khusus liver");
    const tokens = parseInt(b.tokens);
    if (!tokens || tokens < this.num("min_withdraw")) fail(`Minimal pencairan ${this.num("min_withdraw")} token`);
    if (tokens > u.earnings) fail("Pendapatan tidak cukup");
    const bank = String(b.bank_info || u.bank_info || "").trim();
    if (!bank) fail("Isi info rekening / e-wallet tujuan");
    this.run("UPDATE users SET earnings=earnings-?, bank_info=? WHERE id=?", tokens, bank.slice(0, 200), u.id);
    this.run("INSERT INTO withdrawals(user_id,tokens,amount,bank_info,created_at) VALUES(?,?,?,?,?)", u.id, tokens, tokens * this.num("liver_payout_price"), bank.slice(0, 200), now());
    this.ledger(u.id, "withdraw", -tokens, "Pengajuan pencairan");
    this.emitAdmin("withdraw");
    return { user: this.selfUser(this.getUser(u.id)) };
  }
  adminRoute(p, m, b, q) {
    let r;
    if (p === "/stats") return this.stats();
    if (p === "/users") {
      let sql = "SELECT * FROM users WHERE role<>'admin'";
      const a = [];
      if (q.role === "liver" || q.role === "visitor") {
        sql += " AND role=?";
        a.push(q.role);
      }
      if (q.q) {
        sql += " AND (name LIKE ? OR email LIKE ? OR phone LIKE ?)";
        a.push(`%${q.q}%`, `%${q.q}%`, `%${q.q}%`);
      }
      let rows = this.all(sql + " ORDER BY id DESC LIMIT 500", ...a).map((u) => ({ ...this.selfUser(u), banned: u.banned, last_seen: u.last_seen }));
      if (q.online === "1") rows = rows.filter((u) => u.online);
      return { users: rows };
    }
    if (r = /^\/users\/(\d+)\/bonus$/.exec(p)) {
      const u = this.getUser(+r[1]);
      const amt = parseInt(b.tokens);
      if (!u || u.role === "admin") fail("User tidak ditemukan");
      if (!amt) fail("Jumlah token tidak valid");
      const note = String(b.note || "Bonus dari Headadmin").slice(0, 100);
      if (u.role === "liver" && b.target !== "tokens") this.run("UPDATE users SET earnings=MAX(0,earnings+?) WHERE id=?", amt, u.id);
      else this.run("UPDATE users SET tokens=MAX(0,tokens+?) WHERE id=?", amt, u.id);
      this.ledger(u.id, "bonus", amt, note);
      this.pushUser(u.id);
      this.notify(u.id, `\u{1F381} Kamu menerima bonus ${amt} token dari Headadmin. ${note}`);
      return { user: this.selfUser(this.getUser(u.id)) };
    }
    if (r = /^\/users\/(\d+)\/ban$/.exec(p)) {
      const u = this.getUser(+r[1]);
      if (!u || u.role === "admin") fail("User tidak ditemukan");
      this.run("UPDATE users SET banned=? WHERE id=?", b.banned ? 1 : 0, u.id);
      if (b.banned) {
        this.run("DELETE FROM sessions WHERE user_id=?", u.id);
        this.kickUser(u.id);
      }
      return { ok: 1 };
    }
    if (p === "/orders") {
      const st = q.status || "pending";
      return { orders: this.all(`SELECT o.*, u.name, u.email, u.phone FROM orders o JOIN users u ON u.id=o.user_id ${st === "all" ? "" : "WHERE o.status=?"} ORDER BY o.id DESC LIMIT 200`, ...st === "all" ? [] : [st]) };
    }
    if (r = /^\/orders\/(\d+)$/.exec(p)) {
      const o = this.one("SELECT * FROM orders WHERE id=?", +r[1]);
      if (!o || o.status !== "pending") fail("Pesanan sudah diproses");
      const ok = b.action === "approve";
      this.run("UPDATE orders SET status=?, note=?, processed_at=? WHERE id=?", ok ? "approved" : "rejected", String(b.note || "").slice(0, 200), now(), o.id);
      if (ok) {
        this.run("UPDATE users SET tokens=tokens+? WHERE id=?", o.tokens, o.user_id);
        this.ledger(o.user_id, "topup", o.tokens, `Pembelian #${o.id}`);
        this.notify(o.user_id, `\u2705 Pembelian ${o.tokens} token (#${o.id}) sudah dikonfirmasi. Selamat menikmati!`);
      } else this.notify(o.user_id, `\u274C Pembelian token #${o.id} ditolak. ${b.note || ""}`);
      this.pushUser(o.user_id);
      return { ok: 1 };
    }
    if (p === "/withdrawals" && m === "GET") return { withdrawals: this.all("SELECT w.*, u.name, u.email, u.phone FROM withdrawals w JOIN users u ON u.id=w.user_id ORDER BY (w.status='pending') DESC, w.id DESC LIMIT 200") };
    if (r = /^\/withdrawals\/(\d+)$/.exec(p)) {
      const w = this.one("SELECT * FROM withdrawals WHERE id=?", +r[1]);
      if (!w || w.status !== "pending") fail("Sudah diproses");
      const paid = b.action === "paid";
      this.run("UPDATE withdrawals SET status=?, processed_at=? WHERE id=?", paid ? "paid" : "rejected", now(), w.id);
      if (!paid) {
        this.run("UPDATE users SET earnings=earnings+? WHERE id=?", w.tokens, w.user_id);
        this.ledger(w.user_id, "refund", w.tokens, "Pencairan ditolak");
      }
      this.notify(w.user_id, paid ? `\u{1F4B8} Pencairan ${w.tokens} token (Rp ${w.amount.toLocaleString("id-ID")}) sudah ditransfer.` : "\u274C Pencairan ditolak, token dikembalikan.");
      this.pushUser(w.user_id);
      return { ok: 1 };
    }
    if (p === "/settings" && m === "GET") return { settings: this.allSettings() };
    if (p === "/settings" && m === "PUT") {
      for (const k of Object.keys(DEFAULT_SETTINGS)) if (k in b) {
        const v = String(b[k]);
        if (v.length > 19e5) fail("Gambar QRIS terlalu besar");
        this.run("INSERT INTO settings(key,value) VALUES(?,?) ON CONFLICT(key) DO UPDATE SET value=excluded.value", k, v);
      }
      return { settings: this.allSettings() };
    }
    if (p === "/sessions") return { sessions: this.all("SELECT s.*, l.name liver_name, p.name payer_name FROM sessions_log s JOIN users l ON l.id=s.liver_id LEFT JOIN users p ON p.id=s.payer_id ORDER BY s.id DESC LIMIT 200") };
    fail("Tidak ditemukan", 404);
  }
  stats() {
    const c = /* @__PURE__ */ __name((sql, ...a) => this.one(sql, ...a).c, "c");
    const online = [...this.presence.keys()].map((id) => this.getUser(id)).filter(Boolean);
    const dayStart = (/* @__PURE__ */ new Date(today() + "T00:00:00+07:00")).getTime();
    const active = [...this.calls.values()].filter((x) => x.state === "active");
    return {
      livers: c("SELECT COUNT(*) c FROM users WHERE role='liver'"),
      visitors: c("SELECT COUNT(*) c FROM users WHERE role='visitor'"),
      new_today: c("SELECT COUNT(*) c FROM users WHERE role<>'admin' AND created_at>=?", dayStart),
      online_livers: online.filter((u) => u.role === "liver").length,
      online_visitors: online.filter((u) => u.role === "visitor").length,
      live_now: this.liveRooms.size,
      calls_now: active.length,
      pending_orders: c("SELECT COUNT(*) c FROM orders WHERE status='pending'"),
      pending_withdrawals: c("SELECT COUNT(*) c FROM withdrawals WHERE status='pending'"),
      revenue_today: c("SELECT COALESCE(SUM(amount),0) c FROM orders WHERE status='approved' AND processed_at>=?", dayStart),
      revenue_total: c("SELECT COALESCE(SUM(amount),0) c FROM orders WHERE status='approved'"),
      tokens_spent_today: c("SELECT COALESCE(SUM(tokens),0) c FROM sessions_log WHERE started_at>=?", dayStart),
      live_rooms: [...this.liveRooms.values()].map((r) => ({ liver: this.publicUser(this.getUser(r.liverId)), title: r.title, viewers: r.viewers.size, startedAt: r.startedAt })),
      active_calls: active.map((x) => ({ caller: this.getUser(x.callerId)?.name, liver: this.getUser(x.liverId)?.name, startedAt: x.startedAt })),
      signups: this.all("SELECT date((created_at/1000)+25200,'unixepoch') d, role, COUNT(*) c FROM users WHERE role<>'admin' AND created_at>=? GROUP BY d, role ORDER BY d", now() - 14 * 864e5)
    };
  }
  // ---------------------------------------------------------------- WebSocket
  acceptWs(req, url) {
    if (req.headers.get("Upgrade") !== "websocket") return new Response("Expected websocket", { status: 426 });
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    const u = this.userByToken(url.searchParams.get("token"));
    if (!u || u.banned) {
      server.close(4001, "unauthorized");
      return new Response(null, { status: 101, webSocket: client });
    }
    const sid = randHex(10);
    const sock = { id: sid, uid: u.id, role: u.role, ws: server };
    this.sockets.set(sid, sock);
    if (!this.presence.has(u.id)) this.presence.set(u.id, /* @__PURE__ */ new Set());
    this.presence.get(u.id).add(sid);
    this.run("UPDATE users SET last_seen=? WHERE id=?", now(), u.id);
    server.addEventListener("message", (ev) => {
      let msg;
      try {
        msg = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (msg.e === "ping") return this.send(sid, "pong");
      const ack = /* @__PURE__ */ __name((d) => {
        if (msg.a) try {
          server.send(JSON.stringify({ a: msg.a, d }));
        } catch {
        }
      }, "ack");
      try {
        this.onEvent(sock, msg.e, msg.d || {}, ack);
      } catch (e) {
        console.error(e);
        ack({ error: "Terjadi kesalahan" });
      }
    });
    server.addEventListener("close", () => this.onClose(sid));
    server.addEventListener("error", () => this.onClose(sid));
    this.send(sid, "hello", { socketId: sid });
    this.emitAdmin("presence");
    this.emitAll("presence", { id: u.id, online: true });
    return new Response(null, { status: 101, webSocket: client });
  }
  onClose(sid) {
    const sock = this.sockets.get(sid);
    if (!sock) return;
    this.sockets.delete(sid);
    const uid = sock.uid;
    const set = this.presence.get(uid);
    set?.delete(sid);
    const room = this.liveRooms.get(uid);
    if (room && room.liverSocket === sid) this.endLive(uid);
    for (const [lid, r] of this.liveRooms) if (r.viewers.get(uid) === sid) this.leaveLive(lid, uid);
    for (const c of [...this.calls.values()]) if (c.callerSocket === sid || c.liverSocket === sid) this.endCall(c.id, "Koneksi terputus");
    if (set && set.size === 0) {
      this.presence.delete(uid);
      this.run("UPDATE users SET last_seen=? WHERE id=?", now(), uid);
      this.emitAll("presence", { id: uid, online: false });
    }
    this.emitAdmin("presence");
  }
  onEvent(sock, ev, d, ack) {
    const uid = sock.uid, sid = sock.id;
    const me = /* @__PURE__ */ __name(() => this.getUser(uid), "me");
    switch (ev) {
      case "dm:send": {
        const target = this.getUser(+d.to);
        const body = String(d.body || "").trim().slice(0, 1e3);
        if (!target || !body || target.id === uid) return ack({ error: "Pesan tidak valid" });
        const m = this.one("INSERT INTO messages(from_id,to_id,body,created_at) VALUES(?,?,?,?) RETURNING *", uid, target.id, body, now());
        this.emitUser(target.id, "dm", m);
        this.emitUser(uid, "dm", m);
        return ack({ message: m });
      }
      case "dm:read":
        return this.run("UPDATE messages SET read=1 WHERE from_id=? AND to_id=?", +d.from, uid);
      case "dm:typing":
        return this.emitUser(+d.to, "dm:typing", { from: uid });
      case "live:start": {
        if (sock.role !== "liver") return ack({ error: "Khusus liver" });
        if (this.busy.has(uid)) return ack({ error: "Selesaikan video call dulu" });
        if (this.liveRooms.has(uid)) this.endLive(uid);
        this.liveRooms.set(uid, { liverId: uid, title: String(d.title || "Live eksklusif").slice(0, 80), startedAt: now(), viewers: /* @__PURE__ */ new Map(), liverSocket: sid });
        this.emitAll("lives:changed");
        this.emitAdmin("live");
        return ack({ ok: 1 });
      }
      case "live:stop": {
        const r = this.liveRooms.get(uid);
        if (r && r.liverSocket === sid) this.endLive(uid);
        return;
      }
      case "live:join": {
        const liverId = +d.liverId;
        const room = this.liveRooms.get(liverId);
        const u = me();
        if (!room) return ack({ error: "Live sudah berakhir" });
        if (u.id === liverId) return ack({ error: "Ini live kamu sendiri" });
        if (room.viewers.has(uid)) this.leaveLive(liverId, uid);
        const liver = this.getUser(liverId);
        room.viewers.set(uid, sid);
        if (u.role !== "admin") {
          const ok = this.startBilling(`live:${liverId}:${uid}`, {
            kind: "live",
            payerId: uid,
            liverId,
            rate: liver.live_rate,
            onStop: /* @__PURE__ */ __name((reason) => this.leaveLive(liverId, uid, reason), "onStop")
          });
          if (!ok) {
            room.viewers.delete(uid);
            return ack({ error: "Token kamu tidak cukup. Beli token dulu ya.", needTokens: true });
          }
        }
        this.send(room.liverSocket, "live:viewer-joined", { socketId: sid, user: this.publicUser(u) });
        this.emitRoom(liverId, "live:count", { liverId, viewers: room.viewers.size });
        this.emitAdmin("live");
        return ack({ ok: 1, title: room.title, liver: this.publicUser(liver), liverSocket: room.liverSocket, viewers: room.viewers.size });
      }
      case "live:leave": {
        const r = this.liveRooms.get(+d.liverId);
        if (r && r.viewers.get(uid) === sid) this.leaveLive(+d.liverId, uid);
        return;
      }
      case "live:chat": {
        const liverId = +d.liverId;
        const room = this.liveRooms.get(liverId);
        const body = String(d.body || "").trim().slice(0, 300);
        if (!room || !body) return;
        if (uid !== liverId && !room.viewers.has(uid)) return;
        const u = me();
        return this.emitRoom(liverId, "live:chat", { liverId, from: { id: uid, name: u.name, role: u.role }, body, at: now() });
      }
      case "call:request": {
        const liverId = +d.liverId;
        const liver = this.getUser(liverId);
        const u = me();
        if (!liver || liver.role !== "liver") return ack({ error: "Liver tidak ditemukan" });
        if (u.role !== "visitor") return ack({ error: "Video call hanya untuk pengunjung" });
        if (!this.presence.has(liverId)) return ack({ error: "Liver sedang offline" });
        if (this.busy.has(liverId) || this.liveRooms.has(liverId)) return ack({ error: "Liver sedang sibuk / live" });
        if (this.freeLeft(u) <= 0 && u.tokens < liver.call_rate) return ack({ error: `Token tidak cukup. Butuh ${liver.call_rate} token/menit.`, needTokens: true });
        const id = randHex(8);
        this.calls.set(id, { id, callerId: uid, liverId, callerSocket: sid, liverSocket: null, state: "ringing", startedAt: null });
        this.busy.add(liverId);
        this.busy.add(uid);
        this.emitUser(liverId, "call:incoming", { callId: id, from: this.publicUser(u), rate: liver.call_rate });
        setTimeout(() => {
          const c = this.calls.get(id);
          if (c && c.state === "ringing") this.endCall(id, "Tidak dijawab");
        }, 4e4);
        this.emitAll("lives:changed");
        return ack({ callId: id, liver: this.publicUser(liver) });
      }
      case "call:accept": {
        const c = this.calls.get(d.callId);
        if (!c || c.liverId !== uid || c.state !== "ringing") return ack({ error: "Panggilan sudah berakhir" });
        c.liverSocket = sid;
        c.state = "active";
        c.startedAt = now();
        for (const other of this.presence.get(uid) || []) if (other !== sid) this.send(other, "call:ended", { callId: c.id, reason: "Dijawab di perangkat lain" });
        const ok = this.startBilling(`call:${c.id}`, { kind: "call", payerId: c.callerId, liverId: uid, rate: me().call_rate, onStop: /* @__PURE__ */ __name((reason) => this.endCall(c.id, reason), "onStop") });
        if (!ok) return ack({ error: "Token penelepon tidak cukup" });
        this.send(c.callerSocket, "call:accepted", { callId: c.id, liverSocket: sid });
        this.emitAdmin("call");
        return ack({ ok: 1, callerSocket: c.callerSocket, caller: this.publicUser(this.getUser(c.callerId)) });
      }
      case "call:reject": {
        const c = this.calls.get(d.callId);
        if (c && c.liverId === uid) this.endCall(c.id, "Panggilan ditolak");
        return;
      }
      case "call:end": {
        const c = this.calls.get(d.callId);
        if (c && (c.liverId === uid || c.callerId === uid)) this.endCall(c.id, "Panggilan selesai");
        return;
      }
      case "rtc:signal": {
        const target = this.sockets.get(d.to);
        if (!target) return;
        const tu = target.uid;
        const related = [...this.calls.values()].some((c) => c.callerId === uid && c.liverId === tu || c.liverId === uid && c.callerId === tu) || this.liveRooms.get(uid)?.viewers.has(tu) || this.liveRooms.get(tu)?.viewers.has(uid);
        if (related) this.send(target.id, "rtc:signal", { from: sid, data: d.data });
        return;
      }
    }
  }
};

// ../../../e2e/node_modules/wrangler/templates/middleware/middleware-ensure-req-body-drained.ts
var drainBody = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } finally {
    try {
      if (request.body !== null && !request.bodyUsed) {
        const reader = request.body.getReader();
        while (!(await reader.read()).done) {
        }
      }
    } catch (e) {
      console.error("Failed to drain the unused request body.", e);
    }
  }
}, "drainBody");
var middleware_ensure_req_body_drained_default = drainBody;

// ../../../e2e/node_modules/wrangler/templates/middleware/middleware-miniflare3-json-error.ts
function reduceError(e) {
  return {
    name: e?.name,
    message: e?.message ?? String(e),
    stack: e?.stack,
    cause: e?.cause === void 0 ? void 0 : reduceError(e.cause)
  };
}
__name(reduceError, "reduceError");
var jsonError = /* @__PURE__ */ __name(async (request, env, _ctx, middlewareCtx) => {
  try {
    return await middlewareCtx.next(request, env);
  } catch (e) {
    const error = reduceError(e);
    const body = JSON.stringify(error);
    const headers = {
      "Content-Type": "application/json",
      "MF-Experimental-Error-Stack": "true"
    };
    const encoded = encodeURIComponent(body);
    if (encoded.length <= 8192) {
      headers["MF-Experimental-Error-Stack-Payload"] = encoded;
    }
    return new Response(body, { status: 500, headers });
  }
}, "jsonError");
var middleware_miniflare3_json_error_default = jsonError;

// .wrangler/tmp/bundle-QwBksn/middleware-insertion-facade.js
var __INTERNAL_WRANGLER_MIDDLEWARE__ = [
  middleware_ensure_req_body_drained_default,
  middleware_miniflare3_json_error_default
];
var middleware_insertion_facade_default = src_default;

// ../../../e2e/node_modules/wrangler/templates/middleware/common.ts
var __facade_middleware__ = [];
function __facade_register__(...args) {
  __facade_middleware__.push(...args.flat());
}
__name(__facade_register__, "__facade_register__");
function __facade_invokeChain__(request, env, ctx, dispatch, middlewareChain) {
  const [head, ...tail] = middlewareChain;
  const middlewareCtx = {
    dispatch,
    next(newRequest, newEnv) {
      return __facade_invokeChain__(newRequest, newEnv, ctx, dispatch, tail);
    }
  };
  return head(request, env, ctx, middlewareCtx);
}
__name(__facade_invokeChain__, "__facade_invokeChain__");
function __facade_invoke__(request, env, ctx, dispatch, finalMiddleware) {
  return __facade_invokeChain__(request, env, ctx, dispatch, [
    ...__facade_middleware__,
    finalMiddleware
  ]);
}
__name(__facade_invoke__, "__facade_invoke__");

// .wrangler/tmp/bundle-QwBksn/middleware-loader.entry.ts
var __Facade_ScheduledController__ = class ___Facade_ScheduledController__ {
  constructor(scheduledTime, cron, noRetry) {
    this.scheduledTime = scheduledTime;
    this.cron = cron;
    this.#noRetry = noRetry;
  }
  scheduledTime;
  cron;
  static {
    __name(this, "__Facade_ScheduledController__");
  }
  #noRetry;
  noRetry() {
    if (!(this instanceof ___Facade_ScheduledController__)) {
      throw new TypeError("Illegal invocation");
    }
    this.#noRetry();
  }
};
function wrapExportedHandler(worker) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return worker;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  const fetchDispatcher = /* @__PURE__ */ __name(function(request, env, ctx) {
    if (worker.fetch === void 0) {
      throw new Error("Handler does not export a fetch() function.");
    }
    return worker.fetch(request, env, ctx);
  }, "fetchDispatcher");
  return {
    ...worker,
    fetch(request, env, ctx) {
      const dispatcher = /* @__PURE__ */ __name(function(type, init) {
        if (type === "scheduled" && worker.scheduled !== void 0) {
          const controller = new __Facade_ScheduledController__(
            Date.now(),
            init.cron ?? "",
            () => {
            }
          );
          return worker.scheduled(controller, env, ctx);
        }
      }, "dispatcher");
      return __facade_invoke__(request, env, ctx, dispatcher, fetchDispatcher);
    }
  };
}
__name(wrapExportedHandler, "wrapExportedHandler");
function wrapWorkerEntrypoint(klass) {
  if (__INTERNAL_WRANGLER_MIDDLEWARE__ === void 0 || __INTERNAL_WRANGLER_MIDDLEWARE__.length === 0) {
    return klass;
  }
  for (const middleware of __INTERNAL_WRANGLER_MIDDLEWARE__) {
    __facade_register__(middleware);
  }
  return class extends klass {
    #fetchDispatcher = /* @__PURE__ */ __name((request, env, ctx) => {
      this.env = env;
      this.ctx = ctx;
      if (super.fetch === void 0) {
        throw new Error("Entrypoint class does not define a fetch() function.");
      }
      return super.fetch(request);
    }, "#fetchDispatcher");
    #dispatcher = /* @__PURE__ */ __name((type, init) => {
      if (type === "scheduled" && super.scheduled !== void 0) {
        const controller = new __Facade_ScheduledController__(
          Date.now(),
          init.cron ?? "",
          () => {
          }
        );
        return super.scheduled(controller);
      }
    }, "#dispatcher");
    fetch(request) {
      return __facade_invoke__(
        request,
        this.env,
        this.ctx,
        this.#dispatcher,
        this.#fetchDispatcher
      );
    }
  };
}
__name(wrapWorkerEntrypoint, "wrapWorkerEntrypoint");
var WRAPPED_ENTRY;
if (typeof middleware_insertion_facade_default === "object") {
  WRAPPED_ENTRY = wrapExportedHandler(middleware_insertion_facade_default);
} else if (typeof middleware_insertion_facade_default === "function") {
  WRAPPED_ENTRY = wrapWorkerEntrypoint(middleware_insertion_facade_default);
}
var middleware_loader_entry_default = WRAPPED_ENTRY;
export {
  Hub,
  __INTERNAL_WRANGLER_MIDDLEWARE__,
  middleware_loader_entry_default as default
};
//# sourceMappingURL=index.js.map
