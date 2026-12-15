# Building the Android APK

The app reads its API address at compile time. A build that does not pass it
ships the emulator's loopback, which no phone can reach: every request then
fails at once and the screens report a connection error that looks like the
customer's network.

## The rule

A release APK must carry `https://stylek-api.onrender.com/api` and must not
carry `10.0.2.2`. Both are checked before the APK leaves the machine.

The code makes the wrong build hard to produce: with no define, a release build
falls back to the live API and only a debug build gets the loopback
(`lib/core/api/api_base.dart`, `test/api_base_test.dart`). The define is still
passed explicitly so the build states what it points at.

## Build

```bash
export JAVA_HOME=/downloads/toolchain/jdk17
export PATH=$JAVA_HOME/bin:/downloads/toolchain/flutter/bin:$PATH
export ANDROID_SDK_ROOT=/downloads/toolchain/android-sdk

DEF=$(printf 'STYLEK_API_BASE=https://stylek-api.onrender.com/api' | base64 -w0)

cd apps/mobile
./android/gradlew -p android :app:compileFlutterBuildRelease \
  -Ptarget-platform=android-arm64 -Pdart-defines="$DEF"
./android/gradlew -p android :app:assembleRelease \
  -Ptarget-platform=android-arm64 -Pdart-defines="$DEF"
```

`-Ptarget-platform=android-arm64` is needed on both steps: without it the
assemble step rebuilds every ABI and the APK more than doubles.

## Check, every time

```bash
cd apps/mobile
tool/check_api_host.sh build/app/outputs/flutter-apk/app-release.apk
```

It prints the addresses found in `libapp.so` and exits non-zero when the live
address is missing or the loopback is present. Do not hand over an APK that has
not passed it.

Then confirm the version the file actually carries, not the one in pubspec:

```bash
$(ls -d $ANDROID_SDK_ROOT/build-tools/* | tail -1)/aapt2 dump badging \
  build/app/outputs/flutter-apk/app-release.apk | head -1
```

## Splitting for delivery

```bash
split -b 4393144 --numeric-suffixes=0 -a 2 app-release.apk stylek-vNN-part-
cat stylek-vNN-part-* | sha256sum    # must equal the APK's own hash
```

## Version

`pubspec.yaml` `version:` is the single source: name and build number. Gradle
reads it directly; a stale `android/local.properties` used to pin every build to
versionCode 1, so the version is confirmed from the APK's badging, never assumed.
`lib/core/app_version.dart` mirrors the name for the on-screen diagnostic line,
and `test/diagnostics_test.dart` fails when the two drift.
