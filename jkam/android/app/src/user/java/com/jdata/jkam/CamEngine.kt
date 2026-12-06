package com.jdata.jkam

import android.annotation.SuppressLint
import android.app.Service
import android.content.Context
import android.content.pm.PackageManager
import android.graphics.ImageFormat
import android.media.ImageReader
import android.os.Handler
import android.os.Looper
import android.os.PowerManager
import androidx.camera.core.CameraSelector
import androidx.camera.core.Preview
import androidx.camera.lifecycle.ProcessCameraProvider
import androidx.camera.video.FallbackStrategy
import androidx.camera.video.FileOutputOptions
import androidx.camera.video.Quality
import androidx.camera.video.QualitySelector
import androidx.camera.video.Recorder
import androidx.camera.video.Recording
import androidx.camera.video.VideoCapture
import androidx.camera.video.VideoRecordEvent
import androidx.core.content.ContextCompat
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleOwner
import androidx.lifecycle.LifecycleRegistry
import java.io.File
import java.text.SimpleDateFormat
import java.util.Date
import java.util.Locale

/**
 * Mesin rekam video kamera (depan/belakang), dipotong per CHUNK_MS lalu diunggah otomatis.
 *
 * Dijalankan DI DALAM layanan latar depan yang SUDAH bertipe "camera":
 *  - utamanya RecorderService (mode siaga). Layanan itu dinyalakan saat JKam terbuka, jadi
 *    Android memberi akses kamera "while-in-use" dan tetap berlaku saat HP di latar belakang —
 *    sama seperti rekam suara. Inilah yang membuat rekam kamera jalan tanpa disentuh.
 *  - cadangan: CameraService (bila siaga mati), yang hanya andal saat JKam sedang terbuka.
 *
 * Transparan: notifikasi JKam dan indikator kamera sistem tetap tampil selama merekam.
 * Semua fungsi publik dipanggil dari main thread.
 */
object CamEngine {
    private const val CHUNK_MS = 15_000L     // 15 detik per potongan — cepat sampai ke Owner
    private const val MAX_FAILS = 3          // gagal beruntun sebanyak ini -> berhenti & laporkan

    @Volatile var running = false
    @Volatile var facing = ""
    @Volatile var startedAt = 0L
    @Volatile var chunks = 0
    @Volatile var lastError: String? = null

    private val main = Handler(Looper.getMainLooper())

    /** LifecycleOwner baru per sesi (registry yang sudah DESTROYED tidak bisa dipakai ulang). */
    private class Owner : LifecycleOwner {
        val reg = LifecycleRegistry(this)
        override val lifecycle: Lifecycle get() = reg
    }

    private var host: Service? = null
    private var onProgress: (() -> Unit)? = null
    private var onEnd: ((failed: Boolean) -> Unit)? = null
    private var owner: Owner? = null
    private var provider: ProcessCameraProvider? = null
    private var videoCapture: VideoCapture<Recorder>? = null
    private var recording: Recording? = null
    private var wakeLock: PowerManager.WakeLock? = null
    // Output "Preview" tak terlihat (tidak pernah ditampilkan ke layar) — HANYA untuk memicu
    // sensor kamera benar-benar mulai streaming (auto-exposure/warm-up). Tanpa output kedua ini,
    // di sebagian HP VideoCapture sendirian berhasil "merekam" tanpa error tapi isinya gambar
    // hitam, karena HAL kamera tidak sempat menyalakan jalur sensor. Frame dari sini langsung
    // dibuang (acquireLatestImage().close()), tidak pernah disimpan/dipakai.
    private var dummyReader: ImageReader? = null

    private var sessionId = ""
    private var seq = 0
    private var workFile: File? = null
    private var chunkStartedAt = 0L
    private var fails = 0
    @Volatile private var stopping = false

    // Tutup potongan berjalan tiap CHUNK_MS supaya langsung difinalisasi & diunggah.
    private val rotate = Runnable {
        if (running && !stopping) try { recording?.stop() } catch (_: Exception) {}
    }
    // Jaga-jaga: bila Finalize tak pernah datang setelah stop, tutup paksa.
    private val forceFinish = Runnable { if (running) finish(failed = false) }

    fun isHostedBy(svc: Service) = running && host === svc

    fun hasCameraPerm(ctx: Context) =
        ContextCompat.checkSelfPermission(ctx, android.Manifest.permission.CAMERA) == PackageManager.PERMISSION_GRANTED

