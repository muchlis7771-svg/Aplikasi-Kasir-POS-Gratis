package com.jdata.jkam

import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.content.Context
import android.content.Intent
import androidx.core.app.NotificationCompat

/** Notifikasi untuk perintah mulai/stop dari Owner. */
object CommandNotif {
    private const val CHANNEL = "jkam_cmd"
    private const val ID = 21

    /** Hapus notifikasi permintaan mulai (dipanggil saat rekaman benar-benar berjalan). */
    fun clear(ctx: Context) {
        try { ctx.getSystemService(NotificationManager::class.java).cancel(ID) } catch (_: Exception) {}
    }

    private fun channel(ctx: Context) {
        val nm = ctx.getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(
                NotificationChannel(CHANNEL, "Perintah Owner", NotificationManager.IMPORTANCE_HIGH).apply {
                    description = "Permintaan mulai/stop rekam dari Owner"
                }
            )
        }
    }

    /** Notifikasi informasi biasa (mis. rekaman dihentikan Owner). */
    fun show(ctx: Context, title: String, text: String) {
        channel(ctx)
        val n = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_mic)
            .setContentTitle(title)
            .setContentText(text)
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setAutoCancel(true)
            .build()
        ctx.getSystemService(NotificationManager::class.java).notify(ID, n)
    }

    /**
     * Permintaan MULAI rekam. Android melarang mulai mikrofon dari latar belakang,
     * jadi notifikasi ini membuka JKam saat diketuk, lalu perekaman dimulai dari depan
     * (indikator rekam tetap tampil — transparan, bukan diam-diam).
     */
    fun showStartRequest(ctx: Context) {
        channel(ctx)
        val intent = Intent(ctx, MainActivity::class.java)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("start_cmd", true)
        val pi = PendingIntent.getActivity(
            ctx, 2, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_mic)
            .setContentTitle("Owner meminta mulai merekam")
            .setContentText("Tekan \"Ya, mulai\" untuk mulai merekam.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setAutoCancel(true)
            .setOngoing(true)                 // tetap tampil sampai ditanggapi (tidak mudah terlewat)
            .setContentIntent(pi)
            // Nyalakan layar seperti panggilan masuk bila sistem mengizinkan, agar perekam
            // tidak "lupa" menanggapi saat auto-start tidak memungkinkan.
            .setFullScreenIntent(pi, true)
            .addAction(R.drawable.ic_mic, "Ya, mulai", pi)
            .build()
        ctx.getSystemService(NotificationManager::class.java).notify(ID, n)
    }

    /**
     * Permintaan MULAI rekam KAMERA (depan/belakang). Sama seperti rekam suara: dipakai
     * hanya bila sistem menolak memulai kamera dari latar belakang; membuka JKam lalu
     * perekaman dimulai dari depan (indikator kamera tetap tampil — transparan).
     */
    fun showCameraRequest(ctx: Context, facing: String) {
        channel(ctx)
        val which = if (facing == "front") "kamera depan" else "kamera belakang"
        val intent = Intent(ctx, MainActivity::class.java)
            .setFlags(Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_SINGLE_TOP)
            .putExtra("cam_cmd", facing)
        val pi = PendingIntent.getActivity(
            ctx, 4, intent, PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE
        )
        val n = NotificationCompat.Builder(ctx, CHANNEL)
            .setSmallIcon(R.drawable.ic_mic)
            .setContentTitle("Owner meminta rekam $which")
            .setContentText("Tekan \"Ya, mulai\" untuk mulai merekam video.")
            .setPriority(NotificationCompat.PRIORITY_HIGH)
            .setCategory(NotificationCompat.CATEGORY_CALL)
            .setAutoCancel(true)
            .setOngoing(true)
            .setContentIntent(pi)
            .setFullScreenIntent(pi, true)
            .addAction(R.drawable.ic_mic, "Ya, mulai", pi)
            .build()
        ctx.getSystemService(NotificationManager::class.java).notify(ID, n)
    }
}
