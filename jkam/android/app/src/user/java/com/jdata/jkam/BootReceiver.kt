package com.jdata.jkam

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent

/**
 * Menghidupkan kembali Mode Siaga setelah HP dinyalakan ulang atau setelah aplikasi
 * diperbarui. Tanpa ini, sesudah reboot layanan siaga mati sampai user membuka aplikasi,
 * sehingga perintah "mulai rekam" terpaksa minta konfirmasi (ketuk) di HP perekam.
 *
 * Catatan OS: di Android 14+ memulai layanan mikrofon dari boot bisa ditolak sistem.
 * Bila ditolak, enterStandby gagal diam-diam (ditangkap), tapi CommandWorker (polling)
 * dan pendaftaran FCM tetap dihidupkan agar perintah tetap sampai.
 */
class BootReceiver : BroadcastReceiver() {
    override fun onReceive(ctx: Context, intent: Intent) {
        when (intent.action) {
            Intent.ACTION_BOOT_COMPLETED,
            Intent.ACTION_MY_PACKAGE_REPLACED,
            "android.intent.action.QUICKBOOT_POWERON",
            "com.htc.intent.action.QUICKBOOT_POWERON" -> {}
            else -> return
        }
        val p = Prefs(ctx)
        if (!p.loggedIn || !p.consentGiven) return

        // Daftarkan ulang token FCM & jadwalkan poller cadangan (beacon online selalu jalan
        // selama login, sama seperti saat aplikasi dibuka -> konsisten dgn MainActivity).
        try { FirebaseMsgService.registerToken(ctx) } catch (_: Throwable) {}
        try { CommandWorker.schedule(ctx) } catch (_: Throwable) {}

        // Hidupkan kembali layanan siaga agar Owner bisa mulai rekam tanpa user menyentuh HP.
        if (p.remoteControl && p.standbyMode) {
            // Bila izin "Tampil di atas aplikasi lain" ada: buka jendela tak terlihat supaya layanan
            // siaga boleh mengambil akses KAMERA + mikrofon walau HP baru menyala — tanpa perekam
            // membuka aplikasi. Tanpa izin itu, Android 14 menolak kamera dari boot, jadi cukup
            // hidupkan siaga mikrofon (rekam suara tetap jalan; kamera menyusul saat JKam dibuka).
            if (StarterActivity.canStartFromBackground(ctx)) {
                if (!StarterActivity.launch(ctx)) {
                    if (!RecorderService.alive) try { RecorderService.enterStandby(ctx) } catch (_: Throwable) {}
                }
            } else if (!RecorderService.alive) {
                try { RecorderService.enterStandby(ctx) } catch (_: Throwable) {}
            }
            // Jaring pengaman: HP baru saja menyala, sistem bisa menolak start layanan sesaat.
            // Coba lagi tiap ~45 detik selama beberapa menit pertama alih-alih menunggu siklus
            // 15 menit biasa -> siaga pulih lebih cepat tanpa siapa pun menyentuh HP.
            try { BootKickWorker.scheduleKick(ctx) } catch (_: Throwable) {}
        }
    }
}
