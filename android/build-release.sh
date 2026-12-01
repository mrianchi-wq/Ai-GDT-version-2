#!/usr/bin/env bash
set -euo pipefail

required=(
  AI_GDT_RELEASE_STORE_FILE
  AI_GDT_RELEASE_STORE_PASSWORD
  AI_GDT_RELEASE_KEY_ALIAS
  AI_GDT_RELEASE_KEY_PASSWORD
)
for name in "${required[@]}"; do
  if [[ -z "${!name:-}" ]]; then
    echo "Missing required environment variable: $name" >&2
    exit 1
  fi
done

if [[ ! -f "$AI_GDT_RELEASE_STORE_FILE" ]]; then
  echo "Release keystore file not found at AI_GDT_RELEASE_STORE_FILE." >&2
  exit 1
fi

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"
chmod +x ./gradlew
./gradlew --no-daemon clean bundleRelease assembleRelease

echo "Signed release outputs:"
find app/build/outputs -type f \( -name "*.aab" -o -name "*.apk" \) -print
