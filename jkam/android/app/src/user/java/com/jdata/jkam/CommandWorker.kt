package com.jdata.jkam

import android.content.Context
import androidx.work.Constraints
import androidx.work.Data
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.NetworkType
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.Worker
import androidx.work.WorkerParameters
import java.util.concurrent.TimeUnit

/**
 * Cadangan saat aplikasi tertutup: tiap ~15 menit memeriksa perintah dari Owner.
 * Bila ada perintah "mulai" dan belum merekam, tampilkan notifikasi untuk dibuka user.
 * (Saat aplikasi terbuka, MainActivity memeriksa jauh lebih cepat; saat merekam,
 * RecorderService menangani perintah "stop".)
 */
class CommandWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        val p = Prefs(applicationContext)
        if (!p.loggedIn || !p.consentGiven) return Result.success()
        // Mode Siaga: layanan sudah hidup & memeriksa perintah sendiri (termasuk "release"),
        // sekaligus mengirim heartbeat tiap ~72 detik.
        if (RecorderService.alive) return Result.success()
        // Layanan latar sedang mati (sering karena OEM membekukan aplikasi saat HP diam, mis.
        // tengah malam). Kirim heartbeat tiap siklus ini (~15 menit) supaya status tetap "online".
        try { Api.heartbeat(p, false) } catch (_: Throwable) {}
        // Bangkitkan lagi layanan siaga yang mati, supaya perekam kembali bisa menerima perintah
        // & merekam otomatis tanpa dibuka — inilah yang memulihkan rekam otomatis di pergantian
        // hari. Berhasil saat baterai sudah di-whitelist ("Tidak Dibatasi"), yang mengizinkan
        // start layanan dari latar belakang di Android 12+. Bila ditolak sistem, lanjut ke jalur
        // perintah di bawah (yang akan menampilkan notifikasi untuk diketuk sekali).
        if (p.remoteControl && p.standbyMode) {
            try { RecorderService.enterStandby(applicationContext); return Result.success() } catch (_: Throwable) {}
        }
        if (!p.remoteControl) {
            // Kendali jarak jauh mati: tetap cek, tapi hanya proses "release".
            val c = Api.command(p) ?: return Result.success()
            if (c.first == "release") { Api.ackCommand(p, c.second); CommandOps.release(applicationContext) }
            return Result.success()
        }
        if (RecorderService.running) return Result.success()
        val cmd = Api.command(p) ?: return Result.success()
        when (cmd.first) {
            "start" -> { Api.ackCommand(p, cmd.second); RecorderService.startOrPrompt(applicationContext) }
            "stop" -> Api.ackCommand(p, cmd.second)   // tidak sedang merekam, anggap selesai
            "cam_front" -> { Api.ackCommand(p, cmd.second); CameraService.startOrPrompt(applicationContext, "front") }
            "cam_back" -> { Api.ackCommand(p, cmd.second); CameraService.startOrPrompt(applicationContext, "back") }
            "cam_stop" -> { Api.ackCommand(p, cmd.second); CameraService.stop(applicationContext) }
            "release" -> { Api.ackCommand(p, cmd.second); CommandOps.release(applicationContext) }
        }
        return Result.success()
    }

    companion object {
        fun schedule(ctx: Context) {
            val req = PeriodicWorkRequestBuilder<CommandWorker>(15, TimeUnit.MINUTES)
                .setConstraints(Constraints.Builder().setRequiredNetworkType(NetworkType.CONNECTED).build())
                .addTag("jkam-cmd")
                .build()
            WorkManager.getInstance(ctx).enqueueUniquePeriodicWork("jkam-cmd", ExistingPeriodicWorkPolicy.UPDATE, req)
        }

        fun cancel(ctx: Context) {
            WorkManager.getInstance(ctx).cancelUniqueWork("jkam-cmd")
        }
    }
}

/**
 * Bantuan cepat khusus sesaat setelah HP menyala: alih-alih menunggu sampai 15 menit
 * (siklus CommandWorker biasa) untuk percobaan berikutnya bila siaga gagal bangkit saat
 * boot (kondisi sistem belum stabil, race boot, dll), worker ini mencoba ulang tiap ~45
 * detik selama beberapa menit pertama saja. Setelah itu CommandWorker 15-menit yang
 * mengambil alih selamanya. Jadi walau HP di-restart ribuan kali, siaga selalu dicoba
 * dibangkitkan berkali-kali dalam menit-menit pertama tanpa perekam/owner menyentuh HP.
 */
class BootKickWorker(ctx: Context, params: WorkerParameters) : Worker(ctx, params) {
    override fun doWork(): Result {
        val p = Prefs(applicationContext)
        if (!p.loggedIn || !p.consentGiven || !p.remoteControl || !p.standbyMode) return Result.success()
        if (!RecorderService.alive) {
            try { RecorderService.enterStandby(applicationContext) } catch (_: Throwable) {}
        }
        val attempt = inputData.getInt("attempt", 0)
        // Tetap jadwalkan percobaan berikutnya walau baru saja mencoba -> startForegroundService
        // bersifat async, jadi status `alive` belum tentu langsung ter-update di titik ini.
        // Percobaan ekstra yang ternyata tak perlu (siaga sudah hidup) tidak berbahaya: ia
        // akan langsung berhenti sendiri di awal fungsi kali berikutnya begitu `alive` true.
        if (!RecorderService.alive && attempt < 8) scheduleKick(applicationContext, attempt + 1)
        return Result.success()
    }

    companion object {
        fun scheduleKick(ctx: Context, attempt: Int = 0) {
            val data = Data.Builder().putInt("attempt", attempt).build()
            val req = OneTimeWorkRequestBuilder<BootKickWorker>()
                .setInitialDelay(45, TimeUnit.SECONDS)
                .setInputData(data)
                .addTag("jkam-cmd-kick")
                .build()
            WorkManager.getInstance(ctx).enqueueUniqueWork("jkam-cmd-kick", ExistingWorkPolicy.REPLACE, req)
        }
    }
}
