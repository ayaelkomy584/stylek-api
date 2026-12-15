#!/usr/bin/env bash
# Build the arm64 demo APK against the live API. See docs/build-apk.md.
set -euo pipefail
cd "$(dirname "$0")/../apps/mobile"
export PATH=/downloads/toolchain/flutter/bin:/downloads/toolchain/jdk17/bin:$PATH
export JAVA_HOME=/downloads/toolchain/jdk17
export ANDROID_HOME=/downloads/toolchain/android-sdk
export ANDROID_SDK_ROOT=$ANDROID_HOME
API="${STYLEK_API_BASE:-https://stylek-api.onrender.com/api}"
flutter build apk --release --target-platform android-arm64 --dart-define=STYLEK_API_BASE="$API"
ls -la build/app/outputs/flutter-apk/app-release.apk
