#!/usr/bin/env bash
# 临时开发签名，M5 换正式签名后需卸载重装
set -euo pipefail
cd "$(dirname "$0")/.."
keys="$HOME/.local/share/gongda-koudai-m1"
tools="${ANDROID_HOME:?}/build-tools/37.0.0"
dest="${1:?请指定仓库外的输出目录}"
mkdir -p "$dest"
dest="$(realpath "$dest")"
test -s "$keys/dev.p12" && test -s "$keys/pass" || { echo '请先按 README 生成开发密钥'; exit 1; }
python -m mobile.build_assets
cd mobile
npm ci
npm run tauri -- android build --apk --target aarch64 x86_64
release=src-tauri/gen/android/app/build/outputs/apk/universal/release
apk="$dest/gongda-koudai-m1-0.1.0-universal-dev.apk"
for abi in arm64-v8a x86_64; do
  unzip -t "$release/app-universal-release-unsigned.apk" "lib/$abi/libapp_lib.so" >/dev/null
done
"$tools/apksigner" sign --ks "$keys/dev.p12" --ks-pass "file:$keys/pass" \
  --out "$apk" "$release/app-universal-release-unsigned.apk"
"$tools/apksigner" verify --verbose --print-certs "$apk"
"$tools/aapt" dump badging "$apk" | grep -E '^package:|^application-label:|^native-code:|^uses-permission:'
stat -c '%n %s bytes' "$apk"
sha256sum "$apk"
