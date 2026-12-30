plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val build = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "uk.sully.fitness"
    compileSdk = 35

    defaultConfig {
        applicationId = "uk.sully.fitness"
        minSdk = 31
        targetSdk = 35
        versionCode = build
        versionName = "1.0.$build"
    }

    // Signed with the same key as Amaanah, so the two apps can trust each other for pairing later.
    signingConfigs {
        create("release") {
            storeFile = rootProject.file("app/centre.jks")
            storePassword = System.getenv("KEYSTORE_PASSWORD") ?: ""
            keyAlias = "centre"
            keyPassword = System.getenv("KEYSTORE_PASSWORD") ?: ""
        }
    }
    buildTypes {
        debug { ndk { abiFilters += "x86_64" } }   // the virtual test phone
        release {
            isMinifyEnabled = false
            ndk { abiFilters += "arm64-v8a" }   // the Fold; keeps the app file small
            signingConfig = signingConfigs.getByName("release")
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
    implementation("androidx.activity:activity:1.9.3")
    implementation("androidx.camera:camera-camera2:1.4.1")
    implementation("androidx.camera:camera-lifecycle:1.4.1")
    implementation("androidx.camera:camera-view:1.4.1")
    // The "bundled" versions: the readers are inside the app, so they work with no signal.
    implementation("com.google.mlkit:barcode-scanning:17.3.0")
    implementation("com.google.mlkit:text-recognition:16.0.1")
}
