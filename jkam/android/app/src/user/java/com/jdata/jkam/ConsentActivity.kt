package com.jdata.jkam

import android.content.Intent
import android.os.Bundle
import android.widget.Button
import android.widget.TextView
import androidx.appcompat.app.AppCompatActivity

/**
 * Layar persetujuan pemantauan, wajib ditampilkan satu kali sebelum perekaman aktif.
 * Menjelaskan secara jujur bahwa perangkat ini akan direkam, bahwa notifikasi rekam
 * selalu tampil & tidak bisa disembunyikan, dan bahwa pengelola akun bisa memulai
 * rekam jarak jauh. Tanpa persetujuan ini, layanan siaga tidak akan dinyalakan.
 */
class ConsentActivity : AppCompatActivity() {

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val p = Prefs(this)
        if (p.consentGiven) { openMain(); return }

        setContentView(R.layout.activity_consent)
        findViewById<Button>(R.id.agree).setOnClickListener {
            p.consentGiven = true
            openMain()
        }
        findViewById<TextView>(R.id.decline).setOnClickListener {
            p.logout()
            startActivity(Intent(this, LoginActivity::class.java))
            finish()
        }
    }

    private fun openMain() {
        startActivity(Intent(this, MainActivity::class.java))
        finish()
    }
}