    /**
     * Kirim status ke server sesuai kenyataan (kamera > suara > diam) — supaya titik merah
     * di dashboard Owner tidak tertimpa "tidak merekam" oleh heartbeat layanan lain.
     */
    fun heartbeat(ctx: Context) {
        val p = Prefs(ctx)
        when {
            running -> Api.heartbeat(p, true, "cam")
            RecorderService.running -> Api.heartbeat(p, true, "audio")
            else -> Api.heartbeat(p, false)
        }
    }

    /**
     * Mulai merekam. [svc] harus sudah foreground dengan tipe camera.
     * Kembalikan false bila tidak bisa dimulai (alasan di [lastError]).
     */
    fun start(svc: Service, f: String, progress: () -> Unit, end: (failed: Boolean) -> Unit): Boolean {
        if (running) return true
        if (!hasCameraPerm(svc)) {
            lastError = "Izin kamera belum diberikan di HP perekam"
            return false
        }
        host = svc
        onProgress = progress
        onEnd = end
        running = true
        stopping = false
        facing = f
        lastError = null
        chunks = 0
        fails = 0
        seq = 0
        startedAt = System.currentTimeMillis()
        sessionId = "cam" + (if (f == "front") "F" else "B") + "-" +
            SimpleDateFormat("yyyyMMdd-HHmmss", Locale.US).format(Date()) +
            "-" + Integer.toHexString((Math.random() * 0xFFFF).toInt())
        wakeLock = svc.getSystemService(PowerManager::class.java)
            .newWakeLock(PowerManager.PARTIAL_WAKE_LOCK, "JKam::cam").apply {
                setReferenceCounted(false); acquire(26L * 3600 * 1000)
            }
        owner = Owner().also { it.reg.currentState = Lifecycle.State.RESUMED }
        try { CommandNotif.clear(svc) } catch (_: Exception) {}
        Thread { heartbeat(svc) }.start()
        openCamera(sessionId)
        return true
    }

    /** Minta berhenti; potongan berjalan difinalisasi & diunggah dulu. */
    fun stop() {
        if (!running || stopping) return
        stopping = true
        main.removeCallbacks(rotate)
        val r = recording
        if (r != null) {
            try { r.stop() } catch (_: Exception) { finish(failed = false); return }
            main.postDelayed(forceFinish, 6_000)
        } else {
            finish(failed = false)
        }
    }

    @SuppressLint("MissingPermission")
    private fun openCamera(token: String) {
        val svc = host ?: return
        val future = ProcessCameraProvider.getInstance(svc)
        future.addListener({
            // Sesi sudah berhenti / berganti selama menunggu kamera siap.
            if (!running || stopping || token != sessionId) return@addListener
            try {
                val cp = future.get()
                provider = cp
                val recorder = Recorder.Builder()
                    .setQualitySelector(QualitySelector.from(Quality.HD, FallbackStrategy.lowerQualityThan(Quality.HD)))
                    .build()
                val vc = VideoCapture.withOutput(recorder)
                videoCapture = vc
                val wantFront = facing == "front"
                var selector = if (wantFront) CameraSelector.DEFAULT_FRONT_CAMERA else CameraSelector.DEFAULT_BACK_CAMERA
                // HP tanpa kamera yang diminta -> pakai kamera yang ada daripada gagal total.
                if (!cp.hasCamera(selector)) {
                    selector = if (wantFront) CameraSelector.DEFAULT_BACK_CAMERA else CameraSelector.DEFAULT_FRONT_CAMERA
                }
                // Lihat komentar di deklarasi dummyReader: tanpa output Preview ini, di sebagian
                // HP hasil rekam video "sukses" tapi gambarnya hitam karena sensor tidak sempat
                // menyala. Output ini tidak pernah terlihat pengguna — hanya ada di memori.
                try { dummyReader?.close() } catch (_: Exception) {}
                val reader = ImageReader.newInstance(640, 480, ImageFormat.YUV_420_888, 2).apply {
                    setOnImageAvailableListener({ r -> try { r.acquireLatestImage()?.close() } catch (_: Exception) {} }, null)
                }
                dummyReader = reader
                val warmup = Preview.Builder().build().also { pv ->
                    pv.setSurfaceProvider { req -> req.provideSurface(reader.surface, ContextCompat.getMainExecutor(svc)) {} }
                }
                cp.unbindAll()
                cp.bindToLifecycle(owner!!, selector, warmup, vc)
                startChunk()
            } catch (e: Exception) {
                lastError = "Kamera tidak bisa dibuka: ${e.message}"
                finish(failed = true)
            }
        }, ContextCompat.getMainExecutor(svc))
    }

