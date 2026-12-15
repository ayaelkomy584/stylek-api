#!/usr/bin/env bash
# Fails when a built APK does not carry the live API address, or still carries
# the emulator loopback. Run it on every APK before it leaves this machine.
#
#   tool/check_api_host.sh build/app/outputs/flutter-apk/app-release.apk
set -euo pipefail
apk="${1:?usage: check_api_host.sh <path to apk>}"
tmp="$(mktemp -d)"
trap 'rm -rf "$tmp"' EXIT
unzip -o -q "$apk" 'lib/*/libapp.so' -d "$tmp"
hosts="$(cat "$tmp"/lib/*/libapp.so | strings -a | grep -Eo 'stylek-api\.onrender\.com|10\.0\.2\.2:3000' | sort -u || true)"
echo "addresses found in the APK: ${hosts:-none}"
if ! grep -q 'stylek-api\.onrender\.com' <<<"$hosts"; then
  echo "FAIL: the live API address is not in the compiled app" >&2
  exit 1
fi
if grep -q '10\.0\.2\.2' <<<"$hosts"; then
  echo "FAIL: the emulator loopback is in the compiled app" >&2
  exit 1
fi
echo "OK: live address present, loopback absent"
