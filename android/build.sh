#!/bin/bash
# Сборка «Готовность комнат».apk без Android Studio. Нужны JDK 17+, build-tools 35 и platform 35.
#   BT=…/build-tools PL=…/android.jar KS=ключ.jks KSP=файл_с_паролем bash android/build.sh готовый.apk
# Ключ подписи (KS) в репозиторий не кладём. Обновление ставится поверх старого приложения, только если подписано ТЕМ ЖЕ ключом.
set -euo pipefail
cd "$(dirname "$0")/.."
OUT=$(realpath -m "${1:?куда сохранить apk}"); T=$(mktemp -d); trap 'rm -rf "$T"' EXIT
V=$(grep -o 'maid.js?v=[0-9]*' maid.html | grep -o '[0-9]*$')          # версия приложения = версия сайта
mkdir -p "$T/assets/lib" "$T/cls" "$T/dex" "$T/gen"
cp maid.html maid.js "$T/assets/"; cp $(grep -o 'lib/[^"]*\.js' maid.html | sort -u | grep es2018) "$T/assets/lib/"
"$BT/aapt2" compile --dir android/res -o "$T/res.zip"
"$BT/aapt2" link -o "$T/a.apk" -I "$PL" --manifest android/AndroidManifest.xml -A "$T/assets" --java "$T/gen" --version-code "$V" --version-name "$V" "$T/res.zip"
javac -encoding UTF-8 -source 17 -target 17 -classpath "$PL" -d "$T/cls" $(find android/src "$T/gen" -name '*.java')
"$BT/d8" --release --min-api 26 --lib "$PL" --output "$T/dex" $(find "$T/cls" -name '*.class')
(cd "$T/dex" && zip -q "$T/a.apk" classes.dex)
"$BT/zipalign" -f -p 4 "$T/a.apk" "$T/b.apk"
"$BT/apksigner" sign --ks "$KS" --ks-pass "file:$KSP" --out "$OUT" "$T/b.apk"
rm -f "$OUT.idsig"; "$BT/apksigner" verify --verbose "$OUT" | head -4; ls -l "$OUT"
