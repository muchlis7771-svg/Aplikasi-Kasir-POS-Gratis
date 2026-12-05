package com.jdata.jkam

import android.annotation.SuppressLint
import android.app.Notification
import android.app.NotificationChannel
import android.app.NotificationManager
import android.app.PendingIntent
import android.app.Service
import android.content.Context
import android.content.Intent
import android.content.pm.ServiceInfo
import android.media.AudioFormat
import android.media.AudioRecord
import android.media.MediaRecorder
import android.media.audiofx.NoiseSuppressor
import android.os.Build
import android.os.Handler
import android.os.IBinder
import android.os.Looper
import android.os.PowerManager
import androidx.core.app.NotificationCompat
import androidx.core.app.ServiceCompat
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale
import kotlin.math.abs
import kotlin.math.max

/**
 * Layanan perekam dengan dua keadaan dalam satu layanan latar depan:
 *  - SIAGA   : hidup, notifikasi kecil permanen, TIDAK membuka mikrofon (tidak ada titik hijau).
 *              Owner bisa memulai rekaman kapan saja tanpa user menekan apa pun.
 *  - MEREKAM : mikrofon aktif (titik hijau + notifikasi), menyimpan & mengunggah potongan.
 *
 * Karena layanan sudah hidup (dinyalakan dari depan saat login), memulai rekaman saat
 * ada perintah TIDAK terkena larangan "mulai mikrofon dari latar belakang" Android 12+.
 */
class RecorderService : Service() {

    companion object {
        const val ACTION_STANDBY = "com.jdata.jkam.STANDBY"   // masuk mode siaga
        const val ACTION_START = "com.jdata.jkam.START"       // mulai merekam
        const val ACTION_STOP = "com.jdata.jkam.STOP"         // berhenti merekam (tetap siaga)
        const val ACTION_SHUTDOWN = "com.jdata.jkam.SHUTDOWN" // matikan total (keluar siaga)
        const val ACTION_CAM_STOP = "com.jdata.jkam.SVC_CAM_STOP" // tombol Berhenti rekam kamera
        private const val CHANNEL = "jkam_rec"
        private const val NOTIF_ID = 7
        private const val SAMPLE_RATE = 48000

        @Volatile var running = false     // sedang merekam
        @Volatile var alive = false       // layanan hidup (siaga atau merekam)
        @Volatile var startedAt = 0L
        @Volatile var level = 0           // 0..100
        @Volatile var chunks = 0
        @Volatile var lastError: String? = null
        /** Layanan siaga sudah bertipe camera -> rekam kamera bisa dimulai dari latar belakang. */
        @Volatile var camCapable = false
        @Volatile var instance: RecorderService? = null

        fun enterStandby(ctx: Context) {
            androidx.core.content.ContextCompat.startForegroundService(
                ctx, Intent(ctx, RecorderService::class.java).setAction(ACTION_STANDBY))
        }
        fun start(ctx: Context) {
            androidx.core.content.ContextCompat.startForegroundService(
                ctx, Intent(ctx, RecorderService::class.java).setAction(ACTION_START))
        }
        /**
         * Mulai merekam langsung TANPA minta user menyentuh HP. Bila sistem menolak
         * memulai layanan mikrofon dari latar belakang (mis. Android 14 saat siaga mati),
         * barulah tampilkan permintaan agar perekam mengetuk sekali.
         */
        fun startOrPrompt(ctx: Context) {
            try {
                start(ctx)
            } catch (_: Throwable) {
                try { CommandNotif.showStartRequest(ctx) } catch (_: Exception) {}
            }
        }
        fun stop(ctx: Context) {
            ctx.startService(Intent(ctx, RecorderService::class.java).setAction(ACTION_STOP))
        }
        fun shutdown(ctx: Context) {
            ctx.startService(Intent(ctx, RecorderService::class.java).setAction(ACTION_SHUTDOWN))
        }
    }

    @Volatile private var recStopFlag = false
    private var recordThread: Thread? = null
    private var pollerThread: Thread? = null
    private var wakeLock: PowerManager.WakeLock? = null
    private val main = Handler(Looper.getMainLooper())

    private var audioText = ""

    override fun onBind(intent: Intent?): IBinder? = null

    override fun onCreate() {
        super.onCreate()
        instance = this
    }

