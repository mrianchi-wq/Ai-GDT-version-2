plugins {
    id("com.android.application")
    id("org.jetbrains.kotlin.android")
}

val releaseStoreFile = System.getenv("AI_GDT_RELEASE_STORE_FILE")
val releaseStorePassword = System.getenv("AI_GDT_RELEASE_STORE_PASSWORD")
val releaseKeyAlias = System.getenv("AI_GDT_RELEASE_KEY_ALIAS")
val releaseKeyPassword = System.getenv("AI_GDT_RELEASE_KEY_PASSWORD")
val hasReleaseSigning = listOf(
    releaseStoreFile,
    releaseStorePassword,
    releaseKeyAlias,
    releaseKeyPassword
).all { !it.isNullOrBlank() }

android {
    namespace = "com.aigdt.companion"
    compileSdk = 36

    flavorDimensions += "overlay"

    productFlavors {
        create("aiA") {
            dimension = "overlay"
            applicationIdSuffix = ".a"
            buildConfigField("String", "AI_OVERLAY_VARIANT", "\"A\"")
        }
        create("aiB") {
            dimension = "overlay"
            applicationIdSuffix = ".b"
            buildConfigField("String", "AI_OVERLAY_VARIANT", "\"B\"")
        }
        create("aiC") {
            dimension = "overlay"
            applicationIdSuffix = ".c"
            buildConfigField("String", "AI_OVERLAY_VARIANT", "\"C\"")
        }
        create("aiD") {
            dimension = "overlay"
            applicationIdSuffix = ".d"
            buildConfigField("String", "AI_OVERLAY_VARIANT", "\"D\"")
        }
        create("aiE") {
            dimension = "overlay"
            applicationIdSuffix = ".e"
            buildConfigField("String", "AI_OVERLAY_VARIANT", "\"E\"")
        }
    }

    defaultConfig {
        applicationId = "com.aigdt.companion"
        minSdk = 26
        targetSdk = 36
        versionCode = 1
        versionName = "1.0.0"

        testInstrumentationRunner = "androidx.test.runner.AndroidJUnitRunner"
        vectorDrawables {
            useSupportLibrary = true
        }
    }

    signingConfigs {
        if (hasReleaseSigning) {
            create("release") {
                storeFile = file(releaseStoreFile!!)
                storePassword = releaseStorePassword
                keyAlias = releaseKeyAlias
                keyPassword = releaseKeyPassword
            }
        }
    }

    buildTypes {
        release {
            isMinifyEnabled = false
            if (hasReleaseSigning) {
                signingConfig = signingConfigs.getByName("release")
            }
            proguardFiles(
                getDefaultProguardFile("proguard-android-optimize.txt"),
                "proguard-rules.pro"
            )
        }
    }

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    kotlinOptions {
        jvmTarget = "17"
    }

    buildFeatures {
        compose = true
        viewBinding = true
        buildConfig = true
    }

    composeOptions {
        kotlinCompilerExtensionVersion = "1.5.8"
    }

    packaging {
        resources {
            excludes += "/META-INF/{AL2.0,LGPL2.1}"
        }
    }
}

dependencies {
    implementation("androidx.core:core-ktx:1.12.0")
    implementation("androidx.lifecycle:lifecycle-runtime-ktx:2.7.0")
    implementation("androidx.activity:activity-compose:1.8.2")
    implementation(platform("androidx.compose:compose-bom:2024.02.00"))
    implementation("androidx.compose.ui:ui")
    implementation("androidx.compose.ui:ui-graphics")
    implementation("androidx.compose.ui:ui-tooling-preview")
    implementation("androidx.compose.material3:material3")
    implementation("androidx.compose.material:material-icons-extended")

    // ML Kit Text Recognition for on-device OCR
    implementation("com.google.android.gms:play-services-mlkit-text-recognition:19.0.0")

    // Coroutines & Lifecycle
    implementation("org.jetbrains.kotlinx:kotlinx-coroutines-android:1.7.3")
    implementation("androidx.lifecycle:lifecycle-service:2.7.0")

    // OkHttp & Retrofit for AI GDT Backend Sync
    implementation("com.squareup.okhttp3:okhttp:4.12.0")
    implementation("com.squareup.okhttp3:logging-interceptor:4.12.0")
    implementation("com.google.code.gson:gson:2.10.1")

    // Testing
    testImplementation("junit:junit:4.13.2")
    androidTestImplementation("androidx.test.ext:junit:1.1.5")
    androidTestImplementation("androidx.test:runner:1.5.2")
    androidTestImplementation("androidx.test.espresso:espresso-core:3.5.1")
}

tasks.register("verifyReleaseSigning") {
    doLast {
        if (!hasReleaseSigning) {
            throw GradleException(
                "Release signing is not configured. Set AI_GDT_RELEASE_STORE_FILE, " +
                    "AI_GDT_RELEASE_STORE_PASSWORD, AI_GDT_RELEASE_KEY_ALIAS, and " +
                    "AI_GDT_RELEASE_KEY_PASSWORD using your founder-controlled keystore."
            )
        }
    }
}

tasks.matching { it.name == "assembleRelease" || it.name == "bundleRelease" }.configureEach {
    dependsOn("verifyReleaseSigning")
}
