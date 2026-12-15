#!/bin/bash
# Double-click in Finder. The SDK and signing material stay outside the project.
set -euo pipefail
cd "$(dirname "$0")"
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"
sdk="$HOME/.local/share/plan-android-sdk"
export JAVA_HOME="${JAVA_HOME:-$sdk/jdk17.jdk/Contents/Home}"
export ANDROID_HOME="${ANDROID_HOME:-$sdk}"
keys="${PLAN_SIGNING_DIR:-$HOME/.local/share/plan-android}"
dest="${PLAN_EXPORT_DIR:-$HOME/Downloads}"

if [[ ! -f "$keys/plan.p12" || ! -f "$keys/password" ]]; then
  echo "Нет ключа прежней версии. Для обновления восстановите папку $keys." >&2
  exit 1
fi
if [[ ! -x "$JAVA_HOME/bin/javac" || ! -x node_modules/.bin/vite ]] || ! command -v node >/dev/null; then
  echo "Не хватает инструментов сборки. См. android/README.md." >&2
  exit 1
fi
mkdir -p "$dest"
if ! mkdir "$keys/export.lock" 2>/dev/null; then
  echo "Экспорт уже выполняется. Дождитесь окончания сборки." >&2
  exit 1
fi
trap 'rmdir "$keys/export.lock"' EXIT
# Android releases use the public version in the manifest. package.json tracks tooling.
manifest=android/AndroidManifest.xml
base=$(sed -n 's/.*android:versionName="\([0-9.]*\)".*/\1/p' "$manifest")
version=${base%.*}
minimum=$(sed -n 's/.*android:versionCode="\([0-9]*\)".*/\1/p' "$manifest")
[[ -n "$version" && -n "$minimum" ]] || { echo "Проверьте версию в $manifest." >&2; exit 1; }
last=$((minimum-1))
if [[ -f "$keys/last-build" ]]; then
  read -r previous < "$keys/last-build"
  [[ "$previous" =~ ^[0-9]+$ ]] || { echo "Ошибка номера сборки." >&2; exit 1; }
  if (( previous > last )); then last=$previous; fi
fi
while :; do
  code=$((last+1))
  name="$version.$last"
  target="$dest/Plan-$name.apk"
  [[ -e "$target" ]] || break
  last=$code
done
echo "Собираю Plan $name для Android…"
PLAN_VERSION_CODE="$code" PLAN_VERSION_NAME="$name" bash android/build.sh
printf '%s\n' "$code" > "$keys/last-build.tmp"
mv "$keys/last-build.tmp" "$keys/last-build"
cp -n android/build/Plan.apk "$target"
cmp android/build/Plan.apk "$target"
echo "Готово. Для установки перенесите на планшет этот файл"
echo "$target"