    override fun onStartCommand(intent: Intent?, flags: Int, startId: Int): Int {
        when (intent?.action) {
            ACTION_SHUTDOWN -> { shutdown(); return START_NOT_STICKY }
            ACTION_STOP -> {
                stopRecordLoop(byOwner = false)
                return START_STICKY
            }
            ACTION_CAM_STOP -> {
                if (CamEngine.isHostedBy(this)) CamEngine.stop()
                return START_STICKY
            }
        }
        // ACTION_STANDBY, ACTION_START, atau di-restart sistem (null)
        if (!alive) {
            try { goForeground(recordingNow = false) }
            catch (e: Exception) {
                lastError = "Tidak bisa jalan dari latar belakang. Buka JKam sekali."
                // Sistem menolak start dari background. Bila ini perintah MULAI, minta perekam
                // mengetuk sekali lewat notifikasi menonjol (bukan gagal diam-diam).
                if (intent?.action == ACTION_START) {
                    try { CommandNotif.showStartRequest(this) } catch (_: Exception) {}
                }
                stopSelf(); return START_NOT_STICKY
            }
            alive = true
            startPoller()
        } else if (!camCapable && CamEngine.hasCameraPerm(this)) {
            // Izin kamera baru diberikan setelah siaga hidup: tambahkan tipe camera sekarang
            // (dipanggil saat JKam terbuka, jadi Android mengizinkan).
            try { goForeground(recordingNow = running) } catch (_: Exception) {}
        }
        if (intent?.action == ACTION_START) startRecordLoop()
        return START_STICKY
    }

