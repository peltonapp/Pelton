#!/bin/sh
# Builds the Go side of Pelton as a static archive for the Xcode target, after
# the frontend it embeds. Runs as the target's first build phase, with Xcode's
# build settings in the environment. GOTOOLCHAIN, GOCACHE and the other Go
# variables are used as they are set, by the environment or Local.xcconfig.
set -eu

ROOT="$(cd "$(dirname "$0")/../.." && pwd)"

# Xcode runs build phases with a minimal PATH. PELTON_PATH (Local.xcconfig)
# goes in front; the usual install locations of Go and node come after.
PATH="${PELTON_PATH:+$PELTON_PATH:}$PATH:/usr/local/go/bin:/opt/homebrew/bin:/usr/local/bin:$HOME/go/bin"
export PATH

sh "$ROOT/mobile/build-frontend.sh"

if [ "$CONFIGURATION" = "Release" ]; then
  TAGS="ios,production,goolm"
  set -- -trimpath -ldflags "-w -s -X main.version=$MARKETING_VERSION"
else
  TAGS="ios,debug,goolm"
  set -- -gcflags "all=-l" -ldflags "-X main.version=$MARKETING_VERSION"
fi

# a debug build opens with the sample inbox; PELTON_REAL_MAIL=1 builds one
# that uses real mailboxes instead.
if [ -n "${PELTON_REAL_MAIL:-}" ]; then
  TAGS="$TAGS,realmail"
fi

CC="$(xcrun --sdk "$PLATFORM_NAME" --find clang)"
export CC CGO_ENABLED=1 GOOS=ios

WORK="$TARGET_TEMP_DIR/go"
mkdir -p "$WORK" "$(dirname "$PELTON_GO_ARCHIVE")"
PARTS=""
for ARCH in $ARCHS; do
  case "$ARCH" in
    arm64) GOARCH=arm64 ;;
    x86_64) GOARCH=amd64 ;;
    *) echo "error: no Go architecture for $ARCH" >&2; exit 1 ;;
  esac
  TRIPLE="$ARCH-apple-ios$IPHONEOS_DEPLOYMENT_TARGET${LLVM_TARGET_TRIPLE_SUFFIX:-}"
  export GOARCH
  export CGO_CFLAGS="-isysroot $SDKROOT -target $TRIPLE"
  export CGO_LDFLAGS="-isysroot $SDKROOT -target $TRIPLE"
  (cd "$ROOT" && go build -buildmode=c-archive -tags "$TAGS" "$@" -o "$WORK/libpelton-$ARCH.a" .)
  PARTS="$PARTS $WORK/libpelton-$ARCH.a"
done

# shellcheck disable=SC2086
xcrun lipo -create $PARTS -output "$PELTON_GO_ARCHIVE"
