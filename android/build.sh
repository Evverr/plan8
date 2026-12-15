#!/usr/bin/env bash
# Build a signed APK with a JDK 17 and Android SDK 35. No Gradle or online runtime.
set -euo pipefail
cd "$(dirname "$0")/.."
: "${JAVA_HOME:?Set JAVA_HOME to JDK 17}"
export PATH="$JAVA_HOME/bin:$PATH"
bt="${PLAN_BUILD_TOOLS:-${ANDROID_HOME:-}/build-tools/35.0.0}"
platform="${PLAN_ANDROID_JAR:-${ANDROID_HOME:-}/platforms/android-35/android.jar}"
keys="${PLAN_SIGNING_DIR:-$HOME/.local/share/plan-android}"
out="$PWD/android/build"
mkdir -p "$out"
work="$(mktemp -d "$out/stage.XXXXXX")"
trap 'rm -rf "$work"' EXIT
mkdir -p "$work/classes" "$work/dex" "$work/assets"

# Use the same version in About as in the manifest, including direct builds.
version=$(sed -n 's/.*android:versionName="\([^"]*\)".*/\1/p' android/AndroidManifest.xml)
if [[ -n "${PLAN_VERSION_CODE:-}" ]]; then
  version="${PLAN_VERSION_NAME:?Missing PLAN_VERSION_NAME}"
fi
VITE_PLAN_APK_NAME="Plan-$version.apk" node_modules/.bin/vite build --mode android --config android/vite.config.mjs --logLevel warn
node android/check-styles.mjs
cp -R "$out/web" "$work/assets/web"
"$bt/aapt2" compile --dir android/res -o "$work/res.zip"
set --
if [[ -n "${PLAN_VERSION_CODE:-}" ]]; then
  set -- --replace-version --version-code "$PLAN_VERSION_CODE" --version-name "$version"
fi
"$bt/aapt2" link "$@" -I "$platform" --manifest android/AndroidManifest.xml -A "$work/assets" \
  -o "$work/app.apk" "$work/res.zip"
javac --release 8 -encoding UTF-8 -classpath "$platform" -d "$work/classes" android/src/*.java
"$bt/d8" --min-api 26 --lib "$platform" --output "$work/dex" "$work"/classes/app/planboard/offline/*.class
(cd "$work/dex" && zip -q -0 "$work/app.apk" classes.dex)
"$bt/zipalign" -f 4 "$work/app.apk" "$work/aligned.apk"

# Keep the key across releases. Never ship it in the APK or store it in Git.
(
  umask 077
  mkdir -p "$keys"
  if [[ ! -e "$keys/plan.p12" && ! -e "$keys/password" ]]; then
    openssl rand -hex 32 > "$keys/password"
    keytool -genkeypair -alias plan -keyalg RSA -keysize 3072 -validity 10950 -storetype PKCS12 \
      -keystore "$keys/plan.p12" -storepass:file "$keys/password" -dname 'CN=Plan Offline'
  fi
)
"$bt/apksigner" sign --ks "$keys/plan.p12" --ks-key-alias plan --ks-pass "file:$keys/password" \
  --v4-signing-enabled false --out "$work/Plan.apk" "$work/aligned.apk"
"$bt/apksigner" verify --verbose "$work/Plan.apk"
"$bt/zipalign" -c 4 "$work/Plan.apk"
mv "$work/Plan.apk" "$out/Plan.apk"
ls -lh "$out/Plan.apk"