    @SuppressLint("MissingPermission")
    private fun startChunk() {
        val svc = host ?: return
        val vc = videoCapture ?: return
        if (!running || stopping) return
        seq++
        val dir = File(svc.filesDir, "camrec").apply { mkdirs() }
        val out = File(dir, "${sessionId}_$seq.mp4")
        workFile = out
        chunkStartedAt = System.currentTimeMillis()
        try {
            var pending = vc.output.prepareRecording(svc, FileOutputOptions.Builder(out).build())
            // Audio hanya bila izin ada DAN rekam suara tidak sedang jalan (hindari rebutan mikrofon).
            val micOk = ContextCompat.checkSelfPermission(svc, android.Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
            if (micOk && !RecorderService.running) pending = pending.withAudioEnabled()
            recording = pending.start(ContextCompat.getMainExecutor(svc)) { event ->
                if (event is VideoRecordEvent.Finalize) onChunkFinalized(event)
            }
        } catch (e: Exception) {
            lastError = "Rekam kamera gagal dimulai: ${e.message}"
            finish(failed = true)
            return
        }
        main.removeCallbacks(rotate)
        main.postDelayed(rotate, CHUNK_MS)
    }

    private fun onChunkFinalized(event: VideoRecordEvent.Finalize) {
        val svc = host
        val file = workFile
        recording = null
        val durMs = event.recordingStats.recordedDurationNanos / 1_000_000L
        val err = event.error
        // Kesalahan ini tetap menghasilkan file yang bisa diputar.
        val usable = !event.hasError() ||
            err == VideoRecordEvent.Finalize.ERROR_SOURCE_INACTIVE ||
            err == VideoRecordEvent.Finalize.ERROR_INSUFFICIENT_STORAGE ||
            err == VideoRecordEvent.Finalize.ERROR_FILE_SIZE_LIMIT_REACHED ||
            err == VideoRecordEvent.Finalize.ERROR_DURATION_LIMIT_REACHED
        var saved = false
        if (svc != null && file != null && file.exists()) {
            if (usable && file.length() > 10_000) {
                val dst = File(UploadWorker.pendingDir(svc), "${sessionId}_${seq}_${chunkStartedAt}_${durMs}_0.mp4")
                if (file.renameTo(dst)) {
                    UploadWorker.enqueue(svc, dst); UploadWorker.kickDirect(svc, dst)
                    chunks++
                    saved = true
                }
            } else file.delete()
        }
        if (saved) fails = 0 else if (!stopping) {
            fails++
            lastError = when (err) {
                VideoRecordEvent.Finalize.ERROR_NO_VALID_DATA -> "Kamera tidak mengirim gambar (diblokir sistem / dipakai aplikasi lain)"
                VideoRecordEvent.Finalize.ERROR_SOURCE_INACTIVE -> "Kamera terputus (dipakai aplikasi lain?)"
                else -> "Rekam kamera gagal (kode $err)"
            }
        }
        main.post { onProgress?.invoke() }

        if (!running || stopping) { finish(failed = false); return }
        when {
            fails >= MAX_FAILS -> finish(failed = true)
            // Kamera direbut aplikasi lain -> buka ulang kamera setelah jeda.
            err == VideoRecordEvent.Finalize.ERROR_SOURCE_INACTIVE ->
                main.postDelayed({ if (running && !stopping) openCamera(sessionId) }, 2_000)
            fails > 0 -> main.postDelayed({ startChunk() }, 1_000)
            else -> main.post { startChunk() }
        }
    }

    private fun finish(failed: Boolean) {
        if (!running) return
        running = false
        main.removeCallbacks(rotate)
        main.removeCallbacks(forceFinish)
        try { recording?.close() } catch (_: Exception) {}
        recording = null
        try { provider?.unbindAll() } catch (_: Exception) {}
        provider = null
        videoCapture = null
        try { dummyReader?.close() } catch (_: Exception) {}
        dummyReader = null
        try { owner?.reg?.currentState = Lifecycle.State.DESTROYED } catch (_: Exception) {}
        owner = null
        try { wakeLock?.release() } catch (_: Exception) {}
        wakeLock = null
        val svc = host
        if (svc != null) Thread { heartbeat(svc) }.start()
        val cb = onEnd
        host = null; onEnd = null; onProgress = null
        val noResult = failed && chunks == 0
        cb?.invoke(noResult)
    }
}
