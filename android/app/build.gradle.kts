import java.util.Properties

plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

// Android accepts an update only if it is signed with the same key, so keep a backup of both files.
val signing = Properties().apply { rootProject.file("keystore.properties").takeIf { it.exists() }?.inputStream()?.use { load(it) } }

android {
    namespace = "com.dayforge.app"
    compileSdk = 35
    defaultConfig {
        applicationId = "com.dayforge.app"
        minSdk = 26
        targetSdk = 35
        versionCode = 2
        versionName = "1.1"
        buildConfigField("String", "BASE_URL", "\"${property("dayforge.url")}\"")
        buildConfigField("String", "REPO", "\"${property("dayforge.repo")}\"")
        manifestPlaceholders["host"] = uri(property("dayforge.url")!!).host
    }
    buildFeatures { buildConfig = true }
    signingConfigs {
        if (!signing.isEmpty) create("release") {
            storeFile = rootProject.file(signing.getProperty("storeFile"))
            storePassword = signing.getProperty("password")
            keyAlias = "dayforge"
            keyPassword = signing.getProperty("password")
        }
    }
    buildTypes { release { signingConfig = signingConfigs.findByName("release") } }
    compileOptions { sourceCompatibility = JavaVersion.VERSION_17; targetCompatibility = JavaVersion.VERSION_17 }
    kotlinOptions { jvmTarget = "17" }
}
