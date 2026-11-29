package com.jdata.jkam

import android.annotation.SuppressLint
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
import android.os.PowerManager
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.core.CameraSelector
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Rekam video kamera depan/belakang, dikendalikan Owner dari jauh — konsepnya sama
 * dengan rekam suara (RecorderService): layanan latar depan, notifikasi permanen,
 * dipotong per segmen lalu diunggah otomatis ke server (R2).
 *
 * Transparan seperti rekam suara: notifikasi JKam dan indikator kamera (titik hijau)
 * tetap tampil selama merekam — tidak disembunyikan.
 *
 * Catatan OS: memulai kamera dari latar belakang dibatasi Android (seperti mikrofon).
 * Bila ditolak, startOrPrompt() menampilkan permintaan agar perekam mengetuk sekali.
 */
class CameraService : Service(), LifecycleOwner {

    companion object {
        const val ACTION_START = "com.jdata.jkam.CAM_START"
        const val ACTION_STOP = "com.jdata.jkam.CAM_STOP"
        const val EXTRA_FACING = "facing"            // "front" atau "back"
        private const val CHANNEL = "jkam_cam"
        private const val NOTIF_ID = 8
        private const val CHUNK_MS = 30_000L         // 30 detik per potongan (video jauh lebih besar dari audio)

        @Volatile var running = false
        @Volatile var facing = ""                     // "front"/"back" saat merekam
        @Volatile var startedAt = 0L
        @Volatile var chunks = 0
        @Volatile var lastError: String? = null

        fun start(ctx: Context, facing: String) {
            ContextCompat.startForegroundService(
                ctx, Intent(ctx, CameraService::class.java).setAction(ACTION_START).putExtra(EXTRA_FACING, facing))
        }
        fun stop(ctx: Context) {
            try { ctx.startService(Intent(ctx, CameraService::class.java).setAction(ACTION_STOP)) } catch (_: Exception) {}
        }
        /**
         * Mulai rekam kamera langsung tanpa sentuh HP. Bila sistem menolak start dari
         * latar belakang, tampilkan permintaan agar perekam mengetuk sekali.
         */
        fun startOrPrompt(ctx: Context, facing: String) {
            try {
                start(ctx, facing)
            } catch (_: Throwable) {
                try { CommandNotif.showCameraRequest(ctx, facing) } catch (_: Exception) {}
            }
        }
    }

    private val lifecycleRegistry = LifecycleRegistry(this)
    override val lifecycle: Lifecycle get() = lifecycleRegistry

    private var provider: ProcessCameraProvider? = null
    private var videoCapture: VideoCapture<Recorder>? = null
    private var recording: Recording? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private val main = Handler(Looper.getMainLooper())
    // Tutup potongan berjalan setiap CHUNK_MS supaya langsung difinalisasi & diunggah
    // (tanpa ini, rekaman berjalan terus tanpa pernah menghasilkan file sampai ditekan Berhenti).
    private val rotateRunnable = Runnable {
        if (running && !stopping) { try { recording?.stop() } catch (_: Exception) {} }
    }

    private var sessionId = ""
    private var seq = 0
    private var workFile: File? = null
    private var chunkStartedAt = 0L
    @Volatile private var stopping = false

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        lifecycleRegistry.currentState = Lifecycle.State.CREATED
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        if (intent?.action == ACTION_STOP) { shutdown(); return START_NOT_STICKY }

