plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Each GitHub build gets a higher number, so a new app file installs over the old one.
val build = (System.getenv("GITHUB_RUN_NUMBER") ?: "1").toInt()

android {
    namespace = "uk.sully.centre"
    compileSdk = 35

    defaultConfig {
        applicationId = "uk.sully.centre"
        minSdk = 29
        targetSdk = 35
        versionCode = build
        versionName = "1.0.$build"
    }

    // The same signing key every time, so updates install without uninstalling.
    signingConfigs {
        create("release") {
            storeFile = file("centre.jks")
            // A saved key can live in hidden GitHub secrets; otherwise the build makes a temporary one.
            val password = System.getenv("KEYSTORE_PASSWORD")?.takeIf { it.isNotEmpty() } ?: "centrealerts"
            storePassword = password
            keyAlias = "centre"
            keyPassword = password
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            signingConfig = signingConfigs.getByName("release")
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }
    kotlinOptions {
        jvmTarget = "17"
    }
    lint {
        abortOnError = false
        checkReleaseBuilds = false
    }
}
