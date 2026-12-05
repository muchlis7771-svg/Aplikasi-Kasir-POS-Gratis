package com.jdata.jkam

import android.content.Context
import androidx.work.Constraints
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.NetworkType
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
        if (!p.loggedIn) return Result.success()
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