        val f = intent?.getStringExtra(EXTRA_FACING) ?: "back"
        try {
            goForeground(f)
        } catch (e: Exception) {
            lastError = "Tidak bisa jalan dari latar belakang. Buka JKam sekali."
            try { CommandNotif.showCameraRequest(this, f) } catch (_: Exception) {}
            stopSelf(); return START_NOT_STICKY
        }
        if (!running) {
            running = true
            facing = f
            stopping = false
            lastError = null
            chunks = 0
            startedAt = System.currentTimeMillis()
            sessionId = "cam" + (if (f == "front") "F" else "B") + "-" +
                SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date()) +
                "-" + Integer.toHexString((Math.random() * 0xFFFF).toInt())
            seq = 0
            val pm = getSystemService(PowerManager::class.java)
            wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "JKam::cam").apply {
                setReferenceCounted(false); acquire(26L * 3600 * 1000)
            }
            lifecycleRegistry.currentState = Lifecycle.State.RESUMED
            CommandNotif.clear(this)
            Thread { Api.heartbeat(Prefs(this), true, "cam") }.start()
            openCamera(f)
        }
        // START_NOT_STICKY: kamera jangan menyala ulang sendiri setelah dibunuh sistem.
        return START_NOT_STICKY
    }

    private fun goForeground(f: String) {
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "JKam Kamera", NotificationManager.IMPORTANCE_LOW))
        }
        val type = if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.R)
            ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA or ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE else 0
        ServiceCompat.startForeground(this, NOTIF_ID, buildNotification(f), type)
    }

    private fun buildNotification(f: String): Notification {
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(
            this, 3, Intent(this, CameraService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
        val which = if (f == "front") "kamera depan" else "kamera belakang"
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_mic)
            .setOngoing(true)
            .setContentTitle("JKam merekam video")
            .setContentText("Merekam $which")
            .setContentIntent(open)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .addAction(0, "Berhenti", stop)
            .build()
    }

    @SuppressLint("MissingPermission")
    private fun openCamera(f: String) {
        val future = ProcessCameraProvider.getInstance(this)
        future.addListener({
            try {
                val cp = future.get()
                provider = cp
                val recorder = Recorder.Builder()
                    .setQualitySelector(QualitySelector.from(Quality.HD, FallbackStrategy.lowerQualityThan(Quality.HD)))
                    .build()
                val vc = VideoCapture.withOutput(recorder)
                videoCapture = vc
                val selector = if (f == "front") CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                cp.unbindAll()
                cp.bindToLifecycle(this, selector, vc)
                startChunk()
            } catch (e: Exception) {
                lastError = "Kamera tidak bisa dibuka: ${e.message}"
                shutdown()
            }
        }, ContextCompat.getMainExecutor(this))
    }

    @SuppressLint("MissingPermission")
    private fun startChunk() {
        val vc = videoCapture ?: return
        if (!running || stopping) return
        seq++
        val dir = File(filesDir, "camrec").apply { mkdirs() }
        val out = File(dir, "${sessionId}_$seq.mp4")
        workFile = out
        chunkStartedAt = System.currentTimeMillis()

        var pending = vc.output.prepareRecording(this, FileOutputOptions.Builder(out).build())
        // Sertakan audio hanya bila izin ada DAN rekam suara tidak sedang jalan (hindari rebutan mikrofon).
        val micOk = ContextCompat.checkSelfPermission(this, android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (micOk && !RecorderService.running) {
            pending = pending.withAudioEnabled()
        }
        recording = pending.start(ContextCompat.getMainExecutor(this)) { event ->
            if (event is VideoRecordEvent.Finalize) onChunkFinalized(event)
        }
        // Jadwalkan penutupan potongan ini; saat berhenti -> Finalize -> onChunkFinalized (unggah) -> potongan berikutnya.
        main.removeCallbacks(rotateRunnable)
        main.postDelayed(rotateRunnable, CHUNK_MS)
    }

    private fun onChunkFinalized(event: VideoRecordEvent.Finalize) {
        val file = workFile
        val durMs = event.recordingStats.recordedDurationNanos / 1_000_000L
        if (file != null && file.exists()) {
            if (!event.hasError() && file.length() > 10_000) {
                val dst = File(UploadWorker.pendingDir(this), "${sessionId}_${seq}_${chunkStartedAt}_${durMs}_0.mp4")
                if (file.renameTo(dst)) {
                    UploadWorker.enqueue(this, dst)
                    chunks++
                    main.post { if (running) updateNotification() }
                }
            } else {
                file.delete()
                if (event.hasError()) lastError = "Rekam kamera gagal (kode ${event.error})"
            }
        }
        // Lanjut potongan berikutnya bila masih merekam.
        if (running && !stopping) main.post { startChunk() } else finishService()
    }

    private fun updateNotification() {
        val which = if (facing == "front") "kamera depan" else "kamera belakang"
        val mins = (System.currentTimeMillis() - startedAt) / 60_000
        getSystemService(NotificationManager::class.java).notify(NOTIF_ID,
            NotificationCompat.Builder(this, CHANNEL)
                .setSmallIcon(R.drawable.ic_mic).setOngoing(true)
                .setContentTitle("JKam merekam video")
                .setContentText("Merekam $which · ${mins}m · $chunks potongan")
                .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
                .addAction(0, "Berhenti",
                    PendingIntent.getService(this, 3, Intent(this, CameraService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE))
                .build())
    }

    /** Minta berhenti: hentikan potongan berjalan; finalisasi akan menutup layanan. */
    private fun shutdown() {
        if (stopping) return
        stopping = true
        val r = recording
        if (r != null) {
            r.stop()   // memicu Finalize -> onChunkFinalized -> finishService()
        } else {
            finishService()
        }
    }

    private fun finishService() {
        running = false
        main.removeCallbacks(rotateRunnable)
        try { recording?.close() } catch (_: Exception) {}
        recording = null
        try { provider?.unbindAll() } catch (_: Exception) {}
        try { wakeLock?.release() } catch (_: Exception) {}
        wakeLock = null
        Thread { Api.heartbeat(Prefs(this), false, "cam") }.start()
        try { lifecycleRegistry.currentState = Lifecycle.State.CREATED } catch (_: Exception) {}
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    override fun onDestroy() {
        running = false
        stopping = true
        main.removeCallbacks(rotateRunnable)
        try { recording?.stop() } catch (_: Exception) {}
        try { provider?.unbindAll() } catch (_: Exception) {}
        try { wakeLock?.release() } catch (_: Exception) {}
        try { lifecycleRegistry.currentState = Lifecycle.State.DESTROYED } catch (_: Exception) {}
        super.onDestroy()
    }
}
