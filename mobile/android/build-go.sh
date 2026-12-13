#!/bin/sh
# Builds the Go side of Pelton as libwails.so for each Android ABI, after the
# frontend it embeds. Gradle runs it before merging the native libraries:
#   build-go.sh <debug|release> <output dir> <abi>...
# The NDK comes from ANDROID_NDK_HOME, or the newest one under the SDK in
# ANDROID_HOME (or ANDROID_SDK_ROOT).
set -eu

TYPE="$1"
OUT="$2"
shift 2

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"
sh "$ROOT/mobile/build-frontend.sh"

# The NDK's compilers carry the API level in their name; this is the app's
# minSdk.
API=26

NDK="${ANDROID_NDK_HOME:-}"
if [ -z "$NDK" ]; then
  SDK="${ANDROID_HOME:-${ANDROID_SDK_ROOT:-}}"
  NDK="$(ls -d "$SDK"/ndk/* 2>/dev/null | sort -V | tail -n 1)"
fi
if [ -z "$NDK" ] || [ ! -d "$NDK" ]; then
  echo "error: no Android NDK found; set ANDROID_NDK_HOME or ANDROID_HOME" >&2
  exit 1
fi
case "$(uname -s)" in
  Darwin) HOST=darwin-x86_64 ;;
  Linux) HOST=linux-x86_64 ;;
  *) echo "error: unsupported build host $(uname -s)" >&2; exit 1 ;;
esac
TOOLCHAIN="$NDK/toolchains/llvm/prebuilt/$HOST/bin"

VERSION="$(sed -n 's/^MARKETING_VERSION *= *//p' "$ROOT/mobile/Version.xcconfig")"
if [ "$TYPE" = "release" ]; then
  TAGS="android,production,goolm"
  set -- -trimpath -ldflags "-w -s -X main.version=$VERSION" -- "$@"
else
  TAGS="android,debug,goolm"
  # a debug build opens with the sample inbox; PELTON_REAL_MAIL=1 builds one
  # that uses real mailboxes instead.
  if [ -n "${PELTON_REAL_MAIL:-}" ]; then
    TAGS="$TAGS,realmail"
  fi
  set -- -gcflags "all=-l" -ldflags "-X main.version=$VERSION" -- "$@"
fi

# The go flags are in $@ up to "--", the ABIs after it.
FLAGS=""
while [ "$1" != "--" ]; do
  FLAGS="$FLAGS
$1"
  shift
done
shift

for ABI in "$@"; do
  case "$ABI" in
    arm64-v8a) GOARCH=arm64; TRIPLE=aarch64-linux-android ;;
    x86_64) GOARCH=amd64; TRIPLE=x86_64-linux-android ;;
    *) echo "error: unsupported ABI $ABI" >&2; exit 1 ;;
  esac
  mkdir -p "$OUT/$ABI"
  (
    cd "$ROOT"
    IFS='
'
    # shellcheck disable=SC2086
    CGO_ENABLED=1 GOOS=android GOARCH="$GOARCH" CC="$TOOLCHAIN/$TRIPLE$API-clang" \
      go build -buildmode=c-shared -tags "$TAGS" $FLAGS -o "$OUT/$ABI/libwails.so" .
  )
  rm -f "$OUT/$ABI/libwails.h"
done
