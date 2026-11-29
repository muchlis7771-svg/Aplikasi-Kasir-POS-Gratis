package com.jdata.jkam

import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.content.pm.ServiceInfo
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat

/**
 * Pintu masuk rekam kamera (depan/belakang) yang diminta Owner dari jauh.
 *
 * Jalur utama: bila RecorderService (mode siaga) hidup dan sudah bertipe camera, kamera
 * direkam DI DALAM layanan siaga itu (CamEngine). Layanan siaga dinyalakan saat JKam terbuka,
 * jadi Android tetap mengizinkan kamera saat HP di latar belakang — persis seperti rekam suara.
 *
 * Jalur cadangan (siaga mati): layanan ini sendiri menjadi layanan latar depan kamera. Jalur
 * ini hanya andal saat JKam terbuka / diketuk dari notifikasi, karena Android 11+ memblokir
 * kamera untuk layanan yang dibuat dari latar belakang. Bila diblokir, perekam diminta
 * mengetuk sekali lewat notifikasi (transparan, tidak disembunyikan).
 */
class CameraService : Service() {

    companion object {
        const val ACTION_START = "com.jdata.jkam.CAM_START"
        const val ACTION_STOP = "com.jdata.jkam.CAM_STOP"
        const val EXTRA_FACING = "facing"            // "front" atau "back"
        private const val CHANNEL = "jkam_cam"
        private const val NOTIF_ID = 8

        val running: Boolean get() = CamEngine.running
        val facing: String get() = CamEngine.facing
        val chunks: Int get() = CamEngine.chunks
        var lastError: String?
            get() = CamEngine.lastError
            set(v) { CamEngine.lastError = v }

        private val main = Handler(Looper.getMainLooper())

        /** Mulai rekam kamera. Pilih layanan siaga bila bisa, selain itu layanan kamera sendiri. */
        fun start(ctx: Context, facing: String) {
            if (CamEngine.running) return
            val rs = RecorderService.instance
            if (rs != null && RecorderService.alive && RecorderService.camCapable) {
                main.post { rs.startCamera(facing) }
                return
            }
            ContextCompat.startForegroundService(
                ctx, Intent(ctx, CameraService::class.java).setAction(ACTION_START).putExtra(EXTRA_FACING, facing))
        }

        fun stop(@Suppress("UNUSED_PARAMETER") ctx: Context) {
            main.post { CamEngine.stop() }
        }

        /**
         * Mulai rekam kamera langsung tanpa sentuh HP. Bila sistem menolak, tampilkan
         * permintaan agar perekam mengetuk sekali.
         */
        fun startOrPrompt(ctx: Context, facing: String) {
            if (CamEngine.running) return
            val rs = RecorderService.instance
            // Jalur mulus: layanan siaga sudah bertipe kamera -> rekam langsung di dalamnya.
            if (rs != null && RecorderService.alive && RecorderService.camCapable) {
                main.post { rs.startCamera(facing) }
                return
            }
            // Siaga belum bisa kamera (mis. sesudah reboot / izin baru). Bila izin "Tampil di atas
            // aplikasi lain" ada, buka jendela tak terlihat untuk menyiapkan siaga + mulai kamera
            // tanpa perekam menyentuh HP. Bila berhasil, selesai.
            if (StarterActivity.launch(ctx, facing)) return
            // Jalur lama: coba langsung; bila sistem menolak -> minta perekam mengetuk sekali.
            try {
                start(ctx, facing)
            } catch (_: Throwable) {
                try { CommandNotif.showCameraRequest(ctx, facing) } catch (_: Exception) {}
            }
        }
    }

    private var hostedHere = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) {
            CamEngine.stop()
            if (!CamEngine.running || !hostedHere) finishService()
            return START_NOT_STICKY
        }
        val f = intent?.getStringExtra(EXTRA_FACING) ?: "back"
        if (!CamEngine.hasCameraPerm(this)) {
            CamEngine.lastError = "Izin kamera belum diberikan di HP perekam"
            try { CommandNotif.showCameraRequest(this, f) } catch (_: Exception) {}
            stopSelf(); return START_NOT_STICKY
        }
        try {
            goForeground(f)
        } catch (e: Exception) {
            CamEngine.lastError = "Tidak bisa jalan dari latar belakang. Buka JKam sekali."
            try { CommandNotif.showCameraRequest(this, f) } catch (_: Exception) {}
            stopSelf(); return START_NOT_STICKY
        }
        if (CamEngine.running) {
            // Sudah merekam di layanan siaga — layanan cadangan ini tidak diperlukan.
            if (!hostedHere) finishService()
        } else {
            hostedHere = true
            val ok = CamEngine.start(this, f,
                progress = { if (CamEngine.running) notifyNow() },
                end = { noResult ->
                    // Kamera diblokir sistem (umum di Android 11–13 bila dibuat dari latar belakang):
                    // minta perekam mengetuk sekali agar perekaman bisa dimulai dari depan.
                    if (noResult) try { CommandNotif.showCameraRequest(this, f) } catch (_: Exception) {}
                    hostedHere = false
                    finishService()
                })
            if (!ok) { hostedHere = false; finishService() }
        }
        // START_NOT_STICKY: kamera jangan menyala ulang sendiri setelah dibunuh sistem.
        return START_NOT_STICKY
    }

    private fun goForeground(f: String) {
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "JKam Kamera", NotificationManager.IMPORTANCE_LOW))
        }
        var type = 0
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R) {
            type = ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA
            // Tipe mikrofon hanya bila izinnya ada — Android 14 menolak tipe tanpa izin.
            if (ContextCompat.checkSelfPermission(this, android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED)
                type = type or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        }
        ServiceCompat.startForeground(this, NOTIF_ID, buildNotification(f), type)
    }

    private fun buildNotification(f: String): Notification {
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(
            this, 3, Intent(this, CameraService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        val which = if (f == "front") "kamera depan" else "kamera belakang"
        val mins = if (CamEngine.running) (System.currentTimeMillis() - CamEngine.startedAt) / 60_000 else 0
        val text = if (CamEngine.chunks > 0) "Merekam $which · ${mins}m · ${CamEngine.chunks} potongan" else "Merekam $which"
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_mic)
            .setOngoing(true)
            .setContentTitle("JKam merekam video")
            .setContentText(text)
            .setContentIntent(open)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .addAction(0, "Berhenti", stop)
            .build()
    }

    private fun notifyNow() {
        getSystemService(NotificationManager::class.java).notify(NOTIF_ID, buildNotification(CamEngine.facing))
    }

    private fun finishService() {
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        // Layanan dimatikan sistem saat kamera masih di sini -> hentikan dengan rapi.
        if (hostedHere) CamEngine.stop()
        super.onDestroy()
    }
}
