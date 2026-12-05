package com.jdata.jkam

import android.app.Activity
import android.content.Context
import android.content.Intent
import android.os.Bundle
import android.os.Handler
import android.os.Looper
import android.provider.Settings

/**
 * Jendela tak terlihat yang terbuka sekejap lalu langsung tutup. Gunanya: menjadikan aplikasi
 * "di depan" sebentar supaya layanan siaga boleh mengambil akses kamera/mikrofon — lalu akses itu
 * tetap berlaku walau layar HP mati.
 *
 * Dipakai untuk menghilangkan keharusan perekam membuka JKam sendiri setelah HP restart:
 * selama izin "Tampil di atas aplikasi lain" diberikan, Android mengizinkan jendela ini dibuka
 * dari latar belakang (mis. dari BootReceiver atau saat perintah kamera datang), sehingga rekam
 * kamera & suara jarak jauh langsung siap tanpa menyentuh HP.
 *
 * Tidak menampilkan apa pun (tema transparan, tanpa animasi) dan menutup diri < 1 detik.
 */
class StarterActivity : Activity() {

    companion object {
        private const val EXTRA_CAM = "start_cam_facing"

        /** Benar bila jendela boleh dibuka dari latar belakang (izin overlay diberikan). */
        fun canStartFromBackground(ctx: Context): Boolean = Settings.canDrawOverlays(ctx)

        /**
         * Buka jendela tak terlihat untuk menyiapkan layanan siaga dari latar belakang.
         * [camFacing] = "front"/"back" bila sekalian ingin memulai rekam kamera; null bila
         * hanya menyiapkan siaga (mis. setelah reboot). Kembalikan false bila tak diizinkan.
         */
        fun launch(ctx: Context, camFacing: String? = null): Boolean {
            if (!canStartFromBackground(ctx)) return false
            return try {
                ctx.startActivity(
                    Intent(ctx, StarterActivity::class.java)
                        .addFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_NO_ANIMATION
                            or Intent.FLAG_ACTIVITY_EXCLUDE_FROM_RECENTS)
                        .also { if (camFacing != null) it.putExtra(EXTRA_CAM, camFacing) })
                true
            } catch (_: Throwable) { false }
        }
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val p = Prefs(this)
        val facing = intent?.getStringExtra(EXTRA_CAM)

        if (p.loggedIn && p.consentGiven) {
            // Aplikasi kini di depan -> layanan siaga boleh ambil tipe kamera/mikrofon.
            if (p.remoteControl && p.standbyMode) {
                try { RecorderService.enterStandby(this) } catch (_: Throwable) {}
            }
            if (facing != null && CamEngine.hasCameraPerm(this) && !CamEngine.running) {
                // Beri jeda singkat agar layanan siaga sempat naik ke tipe kamera dulu.
                Handler(Looper.getMainLooper()).postDelayed({
                    try { CameraService.start(this, facing) } catch (_: Throwable) {}
                }, 400)
            }
        }

        // Tutup diri; tidak pernah menampilkan UI.
        Handler(Looper.getMainLooper()).postDelayed({ try { finish() } catch (_: Exception) {} }, 700)
    }
}
