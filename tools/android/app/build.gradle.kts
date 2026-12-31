plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val gameUrl: String =
    (project.findProperty("D2S_GAME_URL") as String?)
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?: "https://d2s.smurfiez.com/play/"

val releasesApiUrl: String =
    (project.findProperty("D2S_RELEASES_API_URL") as String?)
        ?.trim()
        ?.takeIf { it.isNotEmpty() }
        ?: "https://api.github.com/repos/smurfiez/d2-survivors-web/releases?per_page=10"

val releaseStorePath: String? = System.getenv("ANDROID_KEYSTORE_PATH")?.takeIf { it.isNotBlank() }
val releaseStorePassword: String? = System.getenv("ANDROID_KEYSTORE_PASSWORD")
val releaseKeyAlias: String? = System.getenv("ANDROID_KEY_ALIAS")
val releaseKeyPassword: String? = System.getenv("ANDROID_KEY_PASSWORD")

fun quoted(value: String): String =
    "\"" + value.replace("\\", "\\\\").replace("\"", "\\\"") + "\""

android {
    namespace = "com.smurfiez.d2survivors"
    compileSdk = 35
    buildToolsVersion = "35.0.0"

    defaultConfig {
        applicationId = "com.smurfiez.d2survivors"
        minSdk = 26
        targetSdk = 35
        versionCode = (project.findProperty("D2S_VERSION_CODE") as String?)?.toIntOrNull() ?: 1
        versionName = (project.findProperty("D2S_VERSION_NAME") as String?)?.trim()?.takeIf { it.isNotEmpty() } ?: "1.0.0"
        buildConfigField("String", "GAME_URL", quoted(gameUrl))
        buildConfigField("String", "RELEASES_API_URL", quoted(releasesApiUrl))
    }

    signingConfigs {
        if (releaseStorePath != null) {
            create("release") {
                storeFile = file(releaseStorePath)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        debug {
            isMinifyEnabled = false
        }
        release {
            isMinifyEnabled = false
            if (releaseStorePath != null) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro",
            )
        }
    }

    buildFeatures {
        buildConfig = true
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }
}

dependencies {
    implementation("androidx.appcompat:appcompat:1.7.0")
    implementation("androidx.core:core-ktx:1.15.0")
    implementation("androidx.webkit:webkit:1.12.1")
    implementation("androidx.browser:browser:1.8.0")
}
