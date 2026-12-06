# JVC · Live, Video Call & Chat berbasis Token

- Web: https://jvc.muchlis7771.workers.dev · APK: https://jvc.muchlis7771.workers.dev/download/jvc.apk
- Role: **Headadmin** (login `headadmin@jvc.id`), **Liver**, **Pengunjung**. Daftar cukup email / no WA.

## Struktur
| Folder | Isi |
|---|---|
| `worker/` | Cloudflare Worker + Durable Object `Hub` (API, WebSocket realtime, billing token per menit, data SQLite). Deploy: `.github/workflows/jvc-deploy.yml` |
| `public/` | Aplikasi web (dipakai web & di dalam APK) |
| `mobile/` | Proyek Android (Capacitor). Build: `.github/workflows/jvc-apk.yml` |

## Pembaruan otomatis
Setiap push ke `main` yang mengubah `jvc/public/**` atau `jvc/mobile/**`:
1. Web langsung diperbarui (jvc-deploy).
2. APK baru dibuild (versi = nomor run), ditandatangani kunci tetap (disimpan privat di R2 `jvc-apk/signing/`), diunggah ke R2, dan `version.json` diperbarui (jvc-apk).
3. APK lama yang dibuka akan mengecek `/api/public/apps` dan menampilkan layar **Update tersedia** yang wajib.

## Catatan produksi
- Video memakai WebRTC peer-to-peer + STUN. Untuk jaringan seluler yang ketat, tambahkan TURN: secret/var `TURN_URL`, `TURN_USER`, `TURN_PASS` di worker.
- Live memakai mesh (liver kirim ke tiap penonton) → nyaman ±10–20 penonton per live.
- Ganti password Headadmin lewat menu Pengaturan setelah login pertama.
