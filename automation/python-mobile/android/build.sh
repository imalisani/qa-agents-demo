#!/usr/bin/env bash
set -euo pipefail
sdk="${ANDROID_HOME:?ANDROID_HOME is required}"
tools="$sdk/build-tools/35.0.0"
platform="$sdk/platforms/android-35/android.jar"
module="$(cd "$(dirname "$0")" && pwd)"
out="$(realpath -m "$module/../../../test-results/python-mobile-apk")"
mkdir -p "$out"
temp="$(mktemp -d "$out/build.XXXXXXXX")"
mkdir -p "$temp/classes" "$temp/dex"
javac --release 8 -classpath "$platform" -d "$temp/classes" "$module/RefundActivity.java"
jar -cf "$temp/classes.jar" -C "$temp/classes" .
"$tools/d8" --lib "$platform" --min-api 28 --output "$temp/dex" "$temp/classes.jar"
"$tools/aapt2" link -I "$platform" --manifest "$module/AndroidManifest.xml" -o "$temp/raw.apk"
zip -j "$temp/raw.apk" "$temp/dex/classes.dex"
"$tools/zipalign" -f 4 "$temp/raw.apk" "$temp/aligned.apk"
keytool -genkeypair -keystore "$temp/lab.jks" -alias debug -keyalg RSA -keysize 2048 \
    -dname "CN=Disposable Refund Lab" -validity 30 -storepass android -keypass android
"$tools/apksigner" sign --ks "$temp/lab.jks" --ks-pass pass:android \
    --out "$out/refund-lab.apk" "$temp/aligned.apk"
"$tools/apksigner" verify "$out/refund-lab.apk"
sha256sum "$out/refund-lab.apk"
