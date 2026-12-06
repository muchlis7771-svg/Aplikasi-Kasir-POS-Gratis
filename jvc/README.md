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
- Video memakai WebRTC + STUN + **TURN Cloudflare** (kredensial sementara dibuat otomatis oleh worker). Workflow deploy mencoba membuat kunci TURN sekali memakai `CLOUDFLARE_API_TOKEN`. Bila token itu tidak punya izin *Calls/Realtime*, buat kunci di Cloudflare Dashboard → Realtime → TURN Server, lalu isi GitHub Secret `CF_TURN_KEY_ID` dan `CF_TURN_KEY_TOKEN`. Cloudflare TURN gratis untuk 1.000 GB/bulan pertama.
- Kualitas: suara diprioritaskan (64 kbps, prioritas tinggi), video dibagi rata sesuai jumlah penonton, sambung ulang otomatis bila jaringan putus sebentar.
- Live memakai mesh (liver kirim ke tiap penonton) → nyaman ±10–20 penonton per live.
- Ganti password Headadmin lewat menu Pengaturan setelah login pertama.
