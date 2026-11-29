#!/bin/sh
# Compiles the app icon (build/ios/Pelton.icon, an Icon Composer file) into the
# app bundle Xcode is building. The generated Xcode project has no asset
# catalog step of its own. Runs from the project's build script, in the
# repository root, with Xcode's build settings in the environment.
set -e

ICON="build/ios/Pelton.icon"
BUNDLE="${TARGET_BUILD_DIR}/${WRAPPER_NAME}"
if [ ! -d "$ICON" ] || [ -z "${TARGET_BUILD_DIR}" ] || [ -z "${WRAPPER_NAME}" ]; then
  exit 0
fi

mkdir -p "$BUNDLE"
PARTIAL="$(mktemp -t pelton-icon).plist"
xcrun actool "$ICON" \
  --compile "$BUNDLE" \
  --app-icon Pelton \
  --platform "${PLATFORM_NAME:-iphoneos}" \
  --target-device iphone \
  --target-device ipad \
  --minimum-deployment-target "${IPHONEOS_DEPLOYMENT_TARGET:-15.0}" \
  --output-partial-info-plist "$PARTIAL" \
  --output-format human-readable-text
rm -f "$PARTIAL"
