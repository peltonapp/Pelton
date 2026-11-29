#!/bin/sh
# Adjusts the Xcode project that `wails3 ios xcode:gen` writes so it builds
# Pelton: the Go toolchain on PATH, Pelton's build tags, and signing left on
# so the app can be installed on a device. Runs after every generation, since
# the generator starts from its own template each time.
set -e

PROJECT="${1:-build/ios/xcode/main.xcodeproj/project.pbxproj}"
[ -f "$PROJECT" ] || exit 0

# the generated Info.plist names a fixed executable that the project does not
# produce, and a device refuses a bundle whose executable it cannot find.
MAIN_DIR="$(dirname "$(dirname "$PROJECT")")/main"
PLIST="$MAIN_DIR/Info.plist"
if [ -f "$PLIST" ]; then
  perl -pi -e 's{<string>wailsapp</string>}{<string>\$(EXECUTABLE_NAME)</string>}' "$PLIST"
  sh "$(dirname "$0")/fix-infoplist.sh" "$PLIST"
fi

# Pelton's own entry file, which adopts the scene lifecycle (see main.m).
if [ -f "$(dirname "$0")/main.m" ] && [ -d "$MAIN_DIR" ]; then
  cp "$(dirname "$0")/main.m" "$MAIN_DIR/main.m"
fi

# already adjusted
if grep -q 'ios,production,goolm' "$PROJECT"; then
  exit 0
fi

perl -pi -e '
  s{cd \\"\$\{APP_ROOT\}\\"\\n}{cd \\"\${APP_ROOT}\\"\\nexport PATH=\\"/usr/local/go/bin:\$HOME/go/bin:\$PATH\\"\\nexport GOTOOLCHAIN=\${GOTOOLCHAIN:-go1.27.4}\\nif [ -d /Volumes/SSK/PeltonMobile/go-cache ]; then export GOCACHE=/Volumes/SSK/PeltonMobile/go-cache; fi\\nmkdir -p bin\\n};
  s{-overlay build/ios/xcode/overlay.json -o }{-overlay build/ios/xcode/overlay.json -tags ios,production,goolm -trimpath -buildvcs=false -o };
  s{CODE_SIGNING_ALLOWED = NO;}{CODE_SIGN_STYLE = Automatic;};
  s{(-o \\"bin/Pelton\.a\\"\\n)}{$1sh build/ios/embed-icon.sh\\n};
' "$PROJECT"
