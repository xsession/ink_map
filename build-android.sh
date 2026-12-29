#!/usr/bin/env bash
# Builds the InkMap app for Android: android/app/build/outputs/apk/debug/app-debug.apk
# Needs Node 22.18 or newer, a JDK 21 and the Android SDK (platform 36). Set JAVA_HOME and ANDROID_HOME if they
# are not found by themselves.
set -euo pipefail
cd "$(dirname "$0")"
: "${ANDROID_HOME:=${ANDROID_SDK_ROOT:-$HOME/Android/Sdk}}"; export ANDROID_HOME
[ -d "$ANDROID_HOME/platforms" ] || { echo "The Android SDK was not found at $ANDROID_HOME. Set ANDROID_HOME to where it is." >&2; exit 1; }
[ -d node_modules ] || npm install
npm run android:sync
(cd android && ./gradlew assembleDebug)
echo "Built: $(pwd)/android/app/build/outputs/apk/debug/app-debug.apk"
echo "Install it on a connected phone with: adb install -r android/app/build/outputs/apk/debug/app-debug.apk"
