package com.jvc.app;

import android.os.Bundle;
import androidx.activity.OnBackPressedCallback;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(AppUpdaterPlugin.class);
        super.onCreate(savedInstanceState);
        // Tombol back: halaman web yang memutuskan (kembali ke halaman sebelumnya / tekan 2x untuk keluar)
        getOnBackPressedDispatcher().addCallback(this, new OnBackPressedCallback(true) {
            @Override
            public void handleOnBackPressed() {
                if (getBridge() == null || getBridge().getWebView() == null) { finish(); return; }
                getBridge().getWebView().evaluateJavascript("(window.jvcBack ? window.jvcBack() : 'exit')", (v) -> {
                    if (v == null || v.contains("exit")) finish();
                });
            }
        });
    }
}
