plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Firebase (push instan) aktif hanya bila google-services.json ada. Tanpa file ini,
// APK tetap dibangun normal dan memakai polling sebagai cadangan.
val hasFirebase = file("google-services.json").exists()
if (hasFirebase) {
    apply(plugin = "com.google.gms.google-services")
}

// Alamat server Worker, diisi dari GitHub Actions (variable JKAM_SERVER_URL). Boleh kosong:
// aplikasi akan menanyakan alamat server saat pertama dibuka.
val serverUrl = (System.getenv("JKAM_SERVER_URL") ?: "").trim().trimEnd('/')
val runNumber = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "com.jdata.jkam"
    compileSdk = 34

    defaultConfig {
        applicationId = "com.jdata.jkam"
        minSdk = 26
        targetSdk = 34
        versionCode = runNumber
        versionName = "1.0.$runNumber"
        buildConfigField("String", "SERVER_URL", "\"$serverUrl\"")
    }

    buildFeatures { buildConfig = true }

    flavorDimensions += "role"
    productFlavors {
        create("headadmin") {
            dimension = "role"
            applicationIdSuffix = ".headadmin"
            resValue("string", "app_name", "JKam Admin")
            buildConfigField("String", "ROLE", "\"headadmin\"")
        }
        create("owner") {
            dimension = "role"
            applicationIdSuffix = ".owner"
            resValue("string", "app_name", "JKam Owner")
            buildConfigField("String", "ROLE", "\"owner\"")
        }
        create("user") {
            dimension = "role"
            applicationIdSuffix = ".user"
            resValue("string", "app_name", "JKam")
            buildConfigField("String", "ROLE", "\"user\"")
        }
    }

    // Kunci tetap milik JKam (bukan Play Store), disuplai lewat environment/GitHub Secret —
    // TIDAK disimpan di repo. WAJIB konsisten agar pembaruan (install APK baru di atas yang
    // lama) tidak gagal karena tanda tangan berbeda tiap build.
    //   JKAM_KEYSTORE          : path file .jks
    //   JKAM_KEYSTORE_PASSWORD : password store (= key password)
    //   JKAM_KEY_ALIAS         : alias (default "jkam")
    // Kunci tanda tangan TETAP agar pembaruan dalam aplikasi (install APK baru di atas
    // yang lama) tidak gagal "signature mismatch". Disuplai CI lewat environment:
    //   JKAM_KEYSTORE          : path file keystore (di-decode CI dari signing-key.b64)
    //   JKAM_KEYSTORE_PASSWORD : password store (= key password)
    //   JKAM_KEY_ALIAS         : alias (default "jkamci")
    // Tanpa env (build lokal biasa) -> pakai debug agar APK tetap bisa dibangun.
    val ksPath = System.getenv("JKAM_KEYSTORE") ?: ""
    val ksPass = System.getenv("JKAM_KEYSTORE_PASSWORD") ?: ""
    val hasReleaseKey = ksPath.isNotBlank() && file(ksPath).exists() && ksPass.isNotBlank()

    signingConfigs {
        if (hasReleaseKey) {
            create("release") {
                storeFile = file(ksPath)
                storePassword = ksPass
                keyAlias = System.getenv("JKAM_KEY_ALIAS")?.takeIf { it.isNotBlank() } ?: "jkamci"
                keyPassword = ksPass
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = if (hasReleaseKey) signingConfigs.getByName("release")
                            else signingConfigs.getByName("debug")
        }
    }
    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions { jvmTarget = "17" }
    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.13.1")
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("com.google.android.material:material:1.12.0")
    implementation("androidx.work:work-runtime-ktx:2.9.1")
    implementation("androidx.webkit:webkit:1.11.0")
    // Firebase Cloud Messaging hanya untuk flavor "user" (perekam)
    "userImplementation"("com.google.firebase:firebase-messaging:24.0.0")
    // CameraX untuk rekam video kamera depan/belakang (hanya flavor "user")
    val camerax = "1.3.4"
    "userImplementation"("androidx.camera:camera-core:$camerax")
    "userImplementation"("androidx.camera:camera-camera2:$camerax")
    "userImplementation"("androidx.camera:camera-lifecycle:$camerax")
    "userImplementation"("androidx.camera:camera-video:$camerax")
}
