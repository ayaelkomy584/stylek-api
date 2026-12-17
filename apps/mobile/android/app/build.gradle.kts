import java.util.Properties
import java.io.FileInputStream

val keystoreProperties = Properties()
val keystorePropertiesFile = rootProject.file("key.properties")
if (keystorePropertiesFile.exists()) {
    keystoreProperties.load(FileInputStream(keystorePropertiesFile))
}

plugins {
    id("com.android.application")
    // The Flutter Gradle Plugin must be applied after the Android and Kotlin Gradle plugins.
    id("dev.flutter.flutter-gradle-plugin")
    // After the Flutter plugin, per the FlutterFire docs: it turns
    // google-services.json into the Firebase resources the SDK reads.
    id("com.google.gms.google-services")
}

// `version: 0.2.0+2` in pubspec.yaml is name plus build number, and both go on
// the APK so the phone can say which build it is running.
val pubspecVersion: String = rootProject.file("../pubspec.yaml")
    .takeIf { it.exists() }
    ?.readLines()
    ?.firstOrNull { it.trimStart().startsWith("version:") }
    ?.substringAfter("version:")
    ?.trim()
    ?: "${flutter.versionName}+${flutter.versionCode}"
val pubspecVersionName: String = pubspecVersion.substringBefore("+").ifEmpty { flutter.versionName }
val pubspecVersionCode: Int =
    pubspecVersion.substringAfter("+", "").toIntOrNull() ?: flutter.versionCode

android {
    namespace = "com.stylek.stylek"
    compileSdk = flutter.compileSdkVersion
    ndkVersion = flutter.ndkVersion

    compileOptions {
        sourceCompatibility = JavaVersion.VERSION_17
        targetCompatibility = JavaVersion.VERSION_17
    }

    defaultConfig {
        // TODO: Specify your own unique Application ID (https://developer.android.com/studio/build/application-id.html).
        applicationId = "com.stylek.stylek"
        // You can update the following values to match your application needs.
        // For more information, see: https://flutter.dev/to/review-gradle-config.
        minSdk = flutter.minSdkVersion
        targetSdk = flutter.targetSdkVersion
        // Uses the version code from pubspec.yaml. When using split APKs, 1000 * ABI_VERSION
        // is added automatically by Flutter. (https://developer.android.com/studio/build/configure-apk-splits#configure-APK-versions)
        // You can force using the value of versionCode by specifying the `-P force-version-code-ignoring-abi=true`
        // flag during build.
        // The version is read from pubspec.yaml rather than from the Flutter
        // plugin's flutter.versionCode. That value comes out of
        // android/local.properties, which an older `flutter build apk` left
        // holding versionCode 1, and the plugin prefers it over the pubspec, so
        // every APK we shipped came out as the same build number. The pubspec is
        // the one place the version is written, so it is read here directly.
        versionCode = pubspecVersionCode
        versionName = pubspecVersionName
        // The app ships arm64 only. A plugin still brings prebuilt libraries for
        // the other ABIs; they can never be loaded on this build, so they go.
        ndk {
            abiFilters += listOf("arm64-v8a")
        }
    }

    signingConfigs {
        create("release") {
            if (keystorePropertiesFile.exists()) {
                storeFile = rootProject.file(keystoreProperties["storeFile"] as String)
                storePassword = keystoreProperties["storePassword"] as String
                keyAlias = keystoreProperties["keyAlias"] as String
                keyPassword = keystoreProperties["keyPassword"] as String
            }
        }
    }

    buildTypes {
        release {
            // R8 does not finish on the machine this is built on: one core, one
            // gigabyte of memory and a 640 MB heap, with the Firebase libraries
            // in the graph. It was cut off at the two minute mark every time, so
            // the release build ships unshrunk rather than not at all. Nothing
            // about how the app behaves changes; the file is a few megabytes
            // bigger. Turn both flags back on where the build machine has room.
            isMinifyEnabled = false
            isShrinkResources = false
            signingConfig = if (keystorePropertiesFile.exists()) {
                signingConfigs.getByName("release")
            } else {
                signingConfigs.getByName("debug")
            }
        }
    }
}

kotlin {
    compilerOptions {
        jvmTarget = org.jetbrains.kotlin.gradle.dsl.JvmTarget.JVM_17
    }
}

flutter {
    source = "../.."
}