    // ---------- notifikasi ----------
    private fun buildNotification(recordingNow: Boolean, text: String): Notification {
        if (CamEngine.running) return buildCamNotification(recordingNow, text)
        val nm = getSystemService(NotificationManager::class.java)
        if (nm.getNotificationChannel(CHANNEL) == null) {
            nm.createNotificationChannel(NotificationChannel(CHANNEL, "JKam", NotificationManager.IMPORTANCE_LOW))
        }
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val b = NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_mic)
            .setOngoing(true)
            .setContentIntent(open)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
        if (recordingNow) {
            val stop = PendingIntent.getService(
                this, 1, Intent(this, RecorderService::class.java).setAction(ACTION_STOP), PendingIntent.FLAG_IMMUTABLE)
            b.setContentTitle("JKam sedang merekam").setContentText(text).addAction(0, "Berhenti", stop)
        } else {
            b.setContentTitle("JKam siaga").setContentText("Owner dapat memulai rekaman kapan saja")
        }
        return b.build()
    }

    /** Notifikasi saat kamera direkam di layanan ini (transparan: selalu tampil). */
    private fun buildCamNotification(audioToo: Boolean, audioMsg: String): Notification {
        val open = PendingIntent.getActivity(
            this, 0, Intent(this, MainActivity::class.java), PendingIntent.FLAG_IMMUTABLE)
        val stop = PendingIntent.getService(
            this, 5, Intent(this, RecorderService::class.java).setAction(ACTION_CAM_STOP), PendingIntent.FLAG_IMMUTABLE)
        val which = if (CamEngine.facing == "front") "kamera depan" else "kamera belakang"
        val mins = (System.currentTimeMillis() - CamEngine.startedAt) / 60_000
        var text = "Merekam $which · ${mins}m · ${CamEngine.chunks} potongan"
        if (audioToo && audioMsg.isNotEmpty()) text += " | Suara: $audioMsg"
        return NotificationCompat.Builder(this, CHANNEL)
            .setSmallIcon(R.drawable.ic_mic)
            .setOngoing(true)
            .setContentIntent(open)
            .setForegroundServiceBehavior(NotificationCompat.FOREGROUND_SERVICE_IMMEDIATE)
            .setContentTitle("JKam merekam video")
            .setContentText(text)
            .addAction(0, "Berhenti rekam kamera", stop)
            .build()
    }

    /**
     * Masuk foreground. Selain mikrofon, ikut minta tipe CAMERA bila izinnya ada: karena layanan
     * ini dinyalakan saat JKam terbuka, Android memberi akses kamera yang tetap berlaku di latar
     * belakang — sehingga rekam kamera dari Owner langsung jalan tanpa perekam menyentuh HP.
     * (Indikator kamera sistem hanya muncul saat kamera benar-benar dipakai.)
     */
    private fun goForeground(recordingNow: Boolean) {
        val notif = buildNotification(recordingNow, audioText)
        if (Build.VERSION.SDK_INT < Build.VERSION_CODES.R) {
            ServiceCompat.startForeground(this, NOTIF_ID, notif, 0)
            camCapable = CamEngine.hasCameraPerm(this)
            return
        }
        val mic = ServiceInfo.FOREGROUND_SERVICE_TYPE_MICROPHONE
        if (CamEngine.hasCameraPerm(this)) {
            try {
                ServiceCompat.startForeground(this, NOTIF_ID, notif, mic or ServiceInfo.FOREGROUND_SERVICE_TYPE_CAMERA)
                camCapable = true
                return
            } catch (_: Exception) {
                // Sistem menolak tipe camera saat ini (mis. dinyalakan dari latar belakang setelah boot).
            }
        }
        ServiceCompat.startForeground(this, NOTIF_ID, notif, mic)
        camCapable = false
    }

    private fun updateNotification(recordingNow: Boolean, text: String) {
        audioText = text
        getSystemService(NotificationManager::class.java).notify(NOTIF_ID, buildNotification(recordingNow, text))
    }

    private fun refreshNotification() {
        if (!alive) return
        updateNotification(running, audioText)
    }

    // ---------- rekam kamera di dalam layanan siaga ----------
    /** Dipanggil dari main thread (lihat CameraService.start). */
    fun startCamera(f: String) {
        if (!alive || CamEngine.running) return
        val ok = CamEngine.start(this, f,
            progress = { refreshNotification() },
            end = { noResult ->
                if (noResult) {
                    // Kamera tetap diblokir / dipakai aplikasi lain: minta perekam mengetuk sekali.
                    try { CommandNotif.showCameraRequest(this, f) } catch (_: Exception) {}
                }
                main.post {
                    if (!alive) return@post
                    if (!running && !Prefs(this).standbyMode) shutdown() else refreshNotification()
                }
            })
        if (ok) refreshNotification()
        else try { CommandNotif.showCameraRequest(this, f) } catch (_: Exception) {}
    }

    // ---------- poller perintah (hidup selama layanan hidup) ----------
    private fun startPoller() {
        if (pollerThread != null) return
        pollerThread = Thread({
            val p = Prefs(this)
            var i = 0
            while (alive) {
                try {
                    if (i % 8 == 0) CamEngine.heartbeat(this)
                    if (p.remoteControl) {
                        val cmd = Api.command(p)
                        if (cmd != null) {
                            Api.ackCommand(p, cmd.second)
                            when (cmd.first) {
                                "start" -> if (!running) main.post { startRecordLoop() }
                                "stop" -> if (running) main.post {
                                    CommandNotif.show(this, "JKam dihentikan Owner", "Owner meminta rekaman dihentikan.")
                                    stopRecordLoop(byOwner = true)
                                }
                                "cam_front" -> main.post { if (!CamEngine.running) CameraService.startOrPrompt(this, "front") }
                                "cam_back" -> main.post { if (!CamEngine.running) CameraService.startOrPrompt(this, "back") }
                                "cam_stop" -> main.post { CamEngine.stop() }
                                "release" -> main.post { CommandOps.release(this) }
                            }
                        }
                    }
                } catch (_: Exception) {}
                i++
                try { Thread.sleep(if (running || CamEngine.running) 12_000 else 9_000) } catch (_: InterruptedException) { break }
            }
        }, "jkam-poll").apply { isDaemon = true; start() }
    }

    // ---------- kendali rekaman ----------
    private fun startRecordLoop() {
        if (running || !alive) return
        running = true
        recStopFlag = false
        lastError = null
        chunks = 0
        try { CommandNotif.clear(this) } catch (_: Exception) {}
        startedAt = System.currentTimeMillis()
        val pm = getSystemService(PowerManager::class.java)
        wakeLock = pm.newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "JKam::rec").apply {
            setReferenceCounted(false); acquire()   // tanpa batas waktu: rekam seumur hidup (dilepas saat berhenti)
        }
        updateNotification(true, "Merekam…")
        recordThread = Thread({ recordLoop(); onRecordEnded() }, "jkam-rec").apply { start() }
        Thread { CamEngine.heartbeat(this) }.start()
    }

    /** Hentikan rekaman tanpa mematikan layanan (tetap siaga bila diaktifkan). */
    private fun stopRecordLoop(byOwner: Boolean) {
        if (!running) return
        recStopFlag = true
        // recordLoop akan keluar (<200ms) lalu memanggil onRecordEnded()
    }

    private fun onRecordEnded() {
        try { wakeLock?.release() } catch (_: Exception) {}
        wakeLock = null
        running = false
        level = 0
        Thread { CamEngine.heartbeat(this) }.start()
        main.post {
            if (!alive) return@post
            if (Prefs(this).standbyMode || CamEngine.running) updateNotification(false, "")   // kembali siaga / kamera masih jalan
            else shutdown()                                                                    // siaga mati -> matikan total
        }
    }

    private fun shutdown() {
        if (CamEngine.isHostedBy(this)) CamEngine.stop()
        alive = false
        camCapable = false
        recStopFlag = true
        running = false
        level = 0
        try { wakeLock?.release() } catch (_: Exception) {}
        wakeLock = null
        Thread { Api.heartbeat(Prefs(this), false) }.start()
        ServiceCompat.stopForeground(this, ServiceCompat.STOP_FOREGROUND_REMOVE)
        stopSelf()
    }

    @SuppressLint("MissingPermission")
    private fun recordLoop() {
        val p = Prefs(this)
        val source = if (p.voiceMode) MediaRecorder.AudioSource.VOICE_COMMUNICATION else MediaRecorder.AudioSource.MIC
        val minBuf = AudioRecord.getMinBufferSize(SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT)
        val rec = try {
            AudioRecord(source, SAMPLE_RATE, AudioFormat.CHANNEL_IN_MONO, AudioFormat.ENCODING_PCM_16BIT, max(minBuf * 4, SAMPLE_RATE))
        } catch (e: Exception) {
            lastError = "Mikrofon tidak bisa dibuka: ${e.message}"
            return
        }
        if (rec.state != AudioRecord.STATE_INITIALIZED) {
            lastError = "Mikrofon sedang dipakai aplikasi lain atau izin ditolak"
            rec.release(); return
        }

        var ns: NoiseSuppressor? = null
        if (p.enhance && NoiseSuppressor.isAvailable()) {
            ns = try { NoiseSuppressor.create(rec.audioSessionId)?.apply { enabled = true } } catch (_: Exception) { null }
        }
        val enhancer = if (p.enhance) VoiceEnhancer(SAMPLE_RATE) else null
        val enhancedFlag = if (p.enhance) 1 else 0

        val sessionId = SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date()) +
            "-" + Integer.toHexString((Math.random() * 0xFFFF).toInt())
        val workDir = File(filesDir, "recording").apply { mkdirs() }
        // Potong per DETIK (chunkSeconds, default 30) agar hasil cepat sampai ke Owner.
        val chunkSamples = p.chunkSeconds.toLong() * SAMPLE_RATE
        val maxMs = p.maxHours * 3600_000L
        val frame = ShortArray(SAMPLE_RATE / 10) // 100 ms

        var seq = 0
        var writer: AacWriter? = null
        var chunkStart = 0L
        var written = 0L

        fun closeChunk() {
            val w = writer ?: return
            writer = null
            val dur = w.durationMs
            if (w.finish()) {
                val dst = File(UploadWorker.pendingDir(this), "${sessionId}_${seq}_${chunkStart}_${dur}_$enhancedFlag.m4a")
                if (w.file.renameTo(dst)) {
                    UploadWorker.enqueue(this, dst); UploadWorker.kickDirect(this, dst)
                    chunks++
                }
            }
        }

        fun openChunk() {
            seq++
            chunkStart = System.currentTimeMillis()
            written = 0
            writer = AacWriter(File(workDir, "${sessionId}_$seq.part"), SAMPLE_RATE, p.bitRate)
        }

        try {
            rec.startRecording()
            openChunk()
            while (!recStopFlag) {
                val n = rec.read(frame, 0, frame.size)
                if (n < 0) {
                    if (n == AudioRecord.ERROR_DEAD_OBJECT) { lastError = "Mikrofon terputus"; break }
                    continue
                }
                if (n == 0) continue
                enhancer?.process(frame, n)

                var peak = 0
                for (i in 0 until n) { val a = abs(frame[i].toInt()); if (a > peak) peak = a }
                level = peak * 100 / 32768

                writer?.write(frame, n)
                written += n

                if (written >= chunkSamples) {
                    closeChunk()
                    val h = (System.currentTimeMillis() - startedAt) / 3600_000
                    val m = (System.currentTimeMillis() - startedAt) / 60_000 % 60
                    main.post { if (running) updateNotification(true, "${h}j ${m}m · $chunks potongan tersimpan") }
                    openChunk()
                }
                if (maxMs > 0 && System.currentTimeMillis() - startedAt >= maxMs) break
            }
        } catch (e: Exception) {
            lastError = "Error: ${e.message}"
        } finally {
            try { closeChunk() } catch (_: Exception) {}
            try { rec.stop() } catch (_: Exception) {}
            rec.release()
            ns?.release()
        }
    }

    override fun onDestroy() {
        if (instance === this) instance = null
        if (CamEngine.isHostedBy(this)) CamEngine.stop()
        camCapable = false
        alive = false
        recStopFlag = true
        running = false
        super.onDestroy()
    }
}
