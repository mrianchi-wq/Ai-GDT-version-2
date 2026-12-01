#!/bin/bash
set -e

echo "=========================================================="
echo "AI GDT — Native Android APK Build Pipeline"
echo "=========================================================="

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

echo "1. Checking Java Development Kit (JDK)..."
if ! command -v java &> /dev/null; then
    echo "ERROR: Java not found. Please install OpenJDK 17."
    exit 1
fi
java -version

echo ""
echo "2. Checking Android SDK..."
if [ -z "$ANDROID_HOME" ] && [ -z "$ANDROID_SDK_ROOT" ]; then
    echo "WARNING: ANDROID_HOME is not set. Checking standard paths..."
    if [ -d "/opt/android-sdk" ]; then
        export ANDROID_HOME="/opt/android-sdk"
    elif [ -d "$HOME/Android/Sdk" ]; then
        export ANDROID_HOME="$HOME/Android/Sdk"
    fi
fi

if [ -n "$ANDROID_HOME" ]; then
    echo "ANDROID_HOME: $ANDROID_HOME"
else
    echo "ERROR: ANDROID_HOME could not be located."
    exit 1
fi

echo ""
echo "3. Granting execution permissions to gradlew..."
chmod +x ./gradlew

echo ""
echo "4. Compiling Android Debug APK via Gradle..."
./gradlew :app:assembleDebug --stacktrace

echo ""
echo "=========================================================="
echo "BUILD COMPLETED SUCCESSFULLY!"
echo "=========================================================="
APK_PATH="$SCRIPT_DIR/app/build/outputs/apk/debug/app-debug.apk"
if [ -f "$APK_PATH" ]; then
    echo "Installable APK created at:"
    echo "$APK_PATH"
    echo ""
    echo "File details:"
    ls -lh "$APK_PATH"
else
    echo "Check outputs directory for generated artifacts:"
    find "$SCRIPT_DIR/app/build/outputs" -name "*.apk"
fi
